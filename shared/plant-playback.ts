export const playbackSpeeds = [0.5, 1, 2, 4, 8, 16, 60, 240] as const;

// Offsets are percentages of the viewport, positive to the right and down.
// Omitted angles keep the model's automatic framing.
export type PlantModelView = {
  offsetX?: number;
  offsetY?: number;
  zoom?: number;
  azimuth?: number;
  elevation?: number;
};

export const viewLimits = {
  offsetX: [-100, 100],
  offsetY: [-100, 100],
  zoom: [25, 500],
  azimuth: [-180, 180],
  elevation: [1, 90],
} as const satisfies Record<keyof PlantModelView, readonly [number, number]>;

export function validModelView(value: unknown): value is PlantModelView {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).every(([key, item]) => {
    if (!Object.prototype.hasOwnProperty.call(viewLimits, key)) return false;
    const [min, max] = viewLimits[key as keyof PlantModelView];
    return Number.isInteger(item) && item >= min && item <= max;
  });
}

export type PlantPlayback = {
  autoLoop?: boolean;
  speed?: typeof playbackSpeeds[number];
  hideControls?: boolean;
  hideTools?: boolean;
  hideStatus?: boolean;
  transparent?: boolean;
};

export function validPlayback(value: unknown): value is PlantPlayback {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).every(([key, item]) => key === "speed"
    ? playbackSpeeds.some(speed => speed === item)
    : ["autoLoop", "hideControls", "hideTools", "hideStatus", "transparent"].includes(key) && typeof item === "boolean");
}
