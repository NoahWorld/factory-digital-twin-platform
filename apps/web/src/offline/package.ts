import { auditDownload } from "../auditDownload.ts";
import { apiUrl } from "../api";
import { publicAssetUrl } from "../public-asset-url";
import { publicationsPath } from "../publication-runtime";
import { builtin, check, PackageError, portableVersion, type OfflineVersion, type Resource } from "./snapshot";

// DTWIN v1: magic, little-endian manifest length, SHA-256 of UTF-8 JSON, JSON, then
// raw files in manifest order. No paths to extract, executable content or decompression.
const MAGIC = "DTWIN001";
const HEADER = 44;
const MAX_BYTES = 512 * 1024 * 1024;
const MAX_MANIFEST = 24 * 1024 * 1024;
type Progress = (message: string) => void;
const decoder = new TextDecoder("utf-8", { fatal: true });
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
async function digest(bytes: Uint8Array<ArrayBuffer>) {
  check(globalThis.crypto?.subtle, "浏览器无法校验文件，请通过 HTTPS 或本机 localhost 打开运行端。");
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

function inspectModel(bytes: Uint8Array) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const glb = data.getUint32(0, true) === 0x46546c67;
  let json = bytes;
  if (glb) {
    check(data.getUint32(4, true) === 2 && data.getUint32(8, true) === bytes.length
      && data.getUint32(16, true) === 0x4e4f534a, "GLB 文件头不完整。");
    const length = data.getUint32(12, true);
    check(length > 0 && length % 4 === 0 && length <= bytes.length - 20);
    const next = 20 + length;
    // Permit only the optional BIN chunk after the inspected JSON.
    check(next === bytes.length || (next + 8 <= bytes.length && data.getUint32(next + 4, true) === 0x004e4942
      && data.getUint32(next, true) === bytes.length - next - 8), "GLB 数据分块不完整或含额外内容。");
    json = bytes.subarray(20, 20 + length);
  }
  const model = JSON.parse(decoder.decode(json), (key, value) => {
    if (key === "uri") check(typeof value === "string"
      && /^data:(?:application\/(?:octet-stream|gltf-buffer)|image\/(?:png|jpeg|webp|ktx2|avif));base64,/i.test(value),
    "模型包含外部文件，请先合并贴图和缓冲区再发布。");
    check(!["__proto__", "prototype", "constructor"].includes(key));
    return value;
  });
  check(model?.asset?.version === "2.0", "模型格式不受支持。");
  return glb ? "model/gltf-binary" : "model/gltf+json";
}

// Never trust a MIME type from the package. SVG is restricted to the matching,
// hash-verified local catalog artwork. Uploaded images must be raster formats.
function contentType(resource: Resource, bytes: Uint8Array) {
  if (resource.kind === "model") return inspectModel(bytes);
  const starts = (s: string, at = 0) => [...s].every((c, i) => bytes[at + i] === c.charCodeAt(0));
  if (resource.kind === "image") {
    if (builtin(resource.id)?.contentType === "image/svg+xml") return "image/svg+xml";
    if (starts("\x89PNG\r\n\x1a\n")) return "image/png";
    if (starts("\xff\xd8\xff")) return "image/jpeg";
    if (starts("RIFF") && starts("WEBP", 8)) return "image/webp";
  } else {
    if (starts("ftyp", 4)) return starts("M4A", 8) || resource.kind === "audio" ? "audio/mp4" : "video/mp4";
    if (starts("\x1a\x45\xdf\xa3")) return "video/webm";
    if (starts("RIFF") && starts("WAVE", 8)) return "audio/wav";
    if (starts("OggS")) return "audio/ogg";
    if (bytes[0] === 255 && (bytes[1] & 246) === 240) return "audio/aac";
    if (starts("ID3") || (bytes[0] === 255 && (bytes[1] & 224) === 224)) return "audio/mpeg";
  }
  throw new PackageError("资源格式与清单不一致，已停止加载。");
}

async function verify(resource: Resource, blob: Blob): Promise<Blob> {
  check(resource.byteSize === blob.size, "资源大小不一致，文件可能已损坏。");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  check(hex(await digest(bytes)) === resource.sha256, "资源校验失败，文件可能已被修改。");
  return blob.slice(0, blob.size, contentType(resource, bytes));
}

const totalBytes = (version: OfflineVersion, size: number) =>
  HEADER + size + version.snapshot.resources.reduce((sum, file) => sum + file.byteSize, 0);

export async function createOfflinePackage(source: OfflineVersion, progress: Progress): Promise<Blob> {
  const version = portableVersion(source);
  const manifest = new TextEncoder().encode(JSON.stringify(version));
  check(manifest.length <= MAX_MANIFEST && totalBytes(version, manifest.length) <= MAX_BYTES,
    "超出离线包容量上限，请将配置控制在 24 MB、工程包控制在 512 MB 以内。");
  const header = new Uint8Array(HEADER);
  header.set(new TextEncoder().encode(MAGIC));
  new DataView(header.buffer).setUint32(8, manifest.length, true);
  header.set(await digest(manifest), 12);
  const parts: BlobPart[] = [header, manifest];
  const { resources, rootProjectId } = version.snapshot;
  const base = publicationsPath(rootProjectId) + "/" + encodeURIComponent(version.id) + "/resources/";
  for (const [index, resource] of resources.entries()) {
    progress("正在打包资源 " + (index + 1) + " / " + resources.length);
    const catalog = builtin(resource.id);
    const url = catalog ? publicAssetUrl(catalog.contentPath) : apiUrl(base + encodeURIComponent(resource.id) + "/content");
    const sameOrigin = new URL(url, document.baseURI).origin === location.origin;
    const response = await fetch(url, { credentials: catalog || sameOrigin ? "same-origin" : "include", signal: AbortSignal.timeout(120000) });
    check(response.ok, "资源无法下载，请检查访问权限与存储服务。");
    parts.push(await verify(resource, await response.blob()));
  }
  return new Blob(parts, { type: "application/octet-stream" });
}

export async function openOfflinePackage(file: Blob, progress: Progress) {
  check(file.size > HEADER && file.size <= MAX_BYTES, "文件为空、无效或超过 512 MB 上限。");
  const header = new Uint8Array(await file.slice(0, HEADER).arrayBuffer());
  check(decoder.decode(header.subarray(0, 8)) === MAGIC, "无法识别工程包，请选择当前版本导出的 .dtwin 文件。");
  const length = new DataView(header.buffer).getUint32(8, true);
  let offset = HEADER + length;
  check(length > 0 && length <= MAX_MANIFEST && offset <= file.size, "工程包清单长度无效。");
  const manifest = new Uint8Array(await file.slice(HEADER, offset).arrayBuffer());
  check(hex(await digest(manifest)) === hex(header.subarray(12)), "场景配置校验失败，请重新下载工程包。");
  const version = portableVersion(JSON.parse(decoder.decode(manifest)), true);
  check(file.size === totalBytes(version, length), "工程包不完整或存在多余内容。");
  const resources = new Map<string, Blob>();
  for (const resource of version.snapshot.resources) {
    progress("正在校验资源 " + (resources.size + 1) + " / " + version.snapshot.resources.length);
    const end = offset + resource.byteSize;
    resources.set(resource.id, await verify(resource, file.slice(offset, end)));
    offset = end;
  }
  return { version, resources };
}

export function downloadPackage(blob: Blob, title: string) {
  const a = document.createElement("a");
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = (title.replace(/[^\p{L}\p{N} ._-]/gu, "_").trim().slice(0, 72) || "工程") + ".dtwin";
  try { auditDownload(a,"离线包",""); } finally { window.setTimeout(() => URL.revokeObjectURL(url), 60000); }
}
