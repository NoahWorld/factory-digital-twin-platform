import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

export const model = resolve(import.meta.dirname,'../../deploy/local/.local/line-demo/SMT-U2.glb');

export function loadFixture(path=model) {
  return JSON.parse(execFileSync('python3',[resolve(import.meta.dirname,'mapping.py'),path],{encoding:'utf8',stdio:'pipe'}));
}

export function sample(curves,sequence,at,n,fixed=-1680) {
  const shuttle = n < 0 ? fixed : 1680 - 140 * Math.abs(n%48-24);
  return {timestamp:new Date(at).toISOString(),shuttle,sequence,fan:(sequence%2400)*36,
    ...Object.fromEntries(Object.entries(curves).map(([name,curve])=>[name,curve[sequence%120]]))};
}

const marker="renderSceneFrame();\n      frameCount++;";
export const instrument={
 name:"c2-read-after-render",enforce:'pre',transform(code,id){
 if (!id.endsWith('/src/scene/scene-runtime.ts')) return;
 if (!code.includes(marker)) throw Error('render event missing');
 const changed=code.replace(marker,'renderSceneFrame();\n      if(twinRuntime && window.c2Read)window.c2Read(twinRuntime, renderer.info.render.calls);\n      frameCount++;');
 return {code:changed,map:null};
 }};

// Invoked in the browser. Keep this function self-contained for Playwright.
export function observe(scope=window) {
  scope.f=[];
  scope.c2Read=(rt,calls)=>{
    if (rt.bindings?.length!==21 || !calls) return;
    const snap=rt.attachment.source.getState().snapshot;
    const displacement=(name,axis)=>{
      const b=rt.bindings.find(binding=>binding.definition.id===name);
      const rel=b.record.model.matrixWorld.clone().invert().multiply(b.object.matrixWorld).multiply(b.rest.clone().invert());
      return Math.round(rel.elements[axis]*1e5)/100;
    };
    const p=snap?.points.shuttle;
    const row={
      ms:performance.now(), wall:Date.now(), sample:Date.parse(snap?.timestamp)||0,
      sequence:snap?.sequence, phase:rt.diagnostics.status, quality:p?.quality, target:p?.value,
      shuttle:displacement('transfer_shuttle',14), pcb:displacement('PCB_0',14),
      head:displacement('placer_head',12), headTarget:snap?.points.placer_head?.value,
      calls, retry:snap?.retryCount||0
    };
    scope.f.push(row);
    scope.last=row;
  };
}
