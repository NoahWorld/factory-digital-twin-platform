// Each shape defines only the controls that affect its geometry. Open paths always need a stroke.
type Direction = "right" | "left" | "up" | "down";
function path(label: string, description: string, size: [number, number], color: [string, string],
  direction?: Direction, adjust?: [string, number], line = false) {
  return { label, description, size: {width:size[0],height:size[1]}, line, control: adjust?.[0],
    defaults: { fillColor:color[0], borderColor:color[1], borderWidth:line ? 3 : 2, borderRadius:0,
      opacity:1, outlineOnly:line, ...(direction ? {direction} : {}), ...(adjust ? {ratio:adjust[1]} : {}) } };
}
const blue: [string,string] = ["#155791","#67ccfe"];
const teal: [string,string] = ["#165d60","#62ebcd"];
const amber: [string,string] = ["#965820","#ffd181"];
const violet: [string,string] = ["#554798","#bfadff"];
export const geometry = {
  "star-five": path("五角星","调整内外径比例标注重点区域",[160,160],amber,"up",["内径占比",45]),
  "regular-polygon": path("正多边形","按边数生成等角多边形",[160,160],blue,"up",["边数",40]),
  "radial-sector": path("扇形","调整扇形的圆心角和朝向",[164,164],teal,"right",["圆周占比",32]),
  "radial-arc": path("圆弧","开放弧段与角度标记",[158,158],amber,"up",["圆周占比",42],true),
  "annulus": path("圆环","中心透明，内径可调",[162,162],blue,undefined,["内径占比",65]),
  "slanted-box": path("平行四边形","斜切的信息输入输出框",[210,104],violet,"right",["倾斜量",36]),
  "gear-wheel": path("齿轮","十二齿轮廓与可调轴孔",[160,160],teal,undefined,["轴孔直径",30]),
  "plus-cross": path("十字形","调整交叉臂宽度",[134,134],blue,undefined,["臂宽占比",35]),
  "lunar-phase": path("月牙形","曲面遮罩与凹面深度",[136,168],amber,"left",["凹面深度",60]),
  "water-drop": path("水滴形","带尖端的流体位置标识",[126,162],blue,"up",["尖端长度",60]),
};
function connector(label:string, description:string, ratio:string, value:number, size:[number,number] = [224,110]) {
  return path(label,description,size,blue,"right",[ratio,value],true);
}
export const flowPaths = {
  "orthogonal-link": connector("折线连接器","直角布线，调节中间折点","折点位置",50),
  "bezier-link": connector("贝塞尔连线","平滑曲线跨区连接","曲线张力",65),
  "fork-link": connector("分支连线","单路输入分成两路输出","分支位置",40),
  "join-link": connector("汇合连线","合并两条路径到同一出口","汇合位置",60),
  "bus-link": connector("并联母线","多路端口共用一条干线","干线位置",45),
  "return-link": connector("回路连线","回流或返修的折返箭头","折返位置",78),
  "measure-link": connector("尺寸标注线","双向界标标注距离范围","标线位置",45,[244,62]),
  "overpass-link": connector("跨线桥","用拱桥区分交叉和连接","跨越位置",50,[230,76]),
  "terminator-node": path("起止符","流程开始与结束的圆端框",[192,76],teal),
  "storage-node": path("数据存储符","圆柱存储区，调整端面厚度",[148,165],violet,"down",["端面厚度",46]),
  "document-node": path("文档符","波浪底边的单据与报告节点",[178,128],blue,"down",["波浪幅度",60]),
};
export const diagramPaths = {...geometry,...flowPaths};
export type DiagramType = keyof typeof diagramPaths;
export const isDiagramPath = (type: string): type is DiagramType => Object.hasOwn(diagramPaths,type);
export const isOpenPath = (type: string) => isDiagramPath(type) && diagramPaths[type].line;
export const polygonSides = (ratio:number) => Math.round(ratio / 10) + 4;
export function mapDiagram<T>(read:(entry:ReturnType<typeof path>)=>T) {
  return Object.fromEntries(Object.entries(diagramPaths).map(([type,entry])=>[type,read(entry)])) as Record<DiagramType,T>;
}
