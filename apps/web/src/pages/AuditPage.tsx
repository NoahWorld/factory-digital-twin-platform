import { useEffect, useRef, useState, type ReactNode } from "react";
import { ApiRequestError, apiUrl, UserFacingError, request } from "../api";
import { useNotifications } from "../components/NotificationProvider";
import "./AuditPage.css";

type EventRow = {
  operatorName?:string|null; resolvedOperator?:boolean; subject:string; description:string; remark:string|null;
  id:number; account:string|null; createdAt:string; action:string; category:string|null; userId:string;
  projectId:string|null; target:string|null; requestId:string; status:number|null; details:string;
  route:string|null; elapsedMs:number|null; peer:string|null;
};
type Policy = {months:number; polling:boolean; feed:boolean};
const base="/api/v1/audit-events";
const labels:Record<string,string>={
  quantity:"数量",device:"设备",key:"参数",frame:"框架",panelId:"面板编号",bytes:"文件字节数",resources:"资源数量",
  points:"点位数量",upserts:"新增或修改数",deletes:"删除数",kind:"类型",projectId:"项目编号",asset:"资产",product:"产品",
  ProcTime:"加工时间（秒）",SetupTime:"准备时间（秒）",Speed:"速度",Interval:"间隔",Number:"数量",Length:"长度",Capacity:"容量",
  viewer:"只读用户",editor:"编辑者",owner:"所有者",platform_admin:"平台管理员",delivery_manager:"交付负责人",
  "2d":"二维看板","3d":"三维场景",id:"对象编号",version:"版本",eventId:"事件编号",orderNumber:"订单号",live:"实时运行",frameId:"框架",name:"名称",previousName:"原名称",format:"格式",count:"数量",source:"来源",object:"对象",
  role:"角色",previousRole:"原角色",userId:"用户编号",months:"保护月数",polling:"记录轮询",revision:"版本",before:"修改前",after:"修改后",
  parameters:"设备参数",seconds:"仿真秒数",modules:"模块权限",projectType:"工程类型",previousCount:"原数量",runId:"记录编号"};
const result=(s:number|null)=>!s?"未记录":s<400?"成功":s===401||s===403?"拒绝":"失败";
const time=(v:string)=>new Date(v).toLocaleString("sv-SE",{timeZone:"Asia/Shanghai",hour12:false,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",fractionalSecondDigits:3});
function display(value:string|null,fallback:string) {
  return !value || /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(value) ? fallback : value;
}
type Actor={id:string;displayName:string;loginName:string|null;email:string};
function ActionTag({value}:{value:string|null}) {
  return <span className="au-tag" data-action={value??"其他"}>{value||"其他"}</span>;
}
function operator(row:EventRow) {
  return display(row.operatorName??null,"未记录");
}
function valueText(value:unknown):string {
  if(value==null||value==="")return "未记录";
  if(typeof value==="boolean")return value?"是":"否";
  if(Array.isArray(value))return value.map(valueText).join("、")||"无";
  if(typeof value==="object")return Object.entries(value).map(([k,v])=>(labels[k]??k)+" "+valueText(v)).join("，")||"无";
  return String(value);
}

type Field=[string,ReactNode];
function Fields({title,items,paired=false}:{title:string;items:Field[];paired?:boolean}) {
  if(!items.length)return null;
  return <section className="au-group"><h3>{title}</h3>
    <dl className={paired?"au-fields au-paired":"au-fields"}>{items.map(([label,value])=>
      <div key={label}><dt>{label}</dt><dd>{value??"未记录"}</dd></div>)}</dl>
  </section>;
}

function BusinessFields({row}:{row:EventRow}) {
  const data:Record<string,unknown>=JSON.parse(row.details||"{}")??{};
  const simple:Field[]=[],wide:Field[]=[];
  for(const [key,value] of Object.entries(data)){
    if(key==="parameters"&&Array.isArray(value))continue;
    const text=valueText(value);
    const formatted=["role","previousRole","projectType"].includes(key)?labels[text]??text:text;
    const fields=key==="runId"||key.endsWith("Id")||key==="id"||formatted.length>16||typeof value==="object"?wide:simple;
    fields.push([labels[key]??key,formatted]);
  }
  const params=Array.isArray(data.parameters)?data.parameters:[];
  return <>
    <Fields title="业务信息" items={[...simple,...wide]}/>
    {params.length>0&&<section className="au-group"><h3>设备参数变更</h3>
      <table className="au-params"><thead><tr>{["框架","设备","参数","修改前","修改后"].map(t=><th key={t}>{t}</th>)}</tr></thead>
      <tbody>{params.map((p,i)=><tr key={i}>
        <td>{valueText(p.frame)}</td><td>{valueText(p.device)}</td><td>{labels[p.key]??valueText(p.key)}</td>
        <td>{valueText(p.before)}</td><td>{valueText(p.after)}</td>
      </tr>)}</tbody></table>
    </section>}
  </>;
}

function EventDialog({row,close}:{row:EventRow;close:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=ref.current!;dialog.showModal();return ()=>dialog.close();},[]);
  const ids:Field[]=[["事件标识",row.action],["接口",row.route]];
  if(row.target)ids.push(["对象路径",row.target]);
  if(row.projectId)ids.push(["项目编号",row.projectId]);
  if(row.userId)ids.push(["用户编号",row.userId]);
  ids.push(["请求编号",row.requestId]);
  return <dialog ref={ref} className="au-dialog" aria-labelledby="au-title" onCancel={close}>
    <div className="au-heading"><h2 id="au-title">操作详情</h2>
      <button aria-label="关闭" onClick={close}>×</button></div>
    <div className="au-body">
      <div className="au-summary"><strong>{row.remark||row.description}</strong>
        <span className={!row.status?"au-muted":row.status<400?"au-ok":"au-bad"}>{result(row.status)}</span></div>
      {row.action==="client.export"&&<p>浏览器已触发下载，登记结果仅表示上报状态。</p>}
      {row.status===403&&<p>访问被拒绝，当前账号无操作权限。</p>}
      <Fields title="基本信息" paired items={[
        ["操作人",operator(row)],["操作对象",row.subject],
        ["操作时间",time(row.createdAt).replace(",",".")],["操作类型",<ActionTag value={row.category}/>],
        ["事件编号","#"+row.id],["状态码",row.status?"HTTP "+row.status:null],
        ["来源 IP",row.peer],["请求耗时",row.elapsedMs!=null?row.elapsedMs+" ms":null]
      ]}/>
      {row.resolvedOperator&&<p>此条记录的操作人姓名取自当前账号资料。</p>}
      <BusinessFields row={row}/>
      <Fields title="技术信息" items={ids}/>
    </div>
  </dialog>;
}
function formValues(form:HTMLFormElement){
  return Array.from(new FormData(form),([key,value])=>[key,String(value)]);
}

function queryParams(form:HTMLFormElement){
  const params=new URLSearchParams();
  for(const [key,value] of formValues(form))if(value)
    params.set(key,key==="from"||key==="to"?new Date(value).toISOString():value);
  return params;
}

function Filters({defaults}:{defaults?:URLSearchParams}){
  const field=(name:string,label:string,control:ReactNode)=>defaults
    ? <label className={"au-field-"+name}>{label}{control}</label> : control;
  return <>
    {field("q","关键字",<input aria-label="关键字" type="search" name="q" defaultValue={defaults?.get("q")??""} placeholder="操作人、对象或操作备注" maxLength={160}/>)}
    {field("category","动作",<select name="category" defaultValue={defaults?.get("category")??""} aria-label="操作类型"><option value="">全部动作</option>{["查询","新增","修改","删除","导入","导出","认证","执行","其他"].map(t=><option key={t}>{t}</option>)}</select>)}
    {field("result","结果",<select name="result" defaultValue={defaults?.get("result")??""} aria-label="执行结果"><option value="">全部结果</option>{["成功","拒绝","失败","未记录"].map(t=><option key={t}>{t}</option>)}</select>)}
    {field("from","起始时间（本地）",<input type="datetime-local" name="from" defaultValue={defaults?.get("from")??""} aria-label="起始时间（本地）"/>)}
    {!defaults&&"至"}
    {field("to","截止时间（不含）",<input type="datetime-local" name="to" defaultValue={defaults?.get("to")??""} aria-label="截止时间（本地，不含）"/>)}
  </>;
}

// Keep the download outside the route tree. The browser streams attachments to disk.
function startDownload(params:URLSearchParams,notify:ReturnType<typeof useNotifications>){
  const frame=document.createElement("iframe");
  frame.hidden=true;
  frame.title="审计 CSV 下载";
  frame.src=apiUrl(base+"/export?"+params);
  const cleanup=()=>frame.remove();
  frame.onload=()=>{
    // Attachments go to the download manager. An HTML/JSON response is an error.
    if(frame.contentDocument?.URL==="about:blank")return;
    let message="导出失败，请检查登录状态或稍后重试。";
    try{
      const error=JSON.parse(frame.contentDocument?.body.textContent||"{}");
      if(error.error==="invalid_filter")message="导出条件无效，请检查筛选项和后端版本。";
      if(error.error==="export_busy")message="导出任务较多，请稍后重试。";
    }catch{/* Non-JSON gateway error. */}
    notify.error(new UserFacingError(message),{key:"audit-download"});
    cleanup();
  };
  document.body.append(frame);
  window.setTimeout(cleanup,30*60*1000);
  notify.info("正在导出 CSV，可继续使用其他页面。请在浏览器下载列表查看进度。",{key:"audit-download"});
}

function ExportDialog({filters,snapshot,close}:{filters:URLSearchParams;snapshot:string;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  const notify=useNotifications();
  useEffect(()=>{const dialog=ref.current!;dialog.showModal();return ()=>dialog.close();},[]);
  return <dialog ref={ref} className="au-dialog au-export" aria-labelledby="export-title" onCancel={close}>
    <div className="au-heading"><h2 id="export-title">导出操作日志 CSV</h2>
      <button aria-label="关闭" onClick={close}>×</button></div>
    <form className="au-body" onSubmit={e=>{
      e.preventDefault();
      const q=queryParams(e.currentTarget);
      const limit=Number(q.get("limit"));
      if(!Number.isSafeInteger(limit)||(limit!==-1&&limit<1)){
        notify.warning("导出条数请填写正整数或 -1。");return;
      }
      const from=q.get("from"),to=q.get("to");
      if(from&&to&&Date.parse(from)>=Date.parse(to)){
        notify.warning("截止时间须晚于起始时间。");return;
      }
      q.set("limit",String(limit));
      if(snapshot&&snapshot!=="legacy")q.set("snapshot",snapshot);
      close();
      startDownload(q,notify);
    }}>
      <div className="au-export-fields">
        <Filters defaults={filters}/>
        <label>导出条数（-1 表示不限）<input name="limit" type="number" min={-1} step={1} required defaultValue={1000}/></label>
      </div>
      <p className="au-muted">从最新记录开始导出，范围不限于当前页。这里的条件不会改变列表。</p>
      <div className="au-dialog-actions">
        <button type="button" className="secondary-button" onClick={close}>取消</button>
        <button className="primary-button">开始导出</button>
      </div>
    </form>
  </dialog>;
}

const pageSizes=[50,100,200,500];

export function AuditPage() {
  const settings=useRef<HTMLDialogElement>(null);
  const [panel,setPanel]=useState<"审计策略"|"日志对接">("审计策略");
  const [rows,setRows]=useState<EventRow[]>([]);
  const [dialog,open]=useState<EventRow>();
  const [customSize,setCustomSize]=useState(false);
  const [paging,setPaging]=useState({page:1,size:pageSizes[0],total:0,snapshot:""});
  const {page,size,total,snapshot}=paging;
  const pages=Math.max(1,Math.ceil(total/size));
  const first=Math.max(1,Math.min(page-2,pages-4));
  const grid=useRef<HTMLDivElement>(null);
  const sequence=useRef(0);
  const directory=useRef<Promise<Map<string,Actor>>|null>(null);
  const legacy=useRef<{rows:EventRow[];more:boolean}|undefined>(undefined);
  const [policy,configure]=useState<Policy>();
  const [params,setParams]=useState("");
  const notify=useNotifications();
  const [readingPolicy,setReadingPolicy]=useState(false);
  const [saving,setSaving]=useState(false);
  const [busy,setBusy]=useState(false);
  async function load(query:string,next=1,limit=size,upper="") {
    const number=++sequence.current;
    setBusy(true);
    try {
      const q=new URLSearchParams(query);
      q.set("page",String(next));q.set("size",String(limit));
      if(upper)q.set("snapshot",upper);
      type Page={events:EventRow[];page:number;total:number;snapshot:string};
      const fetchLegacy=(before?:number)=>request<Page>(base+"?"+query+(before?"&before="+before:""));
      let data:Page;
      if(upper==="legacy" && legacy.current){
        const cached=legacy.current;
        data={events:cached.rows,total:cached.rows.length,page:next,snapshot:"legacy"};
      }else{
        try{data=await request<Page>(base+"?"+q);}
        catch(reason){
          if(!(reason instanceof ApiRequestError)||reason.code!=="invalid_filter")throw reason;
          data=await fetchLegacy();
        }
        if(number!==sequence.current)return;
        if(data.total==null){
          legacy.current={rows:data.events,more:data.events.length===100};
          data={...data,page:1,total:data.events.length,snapshot:"legacy"};
        }else legacy.current=undefined;
      }
      if(data.snapshot==="legacy" && legacy.current){
        const cached=legacy.current;
        while(next*limit>cached.rows.length && cached.more){
          const last=cached.rows[cached.rows.length-1].id;
          const older=(await fetchLegacy(last)).events.filter(e=>e.id<last);
          if(number!==sequence.current)return;
          cached.rows.push(...older);
          cached.more=older.length===100;
        }
        data.total=cached.rows.length;
        const {legacyDisplay}=await import("./legacyAudit");
        data.page=Math.min(next,Math.max(1,Math.ceil(data.total/limit)));
        data.events=data.events.slice((data.page-1)*limit,data.page*limit).map(e=>({...e,...legacyDisplay(e)}));
      }
      // Older servers only returned the actor ID. Resolve it once per page visit, never from the target user.
      if(data.events.some(e=>e.operatorName===undefined && e.userId)){
        directory.current??=request<{users:Actor[]}>("/api/v1/users")
          .then(({users})=>new Map(users.map(user=>[user.id,user])))
          .catch(()=>{directory.current=null;return new Map<string,Actor>();});
        const users=await directory.current;
        data.events=data.events.map(e=>{
          const actor=users.get(e.userId);
          if(!actor||e.operatorName!==undefined)return e;
          return {...e,operatorName:actor.displayName,resolvedOperator:true,
            account:e.account&&e.account!=="历史账号"&&e.account!==e.userId?e.account:actor.loginName||actor.email};
        });
      }
      if(number!==sequence.current)return;
      grid.current?.scrollTo(0,0);
      setParams(query);setRows(data.events);
      setPaging({page:data.page,size:limit,total:data.total,snapshot:data.snapshot});
    } catch(e){if(number===sequence.current)notify.error(e);}
    finally{if(number===sequence.current)setBusy(false);}
  }
  function go(next:number){void load(params,next,size,snapshot);}
  useEffect(()=>{
    void load("");
    return ()=>{sequence.current++;};
  },[]);
  async function readPolicy(){
    if(readingPolicy)return;
    configure(undefined);
    setReadingPolicy(true);
    try{configure(await request<Policy>(base+"/policy"));}
    catch(reason){notify.error(reason,{key:"audit-policy-read"});}
    finally{setReadingPolicy(false);}
  }
  const [exportFilters,setExportFilters]=useState<URLSearchParams>();
  return <section className="workspace-content audit-view" aria-label="操作日志">
    <div className="au-list">
      <form className="au-search" onSubmit={e=>{
        e.preventDefault();
        void load(queryParams(e.currentTarget).toString());
      }}>
        <Filters/>
        <button className="primary-button" disabled={busy}>查询</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={e=>{e.currentTarget.form?.reset();void load("");}}>重置</button>
        <div className="au-tools">
          {(["审计策略","日志对接"] as const).map(name=>
            <button type="button" key={name} className={name==="审计策略"?"secondary-button au-policy":"secondary-button au-feed"} aria-haspopup="dialog" onClick={()=>{
              setPanel(name);
              settings.current?.showModal();
              void readPolicy();
            }}>{name}</button>)}
          <button type="button" className="secondary-button" disabled={busy} onClick={e=>setExportFilters(new URLSearchParams(formValues(e.currentTarget.form!)))}>导出 CSV</button>
        </div>
      </form>
      <div ref={grid} className="au-grid" aria-busy={busy}><table>
        <colgroup>
          <col style={{width:"20%"}}/><col style={{width:"13%"}}/><col style={{width:"19%"}}/>
          <col style={{width:"11%"}}/><col/><col style={{width:"10%"}}/><col style={{width:"8%"}}/>
        </colgroup>
        <thead><tr>{["时间（北京时间）","操作人","操作对象","动作","操作备注","结果","操作"].map(t=><th key={t}>{t}</th>)}</tr></thead>
      <tbody>{rows.map(e=><tr key={e.id}>
        <td>{time(e.createdAt).slice(0,19)}</td><td title={operator(e)} className="au-actor">{operator(e)}</td>
        <td title={display(e.subject,"业务对象")}>{display(e.subject,"业务对象")}</td>
        <td><ActionTag value={e.category}/></td><td title={e.remark||e.description}>{e.remark||e.description||"业务操作"}</td>
        <td><b className={!e.status?"au-muted":e.status<400?"au-ok":"au-bad"}>{result(e.status)}</b></td>
        <td><button onClick={()=>open(e)}>详情</button></td>
      </tr>)}</tbody></table>
      {!rows.length&&<p>{busy?"正在查询…":"没有符合条件的记录"}</p>}</div>
      <nav className="au-pages" aria-label="审计日志分页">
        <span>{snapshot==="legacy"&&legacy.current?.more?"已加载":"共"} {total} 条</span>
        <select aria-label="每页条数" disabled={busy} value={customSize?"custom":size} onChange={e=>{
          const value=e.target.value;
          setCustomSize(value==="custom");
          if(value!=="custom")void load(params,1,Number(value),snapshot);
        }}>
          {pageSizes.map(n=><option key={n} value={n}>{n} 条 / 页</option>)}
          {!pageSizes.includes(size)&&<option value={size}>{size} 条 / 页</option>}
          <option value="custom">自定义…</option>
        </select>
        {customSize&&<form className="au-size" onSubmit={e=>{
          e.preventDefault();
          const count=Number(new FormData(e.currentTarget).get("count"));
          setCustomSize(false);
          if(count!==size)void load(params,1,count,snapshot);
        }}>
          <input autoFocus aria-label="自定义每页条数" name="count" type="number" min={1} max={1000} required
            defaultValue={size} onFocus={e=>e.target.select()} onKeyDown={e=>{if(e.key==="Escape")setCustomSize(false);}}/>
          条 / 页
          <button disabled={busy}>确定</button>
          <button type="button" onClick={()=>setCustomSize(false)}>取消</button>
        </form>}
        <button disabled={busy||page===1} onClick={()=>go(page-1)}>上一页</button>
        {first>1&&<><button disabled={busy} onClick={()=>go(1)}>1</button>{first>2&&"…"}</>}
        {Array.from({length:Math.min(5,pages)},(_,i)=>first+i).map(n=><button key={n} aria-current={page===n?"page":undefined} disabled={busy||page===n} onClick={()=>go(n)}>{n}</button>)}
        {first+4<pages&&<>{first+5<pages&&"…"}<button disabled={busy} onClick={()=>go(pages)}>{pages}</button></>}
        <button disabled={busy||page===pages&&!legacy.current?.more} onClick={()=>go(page+1)}>下一页</button>
        <form onSubmit={e=>{e.preventDefault();go(Number(new FormData(e.currentTarget).get("jump")))}}>
          跳至 <input key={page} aria-label="目标页" name="jump" type="number" required min={1} max={pages} defaultValue={page}/> 页
          <button disabled={busy}>跳转</button></form>
      </nav>
      {exportFilters&&<ExportDialog filters={exportFilters} snapshot={snapshot} close={()=>setExportFilters(undefined)}/>}
      {dialog&&<EventDialog row={dialog} close={()=>open(undefined)}/>}
    </div>
    <dialog ref={settings} className="au-dialog au-settings" aria-labelledby="au-settings-title"
      onCancel={e=>{if(saving)e.preventDefault();}}>
      <div className="au-heading">
        <h2 id="au-settings-title">{panel}</h2>
        <button aria-label="关闭" disabled={saving} onClick={()=>settings.current?.close()}>×</button>
      </div>
      <div className="au-body">
        {!policy&&<button className="secondary-button" disabled={readingPolicy}
          onClick={()=>void readPolicy()}>{readingPolicy?"正在加载…":"重新加载"}</button>}
        {panel==="审计策略"&&policy&&<form className="au-card" onSubmit={async e=>{
          e.preventDefault();
          if(saving)return;
          setSaving(true);
          try{
            await request(base+"/policy",{method:"PUT",body:JSON.stringify({months:policy.months,polling:policy.polling})});
            settings.current?.close();
            notify.success("审计策略已保存。",{key:"audit-policy-save"});
          }catch(reason){notify.error(reason,{key:"audit-policy-save"});}
          finally{setSaving(false);}
        }}>
          <h2>日志留存与采集范围</h2>
          <label>最低保护期（月） <input type="number" disabled={saving} min={6} max={120} required value={policy.months||""} onChange={e=>configure({...policy,months:Number(e.target.value)})}/></label>
          <p>数据库阻止删除保护期内的审计记录，期满后不会自动清除。最低保护期为 6 个月。</p>
          <label><input type="checkbox" disabled={saving} checked={policy.polling} onChange={e=>configure({...policy,polling:e.target.checked})}/> 记录成功的实时状态、运行快照及最新监控采样轮询</label>
          <p>默认记录已登录用户的业务请求和拒绝结果。采集时省略请求正文、密码、会话凭据和 URL 查询参数。</p>
          <div className="au-dialog-actions">
            <button type="button" className="secondary-button" disabled={saving} onClick={()=>settings.current?.close()}>取消</button>
            <button className="primary-button" disabled={saving}>{saving?"保存中…":"保存策略"}</button>
          </div>
        </form>}
        {panel==="日志对接"&&policy&&<div className="au-card">
          <h2>安全平台采集　<small>{policy.feed?"已配置只读凭据":"未启用"}</small></h2>
          <code>GET /api/v1/audit-events/feed?after=0</code>
          <p>应用日志由园区采集器使用独立 Bearer 凭据读取。按事件编号升序返回，每批最多 100 条，省略业务详情。</p>
          <p>采集器应使用 HTTPS，按编号去重并定期回查。凭据通过服务端 AUDIT_FEED_TOKEN 配置，仅适用于默认租户。</p>
          <h3>数据库原生日志</h3><p>由数据库管理员启用登录、授权及敏感对象访问审计，通过园区日志代理单独转发。接收状态以安全平台回执为准。</p>
        </div>}
      </div>
    </dialog>
  </section>;
}
