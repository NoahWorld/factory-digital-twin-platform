import {createContext,useEffect,useState} from "react";
import {ApiRequestError,errorPresentation} from "../api";
import type {PlantProject} from "../plant-lines/model";
import {fetchPlantVersion} from "./editor";

export function projectError(reason:unknown) {
  if(reason instanceof ApiRequestError){
    if(reason.context.status===403)return "当前账号无权读取该产线，请联系产线管理员。";
    if(reason.context.status===404)return "未找到所选产线版本，请检查产线和版本号。";
  }
  return errorPresentation(reason).message;
}

// One authorized detail response per open tree. Only identifiers go into the
// document. Switching projects or versions must never show the previous devices.
export function useProjectVersion(id?:string,version?:number) {
  const [detail,remember]=useState<PlantProject>();
  const [failure,setFailure]=useState<{id:string;version:number;message:string}>();
  const [revision,reload]=useState(0);
  const project=detail&&detail.id===id&&detail.version===version?detail:undefined;
  const error=!project&&failure&&failure.id===id&&failure.version===version?failure.message:"";
  useEffect(()=>{
    setFailure(undefined);
    if(!id||version===undefined||project)return;
    const ac=new AbortController();
    fetchPlantVersion(id,String(version),ac.signal).then(p=>{
      if(!ac.signal.aborted)remember(p);
    }).catch(reason=>{
      if(!ac.signal.aborted)setFailure({id,version,message:projectError(reason)});
    });
    return ()=>ac.abort();
  },[id,version,project,revision]);
  return {id,version,project,remember,error,retry:()=>reload(n=>n+1)};
}

export const BindingVersion=createContext<ReturnType<typeof useProjectVersion>|undefined>(undefined);
