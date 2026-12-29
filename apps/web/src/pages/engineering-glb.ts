export class EngineeringGeometryError extends Error {}

export const maxBytes = 25 * 1024 * 1024;
export function withinBudget(ok: boolean) {
  if (!ok) throw new EngineeringGeometryError("模型超出本机示意图的复杂度限制，请拆分或简化模型。");
}
export function valid(ok: unknown): asserts ok {
  if (!ok) throw new EngineeringGeometryError("模型结构不符合要求，请重新读取原始 GLB。");
}

export function readGlbChunks(buffer: ArrayBuffer): { json: unknown; bin: number } {
  withinBudget(buffer.byteLength <= maxBytes);
  const view = new DataView(buffer);
  const word = (offset: number) => view.getUint32(offset, true);
  valid(buffer.byteLength >= 28 && word(0) === 0x46546c67 && word(4) === 2 && word(8) === buffer.byteLength);
  const jsonSize = word(12);
  withinBudget(jsonSize <= 4 * 1024 * 1024);
  const bin = 28 + jsonSize;
  valid(jsonSize % 4 === 0 && bin <= buffer.byteLength && word(16) === 0x4e4f534a &&
    word(bin - 4) === 0x004e4942 && word(bin - 8) === buffer.byteLength - bin);
  const document: {asset?: {version?: string}; buffers?: {uri?: string; byteLength: number}[]} = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(buffer, 20, jsonSize)));
  const data = document?.buffers?.[0];
  valid(document?.asset?.version === "2.0" && document.buffers?.length === 1 && data && data.uri === undefined &&
    Number.isSafeInteger(data.byteLength) && data.byteLength > 0 && data.byteLength <= buffer.byteLength - bin && buffer.byteLength - bin - data.byteLength <= 3);
  return { json: document, bin };
}
