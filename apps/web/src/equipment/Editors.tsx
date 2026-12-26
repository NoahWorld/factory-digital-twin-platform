import { useMemo, useState } from "react";
import { builtinModels, findBuiltinModel } from "../../../../shared/builtin-models";
import { Select } from "../components/Select";
import { Model3DNode } from "../canvas/Model3DNode";
import { createCanvasNode, type CanvasNode } from "../canvas/types";
import { useNotifications } from "../components/NotificationProvider";
import { DevicePanel } from "./DevicePanel";
import { addTile, kinds, type Attribute, type PanelRecord, type Product, type Tile } from "./schema";

function ModelView({id}:{id:string}) {
  const model = findBuiltinModel(id);
  const node = useMemo<CanvasNode>(()=>{
    const source=createCanvasNode("model-3d",0,0,1);
    return {...source, width:800,height:400,resourceRefs:[id],
      props:{...source.props,...model?.defaults,autoRotate:false}};
  },[id,model]);
  return model ? <div className="el-model">
    <Model3DNode node={node} editable={false} cameraControlsEnabled interactive onSceneNodeSelect={()=>undefined}
      projectId="" selectedSceneNodePath={null}/>
  </div> : null;
}

export function ProductEditor({product,panels,update,disabled}:{product:Product;panels:PanelRecord[];update:(v:Product)=>void;disabled:boolean}) {
  const panel=panels.find(p=>p.id===product.panelId);
  const missing = [...new Set(panel?.items.filter(t=>!product.attributes.some(a=>a.key===t.key)).map(t=>t.key))];
  const change = (i:number,patch:Partial<Attribute>)=>update({...product,attributes:product.attributes.map((a,j)=>i===j?{...a,...patch}:a)});
  return <>
    <fieldset disabled={disabled} className="el-box">
      <div className="el-row"><h3>产品定义</h3><span className="el-badge">设备型号</span></div>
      <label>产品名称<input value={product.name} placeholder="例如 高速贴片机" maxLength={80} onChange={e=>update({...product,name:e.target.value})}/></label>
      <div className="el-pair">
        <label>三维模型<Select aria-label="三维模型" disabled={disabled} value={product.modelId} onValueChange={modelId=>update({...product,modelId})}>
          <option value="">不关联模型</option>
          {builtinModels.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
        </Select></label>
        <label>详情面板<Select aria-label="详情面板" disabled={disabled} value={product.panelId??""} onValueChange={id=>update({...product,panelId:id||null})}>
          <option value="">默认设备详情</option>
          {panels.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </Select></label>
      </div>
      <div className="el-row"><h3>属性定义 · {product.attributes.length}</h3>
        <button className="el-link" disabled={product.attributes.length>=64} onClick={()=>update({...product,
          attributes:[...product.attributes,{label:"",key:"",type:"number",unit:""}]})}>＋ 添加属性</button></div>
      <div className="el-fields">
        <div className="el-field"><span>属性名称</span><span>指标标识</span><span>类型</span><span>单位</span></div>
        {product.attributes.map((a,i)=><div className="el-field" key={i}>
          <input aria-label={"属性名称 "+(i+1)} value={a.label} maxLength={40} onChange={e=>change(i,{label:e.target.value})}/>
          <input aria-label={"指标标识 "+(i+1)} value={a.key} maxLength={80} onChange={e=>change(i,{key:e.target.value})}/>
          <Select disabled={disabled} aria-label={"类型 "+(i+1)} value={a.type} onValueChange={v=>change(i,{type:v as Attribute["type"]})}>
            <option value="string">文本</option><option value="number">数值</option><option value="boolean">布尔</option>
          </Select>
          <input aria-label={"单位 "+(i+1)} value={a.unit} maxLength={16} onChange={e=>change(i,{unit:e.target.value})}/>
          <button className="el-link" aria-label={"移除 "+a.label} disabled={product.attributes.length===1}
            onClick={()=>update({...product,attributes:product.attributes.filter((_,j)=>i!==j)})}>×</button>
        </div>)}
      </div>
      {missing.length>0 ? <small className="el-warn">面板还需要以下指标，请补充属性或调整面板绑定。{missing.join("、")}</small> :
        <small>标识以字母开头，与设备绑定的 metricKey 一致。曲线、仪表和进度条使用数值属性。</small>}
    </fieldset>
    <section className="el-box">
      <div className="el-row"><h3>详情预览</h3><a target="_blank" rel="noreferrer" href="#/panels">打开面板库 ↗</a></div>
      <div className="el-pair">
        {product.modelId && <ModelView id={product.modelId}/>}
        {panel && <div><DevicePanel panel={panel} preview/><small>{panel.name} · 预览数据</small></div>}
      </div>
      {!panel && !product.modelId && <small>选择公共三维模型及可复用的设备详情面板后，在这里查看效果。</small>}
    </section>
  </>;
}

export function PanelEditor({panel,update,disabled,products}:{panel:PanelRecord;update:(v:PanelRecord)=>void;disabled:boolean;products:Product[]}) {
  const notify=useNotifications();
  const [index,pick]=useState(0);
  const [editing,setEditing]=useState(true);
  const t=panel.items[index];
  const usage=products.filter(p=>p.panelId===panel.id);
  const fields=[...new Map(products.flatMap(p=>p.attributes.map(a=>[a.key,a] as const))).values()];
  function edit(i:number,patch:Partial<Tile>){
    pick(i);
    if (Object.keys(patch).length) update({...panel,items:panel.items.map((a,j)=>i===j?{...a,...patch}:a)});
  }
  function add(kind:Tile["kind"]){
    const next=addTile(panel.items,kind);
    if (!next) return notify.warning("画布没有连续空位，请缩小或移除一个组件。");
    pick(panel.items.length); setEditing(true);
    update({...panel,items:[...panel.items,next]});
  }
  return <>
    <section className="el-box">
      <div className="el-row">
        <label>面板名称<input maxLength={80} placeholder="例如 生产节拍面板" disabled={disabled} value={panel.name} onChange={e=>update({...panel,name:e.target.value})}/></label>
        <button className="secondary-button" disabled={disabled} onClick={()=>setEditing(!editing)}>{editing?"预览面板":"继续绘制"}</button>
      </div>
      <div className="el-actions">
        {Object.entries(kinds).map(([k,v])=><button className="secondary-button" disabled={disabled || panel.items.length>=24}
          key={k} onClick={()=>add(k as Tile["kind"])}>＋ {v}</button>)}
      </div>
      <DevicePanel panel={panel} preview edit={!disabled && editing?{index,update:edit}:undefined}/>
      <small>{panel.items.length ? "预览数据 · 在 12 × 8 网格上拖动组件，拖右下角调整大小。设备详情按绑定指标更新。" : "点击上方的 ＋ 添加组件，再到组件设置里选择要绑定的指标。"}</small>
    </section>
    <fieldset className="el-box" disabled={disabled}>
      <div className="el-row"><h3>组件设置</h3><span className="el-badge">{panel.items.length} / 24</span></div>
      <div className="el-actions">{panel.items.map((a,i)=><button key={i} aria-pressed={i===index}
        className="secondary-button" onClick={()=>pick(i)}>{i+1} · {a.label}</button>)}</div>
      {t && <>
        <div className="el-pair">
          <label>显示名称<input maxLength={40} value={t.label} onChange={e=>edit(index,{label:e.target.value})}/></label>
          <label>绑定指标<input maxLength={80} list="ep-keys" value={t.key} onChange={e=>edit(index,{key:e.target.value})}/></label>
          <datalist id="ep-keys">{fields.map(f=><option key={f.key} value={f.key}>{f.label}</option>)}</datalist>
          <label>组件类型<Select disabled={disabled} value={t.kind} onValueChange={v=>edit(index,{kind:v as Tile["kind"]})}>
            {Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}
          </Select></label>
          <label>单位<input maxLength={16} value={t.unit} onChange={e=>edit(index,{unit:e.target.value})}/></label>
          <label>强调色<input type="color" value={t.color} onChange={e=>edit(index,{color:e.target.value})}/></label>
          {t.kind==="gauge" || t.kind==="bar" ? <label>量程上限<input type="number" min={1} max={1000000000} value={t.max}
            onChange={e=>edit(index,{max:Math.max(1,Math.round(Number(e.target.value)))})}/></label> : null}
          <label className="el-check"><input type="checkbox" checked={t.animated} onChange={e=>edit(index,{animated:e.target.checked})}/>状态动画</label>
        </div>
        <div className="el-bounds">
          {([["x","横坐标",0,12-t.w],["y","纵坐标",0,8-t.h],["w","宽度",2,12-t.x],["h","高度",2,8-t.y]] as const)
            .map(([k,label,min,max])=><label key={k}>{label}<input type="number" min={min} max={max} value={t[k]}
              onChange={e=>edit(index,{[k]:Math.min(max,Math.max(min,Math.round(Number(e.target.value))))})}/></label>)}
        </div>
        <button className="el-link el-remove" onClick={()=>{pick(0);update({...panel,items:panel.items.filter((_,i)=>i!==index)});}}>移除选中组件</button>
      </>}
      <small>引用产品 · {usage.map(p=>p.name).join("、") || "暂无"}</small>
    </fieldset>
  </>;
}
