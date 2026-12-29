import type { LocalModelResult } from "./local-model";

// Only called inside workers. Hash and package the result before passing the immutable Blob to the UI.
export async function packLocalGlb(buffer: ArrayBuffer): Promise<LocalModelResult> {
  // On HTTP deployments SubtleCrypto may be unavailable. Compare equal-sized assets byte for byte there.
  const digest = self.crypto.subtle && await self.crypto.subtle.digest("SHA-256", buffer);
  return {
    glb: new Blob([buffer], { type: "model/gltf-binary" }),
    sha256: digest ? Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("") : null,
  };
}
