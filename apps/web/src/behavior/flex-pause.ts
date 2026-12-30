// Retained only as a draft factory for legacy imports. Runtime binding always comes from the editor.
import type { TreeDoc } from "./runtime.ts";
const prefix="暂停实时计算@";
export function flexPauseTree(id: string, project: string, version: number): TreeDoc {
  const key = prefix + project + "@" + version;
  return {
    id, name: "Flex满2000良品暂停", variables: { 良品数: 0, [key]: 0 },
    nodes: [
      { id:"root", kind:"root", name:"读取 Shipping 良品数", x:0, y:60, children:["seq"] },
      { id:"seq", kind:"sequence", name:"达标后暂停", x:225, y:60, children:["check","pause"] },
      { id:"check", kind:"condition", name:"检查良品数", x:450, y:0, children:[], key:"良品数", op:">=", value:2000 },
      { id:"pause", kind:"set", name:"请求暂停实时计算", x:450, y:120, children:[], key, value:1 },
    ],
  };
}
