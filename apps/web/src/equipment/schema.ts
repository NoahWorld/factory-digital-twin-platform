export const kinds = { lamp: "状态灯", metric: "数值", bar: "进度条", trend: "趋势线", gauge: "仪表", text: "文本" } as const;
export type Field = { label: string; key: string; unit: string };
export type Attribute = Field & { type: "number" | "string" | "boolean" };
export type Tile = Field & {
  kind: keyof typeof kinds; x: number; y: number; w: number; h: number;
  color: string; animated: boolean; max: number;
};
export type Panel = { name: string; items: Tile[] };
export type Equipment = { name: string; modelId: string; attributes: Attribute[]; panel: Panel | null };
export type Entry = { id: string; revision: number };
export type Product = Entry & Omit<Equipment, "panel"> & { panelId: string | null };
export type PanelRecord = Entry & Panel;
export type Library = {
  products: Product[]; panels: PanelRecord[]; canManage: boolean;
  usage: { productId: string; project: string; projectId: string; name: string; assetId: string }[];
};

const object = (v: unknown, keys: string): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).every(k => keys.split(" ").includes(k));
const text = (v: unknown, max: number, min = 1): v is string =>
  typeof v === "string" && v.length <= max && v.length >= min && v.trim() === v && !/[\u0000-\u001f]/.test(v);
const integer = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const field = (v: Record<string, unknown>) => text(v.key,80) && /^[A-Za-z][A-Za-z0-9._:-]*$/.test(v.key) && text(v.label,40) && text(v.unit,16,0);
export function incompatible(attributes: Attribute[],items: Tile[]) {
  return items.some(t=>{
    const a=attributes.find(f=>f.key===t.key);
    return !a || (["trend","gauge","bar"].includes(t.kind) && a.type!=="number");
  });
}
export function validPanel(v: unknown): v is Panel {
  return object(v,"name items") && text(v.name,80) && Array.isArray(v.items)
    && v.items.length > 0 && v.items.length <= 24 && v.items.every(t =>
      object(t,"label key unit kind x y w h color animated max") && field(t)
      && typeof t.kind === "string" && Object.prototype.hasOwnProperty.call(kinds,t.kind)
      && integer(t.w,2,12) && integer(t.h,2,8) && integer(t.x,0,12-t.w) && integer(t.y,0,8-t.h)
      && typeof t.color === "string" && /^#[0-9a-fA-F]{6}$/.test(t.color)
      && typeof t.animated === "boolean" && integer(t.max,1,1_000_000_000));
}
export function validEquipment(v: unknown): v is Equipment {
  return object(v,"name modelId attributes panel") && text(v.name,80) && text(v.modelId,128,0)
    && (!v.modelId || /^builtin:[a-zA-Z0-9_.:-]+$/.test(v.modelId))
    && (v.panel === null || validPanel(v.panel)) && Array.isArray(v.attributes)
    && v.attributes.length > 0 && v.attributes.length <= 64 && v.attributes.every(a =>
      object(a,"label key unit type") && field(a) && ["number","string","boolean"].includes(String(a.type))
      && typeof a.type === "string") && new Set(v.attributes.map(a => a.key)).size === v.attributes.length;
}

export function tile(kind: Tile["kind"], key: string, label: string, unit: string, x: number, y: number, w: number, h: number): Tile {
  return { kind, key, label, unit, x, y, w, h, color: kind === "lamp" ? "#28e5b1" : "#58caff", animated: true, max: 100 };
}
export const defaultPanel = (): PanelRecord => ({
  id: "", revision: 0, name: "设备运行概览", items: [
    tile("lamp","status","设备状态","",0,0,4,3),
    tile("metric","cycleTime","生产节拍","s",4,0,4,3),
    tile("metric","output","累计产量","件",8,0,4,3),
    tile("trend","cycleTime","节拍趋势","s",0,3,12,5),
  ],
});
export function defaultProduct(): Product {
  return { id:"", revision:0, name:"", modelId:"", panelId:null, attributes:[
    { key:"status", label:"设备状态", unit:"", type:"string" },
    { key:"cycleTime", label:"生产节拍", unit:"s", type:"number" },
    { key:"output", label:"累计产量", unit:"件", type:"number" },
  ] };
}

export function definition(product: Product, panels: PanelRecord[]): Equipment {
  const linked = panels.find(p => p.id === product.panelId);
  return { name: product.name, attributes: product.attributes, modelId: product.modelId,
    panel: linked ? {name: linked.name, items: linked.items} : null };
}

export function addTile(items: Tile[], kind: Tile["kind"]): Tile | undefined {
  const lamp = kind === "lamp" || kind === "text";
  for (const [w,h] of [[4,3],[3,2],[2,2]]) {
    for (let y = 0; y <= 8-h; y++) for (let x = 0; x <= 12-w; x++) {
      if (!items.some(t => x < t.x+t.w && x+w > t.x && y < t.y+t.h && y+h > t.y))
        return tile(kind, lamp ? "status" : "output", kinds[kind], "", x, y, w, h);
    }
  }
}
