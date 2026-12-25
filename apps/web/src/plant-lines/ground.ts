// The base plate belongs to the Plant view. It is independent of physical floor
// meshes, device selection and simulation. Plant XY projects to Three X,-Z.
type XY = { x: number; z: number };
type GroundSettings = {
  min?: unknown;
  max?: unknown;
  ShowBasePlate?: unknown;
  ShowGrid?: unknown;
  color?: unknown;
  spacing?: unknown;
};

function vector(value: unknown): value is number[] {
  return Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
}

export function groundLayout(settings: GroundSettings | undefined, min: XY, max: XY) {
  const a = settings?.min;
  const b = settings?.max;
  const usePlant = vector(a) && vector(b) && a[0] < b[0] && a[1] < b[1];
  const left = usePlant ? a[0] : min.x;
  const right = usePlant ? b[0] : max.x;
  const back = usePlant ? -b[1] : min.z;
  const front = usePlant ? -a[1] : max.z;
  const span = Math.max(.01, right - left, front - back);
  const raw = settings?.spacing;
  const spacing = typeof raw === "number" && raw >= .00001 && raw <= 100000 ? raw : span / 100;
  // Include the local origin and a cell beyond the outermost contents.
  const low = (n: number) => (Math.floor(Math.min(0, n) / spacing) - 1) * spacing;
  const high = (n: number) => (Math.ceil(Math.max(0, n) / spacing) + 1) * spacing;
  const x0 = low(left), x1 = high(right), z0 = low(back), z1 = high(front);
  return {
    x: (x0 + x1) / 2, z: (z0 + z1) / 2, width: x1 - x0, depth: z1 - z0,
    enabled: settings?.ShowBasePlate !== false,
    estimated: typeof settings?.ShowBasePlate !== "boolean" || !usePlant,
    lines: settings?.ShowGrid === true,
    spacing,
    color: typeof settings?.color === "string" && /^#[0-9a-f]{6}$/i.test(settings.color)
      ? settings.color : "#cfcac3",
  };
}
