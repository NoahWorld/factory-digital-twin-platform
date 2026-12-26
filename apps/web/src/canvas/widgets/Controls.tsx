import type { ComponentType } from "react";
import type { controls } from "../../../../../shared/widgets/controls";
import type { WidgetViewProps } from "./view-types";
import { inputViews } from "./ContentControls";
import { pickerViews } from "./Pickers";
import { teamViews } from "./TeamControls";
import { panelViews } from "./LayoutPanels";
import "./controls.css";

const all = { ...inputViews, ...pickerViews, ...teamViews, ...panelViews } satisfies Record<keyof typeof controls, ComponentType<WidgetViewProps>>;

// Keep component identities stable and scope the controls to a single canvas node.
function wrap(View: ComponentType<WidgetViewProps>) {
  return function ControlView(props: WidgetViewProps) {
    return <div className="wc-control"><View {...props}/></div>;
  };
}
export const controlViews = Object.fromEntries(Object.entries(all).map(([key,View])=>[key,wrap(View)])) as Record<keyof typeof controls, ComponentType<WidgetViewProps>>;
