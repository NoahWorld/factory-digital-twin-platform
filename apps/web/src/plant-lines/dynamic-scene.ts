import { dynamicText, indexChannels, valueAt } from "./dynamics.ts";
import { formatBinding } from "./bindings.ts";
import type { Dynamics, Frame } from "./model";

export type Position = [number, number, number];
export type Rotation = [number, number, number, number];

export type DeviceReading = {
  position?: Position;
  rotation?: Rotation;
  initialRotation?: Rotation;
  visible?: boolean;
  display?: string;
  state?: string;
  count?: number;
};
export type SceneReadings = ReadonlyMap<string, DeviceReading>;

const lights = new Map([
  ["working", "#39e5ab"], ["blocked", "#ffb454"], ["setup", "#b99aff"],
  ["failed", "#ff626e"], ["paused", "#ffbd7d"], ["idle", "#889eb0"], ["occupied", "#4dcfff"],
]);
export const stateLight = (state: string) => lights.get(state) ?? "#88a4bf";

// Read the last known sample independently on every seek. Values for objects
// outside the active Plant frame never participate even if their IDs match.
export function sceneReadings(frame: Frame, scopes: Dynamics[]) {
  const variables = new Set(frame.objects.filter(o => o.type === "Variable").map(o => o.id));
  const entries = indexChannels([frame], scopes).filter(({ channel: { kind, objectId } }) =>
    kind !== "chart" && (kind !== "variable" || variables.has(objectId)));
  if (!entries.length) return;
  let previous: SceneReadings | undefined;
  let last: unknown[] = [];
  return (seconds: number) => {
    const values = entries.map(({ channel, step }) => valueAt(channel, seconds, step));
    if (previous && values.every((v, i) => v === last[i])) return previous;
    last = values;
    const readings = new Map<string, DeviceReading>();
    entries.forEach(({ channel }, i) => {
      const v = values[i];
      if (v === undefined) return;
      const record = readings.get(channel.objectId) ?? {};
      switch (channel.kind) {
        case "position": if (Array.isArray(v) && v.length === 3) record.position = v; break;
        case "rotation": {
          // External rotations are offsets from the imported pose. Plant runs use their first quaternion as the baseline.
          const initial: (typeof channel.points)[number][1] = channel.relativeRotation ? [0,0,0,1] : channel.points[0][1];
          if (Array.isArray(v) && v.length === 4 && Array.isArray(initial) && initial.length === 4) {
            record.rotation = v;
            record.initialRotation = initial;
          }
          break;
        }
        case "visible": if (typeof v === "boolean") record.visible = v; break;
        case "variable":
        case "display":
          record.display = channel.binding ? formatBinding(channel.binding, v) : dynamicText("display", v);
          break;
        case "state": record.state = String(v); break;
        case "count": if (typeof v === "number") record.count = v; break;
      }
      readings.set(channel.objectId, record);
    });
    return previous = readings;
  };
}
