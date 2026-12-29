import { ApiRequestError, request } from "../api";
import { modelAssetContentUrl, modelAssetsPath, type ModelAssetListResponse, type ModelAssetUploadResponse } from "../canvas/model-assets";

export type LocalModelResult = { glb: Blob; sha256: string | null };

export async function readAssetContent(url: string, signal?: AbortSignal): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch(url, { credentials: "include", signal });
  } catch (cause) {
    if (signal?.aborted || !(cause instanceof TypeError)) throw cause;
    throw new ApiRequestError("network_error", undefined, cause.message, { cause });
  }
  if (!response.ok) throw new ApiRequestError("request_failed", response.headers.get("x-request-id") ?? undefined,
    `Reading resource content failed: HTTP ${response.status}`, { status: response.status, method: "GET" });
  return response.blob();
}

// SubtleCrypto may be unavailable on an HTTP intranet. Yield between blocks on large GLBs.
async function sameBytes(bytes: Uint8Array, expected: Uint8Array, signal?: AbortSignal) {
  if (bytes.length !== expected.length) return false;
  const blockSize = 512 * 1024;
  for (let offset = 0; offset < bytes.length; offset += blockSize) {
    if (offset) await new Promise<void>(resolve => setTimeout(resolve, 0));
    signal?.throwIfAborted();
    const end = Math.min(offset + blockSize, bytes.length);
    for (let index = offset; index < end; index++) {
      if (bytes[index] !== expected[index]) return false;
    }
  }
  return true;
}

async function findExisting(projectId: string, { glb, sha256 }: LocalModelResult, signal?: AbortSignal) {
  const { modelAssets } = await request<ModelAssetListResponse>(modelAssetsPath(projectId), { signal });
  const candidates = modelAssets.filter(asset => asset.format === "glb" && asset.source !== "system" && asset.byteSize === glb.size);
  if (sha256) return candidates.find(asset => asset.sha256 === sha256);
  if (!candidates.length) return;
  const expected = new Uint8Array(await glb.arrayBuffer());
  for (const asset of candidates) {
    const blob = await readAssetContent(modelAssetContentUrl(projectId, asset.id), signal);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (await sameBytes(bytes, expected, signal)) return asset;
  }
}

export async function saveLocalModel(
  projectId: string,
  name: string,
  result: LocalModelResult,
  stage: (label: string) => void,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  stage("正在检查已有模型");
  const existing = await findExisting(projectId, result, signal);
  signal?.throwIfAborted();
  if (existing) return { model: existing, reused: true };
  stage("正在保存到 3D 模型库");
  const { modelAsset } = await request<ModelAssetUploadResponse>(
    `${modelAssetsPath(projectId)}?filename=${encodeURIComponent(name + ".glb")}`,
    { method: "POST", headers: { "content-type": result.glb.type }, body: result.glb, signal },
  );
  if (!modelAsset?.id || modelAsset.projectId !== projectId) {
    throw new ApiRequestError("invalid_response", undefined, "Missing or mismatched model after upload.");
  }
  return { model: modelAsset, reused: false };
}
