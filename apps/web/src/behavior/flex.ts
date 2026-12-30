import { createUuid } from "../uuid.ts";
import { TreeRuntime, type TreeDoc } from "./runtime.ts";

export function flexTemplate(): TreeDoc {
  return {
    id: createUuid(), name: "SMT Flex · 返修调度",
    variables: { 投板数: 60, 返修缓存: 0, 返修秒数: 0 },
    nodes: [
      {id:"root",kind:"root",name:"读取投板数",x:0,y:180,children:["plan"]},
      {id:"plan",kind:"selector",name:"选择返修方案",x:220,y:180,children:["rush","normal"]},
      {id:"rush",kind:"sequence",name:"大批次增配",x:440,y:90,children:["large","expand","fast"]},
      {id:"large",kind:"condition",name:"至少 48 块",x:660,y:0,children:[],key:"投板数",op:">=",value:48},
      {id:"expand",kind:"set",name:"增加缓存位",x:660,y:90,children:[],key:"返修缓存",value:6},
      {id:"fast",kind:"set",name:"加快返修",x:660,y:180,children:[],key:"返修秒数",value:48},
      {id:"normal",kind:"sequence",name:"小批次常规",x:440,y:315,children:["base","standard"]},
      {id:"base",kind:"set",name:"常规缓存位",x:660,y:270,children:[],key:"返修缓存",value:2},
      {id:"standard",kind:"set",name:"常规返修",x:660,y:360,children:[],key:"返修秒数",value:100},
    ],
  };
}

export function isFlexTree(tree: TreeDoc) {
  return ["投板数","返修缓存","返修秒数"].every(k => Object.hasOwn(tree.variables,k));
}

// Only explicit numeric outputs cross the boundary to a simulation draft.
export function planFlex(tree: TreeDoc, boards: number) {
  if (!Number.isSafeInteger(boards) || boards < 1 || boards > 1_000_000) throw Error("请先设置有限的正整数投板数");
  if (!isFlexTree(tree) || Object.keys(tree.bindings ?? {}).length || tree.nodes.some(n=>n.kind==="subtree"))
    throw Error("请选择不含外部绑定和子树的返修调度树");
  const run = new TreeRuntime(tree, [], {投板数: boards, 返修缓存:0, 返修秒数:0});
  while (run.status === "running") run.step();
  if (run.status !== "success") throw Error("调度树执行失败，请在行为树中调试");
  const {返修缓存: capacity, 返修秒数: seconds} = run.variables;
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100 || !(seconds >= 1 && seconds <= 3600))
    throw Error("树需赋值返修缓存（1–100 整数）和返修秒数（1–3600）");
  return {capacity,seconds};
}
