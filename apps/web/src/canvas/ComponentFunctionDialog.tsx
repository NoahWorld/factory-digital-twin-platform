import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { COMPONENT_FUNCTION_LIMIT } from "../../../../shared/component-function";
import { errorMessage, request } from "../api";
import { Select } from "../components/Select";
import { dataSourcesPath, sourceTypeLabel, type DataSourceListResponse, type ProjectDataSource } from "../data-sources";
import { datasetBinding } from "../datasets/projection";
import { compileNodeFunction, functionComponent, functionPropPaths, writableFunctionProps, type FunctionView } from "./component-function-runtime";
import { componentLabels, type CanvasNode } from "./types";
import { readFunctionSource } from "./useComponentFunctions";
import type { CSSProperties } from "react";
import type { Props } from "./ComponentFunctionEditor";
import { ComponentObjectFields } from "./ComponentObjectFields";
import { FunctionCodeField, JsonOutput, type CodeHandle } from "./FunctionCodeField";

const layoutKeys = ["x", "y", "width", "height", "zIndex"] as const;
type Result = { title: string; output: string; error?: boolean };

function datasetExampleKey(node: CanvasNode) {
  const key = datasetBinding(node)?.value;
  return key && /^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(key) ? key : "value";
}

const sampleJson = (dataset: boolean, field = "value") => dataset
  ? JSON.stringify({ rows: [{ [field]: 85 }], totalRows: 1 }, null, 2)
  : '{ "value": 85 }';

function example(node: CanvasNode, dataset: boolean) {
  const read = dataset ? "data.rows[0]." + datasetExampleKey(node) : "data.value";
  const keys = writableFunctionProps(node);
  const field = node.type !== "icon-background" && keys.includes("text") ? "text" : keys.includes("subtitle") ? "subtitle" : undefined;
  if (field) {
    const color = keys.includes("textColor") ? `\n  component.props.textColor = value >= 80 ? "#ef4444" : "#16a34a";` : "";
    return `if (event.type === "init") {
  component.props.${field} = "等待读数";
} else {
  const value = ${read};
  component.props.${field} = "当前读数 " + String(value);${color}
}`;
  }
  const color = ["color", "fillColor", "iconColor", "accentColor", "textColor", "backgroundColor"].find(key => keys.includes(key));
  const change = keys.includes("value") && typeof node.props.value === "number" ? `component.props.value = ${read};`
    : color ? `component.props.${color} = ${read} >= 80 ? "#ef4444" : "#16a34a";`
    : `component.visible = ${read} < 80;`;
  return `if (event.type === "data") {\n  ${change}\n}`;
}

function outputOf(before: CanvasNode, { node, visible }: FunctionView): string {
  const changes: Record<string, unknown> = {};
  if (!visible) changes.visible = false;
  for (const key of layoutKeys) if (node[key] !== before[key]) changes[key] = node[key];
  const props = writableFunctionProps(node).filter(key => JSON.stringify(before.props[key]) !== JSON.stringify(node.props[key]));
  if (props.length) changes.props = Object.fromEntries(props.map(key => [key, node.props[key]]));
  return Object.keys(changes).length ? JSON.stringify(changes, null, 2) : "组件属性没有变化";
}

const fontPreference = "canvas.componentFunction.fontSize";
function savedFontSize() {
  try {
    const size = Number(localStorage.getItem(fontPreference));
    if (Number.isInteger(size) && size >= 12 && size <= 22) return size;
  } catch { /* Storage may be disabled in an embedded editor. */ }
  return 15;
}

export default function FunctionDialog({ node, projectId, editable, onNodeChange, close }: Props & { close: () => void }) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<CodeHandle>(null);
  const [fontSize, setFontSize] = useState(savedFontSize);
  const [expanded, setExpanded] = useState(false);

  function resizeFont(size: number) {
    setFontSize(size);
    try { localStorage.setItem(fontPreference, String(size)); } catch { /* Session only. */ }
  }

  const [sourceId, setSourceId] = useState(node.componentFunction?.sourceId ?? "");
  const [sources, setSources] = useState<ProjectDataSource[]>();
  const [loadError, setLoadError] = useState("");
  const fallback = datasetBinding(node) ? "dataset" : node.iotBinding || node.stateBinding ? "iot" : null;
  const selected = sources?.find(source => source.id === sourceId);
  const source = sourceId ? selected?.sourceType : fallback;
  const demo = example(node, source === "dataset");
  const exampleData = sampleJson(source === "dataset", datasetExampleKey(node));
  const [code, setCode] = useState(node.componentFunction?.code ?? "");
  const [input, setInput] = useState(exampleData);
  const [result, setResult] = useState<Result>();
  const [reading, setReading] = useState(false);
  const [sampleTime, setSampleTime] = useState<{ collectedAt: string; sourceTimestamp: string | null }>();
  const [previous, setPrevious] = useState<{ code: string; input: string; sampleTime: typeof sampleTime }>();
  const pending = useRef<AbortController | null>(null);
  const paths = useMemo(() => [...layoutKeys, "visible", ...functionPropPaths(node)], [node]);
  const component = useMemo(() => functionComponent(node), [node]);
  const insertField = useCallback((path: string) => body.current?.insert(path), []);

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    body.current?.focus();
    return () => { pending.current?.abort(); modal.close(); };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void request<DataSourceListResponse>(dataSourcesPath(projectId), { signal })
      .then(({ dataSources }) => {
        if (!signal.aborted) setSources(dataSources.filter(s => s.sourceType === "rest_polling" || s.sourceType === "websocket"));
      })
      .catch(reason => { if (!signal.aborted) setLoadError(errorMessage(reason)); });
    return () => controller.abort();
  }, [projectId]);

  async function loadSample() {
    const controller = new AbortController();
    pending.current = controller;
    setSampleTime(undefined);
    setReading(true);
    setResult(undefined);
    try {
      const sample = await readFunctionSource(projectId, sourceId, controller.signal);
      if (controller.signal.aborted) return;
      if (!sample?.data || typeof sample.data !== "object") throw new Error("样本应为 JSON 对象或数组。");
      const text = JSON.stringify(sample.data, null, 2);
      setInput(text.length <= 262144 ? text : JSON.stringify(sample.data));
      setSampleTime({ collectedAt: sample.collectedAt, sourceTimestamp: sample.sourceTimestamp });
      setPrevious(undefined);
    } catch (reason) {
      if (!controller.signal.aborted) {
        setResult({ error: true, title: "无法读取样本", output: errorMessage(reason) });
      }
    } finally {
      if (!controller.signal.aborted) setReading(false);
    }
  }

  function edit(text: string) {
    setCode(text);
    setResult(undefined);
    setPrevious(undefined);
  }

  function execute(action: "init" | "data" | "apply") {
    try {
      const run = compileNodeFunction(node, code);
      const initial = run(null, { type: "init", source: null });
      if (action === "apply") {
        if (!editable) return;
        onNodeChange({ ...node, componentFunction: sourceId ? { code, sourceId } : { code } });
        close();
        return;
      }
      let view = initial;
      if (action === "data") {
        let data: unknown;
        try { data = JSON.parse(input); }
        catch { throw new Error("请检查测试数据的 JSON 格式，属性名需使用双引号。"); }
        if (!data || typeof data !== "object") throw new Error("请输入 JSON 对象或数组。");
        view = run(data, { type: "data", source, ...(sourceId ? { sourceId } : {}), ...sampleTime }, initial);
      }
      setResult({ title: action === "init" ? "初始化结果" : "数据更新结果", output: outputOf(node, view) });
    } catch (error) {
      const output = error instanceof Error ? error.message : "请检查函数内容";
      setResult({ error: true, title: action === "apply" ? "未能应用" : "测试失败", output });
      const line = /^第 (\d+) 行/.exec(output);
      if (line) body.current?.focusLine(Number(line[1]));
    }
  }

  const missing = !!sourceId && !!sources && (!selected || selected.needsReview);
  return createPortal(
    <dialog className={expanded ? "function-editor is-expanded" : "function-editor"}
      style={{ "--fn-size": fontSize + "px" } as CSSProperties} aria-labelledby={title} ref={dialog}
      onCancel={e => { e.preventDefault(); close(); }} onKeyDown={e => e.stopPropagation()}>
      <header>
        <h2 id={title}>组件函数</h2>
        <span>{componentLabels[node.type]}</span>
        <button className="function-link" type="button" aria-label="关闭组件函数" onClick={close}>×</button>
      </header>
      <section className="function-source">
        <strong>数据来源</strong>
        <Select aria-label="函数数据来源" value={sourceId} disabled={!editable || reading} onValueChange={id => {
          setSourceId(id);
          setSampleTime(undefined);
          setInput(sampleJson(!id && fallback === "dataset", datasetExampleKey(node)));
          setResult(undefined);
          setPrevious(undefined);
        }}>
          <option value="">{fallback === "dataset" ? "当前组件 · 数据集" : fallback === "iot" ? "当前组件 · IoT 点位" : "当前组件 · 仅初始化"}</option>
          {!!sourceId && !selected && <option value={sourceId} disabled>{sources ? "原数据源不可用" : "原数据源"}</option>}
          {sources?.map(s => <option key={s.id} value={s.id} disabled={s.needsReview}>{s.name} · {sourceTypeLabel[s.sourceType]}{s.needsReview ? "（待复核）" : ""}</option>)}
        </Select>
        <small className={missing || loadError ? "function-error" : ""}>
          {loadError || (missing ? "数据源不可用，请重新选择。" : sourceId ? "独立数据源仅限项目编辑者预览。共享展示请用组件数据集。"
            : source === "dataset" ? "通过 data.rows 读取数据集各行。" : source === "iot" ? "通过 data.value 读取当前点位值。"
            : "选择已保存的 HTTP(S) 或 WebSocket 数据源，接收数据更新。")}
        </small>
      </section>
      <div className="function-layout">
        <section className="function-work">
          <div className="function-row">
            <strong>函数体</strong>
            <small>{code.length} / {COMPONENT_FUNCTION_LIMIT}</small>
            {editable && <button type="button" className="function-link" disabled={reading} onClick={() => {
              if (previous) {
                setCode(previous.code);
                setInput(previous.input);
                setSampleTime(previous.sampleTime);
                setPrevious(undefined);
              } else {
                setPrevious({ code, input, sampleTime });
                setCode(demo);
                setInput(exampleData);
                setSampleTime(undefined);
              }
              setResult(undefined);
              body.current?.focus();
            }}>{previous ? "撤销示例" : "填入示例"}</button>}
            <div className="function-tools">
              <button type="button" title="减小字号" aria-label="减小字号" disabled={fontSize <= 12} onClick={() => resizeFont(fontSize - 1)}>A−</button>
              <button type="button" title="恢复默认字号" aria-label="恢复默认字号" onClick={() => resizeFont(15)}>{fontSize}</button>
              <button type="button" title="增大字号" aria-label="增大字号" disabled={fontSize >= 22} onClick={() => resizeFont(fontSize + 1)}>A+</button>
              <button type="button" className="function-expand" aria-pressed={expanded}
                title={expanded ? "还原编辑区" : "展开编辑区"} aria-label={expanded ? "还原编辑区" : "展开编辑区"}
                onClick={() => { setExpanded(!expanded); body.current?.focus(); }}>
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={expanded ? "M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6" : "M9 3H3v6m12-6h6v6M3 15v6h6m6 0h6v-6"} />
                </svg>
              </button>
            </div>
          </div>
          <FunctionCodeField ref={body} language="script" label="函数体" value={code} readOnly={!editable}
            paths={paths} fontSize={fontSize} limit={COMPONENT_FUNCTION_LIMIT} onChange={edit}
            onLimit={() => setResult({ error: true, title: "未能输入", output: "函数体最多 " + COMPONENT_FUNCTION_LIMIT + " 个字符。" })} />
          <small>初始化时 event.type 为 "init"，data 为 null。收到数据后 event.type 为 "data"。</small>
          <div className="function-row"><strong>可写属性</strong><small>{editable ? "点击插入代码" : "仅供查看"}</small></div>
          <div className="function-props">
            {paths.map(path => <button type="button" key={path} disabled={!editable} onClick={() => insertField("component." + path)}>{path}</button>)}
          </div>
        </section>
        <section className="function-test">
          <div className="function-row">
            <strong>测试数据</strong>
            <small>{sampleTime ? "已读取样本" : "JSON · 不保存"}</small>
            {editable && selected && !missing && <button type="button" className="function-link" disabled={reading} onClick={loadSample}>
              {reading ? "正在读取…" : "读取样本"}
            </button>}
          </div>
          <FunctionCodeField language="json" label="测试数据 JSON" value={input} readOnly={reading}
            fontSize={fontSize} limit={262144}
            onChange={text => { setInput(text); setSampleTime(undefined); setResult(undefined); setPrevious(undefined); }}
            onLimit={() => setResult({ error: true, title: "未能输入", output: "测试数据最多 262144 个字符。" })} />
          <div className="function-buttons">
            <button type="button" className="secondary-button compact-button" onClick={() => execute("init")}>测试初始化</button>
            <button type="button" className="secondary-button compact-button" disabled={reading} onClick={() => execute("data")}>测试数据</button>
          </div>
          <div className="function-row">
            <strong className={result?.error ? "function-error" : ""}>{result?.title ?? "组件对象"}</strong>
            {!result && editable && <small className="function-field-hint">点击字段插入路径</small>}
            {result && <button type="button" className="function-link" onClick={() => setResult(undefined)}>查看组件对象</button>}
          </div>
          {result ? (
            <pre key={result.title} role={result.error ? "alert" : "status"} className={result.error ? "function-error" : ""}>
              {result.error ? result.output : <JsonOutput value={result.output} />}
            </pre>
          ) : (
            <pre key="component" className={editable ? "function-object" : undefined} role="group" aria-label="组件对象">
              {editable ? <ComponentObjectFields value={component} onInsert={insertField} /> :
                <JsonOutput value={JSON.stringify(component, null, 2)} />}
            </pre>
          )}
        </section>
      </div>
      <footer>
        {editable && node.componentFunction && <button type="button" className="function-link function-error" onClick={() => {
          const { componentFunction: _removed, ...rest } = node;
          onNodeChange(rest);
          close();
        }}>清除函数</button>}
        <div className="function-buttons">
          <button type="button" className="secondary-button compact-button" onClick={close}>{editable ? "取消" : "关闭"}</button>
          {editable && <button type="button" className="primary-button compact-button" disabled={!code.trim() || missing}
            onClick={() => execute("apply")}>应用函数</button>}
        </div>
      </footer>
    </dialog>, document.fullscreenElement ?? document.body);
}
