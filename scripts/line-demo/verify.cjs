// Exercise only the loopback U2 simulator, through the signed-in workspace.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const dev = 'http://127.0.0.1:5173';
const base = process.env.LINE_PREVIEW === '1' ? 'http://127.0.0.1:4173' : dev;
const auth = 'http://127.0.0.1:18080/api/v1/auth/';
const out = process.env.LINE_RESULTS;
const loginFile = process.env.LINE_ADMIN;
async function verify() {
  if (!out || !loginFile) throw Error('请指定 LINE_RESULTS 和 LINE_ADMIN');
  fs.mkdirSync(out,{recursive:true,mode:0o700});
  const {identifier,password} = JSON.parse(fs.readFileSync(loginFile,'utf8').replace(/^\uFEFF/,''));
  const browser = await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
  const context = await browser.newContext({viewport:{width:1430,height:980},deviceScaleFactor:1.5,
    locale:'zh-CN',colorScheme:'light',reducedMotion:'reduce'});
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const file = name => path.join(out,name);
  const shot = (name, selector) => page.locator(selector).screenshot({path:file(name+'.png')});
  const button = name => page.getByRole('button',{name,exact:true});
  const click = name => button(name).click();
  const read = async name => {
    const response = await context.request.get(base+'/__line/'+name);
    assert.equal(response.status(),200,name);
    return response.json();
  };
  const command = async (name,status='executed') => {
    const result = page.waitForResponse(r=>r.url()===base+'/__line/commands');
    await click(name);
    const response = await result;
    assert.equal(response.status(),200,name);
    const r = await response.json();
    assert.equal(r.status,status);
    const row = page.locator('tbody tr').filter({hasText:r.id.slice(0,8)});
    await row.locator('td').last().filter({hasText:/ms/}).waitFor();
    return r;
  };
  let started=false;
  try {
    const login = await context.request.post(auth+'login',{maxRedirects:0,headers:{Origin:dev},data:{identifier,password}});
    assert.ok(login.ok(),'本机登录失败');
    await page.goto(base+'/#/plant-lines');
    await page.route('**/__line/project.json', route => route.fulfill({status:503,body:''}));
    await page.getByText('SMT-U2 运行台',{exact:true}).click();
    await button('重新连接').waitFor();
    await page.unroute('**/__line/project.json');
    await click('重新连接');
    await page.getByText('工程已加载',{exact:true}).waitFor();
    await page.locator('.u2-camera img').waitFor();
    const project = await read('project.json');
    assert.equal(project.lineId,'SMT-U2');
    const state = await read('state');
    assert.ok(state.online && !state.running && !state.interlocked && state.history.length===0,'请使用新启动且空闲的演示服务');
    const video = await read('status');
    assert.ok(video.online && video.source.startsWith('rtsp://127.0.0.1:18869/'));
    await click('网格图层');
    assert.equal(await button('网格图层').getAttribute('aria-pressed'),'false');
    await click('网格图层');
    await button('锁定视角').press('Enter');
    await button('解锁视角').press('Enter');
    await click('复位');
    const canvas = page.locator('.u2-stage canvas');
    const box = await canvas.boundingBox();
    // Projected surface of the shuttle housing in the reset orthographic view.
    const position = {x:box.width*.697,y:box.height*.64};
    for (let i=0;i<5;i++) {
      await canvas.click({position});
      await page.getByText(/模型跳转 · 全线 → 接驳台/).waitFor();
      if (i===0) await shot('station','.u2-scene');
      await click('返回全线');
      await page.getByText(/按钮跳转 · 接驳台 → 全线/).waitFor();
    }
    await shot('overview','.u2-scene');
    for (const target of [70,80,90,60]) {
      started=true;
      assert.ok((await command('启动')).running);
      const speed = page.getByRole('slider',{name:'设定速度'});
      const current=Number(await speed.inputValue());
      for (let i=0;i<Math.abs(target-current);i++) await speed.press(current<target?'ArrowRight':'ArrowLeft');
      assert.equal(Number(await speed.inputValue()),target);
      assert.equal((await command('调速')).speed,target);
      const before = await read('state');
      await page.waitForTimeout(460);
      const moving = await read('state');
      assert.notEqual(moving.position,before.position);
      if (target===70) {
        await shot('runtime','.u2-layout');
        await shot('live','.u2-layout aside');
        const lock=await command('开门联锁');
        assert.ok(lock.interlocked && !lock.running);
        const rejected=await command('启动','rejected');
        assert.ok(!rejected.running && rejected.executedAt===null);
        await shot('interlock','.u2-controls');
        await shot('denied','.u2-log');
        const unlock=await command('解除联锁');
        assert.ok(!unlock.running && !unlock.interlocked);
        assert.ok((await command('启动')).running);
      }
      assert.ok(!(await command('停止')).running);
      started=false;
    }
    await shot('receipts','.u2-log');
    await shot('console','.u2-run');
    const download = page.waitForEvent('download');
    await click('导出记录');
    await (await download).saveAs(file('records.json'));
    const {switches,records} = JSON.parse(fs.readFileSync(file('records.json'),'utf8'));
    const executed = records.filter(r=>r.status==='executed');
    const end = await read('status');
    assert.ok(end.online && end.frames > video.frames);
    fs.writeFileSync(file('stream.json'),JSON.stringify([video,end],null,2));
    assert.equal(switches.length,10);
    assert.equal(switches.filter(r=>r.trigger==='模型' && r.detail).length,5);
    assert.equal(executed.length,15);
    assert.equal(records.length,16);
    assert.ok(executed.every(r=>r.executedAt>=r.sentAt && r.receivedAt>=r.executedAt && r.clickToReplyMs>0));
    assert.deepEqual(errors,[]);
    console.log('切换 / 下发至执行 / 点击至回执，最大值 (ms)',
      Math.max(...switches.map(s=>s.ms)),Math.max(...executed.map(r=>r.executedAt-r.sentAt)),
      Math.max(...executed.map(r=>r.clickToReplyMs)));
    assert.ok(switches.every(r=>r.ms<=2000));
    assert.ok(executed.every(r=>r.executedAt-r.sentAt<=1000 && r.clickToReplyMs<=1000));
    // Measure the default route first. Exercise edited paths in the isolated browser afterwards.
    assert.equal(project.stations.length,8);
    for (const station of project.stations) {
      await page.getByLabel('工位导航',{exact:true}).click();
      await page.getByRole('option',{name:station.label,exact:true}).click();
      await page.getByText('按钮跳转 · 全线 → '+(station.nodeName==='transfer'?'接驳台':station.label),{exact:false}).waitFor();
      await click('返回全线');
      await page.getByText(/按钮跳转 · .+ → 全线/).waitFor();
    }
    console.log('工位导航通过', project.stations.length);
    await click('跳转路径');
    const dialog = page.getByRole('dialog',{name:'跳转路径'});
    const target = dialog.getByLabel('横移接驳目标场景');
    assert.equal(await target.locator('option').count(),8);
    await target.selectOption('aoi');
    await click('保存路径');
    await page.reload();
    await page.getByText('工程已加载',{exact:true}).waitFor();
    await canvas.click({position});
    await page.getByText(/模型跳转 · 全线 → AOI 检测/).waitFor();
    await shot('aoi','.u2-scene');
    await click('返回全线');
    await page.getByText(/按钮跳转 · AOI 检测 → 全线/).waitFor();
    await click('跳转路径');
    await click('恢复默认');
    assert.equal(await target.inputValue(),'transfer');
    await dialog.screenshot({path:file('paths.png')});
    await click('保存路径');
    await canvas.click({position});
    await page.getByText(/模型跳转 · 全线 → 接驳台/).waitFor();
    assert.deepEqual(errors,[]);
  } finally {
    if (started) await click('停止').catch(e=>console.error('请检查本机模拟设备状态',e));
    try { await context.request.post(auth+'logout',{maxRedirects:0,headers:{Origin:dev},data:{}}); }
    finally { await browser.close(); }
  }
}
verify().catch(e=>{ console.error(e); process.exitCode=1; });
