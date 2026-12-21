export const introTemplates = {
  awaken: ["数字唤醒", "光环和标题居中展开，指标、仪表和图表依次点亮。"],
  scan: ["科技扫描", "扫描线从左向右扫过画布，逐列揭示组件。"],
  ripple: ["中心扩散", "以画布中心为起点，组件由近到远依次展开。"],
  gather: ["四方聚合", "各区域从最近的画布边缘向内滑入。"],
  startup: ["工业启动", "先呈现设备，再沿管路输送，最后显示仪表和数据。"],
  fade: ["极简渐显", "所有组件轻柔淡入，适合正式汇报。"],
} as const;
export type CanvasIntro = keyof typeof introTemplates;

export function isCanvasIntro(value: unknown): value is CanvasIntro {
  return typeof value === "string" && Object.hasOwn(introTemplates, value);
}

export function isOpeningTitle(value: unknown): value is string {
  return typeof value === "string" && value.length <= 80 && !/[\u0000-\u001f\u007f]/.test(value);
}
