import * as T from "three";
import { agvTime, boards, slots, stations, STOP_TIME, type Run, type Snapshot, type Trace } from "./line";

function requireNode(root: T.Object3D, name: string) {
  const node = root.getObjectByName(name);
  if (!node) throw new Error("SMT 模型缺少节点 " + name);
  return node;
}

// Drive the embedded GLB keyframes with the station's process time. Samples are
// absolute so reverse seeks and paused inspection are independent of frame rate.
export function bindLine(root: T.Object3D, clip: T.AnimationClip) {
  const mixer = new T.AnimationMixer(root);
  const station = stations.map(s => ({ ...s, node: requireNode(root, s.id) }));
  const actions = [...station.map(s => s.id), "utility" as const, "AGV" as const].map(id => {
    const tracks = clip.tracks.filter(track => {
      if (/^(PCB_|IC_)/.test(track.name)) return false;
      const target = requireNode(root, track.name.split(".")[0]);
      if (id==="AGV" || target.name==="AGV") return id==="AGV" && target.name==="AGV";
      return id === "utility" ? target.userData.utility : track.name.startsWith(id + "_") && !target.userData.utility;
    });
    const action = mixer.clipAction(new T.AnimationClip(id, clip.duration, tracks)).play();
    action.paused = true;
    return { id, action };
  });
  const pool = Array.from({ length: slots }, (_, index) => ({
    board: requireNode(root, "PCB_" + index), chips: requireNode(root, "IC_" + index),
  }));
  const cursor = new T.Mesh(new T.RingGeometry(.96, 1, 4, 1, Math.PI/4),
    new T.MeshBasicMaterial({ color:0x54f4ff, side:T.DoubleSide, depthTest:false, transparent:true, toneMapped:false }));
  cursor.scale.set(.36,.29,1);
  cursor.rotation.x=-Math.PI/2;
  cursor.renderOrder=5;
  root.add(cursor);
  const lamps = station.map(({ id }) => {
    const lights = requireNode(root,id + "_lights").children.map(node => {
      if (!(node instanceof T.Mesh) || !(node.material instanceof T.MeshStandardMaterial))
        throw new Error(id + " 信号灯材质无效");
      const material = node.material.clone();
      node.material = material;
      return { material, color: material.color.clone() };
    });
    return { id, lights };
  });
  const covers: T.Object3D[] = [];
  root.traverse(node => {
    if (node.userData.cover) covers.push(node);
    if (node instanceof T.Mesh) {
      node.castShadow = !node.material.transparent && node.material.name !== "floor";
      node.receiveShadow = true;
      if (node.material.transparent) node.material.depthWrite = false;
      if (node.material.map && node.material.name === "atlas") node.material.map.anisotropy = 4;
    }
  });
  return {
    station,
    sample(run: Run, frame: Snapshot, open: boolean, trace: Trace|null) {
      for (const {id, action} of actions) {
        if (id === "utility") action.time = frame.t % clip.duration;
        else if (id === "AGV") action.time = agvTime(run.start.loader,frame);
        else {
          const start = run.start[id][frame.first[id]];
          const stopped = id === "aoi" && start < STOP_TIME ? Math.max(0, Math.min(frame.t, run.stopEnd) - STOP_TIME) : 0;
          const age = frame.count[id] ? frame.t - start - stopped : 0;
          action.time = clip.duration * Math.min(1, age / run.cycles[id]);
        }
      }
      mixer.update(0);
      for (const {id, lights} of lamps) {
        const lit = {active:"mint",idle:null,blocked:"yellow",stopped:"red"}[frame.state[id]];
        for (const {material,color} of lights) {
          const on=material.name===lit;
          material.color.copy(color).multiplyScalar(on ? 1 : .25);
          material.emissive.copy(color);
          material.emissiveIntensity=on ? 1.95 : 0;
        }
      }
      covers.forEach(cover => { cover.visible = !open; });
      pool.forEach(pair => { pair.board.visible = false; });
      cursor.visible=false;
      for (const {serial,x,y,mounted} of boards(run, frame)) {
        const {board,chips} = pool[serial % slots];
        board.visible = true;
        board.scale.setScalar(1);
        board.position.set(x,y,0);
        chips.scale.setScalar(mounted ? 1 : 0);
        if (trace?.serial===serial) {
          cursor.visible=true;
          cursor.position.set(x,y+.023,0);
        }
      }
    },
    dispose() { mixer.stopAllAction(); mixer.uncacheRoot(root); },
  };
}
