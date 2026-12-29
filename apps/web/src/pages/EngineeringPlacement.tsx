import { useEffect, useMemo, useRef, useState } from "react";
import { findBuiltinModel, latestBuiltinModel } from "../../../../shared/builtin-models";
import { STANDALONE_3D_LIMITS } from "../../../../shared/standalone-3d";
import { ApiRequestError, errorMessage, reportError, request, UserFacingError } from "../api";
import { modelAssetContentUrl, modelAssetsPath, type ModelAsset, type ModelAssetListResponse } from "../canvas/model-assets";
import { Select } from "../components/Select";
import { maxBytes } from "./engineering-glb";
import { EngineeringGeometry } from "./EngineeringGeometry";
import { getLocalModelBounds } from "./engineering-fit";
import type { EngineeringGeometryResult } from "./engineering-geometry";
import type { EngineeringJob } from "./engineering-import";
import { equipmentMatch, equipmentTransform, openEngineeringDraft, type EquipmentBounds, type PlacementModel } from "./engineering-placement";
import { stripEquipmentMeshes } from "./engineering-strip";
import { readAssetContent, saveLocalModel } from "./local-model";

type Props = { job: EngineeringJob; projectId: string; is3D: boolean; onCreated: () => void };
type Selection = Record<number, string>;
const pageSize = 8;
const number = (n: number) => Number(n.toFixed(3));

async function readModel(projectId: string, asset: ModelAsset, signal: AbortSignal) {
  const url = modelAssetContentUrl(projectId, asset.id);
  if (asset.format !== "glb" || asset.byteSize > maxBytes) throw new UserFacingError("仅支持不超过 25 MiB 的 GLB 模型。");
  const blob = await readAssetContent(url, signal);
  if (blob.size !== asset.byteSize) throw new UserFacingError("模型大小与资源记录不一致，请刷新资源库。");
  return blob;
}

function deviceChoices(assets: ModelAsset[], sourceId: string) {
  return assets.filter(asset => asset.id !== sourceId && asset.format === "glb" && !asset.compression
    && (asset.source === "system" || asset.source === "upload") && !asset.inspection.animationCount && asset.byteSize <= maxBytes
    && (asset.source !== "system" || latestBuiltinModel(asset.id)?.id === asset.id))
    .map(asset => ({ id: asset.id, name: findBuiltinModel(asset.id)?.name ?? asset.originalFilename, asset }));
}

export function EngineeringPlacement({ job, projectId, is3D, onCreated }: Props) {
  const sourceId = job.resourceId!;
  const [source, setSource] = useState<{blob: Blob; assets: ModelAsset[]}>();
  const [geometry, setGeometry] = useState<EngineeringGeometryResult>();
  const [page, setPage] = useState(0);
  const [selection, setSelection] = useState<Selection>({});
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const choices = useMemo(() => deviceChoices(source?.assets ?? [], sourceId), [source, sourceId]);
  const slots = geometry?.equipment ?? [];
  const selected = slots.filter(slot => selection[slot.nodeIndex]);
  const matches = useMemo(() => {
    const suggested: Selection = {};
    const byLayer = new Map<string, string>();
    for (const slot of geometry?.equipment ?? []) {
      if (!byLayer.has(slot.sourceLayer)) byLayer.set(slot.sourceLayer, equipmentMatch(slot.sourceLayer, choices));
      const id = byLayer.get(slot.sourceLayer);
      if (id) suggested[slot.nodeIndex] = id;
    }
    return suggested;
  }, [geometry, choices]);

  async function run(label: string, operation: (signal: AbortSignal) => Promise<void>) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120_000)]);
    setStage(label);
    setError("");
    try {
      await operation(signal);
    } catch (reason) {
      if (controller.signal.aborted) return;
      reportError(reason, { operation: "engineering-draft", projectId, correlationId: job.id });
      setError(signal.aborted ? "本地处理超时，请检查模型大小与资源库后重试。"
        : reason instanceof ApiRequestError && reason.code === "network_error" ? "🔴 网络异常 · 重试次数：0，请核对资源库后重试。" : errorMessage(reason));
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setStage("");
    }
  }

  async function analyze(signal: AbortSignal) {
    const { modelAssets } = await request<ModelAssetListResponse>(modelAssetsPath(projectId), { signal });
    const model = modelAssets.find(item => item.id === sourceId && item.projectId === projectId);
    if (!model) throw new UserFacingError("未找到这次生成的模型，请检查资源库。");
    const blob = await readModel(projectId, model, signal);
    signal.throwIfAborted();
    setSource({ blob, assets: modelAssets });
  }

  async function place(signal: AbortSignal) {
    const models: PlacementModel[] = [];
    let baseId: string | null = sourceId;
    if (source && selected.length) {
      const bounds = new Map<string, EquipmentBounds>();
      const byId = new Map(choices.map(choice => [choice.id, choice]));
      const unique = new Set(selected.map(item => selection[item.nodeIndex]));
      if (selected.length > STANDALONE_3D_LIMITS.maximumInstances || unique.size > STANDALONE_3D_LIMITS.maximumUniqueModelAssets
        || Array.from(unique).reduce((sum, id) => sum + (byId.get(id)?.asset.byteSize ?? 0), 0) > STANDALONE_3D_LIMITS.maximumUniqueModelBytes) {
        throw new UserFacingError("选择的设备超过单个场景的模型预算，请减少替换数量。");
      }
      for (const slot of selected) {
        const device = byId.get(selection[slot.nodeIndex]);
        if (!device) throw new UserFacingError("设备模型已失效，请重新选择。");
        let box = bounds.get(device.id);
        if (!box) {
          setStage(`正在测量设备 ${bounds.size + 1} / ${unique.size} · ${device.name}`);
          const blob = await readModel(projectId, device.asset, signal);
          box = await getLocalModelBounds(await blob.arrayBuffer(), signal);
          bounds.set(device.id, box);
        }
        models.push({ id: device.id, label: device.name, transform: equipmentTransform(slot, box) });
      }
      setStage("正在生成保留原件的底座副本");
      const derived = await stripEquipmentMeshes(source.blob, selected.map(item => item.nodeIndex), signal);
      baseId = null;
      if (derived) {
        signal.throwIfAborted();
        const result = await saveLocalModel(projectId, job.name.slice(0, 65) + "-设备底座", derived, setStage, signal);
        signal.throwIfAborted();
        baseId = result.model.id;
        if (!result.reused) onCreated();
      }
    }
    if (baseId) models.unshift({ id: baseId, label: job.name });
    signal.throwIfAborted();
    openEngineeringDraft(projectId, { jobId: job.id, sourceId, models });
  }

  const busy = !!stage;
  return <div className="engineering-placement">
    <div className="engineering-placement-actions">
      {!source ? <button type="button" className="secondary-button" disabled={busy} onClick={() => void run("正在读取工程模型", analyze)}>查看平面与立体示意图</button>
        : <button type="button" className="secondary-button" disabled={busy} onClick={() => {
          setGeometry(undefined); setSource(undefined); setSelection({}); setPage(0); setError("");
        }}>收起示意图</button>}
      {is3D && !selected.length && <button type="button" className="secondary-button" disabled={busy} onClick={() => void run("正在打开草稿", place)}>加入 3D 场景草稿</button>}
    </div>
    {source && <EngineeringGeometry blob={source.blob} onAnalyzed={setGeometry} />}
    {is3D && slots.length > 0 && <section className="engineering-devices" aria-label="设备摆放">
      <h4>设备摆放 · {slots.length} 个矩形占位</h4>
      {choices.length ? <>
        <p>选用本项目的静态 GLB，按长边方向等比缩放并对齐底面。请在草稿中核对设备正反方向。</p>
        <div className="engineering-placement-actions">
          {Object.keys(matches).length > 0 && <button className="secondary-button" type="button" disabled={busy}
            onClick={() => setSelection({ ...matches, ...selection })}>应用同名建议（{Object.keys(matches).length}）</button>}
          {selected.length > 0 && <button type="button" className="secondary-button" disabled={busy} onClick={() => setSelection({})}>全部保留简化体</button>}
        </div>
        {slots.slice(page * pageSize, (page + 1) * pageSize).map((slot, index) => <label key={slot.nodeIndex}>
          <span>#{slot.nodeIndex} · {slot.sourceLayer}
            <small>{[slot.length,slot.width,slot.height].map(number).join(" × ")} 米 · {number(slot.yaw * 180 / Math.PI)}°</small>
          </span>
          <Select aria-label={`占位 ${page * pageSize + index + 1} 的设备`} disabled={busy} value={selection[slot.nodeIndex] ?? ""}
            onValueChange={value => setSelection({ ...selection, [slot.nodeIndex]: value })}>
            <option value="">保留简化体</option>
            {choices.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </Select>
        </label>)}
        {slots.length > pageSize && <div className="engineering-placement-actions">
          <button className="secondary-button" disabled={!page} type="button" onClick={() => setPage(page - 1)}>上一页</button>
          {page + 1} / {Math.ceil(slots.length / pageSize)}
          <button className="secondary-button" disabled={(page + 1) * pageSize >= slots.length} type="button" onClick={() => setPage(page + 1)}>下一页</button>
        </div>}
        {selected.length > 0 && <>
          <p>仅移除选中的占位，剩余底座另存为模型。原件保留，场景需手动保存。</p>
          <button type="button" disabled={busy} className="primary-button" onClick={() => void run("正在准备设备", place)}>确认替换 {selected.length} 台并加入草稿</button>
        </>}
      </> : <p>可先向模型库添加未压缩的静态 GLB，再选择替换简化体。</p>}
    </section>}
    {busy && <p role="status">{stage}…</p>}
    {error && <div className="engineering-import-error" role="alert">{error}</div>}
  </div>;
}
