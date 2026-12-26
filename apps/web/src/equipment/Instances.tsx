import { useEffect, useState } from "react";
import { request, errorMessage, UserFacingError } from "../api";
import { useCanDelete } from "../auth/DeletionPermission";
import { Select } from "../components/Select";
import { useNotifications } from "../components/NotificationProvider";
import { projectAssetsPath, projectAssetPath, type ProjectAsset, type ProjectAssetListResponse } from "../canvas/assets";
import { canvasRoutePath } from "../canvas/routes";
import { standaloneScenePath, standaloneSceneRoutePath, type StandaloneSceneDocument } from "../../../../shared/standalone-3d";
import type { Library, Product, Attribute } from "./schema";

export type TargetProject = { id:string; name:string; projectType:"2d"|"3d"; projectRole:string|null };
type Props = { projects:TargetProject[]; library:Library; product:Product; admin:boolean; dirty:boolean;
  reload:()=>Promise<void>; onImport:(product:Product)=>void };


type SceneResponse = {
  project: Pick<TargetProject,"id"|"projectType">;
  scene: StandaloneSceneDocument;
  editable: boolean;
};

async function readScene(id: string, signal?: AbortSignal) {
  const result = await request<SceneResponse>(standaloneScenePath(id), {signal});
  if (result.project.id !== id || result.project.projectType !== "3d" || result.scene.projectId !== id) {
    throw new UserFacingError("无法确认当前 3D 场景，请重新读取。");
  }
  return result;
}

const mayEdit = (project: TargetProject, admin: boolean) =>
  admin || project.projectRole === "owner" || project.projectRole === "editor";

function modelCount(scene: StandaloneSceneDocument, assetId: string) {
  return scene.instances.filter(instance => instance.renderMode === "interactive" && instance.visible &&
    (instance.clickActions === undefined ? instance.assetId === assetId :
      instance.clickActions.some(action => action.type === "select-asset" && action.assetId === assetId))).length;
}

export function Instances(props: Props) {
  const {projects, library, product, admin} = props;
  const ledgers = projects.filter(p => p.projectType === "2d");
  const scenes = projects.filter(p => p.projectType === "3d");
  const usages = library.usage.filter(u => u.productId === product.id);
  const [project, setProject] = useState("");
  const [sceneId, setSceneId] = useState("");
  const [sceneRead, setSceneRead] = useState<SceneResponse | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [version, setVersion] = useState(0);
  const lookup = scenes.find(p => p.id === sceneId);
  const source = lookup && sceneRead?.scene.projectId === lookup.id ? sceneRead : null;
  const ledgerId = sceneId ? source?.scene.linked2dProjectId : project || ledgers[0]?.id;
  const ledger = ledgers.find(p => p.id === ledgerId);
  const refresh = () => { setSceneRead(null); setError(""); setVersion(n => n+1); };

  // The project list does not carry scene links. Read just the requested scene.
  useEffect(() => {
    if (!lookup) return;
    const controller = new AbortController();
    void readScene(lookup.id, controller.signal)
      .then(r => { if (!controller.signal.aborted) setSceneRead(r); })
      .catch(e => { if (!controller.signal.aborted) setError(errorMessage(e)); });
    return () => controller.abort();
  }, [lookup?.id, version]);

  return <section className="el-box el-instances">
    <div className="el-row"><h3>项目设备</h3><span className="el-badge">已关联 {usages.length} 台</span></div>
    {!ledgers.length ? <p>需要可访问的 2D 项目作为设备台账。请先创建项目或联系管理员授权。</p> : <>
      {scenes.length > 0 && <label>从 3D 场景查找台账
        <Select aria-label="选择 3D 场景" value={sceneId} disabled={pending}
          onValueChange={value => { setSceneId(value); refresh(); }}>
          <option value="">直接选择 2D 项目</option>
          {scenes.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
      </label>}
      {!sceneId && <label>所属项目
        <Select aria-label="所属项目" disabled={pending} value={ledger?.id ?? ""}
          onValueChange={setProject}>
          {!ledger && <option value="" disabled>请选择可用台账</option>}
          {ledgers.map(p => <option key={p.id} value={p.id}>2D · {p.name}</option>)}
        </Select>
      </label>}
      {sceneId && (!lookup ? <p role="alert">场景已不可用。<button className="el-link" onClick={() => setSceneId("")}>返回 2D 台账</button></p> : <>
        {error ? <p role="alert">{error}</p> : !source ? <small role="status">正在读取场景关联…</small> :
          !ledgerId ? <small>未关联台账。请在 3D 编辑器中设置「关联 2D 项目」，保存后重新读取。</small> :
          !ledger ? <small>关联的 2D 项目不可访问，请检查项目权限或调整场景关联。</small> :
          <p>设备保存在 2D 台账「{ledger.name}」</p>}
        <div className="el-actions">
          {source && source.editable && mayEdit(lookup,admin) &&
            <a href={standaloneSceneRoutePath(lookup.id,"edit")} target="_blank" rel="noreferrer">编辑 3D 场景 ↗</a>}
          {ledger && <a href={standaloneSceneRoutePath(lookup.id,"preview")} target="_blank" rel="noreferrer">预览 3D 场景 ↗</a>}
          <button className="el-link" disabled={pending} onClick={refresh}>重新读取</button>
        </div>
      </>)}
      {ledger && <LedgerEditor key={JSON.stringify([sceneId,ledger.id,version])} {...props} ledger={ledger}
        scene={source?.scene} pending={pending} setPending={setPending} refresh={refresh} />}
    </>}
    {usages.length>0 && <div className="el-usage">{usages.map(u =>
      <div className="el-row" key={u.projectId+":"+u.assetId}>
        <div><b>{u.name}</b><small>{u.project} · {u.assetId}</small></div>
        {ledgers.some(p => p.id === u.projectId) ?
          <a href={canvasRoutePath(u.projectId,"preview")+"?asset="+encodeURIComponent(u.assetId)}
            target="_blank" rel="noreferrer">查看项目 ↗</a> : <small>关联台账不可用</small>}
      </div>)}</div>}
  </section>;
}

function LedgerEditor({ledger,scene,library,product,admin,dirty,reload,onImport,pending,setPending,refresh}:Props & {
  ledger: TargetProject;
  scene?: StandaloneSceneDocument;
  pending: boolean;
  setPending: (pending:boolean) => void;
  refresh: () => void;
}) {
  const canDelete = useCanDelete();
  const notify = useNotifications();
  const [id,setId] = useState("");
  const [assetId,setAssetId] = useState("");
  const [name,setName] = useState("");
  const [assets,setAssets] = useState<ProjectAsset[] | null>(null);
  const [error,setError] = useState("");
  const [version,setVersion] = useState(0);
  const pid = ledger.id;
  const asset = assets?.find(a => a.id === id);
  const writable = mayEdit(ledger,admin);
  useEffect(() => {
    setError("");
    const controller = new AbortController();
    void request<ProjectAssetListResponse>(projectAssetsPath(pid), {signal:controller.signal})
      .then(r => {
        if (controller.signal.aborted) return;
        const visible = r.assets.filter(a => a.projectId === pid);
        setAssets(visible);
        setId(current => visible.some(a => a.id === current) ? current : "");
      })
      .catch(e => {if(!controller.signal.aborted)setError(errorMessage(e));});
    return () => controller.abort();
  },[pid,version]);

  async function assign(remove=false) {
    if (!writable || !assets || pending || !product.id || dirty || (id && !asset)) return;
    setPending(true);
    try {
      if (scene && (await readScene(scene.projectId)).scene.linked2dProjectId !== pid) {
        refresh();
        throw new UserFacingError("场景关联已改变，本次未写入。请核对最新的 2D 台账。");
      }
      const result = await request<{id:string}>("/api/v1/equipment/projects/"+encodeURIComponent(pid)+"/instances",{
        method:"POST",body:JSON.stringify({productId:remove?null:product.id,previousProductId:asset?.productId??null,
          ...(asset?{recordId:asset.id}:{assetId:assetId.trim(),name:name.trim()})}),
      });
      setId(result.id); setAssets(null); setAssetId(""); setName(""); setVersion(n=>n+1);
      await reload();
      notify.success(remove?"已解除产品关联，设备仍在项目中。":"设备已关联。重新打开项目可查看最新配置。");
    } catch(e){ notify.error(e); } finally { setPending(false); }
  }

  async function fromProject() {
    if(!asset || !pid) return;
    setPending(true);
    try {
      const {dataBindings} = await request<{dataBindings:{metricKey:string;valueType:string;unit?:string}[]}>(
        projectAssetPath(pid,asset.id)+"/data-bindings");
      const labels = asset.metadata.metricLabels as Record<string,unknown>|undefined;
      const attrs:Attribute[] = dataBindings.map(b=>({
        key:b.metricKey, unit:b.unit??"", label:typeof labels?.[b.metricKey]==="string"?String(labels[b.metricKey]):b.metricKey,
        type:b.valueType==="number"?"number":b.valueType==="boolean"?"boolean":"string",
      }));
      const existing = library.products.find(p=>p.id===asset.productId);
      if (!existing && !attrs.length) throw new UserFacingError("这台设备还没有产品或数据绑定，请先配置指标。");
      onImport({ id:"",revision:0, name:asset.name+" · 导入", panelId:existing?.panelId??null,
        modelId:existing?.modelId??"",attributes:attrs.length?attrs:existing!.attributes });
    } catch(e){ notify.error(e); } finally {setPending(false);}
  }

  if (error) return <div role="alert">{error} <button className="el-link" onClick={() => setVersion(n=>n+1)}>重试</button></div>;
  if (!assets) return <small role="status">正在读取设备台账…</small>;
  const count = scene && asset ? modelCount(scene,asset.assetId) : 0;
  return <>
    <label>项目设备<Select aria-label="项目设备" disabled={pending} value={id} onValueChange={setId}>
      <option value="">{writable ? "新增设备" : "请选择设备"}</option>
      {assets.map(a=><option key={a.id} value={a.id}>{a.name} · {a.assetId}</option>)}
    </Select></label>
    {!writable && <small>当前 2D 台账只读，需要该项目的编辑权限才能关联设备。</small>}
    {!id && writable && <div className="el-pair">
      <label>设备编号<input disabled={pending} maxLength={80} placeholder="例如 SMT-01" value={assetId} onChange={e=>setAssetId(e.target.value)} /></label>
      <label>设备名称<input disabled={pending} maxLength={120} placeholder="例如 一线贴片机" value={name} onChange={e=>setName(e.target.value)} /></label>
    </div>}
    {asset?.equipment && <span>当前产品 · {asset.equipment.name}</span>}
    <div className="el-actions">
      {writable && (asset?.productId === product.id && product.id ?
        canDelete && <button className="secondary-button" disabled={pending || dirty} onClick={()=>void assign(true)}>解除关联</button> :
        <button className="secondary-button" disabled={pending || !product.id || dirty || (!asset && (!name.trim() || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/.test(assetId.trim())))}
          onClick={()=>void assign()}>{asset ? (asset.productId ? "改为当前产品" : "关联当前产品") : "创建并关联"}</button>)}
      {library.canManage && asset && <button disabled={pending || dirty} className="secondary-button" onClick={()=>void fromProject()}>从项目导入产品</button>}
    </div>
    {(dirty || !product.id) && <small>请先保存产品，再关联设备。</small>}
    {scene ? <small>
      {asset && (count ? "有 "+count+" 个可见模型配置了点击选择此设备。" : "尚无可见模型配置点击选择此设备。")}
      关联产品不会自动放置模型。在 3D 编辑器中将模型设为「交互设备」，在「绑定业务资产」选择设备并保存。若已自定义点击动作，还需添加选择设备动作。
    </small> : <small>设备数据源在 2D 项目内配置。3D 场景通过「关联 2D 项目」使用同一套设备台账。</small>}
  </>;
}
