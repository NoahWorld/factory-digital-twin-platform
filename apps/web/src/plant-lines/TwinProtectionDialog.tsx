import {useEffect, useRef, useState} from "react";
import {request, errorMessage} from "../api";
import {useNotifications} from "../components/NotificationProvider";
import {projectPath, type PlantProject} from "./model";
import type {Sample,Samples} from "./monitor";
import "./twin-protection.css";

type Reading = {kind:string; value:string | number; masked?:boolean};
type Protection = {
  stats:{total:number; encrypted:number; protected_notes:number; pending_notes:number; db_tls:boolean};
  full:boolean; enabled:boolean; canMigrate:boolean; https:boolean; strict:boolean;
  current:Reading[]; viewer:Reading[];
};
const labels:Record<string,string>={state:"设备状态",count:"累计产量",variable:"回流焊温度",display:"生产批次"};
const channels:Record<string,string>={state:"设备状态",count:"累计产量",variable:"工艺变量",display:"显示文本",
  chart:"图表值",visible:"可见性",position:"位置",rotation:"姿态"};
const display=(reading:Reading)=>reading.value==="working"?"运行中":reading.value;

export function TwinProtectionDialog({project,close}:{project:PlantProject;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  const [data,setData]=useState<Protection>();
  const [latest,setLatest]=useState<Sample|null>();
  const [reading,setReading]=useState(false);
  const fetchRef=useRef<AbortController|null>(null);
  async function loadLatest(){
    const controller=new AbortController();
    fetchRef.current=controller;
    setReading(true);
    try{
      const response=await request<Samples>(projectPath(project.id)+"/monitor/samples?source=monitor&version="+project.version,
        {signal:controller.signal,cache:"no-store"});
      setLatest(response.samples[0]??null);
    }catch(reason){if(!controller.signal.aborted)notify.error(reason);}
    finally{if(!controller.signal.aborted)setReading(false);}
  }
  const [error,setError]=useState("");
  const [retry,refresh]=useState(0);
  const [confirming,confirm]=useState(false);
  const [done,progress]=useState<number>();
  const stopping=useRef(false);
  const notify=useNotifications();
  const path=projectPath(project.id)+"/monitor/protection";
  const version="?version="+project.version;
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>{stopping.current=true;fetchRef.current?.abort();dialog.close();};
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    setError("");
    request<Protection>(path+version,{signal:controller.signal,cache:"no-store"})
      .then(result=>{if(!controller.signal.aborted)setData(result);})
      .catch(e=>{if(!controller.signal.aborted)setError(errorMessage(e));});
    return ()=>controller.abort();
  },[path,version,retry]);

  async function migrate(){
    if(done!==undefined)return;
    stopping.current=false;
    confirm(false);
    let n=0;
    progress(0);
    try{
      do {
        const batch=await request<{frames:number;notes:number;more:boolean}>(path+"/migrate"+version,{method:"POST",body:"{}"});
        n+=batch.frames+batch.notes;
        progress(n);
        if(!batch.more)break;
      }while(!stopping.current);
      notify.success((stopping.current?"已暂停":"加密完成")+"，已处理 "+n+" 条记录。");
    }catch(e){notify.error(e);}
    finally{progress(undefined);refresh(x=>x+1);}
  }
  const stats=data?.stats;
  const pending=stats?stats.total-stats.encrypted+stats.pending_notes:0;
  return <dialog className="tp-dialog" aria-labelledby="tp-title" ref={ref}
    onCancel={e=>{if(done!==undefined){e.preventDefault();stopping.current=true;}else close();}}>
    <div className="tp-header">
      <div><h2 id="tp-title">孪生数据保护</h2><span>{project.name} · V{project.version}</span></div>
      <button type="button" aria-label="关闭" disabled={done!==undefined} onClick={close}>×</button>
    </div>
    <div className="tp-body">
      {error?<p role="alert">{error} <button className="secondary-button" onClick={()=>refresh(x=>x+1)}>重试</button></p>
      :!data||!stats?<p>正在读取保护状态…</p>:<>
        <div className="tp-stats">
          <div>接口连接<strong data-ok={data.https}>{data.https?"HTTPS":"HTTP"}</strong></div>
          <div>数据库连接<strong data-ok={stats.db_tls}>{stats.db_tls?"TLS 已启用":"未加密"}</strong></div>
          <div>传输策略<strong data-ok={data.strict}>{data.strict?"强制加密":"兼容模式"}</strong></div>
          <div>新增采样与备注<strong data-ok={data.enabled}>{data.enabled?"AES-256-GCM":"未配置密钥"}</strong></div>
        </div>
        <div className="tp-line">
          <h3>{latest===undefined?"测点可见范围":"最近一帧 · "+(latest?.restricted?"脱敏视图":"当前账号")}</h3>
          {latest===undefined&&<span className="tp-badge">模拟数据</span>}
          <button className="tp-link" disabled={reading} onClick={()=>latest===undefined?void loadLatest():setLatest(undefined)}>
            {reading?"读取中…":latest===undefined?"查看最新采样":"返回模拟对比"}</button>
        </div>
        {latest===null?<p>当前版本尚无现场采样。</p>:latest?<div className="tp-readings">
          <table><thead><tr><th>设备标识</th><th>测点类型</th><th>当前读数</th></tr></thead>
          <tbody>{latest.points.slice(0,12).map((point,index)=><tr key={index}><td title={point.frameId}>{point.objectId}</td>
          <td>{channels[point.kind]??"其他"}</td>
          <td data-masked={!!point.masked}>{point.value==="working"?"运行中":String(point.value)}</td></tr>)}</tbody></table>
          <p>{latest.points.length>12?"仅预览前 12 个测点 · ":""}{new Date(latest.at).toLocaleString("zh-CN",{hour12:false})} · {latest.encrypted?"已加密存储":"未加密存储"}</p>
        </div>:<table><thead><tr><th>测点</th><th>当前账号 · {data.full?"完整":"脱敏"}</th><th>只读成员</th></tr></thead>
          <tbody>{data.current.map((r,i)=><tr key={r.kind}><td>{labels[r.kind]}</td>
            <td data-masked={!!r.masked}>{display(r)}</td>
            <td data-masked={!!data.viewer[i].masked}>{display(data.viewer[i])}</td></tr>)}</tbody>
        </table>}
        <p>平台管理员和具备项目负责人权限的交付经理可查看完整监控值。其他成员仅保留标准状态、位置、姿态和可见性。历史回放与监控导出沿用相同规则。</p>
        <div className="tp-line"><h3>本版本存储</h3><button className="tp-link" disabled={done!==undefined}
          onClick={()=>{setLatest(undefined);refresh(x=>x+1);}}>刷新</button></div>
        <div className="tp-count">已加密采样 <b>{stats.encrypted} / {stats.total} 帧</b>　 已加密订单备注 <b>{stats.protected_notes} / {stats.pending_notes+stats.protected_notes} 条</b></div>
        {pending>0&&!data.enabled&&<p>有 {pending} 条记录尚未加密，请先由运维人员配置数据密钥。</p>}
        {data.canMigrate&&pending>0&&<div className="tp-line tp-migrate">
          {done!==undefined?<><span role="status">正在加密，已处理 {done} 条</span><button className="secondary-button" onClick={()=>{stopping.current=true;}}>暂停</button></>
          :confirming?<><span>已确认密钥备份可用？加密后需对应密钥才能读取。</span>
            <button className="secondary-button" onClick={()=>confirm(false)}>取消</button>
            <button className="primary-button" onClick={()=>void migrate()}>确认加密</button></>
          :<><span>还有 {pending} 条记录未加密</span><button className="secondary-button" onClick={()=>confirm(true)}>加密历史数据</button></>}
        </div>}
      </>}
    </div>
  </dialog>;
}
