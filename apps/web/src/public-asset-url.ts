export const publicAssetUrl = (rootPath: string): string =>
  import.meta.env.BASE_URL + rootPath.slice(1);
