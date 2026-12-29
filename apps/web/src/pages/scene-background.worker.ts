import { packLocalGlb } from "./local-glb";
import { buildTexturedBackgroundPlaneGlb, readImageDimensions } from "../../../api/src/scene-background-glb";
import { backgroundImageFormat, validateKnownScale, validateSceneBackgroundFiles, type BackgroundInput } from "./scene-background";
import type { LocalModelResult } from "./local-model";

export type BackgroundResult = LocalModelResult;
export type BackgroundReply = BackgroundResult | { error: string };

async function generate({ file, widthMeters }: BackgroundInput): Promise<BackgroundResult> {
  const invalid = validateSceneBackgroundFiles("single-image", [file]).errors[0] ?? validateKnownScale(String(widthMeters));
  if (invalid) throw new Error(invalid);
  const imageBytes = new Uint8Array(await file.arrayBuffer());
  const imageFormat = backgroundImageFormat(file.name, imageBytes);
  const { width, height } = readImageDimensions(imageBytes, imageFormat);
  if (width > 16384 || height > 16384 || width * height > 64_000_000) {
    throw new Error("图片超过 6400 万像素或单边超过 16384 像素，请缩小后重试。");
  }
  // Header checks alone cannot detect a truncated image. Decode off the UI thread.
  const bitmap = await createImageBitmap(file, { resizeWidth: 1, resizeHeight: 1 });
  bitmap.close();
  const { bytes } = buildTexturedBackgroundPlaneGlb({ imageBytes, imageFormat, planeWidthMeters: widthMeters });
  return packLocalGlb(bytes.buffer as ArrayBuffer);
}

self.onmessage = async ({ data }: MessageEvent<BackgroundInput>) => {
  try {
    self.postMessage(await generate(data));
  } catch (error) {
    console.error("Scene background generation failed", error);
    // The encoder only emits local validation messages. Browser exceptions can contain system details.
    self.postMessage({ error: error instanceof Error && error.constructor === Error
      ? error.message : "无法读取图片，请确认文件完整并使用 PNG、JPEG 或 WebP 原图。" });
  }
};
