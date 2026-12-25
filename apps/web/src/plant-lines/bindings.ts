import type { DynamicChannel, DynamicKind, DynamicValue, Dynamics } from "./model";
import { channelId, dynamicText } from "./dynamics.ts";

export type TargetKind = Exclude<DynamicKind, "variable" | "chart">;
export type Binding = {
  frameId: string;
  sourceId: string;
  sourceKind: DynamicKind;
  targetId: string;
  targetKind: TargetKind;
  label: string;
  unit: string;
};
export type BindingState = { revision: number; bindings: Binding[] };

export function targetKinds(kind: DynamicKind): TargetKind[] {
  switch (kind) {
    case "position": case "rotation": return [kind];
    case "display": case "variable": case "chart": return ["display"];
    default: return [kind, "display"];
  }
}

export const sourceKey = (b: Binding) =>
  channelId({ frameId: b.frameId, objectId: b.sourceId, kind: b.sourceKind });
export const targetKey = (b: Binding) =>
  channelId({ frameId: b.frameId, objectId: b.targetId, kind: b.targetKind });

export function formatBinding(binding: Binding, value?: DynamicValue) {
  if (value === undefined) return "—";
  const prefix = binding.label ? binding.label + " " : "";
  return prefix + dynamicText(binding.sourceKind, value) + (binding.unit ? " " + binding.unit : "");
}

// All links read the original samples, even for swaps, fan-out or a cycle.
// No server samples are changed or copied. Missing sources must not silently
// show the old target's unrelated native value under the new interpretation.
export function bindScene(data: Dynamics[] | undefined, links: Binding[]) {
  if (!data?.length || !links.length) return data;
  const targets = new Set(links.map(targetKey));
  const bySource = new Map<string, Binding[]>();
  for (const b of links) {
    const key = sourceKey(b);
    const list = bySource.get(key) ?? [];
    list.push(b);
    bySource.set(key, list);
  }
  return data.map(scope => {
    const channels: DynamicChannel[] = [];
    for (const ch of scope.channels) {
      const key = channelId(ch);
      if (!targets.has(key)) channels.push(ch);
      for (const link of bySource.get(key) ?? []) {
        channels.push({ ...ch, objectId: link.targetId, kind: link.targetKind, binding: link });
      }
    }
    return { ...scope, channels };
  });
}
