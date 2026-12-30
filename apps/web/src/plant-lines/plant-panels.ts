import * as T from "three";
import type { SceneReadings } from "./dynamic-scene";

// Plant stores COLORREF (red in the low byte). Paint plain text, never markup.
function color(value: number) {
  return 'rgb(' + [value & 255, (value >>> 8) & 255, (value >>> 16) & 255].join(',') + ')';
}

export function createPlantPanels() {
  const painters = new Map<string, (text?: string) => void>();
  let pixels = 0;
  let skipped = 0;
  return {
    get skipped() { return skipped; },
    bind(node: T.Mesh) {
      const { plantLabel: label, deviceId } = node.userData;
      if (!label || typeof deviceId !== 'string' || typeof label.text !== 'string' ||
          !Number.isFinite(label.aspect) || label.aspect <= 0 || !node.geometry.getAttribute('uv')) return false;
      const width = T.MathUtils.clamp(Math.round(96 * label.aspect), 48, 1024);
      const height = T.MathUtils.clamp(Math.round(width / label.aspect), 32, 384);
      if (pixels + width * height > 16 * 1024 * 1024) { skipped++; return false; }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) { skipped++; return false; }
      pixels += width * height;
      const texture = new T.CanvasTexture(canvas);
      texture.colorSpace = T.SRGBColorSpace;
      texture.anisotropy = 4;
      node.material = new T.MeshBasicMaterial({
        map: texture, toneMapped: false, side: T.DoubleSide, transparent: !!label.transparent,
        depthWrite: !label.transparent, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      });
      node.castShadow = node.receiveShadow = false;
      let previous: string | undefined;
      const paint = (value: string = label.text) => {
        if (previous === value) return;
        previous = value;
        context.clearRect(0, 0, width, height);
        if (!label.transparent) {
          context.fillStyle = color(label.background);
          context.fillRect(0, 0, width, height);
        }
        const rows = value.slice(0, 2048).split(/\r?\n/).slice(0, 32);
        const line = height / rows.length;
        context.font = Math.max(1, Math.floor(line * .78)) + 'px "Microsoft YaHei", "Segoe UI", sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillStyle = color(label.foreground);
        rows.forEach((row, i) => context.fillText(row, width / 2, line * (i + .5), width * .95));
        texture.needsUpdate = true;
      };
      paint();
      painters.set(deviceId, paint);
      return true;
    },
    update(readings?: SceneReadings) {
      painters.forEach((paint, id) => paint(readings?.get(id)?.display));
    },
    has(id: string) { return painters.has(id); },
  };
}
