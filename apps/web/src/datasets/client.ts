import { request, UserFacingError } from "../api";

export type DatasetField = {
  key: string;
  label: string;
  path: string;
  type: "number" | "string" | "boolean";
};
export type DatasetInput = {
  name: string;
  dataSourceId: string;
  arrayPath: string;
  fields: DatasetField[];
};
export type Dataset = DatasetInput & { id: string; revision: number; usageCount: number };
export type DatasetSample = {
  rows: (string | number | boolean | null)[][];
  totalRows: number;
  collectedAt: string;
  sourceTimestamp: string | null;
  truncated: boolean;
  intervalSeconds: number;
};
export type DatasetResult = DatasetSample & { fields: Omit<DatasetField, "path">[] };

const base = (projectId: string) => `/api/v1/projects/${encodeURIComponent(projectId)}/datasets`;
const resource = (projectId: string, id: string) => `${base(projectId)}/${encodeURIComponent(id)}`;

export async function listDatasets(projectId: string, signal?: AbortSignal) {
  const { datasets } = await request<{ datasets: Dataset[] }>(base(projectId), { signal });
  if (!Array.isArray(datasets)) throw new UserFacingError("无法读取项目数据集列表。");
  return datasets;
}

export async function saveDataset(projectId: string, input: DatasetInput, existing?: Dataset) {
  const { name, dataSourceId, arrayPath, fields } = input;
  const { dataset } = await request<{ dataset: Dataset }>(
    existing ? resource(projectId, existing.id) : base(projectId),
    {
      method: existing ? "PATCH" : "POST",
      body: JSON.stringify({ name, dataSourceId, arrayPath, fields, revision: existing?.revision }),
    },
  );
  return dataset;
}

export async function deleteDataset(projectId: string, item: Dataset) {
  await request(`${resource(projectId, item.id)}?revision=${item.revision}`, { method: "DELETE" });
}

function checkedSample<T extends DatasetSample>(sample: T, fields: DatasetResult["fields"]) {
  if (!sample || !Array.isArray(fields) || fields.length < 1 || fields.length > 8
    || !Array.isArray(sample.rows) || sample.rows.length > 32
    || !Number.isSafeInteger(sample.totalRows) || sample.totalRows < sample.rows.length
    || typeof sample.intervalSeconds !== "number" || !Number.isFinite(sample.intervalSeconds) || sample.intervalSeconds <= 0
    || !Number.isFinite(Date.parse(sample.collectedAt))
    || (sample.sourceTimestamp != null && !Number.isFinite(Date.parse(sample.sourceTimestamp)))
    || sample.rows.some(row => !Array.isArray(row) || row.length !== fields.length || row.some((v, i) =>
      v !== null && (typeof v !== fields[i].type || (typeof v === "number" && !Number.isFinite(v)))))) {
    throw new UserFacingError("数据集返回的表格与字段定义不一致，请检查接口。");
  }
  return sample;
}

export async function previewDataset(projectId: string, input: DatasetInput, signal?: AbortSignal) {
  const { name, dataSourceId, arrayPath, fields } = input;
  const { sample } = await request<{ sample: DatasetSample }>(`${base(projectId)}/preview`, {
    method: "POST", body: JSON.stringify({ name, dataSourceId, arrayPath, fields }), signal,
  });
  return checkedSample(sample, fields);
}

export async function queryDataset(projectId: string, id: string, signal: AbortSignal) {
  const { sample } = await request<{ sample: DatasetResult }>(`${resource(projectId, id)}/query`, {
    method: "POST", signal,
  });
  return checkedSample(sample, sample?.fields);
}
