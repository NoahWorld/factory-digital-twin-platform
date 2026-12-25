import type { Device, Frame } from "./model";

export type LineNode = { item: Device; x: number; y: number; slot: number; order: number; color: string };
export type LineEdge = { from: LineNode; to: LineNode; paired: boolean };

function nodeColor(type: string) {
  switch (type) {
    case "Source": return "#56dfb0";
    case "Drain": return "#ffb86b";
    case "Buffer": case "PlaceBuffer": case "Store": return "#f1d568";
    case "FlowControl": case "Sorter": return "#f48ea5";
    case "Frame": return "#a3add9";
    case "ParallelProc": case "ParallelStation": return "#a390ff";
    case "Track": case "TwoLaneTrack": case "FootPath": return "#819ab7";
    default: return "#64bbff";
  }
}

// IDs are local to the current frame. Display names, list order, 3D positions
// and distance are never used to establish a material flow connection.
export function lineGraph(frame: Frame) {
  const items = new Map(frame.objects.map(o => [o.id, o]));
  const positions = new Map<string, LineNode>();
  const overlaps = new Map<string, LineNode[]>();
  for (const { id, x, y } of frame.topology?.nodes ?? []) {
    const item = items.get(id);
    if (!item || positions.has(id) || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    const node = { item, x, y, slot: 0, order: positions.size, color: nodeColor(item.type) };
    positions.set(id, node);
    const key = x + "," + y;
    const stack = overlaps.get(key) ?? [];
    stack.push(node);
    overlaps.set(key, stack);
  }
  // Coincident objects share the exact Plant coordinates. Offset only the
  // markers in screen pixels so that each one can be selected.
  for (const stack of overlaps.values()) {
    stack.forEach((node, i) => { node.slot = i - (stack.length - 1) / 2; });
  }
  const edges = new Map<string, LineEdge>();
  for (const link of frame.topology?.edges ?? []) {
    const from = positions.get(link.from);
    const to = positions.get(link.to);
    const key = link.from + ":" + link.to;
    if (!from || !to || edges.has(key)) continue;
    const reverse = edges.get(link.to + ":" + link.from);
    if (reverse) reverse.paired = true;
    edges.set(key, { from, to, paired: !!reverse });
  }
  return { positions, nodes: Array.from(positions.values()), edges: Array.from(edges.values()) };
}
