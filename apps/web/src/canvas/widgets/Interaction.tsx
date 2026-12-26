import { useLayoutEffect, useRef, useState } from "react";
import { interactionMath } from "../../../../../shared/widgets/interaction";
import type { WidgetViewProps } from "./view-types";
import "./interaction.css";

const { rowKey, matches, toggleMany, checklistState, seatState, transferSide } = interactionMath;
const preview = <small className="wi-preview">仅本次预览，不提交</small>;

function highlight(text: string, query: string) {
  const term = query.trim();
  const index = text.toLowerCase().indexOf(term.toLowerCase());
  if (!term || index < 0) return text;
  const end = index + term.length;
  return <>{text.slice(0, index)}<mark>{text.slice(index, end)}</mark>{text.slice(end)}</>;
}

function FoldPanels({ rows, interactive }: WidgetViewProps) {
  const [query, search] = useState("");
  const [expanded, expand] = useState(() => new Set(rows.slice(0, 1).map(row => row[0])));
  const container = useRef<HTMLDivElement>(null);
  const visible = rows.filter(row => matches(row, query));
  const titles = visible.map(row => row[0]);
  const allOpen = titles.every(title => expanded.has(title));
  useLayoutEffect(() => {
    const panel = container.current;
    if (panel) panel.scrollTop = Math.max(0, (panel.querySelector("mark")?.offsetTop ?? 0) - 40);
  }, [query]);
  return <div className="wi wi-fold" data-edit={!interactive}>
    <div className="wi-bar">
      <input type="search" aria-label="搜索标题或正文" placeholder="搜索标题或正文" disabled={!interactive}
        value={query} onChange={event => {
          const next = event.currentTarget.value;
          search(next);
          const hits = next.trim() ? rows.filter(row => matches(row, next)) : rows.slice(0, 1);
          expand(new Set(hits.map(row => row[0])));
        }} />
      <span>{visible.length} 项</span>
      <button type="button" className="wi-link" disabled={!interactive || !visible.length}
        onClick={() => expand(toggleMany(expanded, titles, !allOpen))}>{allOpen && visible.length ? "全部收起" : "全部展开"}</button>
    </div>
    <div className="wi-scroll" ref={container}>
      {visible.map(([title, body]) => {
        const open = expanded.has(title);
        return <div className="wi-fold-row" key={title}>
          <button type="button" disabled={!interactive} aria-expanded={open}
            onClick={() => expand(toggleMany(expanded, [title], !open))}>
            <span>{highlight(title, query)}</span><b aria-hidden>{open ? "−" : "+"}</b>
          </button>
          {open && <p>{highlight(body, query)}</p>}
        </div>;
      })}
      {!visible.length && <div className="wi-empty">未找到相关段落，可换个关键词</div>}
    </div>
    {preview}
  </div>;
}

function StepGuide(props: WidgetViewProps) {
  return <Steps key={JSON.stringify(props.rows.map(row => row[0]))} {...props} />;
}

function Steps({ rows, interactive }: WidgetViewProps) {
  const [index, go] = useState(0);
  const count = rows.length;
  if (!count) return null;
  const finished = index === count;
  const current = Math.min(index + 1, count);
  const [title, detail, tip] = rows[current - 1];
  return <div className="wi wi-guide" data-edit={!interactive}>
    <div className="wi-bar">
      <strong aria-live="polite">{finished ? "已完成" : "第 " + current + " 步"} / {count}</strong>
      <div className="wi-progress"><i style={{ width: current / count * 100 + "%" }} /></div>
      <button type="button" className="wi-link" disabled={!interactive || index === 0} onClick={() => go(0)}>重来</button>
    </div>
    <div key={index} className="wi-scroll wi-step" aria-live="polite">
      <div className="wi-bar"><b>{finished ? "✓" : String(current).padStart(2, "0")}</b>
        <strong>{finished ? "全部步骤已完成" : title}</strong></div>
      {finished ? <p>已浏览 {count} 个步骤。可以返回上一步，或从头开始。</p>
        : <><p>{detail}</p><div className="wi-tip">提示　{tip}</div></>}
    </div>
    <div className="wi-bar">
      {preview}
      <button type="button" disabled={!interactive || !index} onClick={() => go(index - 1)}>上一步</button>
      <button type="button" className="wi-primary" disabled={!interactive} onClick={() => go(finished ? 0 : index + 1)}>
        {finished ? "再看一遍" : current === count ? "完成" : "下一步"}
      </button>
    </div>
  </div>;
}

function TransferList({ rows, interactive, width }: WidgetViewProps) {
  const [moved, setMoved] = useState(new Map<string, boolean>());
  const [marked, setMarked] = useState(new Set<string>());
  const [queries, setQueries] = useState(["", ""]);
  const panes = queries.map((query, i) => {
    const list = transferSide(rows, moved, i === 1, query);
    const ids = list.map(row => row[0]);
    return { list, ids, checked: ids.filter(id => marked.has(id)) };
  });
  const filter = (side: number, value: string) => setQueries(queries.map((q, i) => side === i ? value : q));
  function move(side: number) {
    const ids = panes[side].checked;
    const next = new Map(moved);
    for (const id of ids) next.set(id, side === 0);
    setMoved(next);
    setMarked(toggleMany(marked, ids, false));
    filter(1 - side, "");
  }
  function pane(side: number) {
    const label = side ? "已选" : "可选";
    const { list, ids, checked } = panes[side];
    return <div className="wi-pane">
      <label>
        <input type="checkbox" aria-label={"全选" + label + "筛选结果"} disabled={!interactive || !list.length}
          checked={!!list.length && list.length === checked.length}
          ref={input => { if (input) input.indeterminate = !!checked.length && checked.length < list.length; }}
          onChange={event => setMarked(toggleMany(marked, ids, event.currentTarget.checked))} />
        <strong>{label}</strong><span>{checked.length} / {list.length}</span>
      </label>
      <input type="search" aria-label={"搜索" + label} placeholder="名称或类别" disabled={!interactive}
        value={queries[side]} onChange={event => filter(side, event.currentTarget.value)} />
      <div className="wi-scroll">
        {list.map(([id, group]) => <label key={id} title={id + " · " + group}>
          <input type="checkbox" checked={marked.has(id)} disabled={!interactive}
            onChange={event => setMarked(toggleMany(marked, [id], event.currentTarget.checked))} />
          <span>{id}</span><small>{group}</small>
        </label>)}
        {!list.length && <div className="wi-empty">{queries[side] ? "无匹配项" : "暂无选项"}</div>}
      </div>
    </div>;
  }
  return <div className="wi" data-edit={!interactive} data-compact={width < 400}>
    <div className="wi-transfer">
      {pane(0)}
      <div>{["移入已选", "移回可选"].map((action, side) =>
        <button key={action} type="button" title={action} aria-label={action} className="wi-primary"
          disabled={!interactive || !panes[side].checked.length} onClick={() => move(side)}>{side ? "←" : "→"}</button>)}</div>
      {pane(1)}
    </div>
    <div className="wi-bar">
      {preview}<span aria-live="polite">已选 {transferSide(rows, moved, true, "").length} 项</span>
      <button type="button" className="wi-link" disabled={!interactive}
        onClick={() => { setMarked(new Set()); setMoved(new Map()); setQueries(["", ""]); }}>还原</button>
    </div>
  </div>;
}

function Checklist({ rows, interactive }: WidgetViewProps) {
  const [pendingOnly, filter] = useState(false);
  const [changed, revise] = useState(new Map<string, boolean>());
  const { groups, done } = checklistState(rows, changed);
  function update(items: string[][], value: boolean) {
    const next = new Map(changed);
    for (const item of items) next.set(rowKey(item), value);
    revise(next);
  }
  const full = done.size === rows.length;
  return <div className="wi wi-check" data-edit={!interactive}>
    <div className="wi-bar">
      <strong aria-live="polite">{done.size} / {rows.length} 已完成</strong>
      <div className="wi-progress"><i style={{ width: done.size / Math.max(rows.length, 1) * 100 + "%" }} /></div>
      <label><input type="checkbox" checked={pendingOnly} disabled={!interactive}
        onChange={event => filter(event.currentTarget.checked)} />只看未完成</label>
    </div>
    <div className="wi-scroll">
      {Array.from(groups, ([group, items]) => {
        const pending = items.filter(row => !done.has(rowKey(row)));
        const visible = pendingOnly ? pending : items;
        if (!visible.length) return null;
        return <div key={group} className="wi-group">
          <div className="wi-bar">
            <strong>{group}</strong><span>{items.length - pending.length} / {items.length}</span>
            <button type="button" className="wi-link" disabled={!interactive}
              onClick={() => update(items, !!pending.length)}>{pending.length ? "整组完成" : "整组取消"}</button>
          </div>
          {visible.map(row => <label key={rowKey(row)}>
            <input type="checkbox" checked={done.has(rowKey(row))} disabled={!interactive}
              onChange={event => update([row], event.currentTarget.checked)} />
            <span>{row[1]}</span>
          </label>)}
        </div>;
      })}
      {pendingOnly && full && <div className="wi-empty">✓ 全部核对完成</div>}
    </div>
    <div className="wi-bar">
      {preview}
      <button type="button" className="wi-link" disabled={!interactive} onClick={() => { revise(new Map()); filter(false); }}>还原</button>
      <button type="button" className="wi-primary" disabled={!interactive} onClick={() => update(rows, !full)}>
        {full ? "全部取消" : "全部完成"}
      </button>
    </div>
  </div>;
}

function SeatMap({ rows, interactive }: WidgetViewProps) {
  const [chosen, choose] = useState(new Set<string>());
  const { places, selected, aisles, columns } = seatState(rows, chosen);
  const name = (row: string[]) => row[0] + "排" + row[1] + "座";
  return <div className="wi wi-seats" data-edit={!interactive}>
    <div className="wi-bar wi-legend">
      <span><i />空闲</span><span><i />占用</span><span><i />已选</span>
    </div>
    <div className="wi-scroll">
      <div className="wi-stage">前 方</div>
      <div className="wi-plan" style={{ gridTemplateColumns: "auto repeat(" + Math.max(columns.length, 1) + ", 34px)" }}>
        {aisles.map((aisle, i) => <strong style={{ gridRow: i + 1, gridColumn: 1 }} title={aisle + "排"} key={aisle}>{aisle}</strong>)}
        {Array.from(places, ([id, row]) => <button key={id} type="button" className="wi-seat"
          style={{ gridRow: aisles.indexOf(row[0]) + 1, gridColumn: columns.indexOf(row[1]) + 2 }}
          disabled={!interactive || row[2] === "占用"} data-occupied={row[2] === "占用"} aria-pressed={row[2] === "空闲" && chosen.has(id)}
          title={name(row) + " · " + row[2]} aria-label={name(row) + " · " + row[2]}
          onClick={() => choose(toggleMany(chosen, [id], !chosen.has(id)))}>{row[1]}</button>)}
      </div>
    </div>
    <div className="wi-bar">
      <strong aria-live="polite">已选 {selected.length} 座</strong>
      <div className="wi-summary">{selected.length ? selected.map(row => <span key={rowKey(row)}>{name(row)}</span>) : "点击空闲座位"}</div>
      <button type="button" className="wi-link" disabled={!interactive || !selected.length} onClick={() => choose(new Set())}>清空</button>
    </div>
    {preview}
  </div>;
}

export const interactionViews = {
  "fold-panels": FoldPanels,
  "step-guide": StepGuide,
  "transfer-list": TransferList,
  checklist: Checklist,
  "seat-map": SeatMap,
};
