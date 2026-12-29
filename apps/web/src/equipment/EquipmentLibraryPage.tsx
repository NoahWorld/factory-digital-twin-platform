import { PanelLibrary } from "../plant-panels/Editor";
import { useCallback, useEffect, useRef, useState } from "react";
import { findBuiltinModel } from "../../../../shared/builtin-models";
import { request, errorMessage, UserFacingError } from "../api";
import { useNotifications } from "../components/NotificationProvider";
import { useCanDelete } from "../auth/DeletionPermission";
import { Instances, type TargetProject } from "./Instances";
import { PanelEditor, ProductEditor } from "./Editors";
import { defaultProduct, defaultPanel, definition, validEquipment, validPanel, incompatible,
  type Library, type PanelRecord, type Product, type Panel } from "./schema";
import "./library.css";

type Props = { mode:"products"|"panels"; projects:TargetProject[]; admin:boolean };
type Draft = Product | PanelRecord;
const path="/api/v1/equipment";
const empty:Library={products:[],panels:[],usage:[],canManage:false};
const comparable=(v:unknown)=>JSON.stringify(v,(_,item)=>item && typeof item==="object" && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map(k=>[k,item[k]])) : item);
const portablePanel=(p:Panel)=>({name:p.name,items:p.items});
const overlap=(p:Panel)=>p.items.some((a,i)=>p.items.slice(i+1).some(b=>a.x<b.x+b.w && b.x<a.x+a.w && a.y<b.y+b.h && b.y<a.y+a.h));

export default function EquipmentLibraryPage({mode,projects,admin}:Props) {
  const [showPanels,setShowPanels]=useState(false);
  const product=mode==="products";
  const kind=product?"产品":"面板";
  const canDelete=useCanDelete();
  const notify=useNotifications();
  const [library,setLibrary]=useState<Library>(empty);
  const [draft,setDraft]=useState<Draft>();
  const [saved,setSaved]=useState<Draft>();
  const [linked,setLinked]=useState<Panel>();
  const [query,setQuery]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [removing,setRemoving]=useState(false);
  const file=useRef<HTMLInputElement>(null);
  const list:Draft[]=library[mode];
  const dirty=!!draft && (comparable(draft)!==comparable(saved) || !!linked);
  const locked=!library.canManage || busy;
  const filtered=list.filter(item=>[item.name,...("items" in item?item.items:item.attributes).flatMap(a=>[a.key,a.label])]
    .join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const choose=useCallback((value?:Draft)=>{
    const next=value??(product?defaultProduct():defaultPanel());
    setDraft(next);setSaved(next);setLinked(undefined);setRemoving(false);
  },[product]);
  useEffect(()=>{
    const abort=new AbortController();
    void request<Library>(path,{signal:abort.signal}).then(data=>{
      if(abort.signal.aborted)return;
      setLibrary(data);choose(data[mode][0]);
    }).catch(e=>{if(!abort.signal.aborted)setError(errorMessage(e));});
    return ()=>abort.abort();
  },[mode,choose]);
  const reload=async(id?:string)=>{
    const next=await request<Library>(path); setLibrary(next);
    if(id!==undefined)choose(next[mode].find(v=>v.id===id)??next[mode][0]);
  };
  const select=(entry?:Draft)=>{
    if(dirty){notify.warning("请先保存修改或点击「撤销修改」。");return;}
    choose(entry ?? (product ? defaultProduct() : {id:"", revision:0, name:"", items:[]}));
  };

  async function save(){
    if(!draft || locked)return;
    setBusy(true);
    try {
      const {id,...body}=draft;
      if("items" in body){
        if(!validPanel(portablePanel(body)))throw new UserFacingError("请填写名称、组件标识和显示名称，检查数值范围及首尾空格。");
        const blocked=library.products.filter(p=>p.panelId===id && incompatible(p.attributes,body.items));
        if(blocked.length)throw new UserFacingError("以下产品缺少所需指标或类型不符，请调整后再保存。"+blocked.map(p=>p.name).join("、"));
        if(overlap(body))throw new UserFacingError("组件位置重叠，请在画布上调整后再保存。");
      } else {
        const content=definition({...body,id},library.panels);
        if(!validEquipment(content))throw new UserFacingError("请填写产品名称和属性，指标标识不可重复，文本不能带首尾空格。");
        if(incompatible(body.attributes,(linked??content.panel)?.items??[]))
          throw new UserFacingError("请补齐面板指标，趋势、进度条与仪表需要数值属性。");
        if(linked){
          const result=await request<{id:string}>(path+"/panels",{method:"POST",body:JSON.stringify({...linked,revision:0})});
          body.panelId=result.id;
          setLinked(undefined);setDraft({...body,id});
          await reload();
          notify.success("关联面板已导入面板库。");
        }
      }
      const result=await request<{id:string}>(path+"/"+mode+(id?"/"+id:""),{
        method:id?"PUT":"POST",body:JSON.stringify(body),
      });
      await reload(result.id); setQuery(""); notify.success(kind+"已保存。");
    }catch(e){notify.error(e);}finally{setBusy(false);}
  }
  async function remove(){
    if(!draft?.id || locked)return;
    setBusy(true);
    try {
      await request(path+"/"+mode+"/"+draft.id+"?revision="+draft.revision,{method:"DELETE"});
      await reload(""); notify.success(kind+"已删除。");
    }catch(e){notify.error(e);}finally{setBusy(false);setRemoving(false);}
  }
  function download(){
    if(!draft)return;
    const data="items" in draft?portablePanel(draft):definition(draft,library.panels);
    const file=new Blob([JSON.stringify({format:"dtwin-"+mode+"-1",data},null,2)],{type:"application/json"});
    const a=document.createElement("a");a.href=URL.createObjectURL(file);
    a.download=draft.name.replace(/[^\p{L}\d._-]/gu,"_")+"."+mode+".json";
    a.click();window.setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
  async function upload(f:File){
    if(dirty || locked)return;
    setBusy(true);
    try{
      if(f.size>262144)throw new UserFacingError("文件超过 256 KiB，请选择单个产品或面板的导出文件。");
      const doc=JSON.parse(await f.text());
      const bad=new UserFacingError("不是有效的"+kind+"文件，请检查文件和导出类型。");
      if(doc?.format!=="dtwin-"+mode+"-1")throw bad;
      const v:unknown=doc.data;
      if(!product && validPanel(v)){
        setDraft({...v,id:"",revision:0,name:v.name.slice(0,75)+" · 导入"});
      }else if(product && validEquipment(v)){
        if(v.modelId && !findBuiltinModel(v.modelId))throw new UserFacingError("导入产品的公共模型在本环境不可用。");
        const {panel,...rest}=v;
        const same=library.panels.find(p=>comparable(portablePanel(p))===comparable(panel));
        if(panel && !same){
          if(overlap(panel))throw new UserFacingError("导入的面板存在重叠组件。");
          const exists=library.panels.some(p=>p.name===panel.name);
          setLinked({...panel,name:exists?panel.name.slice(0,60)+" · "+Date.now():panel.name});
        }
        setDraft({...rest,id:"",revision:0,panelId:same?.id??null,name:v.name.slice(0,75)+" · 导入"});
      }else throw bad;
      setRemoving(false);notify.info("已读取本地文件，确认名称和配置后保存。");
    }catch(e){notify.error(e instanceof SyntaxError?new UserFacingError("无法解析此 JSON 文件。"):e);}
    finally{setBusy(false);}
  }

  return <main className="workspace-content el-root">
    <header className="el-head">
      <div><p className="eyebrow">设备开发</p><h1>{product?"产品管理":"面板库"}</h1>
        <p>{product?"定义设备型号及数据属性，在不同项目复用三维模型和详情面板。":"绘制设备详情，将组件绑定到产品指标，同一面板可用于多台设备。"}</p>
      </div>
      <div className="el-actions">
        {product && <button className="secondary-button" onClick={()=>setShowPanels(true)}>＋ 新增 SMT 面板</button>}
        {showPanels && <PanelLibrary onClose={()=>setShowPanels(false)} onSaved={()=>{setShowPanels(false);notify.success("已保存，可在 SMT 面板库查看。");}}/>}
        <a className="secondary-button" href="#/offline" target="_blank" rel="noreferrer">离线运行 ↗</a>
        <input type="file" hidden accept=".json" ref={file} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void upload(f);}}/>
        {library.canManage && <button className="secondary-button" disabled={dirty || busy} onClick={()=>file.current?.click()}>离线导入</button>}
        <button className="secondary-button" disabled={!draft?.id || dirty || busy} onClick={download}>导出{kind}</button>
        {library.canManage && <button className="primary-button" disabled={busy} onClick={()=>select()}>＋ 新增{kind}</button>}
      </div>
    </header>
    {error ? <p role="alert">{error}</p> : !draft ? <p>正在读取{kind}…</p> :
    <div className="el-layout">
      <nav className="el-box el-list" aria-label={kind+"列表"}>
        <div className="el-row"><h3>全部{kind}</h3><span className="el-badge">{list.length}</span></div>
        <input type="search" placeholder="搜索名称或指标" value={query} onChange={e=>setQuery(e.target.value)}/>
        {!filtered.length && <small>{query?"没有匹配项。":"暂无"+kind+"，可在右侧完成首次配置。"}</small>}
        {filtered.map(item=><button key={item.id} disabled={busy} aria-current={item.id===draft.id?"true":undefined} onClick={()=>select(item)}>
          <b>{item.name}</b><small>{"items" in item ? item.items.length+" 个组件 · "+library.products.filter(p=>p.panelId===item.id).length+" 个产品" :
            item.attributes.length+" 项属性 · "+library.usage.filter(u=>u.productId===item.id).length+" 台设备"}</small>
        </button>)}
      </nav>
      <div className="el-work">
        <div className="el-row el-toolbar">
          <div><b>{draft.id ? draft.name : "新增"+kind}</b> <span>{dirty?"· 未保存":draft.id?"· 已保存":""}</span></div>
          <div className="el-actions">
            {library.canManage && <>
              {removing ? <><strong>确认删除此{kind}？</strong><button className="danger-button" disabled={busy} onClick={()=>void remove()}>确认删除</button>
                <button className="secondary-button" onClick={()=>setRemoving(false)}>取消</button></> : <>
                {draft.id && canDelete && <button className="el-link el-remove" disabled={busy || dirty} onClick={()=>setRemoving(true)}>删除</button>}
                {dirty && <button className="secondary-button" disabled={busy} onClick={()=>choose(saved)}>撤销修改</button>}
                <button disabled={busy || (!!draft.id && !dirty)} className="primary-button" onClick={()=>void save()}>保存{kind}</button>
              </>}
            </>}
          </div>
        </div>
        {linked && <p className="el-warn">保存将同时导入并关联面板「{linked.name}」。<button className="el-link" onClick={()=>setLinked(undefined)}>取消关联</button></p>}
        {"items" in draft ? <div className="el-studio">
          <PanelEditor panel={draft} key={draft.id} update={setDraft} disabled={locked} products={library.products}/>
        </div> : <div className="el-studio">
          <div className="el-stack"><ProductEditor product={draft} panels={library.panels} update={v=>{if(v.panelId!==draft.panelId)setLinked(undefined);setDraft(v);}} disabled={locked}/></div>
          <Instances projects={projects} admin={admin} library={library} product={draft} dirty={dirty || busy}
            reload={()=>reload()} onImport={setDraft}/>
        </div>}
      </div>
    </div>}
  </main>;
}
