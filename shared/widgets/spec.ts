export type WidgetColumn = {
  label: string;
  kind: "text" | "long" | "number" | "positive" | "natural" | "percent" | "date" | "path";
  options?: string[];
};

export type WidgetSpec = {
  label: string;
  description: string;
  keywords: string;
  category: string;
  width: number;
  height: number;
  columns: WidgetColumn[];
  sample: string[][];
  maxRows?: number;
  orderedDates?: [number, number];
  uniqueBy?: number[];
};

export type WidgetProps = {
  title: string;
  accentColor: string;
  rows: string[][];
  group: string;
  column: number;
};
