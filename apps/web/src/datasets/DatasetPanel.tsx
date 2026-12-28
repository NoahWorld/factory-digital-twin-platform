import { useEffect, useRef, useState } from "react";
import { errorMessage, request } from "../api";
import { useNotifications } from "../components/NotificationProvider";
import { Select } from "../components/Select";
import { checkedProbe } from "../data-source-probe";
import {
  dataSourceProbePath, dataSourcesPath, sourceTypeLabel, type DataSourceListResponse, type ProjectDataSource,
} from "../data-sources";
import {
  deleteDataset, previewDataset, saveDataset, type Dataset, type DatasetField, type DatasetInput, type DatasetSample,
} from "./client";
import { discoverArrays, inferFields, nextFieldKey, validPath, type DetectedArray } from "./discovery";
import "./dataset-panel.css";

type Props = {
  projectId: string;
  datasets: Dataset[];
  canDelete: boolean;
  draftUsage: ReadonlyMap<string, number>;
  onChange: (next: Dataset[]) => void;
  onClose: () => void;
  onOpenSources: () => void;
};

function initial(item?: Dataset, sourceId = ""): DatasetInput {
  if (!item) return { name: "", dataSourceId: sourceId, arrayPath: "$", fields: [] };
  const { name, dataSourceId, arrayPath, fields } = item;
  return { name, dataSourceId, arrayPath, fields };
}

function validate(input: DatasetInput) {
  if (!input.dataSourceId) return "请选择已保存的 REST 或 WebSocket 数据源。";
  if (!validPath(input.arrayPath)) return "请填写数组路径，例如 $ 或 $.data。";
  if (!input.fields.length) return "请识别或添加至少一个字段。";
  const labels = new Set<string>();
  for (const [i, field] of input.fields.entries()) {
    if (!field.label) return "请填写第 " + (i + 1) + " 列的名称。";
    if (labels.has(field.label)) return "列名「" + field.label + "」重复，请修改。";
    if (!validPath(field.path)) return "第 " + (i + 1) + " 列的取值路径无效，请填写 $ 或 $.字段名。";
    labels.add(field.label);
  }
  return null;
}

function Preview({ fields, sample }: { fields: DatasetField[]; sample: DatasetSample }) {
  return <section className="ds-preview" aria-label="数据预览">
    <div className="ds-line">
      <h3>数据预览</h3>
      <span role="status">共 {sample.totalRows} 行{sample.truncated && " · 显示前 " + sample.rows.length + " 行"} · {new Date(sample.collectedAt).toLocaleTimeString()} 采集</span>
    </div>
    <div className="ds-scroll">
      <table aria-label="数据集预览表">
        <thead><tr>{fields.map(field => <th scope="col" key={field.key}>{field.label}</th>)}</tr></thead>
        <tbody>
          {sample.rows.map((row, i) => <tr key={i}>{row.map((cell, j) =>
            <td key={fields[j].key}>{cell === null ? <em>空值</em> : typeof cell === "boolean" ? cell ? "是" : "否" : String(cell)}</td>)}</tr>)}
          {!sample.rows.length && <tr><td colSpan={fields.length}>当前数组为空</td></tr>}
        </tbody>
      </table>
    </div>
  </section>;
}

export function DatasetPanel({ projectId, datasets, canDelete, onChange, onClose, onOpenSources, draftUsage }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const activeRequest = useRef<AbortController | null>(null);
  const notify = useNotifications();
  const [sources, setSources] = useState<ProjectDataSource[]>([]);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [search, setSearch] = useState("");
  const [item, setItem] = useState<Dataset | undefined>(datasets[0]);
  const [draft, setDraft] = useState(() => initial(datasets[0]));
  const [arrays, setArrays] = useState<DetectedArray[]>([]);
  const [hint, setHint] = useState("");
  const [sample, setSample] = useState<DatasetSample | null>(null);
  const [issue, setIssue] = useState("");
  const [busy, setBusy] = useState<"save" | "remove" | "preview" | "probe" | null>(null);
  const source = sources.find(row => row.id === draft.dataSourceId);
  const first = sources[0]?.id;
  const savedUses = item?.usageCount ?? 0;
  const uses = item ? draftUsage.get(item.id) ?? 0 : 0;
  const used = !!(uses || savedUses);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial(item, first));
  const writing = busy === "save" || busy === "remove";
  const shown = datasets.filter(row => row.name.toLowerCase().includes(search.trim().toLowerCase()));
  const fields = draft.fields;
  const candidates = arrays.find(row => row.path === draft.arrayPath)?.columns.filter(
    column => !fields.some(field => field.path === column.path),
  ) ?? [];

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => {
      activeRequest.current?.abort();
      modal.close();
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setLoadError("");
    void request<DataSourceListResponse>(dataSourcesPath(projectId), { signal })
      .then(result => {
        if (signal.aborted) return;
        const supported = result.dataSources.filter(row => row.sourceType === "rest_polling" || row.sourceType === "websocket");
        setSources(supported);
        setDraft(current => current.dataSourceId ? current : { ...current, dataSourceId: supported[0]?.id ?? "" });
      })
      .catch(reason => { if (!signal.aborted) setLoadError(errorMessage(reason)); })
      .finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [projectId, retry]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    if (sample) scroll.current?.querySelector(".ds-preview")?.scrollIntoView({ block: "nearest" });
  }, [sample]);

  const mayLeave = () => !writing && (!dirty || window.confirm("数据集有未保存的修改，确认放弃？"));
  function select(next?: Dataset) {
    setItem(next);
    setDraft(initial(next, first));
    setArrays([]);
    setHint("");
    setSample(null);
    setIssue("");
    scroll.current?.scrollTo(0, 0);
  }
  function change(patch: Partial<DatasetInput>) {
    setDraft({ ...draft, ...patch });
    setIssue("");
    if (!("name" in patch)) setSample(null);
    if ("fields" in patch || "arrayPath" in patch || "dataSourceId" in patch) setHint("");
    if ("dataSourceId" in patch) setArrays([]);
  }
  function editField(index: number, patch: Partial<DatasetField>) {
    change({ fields: fields.map((field, i) => index === i ? { ...field, ...patch } : field) });
  }
  function move(index: number, to: number) {
    const next = fields.slice();
    [next[index], next[to]] = [next[to], next[index]];
    change({ fields: next });
  }
  function applyDetected(array: DetectedArray) {
    const existing = [...fields, ...(item?.fields ?? []).filter(old => !fields.some(f => f.key === old.key))];
    const next = inferFields(array, existing);
    if (item?.fields.some(old => !next.some(f => f.key === old.key && (!used || f.type === old.type)))) {
      if (used) return setIssue("重新识别会更改已引用的字段，请先解除引用并保存画布。");
      if (!canDelete) return setIssue("重新识别会移除已有字段，当前账号没有删除权限。");
    }
    if (fields.length && !window.confirm("用识别结果替换当前字段设置？")) return;
    change({ arrayPath: array.path, fields: next });
    setHint(array.columns.length > 8
      ? "此数组识别出 " + array.columns.length + " 列，已选前 8 列。移除不需要的列后可选用其他字段。"
      : "已识别 " + array.columns.length + " 列，请核对字段类型并预览。");
  }
  async function run(operation: NonNullable<typeof busy>) {
    if (busy) return;
    setIssue("");
    const input = {
      ...draft, name: draft.name.trim(), arrayPath: draft.arrayPath.trim(),
      fields: fields.map(field => ({ ...field, label: field.label.trim(), path: field.path.trim() })),
    };
    if (operation === "save" || operation === "preview") {
      const reason = validate(input);
      if (reason) return setIssue(reason);
      if (operation === "save") {
        if (!input.name) return setIssue("请填写数据集名称。");
        if (datasets.some(row => row.id !== item?.id && row.name.toLowerCase() === input.name.toLowerCase())) {
          return setIssue("项目中已有同名数据集，请更换名称。");
        }
      }
    }
    if (operation === "remove" && (!item || !canDelete || used ||
      !window.confirm("确认删除数据集「" + item.name + "」" + (dirty ? "及未保存的修改" : "") + "？"))) return;
    const controller = new AbortController();
    const { signal } = controller;
    activeRequest.current = controller;
    setBusy(operation);
    try {
      if (operation === "probe" && source) {
        setHint("");
        setArrays([]);
        setSample(null);
        const result = await request<unknown>(dataSourceProbePath(projectId, source.id), { method: "POST", signal });
        if (signal.aborted) return;
        const probe = checkedProbe(result, source);
        const detected = discoverArrays(probe.fields);
        setArrays(detected);
        if (!detected.length) return setIssue("采集样本中未找到非空数组，可手动填写数组路径及字段。");
        applyDetected(detected.find(row => row.path === input.arrayPath) ?? detected[0]);
      } else if (operation === "preview") {
        setSample(null);
        const value = await previewDataset(projectId, { ...input, name: input.name || "未命名数据集" }, signal);
        if (!signal.aborted) setSample(value);
      } else if (operation === "save") {
        const saved = await saveDataset(projectId, input, item);
        if (signal.aborted) return;
        onChange([saved, ...datasets.filter(row => row.id !== saved.id)]);
        setItem(saved);
        setDraft(initial(saved));
        setSearch("");
        notify.success("数据集已保存，可在图表或业务表格中绑定。");
      } else if (operation === "remove" && item) {
        await deleteDataset(projectId, item);
        if (signal.aborted) return;
        const next = datasets.filter(row => row.id !== item.id);
        onChange(next);
        setSearch("");
        select(next[0]);
        notify.success("数据集已删除。");
      }
    } catch (reason) {
      if (!signal.aborted) setIssue(errorMessage(reason));
    } finally {
      if (!signal.aborted) setBusy(null);
    }
  }

  const close = () => { if (mayLeave()) onClose(); };
  const openSources = () => { if (mayLeave()) onOpenSources(); };
  const sourceReady = !loading && !loadError && !!sources.length;
  return <dialog className="ds-manager" aria-labelledby="ds-title" ref={dialog}
    onCancel={event => { event.preventDefault(); close(); }}>
    <header className="ds-top">
      <h2 id="ds-title">数据集管理 <span>{datasets.length}</span></h2>
      {sourceReady && <button className="secondary-button" type="button" disabled={!!busy} onClick={openSources}>管理数据源</button>}
      <button className="secondary-button ds-close" type="button" disabled={writing} onClick={close} aria-label="关闭数据集管理">×</button>
    </header>
    <div className="ds-body">
      <aside aria-label="项目数据集" className="ds-list">
        <button className="secondary-button ds-new" type="button" disabled={!!busy || !sourceReady} onClick={() => {
          if (mayLeave()) { setSearch(""); select(); }
        }}>＋ 新建数据集</button>
        {datasets.length > 4 && <input type="search" placeholder="搜索数据集" aria-label="搜索数据集"
          value={search} onChange={event => setSearch(event.target.value)} />}
        <div className="ds-items">
          {shown.map(row => <button type="button" key={row.id} className="ds-item" disabled={!!busy}
            aria-pressed={row.id === item?.id} onClick={() => { if (row.id !== item?.id && mayLeave()) select(row); }}>
            <strong title={row.name}>{row.name}</strong>
            <span>{row.fields.length} 列 · {row.usageCount} 个引用</span>
          </button>)}
          {!shown.length && <p>{datasets.length ? "未找到匹配的数据集" : "暂无数据集"}</p>}
        </div>
      </aside>
      <section className="ds-editor" aria-label="数据集配置">
        <div className="ds-content" ref={scroll}>
          {loading ? <p role="status">正在读取数据源…</p> : loadError ? <div className="ds-empty">
            <p role="alert">{loadError}</p>
            <button className="secondary-button" type="button" onClick={() => setRetry(n => n + 1)}>重新加载</button>
          </div> : !sources.length ? <div className="ds-empty">
            <h3>先添加 REST 或 WebSocket 数据源</h3>
            <p>接入包含数组的接口，保存后即可识别字段和预览表格。</p>
            <button className="primary-button" type="button" onClick={openSources}>配置数据源</button>
          </div> : <>
            <fieldset disabled={!!busy} className="ds-fields">
              <div className="ds-pair">
                <label>数据集名称<input value={draft.name} placeholder="例如 班次产量" maxLength={60}
                  onChange={event => change({ name: event.target.value })} /></label>
                <label><span>数据源</span>
                  <Select aria-label="数据集来源" value={draft.dataSourceId} onValueChange={dataSourceId => change({ dataSourceId })}>
                    {!source && <option value={draft.dataSourceId} disabled>请选择可用数据源</option>}
                    {sources.map(row => <option key={row.id} value={row.id}>{row.name} · {sourceTypeLabel[row.sourceType]}{row.needsReview ? "（待确认）" : ""}</option>)}
                  </Select>
                </label>
              </div>
              <div className="ds-paths">
                <label>数组路径<input className="ds-code" value={draft.arrayPath} maxLength={240} placeholder="$.data"
                  onChange={event => change({ arrayPath: event.target.value })} /></label>
                {arrays.length > 1 && <label><span>已识别数组</span>
                  <Select aria-label="已识别数组" value={arrays.some(row => row.path === draft.arrayPath) ? draft.arrayPath : ""}
                    onValueChange={value => applyDetected(arrays.find(row => row.path === value)!)}>
                    <option value="" disabled>选择数组</option>
                    {arrays.map(row => <option value={row.path} key={row.path}>{row.path}</option>)}
                  </Select>
                </label>}
                <button className="secondary-button" type="button" disabled={!source || source.needsReview} onClick={() => void run("probe")}>
                  {busy === "probe" ? "正在识别…" : "识别字段"}
                </button>
              </div>
              {source?.needsReview && <p role="status">采集已暂停。请在「管理数据源」中核对连接并启用。</p>}
              <div className="ds-line ds-fields-title">
                <h3>字段映射 <span>{fields.length} / 8</span></h3>
                <button type="button" className="secondary-button" disabled={fields.length >= 8} onClick={() => {
                  const key = nextFieldKey([...fields, ...(item?.fields ?? [])]);
                  change({ fields: [...fields, { key, label: "", path: "", type: "string" }] });
                }}>＋ 添加字段</button>
              </div>
              {fields.length > 0 ? <div className="ds-field-list">
                <div className="ds-field ds-head" aria-hidden="true"><span>列名</span><span>取值路径</span><span>数据类型</span><span>操作</span></div>
                {fields.map((field, i) => {
                  const saved = item?.fields.some(old => old.key === field.key);
                  const locked = used && saved;
                  const num = "第 " + (i + 1) + " 列";
                  return <div key={field.key} className="ds-field">
                    <input aria-label={num + "名称"} value={field.label} maxLength={32} placeholder="列名"
                      onChange={event => editField(i, { label: event.target.value })} />
                    <input className="ds-code" aria-label={num + "取值路径"} value={field.path} maxLength={240} placeholder="$.value"
                      onChange={event => editField(i, { path: event.target.value })} />
                    <Select aria-label={num + "数据类型"} value={field.type} disabled={locked}
                      onValueChange={type => editField(i, { type: type as DatasetField["type"] })}>
                      <option value="string">文本</option><option value="number">数值</option><option value="boolean">布尔</option>
                    </Select>
                    <div className="ds-actions">
                      <button type="button" className="secondary-button" disabled={!i} aria-label={"上移" + num} onClick={() => move(i, i - 1)}>↑</button>
                      <button type="button" className="secondary-button" disabled={i === fields.length - 1} aria-label={"下移" + num} onClick={() => move(i, i + 1)}>↓</button>
                      <button type="button" className="secondary-button ds-remove" disabled={locked || (saved && !canDelete)} aria-label={"移除" + num}
                        onClick={() => change({ fields: fields.filter(f => f.key !== field.key) })}>×</button>
                    </div>
                  </div>;
                })}
              </div> : <div className="ds-guide">点击「识别字段」从接口提取列，或手动添加字段。<br />数组路径从接口根节点开始，取值路径从每行开始，均以 $ 开头。</div>}
              {!!candidates.length && fields.length < 8 &&
                <Select value="" aria-label="从识别结果添加字段" onValueChange={path => {
                  const column = candidates.find(col => col.path === path);
                  if (!column) return;
                  const key = nextFieldKey([...fields, ...(item?.fields ?? [])]);
                  const [inferred] = inferFields({ path: draft.arrayPath, columns: [column] });
                  change({ fields: [...fields, { ...inferred, key }] });
                }}>
                  <option value="" disabled>从识别结果添加字段 · 另有 {candidates.length} 列</option>
                  {candidates.map(col => <option key={col.path} value={col.path}>{col.path}</option>)}
                </Select>}
              {hint && <p role="status" className="ds-note">{hint}</p>}
              {fields.length === 1 && <p className="ds-note">表格和图表至少需要两列。图表还需一列数值。</p>}
              {used && <p className="ds-note">已保存画布有 {savedUses} 个引用，当前草稿有 {uses} 个。请先解除引用并保存画布，再删除数据集或更改字段类型。</p>}
            </fieldset>
            {sample && <Preview fields={fields} sample={sample} />}
          </>}
        </div>
        {sourceReady && <footer className="ds-footer">
          {issue && <p role="alert" className="ds-error">{issue}</p>}
          <div className="ds-controls">
            {item && canDelete && <button className="secondary-button ds-remove" type="button" disabled={!!busy || used}
              onClick={() => void run("remove")}>{busy === "remove" ? "删除中…" : "删除数据集"}</button>}
            <span>{dirty ? "未保存" : item ? "已保存" : ""}</span>
            <button className="secondary-button" type="button" disabled={!!busy || !source || source.needsReview} onClick={() => void run("preview")}>
              {busy === "preview" ? "采集中…" : "预览数据"}
            </button>
            <button className="primary-button" type="button" disabled={!!busy || !source || !dirty}
              onClick={() => void run("save")}>{busy === "save" ? "保存中…" : "保存数据集"}</button>
          </div>
        </footer>}
      </section>
    </div>
  </dialog>;
}
