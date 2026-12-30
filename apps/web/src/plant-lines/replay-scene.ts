import { flexBelts } from "./flex-belts.ts";
import type { DynamicChannel, Frame, Mover, Replay } from "./model";
import { valueAt } from "./dynamics.ts";
import type { Position, Rotation } from "./dynamic-scene";

type MobilePose = { kind: Mover["kind"]; position: Position; rotation: Rotation };

// Position and orientation already include the containing device's transform.
// Never interpolate across a missing sample or another frame.
function movement(mover: Mover | undefined, frameId: string, step: number) {
  let i = 0;
  return (start: number, end: number, objectId: string) => {
    if (!mover) return;
    const { poses, kind } = mover;
    const path: DynamicChannel = { frameId, objectId, kind: "position", points: [] };
    const turns: DynamicChannel = { frameId, objectId, kind: "rotation", points: [] };
    while (i < poses.length && poses[i][0] < start) i++;
    while (i < poses.length && poses[i][0] < end) {
      const [t, x, y, z, a, b, c, w] = poses[i++];
      path.points.push([t, [x, y, z]]);
      turns.points.push([t, [a, b, c, w]]);
    }
    if (!path.points.length) return;
    return (time: number): MobilePose | undefined => {
      const position = valueAt(path, time, step);
      const rotation = valueAt(turns, time, step);
      if (Array.isArray(position) && position.length === 3 && Array.isArray(rotation) && rotation.length === 4) {
        return { kind, position, rotation };
      }
    };
  };
}

type Stay = {
  start: number;
  end: number;
  at: string;
  to?: string;
  transfer: number;
  latestEnd: number;
  motion?: (time: number) => MobilePose | undefined;
};

export type ReplayPose = {
  pieces: { at: string; to?: string; fraction: number; slot: number; beltFraction?: number; mover?: MobilePose }[];
  counts: Map<string, number>;
};

// Build once per result and frame. A track belongs to one Plant scope, so
// never join segments across tracks, even when their temporary IDs match.
export function indexReplay(frame: Frame, scopes: Replay[]) {
  const belts = flexBelts(frame);
  const known = new Set(frame.objects.map(o => o.id));
  const edges = new Set(frame.topology?.edges.map(e => e.from + ":" + e.to));
  const stays: Stay[] = [];
  for (const { tracks, step } of scopes) {
    for (const { points, mover } of tracks) {
      const within = movement(mover, frame.id, step);
      points.forEach(([start, end, frameId, at], index) => {
        if (frameId !== frame.id || !known.has(at) || !(end > start)) return;
        // Transfer is illustrative, not a measured position. Never infer an
        // edge from proximity, a gap in sampling, or a change of frame.
        const next = points[index + 1];
        const to = next && next[0] === end && next[2] === frame.id && known.has(next[3]) &&
          at !== next[3] && edges.has(at + ":" + next[3]) ? next[3] : undefined;
        const transfer = to ? Math.min(step, (end - start) / 2, 2) : 0;
        stays.push({ start, end, at, to, transfer, latestEnd: end, motion: within(start, end, at) });
      });
    }
  }
  if (!stays.length) return;
  stays.sort((a, b) => a.start - b.start);
  for (let i = 1; i < stays.length; i++) {
    stays[i].latestEnd = Math.max(stays[i].end, stays[i - 1].latestEnd);
  }

  // Binary search supports backwards seeking. Skip all earlier intervals
  // once even the longest overlapping stay has ended.
  let previous: ReplayPose | undefined;
  return (time: number): ReplayPose => {
    let lo = 0, hi = stays.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (stays[mid].start <= time) lo = mid + 1;
      else hi = mid;
    }
    const pieces: ReplayPose["pieces"] = [];
    const counts = new Map<string, number>();
    for (let i = lo - 1; i >= 0 && stays[i].latestEnd > time; i--) {
      const { at, start, end, to, transfer, motion } = stays[i];
      if (time >= end) continue;
      const slot = counts.get(at) ?? 0;
      counts.set(at, slot + 1);
      const fraction = transfer > 0 ? Math.max(0, 1 - (end - time) / transfer) : 0;
      const mover = motion?.(time);
      // Conveyor occupancy gives an interval, not a measured PCB coordinate.
      if (!mover && belts.has(at)) {
        const beltFraction = Math.min(1,(time-start)/Math.max(.001,end-start-transfer));
        pieces.push({at,to,fraction,slot,beltFraction});
        continue;
      }
      pieces.push(mover ? { at, to, fraction, slot, mover } : { at, to, fraction, slot });
    }
    // Oldest arrival at the base, so incoming units do not displace it.
    for (const p of pieces) p.slot = counts.get(p.at)! - p.slot - 1;
    // Keep the same pose between changes, avoiding redundant WebGL renders.
    if (previous && previous.pieces.length === pieces.length && previous.pieces.every((p, i) =>
      !p.mover && !pieces[i].mover && p.at === pieces[i].at && p.to === pieces[i].to && p.fraction === pieces[i].fraction && p.beltFraction === pieces[i].beltFraction)) return previous;
    return previous = { pieces, counts };
  };
}
