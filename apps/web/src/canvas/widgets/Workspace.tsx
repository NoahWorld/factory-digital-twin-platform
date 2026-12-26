import { useState } from "react";
import { workspaceMath } from "../../../../../shared/widgets/workspace";
import type { WidgetViewProps } from "./view-types";
import "./workspace.css";

const numberFormat = new Intl.NumberFormat("zh-CN", { maximumSignificantDigits: 15 });
const fmt = (value: number) => numberFormat.format(value);
const weekdays = ["一", "二", "三", "四", "五", "六", "日"];

function Calendar(props: WidgetViewProps) {
  // Reset a transient selection when linked filters change the available dates.
  const dates = props.rows.map(row => row[0]).sort();
  return <Month key={dates.join(",")} first={dates[0]} {...props} />;
}

function Month({ rows, interactive, first, width, height }: WidgetViewProps & { first: string }) {
  const [day, select] = useState(first);
  if (!day) return null;
  const month = day.slice(0, 7);
  const cells = workspaceMath.monthCells(month);
  const entries = workspaceMath.lanes(rows);
  const events = entries.get(day) ?? [];
  const step = (delta: number) => {
    const target = workspaceMath.shiftMonth(month, delta);
    const next = [...entries.keys()].filter(date => date.startsWith(target)).sort()[0];
    select(next ?? target + "-01");
  };
  return <div className="ws-month" data-small={width < 420 || height < 210}>
    <div className="ws-days">
      <div className="ws-days-bar">
        <button type="button" aria-label="上个月" disabled={!interactive || month === "1000-01"} onClick={() => step(-1)}>‹</button>
        <strong>{month.slice(0, 4)} 年 {Number(month.slice(5))} 月</strong>
        <button type="button" aria-label="下个月" disabled={!interactive || month === "9999-12"} onClick={() => step(1)}>›</button>
      </div>
      <div className="ws-date-grid" style={{ gridTemplateRows: "repeat(" + (cells.length / 7 + 1) + ",minmax(0,1fr))" }}>
        {weekdays.map(d => <span key={d}>{d}</span>)}
        {cells.map((date, i) => !date ? <i key={i} /> : (
          <button type="button" key={date} aria-label={date + "，" + (entries.get(date)?.length ?? 0) + " 项日程"}
            aria-pressed={day === date} disabled={!interactive} onClick={() => select(date)}>
            {Number(date.slice(-2))}{entries.has(date) && <i />}
          </button>
        ))}
      </div>
    </div>
    <section className="ws-day-list" aria-live="polite">
      <header><strong>{day.slice(5).replace("-", "/")}</strong><span>{events.length} 项</span></header>
      {events.map(([, name, location, owner], i) =>
        <article key={i}><strong>{name}</strong><span>{location}</span><span>{owner}</span></article>)}
      {!events.length && <div className="ws-day-empty">当日无日程</div>}
      {first !== day && <button type="button" disabled={!interactive} onClick={() => select(first)}>返回首日</button>}
    </section>
  </div>;
}

function Gantt({ rows, width }: WidgetViewProps) {
  const count = Math.max(2, Math.min(12, Math.floor(.55 * width / 65)));
  const { days, tasks, axis } = workspaceMath.timeline(rows, count);
  const brief = days <= 365;
  const range = (date: string) => brief ? date.slice(5).replace("-", "/") : date.slice(0, 7);
  return <div className="ws-gantt">
    <div className="ws-gantt-overview"><span>{width >= 470 && axis.length > 0 && <>{axis[0].date} 起 · </>}{tasks.length} 项 · {days} 天</span>
      <span><i />已完成<i />待完成</span></div>
    <div className="ws-gantt-body">
      <div className="ws-gantt-line ws-gantt-axis">
        <span>任务</span><div>{axis.map(tick => <span key={tick.date} title={tick.date} style={{ left: tick.left * 100 + "%" }}>{range(tick.date)}</span>)}</div>
        <span>进度</span>
      </div>
      {tasks.map(({ name, from, to, left, width: span, progress, duration }, i) => {
        const detail = name + " · " + from + " 至 " + to + " · " + duration + " 天 · " + progress + "%";
        return <div key={i} className="ws-gantt-line" title={detail} aria-label={detail}>
          <span>{name}</span>
          <div>{axis.map(tick => <i key={tick.date} style={{ left: tick.left * 100 + "%" }} />)}
            <b style={{ left: left * 100 + "%", width: span * 100 + "%" }}><i style={{ width: progress + "%" }} /></b>
          </div>
          <span>{fmt(progress)}%</span>
        </div>;
      })}
    </div>
  </div>;
}

function Board({ rows, interactive }: WidgetViewProps) {
  const groups = workspaceMath.lanes(rows);
  return <div className="ws-board" style={{ gridTemplateColumns: "repeat(" + groups.size + ", minmax(125px,1fr))" }}>
    {[...groups].map(([phase, tasks]) => <section key={phase}>
      <header><i /><strong title={phase}>{phase}</strong><span>{tasks.length}</span></header>
      {tasks.map((row, i) => <Task key={JSON.stringify([i, ...row])} row={row} interactive={interactive} />)}
    </section>)}
  </div>;
}

function Task({ row, interactive }: { row: string[]; interactive: boolean }) {
  const [open, toggle] = useState(false);
  const [, name, owner, details] = row;
  return <button className="ws-task" type="button" aria-expanded={open} disabled={!interactive}
    onClick={() => toggle(!open)} title={name + " · " + owner}>
    <strong>{name}</strong>
    {open && <span className="ws-task-details">{details}</span>}
    <span className="ws-task-owner">
      <i aria-hidden="true">{Array.from(owner)[0]}</i><span>{owner}</span><b aria-hidden="true" />
    </span>
  </button>;
}

function Pivot({ rows }: WidgetViewProps) {
  const { columns, lines, columnTotals, total } = workspaceMath.pivot(rows);
  return <div className="ws-table-scroll">
    <table className="ws-table ws-pivot" aria-label="交叉汇总" style={{ minWidth: (columns.length + 2) * 76 }}>
      <thead><tr><th scope="col">分组</th>{columns.map(column => <th scope="col" key={column}>{column}</th>)}<th scope="col">合计</th></tr></thead>
      <tbody>{lines.map(({ name, cells, subtotal }) => <tr key={name}>
        <th scope="row">{name}</th>
        {cells.map((value, i) => <td key={columns[i]}>{value === null ? <span aria-label="无记录">—</span> : fmt(value)}</td>)}
        <td>{fmt(subtotal)}</td>
      </tr>)}</tbody>
      <tfoot><tr><th scope="row">合计</th>{columnTotals.map((value, i) => <td key={columns[i]}>{fmt(value)}</td>)}<td>{fmt(total)}</td></tr></tfoot>
    </table>
  </div>;
}

function TreeTable({ rows, interactive }: WidgetViewProps) {
  const { total, lines } = workspaceMath.tree(rows);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const branches = lines.filter(line => line.branch);
  const allClosed = branches.length > 0 && branches.every(line => collapsed.has(line.path));
  function toggle(path: string) {
    setCollapsed(previous => {
      const next = new Set(previous);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }
  return <div className="ws-table-scroll">
    <table className="ws-table ws-tree" aria-label="分级汇总">
      <thead><tr><th scope="col">
        <button type="button" disabled={!interactive || !branches.length}
          onClick={() => setCollapsed(new Set(allClosed ? [] : branches.map(line => line.path)))}>
          {allClosed ? "全部展开" : "全部折叠"}
        </button>
      </th><th scope="col">记录数</th><th scope="col">小计</th></tr></thead>
      <tbody>{lines.map(({ path, name, depth, branch, count, direct, subtotal }) => {
        const segments = path.split("/");
        if (segments.some((_, i) => i && collapsed.has(segments.slice(0, i).join("/")))) return null;
        const lineTitle = branch && direct ? path + " · 含本级 " + direct + " 条记录" : path;
        return <tr key={path} data-branch={branch}>
          <th scope="row" style={{ paddingLeft: (8 + depth * 14) + "px" }} title={lineTitle}>
            {branch ? <button type="button" disabled={!interactive} aria-expanded={!collapsed.has(path)} onClick={() => toggle(path)}>
              <i aria-hidden="true" /><span>{name}</span>
            </button> : <span className="ws-leaf">{name}</span>}
          </th><td>{count}</td><td>{fmt(subtotal)}</td>
        </tr>;
      })}</tbody>
      <tfoot><tr><th scope="row">总计</th><td>{rows.length}</td><td>{fmt(total)}</td></tr></tfoot>
    </table>
  </div>;
}

export const workspaceViews = {
  "agenda-calendar": Calendar,
  "task-gantt": Gantt,
  "task-board": Board,
  "pivot-table": Pivot,
  "tree-table": TreeTable,
};
