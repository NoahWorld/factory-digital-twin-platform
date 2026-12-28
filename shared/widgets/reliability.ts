import type { WidgetColumn, WidgetSpec } from "./spec";

const text = (label:string): WidgetColumn => ({ label, kind:"text" });
const qty = (label:string): WidgetColumn => ({ label, kind:"natural" });
const value = (label:string): WidgetColumn => ({ label, kind:"number" });
const amount = (label:string): WidgetColumn => ({ label, kind:"positive" });
const date = (label:string): WidgetColumn => ({ label, kind:"date" });
const category = (category:string) => (
  label:string, description:string, keywords:string, columns:WidgetColumn[], sample:string[][],
  constraints: Pick<WidgetSpec,"uniqueBy"|"orderedDates"> = {uniqueBy:[0]},
):WidgetSpec => ({ label, description, keywords, columns, sample, category, width:492, height:302, ...constraints });

const quality = category("质量工程");
const service = category("设备维护");

export const reliability = {
  "process-performance": quality("过程性能指数", "用总体标准差比较规格宽度与实测分布，核对 Pp、Ppk 和中心偏移",
    "SPC 性能 偏心 标准差 尺寸 公差",
    [text("特性"),value("规格下限"),value("规格上限"),value("均值"),amount("总体标准差")],
    [["焊膏高度","90","150","126","7"],["引脚间距","0.46","0.54","0.515","0.009"],["横向偏移","-0.08","0.08","-0.04","0.016"]]),
  "gauge-repeatability": quality("量具重复测量", "对比同一试样三次读数的极差与允许差值，定位重复性异常",
    "量具 检具 重复性 极差 复测",
    [text("试样"),value("初测"),value("复测"),value("三测"),amount("允许极差")],
    [["样件 A","10.11","10.13","10.12","0.05"],["样件 B","10.24","10.17","10.26","0.05"],["样件 C","9.94","9.97","9.96","0.05"],["样件 D","10.03","10.01","10.03","0.05"]]),
  "defect-opportunities": quality("百万机会缺陷数", "按产品数和每件机会数合并检验批，区分每件缺陷数与 DPMO",
    "DPU DPMO 缺陷率 六西格玛 检验",
    [text("检验批"),qty("产品件数"),qty("机会数/件"),qty("缺陷数")],
    [["主板 A","1200","40","6"],["主板 B","800","80","4"],["电源板","600","20","5"],["转接板","900","10","1"]]),
  "tolerance-stack": quality("装配尺寸链", "按增减环方向累加名义尺寸与双侧偏差，计算最坏情况边界及公差贡献",
    "尺寸链 公差叠加 闭环 最小间隙 配合",
    [text("组成环"),{label:"方向",kind:"text",options:["增环","减环"]},amount("名义尺寸"),amount("负偏差幅值"),amount("正偏差幅值")],
    [["安装槽","增环","22","0.10","0.15"],["板厚","减环","1.6","0.12","0.08"],["支座","减环","19.9","0.16","0.14"]]),
  "sampling-acceptance": quality("抽检批判定", "根据给定单次抽样方案的样本量和接收数判定接收、拒收或待补检",
    "Ac Re 抽样 批次 抽样数 不合格品",
    [text("来料批"),qty("计划抽样数"),qty("已抽件数"),qty("不合格件"),qty("接收上限 Ac")],
    [["IC-501","80","80","1","1"],["R-342","125","125","4","2"],["C-703","50","35","0","1"],["L-821","32","32","0","0"]]),
  "inspection-confusion": quality("误判漏检矩阵", "按复判结论分解自动检测结果，切换件数和各真实类别占比",
    "混淆矩阵 AOI 误报 漏报 准确率 召回率",
    [text("工位"),qty("检出不良"),qty("漏检不良"),qty("误报良品"),qty("正确放行")],
    [["AOI A","86","4","15","2350"],["AOI B","57","2","7","1730"],["终检","16","1","4","1540"]]),
  "rolled-yield": quality("滚动直通率", "按工序顺序连乘实测首检通过率，定位每道工序的累计直通损失",
    "RTY 一次通过率 累计损失 返修",
    [text("工序"),qty("首检数"),qty("一次通过数")],
    [["钢网印刷","1000","991"],["贴装","991","976"],["回流焊","976","948"],["光学检测","948","944"]]),
  "defect-map": quality("缺陷位置图", "在板面上按归一化坐标标出缺陷位号，按缺陷类型筛查数量与分布",
    "板面 坐标 焊点 PCB AOI 缺陷定位",
    [text("位号"),text("缺陷类型"),{label:"距左边（%）",kind:"percent"},{label:"距上边（%）",kind:"percent"},qty("次数")],
    [["R12","偏移","15","30","7"],["U15","连锡","42","47","4"],["R18","偏移","67","77","3"],["L2","少锡","70","28","6"],["C36","少锡","24","65","1"],["Q5","连锡","52","16","2"]],{uniqueBy:[0,1]}),

  "failure-interval": service("故障与修复均时", "分别按故障次数和已修次数汇总平均故障间隔与平均修复时间",
    "MTBF MTTR 可靠性 故障时间 维修",
    [text("设备"),amount("运行小时"),qty("故障次数"),amount("已修工时"),qty("已修次数")],
    [["印刷机","930","2","4","2"],["贴片机","952","4","9","3"],["回流焊炉","978","1","1.5","1"],["下板机","960","0","0","0"]]),
  "maintenance-meter": service("计时保养余量", "比较当前和上次保养的计时器读数，核算距下次保养的剩余机时",
    "机时 周期保养 计时器 点检 预防维护",
    [text("维护项"),amount("上次读数 h"),amount("当前读数 h"),amount("保养间隔 h")],
    [["导轨加脂","4400","4850","500"],["滤芯更换","3170","3421","240"],["链条张紧","2200","2320","200"],["吸嘴清洗","6160","6180","80"]]),
  "repair-aging": service("报修响应时效", "从报修到响应的用时扣除约定暂停，区分超时工单和超出时长",
    "SLA 响应超时 维修单 时限",
    [text("工单"),amount("响应耗时（分）"),amount("暂停分钟"),amount("约定分钟")],
    [["M-085","34","12","30"],["M-086","41","5","20"],["M-087","32","0","30"],["M-088","9","2","15"]]),
  "vibration-spectrum": service("振动频谱峰值", "绘制频率与振动速度幅值，按主峰或超限幅度定位频点",
    "振动监测 频点 幅值 频谱 轴承",
    [amount("频率 Hz"),amount("幅值 mm/s"),amount("上限 mm/s")],
    [["10","0.8","3"],["25","2.9","3"],["30","1.1","3"],["48","0.7","3"],["50","3.4","3"],["55","1.4","3"],["75","0.5","2"],["100","2.6","2"],["125","0.6","2"]]),
  "calibration-window": service("量具校准有效期", "按指定核查日计算已过期天数或剩余有效天数，首尾日均有效",
    "校准 检定 证书 计量器具 有效期",
    [text("量具"),date("生效日"),date("有效至"),date("核查日")],
    [["卡尺 01","2026-02-01","2027-01-31","2027-01-05"],["扭矩仪","2026-06-01","2026-12-31","2027-01-05"],["千分尺","2026-12-01","2027-05-31","2027-01-05"]],{uniqueBy:[0],orderedDates:[1,2]}),
  "wear-forecast": service("磨损寿命推算", "以两次厚度和运行时差估算线性磨损率及到达下限的剩余小时",
    "寿命 线性预测 易损件 厚度 更换",
    [text("部件"),amount("初测厚度 mm"),amount("复测厚度 mm"),amount("下限 mm"),amount("间隔机时 h")],
    [["刮刀","1.8","1.4","1.2","200"],["滚轮","6","5.1","4.5","360"],["皮带","3.5","2.7","2.8","850"]]),
  "fault-recurrence": service("故障复发间隔", "按设备与故障代码归并事件日期，核对上次复发间隔和同类复发次数",
    "故障重复 复发 间距 故障码 维修记录",
    [text("设备"),text("故障代码"),date("发生日期")],
    [["贴片机","E07","2027-01-01"],["贴片机","E07","2027-01-11"],["贴片机","E07","2027-01-14"],["印刷机","E05","2027-01-03"],["印刷机","E05","2027-01-20"],["贴片机","E12","2027-01-09"]],{}),
};

export const reliabilitySymbols: Record<keyof typeof reliability,string> = {
  "process-performance":"M2 18C9 18 7 5 12 5S15 18 22 18M5 3v18M19 3v18M12 12v7",
  "gauge-repeatability":"M4 5h16M6 3v5m12-5v5M3 13h17M9 11v5m6-5v5M4 20h15m-8-3v5",
  "defect-opportunities":"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14l7 7m-7 0 7-7",
  "tolerance-stack":"M3 4v16M21 4v16M3 11h18M10 5v11M16 5v11M6 18l-3 2 3 2m12-4 3 2-3 2M3 20h18",
  "sampling-acceptance":"M4 6h10v14H4zM7 3h4v5H7zM7 12h4m-4 4h2m6-2 2 2 5-7",
  "inspection-confusion":"M3 3h18v18H3zM12 3v18M3 12h18M5 7l2 2 3-4m4 12 2 2 3-4",
  "rolled-yield":"M3 5h6v4h6v4h6v6M3 19V9h3v4h6v4h6M3 19h15",
  "defect-map":"M3 4h18v16H3zM5 9h6V7h3m-4 6h-3v4m9-7 4 4m-4 0 4-4",
  "failure-interval":"M3 12h4l2-6 4 12 2-6h6m-14 5v5m8-5v5M7 20h8",
  "maintenance-meter":"M4 18a10 10 0 1 1 16 0M12 15l5-7M6 12h1m5-6v2m5 4h1M9 19h6v3H9z",
  "repair-aging":"M8 3h8m-4 0v4m0 0a7 7 0 1 0 7 7M12 11v4l3 2m3-14v5m0 3v.5",
  "vibration-spectrum":"M3 20h18M5 20v-7m3 7V4m4 16v-9m3 9V7m4 13v-4M3 9h3m5 0h2m5 0h3",
  "calibration-window":"M4 5h16v15H4zM8 3v4m8-4v4M4 10h16M9 15l2 2 5-5",
  "wear-forecast":"M4 4v16h17M4 6l9 6M4 16h17M15 13l2 1m2 1 2 1",
  "fault-recurrence":"M5 6a9 9 0 1 1-1 11M4 3v5h5M12 7v6m0 3v1",
};

type Rows = string[][];
const sum = (rows:Rows, column:number) => rows.reduce((n,r)=>n+Number(r[column]),0);
const divide = (a:number,b:number) => b && Number.isFinite(a/b) ? a/b : null;
const days = (from:string,to:string) => (Date.parse(to)-Date.parse(from))/86400000;

function performance([,l,h,m,s]:string[]) {
  const lo=+l, hi=+h, mean=+m, sd=+s;
  if (lo>=hi || !sd) return null;
  const pp=divide(hi-lo,6*sd), ppk=divide(Math.min(hi-mean,mean-lo),3*sd);
  return { lo,hi,mean,sd,pp,ppk,offset:mean-(lo+hi)/2 };
}

function repeatability([name,a,b,c,max]:string[]) {
  const readings=[+a,+b,+c];
  const range=Math.max(...readings)-Math.min(...readings);
  // Decimal readings exactly at a limit must survive subtraction roundoff.
  const epsilon=Number.EPSILON*Math.max(Math.abs(+a),Math.abs(+b),Math.abs(+c));
  return {name,readings,range,limit:+max,out:range-(+max)>epsilon};
}

function opportunities(rows:Rows) {
  const units=sum(rows,1), defects=sum(rows,3);
  const count=rows.reduce((n,r)=>n+(+r[1])*(+r[2]),0);
  if (!Number.isSafeInteger(count) || rows.some(([,u,o,d])=>!+u || !+o || +d>(+u)*(+o))) return null;
  return {count,defects,dpu:divide(defects,units),dpmo:divide(defects*1e6,count)};
}

function stack(rows:Rows) {
  let nominal=0, minus=0, plus=0;
  const rings=rows.map(([name,kind,length,lower,upper])=>{
    const add=kind==="增环";
    nominal+=add ? +length : -length;
    minus+=add ? +lower : +upper;
    plus+=add ? +upper : +lower;
    return {name,kind,length:+length,spread:(+upper)+(+lower)};
  });
  return {nominal,low:nominal-minus,high:nominal+plus,spread:minus+plus,rings};
}

function acceptance([,plan,n,bad,ac]:string[]) {
  if (!+plan || +ac>=+plan || +bad>+n || +n>+plan) return "检查数据";
  if (+bad>+ac) return "拒收";
  return +n===+plan ? "接收" : "待补检";
}

function confusion(rows:Rows) {
  const [tp,fn,fp,tn]=[1,2,3,4].map(i=>sum(rows,i));
  return {tp,fn,fp,tn,recall:divide(tp,tp+fn),falseAlarm:divide(fp,fp+tn),accuracy:divide(tp+tn,tp+tn+fp+fn)};
}

function rolled(rows:Rows) {
  if (rows.some(([,n,pass])=>!+n || +pass>+n)) return null;
  let yieldRate=1;
  const stages=rows.map(([name,n,pass])=>{
    const rate=(+pass)/(+n), loss=yieldRate*(1-rate);
    yieldRate*=rate;
    return {name,rate,loss,yieldRate};
  });
  return {stages,yieldRate};
}

function locations(rows:Rows,filter?:string) {
  const groups=[...new Set(rows.map(r=>r[1]))];
  const matched=filter===undefined ? rows : rows.filter(r=>r[1]===filter);
  return {groups,matched,count:sum(matched,4)};
}

function averages(rows:Rows,repair:boolean) {
  const hours=sum(rows,repair?3:1),events=sum(rows,repair?4:2);
  if (repair && rows.some(r=>+r[3]>0 && !+r[4])) return null;
  return {events,hours,average:divide(hours,events)};
}

function meter([name,before,now,period]:string[]) {
  if (!+period || +now<+before) return null;
  const used=+now-(+before);
  const gap=+period-used;
  const remaining=Math.abs(gap)<=Number.EPSILON*Math.max(+now,+period) ? 0 : gap;
  return {name,ratio:used/(+period),remaining};
}

function aging([name,elapsed,paused,sla]:string[]) {
  if (+paused>+elapsed || !+sla) return null;
  const net=+elapsed-(+paused);
  const gap=net-(+sla);
  const late=gap>Number.EPSILON*(+elapsed) ? gap : 0;
  return {name,net,late,sla:+sla};
}

function spectrum(rows:Rows,worst:boolean) {
  const points=rows.map(([f,a,l])=>({frequency:+f,amplitude:+a,limit:+l,excess:(+a)-(+l)})).sort((a,b)=>a.frequency-b.frequency);
  const ranked=points.filter(p=>!worst || p.excess>0);
  const by=worst ? "excess" : "amplitude";
  const peak=ranked.sort((a,b)=>b[by]-a[by])[0]??null;
  return {points,peak,over:points.filter(p=>p.excess>0).length};
}

function calibration([name,start,end,today]:string[]) {
  const wait=days(today,start), left=days(today,end);
  return {name,wait,left,status:wait>0 ? "未生效" : left<0 ? "已过期" : "有效"};
}

function wear([name,start,now,min,hours]:string[]) {
  const loss=+start-(+now), room=+now-(+min);
  const life=loss>0 && +hours>0 ? divide(room*(+hours),loss) : null;
  return {name,rate:divide(loss,+hours),hours:room<=0 ? 0 : life};
}

function recurrence(rows:Rows) {
  const groups=new Map<string,{machine:string;code:string;dates:string[]}>();
  for (const [machine,code,date] of rows) {
    const key=JSON.stringify([machine,code]);
    const group=groups.get(key)??{machine,code,dates:[]};
    group.dates.push(date);
    groups.set(key,group);
  }
  return Array.from(groups.values(),({machine,code,dates})=>{
    dates.sort();
    const repeats=dates.length-1;
    return {machine,code,repeats,last:dates[repeats],interval:repeats ? days(dates[repeats-1],dates[repeats]) : null};
  });
}

export const reliabilityMath={performance,repeatability,opportunities,stack,acceptance,confusion,rolled,locations,
  averages,meter,aging,spectrum,calibration,wear,recurrence};
