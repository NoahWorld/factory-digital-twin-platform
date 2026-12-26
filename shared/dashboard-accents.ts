// All sizes are in canvas pixels. These accents carry only local appearance settings.
type Family = "标题与分区" | "边框与标记" | "氛围背景";
function defineAccent(family: Family, label: string, description: string, width: number, height: number,
  minWidth: number, minHeight: number, accentColor: string, borderColor: string, fillColor: string, glyph: string) {
  return { family, label, description, size: { width, height }, minimum: { width: minWidth, height: minHeight },
    accentColor, borderColor, fillColor, glyph };
}

export const additionalAccents = {
  "crown-beam": defineAccent("标题与分区", "流光冠标", "弧顶托起标题，星芒滑过弧面", 560, 92, 190, 38, "#39d6ec", "#378bd6", "#143f6a", "M1 16Q12 1 23 16M4 17h16M12 3v5"),
  "tab-index": defineAccent("标题与分区", "页签角标", "切角页签与递进索引条", 200, 58, 84, 28, "#6cbeff", "#2c7ddd", "#113866", "M2 4h15l5 6v10H2zM6 8v8m4-8v8"),
  "bracket-pair": defineAccent("标题与分区", "伸缩大括号", "对称括号归拢子项和说明", 280, 100, 96, 42, "#53dfb0", "#13ad9f", "#0e4345", "M9 2Q5 2 5 8Q5 12 2 12Q5 12 5 16Q5 22 9 22M15 2Q19 2 19 8Q19 12 22 12Q19 12 19 16Q19 22 15 22"),
  "calibration-frame": defineAccent("边框与标记", "仪器标尺框", "双侧刻度配合滑动读数线", 368, 208, 128, 86, "#7bddff", "#438bcd", "#122c4a", "M2 3H22V21H2ZM3 7h5m-5 5h3m-3 5h5M21 7h-5m5 5h-3m3 5h-5"),
  "target-lock": defineAccent("边框与标记", "光学准星", "相机定位与旋转对焦环", 146, 146, 56, 56, "#ffc04d", "#f79043", "#492a20", "M12 2v6m0 8v6M2 12h6m8 0h6M5 12a7 7 0 1 0 14 0a7 7 0 1 0-14 0"),
  "callout-elbow": defineAccent("边框与标记", "引线标注", "圆点引线连接说明区域", 206, 94, 84, 42, "#ffb66e", "#cc7945", "#5b3726", "M4 18l9-12h9M2 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0"),
  "digital-rain": defineAccent("氛围背景", "数字雨幕", "错落下落的二进制字符列", 420, 238, 138, 80, "#62f5c0", "#38a790", "#103d41", "M4 3v10m5-7v13m5-17v14m5-6v12"),
  "prism-field": defineAccent("氛围背景", "折面山峦", "层叠三角山脊与起伏光照", 480, 196, 152, 60, "#9489ff", "#514397", "#231d56", "M2 19l6-11 4 6 4-10 6 15zM8 8l1 11m7-15-1 15"),
  "bubble-lift": defineAccent("氛围背景", "气泡浮升", "透明空心气泡向上漂浮", 300, 240, 108, 76, "#62d8ff", "#358edd", "#102f58", "M2 16a5 5 0 1 0 10 0a5 5 0 1 0-10 0M12 6a4 4 0 1 0 8 0a4 4 0 1 0-8 0M16 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0"),
};
export const dashboardAccents = {
  ...additionalAccents,
  "title-wings": defineAccent("标题与分区", "标题翼板", "两侧翼片衬托居中标题", 600, 76, 200, 36,
    "#48dcff", "#2684d2", "#10396b", "M1 6h5l3 8h6l3-8h5M2 10h3l3 8h8l3-8h3"),
  "ribbon-tag": defineAccent("标题与分区", "折角飘带", "带燕尾和折角阴影的标签底衬", 264, 72, 100, 36,
    "#ffbd6c", "#ce6149", "#b84533", "M5 6h14v10H5zM5 10H1l2 4-2 4h6l-2-2m14-6h4l-2 4 2 4h-6l2-2"),
  "side-spine": defineAccent("标题与分区", "纵向刻度轴", "纵向分栏和滑动游标", 48, 360, 24, 110,
    "#55e1d4", "#2e94a1", "#123e5a", "M12 2v20M7 3h10M9 7h6M6 12h12m-9 5h6m-8 4h10"),
  "chapter-rail": defineAccent("标题与分区", "章节轨道", "依次点亮的横向分段节点", 400, 54, 140, 28,
    "#bca0ff", "#755fd4", "#322865", "M1 10h4v4H1zM10 10h4v4h-4zM19 10h4v4h-4zM5 12h5m4 0h5"),
  "comet-frame": defineAccent("边框与标记", "追光边框", "环绕四边的流光和透明内框", 340, 196, 120, 72,
    "#4ce9ff", "#27709e", "#133b66", "M16 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9m-8-2h5v5"),
  "beacon-pin": defineAccent("边框与标记", "悬浮图钉", "地图位置标记与悬浮投影", 82, 116, 32, 48,
    "#ff8e78", "#f95852", "#6c233e", "M12 18s7-6 7-10a7 7 0 1 0-14 0c0 4 7 10 7 10zM14.5 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M7 21h10"),
  "orbit-base": defineAccent("边框与标记", "全息底座", "多层投影底座，承托设备或图标", 260, 126, 100, 56,
    "#60c8ff", "#427de0", "#183672", "M2 15a10 4 0 1 0 20 0 10 4 0 1 0-20 0M5 19q7 5 14 0M6 4l2 10m10-10-2 10M12 2v6"),
  "hazard-band": defineAccent("边框与标记", "警戒斜纹", "移动警示带划分作业区域", 340, 36, 110, 24,
    "#ffcb46", "#ca8118", "#211e20", "M1 6h22M1 18h22M2 15l4-6m1 6 4-6m1 6 4-6m1 6 4-6"),
  "aurora-mist": defineAccent("氛围背景", "极光雾幕", "柔和渐变光幕铺底", 480, 240, 160, 80,
    "#41e5c8", "#6655df", "#153776", "M1 13Q5 2 12 11T23 9M1 17Q6 8 12 16T23 13"),
  "contour-field": defineAccent("氛围背景", "等高线场", "流动的地形轮廓曲线", 480, 240, 160, 80,
    "#4ecdd3", "#31849c", "#113752", "M2 18C10 12 4 4 13 3s3 6 9 6M6 21c9-7 1-13 7-13s1 7 9 6M11 22q4-8 10-3"),
  "honeycomb-field": defineAccent("氛围背景", "蜂巢光阵", "六边形网格交错点亮", 400, 220, 144, 72,
    "#6eafff", "#326ab3", "#172a5c", "M7 3l5 3v6l-5 3-5-3V6zM12 6l5-3 5 3v6l-5 3-5-3M7 15v4l5 3 5-3v-4"),
  "orbit-links": defineAccent("氛围背景", "星轨网络", "星点沿几何网络穿行", 420, 240, 144, 80,
    "#ab94ff", "#6256ba", "#282451", "M4 6l16 3-6 10L4 6zM14 19 3 17 4 6M2 5h3v3H2zM18 7h4v4h-4zM12 17h4v4h-4z"),
};

export type DashboardAccent = keyof typeof dashboardAccents;
export const dashboardAccentTypes = Object.keys(dashboardAccents) as DashboardAccent[];
export const isDashboardAccent = (value: unknown): value is DashboardAccent =>
  typeof value === "string" && Object.hasOwn(dashboardAccents, value);

export function mapDashboardAccents<T>(map: (item: ReturnType<typeof defineAccent>) => T) {
  return Object.fromEntries(dashboardAccentTypes.map(type => [type, map(dashboardAccents[type])])) as Record<DashboardAccent, T>;
}
