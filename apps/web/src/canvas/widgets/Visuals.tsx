import type { ComponentType } from "react";
import type { VisualType } from "../../../../../shared/widgets/visuals";
import type { WidgetViewProps } from "./view-types";
import { comparisonViews } from "./VisualComparisons";
import { relationViews } from "./VisualRelations";
import { statisticsViews } from "./VisualStatistics";
import { gaugeViews } from "./VisualGauges";
import { readoutViews } from "./VisualReadouts";
import "./visuals.css";

export const visualViews = {
  ...statisticsViews, ...relationViews, ...comparisonViews, ...gaugeViews, ...readoutViews,
} satisfies Record<VisualType, ComponentType<WidgetViewProps>>;
