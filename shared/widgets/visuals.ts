import type { WidgetSpec, WidgetColumn } from "./spec";

const text = (label:string):WidgetColumn => ({ label, kind:"text" });
const number = (label:string):WidgetColumn => ({ label, kind:"number" });
const qty = (label:string):WidgetColumn => ({ label, kind:"positive" });
const count = (label:string):WidgetColumn => ({ label, kind:"natural" });
const pct = (label:string):WidgetColumn => ({ label, kind:"percent" });

function chart(label:string, description:string, keywords:string, columns:WidgetColumn[],
  data:(string | number)[][], uniqueBy?:number[]): WidgetSpec {
  return { label, description, keywords, category:"专业图表", columns, width:488, height:316, maxRows:32,
    sample:data.map(row=>row.map(String)), ...(uniqueBy ? {uniqueBy} : {}) };
}
function display(label:string, description:string, keywords:string, columns:WidgetColumn[],
  data:(string | number)[][], maxRows=12, uniqueBy?:number[]): WidgetSpec {
  return { ...chart(label,description,keywords,columns,data,uniqueBy),
    category:"数据仪表", width:400, height:270, maxRows };
}

const series = (values:number[]) => values.map((v,i)=>[String(i+1).padStart(2,"0"),v]);
const lengths = [20,22,23,18,21,19,24,33,19,18,21,23,20,22,20,19,20,21];
const chartPath:WidgetColumn = {label:"层级路径",kind:"path"};
const days = [24,19,26,41,18,8,16,30,29,25,18,19,10,15,12,23,45,35,42,12,8,29,38,32,16,44,9,6];

export const visuals = {
  "pareto-chart": chart("帕累托图","按贡献量排序，并追踪累计贡献率","pareto 二八 原因 累计 排列图",
    [text("原因"),qty("贡献量")],[["偏位",85],["连焊",43],["短路",23],["立碑",16],["少锡",9],["划伤",6]]),
  "individual-control": chart("单值控制图","相邻移动极差估算三倍标准差控制界限","SPC I-MR 均值 越界 波动",
    [text("样本"),number("实测值")],series(lengths)),
  "agreement-chart": chart("一致性图","比较两种测量的偏差和 95% 一致性界限","Bland Altman 差值 均值 方法学",
    [text("对象"),number("方法 A"),number("方法 B")],lengths.map((v,i)=>["件"+(i+1),v+i,v+i+[.2,-.6,1.4,.1,.9][i%5]])),
  "linear-fit": chart("线性回归图","最小二乘拟合趋势，显示斜率、截距与决定系数","拟合 散点 相关性 OLS regression",
    [text("样本"),number("自变量 X"),number("因变量 Y")],lengths.slice(0,12).map((v,i)=>["样本"+(i+1),10+i*2,2*i+v])),
  "step-cdf": chart("经验分布函数","按观测值合并重复样本，查看不大于指定值的占比","ECDF 阶梯 累积分布 分位数",
    [number("观测值")],lengths.map(v=>[v])),
  "violin-plot": chart("小提琴图","按组绘制核密度轮廓，标记中位数和观测值","violin 概率密度 分布",
    [text("分组"),number("观测值")],[[18,22,25,18,15,13,17,19,18],[19,22,23,17,15,16,22,24,23],[14,17,18,17,17,15,16,10,12]]
      .flatMap((values,i)=>values.map(v=>[["甲组","乙组","丙组"][i],v]))),
  "forest-plot": chart("区间森林图","对照零基线读取估计值及其上下误差","置信区间 forest 不确定度 效应量",
    [text("项目"),number("估计值"),qty("下偏差"),qty("上偏差")],
    [["工位 A",2.1,1.8,1.4],["工位 B",-.5,.8,1.3],["工位 C",1.2,2.3,1],["工位 D",-1.7,.8,.7],["工位 E",.2,.5,.4]]),
  "lorenz-curve": chart("洛伦兹曲线","从低到高累积份额，计算基尼系数","Gini 离散 集中度 均等",
    [text("对象"),qty("持有量")],[["北仓",5],["东仓",28],["南仓",37],["西仓",12],["总仓",110],["中转仓",9]]),
  "size-bubbles": chart("气泡图","比较两个坐标维度和气泡面积代表的规模","bubble 三维 相关性 权重",
    [text("品类"),number("横轴 X"),number("纵轴 Y"),qty("面积权重")],
    [["A",23,39,38],["B",50,27,55],["C",65,45,28],["D",32,18,25],["E",71,14,12],["F",48,56,13]]),
  "hierarchy-sun": chart("旭日图","以层环显示多级路径，扇区按汇总权重分配","sunburst 层次 分区 路径",
    [chartPath,qty("权重")],[["制造/装配/一组",36],["制造/装配/二组",14],["制造/检测",23],["研发/硬件",16],["研发/软件",24],["运营/仓储",19],["运营/配送",9]]),
  "area-tree": chart("矩形树图","以嵌套面积对照各分支和叶子节点的权重","treemap 层级 分类 矩形树",
    [chartPath,qty("权重")],[["华东/苏州",56],["华东/嘉兴",25],["华南/广州",42],["华南/深圳",37],["华北/天津",12],["华北/北京",26]]),
  "flow-sankey": chart("桑基图","左右两组节点按流量分配带宽，合并同向路径","sankey 流向 分流 能耗",
    [text("起点"),text("终点"),qty("流量")],[["市电","动力",32],["市电","照明",15],["市电","空调",22],["光伏","照明",7],["光伏","空调",12],["储能","动力",10]]),
  "rank-bump": chart("名次变迁图","跟踪各期分值的降序排名，同分并列","bump 排名 趋势 时序",
    [text("时期"),text("对象"),number("得分")],[[89,73,79,81],[70,78,87,75],[79,83,89,92],[84,83,87,64],[89,98,90,86]]
      .flatMap((list,i)=>list.map((v,j)=>[(i+1)+"月",["甲","乙","丙","丁"][j],v])),[0,1]),
  "ohlc-candle": chart("开收区间图","对照每期的开值、收值、上探和下探幅度","OHLC candlestick 蜡烛图 K线 高低值",
    [text("时期"),number("开值"),number("收值"),qty("高于开收最大值"),qty("低于开收最小值")],
    [37,41,45,40,32,35,39,37,48,51,49,44].map((v,i,a)=>[String(i+1),a[i-1]??32,v,2+i%5,1+i%4])),
  "state-ribbon": chart("时序状态图","各对象按行序累加分段时长，共用时间刻度","状态带 时间轴 运行 停机 分布",
    [text("对象"),text("状态"),qty("持续时间（分）")],
    [["一线","运行",65],["一线","换型",18],["一线","运行",37],["二线","待料",30],["二线","运行",70],["二线","换型",20],["三线","运行",46],["三线","待料",27],["三线","运行",47]]),
  "parallel-axes": chart("平行坐标图","按维度独立缩放，比较多对象的指标轮廓","parallel 多维 特征 对比",
    [text("对象"),text("维度"),number("读数")],[[72,1.5,328,90],[45,2.3,282,93],[65,2.8,352,87],[50,1.8,275,91]]
      .flatMap((row,i)=>row.map((v,j)=>[["甲","乙","丙","丁"][i],["速度","负载","产量","评分"][j],v])),[0,1]),
  "stream-bands": chart("主题河流图","居中堆叠各主题随时间变化的份额与总量","streamgraph 主题河流 时间序列 构成",
    [text("时期"),text("来源"),qty("数值")],[[28,38,12],[54,33,26],[28,44,15],[12,25,24],[36,18,23],[29,37,37],[42,54,39],[23,42,25]]
      .flatMap((r,i)=>r.map((v,j)=>[(i+1)+"月",["直达","推荐","搜索"][j],v]))),
  "likert-balance": chart("量表倾向图","中立项居中，对比各项的五级答复占比","Likert 分歧 满意度 调查",
    [text("题目"),count("强烈反对"),count("反对"),count("中立"),count("赞成"),count("强烈赞成")],
    [["性能",3,8,10,50,32],["外观",12,20,14,25,10],["价格",21,13,15,17,8],["体验",9,13,23,20,19],["服务",7,3,14,20,36]]),
  "day-intensity": chart("日历热图","以周为列，按自然日汇总数值并显示色阶","calendar 日历 周期 贡献",
    [{label:"日期",kind:"date"},number("数值")],days.map((v,i)=>["2026-06-"+String(i+1).padStart(2,"0"),v])),
  "arc-network": chart("弧线关系图","加权弧线表达节点间的无向联系及总强度","arc diagram 关联 社交 网络 权重",
    [text("节点一"),text("节点二"),qty("关系强度")],[["A","B",2],["A","D",12],["A","F",7],["C","B",8],["B","F",9],["E","F",11],["D","E",4],["C","F",5]]),
  "population-pyramid": chart("人口金字塔","左右镜像比较各分层的两组数量和总计","双向 对称 条形 结构 年龄",
    [text("分层"),count("甲组"),count("乙组")],[["60+",6,8],["50–59",17,23],["40–49",42,37],["30–39",51,46],["20–29",41,49],["10–19",21,26],["0–9",16,15]]),
  "paired-quantile": chart("双样本分位图","匹配两组分位数，与相等参考线比较","QQ plot 样本 分布 对照",
    [{label:"组别",kind:"text",options:["A","B"]},number("观测值")],[1,2,3,4,5,6,8,9,11,13,15].flatMap(v=>[["A",v],["B",v*.6+v*v*.065]])),
  "polar-rose": chart("南丁格尔玫瑰图","等角分区，以扇形面积比较各项大小","极坐标 rose 径向",
    [text("类别"),qty("数值")],[["北",55],["东北",83],["东",34],["东南",40],["南",74],["西南",32],["西",21],["西北",52]]),
  "change-dumbbell": chart("哑铃对比图","沿同一刻度连接前后值，按变化方向着色","两期差异 差值 dumbbell",
    [text("对象"),number("变更前"),number("变更后")],[["一厂",63,86],["二厂",76,55],["三厂",70,87],["四厂",53,69],["五厂",48,36]]),

  "digit-counter": display("翻牌计数器","汇总各来源计数，以分位翻牌展示总数","翻牌器 滚动 总量 counter",
    [text("来源"),count("计数")],[["A 区",12564],["B 区",1823],["C 区",901]]),
  "liquid-level": display("水位球","按容量加权汇总用量，以波面标记水位","水球图 比例 使用率 liquid",
    [text("名称"),qty("已用"),qty("容量")],[["储位 1",523,800],["储位 2",302,400]]),
  "needle-gauge": display("指针仪表","对照量程及警戒线读取当前值","仪表盘 表盘 gauge 阈值",
    [text("单位"),number("读数"),number("起点"),qty("量程跨度"),number("警戒值")],[["km/h",86,0,140,112]],1),
  "battery-grid": display("电量监视器","按电池列出电量格、剩余电量及充放电状态","电量条 battery 电源",
    [text("电池"),pct("剩余电量"),{label:"状态",kind:"text",options:["充电","放电","待机"]}],
    [["电池 A",86,"充电"],["电池 B",65,"放电"],["电池 C",12,"待机"]]),
  "target-bullet": display("子弹图","在标准值与挑战目标的参照下显示实际读数","bullet 多目标 条形 达标",
    [text("项目"),qty("实际"),qty("标准"),qty("目标")],[["华东",87,72,92],["华中",55,70,87],["华南",96,75,94]]),
  "temperature-column": display("温度柱","同一温标显示多点温度，比较报警上限","温度计 thermometer 温度传感器",
    [text("测点"),number("摄氏度"),number("高温上限")],[["机房",21,35],["仓库",28,34],["车间",36,35],["室外",31,37]],8),
  "waffle-share": display("百分格","按最大余数法分配一百个方格，查看各项份额","waffle 华夫饼 占比 构成",
    [text("分类"),qty("数量")],[["完成",231],["进行中",78],["待办",39],["搁置",21]],8),
  "tiny-trends": display("微趋势列表","各对象按行序绘制趋势，比较末两次读数","sparkline 迷你图 环比",
    [text("对象"),number("读数")],[[25,42,37,48,50,62],[54,47,49,39,42,30],[38,44,41,47,43,45]]
      .flatMap((row,i)=>row.map(v=>[["访问","点击","停留"][i],v])),32),
  "attendance-pictogram": display("到场人数图","按应到和实到计算到场率，自动分配人形图标","pictogram 出席 人次 签到",
    [text("场次"),count("应到"),count("实到")],[["上午",36,29],["下午",24,19]]),
  "rating-spread": display("星级分布","由各星级票数计算平均分及分项占比","评价 满意度 rating 五星",
    [{label:"星级",kind:"natural",options:["1","2","3","4","5"]},count("票数")],[[5,238],[4,82],[3,34],[2,21],[1,5]],5,[0]),
  "elapsed-total": display("工时累加器","按秒累加时长，显示总工时和分项耗时占比","时分秒 duration 工时",
    [text("环节"),count("时长（秒）")],[["加工",10842],["调试",1785],["检查",2354],["搬运",650]]),
  "weighted-tags": display("词云","按词频调整字号，自动排布并归并同名标签","标签云 word cloud 关键词",
    [text("词条"),qty("词频")],[["制造",58],["自动化",76],["边缘计算",42],["传感",20],["数字孪生",68],["互联",33],["可视化",15],["低代码",25],["调度",31],["产线",43]],32),
  "net-balance": display("收支平衡尺","对照流入与流出总额，以零为中点定位净额","差额 盈余 亏损 双向 balance",
    [text("来源"),qty("流入"),qty("流出")],[["线上",8240,2090],["门店",3421,4862]]),
  "ean-label": display("商品条码","输入十二位数字，生成校验位与 EAN-13 条码","标签 barcode 条形码 校验码",
    [text("品名"),text("前 12 位数字")],[["接插件", "690123456789"]],1),
  "bit-panel": display("寄存器位图","按位解析无符号 16 位整数，显示十六进制和置位数","位域 标志位 数字量 16 位 PLC",
    [text("寄存器"),count("十进制值")],[["D102",19118]],1),
} satisfies Record<string,WidgetSpec>;

export type VisualType = keyof typeof visuals;
export const visualSymbols: Record<VisualType,string> = {
  "pareto-chart":"M3 20V11h4v9m2 0v-6h4v6m2 0v-3h4v3M3 9l6-4 6-2h6",
  "individual-control":"M2 4h20M2 20h20M2 13l4-4 4 7 4-9 4 6 4-2",
  "agreement-chart":"M2 5h20M2 13h20M2 20h20M5 8h1m3 8h1m4-7h1m2 8h1",
  "linear-fit":"M3 3v18h18M6 16 21 5M6 11h1m9 2h1M13 6h1",
  "step-cdf":"M3 3v18h18M4 17h5v-3h4V8h4V4h4",
  "violin-plot":"M7 3C6 8 1 8 5 15Q7 26 9 15C13 7 8 9 7 3ZM17 4Q10 16 17 21Q24 16 17 4Z",
  "forest-plot":"M12 2v20M3 6h12M9 4v4M10 12h11m-5-2v4M5 18h9m-5-2v4",
  "lorenz-curve":"M3 3v18h18M3 21 21 3M3 21Q21 21 21 3",
  "size-bubbles":"M4 16a3 3 0 1 0 6 0a3 3 0 1 0-6 0M10 8a6 6 0 1 0 12 0a6 6 0 1 0-12 0",
  "hierarchy-sun":"M12 2a10 10 0 1 0 .01 0M12 7a5 5 0 1 0 .01 0M12 2v5m5 5h5M5 19l4-4",
  "area-tree":"M2 3h20v18H2zM13 3v18m0-11h9M2 16h11m4-6v11",
  "flow-sankey":"M3 2v20M21 2v7m0 4v9M3 8c9 0 9-3 18-3M3 14c9 0 9 3 18 3",
  "rank-bump":"M2 5h5l9 13h6M2 18h5l9-13h6M2 12h20",
  "ohlc-candle":"M6 4v5m0 9v4M3 9h6v9H3zM17 2v3m0 9v6m-3-15h6v9h-6z",
  "state-ribbon":"M2 4h20v6H2zM2 14h20v6H2zM7 4v6m7 4v6",
  "parallel-axes":"M4 3v18M12 3v18M20 3v18M4 8l8 6 8-9M4 17l8-10 8 9",
  "stream-bands":"M2 12Q6 2 12 5T22 12Q15 9 12 17T2 12ZM2 12Q7 15 12 11T22 12",
  "likert-balance":"M12 2v20M5 5h15v4H5zM2 14h14v4H2z",
  "day-intensity":"M3 5h18v16H3zM7 3v4m10-4v4M3 10h18M8 12v3h3m5 1v2h2",
  "arc-network":"M2 18h20M2 18A10 12 0 0 1 22 18M6 18a4 6 0 0 1 8 0",
  "population-pyramid":"M12 2v20M9 5h6m-9 5h13M3 15h19M6 20h13",
  "paired-quantile":"M3 3v18h18M3 21 21 3M5 15h1m2-3h1m2-2h1m3-1h1m3-2h1",
  "polar-rose":"M12 12V2a10 10 0 0 1 10 10ZM12 12v8a8 8 0 0 1-8-8ZM12 12h5a5 5 0 0 1-5 5Z",
  "change-dumbbell":"M5 7h14M9 17h6M5 5v4m14-4v4m-10 6v4m6-4v4",
  "digit-counter":"M2 5h20v14H2ZM12 5v14M2 12h20M7 9v6m8-6h3l-3 6",
  "liquid-level":"M12 2a10 10 0 1 0 .01 0M3 12q4-4 9 0t9 0",
  "needle-gauge":"M3 17a10 10 0 1 1 18 0M12 13l6-6M10 14a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  "battery-grid":"M2 6h18v12H2ZM22 10v4M6 9v6m4-6v6m4-6v6",
  "target-bullet":"M2 6h20v12H2zM2 12h11M16 8v8",
  "temperature-column":"M8 14V5a4 4 0 0 1 8 0v9a5 5 0 1 1-8 0M12 10v8",
  "waffle-share":"M3 3h18v18H3zM9 3v18m6-18v18M3 9h18M3 15h18",
  "tiny-trends":"M2 7h4M2 17h4M9 9l4-4 4 3 5-6M9 15l4 5 4-6 5 3",
  "attendance-pictogram":"M8 3a3 3 0 1 0 .01 0M2 20v-5q6-9 12 0v5M15 8l2 2 5-5",
  "rating-spread":"M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z",
  "elapsed-total":"M12 5a8 8 0 1 0 .01 0M12 3v2M9 2h6m-3 7v4l4 2",
  "weighted-tags":"M4 18Q0 16 4 10Q9 1 16 6Q24 6 21 16L18 18ZM8 13h8",
  "net-balance":"M2 12h20M12 3v18M2 9v6m20-6v6M17 8v8",
  "ean-label":"M2 4v16M6 4v13M9 4v13M14 4v13M16 4v13M21 4v16",
  "bit-panel":"M2 4h8v7H2ZM14 4h8v7h-8ZM2 15h8v5H2ZM14 15h8v5h-8Z",
};
