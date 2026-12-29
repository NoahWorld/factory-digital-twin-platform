import { useId, useLayoutEffect, useRef, type ReactNode } from "react";

type Props={
  title:string; action:"删除"|"移除"; children:ReactNode;
  busy:boolean; error:string; onClose:()=>void; onConfirm:()=>void;
};

export function PanelConfirmDialog({title,action,children,busy,error,onClose,onConfirm}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const id=useId();
  useLayoutEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  return <dialog ref={dialog} className="pp-confirm" aria-labelledby={id} aria-describedby={id+"-detail"}
    onCancel={e=>{e.preventDefault();e.stopPropagation();if(!busy)onClose();}}>
    <h2 id={id}>{title}</h2>
    <div id={id+"-detail"}>{children}</div>
    {error&&<p role="alert">{error}</p>}
    <footer>
      <button className="secondary-button" disabled={busy} onClick={onClose}>取消</button>
      <button className="danger-button" disabled={busy} onClick={onConfirm}>{busy?action+"中…":"确认"+action}</button>
    </footer>
  </dialog>;
}
