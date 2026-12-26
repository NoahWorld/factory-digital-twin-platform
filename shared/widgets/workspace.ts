import type { WidgetSpec } from "./spec";

export const workspace = {
  "agenda-calendar": {
    label: "日程月历", category: "业务协作", description: "切换月份，按日期浏览日程与负责人",
    keywords: "月视图 行程 安排 会议 活动 日历 calendar agenda",
    width: 560, height: 346,
    columns: [
      { label: "日期", kind: "date" }, { label: "日程", kind: "text" },
      { label: "时间地点", kind: "text" }, { label: "负责人", kind: "text" },
    ],
    sample: [
      ["2026-09-03", "创意简报", "09:00 · 松林会议室", "林夏"],
      ["2026-09-03", "合作方沟通", "14:30 · 线上", "周铭"],
      ["2026-09-08", "文案校对", "10:00 · 编辑室", "方禾"],
      ["2026-09-11", "分会场踏勘", "14:00 · 城市书房", "吴欣"],
      ["2026-09-16", "视觉评审", "15:00 · 创意中心", "林夏"],
      ["2026-09-23", "活动彩排", "13:00 · 城市书房", "周铭"],
      ["2026-09-26", "读书会", "10:00 · 城市书房", "吴欣"],
      ["2026-10-08", "活动复盘", "09:30 · 线上", "方禾"],
    ],
  },
  "task-gantt": {
    label: "甘特排期", category: "业务协作", description: "按日期比例呈现任务跨度与完成进度",
    keywords: "项目 计划 任务时间线 工期 排期 甘特图 gantt",
    width: 580, height: 338,
    columns: [
      { label: "任务", kind: "text" }, { label: "开始日期", kind: "date" },
      { label: "结束日期", kind: "date" }, { label: "进度（%）", kind: "percent" },
    ],
    orderedDates: [1, 2],
    sample: [
      ["需求访谈", "2026-09-03", "2026-09-06", "100"],
      ["方案设计", "2026-09-05", "2026-09-12", "100"],
      ["内容编排", "2026-09-10", "2026-09-18", "75"],
      ["视觉校对", "2026-09-14", "2026-09-21", "35"],
      ["邀请测试", "2026-09-19", "2026-09-25", "10"],
      ["公开发布", "2026-09-27", "2026-09-27", "0"],
    ],
  },
  "task-board": {
    label: "任务看板", category: "业务协作", description: "按阶段分栏，点击任务展开详情",
    keywords: "敏捷 待办 任务列表 卡片 状态 排序 kanban board",
    width: 610, height: 354,
    columns: [
      { label: "阶段", kind: "text" }, { label: "任务", kind: "text" },
      { label: "负责人", kind: "text" }, { label: "详情", kind: "long" },
    ],
    sample: [
      ["待安排", "整理嘉宾问题", "何川", "汇总报名表中的提问，按主题筛选出十个备选问题。"],
      ["待安排", "志愿者排班", "张楠", "确定签到、场务和摄影的当日值班表。"],
      ["进行中", "发布报名页", "余小满", "补全嘉宾简介和无障碍入场说明后开放报名。"],
      ["进行中", "印制导览手册", "顾月", "核对展区编号，确认打样和到货时间。"],
      ["已完成", "预约活动场地", "何川", "确认报告厅档期及设备清单，已交付场地预订凭据。"],
      ["已完成", "招募分享嘉宾", "余小满", "三场主题分享均已确认，邀请函已发出。"],
    ],
  },
  "pivot-table": {
    label: "交叉透视表", category: "业务协作", description: "汇总重复记录，交叉查看行列与总计",
    keywords: "二维交叉 分组 统计 求和 矩阵 pivot crosstab",
    width: 540, height: 315,
    columns: [
      { label: "行维度", kind: "text" }, { label: "列维度", kind: "text" }, { label: "数值", kind: "number" },
    ],
    sample: [
      ["公开讲座", "第一季", "260"], ["公开讲座", "第二季", "328"], ["公开讲座", "第三季", "495"],
      ["主题沙龙", "第一季", "125"], ["主题沙龙", "第二季", "208"], ["主题沙龙", "第三季", "230"],
      ["城市漫游", "第一季", "90"], ["城市漫游", "第二季", "96"], ["城市漫游", "第三季", "174"],
      ["周末工坊", "第二季", "72"], ["周末工坊", "第三季", "96"], ["周末工坊", "第三季", "44"],
    ],
  },
  "tree-table": {
    label: "树形汇总表", category: "业务协作", description: "用 / 划分层级，展开查看明细和小计",
    keywords: "组织层级 层次 路径 多级小计 预算 目录 tree-table",
    width: 510, height: 390,
    columns: [{ label: "分级路径", kind: "path" }, { label: "数值", kind: "number" }],
    sample: [
      ["内容运营/课程策划/线上课程", "3200"], ["内容运营/课程策划/线下培训", "5800"],
      ["内容运营/编辑审校", "2600"], ["活动推广/视觉设计", "2100"],
      ["活动推广/媒体投放", "6700"], ["活动推广/媒体投放", "900"],
    ],
  },
} satisfies Record<string, WidgetSpec>;

const dayMs = 86_400_000;
const day = (iso: string) => Date.parse(iso + "T00:00:00Z") / dayMs;
const isoDate = (epochDay: number) => new Date(epochDay * dayMs).toISOString().slice(0, 10);

// A date-only field denotes the same calendar day in every viewer's time zone.
function shiftMonth(month: string, step: number) {
  const [year, m] = month.split("-").map(Number);
  const index = year * 12 + m - 1 + step;
  if (index < 12000 || index >= 120000) return month;
  return String(Math.floor(index / 12)).padStart(4, "0") + "-" + String(index % 12 + 1).padStart(2, "0");
}

function monthCells(month: string): (string | null)[] {
  const first = day(month + "-01");
  const offset = (new Date(first * dayMs).getUTCDay() + 6) % 7;
  const days = month === "9999-12" ? 31 : day(shiftMonth(month, 1) + "-01") - first;
  return Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, i) =>
    i < offset || i >= offset + days ? null : isoDate(first + i - offset));
}

function timeline(rows: string[][], ticks: number) {
  const start = Math.min(...rows.map(row => day(row[1])));
  const end = Math.max(...rows.map(row => day(row[2])));
  const days = rows.length ? end - start + 1 : 0;
  // Both dates count. A one-day task occupies one full day, not a zero-width interval.
  const count = Math.min(days, Math.max(1, ticks));
  const axis = Array.from({ length: count }, (_, i) => {
    const offset = Math.floor(i * days / count);
    return { date: isoDate(start + offset), left: offset / days };
  });
  const tasks = rows.map(([name, from, to, pct]) => {
    const duration = day(to) - day(from) + 1;
    return { name, from, to, duration, left: (day(from) - start) / days, width: duration / days, progress: Number(pct) };
  });
  return { days, axis, tasks };
}

function lanes(rows: string[][]) {
  const byPhase = new Map<string, string[][]>();
  for (const row of rows) {
    const list = byPhase.get(row[0]) ?? [];
    list.push(row);
    byPhase.set(row[0], list);
  }
  return byPhase;
}

// Accumulate decimal coefficients at a common scale to avoid floating-point
// cancellation across grouped subtotals. The input contract already checks finiteness.
function totals(rows: string[][], column: number) {
  const parts = rows.map(row => {
    const decimal = row[column];
    const places = decimal.split(".")[1]?.length ?? 0;
    return { digits: BigInt(decimal.replace(".", "")), exponent: -places };
  });
  const scale = Math.min(0, ...parts.map(p => p.exponent));
  const values = parts.map(p => p.digits * 10n ** BigInt(p.exponent - scale));
  return { values, amount: (total: bigint) => Number(total.toString() + "e" + scale) };
}

function pivot(rows: string[][]) {
  const { values, amount } = totals(rows, 2);
  const groups = new Map<string, Map<string, bigint>>();
  const sums = new Map<string, bigint>();
  rows.forEach(([key, column], i) => {
    const group = groups.get(key) ?? new Map<string, bigint>();
    group.set(column, (group.get(column) ?? 0n) + values[i]);
    sums.set(column, (sums.get(column) ?? 0n) + values[i]);
    groups.set(key, group);
  });
  const columns = [...sums.keys()];
  return {
    columns,
    lines: [...groups].map(([name, group]) => ({
      name,
      cells: columns.map(k => group.has(k) ? amount(group.get(k)!) : null),
      subtotal: amount([...group.values()].reduce((a, b) => a + b, 0n)),
    })),
    columnTotals: [...sums.values()].map(amount),
    total: amount(values.reduce((a, b) => a + b, 0n)),
  };
}

type Branch = { path: string; name: string; count: number; direct: number; sum: bigint; children: Map<string, Branch> };
function tree(rows: string[][]) {
  const { values, amount } = totals(rows, 1);
  const root: Branch = { path: "", name: "", count: 0, direct: 0, sum: 0n, children: new Map() };
  rows.forEach(([path], i) => {
    let node = root;
    for (const part of path.split("/")) {
      const name = part.trim();
      let child = node.children.get(name);
      if (!child) {
        child = { path: node.path ? node.path + "/" + name : name, name, count: 0, direct: 0, sum: 0n, children: new Map() };
        node.children.set(name, child);
      }
      node = child;
      node.count++;
      node.sum += values[i];
    }
    node.direct++;
  });
  const lines: Array<{ path: string; name: string; depth: number; branch: boolean; count: number; direct: number; subtotal: number }> = [];
  function flatten(parent: Branch, depth: number) {
    for (const node of parent.children.values()) {
      lines.push({ path: node.path, name: node.name, depth, branch: node.children.size > 0,
        count: node.count, direct: node.direct, subtotal: amount(node.sum) });
      flatten(node, depth + 1);
    }
  }
  flatten(root, 0);
  return { lines, total: amount(values.reduce((a, b) => a + b, 0n)) };
}

export const workspaceMath = { shiftMonth, monthCells, timeline, lanes, pivot, tree };
