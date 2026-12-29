import { packLocalGlb } from "./local-glb";
import type { LocalModelResult } from "./local-model";
import { reportError } from "../errors";
import { EngineeringGeometryError } from "./engineering-glb";
import { analyzeEngineeringGeometry, stripEngineeringEquipment, type EngineeringGeometryResult } from "./engineering-geometry";

export type GeometryRequest = { blob: Blob; indices?: number[] };
export type GeometryResponse = { result: EngineeringGeometryResult | LocalModelResult | null } | { error: string };

self.onmessage = async ({ data }: MessageEvent<GeometryRequest>) => {
  try {
    const buffer = await data.blob.arrayBuffer();
    const result = data.indices === undefined
      ? analyzeEngineeringGeometry(buffer)
      : stripEngineeringEquipment(buffer, data.indices);
    self.postMessage({ result: result instanceof ArrayBuffer ? await packLocalGlb(result) : result });
  } catch (reason) {
    reportError(reason, { operation: data.indices ? "strip-engineering-meshes" : "inspect-engineering-geometry" });
    self.postMessage({ error: reason instanceof EngineeringGeometryError
      ? reason.message : "无法解析工程模型，请检查转换结果是否完整。" });
  }
};
