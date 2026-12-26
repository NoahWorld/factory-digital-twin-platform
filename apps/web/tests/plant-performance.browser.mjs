// Run against an authenticated, local production preview. No new simulations or writes.
// The browser context must use the local preview's normal signed-in session.
export async function measurePlant({ makePage, origin, projects, rounds = 3, sampleMs = 8000, progress = () => {} }) {
  if (!["localhost","127.0.0.1","[::1]"].includes(new URL(origin).hostname)) throw Error("Local preview only");
  if (projects.length !== 2 || projects[0].id === projects[1].id) throw Error("Choose two distinct SPP projects");
  const url = id => origin + "/#/plant-lines?project=" + encodeURIComponent(id);
  const result = { samples: [], playback: [] };
  async function open(id) {
    const page = await makePage();
    await page.addInitScript(() => {
      const mark = () => document.documentElement.setAttribute("data-plant-measure", "");
      if (document.documentElement) mark();
      else document.addEventListener("DOMContentLoaded", mark, { once:true });
      const m = window.plantMeasure = { draws:[], tasks:[] };
      document.addEventListener("plant:draw", e => {
        const row = {...e.detail, at:performance.now(), width:e.target.width, height:e.target.height};
        m.draws.push(row);
        requestAnimationFrame(() => {
          if (e.target.isConnected && e.target.getClientRects().length) row.present = performance.now();
        });
      });
      if (PerformanceObserver.supportedEntryTypes.includes("longtask")) {
        new PerformanceObserver(list => {
          for (const e of list.getEntries()) m.tasks.push({at:e.startTime, ms:e.duration});
        }).observe({ type:"longtask", buffered:true });
      }
    });
    await page.goto(url(id), {waitUntil:"commit"});
    return page;
  }
  async function measure(page, scene, type, round) {
    const sample = await page.evaluate(async ({id, type}) => {
      const m=window.plantMeasure;
      const start=type==="cold"?0:performance.now();
      if (type!=="cold") location.hash="/plant-lines?project="+encodeURIComponent(id);
      let first, stats;
      while (performance.now()-start<20000) {
        await new Promise(requestAnimationFrame);
        first ??= m.draws.find(d=>d.at>=start && d.projectId===id && d.mode==="3d" && d.present && d.triangles>0);
        if (!first) continue;
        const header=document.querySelector(".spp-forecast");
        if (!header || header.querySelector("[data-busy=true]")) continue;
        if (!header.querySelector(".spp-output strong") || !document.querySelector(".spp-replay-track")) {
          throw Error("This scenario requires an existing baseline with output and playback");
        }
        stats=performance.now();
        break;
      }
      if (!first || !stats) throw Error("No complete 3D first frame and metrics for "+id);
      const script=[...document.scripts].find(s=>s.src.includes("/assets/"));
      if (!script) throw Error("Production build required");
      const canvas=document.querySelector(".spp-preview canvas");
      const gl=canvas.getContext("webgl2");
      const ext=gl.getExtension("WEBGL_debug_renderer_info");
      const gpu=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):"unknown";
      return {firstMs:Math.round(first.present-start),readyMs:Math.round(stats-start),
        cssSize:[innerWidth,innerHeight],drawingBuffer:[first.width,first.height],gpu,
        calls:first.calls,triangles:first.triangles,build:script.src.split("/").pop(),
        output:document.querySelector(".spp-output strong").innerText};
    },{id:scene.id,type});
    result.samples.push({scene:scene.name,type,round,...sample});
    progress([type,scene.name,round,sample.firstMs,sample.readyMs]);
    await page.waitForTimeout(450);
  }
  for (let round=1;round<=rounds;round++) {
    for (const [a,b] of [projects,[...projects].reverse()]) {
      const page=await open(a.id);
      try {
        await measure(page,a,"cold",round);
        await measure(page,b,"switch",round);
        await measure(page,a,"return",round);
      } finally { await page.context().close(); }
    }
  }
  for (const item of projects) {
    const p=await open(item.id);
    try {
      const button=name=>p.getByRole("button",{name,exact:true});
      await button("播放动画").waitFor();
      await p.waitForFunction(()=>window.plantMeasure.draws.some(d=>d.present));
      if (item.seconds!==undefined) {
        await p.getByLabel("仿真时长（秒）",{exact:true}).fill(String(item.seconds));
        await p.waitForFunction(n=>document.querySelector('.spp-replay-track input')?.max===String(n),item.seconds);
      }
      await p.waitForTimeout(650);
      const switches=await p.evaluate(async()=>{
        const times={};
        for (const mode of ["2d","3d"]) {
          const start=performance.now();
          const b=Array.from(document.querySelectorAll(".spp-preview-tools button")).find(b=>b.textContent===mode.toUpperCase());
          if(!b || b.disabled) throw Error("Missing "+mode);
          b.click();
          let frame;
          while(performance.now()-start<12000) {
            await new Promise(requestAnimationFrame);
            frame=window.plantMeasure.draws.find(d=>d.at>=start&&d.mode===mode&&d.present);
            if(frame) break;
          }
          if (!frame) throw Error("View did not render "+mode);
          times[mode]=Math.round(frame.present-start);
        }
        return times;
      });
      if (item.from) await p.locator(".spp-replay-track input").evaluate((el,from)=>{
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(el,String(from));
        el.dispatchEvent(new Event("input",{bubbles:true}));
      },item.from);
      await p.waitForTimeout(600);
      const idle=await p.evaluate(async()=>{
        const d=window.plantMeasure.draws, before=d.length;
        await new Promise(done=>setTimeout(done,1000));return d.length-before;
      });
      await button("播放动画").click();
      await p.waitForTimeout(450);
      const stats=await p.evaluate(async ms=>{
        const m=window.plantMeasure;
        const mem=()=>performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576):null;
        const input=document.querySelector(".spp-replay-track input");
        const first=+input.value, started=performance.now(), heapStartMB=mem();
        const times=[],values=[];
        while(performance.now()-started<ms) {
          await new Promise(requestAnimationFrame);
          times.push(performance.now());
          if(+input.value!==values.at(-1))values.push(+input.value);
        }
        const ended=performance.now(), elapsedMs=ended-started;
        const draws=m.draws.filter(d=>d.at>=started&&d.at<ended&&d.mode==="3d");
        const rate=n=>+(n*1000/elapsedMs).toFixed(2);
        const gaps=draws.slice(1).map((d,i)=>+(d.at-draws[i].at).toFixed(1)).sort((a,b)=>a-b);
        if(!draws.length||first===+input.value) throw Error("No active playback");
        return {elapsedMs:Math.round(elapsedMs),startSeconds:+first.toFixed(2),endSeconds:+(+input.value).toFixed(2),
          speed:document.querySelector(".spp-speed").innerText,heapStartMB,heapEndMB:mem(),
          drawHz:rate(draws.length),rafHz:rate(times.length),cursorHz:rate(values.length-1),
          drawCount:draws.length, p95GapMs:gaps[Math.ceil(gaps.length*.95)-1],maxGapMs:gaps.at(-1),
          longTasks:m.tasks.filter(t=>t.at>=started&&t.at<ended).length,
          maxCalls:Math.max(...draws.map(d=>d.calls)),maxTriangles:Math.max(...draws.map(d=>d.triangles)),
          intervals:gaps};
      },sampleMs);
      await button("暂停动画").click();
      // Keep the camera moving to distinguish render capacity from an unchanged
      // discrete replay frame. A small alternating wheel delta prevents zoom drift.
      const navigation=await p.evaluate(async()=>{
        const canvas=document.querySelector(".spp-preview-surface canvas");
        const r=canvas.getBoundingClientRect();
        const events=window.plantMeasure.draws;
        const start=performance.now();
        let i=0;
        while (performance.now()-start<3200) {
          await new Promise(requestAnimationFrame);
          canvas.dispatchEvent(new WheelEvent("wheel",{deltaY:(i++%20<10?1:-1)*3,
            clientX:r.left+r.width/2,clientY:r.top+r.height/2,bubbles:true,cancelable:true}));
        }
        const end=performance.now();
        const frames=events.filter(e=>e.at>start && e.mode==="3d");
        if(frames.length<2) throw Error("Camera did not redraw during zoom");
        const gaps=frames.slice(1).map((d,i)=>d.at-frames[i].at).sort((a,b)=>a-b);
        return {durationMs:Math.round(end-start),draws:frames.length,
          drawHz:+(frames.length*1000/(end-start)).toFixed(2),p95GapMs:+gaps[Math.ceil(gaps.length*.95)-1].toFixed(1)};
      });
      result.playback.push({scene:item.name,navigation,switches,idleDrawsIn1s:idle,...stats});
      progress([item.name,JSON.stringify(switches),navigation.drawHz,stats.drawHz,stats.cursorHz,stats.rafHz,stats.maxCalls,stats.maxTriangles]);
    }finally{await p.context().close()}
  }
  return result;
}
