import { useState, type ReactNode } from "react";
import { analysisMath } from "../../../../../shared/widgets/analysis";
import type { WidgetViewProps } from "./view-types";
import "./analysis.css";

const muted = "var(--w-muted)";
const ink = "var(--w-text)";
const line = "var(--w-line)";
const colors = (accent: string) => [accent, "#20be97", "#f5ad4f", "#a889f6", "#ec7083", "#569bf5"];
const short = (s: string, max: number) => Array.from(s).length <= max ? Array.from(s).join("") : Array.from(s).slice(0,max-1).join("") + "…";
const exact = (n: number) => String(+n.toPrecision(12));
const num = (n: number) => {
  if (!n) return "0";
  if (Math.abs(n) < 10000 && Number.isInteger(n)) return String(n);
  if (Math.abs(n) >= 1e8) return +((n / 1e8).toPrecision(3)) + "亿";
  if (Math.abs(n) >= 1e4) return +((n / 1e4).toPrecision(3)) + "万";
  if (Math.abs(n) < .01) return n.toExponential(1);
  return String(+n.toPrecision(3));
};
const ratio = (n: number | null) => n === null ? "—" : !Number.isFinite(n) || n > 9999 ? ">9999%" : +(n.toFixed(1)) + "%";
const span = (numbers: number[], zero = false): [number, number] => {
  if (!numbers.length) return [0, 1];
  const lo = Math.min(...numbers), hi = Math.max(...numbers);
  if (zero) return [Math.min(0,lo), Math.max(hi,lo === 0 && hi === 0 ? 1 : 0)];
  if (lo !== hi) return [lo,hi];
  const pad = Math.max(Math.abs(lo) * .1, 1);
  return [lo - pad, hi + pad];
};

function Graph({ p, width, height, children }: {
  p: WidgetViewProps; width: number; height: number; children: ReactNode;
}) {
  const [tip, setTip] = useState<{ text: string; bottom: boolean } | null>(null);
  if (!p.rows.length) return null;
  return <div className="analysis-graph" onPointerLeave={() => setTip(null)}>
    <div className="analysis-scroll" onScroll={() => setTip(null)}
      onPointerOver={p.interactive ? e => {
        const text = (e.target as Element).closest("[data-tip]")?.getAttribute("data-tip");
        const rect = e.currentTarget.getBoundingClientRect();
        setTip(text ? { text, bottom: e.clientY < rect.top + rect.height / 2 } : null);
      } : undefined}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} fill={ink}>
        {children}
      </svg>
    </div>
    {p.interactive && tip && <div className="analysis-tip" style={tip.bottom ? {bottom: 3} : {top: 3}}>{tip.text}</div>}
  </div>;
}

function Mark({ text, children }: { text: string; children: ReactNode }) {
  return <g data-tip={text} aria-label={text} role="img">{children}</g>;
}

function frame(p: WidgetViewProps, values: number[], minWidth: number, zero: boolean, top = 18, bottom = 25) {
  const width = Math.max(minWidth,p.width), height = Math.max(136,p.height), left = 50, right = width - 10;
  const [lo, hi] = span(values,zero);
  const base = height - bottom;
  const y = (n: number) => base - (n-lo)/(hi-lo)*(base-top);
  const grid = (integer = false) => {
    const count = integer ? Math.min(4,hi-lo) : 4;
    return Array.from({length: count+1}, (_, i) => {
      const raw = lo + (hi-lo) * i / count;
      const n = integer ? Math.round(raw) : raw;
      return <g key={i}>
        <path d={`M${left} ${y(n)}H${right}`} stroke={line} strokeDasharray={n ? "3 4" : undefined}/>
        <text x={left - 6} y={y(n)+3.5} fill={muted} textAnchor="end">{num(n)}</text>
      </g>;
    });
  };
  return { width, height, left, right, y, grid, base, top, plot: right-left };
}

function Scatter(p: WidgetViewProps) {
  const [focus, setFocus] = useState("");
  const points = analysisMath.scatter(p.rows);
  const groups = [...new Set(p.rows.map(row => row[3]))];
  const f = frame(p,points.map(d=>d.y),276,false,34,29);
  const [min,max] = span(points.map(d=>d.x));
  const palette = colors(p.accent);
  const keyCount = Math.min(groups.length,Math.floor(f.plot/70));
  const selected = p.interactive && groups.slice(0,keyCount).includes(focus) ? focus : "";
  return <Graph p={p} width={f.width} height={f.height}>
    {f.grid()}
    {groups.slice(0,keyCount).map((name,i) => {
      const toggle = () => setFocus(name === selected ? "" : name);
      return <g key={name} role={p.interactive ? "button" : undefined} aria-label={name}
        aria-pressed={p.interactive ? selected === name : undefined} tabIndex={p.interactive ? 0 : undefined}
        onClick={p.interactive ? toggle : undefined} data-tip={name + " · 点击突出该组"}
        onKeyDown={p.interactive ? e => {
          if (e.key==="Enter" || e.key===" ") { e.preventDefault(); toggle(); }
        } : undefined}>
        <rect x={f.left+i*70-7} y={1} width={67} height={18} rx={4} fill={selected===name?"var(--w-soft)":"transparent"}/>
        <circle cx={f.left+i*70} cy={10} r={4} fill={palette[i%palette.length]}/>
        <text x={f.left+i*70+9} y={14}>{short(name,4)}</text>
      </g>;
    })}
    {groups.length>keyCount && <text x={f.left-10} y={14} textAnchor="end" fill={muted}>+{groups.length-keyCount}</text>}
    {[0,.25,.5,.75,1].map(t=>{
      const x = f.left+5 + (f.plot-14)*t;
      return <g key={t}><path d={`M${x} ${f.top}V${f.base}`} stroke={line} strokeDasharray="3 4"/>
        <text x={x} y={f.height-6} textAnchor={t===1?"end":"middle"} fill={muted}>{num(min+(max-min)*t)}</text></g>;
    })}
    {points.map(({x,y,entries},i) => {
      const cx = f.left+5 + (x-min)/(max-min)*(f.plot-14);
      const count = entries.length;
      const highlighted = entries.find(entry => entry.group === selected);
      const color = palette[groups.indexOf(highlighted?.group ?? entries[0].group)%palette.length];
      const names = entries.map(e => e.group + " · " + e.label).join(" / ");
      return <Mark key={i} text={`X ${exact(x)}　Y ${exact(y)}　${count} 个观测\n${names}`}>
        <circle cx={cx} cy={f.y(y)} r={count>1?8:5} stroke={color} strokeWidth="1.5" fill={color} fillOpacity={.55}
          opacity={selected && !highlighted ? .16 : 1}/>
        {count>1 && <text x={cx} y={f.y(y)+3} fontSize={9} textAnchor="middle">{count}</text>}
      </Mark>;
    })}
  </Graph>;
}

function Heatmap(p: WidgetViewProps) {
  const { names,columns,cells } = analysisMath.heatmap(p.rows);
  const width = Math.max(p.width,54+columns.length*40);
  const height = Math.max(p.height,52+names.length*22);
  const w = (width-54)/Math.max(1,columns.length), h = (height-52)/Math.max(1,names.length);
  const low = Math.min(...cells.map(c=>c.mean)), high = Math.max(...cells.map(c=>c.mean));
  const palette = ["#304a72","#245693",`color-mix(in srgb, ${p.accent} 57%, #05203a)`,"#107c75","#007450","#8d6411","#ad4f32","#bd324e"];
  return <Graph p={p} width={width} height={height}>
    <text x={50} y={13} textAnchor="end" fill={muted}>{num(low)}</text>
    {palette.map((fill,i) => <rect key={i} x={56+14*i} y={5} width={13} height={8} rx={1} fill={fill}/>)}
    <text x={174} y={13} fill={muted}>{num(high)}</text>
    <text x={width-4} y={13} textAnchor="end" fill={muted}>均值</text>
    {names.map((name,i)=><text key={name} x={46} y={27+(i+.5)*h} textAnchor="end" fill={muted}>{short(name,4)}</text>)}
    {columns.map((col,i)=><text key={col} x={52+(i+.5)*w} y={height-8} textAnchor="middle" fill={muted}>{short(col,Math.floor(w/12))}</text>)}
    {cells.map(({name,column,count,mean},i)=>{
      const x = 52+columns.indexOf(column)*w, y = 23+names.indexOf(name)*h;
      const t = high===low ? .5 : (mean-low)/(high-low);
      return <Mark key={i} text={`${name} · ${column}\n均值 ${exact(mean)}　样本 ${count}`}>
        <rect x={x} y={y} width={w-3} height={h-3} rx={3} fill={palette[Math.round((palette.length-1)*t)]}/>
        {num(mean).length*6+3<w && <text x={x+w/2-1} y={y+h/2+2} textAnchor="middle" fill="#fff">{num(mean)}</text>}
      </Mark>;
    })}
  </Graph>;
}

function Boxes(p: WidgetViewProps) {
  const data = analysisMath.boxes(p.rows);
  const f = frame(p,p.rows.map(r=>+r[1]),60+data.length*44,false);
  const step = f.plot/Math.max(1,data.length), box = Math.min(48,step*.6);
  return <Graph p={p} width={f.width} height={f.height}>
    {f.grid()}
    {data.map(({name,count,low,q1,median,q3,high,outliers},i)=>{
      const x = f.left+step*(i+.5), a=box/2;
      const color = colors(p.accent)[i%6];
      const hint = [name+"　样本 "+count, `下须 ${exact(low)}　Q1 ${exact(q1)}　中位 ${exact(median)}`,
        `Q3 ${exact(q3)}　上须 ${exact(high)}　离群 ${outliers.length}`].join("\n");
      return <g key={name}>
        <Mark text={hint}>
          <rect x={x-a} y={f.top-4} width={box} height={f.base-f.top+8} fill="transparent"/>
          <path d={`M${x} ${f.y(low)}V${f.y(q1)}M${x} ${f.y(high)}V${f.y(q3)}M${x-a/2} ${f.y(low)}h${a}M${x-a/2} ${f.y(high)}h${a}`} stroke={color} strokeWidth="1.6"/>
          <rect x={x-a} y={f.y(q3)} width={box} height={Math.max(1,f.y(q1)-f.y(q3))} fill={color} fillOpacity=".26" stroke={color} rx={2}/>
          <path d={`M${x-a} ${f.y(median)}h${box}`} stroke={ink} strokeWidth="2.4"/>
          <text x={x} y={f.height-5} textAnchor="middle">{short(name,Math.floor(step/12))}</text>
        </Mark>
        {outliers.map((o,j)=><Mark key={j} text={name+" · 离群值 "+exact(o)}>
          <circle cx={x} cy={f.y(o)} r={3.5} fill="#f29966"/>
        </Mark>)}
      </g>;
    })}
  </Graph>;
}

function Histogram(p: WidgetViewProps) {
  const bins = analysisMath.histogram(p.rows);
  const f = frame(p,bins.map(d=>d.count),60+bins.length*32,true,19);
  const step = f.plot/Math.max(1,bins.length);
  const peak = Math.max(...bins.map(b=>b.count));
  return <Graph p={p} width={f.width} height={f.height}>
    {f.grid(true)}
    {bins.map(({low,high,count},i)=>{
      const x = f.left+i*step, y = f.y(count), last = i===bins.length-1;
      const range = low===high ? exact(low) : `[${exact(low)}, ${exact(high)}${last ? "]" : ")"}`;
      return <Mark key={i} text={`${range}　频数 ${count}　占比 ${ratio(100*count/p.rows.length)}`}>
        <rect x={x} y={f.top} width={step} height={f.base-f.top} fill="transparent"/>
        <rect x={x+.75} y={y} width={step-1.5} height={Math.max(.8,f.base-y)} rx={2}
          fill={p.accent} fillOpacity={.25+.7*count/peak}/>
        <text x={x+step/2} y={y-5} textAnchor="middle">{count}</text>
        {low===high ? <text x={x+step/2} y={f.height-6} textAnchor="middle">{num(low)}</text> : <>
          {(i===0 || (i%2===0 && (!last || step>=64)) || step>=64) &&
            <text x={x} y={f.height-6} textAnchor="middle" fill={muted}>{num(low)}</text>}
          {last && <text x={f.right} y={f.height-6} textAnchor="end" fill={muted}>{num(high)}</text>}
        </>}
      </Mark>;
    })}
  </Graph>;
}

function Waterfall(p: WidgetViewProps) {
  const steps = analysisMath.waterfall(p.rows);
  const f = frame(p,steps.map(s=>s.end),60+steps.length*35,true,18,34);
  const step = f.plot/steps.length, bar = Math.min(48,step*.66);
  return <Graph p={p} width={f.width} height={f.height}>
    {f.grid()}
    <path d={`M${f.left} ${f.y(0)}H${f.right}`} stroke={muted}/>
    {steps.map(({label,value,total,start,end},i)=>{
      const x=f.left+(i+.5)*step;
      const y=f.y(Math.max(start,end));
      const height=Math.abs(f.y(start)-f.y(end));
      const color = total ? p.accent : value < 0 ? "#ed7180" : value > 0 ? "#20b68d" : muted;
      const caption = (value>0&&!total?"+":"")+num(value);
      const hint = total ? "合计 "+exact(end) : `${label}　变动 ${exact(value)}\n${exact(start)} → ${exact(end)}`;
      return <Mark key={i} text={hint}>
        <rect x={x-step/2} y={f.top} width={step} height={f.base-f.top} fill="transparent"/>
        {!total && <path d={`M${x+bar/2} ${f.y(end)}h${step-bar}`} stroke={muted} strokeDasharray="3 2"/>}
        <rect x={x-bar/2} y={y} width={bar} height={Math.max(1.5,height)} fill={color} rx={2}/>
        {caption.length*7<=step && <text x={x} y={value<0 ? y+height+12 : y-5} textAnchor="middle">{caption}</text>}
        <text x={x} y={f.height-5} textAnchor="middle" fill={total?ink:muted}>{short(label,Math.floor(step/11.5))}</text>
      </Mark>;
    })}
  </Graph>;
}

function Funnel(p: WidgetViewProps) {
  const steps = analysisMath.funnel(p.rows);
  const max = Math.max(...steps.map(step=>step.value));
  const width = Math.max(284,p.width), height = Math.max(p.height,23+steps.length*25);
  const h=(height-23)/Math.max(1,steps.length);
  const plot = width-160;
  const center=64+plot/2;
  return <Graph p={p} width={width} height={height}>
    <g fill={muted}>
      <text x={3} y={13}>阶段</text><text x={center} y={13} textAnchor="middle">规模</text>
      <text x={width-53} y={13} textAnchor="end">环节</text><text x={width-3} y={13} textAnchor="end">累计</text>
    </g>
    {steps.map(({label,value,previous,total},i)=>{
      const a=max?plot*value/max/2:0;
      const next=steps[i+1]?.value ?? value;
      const b=max?plot*next/max/2:0;
      const y=22+i*h, bottom=y+h-4, mid=y+h/2+2;
      const hint=`${label}　${exact(value)}\n相对上一步 ${ratio(previous)}　相对首步 ${ratio(total)}`;
      return <Mark key={i} text={hint}>
        <rect x={0} y={y} width={width} height={h-3} rx={3} fill="var(--w-soft)" />
        <path d={`M${center-a} ${y}H${center+a}L${center+b} ${bottom}H${center-b}Z`}
          fill={colors(p.accent)[i%6]} fillOpacity=".4" stroke={colors(p.accent)[i%6]} strokeOpacity=".8"/>
        <text x={3} y={mid}>{short(label,5)}</text>
        <text x={center} y={mid} textAnchor="middle" fontWeight="bold">{num(value)}</text>
        <text x={width-53} y={mid} textAnchor="end">{ratio(previous)}</text>
        <text x={width-3} y={mid} textAnchor="end">{ratio(total)}</text>
      </Mark>;
    })}
  </Graph>;
}

export const analysisViews = {
  "scatter-plot": Scatter,
  "matrix-heatmap": Heatmap,
  "distribution-box": Boxes,
  histogram: Histogram,
  waterfall: Waterfall,
  "conversion-funnel": Funnel,
};
