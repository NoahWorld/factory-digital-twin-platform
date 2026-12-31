import { channelId, dynamicLabels, valueAt, type Reading } from "./dynamics.ts";
import type { DynamicChannel, DynamicValue } from "./model";
import { csv, type Sample } from "./monitor.ts";

type Stats = {
  channel: Pick<DynamicChannel,"frameId"|"objectId"|"kind">;
  n: number; rejected: number; changes: number;
  min?: number; max?: number; first?: DynamicValue; last?: DynamicValue;
};

function observation(row: Stats, value: DynamicValue | undefined) {
  if (value===undefined) return;
  if (row.last!==undefined && (Array.isArray(value) || Array.isArray(row.last)
    ? JSON.stringify(value)!==JSON.stringify(row.last) : value!==row.last)) row.changes++;
  row.first ??= value;
  row.last=value;
  if (typeof value==="number") {
    row.min=Math.min(row.min ?? value,value);
    row.max=Math.max(row.max ?? value,value);
  }
}

// Keep raw sample counts separate from boundary values computed from Plant's
// delta-encoded channels. Otherwise a clip between changes would appear empty.
export function runStats(readings: Reading[], from: number, to: number) {
  return readings.map(({channel,step})=>{
    const row:Stats={channel,n:0,rejected:0,changes:0};
    observation(row,valueAt(channel,from,step));
    for (const [time,value] of channel.points) if (time>=from && time<=to) {
      row.n++;
      observation(row,value);
    }
    observation(row,valueAt(channel,to,step));
    return row;
  });
}

export function monitorStats(samples: Sample[]) {
  const map = new Map<string,Stats>();
  for (const sample of samples) for (const point of sample.points) {
    const key=channelId(point);
    const row=map.get(key) ?? {channel:point,n:0,rejected:0,changes:0};
    if (point.masked || (point.quality && point.quality!=="good")) row.rejected++;
    else {
      row.n++;
      observation(row,point.value);
    }
    map.set(key,row);
  }
  return Array.from(map.values());
}

export function statsCsv(rows: Stats[], project: string, version: number, record: string, source: string,
    from: number|string, to: number|string, truncated=false) {
  const cell = (v:DynamicValue|undefined)=>typeof v==="number" ? v : String(v ?? "");
  return csv([
    ["项目ID","版本","任务或监控段","来源","开始","结束","截断","框架ID","对象ID","指标",
      "有效采样数","排除数","数值变化次数","首值","末值","最小值","最大值"],
    ...rows.map(({channel,n,rejected,changes,first,last,min,max})=>[
      project,version,record,source,from,to,truncated?"是":"否",channel.frameId,channel.objectId,dynamicLabels[channel.kind],
      n,rejected,changes,cell(first),cell(last),min??"",max??"",
    ]),
  ]);
}
