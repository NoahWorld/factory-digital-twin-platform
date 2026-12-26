function allocateUrls(files: Iterable<[string, Blob]>) {
  const urls = new Map<string, string>();
  const release = () => {
    for (const url of urls.values()) URL.revokeObjectURL(url);
    urls.clear();
  };
  try {
    for (const [key, blob] of files) urls.set(key, URL.createObjectURL(blob));
    return { urls, release };
  } catch (reason) {
    release();
    throw reason;
  }
}

// Installed only while a validated package is open. Never fall back to server URLs.
let current: Map<string, string> | null = null;
export const isOfflineRuntime = () => current !== null;
export const offlineResourceUrl = (id: string) => current ? current.get(id) ?? "data:," : null;

export function installOfflineResources(blobs: Map<string, Blob>) {
  const { urls, release } = allocateUrls(blobs);
  current = urls;
  return () => {
    if (current === urls) current = null;
    release();
  };
}

// Never take executable decoders from an imported project. The deployed decoder
// bundle stays available when the user closes one project and opens the next.
let decoders: Map<string, string> | null = null;
export function installOfflineDecoders(files: [string, Blob][]) {
  const { urls, release } = allocateUrls(files);
  decoders = urls;
  return () => {
    if (decoders === urls) decoders = null;
    release();
  };
}

export function offlineDecoderUrl() {
  if (!current) return undefined;
  const active = decoders;
  return (url: string) => /^(?:blob:|data:)/i.test(url) ? url : active?.get(url) ?? "data:,";
}
