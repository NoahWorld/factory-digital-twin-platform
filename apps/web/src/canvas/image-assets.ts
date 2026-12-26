import { offlineResourceUrl } from "../offline/resources";
import { apiUrl } from "../api";
import { publicationResourceUrl } from "../publication-runtime";
import { findBuiltinImage } from "../../../../shared/builtin-images";
import type { ResourceUsage } from "./resource-usage";

export type ImageAsset = {
  id: string;
  projectId: string;
  originalFilename: string;
  format: "png" | "jpeg" | "webp" | "svg";
  contentType: string;
  byteSize: number;
  sha256: string;
  source: "upload" | "system";
  usage: ResourceUsage;
  createdAt: string;
};

export type ImageAssetListResponse = {
  imageAssets: ImageAsset[];
  requestId: string;
};

export type ImageAssetUploadResponse = {
  imageAsset: ImageAsset;
  requestId: string;
};

export type ImageAssetDeletionResponse = {
  deletedImageAssetId: string;
  usage: ResourceUsage;
  warning: string | null;
  requestId: string;
};

export const imageAssetsPath = (projectId: string): string =>
  `/api/v1/projects/${encodeURIComponent(projectId)}/image-assets`;

export const imageAssetContentUrl = (projectId: string, assetId: string): string => {
  const offline = offlineResourceUrl(assetId);
  if (offline) return offline;
  const builtin = findBuiltinImage(assetId);
  if (builtin) return `${import.meta.env.BASE_URL}${builtin.contentPath.slice(1)}`;
  const published = publicationResourceUrl(assetId);
  if (published) return published;
  return apiUrl(`${imageAssetsPath(projectId)}/${encodeURIComponent(assetId)}/content`);
};

export const imageAssetPath = (projectId: string, assetId: string): string =>
  `${imageAssetsPath(projectId)}/${encodeURIComponent(assetId)}`;
