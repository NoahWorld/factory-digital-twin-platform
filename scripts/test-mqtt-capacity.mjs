import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { backendDirectory } from './backend-target.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const web = createRequire(new URL('../apps/web/package.json', import.meta.url));
const { build } = createRequire(web.resolve('vite'))('esbuild');
const mode = process.argv.includes('--smoke') ? 'smoke' : process.argv.includes('--short') ? 'short' : 'full';
const backend = backendDirectory();
const out = resolve(process.env.MQTT_REPORT_DIR || await mkdtemp(join(tmpdir(), 'mqtt-report-')));
await mkdir(out, { recursive: true });
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../apps/web/tests/mqtt-capacity.browser.mjs', import.meta.url))],
  bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', define: { 'import.meta.env': '{}' },
});
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>MQTT 测点验证</title>
<style>
*{box-sizing:border-box}body{background:#0b1625;color:#ecf5ff;font-family:'Microsoft YaHei',sans-serif;margin:32px 40px}
header,section,footer{display:flex;align-items:center;justify-content:space-between}h1{font-size:25px;margin:0}
header span,footer{font-size:15px;color:#a5bdd1}section{border-block:1px solid #2b4157;margin:20px 0;padding:12px 0;justify-content:flex-start;gap:96px}
section span{font-size:15px;color:#a5bdd1}strong{margin-left:16px;color:#e8f6ff;font:600 25px monospace}
main{display:grid;grid-template-columns:repeat(40,1fr);gap:4px}main div{font:14px/27px monospace;border-radius:3px;text-align:center;background:#183553;color:#a8d6fa}
.on{background:#0f504e;color:#a2ffe9}footer{margin-top:17px}footer b{color:#a2ffe9;font-weight:400}
</style><header><h1>MQTT 测点验证</h1><span>本机回环　/　合成数据　/　每 200 毫秒一帧</span></header>
<section><span>每帧测点<strong id="points"></strong></span><span>接收帧数<strong id="frames"></strong></span>
<span>累计核对<strong id="values"></strong></span><span>末帧应用延迟<strong id="latency"></strong></span></section>
<main></main><footer><span>数字来自 2D 组件　·　底色来自 3D 节点可见状态</span><span>蓝色 ≤ 500　　<b>绿色 ＞ 500</b></span></footer></html>`;

const stats = values => {
  const sorted = values.toSorted((a, b) => a - b);
  assert.ok(sorted.every(n => Number.isFinite(n) && n >= 0), 'Invalid clock readings');
  const at = p => +sorted[Math.ceil(p * sorted.length) - 1].toFixed(3);
  return { p50: at(.5), p95: at(.95), p99: at(.99), max: at(1) };
};
const directory = await mkdtemp(join(tmpdir(), 'twin-mqtt-test-'));
const read = async file => JSON.parse(await readFile(join(directory, 'target', 'mqtt-capacity', file), 'utf8'));
const app = createServer((request, response) => {
  if (request.url === '/fixture.js') {
    response.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
    return response.end(outputFiles[0].contents);
  }
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  response.end(html);
});
let browser, finished;
try {
  await cp(join(backend, 'src'), join(directory, 'src'), { recursive: true });
  await cp(join(backend, 'pom.xml'), join(directory, 'pom.xml'));
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined, headless: true });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  const { port } = app.address();
  page.on('console', message => { if (message.type() === 'error') console.error(message.text()); });
  await page.goto('http://127.0.0.1:' + port + '/test');
  await page.addScriptTag({ content: outputFiles[0].text });
  const args = ['-o', '-B', '-ntp', '-Dtest=MqttCapacityTest', '-Dmqtt.capacity=' + mode, '-Dmqtt.browser.port=' + port, 'test'];
  const windows = process.platform === 'win32';
  const child = spawn(windows ? 'cmd.exe' : 'mvn', windows ? ['/d', '/c', 'mvn.cmd', ...args] : args,
    { cwd: directory, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  for (const pipe of [child.stdout, child.stderr]) pipe.on('data', chunk => { log += chunk; });
  finished = new Promise((done, fail) => {
    child.once('error', fail);
    child.once('close', code => done(code));
  });
  let fixture;
  for (let i = 0; i < 900 && !fixture && child.exitCode == null; i++) {
    await Promise.race([wait(100), finished]);
    try { fixture = await read('ready.json'); }
    catch (error) { if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error; }
  }
  try {
    assert.ok(fixture, 'Maven test server did not start');
    const count = mode === 'smoke' ? 8 : 1000;
    assert.equal(fixture.config.points.length, count);
    assert.equal(fixture.config.bindings.length, count);
    const samples = await page.evaluate(f => window.measureMqtt(f), fixture);
    assert.equal(await finished, 0, 'Java assertions failed');
    const mapped = await read('mapped.json');
    assert.equal(samples.length, fixture.frames);
    assert.equal(mapped.length, fixture.frames);
    const frames = samples.map((s, i) => {
      const m = mapped[i];
      assert.equal(s.sequence, m.sequence);
      assert.equal(s.sampledAt, Date.parse(m.timestamp));
      assert.equal(s.verified, count);
      assert.equal(m.correct, count);
      return { ...s, mappedAt: m.mappedAt, mappingMs: m.mappingMs };
    });
    const report = {
      mode, scope: 'loopback MQTT 3.1.1 QoS 0, one synthetic topic, Java mapper, WebSocket, browser iframe postMessage, 2D/Three.js runtime',
      timestamp: new Date().toISOString(), browser: browser.version(), points: count, periodMs: fixture.periodMs,
      expectedFrames: fixture.frames, receivedFrames: frames.length, verifiedValues: frames.length * count,
      thresholdMs: 1000, framesOverThreshold: frames.filter(f => f.afterFrameAt - f.sampledAt > 1000).length,
      publishSpanMs: frames.at(-1).sampledAt - frames[0].sampledAt,
      mappingMs: stats(frames.map(f => f.mappingMs)),
      publishToMappedMs: stats(frames.map(f => f.mappedAt - f.sampledAt)),
      publishToBrowserMs: stats(frames.map(f => f.receivedAt - f.sampledAt)),
      publishToAppliedMs: stats(frames.map(f => f.appliedAt - f.sampledAt)),
      publishToSecondRafMs: stats(frames.map(f => f.afterFrameAt - f.sampledAt)),
    };
    await page.evaluate(report => {
      const stats = document.querySelector('section');
      stats.style.gap = '56px';
      for (const [key, title] of [['p95', '刷新 P95'], ['max', '最大刷新延迟']]) {
        const label = document.createElement('span');
        label.textContent = title;
        const value = document.createElement('strong');
        value.textContent = report.publishToSecondRafMs[key] + ' ms';
        label.append(value);
        stats.append(label);
      }
    }, report);
    await page.screenshot({ path: join(out, 'mqtt-capacity.png'), fullPage: true });
    await writeFile(join(out, 'mqtt-capacity.json'), JSON.stringify({ ...report, frames }, null, 2) + '\n');
    console.log(report, out);
    assert.equal(report.framesOverThreshold, 0, '1 second latency threshold exceeded');
  } catch (error) {
    await wait(300);
    console.error(log.slice(-3400));
    throw error;
  }
} finally {
  await browser?.close();
  app.close();
  if (finished) await finished.catch(() => {});
  if (dirname(directory) === resolve(tmpdir()) && basename(directory).startsWith('twin-mqtt-test-')) {
    await rm(directory, { recursive: true, force: true });
  }
}
