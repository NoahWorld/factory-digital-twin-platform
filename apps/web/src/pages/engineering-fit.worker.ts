import { EngineeringGeometryError } from "./engineering-glb";
import { readModelBounds, type LocalBounds } from "./engineering-fit-bounds";

export type FitReply = { bounds: LocalBounds } | { error: string };
self.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
  try {
    self.postMessage({ bounds: readModelBounds(data) } satisfies FitReply);
  } catch (reason) {
    if (!(reason instanceof EngineeringGeometryError || reason instanceof SyntaxError || reason instanceof TypeError)) throw reason;
    const error = reason instanceof EngineeringGeometryError ? reason.message : "GLB 文件的场景数据无法解析，请重新导出。";
    self.postMessage({ error } satisfies FitReply);
  }
};
