import { Select } from "../../components/Select";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ComponentType, type CSSProperties, type ReactNode } from "react";
import type { CanvasNode } from "../types";
import { isFilterType, isWidgetType, parseWidgetProps, widgets, type FilterType, type WidgetType } from "../../../../../shared/widgets/registry";
import { blankFilter, filterRows, invalidRange, matchingColumns, type ActiveFilter, type FilterValue } from "../../../../../shared/widgets/filters";
import type { WidgetProps } from "../../../../../shared/widgets/spec";
import type { WidgetViewProps } from "./view-types";
import { analysisViews } from "./Analysis";
import { workspaceViews } from "./Workspace";
import { interactionViews } from "./Interaction";
import { visualViews } from "./Visuals";
import { controlViews } from "./Controls";
import { planningViews } from "./Planning";
import { stockViews } from "./Stock";
import { energyViews } from "./Energy";
import { reliabilityViews } from "./Reliability";
import { productionViews } from "./Production";
import { spatialViews } from "./Spatial";
import "./widgets.css";

const views: Record<Exclude<WidgetType,FilterType>, ComponentType<WidgetViewProps>> = {
  ...analysisViews, ...workspaceViews, ...interactionViews,
  ...productionViews, ...spatialViews, ...visualViews, ...controlViews,
  ...planningViews, ...stockViews, ...energyViews, ...reliabilityViews,
};
type Participant = { id: string; type: WidgetType; props: WidgetProps };
type Session = {
  groups: Map<string,Participant[]>;
  values: Record<string,FilterValue>;
  change: (id: string, value: FilterValue) => void;
};
const WidgetContext = createContext<Session>({groups:new Map(),values:{},change:()=>{}});
const empty: Participant[] = [];

// Each canvas owns its filters. Only controls currently visible in this preview participate.
export function WidgetSession({ children, nodes, sessionId }: { children: ReactNode; nodes: CanvasNode[]; sessionId?: string }) {
  const [values,setValues] = useState<Record<string,FilterValue>>({});
  useEffect(() => { setValues(prev => Object.keys(prev).length ? {} : prev); }, [sessionId]);
  const change = useCallback((id:string,value:FilterValue) => setValues(prev=>({...prev,[id]:value})),[]);
  const groups = useMemo(()=>{
    const byGroup = new Map<string,Participant[]>();
    for (const n of nodes) {
      if (!isWidgetType(n.type) || !n.props.group) continue;
      const parsed = parseWidgetProps(n.type,n.props);
      if (!parsed.ok) continue;
      const props = parsed.value;
      const group = byGroup.get(props.group) ?? [];
      group.push({id:n.id,type:n.type,props});
      byGroup.set(props.group,group);
    }
    return byGroup;
  },[nodes]);
  const session = useMemo(()=>({groups,values,change}),[groups,values,change]);
  return <WidgetContext.Provider value={session}>{children}</WidgetContext.Provider>;
}

function FilterControl({id,type,config,interactive,siblings}: {
  id:string; type:FilterType; config:WidgetProps; interactive:boolean; siblings:Participant[];
}) {
  const {values,change} = useContext(WidgetContext);
  const current = Object.hasOwn(values,id) ? values[id] : blankFilter;
  const {first,last} = current;
  const targets = siblings.flatMap(s=>{
    if (isFilterType(s.type)) return [];
    const [index] = matchingColumns(type,config.column,s.type);
    return index === undefined ? [] : [{s,index}];
  });
  const labels = type === "category-tabs" ? [...new Set(targets.flatMap(({s,index})=>s.props.rows.map(row=>row[index])))] : [];
  const invalid = invalidRange(type,current);
  const date = type === "date-filter";
  const affected = targets.map(({s}) => s.props.title + " · " +
    (type==="keyword-filter" && !config.column ? "全部列" : matchingColumns(type,config.column,s.type)
      .map(i => widgets[s.type].columns[i].label).join("、"))).join("，");
  return <>
    <div className="w-heading">
      <strong>{config.title}</strong>
      <small title={affected} data-error={invalid}>{invalid ? "起点不能大于终点" : targets.length + " 个关联组件"}</small>
      <button type="button" disabled={!interactive || (!first && !last)} onClick={()=>change(id,blankFilter)}>重置</button>
    </div>
    {!targets.length ? <div className="w-empty">{config.group ? "请在同组添加含匹配列的组件" : "请选择联动分组"}</div>
      : type==="keyword-filter" ? <input type="search" maxLength={100} aria-label={config.title} value={first}
        placeholder="搜索同组数据…" disabled={!interactive} onChange={e=>change(id,{first:e.target.value,last:""})} />
      : type==="category-tabs" && labels.length > 30 ? <Select aria-label={config.title} disabled={!interactive}
        value={first} onValueChange={value=>change(id,{first:value,last:""})}>
        <option value="">全部</option>{labels.map(label=><option key={label}>{label}</option>)}
      </Select>
      : type==="category-tabs" ? <div className="w-tabs" role="group" aria-label={config.title}>
        {["",...labels].map(label=><button type="button" key={label} aria-pressed={first===label} disabled={!interactive}
          onClick={()=>change(id,{first:label,last:""})}>{label||"全部"}</button>)}
      </div>
      : <div className="w-range">
        {(["first","last"] as const).map((end,index)=><input type={date?"date":"number"} key={end} step={date?1:"any"}
          disabled={!interactive} value={current[end]} aria-label={config.title+(index ? "终点":"起点")} aria-invalid={invalid}
          placeholder={index ? "最大值":"最小值"} onChange={e=>change(id,{...current,[end]:e.target.value})} />)}
      </div>}
  </>;
}

export function WidgetNode({node, interactive=false}: {node:CanvasNode; interactive?:boolean}) {
  const {groups,values} = useContext(WidgetContext);
  const parsed = useMemo(() => isWidgetType(node.type) ? parseWidgetProps(node.type,node.props) : null, [node.type,node.props]);
  if (!isWidgetType(node.type) || !parsed) return null;
  if (!parsed.ok) return <div role="alert">{parsed.message}</div>;
  const props = parsed.value;
  const siblings = groups.get(props.group) ?? empty;
  const style = {"--w-accent":props.accentColor} as CSSProperties;
  if (isFilterType(node.type)) return <section className="general-widget w-filter" style={style} inert={!interactive}>
    <FilterControl type={node.type} id={node.id} config={props} siblings={siblings} interactive={interactive}/>
  </section>;
  const active: ActiveFilter[] = [];
  if (interactive) for (const s of siblings) {
    if (isFilterType(s.type) && Object.hasOwn(values,s.id)) active.push({type:s.type, column:s.props.column, ...values[s.id]});
  }
  const rows = filterRows(node.type, props.rows, active);
  const View = views[node.type];
  // Row-keyed selections survive external filtering, even when no rows match.
  const keepSelection = node.type === "checklist" || node.type === "transfer-list" || node.type === "seat-map";
  return <section className="general-widget" style={style} inert={!interactive}>
    <div className="w-heading"><strong title={props.title}>{props.title}</strong>
      <small>{rows.length===props.rows.length ? rows.length + " 条" : rows.length + " / " + props.rows.length + " 条"}</small>
    </div>
    <div className="w-content">
      {(rows.length > 0 || keepSelection) && <div style={{height:"100%"}} hidden={!rows.length}>
        <View key={String(interactive) + JSON.stringify(keepSelection ? props.rows : rows)} rows={rows.length ? rows : props.rows}
          interactive={interactive} accent={props.accentColor} width={node.width-30} height={node.height-60} />
      </div>}
      {!rows.length && <div className="w-empty" role="status">没有符合筛选条件的数据</div>}
    </div>
  </section>;
}
