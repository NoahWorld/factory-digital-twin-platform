import { findBuiltinImage } from "../../../../shared/builtin-images";
import { UserFacingError } from "../api";
import { imageAssetContentUrl, type ImageAsset } from "../canvas/image-assets";
import { readAssetContent, saveLocalModel } from "./local-model";
import { DEFAULT_BACKGROUND_WIDTH, type BackgroundInput } from "./scene-background";
import type { BackgroundReply, BackgroundResult } from "./scene-background.worker";

// Only reviewed, bundled SVGs can be rendered here. User-provided files must be raster originals.
async function builtinPng(url: string): Promise<Blob> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new UserFacingError("浏览器无法将内置矢量图转为 PNG。");
  ctx.drawImage(image, 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(new UserFacingError("内置图片转为 PNG 失败。"));
  }, "image/png"));
}

export async function backgroundFromImage(projectId: string, asset: ImageAsset): Promise<BackgroundInput> {
  const url = imageAssetContentUrl(projectId, asset.id);
  const base = asset.originalFilename.replace(/\.[^.]+$/u, "").trim().slice(0, 76) || "现场";
  const svg = findBuiltinImage(asset.id)?.format === "svg";
  const blob = svg ? await builtinPng(url) : await readAssetContent(url);
  return {
    file: new File([blob], svg ? `${base}.png` : asset.originalFilename, { type: blob.type }),
    name: `${base}背景模型`,
    widthMeters: DEFAULT_BACKGROUND_WIDTH,
  };
}

async function generateLocally(input: BackgroundInput): Promise<BackgroundResult> {
  if (!globalThis.Worker || !globalThis.createImageBitmap) throw new UserFacingError("当前浏览器不支持本机生成，请使用新版浏览器。");
  const worker = new Worker(new URL("./scene-background.worker.ts", import.meta.url), { type: "module" });
  try {
    return await new Promise<BackgroundResult>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<BackgroundReply>) => {
        if ("error" in data) reject(new UserFacingError(data.error));
        else resolve(data);
      };
      worker.onerror = worker.onmessageerror = () => reject(new UserFacingError("本机背景生成程序运行失败，请刷新页面后重试。"));
      worker.postMessage(input);
    });
  } finally {
    worker.terminate();
  }
}

export async function saveLocalBackground(projectId: string, input: BackgroundInput, stage: (label: string) => void) {
  stage("正在本机生成背景模型");
  const result = await generateLocally(input);
  return saveLocalModel(projectId, input.name, result, stage);
}
