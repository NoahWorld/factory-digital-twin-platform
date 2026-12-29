// Shared by saved panel defaults, canvas-local overrides and the Java schema.
export type PlantChartStyle = {
  accent: string;
  background: string;
  text: string;
  titleSize: number;
  valueSize: number;
  lineWidth: number;
  bars: number;
  decimals: number;
  unit: string;
  showTitle: boolean;
  showTime: boolean;
  showGrid: boolean;
};

export const chartColors = ["accent","background","text"] as const;
export const chartRanges = {
  titleSize:[10,32], valueSize:[12,72], lineWidth:[1,8], bars:[2,48], decimals:[0,4],
} as const;
export const chartHex = "^#[a-fA-F0-9]{6}$";

export function validPlantStyle(value:unknown):value is PlantChartStyle {
  if (!value || typeof value!=="object" || Array.isArray(value)) return false;
  const style=value as Record<string,unknown>;
  const flags=["showTitle","showTime","showGrid"];
  return Object.keys(style).length===chartColors.length+Object.keys(chartRanges).length+flags.length+1 &&
    chartColors.every(k=>typeof style[k]==="string" && new RegExp(chartHex).test(style[k])) &&
    flags.every(k=>typeof style[k]==="boolean") &&
    typeof style.unit==="string" && style.unit.length<=12 && !/[\u0000-\u001f\u007f-\u009f]/.test(style.unit) &&
    Object.entries(chartRanges).every(([k,[min,max]])=>{
      const n=style[k];
      return typeof n==="number" && Number.isInteger(n) && n>=min && n<=max;
    });
}
