// Pure calculations. All view state (sort policies, target amounts) is transient.
type Rows = string[][];
export const total = (values:number[]) => values.reduce((a,b)=>a+b,0);
export const ratio = (value:number, base:number) => base ? value/base : 0;
// Avoid adding an extra whole unit for e.g. 0.07 * 100.
function whole(n:number) {
  const nearest=Math.round(n);
  // Ignore floating-point noise at an integer boundary without reducing large whole counts.
  const tolerance=Math.min(1e-7,Number.EPSILON*Math.abs(n));
  return nearest>0 && Math.abs(n-nearest)<=tolerance ? nearest : Math.ceil(n);
}

function dispatch(rows:Rows, policy:number) {
  let end=0;
  const queue=policy ? [...rows].sort((a,b)=>+a[policy]-+b[policy]) : rows;
  return queue.map(([job,time,due])=>{
    const start=end;
    end+=+time;
    return {job,start,end,due:+due,late:Math.max(0,end-Number(due))};
  });
}

function campaign(rows:Rows, group:boolean) {
  const recipes=[...new Set(rows.map(r=>r[1]))];
  const order=group ? recipes.flatMap(key=>rows.filter(r=>r[1]===key)) : rows;
  return order.map(([job,key,minutes],i)=>({
    job,key,index:recipes.indexOf(key),
    change: i>0 && key!==order[i-1][1], minutes: i>0 && key!==order[i-1][1] ? +minutes : 0
  }));
}

function backplan(rows:Rows) {
  let required:number|null=0;
  return [...rows].reverse().map(([name,pct,min])=>{
    const need:number|null=required===null ? null : Math.max(required,+min);
    const input:number|null=need===null || (need>0 && !+pct) ? null : need ? whole(need*100/+pct) : 0;
    required=Number.isSafeInteger(input) ? input : null;
    return {name,need,input:required};
  }).reverse();
}

// All transfer lots except the last are full. Avoid materialising millions of lots.
function handoff(n:number,size:number,a:number,b:number) {
  if(!size) return null;
  const count=Math.ceil(n/size), full=Math.max(0,count-1),tail=n-full*size;
  const prior=full ? size*(a+b+(full-1)*Math.max(a,b)) : 0;
  return {count,tail,first:Math.min(n,size)*a,end:Math.max(n*a,prior)+tail*b,serial:n*(a+b)};
}

function mix(rows:Rows) {
  const planned=rows.map(r=>+r[1]), n=total(planned), made=rows.map(()=>0);
  const order:number[]=[];
  for(let t=1;t<=Math.min(n,60);t++) {
    const gaps=planned.map((q,i)=>q*t-made[i]*n);
    const index=gaps.indexOf(Math.max(...gaps));
    made[index]++;
    order.push(index);
  }
  return {n,order};
}

function abc(rows:Rows) {
  const sorted=rows.map(([name,qty,price])=>({name,value:+qty * +price})).sort((a,b)=>b.value-a.value);
  const annual=total(sorted.map(r=>r.value));
  let current=0;
  return sorted.map(item=>{
    const group=!item.value ? "C" : current<annual*.8 ? "A" : current<annual*.95 ? "B" : "C";
    current+=item.value;
    return {...item,group,share:ratio(current,annual)};
  });
}

function projection(rows:Rows) {
  let balance=0;
  return [...rows].sort((a,b)=>a[0].localeCompare(b[0])).map(([day,adjust,arrive,use])=>{
    balance+=+adjust + +arrive - +use;
    return {day,balance};
  });
}

function expiry(rows:Rows) {
  let remaining=total(rows.map(r=>+r[3]));
  const date=rows.map(r=>r[4]).sort().at(-1)!;
  const picks=[...rows].sort((a,b)=>a[1].localeCompare(b[1])).map(([lot,until,qty])=>{
    const expired=until<date, pick=expired ? 0 : Math.min(+qty,remaining);
    remaining-=pick;
    return {lot,until,pick,expired};
  });
  return {date,picks,remaining};
}

function capacity(rows:Rows) {
  return rows.some(r=>!+r[1]) ? null : Math.min(...rows.map(r=>Math.floor(+r[2]/+r[1])));
}

function layer(length:number,width:number,x:number,y:number,levels:number) {
  if(!x||!y||!levels) return null;
  const fit=(a:number,b:number)=>({nx:Math.floor(length/a),ny:Math.floor(width/b),a,b});
  const normal=fit(x,y),turned=fit(y,x);
  const best=turned.nx*turned.ny>normal.nx*normal.ny ? turned : normal;
  const boxes=best.nx*best.ny*levels;
  return Number.isSafeInteger(boxes) ? {...best,rotated:best===turned,boxes} : null;
}

function walk(rows:Rows,nearest:boolean) {
  const origin={name:"起点",x:0,y:0};
  const todo=rows.map(([name,x,y])=>({name,x:+x,y:+y}));
  const route=[origin];
  let distance=0;
  while(todo.length) {
    const here=route[route.length-1];
    const dist=(p:typeof here)=>Math.abs(p.x-here.x)+Math.abs(p.y-here.y);
    const next=nearest ? todo.reduce((a,b)=>dist(a)<=dist(b) ? a:b) : todo[0];
    distance+=dist(next);
    route.push(next);
    todo.splice(todo.indexOf(next),1);
  }
  return {route:[...route,origin],distance:distance+route.at(-1)!.x+route.at(-1)!.y};
}

function meter(prev:number,now:number,factor:number,mod:number) {
  if(!factor || (mod && Math.max(prev,now)>=mod) || (!mod && now<prev)) return null;
  return (now-prev+(now<prev ? mod:0))*factor;
}
function variance(standard:number,price:number,actual:number,paid:number) {
  return {volume:(actual-standard)*price,price:(paid-price)*actual,net:actual*paid-standard*price};
}
function threshold(fixed:number,price:number,cost:number) {
  return price>cost ? whole(fixed/(price-cost)) : fixed===0 ? 0 : null;
}
export const factoryMath={dispatch,campaign,backplan,handoff,mix,abc,projection,expiry,capacity,layer,walk,meter,variance,threshold};
