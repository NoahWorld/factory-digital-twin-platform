import type { ModelAssetListResponse } from "./model-assets";

// Keep the full response for existing references, scene budgets and templates.
// Only new model choices follow the current catalog policy.
export function modelCatalog(result: Omit<ModelAssetListResponse, "requestId">, requestedFolder = "") {
  const online = result.onlineCatalog === true;
  const error = online && result.onlineError ? "线上模型目录加载失败，请刷新页面重试。" : null;
  const available = online
    ? (error ? [] : result.modelAssets.filter((asset) => asset.source === "online"))
    : result.modelAssets;
  const folders = online ? [...new Set(available.flatMap((asset) => asset.onlineFolder ? [asset.onlineFolder] : []))].sort() : [];
  const folder = folders.includes(requestedFolder) ? requestedFolder : "";
  const choices = folder ? available.filter((asset) => asset.onlineFolder === folder) : available;
  return { online, error, folders, folder, choices, total: available.length };
}
