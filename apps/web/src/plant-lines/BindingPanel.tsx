import { Select } from "../components/Select";
import { useMemo, useState, useSyncExternalStore } from "react";
import { ApiRequestError, request } from "../api";
import { problem, useResource } from "./Jobs";
import { deviceTitle, projectPath, type Device, type Frame } from "./model";
import { formatBinding, sourceKey, targetKey, targetKinds, type Binding, type BindingState, type TargetKind } from "./bindings";
import { dynamicLabels, valueAt, type Reading } from "./dynamics";
import type { Player } from "./Trial";
import "./bindings.css";

const once = () => false;
const empty: Binding[] = [];

export function useBindings(projectId: string, version: number) {
  const path = projectPath(projectId) + "/versions/" + version + "/bindings";
  const initial = useResource<BindingState>(path, once);
  const [updated, setUpdated] = useState<BindingState>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const data = updated ?? initial.data;

  async function save(bindings: Binding[]) {
    if (!data || saving || error || initial.error) return false;
    setSaving(true);
    try {
      const next = await request<BindingState>(path, {
        method: "PUT", body: JSON.stringify({ revision: data.revision, bindings }),
      });
      setUpdated(next);
      return true;
    } catch (reason) {
      setError(reason instanceof ApiRequestError && reason.context.status === 409
        ? "其他人已更新绑定，请重新加载后再编辑。" : problem(reason));
      return false;
    } finally {
      setSaving(false);
    }
  }

  return {
    links: data?.bindings ?? empty, loading: !data, saving, error: error || initial.error,
    reload() { setError(""); setUpdated(undefined); initial.reload(); }, save,
  };
}
type Store = ReturnType<typeof useBindings>;

function BoundValue({ link, reading, player }: { link: Binding; reading?: Reading; player: Player }) {
  const t = useSyncExternalStore(player.cursor.subscribe, () => Math.floor(player.cursor.read() * 10) / 10);
  if (!reading) return <small>本次未采到来源数据</small>;
  const value = valueAt(reading.channel, player.liveTime ?? t, reading.step);
  return <output>{formatBinding(link, value)}</output>;
}

type Props = {
  store: Store; frame: Frame; selected?: Device; readings: Reading[]; editable: boolean; player: Player;
};

export function BindingPanel({ store, frame, selected, readings, editable, player }: Props) {
  const [draft, edit] = useState<Binding>();
  const [original, setOriginal] = useState<string>();
  const [removing, remove] = useState<string>();
  const [message, notify] = useState("");
  const links = store.links.filter(b => b.frameId === frame.id);
  const sources = useMemo(() => new Map(readings.map(r => [r.id, r])), [readings]);
  const objects = useMemo(() => new Map(frame.objects.map(n => [n.id, n])), [frame]);
  const name = (id: string) => {
    const node = objects.get(id);
    return node ? deviceTitle(node) + " · " + id : id;
  };
  const source = draft && sources.get(sourceKey(draft));
  const duplicate = draft && links.some(b => targetKey(b) !== original && targetKey(b) === targetKey(draft));
  const full = !original && store.links.length >= 128;
  const save = async (next?: Binding) => {
    const nextLinks = store.links.filter(b => targetKey(b) !== (next ? original : removing));
    if (next) nextLinks.push({ ...next, label: next.targetKind === "display" ? next.label.trim() : "",
      unit: next.targetKind === "display" ? next.unit.trim() : "" });
    if (await store.save(nextLinks)) {
      notify(next ? "绑定已保存，实时画面和回放均已更新。" : "已解除绑定。");
      edit(undefined);
      remove(undefined);
      setOriginal(undefined);
    }
  };
  const start = (saved?: Binding) => {
    const reading = readings.find(r => ["display","variable","chart","count"].includes(r.channel.kind)) ?? readings[0];
    if (!saved && !reading) return;
    setOriginal(saved && targetKey(saved));
    remove(undefined);
    notify("");
    edit(saved ?? {
      frameId: frame.id, sourceId: reading.device.id, sourceKind: reading.channel.kind,
      targetId: selected?.id ?? reading.device.id, targetKind: targetKinds(reading.channel.kind)[0],
      label: "", unit: "",
    });
  };
  return <div className="spp-bindings">
    <div className="spp-binding-title"><b>数据绑定 · {links.length}</b>
      {editable && !draft && <button className="spp-text" onClick={() => start()}
        disabled={!readings.length || store.loading || !!store.error || store.saving}>新增绑定</button>}
    </div>
    <small>仅影响本版画面和读数，保留原始仿真结果。</small>
    {store.error ? <p role="alert">{store.error} <button className="spp-text" onClick={() => {
      edit(undefined); remove(undefined); notify(""); store.reload();
    }}>重新加载绑定</button></p> : store.loading ? <p>正在读取绑定…</p> :
      !readings.length && <p>当前框架没有可用读数，完成仿真后再选择数据源。</p>}
    {message && !store.error && <p role="status">{message}</p>}
    {draft && editable && <form onSubmit={event => {
      event.preventDefault();
      if (source && !duplicate && !full) void save(draft);
    }}>
      <fieldset disabled={store.saving || !!store.error}>
        <label>数据源<Select aria-label="数据源" value={sourceKey(draft)} onValueChange={id => {
          const r = sources.get(id);
          if (!r) return;
          const targets = targetKinds(r.channel.kind);
          edit({ ...draft, sourceId: r.device.id, sourceKind: r.channel.kind,
            targetKind: targets.includes(draft.targetKind) ? draft.targetKind : targets[0] });
        }}>
          {!source && <option value={sourceKey(draft)}>当前未采集，请重新选择</option>}
          {readings.map(r => <option key={r.id} value={r.id}>{name(r.device.id)} · {dynamicLabels[r.channel.kind]}</option>)}
        </Select></label>
        <label>目标对象<Select aria-label="目标对象" value={draft.targetId} onValueChange={targetId => edit({ ...draft, targetId })}>
          {frame.objects.map(n => <option key={n.id} value={n.id}>{name(n.id)}</option>)}
        </Select></label>
        <label>显示方式<Select aria-label="显示方式" value={draft.targetKind}
          onValueChange={kind => edit({ ...draft, targetKind: kind as TargetKind })}>
          {targetKinds(draft.sourceKind).map(kind => <option key={kind} value={kind}>
            {kind === "display" ? "看板文字" : dynamicLabels[kind]}</option>)}
        </Select></label>
        {draft.targetKind === "display" && <div className="spp-binding-labels">
          <label>指标名称<input maxLength={48} placeholder="选填" value={draft.label}
            onChange={e => edit({ ...draft, label: e.target.value })} /></label>
          <label>单位<input maxLength={16} placeholder="选填" value={draft.unit}
            onChange={e => edit({ ...draft, unit: e.target.value })} /></label>
        </div>}
        <BoundValue link={draft.targetKind === "display" ? draft : { ...draft, label: "", unit: "" }}
          player={player} reading={source} />
        {duplicate && <p role="alert">该位置已有绑定，请编辑原绑定或更换目标。</p>}
        {full && <p role="alert">此版本已达 128 条绑定上限。</p>}
        <div className="spp-binding-actions">
          <button className="spp-text" type="button" onClick={() => edit(undefined)}>取消</button>
          <button className="spp-binding-save" type="submit" disabled={!source || duplicate || full}>
            {store.saving ? "保存中…" : "保存绑定"}</button>
        </div>
      </fieldset>
    </form>}
    {links.map(b => <div className="spp-binding" key={targetKey(b)}>
      <b>{name(b.targetId)} · {dynamicLabels[b.targetKind]}</b>
      <small>来源 {name(b.sourceId)} · {dynamicLabels[b.sourceKind]}</small>
      <BoundValue link={b} player={player} reading={sources.get(sourceKey(b))} />
      {editable && !draft && !store.error && <div className="spp-binding-actions">
        {removing === targetKey(b) ? <>
          <button className="spp-text" disabled={store.saving} onClick={() => remove(undefined)}>取消</button>
          <button className="spp-text" disabled={store.saving} onClick={() => void save()}>确认解除</button></> : <>
          <button className="spp-text" disabled={store.saving} onClick={() => start(b)}>编辑绑定</button>
          <button className="spp-text" disabled={store.saving} onClick={() => remove(targetKey(b))}>解除绑定</button></>}
      </div>}
    </div>)}
  </div>;
}
