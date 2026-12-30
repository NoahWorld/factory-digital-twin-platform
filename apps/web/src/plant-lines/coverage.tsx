import { useState } from "react";
import { deviceLabel, type Frame } from "./model";

const columns = {
  native: "原网格", generated: "参数生成", standard: "标准件", approximate: "简化", hidden: "已隐藏", unresolved: "未定位",
};
type Counts = Partial<Record<keyof typeof columns, number>>;
export type PlantCoverage = {
  counts: Counts; types: Record<string, Counts>; unresolved: string[];
  unmappedTextures?: number; omittedLabels?: number;
};

export function Coverage({ report, frame }: { report: PlantCoverage; frame: Frame }) {
  const [open, setOpen] = useState(false);
  const { counts, types, unresolved } = report;
  const keys = (Object.keys(columns) as (keyof Counts)[]).filter(key => counts[key]);
  const names = new Map(frame.objects.map(obj => [obj.id, deviceLabel(obj)]));
  return <>
    <button type="button" className="spp-coverage-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
      组件报告 · {frame.objects.length}
      {!!counts.unresolved && <span>{counts.unresolved} 未定位</span>}
      {!!counts.approximate && <span>{counts.approximate} 简化</span>}
      {!!(report.unmappedTextures || report.omittedLabels) && <span>部分细节缺失</span>}
      {open ? "▾" : "▴"}
    </button>
    {open && <div className="spp-coverage" role="region" aria-label="组件报告">
      <div><strong>组件报告 · {frame.name}</strong>
        <button type="button" aria-label="关闭组件报告" onClick={() => setOpen(false)}>×</button></div>
      <table><thead><tr><th>类型</th>{keys.map(k => <th key={k}>{columns[k]}</th>)}</tr></thead>
        <tbody>{Object.entries(types).map(([name, row]) =>
          <tr key={name}><td>{name}</td>{keys.map(k => <td key={k}>{row[k] || "–"}</td>)}</tr>)}</tbody>
        <tfoot><tr><th>合计</th>{keys.map(k => <th key={k}>{counts[k]}</th>)}</tr></tfoot>
      </table>
      {!!report.unmappedTextures && <p>{report.unmappedTextures} 个网格缺少可用的贴图坐标，已保留几何形状和底色。</p>}
      {!!report.omittedLabels && <p>当前浏览器无法绘制 {report.omittedLabels} 块文字面板，已保留底板。</p>}
      {!!unresolved.length && <p>未单独定位的对象包括 {unresolved.map(id => names.get(id) || id).join("、")}。
        坐标重叠时保留原网格，避免误选设备。</p>}
      <p>按本框架的对象统计。原网格来自 SPP，参数生成使用模型中的路径或显示属性。数量不代表外观完全一致。</p>
    </div>}
  </>;
}
