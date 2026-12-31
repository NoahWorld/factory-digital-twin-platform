// Demonstration quantities per board. Stock is shared across both lines.
export const materials=[
  {code:"PCB-001",name:"PCB 裸板",unit:"片",bin:"A-01",usage:[1,1,1],stock:48,safety:10},
  {code:"RES-001",name:"电阻",unit:"只",bin:"B-01",usage:[20,30,15],stock:760,safety:100},
  {code:"CAP-001",name:"电容",unit:"只",bin:"B-02",usage:[10,15,20],stock:580,safety:80},
  {code:"IC-001",name:"IC 芯片",unit:"颗",bin:"C-01",usage:[2,3,4],stock:96,safety:20},
  {code:"CON-001",name:"连接器",unit:"只",bin:"C-02",usage:[1,2,2],stock:100,safety:20},
  {code:"PST-001",name:"锡膏",unit:"g",bin:"D-01",usage:[2,3,2.5],stock:150,safety:30},
];
export type Allocation={reference:string;quantity:number;line?:string};

export function pickingList(plan:Allocation[]){
  const missing=[...new Set(plan.filter(p=>p.quantity>0 && !/^A[123]$/.test(p.reference)).map(p=>p.reference))];
  const rows=materials.map(m=>{
    const demand=["line1","line2"].map(line=>plan.reduce((n,p)=>
      p.line===line ? n+p.quantity*(m.usage[Number(p.reference.slice(1))-1]??0) : n,0));
    const need=demand[0]+demand[1], balance=m.stock-need;
    return {...m,demand,need,balance,short:Math.max(0,-balance),
      status:balance<0?"缺料":balance<m.safety?"低于安全库存":"充足"};
  });
  return {missing,rows};
}
