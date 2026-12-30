import {useDeferredValue,useMemo,useState} from "react";
import {Select} from "../components/Select";
import {deviceLabel,deviceTitle,scopeFrames,type Device,type Frame,type PlantProject} from "../plant-lines/model";
import {Icon} from "./Graph";
import {BindingDialog,useProjectChoice} from "./LineDialog";
import {equipmentRows,filterRows,framesForLine,parameterName,typeName,type EquipmentRow,type Filters,type Line,type PickMode} from "./equipment";

type Location={frame:Frame;device?:Device};
type Props={
  title:string;line?:Line;mode:PickMode;writable?:boolean;duration?:boolean;close:()=>void;
  accept:(project:PlantProject,row:EquipmentRow)=>void;
};
const empty:Filters={query:"",type:"",field:"",access:""};
const pageSize=40;

function FrameBranch({frame,frames,groups,location,select,depth=0}:{
  frame:Frame;frames:Frame[];groups:Map<string,Map<string,Device>>;location?:Location;
  select:(loc:Location)=>void;depth?:number;
}){
  const [expanded,expand]=useState(true);
  const [limit,show]=useState(60);
  const devices=groups.get(frame.id);
  const children=frames.filter(f=>f.parentId===frame.id);
  const count=scopeFrames(frames,frame.id).reduce((n,f)=>n+(groups.get(f.id)?.size??0),0);
  if(!count||depth>=frames.length)return null;
  return <div className="bt-branch">
    <div className="bt-branch-head" data-current={location?.frame.id===frame.id&&!location.device}>
      <button aria-label={(expanded?"折叠 ":"展开 ")+frame.name} aria-expanded={expanded} onClick={()=>expand(!expanded)}>{expanded?"▾":"▸"}</button>
      <button onClick={()=>{select({frame});expand(true);}} title={frame.path}><Icon name="folder"/><span>{frame.name}</span><em>{count}</em></button>
    </div>
    {expanded&&<>
      {children.map(child=><FrameBranch key={child.id} {...{frames,groups,location,select}} frame={child} depth={depth+1}/>)}
      {devices&&[...devices.values()].slice(0,limit).map(device=>
        <button key={device.id} className="bt-tree-leaf" title={deviceTitle(device)+" · "+device.id}
          data-current={device===location?.device} onClick={()=>select({frame,device})}>
          <Icon name={device.type==="Source"?"feedOne":device.type==="Drain"?"waitExit":"device"}/>
          <span>{deviceLabel(device)}</span><em>{typeName(device.type)}</em>
        </button>)}
      {devices&&devices.size>limit&&<button className="bt-show-more" onClick={()=>show(v=>v+60)}>展开更多 · 剩余 {devices.size-limit}</button>}
    </>}
  </div>;
}

function EquipmentBrowser({project,line,mode,writable,duration,close,accept}:Props&{project:PlantProject}){
  const fields=mode==="equipment";
  const frameId=line?.frameId;
  const frames=useMemo(()=>framesForLine(project,frameId?{projectId:project.id,version:project.version,frameId}:undefined),[project,frameId]);
  const rows=useMemo(()=>{
    const all=equipmentRows(frames,mode);
    return duration?all.filter(r=>["ProcTime","SetupTime","Interval"].includes(r.field)):all;
  },[frames,mode,duration]);
  const [filters,setFilters]=useState(empty);
  const [location,locate]=useState<Location>();
  const [chosen,choose]=useState<EquipmentRow>();
  const [page,setPage]=useState(0);
  const deferred=useDeferredValue(filters);
  const matched=useMemo(()=>filterRows(rows,deferred),[rows,deferred]);
  const groups=useMemo(()=>{
    const map=new Map<string,Map<string,Device>>();
    for(const r of matched){
      const group=map.get(r.frame.id)??new Map<string,Device>();
      group.set(r.device.id,r.device);
      map.set(r.frame.id,group);
    }
    return map;
  },[matched]);
  const options=useMemo(()=>{
    if(!location)return matched;
    if(location.device)return matched.filter(r=>r.device===location.device);
    const ids=new Set(scopeFrames(frames,location.frame.id).map(f=>f.id));
    return matched.filter(r=>ids.has(r.frame.id));
  },[matched,frames,location]);
  const types=useMemo(()=>[...new Set(rows.map(r=>r.device.type))],[rows]);
  const keys=useMemo(()=>[...new Set(rows.map(r=>r.field))],[rows]);
  const count=[...groups.values()].reduce((n,g)=>n+g.size,0);
  const pages=Math.max(1,Math.ceil(options.length/pageSize));
  const active=chosen&&options.includes(chosen)&&deferred===filters?chosen:undefined;
  function select(loc?:Location){locate(loc);setPage(0);choose(undefined);}
  function filter(values:Partial<Filters>){
    setFilters({...filters,...values});
    select(location);
  }
  const rootFrames=frames.filter(f=>!frames.some(parent=>parent.id===f.parentId));
  const item=fields?"参数":mode==="feedOne"?"供料源":"出货口";
  return <>
    <div className="bt-filter-bar">
      <div className="bt-device-search"><Icon name="search"/><input autoFocus aria-label="搜索设备或参数" type="search"
        placeholder="设备名、编号、框架或参数" value={filters.query} onChange={e=>filter({query:e.target.value})}/></div>
      {fields&&<>
        <Select aria-label="设备类型" value={filters.type} onValueChange={type=>filter({type})}>
          <option value="">全部设备类型</option>
          {types.map(t=><option key={t} value={t}>{typeName(t)}</option>)}
        </Select>
        <Select aria-label="参数类型" value={filters.field} onValueChange={field=>filter({field})}>
          <option value="">全部参数</option>
          {keys.map(k=><option key={k} value={k}>{parameterName(k)}</option>)}
        </Select>
        <Select aria-label="读写权限" value={filters.access} onValueChange={access=>filter({access})}>
          <option value="">全部权限</option><option value="write">可写</option><option value="read">只读</option>
        </Select>
      </>}
      <button className="bt-clear" onClick={()=>{setFilters(empty);select();}}>重置筛选</button>
    </div>
    <div className="bt-device-columns">
      <nav aria-label="设备节点树" className="bt-device-tree">
        <button className="bt-all-devices" data-current={!location} onClick={()=>select()}><Icon name="subtree"/>全部设备<em>{count}</em></button>
        {rootFrames.map(frame=><FrameBranch key={frame.id} {...{frame,frames,groups,location,select}}/>)}
        {!count&&<small>无匹配设备</small>}
      </nav>
      <div className="bt-device-results">
        <div className="bt-result-count"><strong>{location?.device?deviceTitle(location.device):location?.frame.name??"全部"+item}</strong><span>共 {options.length} 项</span></div>
        <div className="bt-result-scroll" key={page+":"+(location?.device?.id??location?.frame.id??"")+":"+JSON.stringify(deferred)}>
          <table aria-label={fields?"设备参数":item}>
            <thead><tr><th>设备 / 框架</th>{fields?<><th>参数</th><th>初始值</th><th>权限</th></>:<><th>设备类型</th><th>编号</th></>}</tr></thead>
            <tbody>{options.slice(page*pageSize,(page+1)*pageSize).map(row=>{
              const blocked=!!writable&&row.readonly;
              const d=row.device;
              return <tr key={row.id} data-selected={chosen===row} aria-disabled={blocked} title={blocked?"此变量用于写入，不能绑定只读计数":deviceTitle(d)}
                onClick={()=>{if(!blocked)choose(row);}}>
                <td><div className="bt-result-device"><input type="radio" name="device-binding"
                  aria-label={[deviceTitle(d),row.frame.name,parameterName(row.field),d.id].join(" ")}
                  checked={chosen===row} disabled={blocked} onChange={()=>choose(row)}/>
                  <div><strong>{deviceTitle(d)}</strong><small>{row.frame.name} · {fields?d.id:row.frame.id}</small></div>
                </div></td>
                {fields?<><td>{parameterName(row.field)}</td><td>{row.readonly?"随仿真更新":row.value}</td>
                  <td><span className="bt-access" data-read={row.readonly}>{row.readonly?"只读":"可写"}</span></td></>:
                  <><td>{typeName(d.type)}</td><td>{d.id}</td></>}
              </tr>;
            })}</tbody>
          </table>
          {!options.length&&<p className="bt-no-match">{!frames.length?"执行框架不可用，请在开始节点检查产线。":!rows.length?"当前框架没有可绑定的"+item:"没有匹配项，请调整筛选条件。"}</p>}
        </div>
        {pages>1&&<div className="bt-result-pages">
          <button disabled={!page} onClick={()=>setPage(page-1)}>上一页</button>{page+1} / {pages}
          <button disabled={page>=pages-1} onClick={()=>setPage(page+1)}>下一页</button></div>}
      </div>
    </div>
    <div className="bt-bind-actions"><small>{active?[active.frame.name,deviceTitle(active.device),parameterName(active.field)].filter(Boolean).join(" / "):
      writable?"此变量用于写入，只能选择可写参数。":"请选择"+item}</small>
      <button onClick={close}>取消</button>
      <button className="bt-confirm" disabled={!active} onClick={()=>{if(active)accept(project,active);}}>确认绑定</button>
    </div>
  </>;
}

export function DeviceDialog(props:Props){
  const {line,title,close}=props;
  const {project,field,remember}=useProjectChoice(line);
  return <BindingDialog wide={!!project} title={title} close={close}>
    <div className="bt-device-project">{field}
      {line&&project&&<span>{project.name} · V{project.version}{line.frameId&&" / "+(project.frames?.find(f=>f.id===line.frameId)?.name??line.frameId)}</span>}
    </div>
    {project?<EquipmentBrowser {...props} project={project} key={JSON.stringify([project.id,project.version,line?.frameId])}
      accept={(selected,row)=>{remember?.(selected);props.accept(selected,row);}}/>:
      <div className="bt-bind-actions"><button onClick={close}>取消</button></div>}
  </BindingDialog>;
}
