import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { basename,join } from "node:path";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const web=createRequire(new URL("../package.json",import.meta.url));
const {build}=createRequire(web.resolve("vite"))("esbuild");
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE_PATH || "playwright");
const files=process.argv.slice(2);
assert.ok(files.length && files.length%3===0,"Pass one or more groups of GLB, manifest and device ID");
const {outputFiles}=await build({
  stdin:{contents:`
import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import {ModelPreview} from './plant-lines/ModelPreview';
function Fixture(){
  const [selected,select]=useState(window.frame.objects.find(o=>o.id===window.focusId));
  return <ModelPreview projectId="example" path="/model.glb" frame={window.frame} selected={selected}
    onSelect={select}/>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
`,resolveDir:fileURLToPath(new URL("../src",import.meta.url)),loader:"tsx"},
  write:false,bundle:true,outfile:"fixture.js",platform:"browser",format:"esm",jsx:"automatic",
  define:{"import.meta.env":'{"BASE_URL":"/"}',"process.env.NODE_ENV":'"production"'},
});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,
  args:["--enable-unsafe-swiftshader"]});
try{
  for(let i=0;i<files.length;i+=3){
    const [model,manifest,id]=files.slice(i,i+3);
    const frame=JSON.parse((await readFile(manifest,"utf8")).replace(/^\uFEFF/,"")).frames.find(f=>f.id===basename(model,".glb"));
    const page=await browser.newPage({viewport:{width:1080,height:620}});
    let requests=0;
    const errors=[];
    page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
    page.on("console",m=>{if(m.type()==="error"){errors.push(m.text());console.error(m.text())}});
    await page.addInitScript(([frame,id])=>{window.frame=frame;window.focusId=id;
      window.draws=[];document.addEventListener("plant:draw",e=>window.draws.push(e.detail))},[{...frame,hasModel:true},id]);
    await page.route("**/*",route=>{
      const path=new URL(route.request().url()).pathname;
      if(path==="/model.glb"){requests++;return route.fulfill({path:model})}
      if(path==="/")return route.fulfill({contentType:"text/html",body:'<!doctype html><html data-plant-measure><meta charset="utf-8"><style>body{margin:0;background:#17293e;font-family:Microsoft YaHei,sans-serif}</style><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script type="module" src="/fixture.js"></script></html>'});
      const file=outputFiles.find(f=>f.path.endsWith(path.slice(1)));
      return file?route.fulfill({contentType:path.endsWith(".css")?"text/css":"text/javascript",body:file.text}):route.abort();
    });
    await page.goto("http://127.0.0.1/");
    const btn=name=>page.getByRole("button",{name,exact:true});
    await btn("增强").waitFor({timeout:15000});
    await btn("定位所选设备").click();
    const snap=async mode=>{
      await page.mouse.move(10,400);
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
      return page.screenshot({path:process.env.PREVIEW_PATH?join(process.env.PREVIEW_PATH,(i/3)+"-"+mode+".png"):undefined});
    };
    const original=await snap("original");
    const pin=page.locator(".spp-preview-pin");
    const placement=await pin.getAttribute("style");
    await btn("增强").click();
    const enhanced=await snap("enhanced");
    assert.notDeepEqual(enhanced,original);
    assert.equal(await btn("增强").getAttribute("aria-pressed"),"true");
    assert.equal(await pin.getAttribute("style"),placement);
    await btn("原始").click();
    const restored=await snap("restored");
    const mismatch=await page.evaluate(async urls=>{
      const c=document.createElement("canvas"),ctx=c.getContext("2d");
      const [a,b]=await Promise.all(urls.map(async src=>{
        const img=new Image();img.src=src;await img.decode();
        c.width=img.width;c.height=img.height;ctx.drawImage(img,0,0);
        return ctx.getImageData(0,0,c.width,c.height).data;
      }));
      let max=0,count=0;
      for(let j=0;j<a.length;j++){const d=Math.abs(a[j]-b[j]);max=Math.max(max,d);if(d>2)count++}
      return {max,count};
    },[original,restored].map(b=>"data:image/png;base64,"+b.toString("base64")));
    console.log("Restoration",mismatch);
    assert.ok(mismatch.count<20,"Original pixels must be restored");
    await btn("增强").click();
    await btn("2D").click();
    await btn("3D").click();
    assert.equal(await btn("增强").getAttribute("aria-pressed"),"true");
    await btn("重置视角，显示全部").click();
    await snap("overview");
    assert.equal(requests,1);
    assert.deepEqual(errors,[]);
    console.log(frame.name,await page.evaluate(()=>window.draws.slice(-4).map(d=>[d.calls,d.triangles])));
    await page.close();
  }
}finally{await browser.close()}
