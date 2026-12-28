import { lazy, Suspense, useState } from "react";
import type { CanvasNode } from "./types";
import "./component-function-editor.css";

const FunctionDialog = lazy(() => import("./ComponentFunctionDialog"));

export type Props = {
  node: CanvasNode;
  projectId: string;
  editable: boolean;
  onNodeChange: (node: CanvasNode) => void;
};

export function ComponentFunctionEditor(props: Props) {
  const [open, setOpen] = useState(false);
  const bound = Boolean(props.node.componentFunction);
  return <section className="function-entry">
    <strong>组件函数</strong>
    <button type="button" className="secondary-button compact-button" disabled={!bound && !props.editable} onClick={() => setOpen(true)}>
      {bound ? props.editable ? "编辑函数" : "查看函数" : "添加函数"}
    </button>
    {open && <Suspense fallback={<small role="status">正在加载编辑器…</small>}>
      <FunctionDialog {...props} close={() => setOpen(false)} />
    </Suspense>}
  </section>;
}
