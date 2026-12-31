import { auditDownload } from "../auditDownload.ts";
import { count, evaluateTrial, increments, parameters, signed, standardFor, trial, type Origin, type ShiftResult, type Trial } from "./study.ts";

const css=`
:root{--ink:#132c42;--navy:#0c2a43;--teal:#047966;--muted:#50687b;--line:#d7e1e9;--blue:#146baf}
*{box-sizing:border-box}
body{margin:0;background:#e5edf3;color:var(--ink);font:14px/1.55 "Microsoft YaHei UI","Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums}
main{max-width:910px;margin:24px auto;padding:34px 42px;background:white;box-shadow:0 7px 32px #13385314}
h1,h2,p,dl,dd{margin:0}h1{font-size:27px;letter-spacing:1px;margin:10px 0 4px}h2{font-size:16px;margin:18px 0 8px}
h2 b{color:var(--blue);font:700 13px Arial;margin-right:12px}
header{border-top:5px solid var(--blue);padding-top:15px}
.top,.row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.top{font-size:12px;color:var(--muted)}.top strong{letter-spacing:1.5px;color:var(--blue)}
button{cursor:pointer;border:0;border-radius:6px;padding:8px 14px;background:var(--blue);color:white;font:inherit}
header p,footer,small{color:var(--muted);font-size:12px;overflow-wrap:anywhere}
dl{display:grid;grid-template-columns:repeat(4,1fr);background:var(--navy);padding:17px 0;margin:15px 0 0;color:white;border-radius:8px}
dl div{padding:0 20px;border-left:1px solid #4f697d}dl div:first-child{border:0}dt{font-size:12px;color:#bbd4e6}dd{font:bold 25px/1.35 Arial;margin-top:4px}
article{padding:14px 18px;background:#f0f7fc;border-left:3px solid var(--blue);margin:12px 0}
article strong{font-size:17px}article p{margin-top:4px;font-size:13px}em{font-style:normal;color:var(--teal)}.loss{color:#ae471f}
.grid{display:grid;grid-template-columns:.93fr 1.07fr;gap:24px}
table{width:100%;border-collapse:collapse;text-align:right;font-size:13px}
td,th{border-bottom:1px solid var(--line);padding:6px 9px;white-space:nowrap}
th{font-size:12px;font-weight:500;background:#eaf0f6;color:var(--muted)}:is(td,th):first-child{text-align:left}td:last-child{color:var(--blue);font-weight:bold}
.legend{font-size:12px;color:var(--muted)}i{display:inline-block;width:10px;height:10px;background:#aac2d6;margin:0 5px 0 14px;border-radius:2px}i:last-child{background:var(--blue)}
.chart{display:flex;align-items:end;justify-content:space-around;height:126px;margin:8px 0 0;border-bottom:1px solid #abc1d1;background:repeating-linear-gradient(to top,#eff4f7 0 1px,transparent 1px 30px)}
.group{display:flex;align-items:end;justify-content:center;gap:5px;height:100%;flex:1}
.bar{position:relative;width:25%;border-radius:3px 3px 0 0;background:#aac2d6}.bar:last-child{background:var(--blue)}
.bar span{position:absolute;bottom:100%;left:50%;transform:translateX(-50%);font:11px/18px Arial;color:var(--muted)}
.hourly{table-layout:fixed;font-size:12px}.hourly td,.hourly th{text-align:center;padding:5px 0}
.axis{display:flex}.axis small{text-align:center;flex:1;padding:4px 0 8px}
footer{margin-top:14px;padding-top:10px;border-top:1px solid var(--line);font-size:11px}
footer p{margin:3px 0}footer code{font-size:10px;word-break:break-all}
@media screen and (max-width:735px){main{margin:0;padding:16px}.grid,dl{grid-template-columns:1fr 1fr;row-gap:10px}.grid{grid-template-columns:1fr}.bar:not(:last-child) span{display:none}.scroll{overflow:auto}.hourly{min-width:590px}dl div{padding:0 11px}td,th{padding:5px}h1{font-size:22px}}
@page{size:A4;margin:11mm 12mm}
@media print{body{background:white;print-color-adjust:exact;-webkit-print-color-adjust:exact}main{max-width:none;margin:0;padding:0;box-shadow:none}button{display:none}h2{margin:13px 0 6px}header{padding-top:10px}dl{padding:13px 0;margin-top:11px}article{padding:10px 14px}.chart{height:110px}td,th{padding:5px 7px}footer{margin-top:10px}}
`;

function escape(text:string) {
  return text.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
}
function table(rows:string[][],cls="") {
  return `<table class="${cls}">`+rows.map((row,i)=>{
    const tag=i?"td":"th";
    return "<tr>"+row.map(c=>`<${tag}>${escape(c)}</${tag}>`).join("")+"</tr>";
  }).join("")+"</table>";
}

export function reportHtml(run:Trial,base:Trial|undefined,goal:number|undefined,origin:Origin) {
  const r=evaluateTrial(run,base,goal);
  const label=origin.source==="本地推演"?"本地推演":"Plant Simulation · "+origin.source.slice(6);
  const heading=run.name+" · 8 小时仿真验证报告";
  const totals=increments(run), ref=base?increments(base):[];
  const peak=Math.max(1,...totals,...ref);
  const bar=(n:number)=>`<div class="bar" style="height:${(n/peak*81).toFixed(2)}%"><span>${n}</span></div>`;
  const rows=[["整点",...totals.map((_,i)=>(i+1)+" h")]];
  if (base) rows.push(["对照累计",...base.hourly.map(count)]);
  rows.push(["本案累计",...run.hourly.map(count)]);
  if (base) rows.push(["累计差额",...run.hourly.map((v,i)=>signed(v-base.hourly[i]))]);
  const details=(name:string,get:(item:Trial)=>string)=>[name,...(base?[get(base)]:[]),get(run)];
  const trace=(item:Trial)=>escape(item.name+" · "+item.runId+(item.exportedAt?" · "+new Date(item.exportedAt).toLocaleString("zh-CN",{hour12:false}):""));
  const title=r.diff===undefined?"班次下板 "+count(run.out)+" 块":"相对对照"+r.change;
  const cells=[
    ["完成下板（块）",count(run.out)],["平均每小时（块）",count(run.out/8)],
    ["班末在制（块）",count(run.inLine)],[goal?"班次目标（块）":"对照下板（块）",goal?count(goal):base?count(base.out):"—"],
  ];
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escape(heading)}</title><style>${css}</style></head><body><main>
  <header><div class="top"><strong>SMT  /  01　　工艺验证</strong><span>${escape(label)}　·　${new Date().toLocaleDateString("zh-CN")}</span>
  <button onclick="window.print()">打印 / 存为 PDF</button></div>
  <h1>${escape(heading)}</h1><p>本案　${trace(run)}</p>${base?`<p>对照　${trace(base)}</p>`:""}</header>
  <dl>${cells.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
  <article><strong>${escape(title)}${r.goal?`　<em class="${goal!==undefined && goal>run.out?"loss":""}">${r.goal}</em>`:""}</strong>
  <p>${escape(r.setup+r.constraint+r.wip+r.caution)}</p></article>
  <div class="grid"><section><h2><b>01</b>工艺参数</h2>${table([details("参数",v=>v===run?"本案":"对照"),
    ...parameters.map(([key,name,unit])=>details(name+"（"+unit+"）",v=>String(v.settings[key])))])}</section>
  <section><h2><b>02</b>产线表现</h2>${table([details("指标",v=>v===run?"本案":"对照"),
    details("上板（块）",v=>count(v.loaded)),details("首板下线（秒）",v=>v.first===undefined?"—":count(v.first)),
    details("下板（块）",v=>count(v.out)),details("在制（块）",v=>count(v.inLine))])}</section></div>
  <div class="row"><h2><b>03</b>分小时下板量（块）</h2><span class="legend">${base?"<i></i>对照":""}<i></i>本案</span></div>
  <div class="chart">${totals.map((v,i)=>`<div class="group">${base?bar(ref[i]):""}${bar(v)}</div>`).join("")}</div>
  <div class="axis">${totals.map((_,i)=>`<small>${i+1} h</small>`).join("")}</div>
  <div class="scroll">${table(rows,"hourly")}</div>
  <footer><p><b>数据核对通过</b>　上板 = 下板 + 在制，8 个整点累计值非递减，末值与班次下板数一致。</p>
  <p>空线启动，单班 28,800 秒。若设置停检，AOI 从开班后第 30 分钟暂停。瓶颈按最长有效节拍推算，回流炉按进板间隔计算。结论仅适用于本次模型及工艺假设，尚未使用现场数据校准。</p>
  <p>${escape(label+(origin.version?" "+origin.version:"")+(origin.session?"　会话 "+origin.session:""))}</p>
  ${origin.modelSha256?`<p>模型 SHA-256　<code>${escape(origin.modelSha256)}</code></p>`:""}
  ${run.csvSha256?`<p>本案 CSV SHA-256　<code>${escape(run.csvSha256)}</code></p>`:""}
  ${base?.csvSha256?`<p>对照 CSV SHA-256　<code>${escape(base.csvSha256)}</code></p>`:""}
  </footer></main></body></html>`;
}

export function automaticReport(current:ShiftResult,choices:ShiftResult[],origin:Origin) {
  const base=standardFor(current,choices);
  return reportHtml(trial(current),base && trial(base),undefined,origin);
}

export function downloadReport(run:Trial,base:Trial|undefined,goal:number|undefined,origin:Origin) {
  const html=reportHtml(run,base,goal,origin);
  const url=URL.createObjectURL(new Blob([html],{type:"text/html;charset=utf-8"}));
  const link=document.createElement("a");
  link.href=url;
  link.download="SMT-验证报告-"+run.runId.replace(/[^A-Za-z0-9_-]/g,"-")+".html";
  auditDownload(link,"仿真报告",run.runId);
  window.setTimeout(()=>URL.revokeObjectURL(url),30000);
}
