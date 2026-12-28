import { ApiRequestError, request } from "../api";
import type { TreeDoc } from "./runtime";

const api="/api/v1/behavior-trees";
export type StoredTree={document:TreeDoc;revision:number;updatedAt:string;local?:boolean};
export type Library={items:StoredTree[];online:boolean};
function localTrees(key:string):StoredTree[] {
  const raw=localStorage.getItem(key);
  return raw?JSON.parse(raw):[];
}
function write(key:string,items:StoredTree[]) {
  localStorage.setItem(key,JSON.stringify(items));
}

export async function listTrees(key:string,signal:AbortSignal,allowLocal:boolean):Promise<Library> {
  const local=allowLocal?localTrees(key):[];
  try {
    const {trees}=await request<{trees:StoredTree[]}>(api,{signal,cache:"no-store"});
    return {items:[...local.filter(row=>!trees.some(t=>t.document.id===row.document.id)),...trees],online:true};
  } catch(e) {
    if(e instanceof ApiRequestError && e.context.status===404) return {items:local,online:false};
    throw e;
  }
}
export async function storeTree(key:string,lib:Library,document:TreeDoc):Promise<StoredTree> {
  const current=lib.items.find(s=>s.document.id===document.id);
  const json=JSON.stringify({revision:current?.local?0:current?.revision??0,document});
  if(new Blob([json]).size>262144)throw Error("文档过大，请拆分为子树");
  if(lib.online) {
    const {tree}=await request<{tree:StoredTree}>(api+"/"+encodeURIComponent(document.id),{method:"PUT",body:json});
    if(current?.local)write(key,localTrees(key).filter(s=>s.document.id!==document.id));
    return tree;
  }
  const local=localTrees(key);
  if(local.find(s=>s.document.id===document.id)?.revision!==current?.revision)throw Error("文档已在其他窗口修改，请另存为副本");
  const item={document,revision:(current?.revision??0)+1,local:true,updatedAt:new Date().toISOString()};
  write(key,[item,...local.filter(s=>s.document.id!==document.id)]);
  return item;
}
export async function removeTree(key:string,item:StoredTree) {
  if(item.local) {
    const rows=localTrees(key);
    if(rows.find(s=>s.document.id===item.document.id)?.revision!==item.revision)throw Error("文档已在其他窗口修改");
    write(key,rows.filter(s=>s.document.id!==item.document.id));
  } else {
    await request(api+"/"+encodeURIComponent(item.document.id)+"?revision="+item.revision,{method:"DELETE"});
  }
}
