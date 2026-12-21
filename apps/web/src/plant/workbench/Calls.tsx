import { useEffect, useRef, useState } from "react";
import { Icon } from "../controls";
import type { Entry } from "./bridge";

function Body({entry,close}:{entry:Entry;close:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal();},[]);
  return <dialog className="fh-dialog" ref={dialog} onClose={close} aria-labelledby="fh-detail">
    <header><h2 id="fh-detail">{entry.title}</h2><code>POST {entry.url}</code>
      <button aria-label="关闭详情" onClick={()=>dialog.current?.close()}><Icon name="close"/></button>
    </header>
    <div className="fh-json">
      <section><h3>请求体</h3><pre>{JSON.stringify(entry.body,null,2)}</pre></section>
      <section><h3>响应体 <span>{entry.status || "未收到响应"} · {entry.elapsed} ms</span></h3>
        {entry.error && <p role="alert">{entry.error}</p>}
        <pre>{JSON.stringify(entry.data,null,2)}</pre></section>
    </div>
  </dialog>;
}
export function Calls({entries,detail,open,clear}:{
  entries:Entry[];detail:Entry|null;open:(entry:Entry|null)=>void;clear:()=>void;
}) {
  const [expanded,setExpanded]=useState(false);
  return <section className="fh-calls" data-expanded={expanded}>
    <header><Icon name="link" size={16}/><strong>API 调用记录</strong>
      <small>自动同步每 5 秒记录一次</small>
      <button disabled={!entries.length} onClick={clear}>清空</button>
      <button aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?"收起":"展开"}</button>
    </header>
    <div className="fh-table">
      {!entries.length && <p>测试连接或发送请求后，可在这里查看请求体和响应体。</p>}
      {entries.map((entry,i)=>
        <button key={entry.time+"-"+i} onClick={()=>open(entry)}>
          <time>{new Date(entry.time).toLocaleTimeString("zh-CN",{hour12:false})}</time>
          <b>POST</b><code>{new URL(entry.url).pathname}</code>
          <span data-error={!!entry.error}>{entry.status||"失败"} {entry.error}</span>
          <small>{entry.elapsed} ms</small><span>{entry.title}</span>
          <Icon name="next" size={14}/>
        </button>)}
    </div>
    {detail && <Body entry={detail} close={()=>open(null)}/>}
  </section>;
}
