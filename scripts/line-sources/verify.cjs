const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const assert = require('node:assert/strict');
const { join } = require('node:path');

async function verify() {
  const { origin, host } = await import('./demo.mjs');
  const browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'}),
    headless: true,
  });
  try {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror',error => errors.push(error.message));
    page.on('response',r => { if(r.status()>=400) errors.push(r.status()+' '+new URL(r.url()).pathname); });
    page.on('request',req => {
      if (/^https?:/.test(req.url()) && new URL(req.url()).hostname !== host) {
        errors.push('非本机演示请求 '+new URL(req.url()).origin);
      }
    });
    const click = name => page.getByRole('button',{name,exact:typeof name==='string'}).click();
    const shot = async name => {
      if (process.env.LINE_SHOTS) await page.screenshot({path:join(process.env.LINE_SHOTS,'sources-'+name+'.png')});
    };
    const visit = async path => {
      await page.goto(origin+'/sources');
      await page.locator('[formaction="/sources/'+path+'"]').click();
    };

    const blocked = await page.request.post(origin+'/sources/mqtt',{headers:{Origin:'http://localhost:5173'}});
    assert.equal(blocked.status(),403);
    await page.context().addCookies([{name:'factory_twin_session',url:origin,value:'sentinel'}]);
    await page.goto(origin+'/sources');
    const canRunU2 = await page.locator('[formaction="/sources/u2"]').count();
    if (process.env.LINE_MODEL) assert.equal(canRunU2,1,'缺少 U2 发布版入口');
    if (canRunU2) {
      await visit('u2/edit');
      await click('发布版本');
      const dialog = page.getByRole('dialog',{name:'发布版本与回滚'});
      await dialog.getByText(/1 个项目 · 1 个资源/).waitFor();
      await dialog.getByText(/当前运行/).first().waitFor();
      await dialog.getByText('U2 产线 · 发布版 1.0',{exact:true}).waitFor();
      const resourceResponse = () => page.waitForResponse(response => {
        const original = response.request().redirectedFrom();
        return response.ok() && original && /publications\/[^/]+\/resources\/[^/]+\/content$/.test(original.url());
      });
      const check = resourceResponse();
      await visit('u2');
      const result = await check;
      await page.locator('.publication-run canvas').first().waitFor();
      const fixed = page.url();
      assert.match(fixed,/publications\/[^/]+\/run$/);
      const refreshed = resourceResponse();
      await page.reload();
      await refreshed;
      await page.locator('.publication-run canvas').first().waitFor();
      assert.equal(page.url(),fixed);
      assert.ok((await page.locator('.publication-run header').innerText()).includes('U2 产线 · 发布版 1.0'));
      console.log('U2 固定发布版本、重载与模型资源读取通过，HTTP',result.status());
    }
    await visit('canvas');
    await click('数据源');
    for (const key of ['mqtt','jdbc']) {
      await click(new RegExp(key.toUpperCase()+' · 小车状态'));
      await click('测试连接并发现字段');
      const probe = page.getByRole('region',{name:'数据源测试结果'});
      await probe.getByText('采集成功，已发现 3 个标量字段').waitFor();
      const fields = await probe.innerText();
      for (const name of ['active','position','timestamp']) assert.ok(fields.includes(name),fields);
      await shot(key+'-probe');
      console.log(key,'2D 字段发现通过');
    }

    for (const [key,label] of [['mqtt','MQTT 订阅'],['jdbc','JDBC 轮询']]) {
      await visit(key+'/edit');
      await click('数据与模型');
      await click(/检查效果/);
      const monitor = page.getByLabel('已保存接口检查',{exact:true});
      await monitor.getByText('已绑定 6 个部件',{exact:false}).waitFor();
      await monitor.getByText('正常',{exact:true}).waitFor();
      assert.ok((await monitor.innerText()).includes(label));
      const cell = monitor.locator('tbody tr td').first();
      const before = await cell.innerText();
      await page.waitForFunction(value => {
        const current = document.querySelector('.twin-point-values tbody tr td')?.innerText;
        return current && current.endsWith(' m') && current !== value;
      },before);
      const after = await cell.innerText();
      for(const text of [before,after]) {
        assert.match(text,/^[\d.]+ m$/);
        const position = Number.parseFloat(text);
        assert.ok(position>=0.25 && position<=3.75);
      }
      await shot(key+'-monitor');
      await visit(key);
      await page.locator('.twin-source-badge').getByText(label,{exact:true}).waitFor();
      const canvas = page.locator('canvas').first();
      await canvas.waitFor();
      // Compare two rendered frames after the starting camera settles.
      await page.waitForTimeout(1900);
      const frame = await canvas.screenshot();
      await page.waitForTimeout(900);
      assert.ok(!frame.equals(await canvas.screenshot()),key+' 三维画面没有更新');
      assert.equal(await page.locator('.embedded-twin-status').count(),0);
      await shot(key+'-preview');
      console.log(key,'3D 已绑定 6 个部件，行程',before,'→',after,'，预览画面已更新');
    }
    assert.equal((await page.context().cookies()).find(c=>c.name==='factory_twin_session')?.value,'sentinel');
    assert.deepEqual(errors,[]);
    console.log('访问来源与会话隔离通过');
  } finally { await browser.close(); }
}
verify().catch(error => { console.error(error); process.exitCode=1; });
