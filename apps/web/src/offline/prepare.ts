import { loadModelRuntimeModules } from "../scene/model-runtime-modules";
import { installOfflineDecoders } from "./resources";

const decoderFiles = [
  "basis/basis_transcoder.js", "basis/basis_transcoder.wasm",
  "draco/draco_wasm_wrapper.js", "draco/draco_decoder.wasm", "draco/draco_decoder.js",
];

async function decoder(file: string, signal: AbortSignal): Promise<[string, Blob]> {
  const path = import.meta.env.BASE_URL + "decoders/" + file;
  const response = await fetch(path, { mode: "same-origin", credentials: "omit", redirect: "error", signal });
  const blob = await response.blob();
  if (!response.ok || !blob.size || blob.type.startsWith("text/html")) throw new Error(file);
  if (file.endsWith(".wasm") && !WebAssembly.validate(await blob.arrayBuffer())) throw new Error(file);
  return [path, blob];
}

export async function prepareOfflinePlayer(signal: AbortSignal) {
  if (!crypto.subtle) throw new Error("需要安全上下文");
  const [files] = await Promise.all([
    Promise.all(decoderFiles.map(file => decoder(file, signal))),
    loadModelRuntimeModules(),
    import("../scene/scene-runtime"),
    import("@dimforge/rapier3d-compat"),
  ]);
  signal.throwIfAborted();
  return installOfflineDecoders(files);
}
