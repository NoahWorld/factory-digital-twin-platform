// node drawing.mjs /abs/path/SMT-U2.glb /abs/path/SMT-U2.svg
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { T } from '../../geometry.mjs';
import { stations as layout } from './line.mjs';

// Normalize Float32 mesh coordinates to micrometres before rounding half-millimetre ties.
const mm=v=>Math.round(Math.round(v*1e6)/1000);
const fmt=v=>+v.toFixed(3);
const xml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const order=layout.map(s=>s.id);
const colors={ivory:'#ffffff',dark:'#aeb5b8',steel:'#f4f5f6',alloy:'#dde1e2',rubber:'#737c81',
  black:'#3c4246',mint:'#eef0f1',jade:'#858a8d',brass:'#a4a8a9',yellow:'#e1e4e6',red:'#646a6c',
  laser:'#c7cacc',heat:'#9c9fa0',lamp:'#eaebeb',ice:'#dbdfe1',other:'#e0e2e4'};

function stations(bytes) {
  if(bytes.length<28||bytes.toString('ascii',0,4)!=='glTF'||bytes.readUInt32LE(4)!==2||
    bytes.readUInt32LE(8)!==bytes.length) throw Error('需要完整的 GLB 2.0 文件');
  const end=20+bytes.readUInt32LE(12), doc=JSON.parse(bytes.subarray(20,end));
  const scene=doc.scenes[doc.scene??0];
  if((scene.extras?.units && scene.extras.units!=='m')||(scene.extras?.lineId && scene.extras.lineId!=='SMT-U2')) throw Error('需要米制 SMT-U2 模型');
  function values(index) {
    const a=doc.accessors[index], view=doc.bufferViews[a.bufferView];
    const Type=({5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array})[a.componentType];
    const components=a.type==='VEC3'?3:1;
    if(!Type||(view.byteStride&&view.byteStride!==Type.BYTES_PER_ELEMENT*components)||a.sparse) {
      throw Error('GLB 网格需要连续存储的坐标或索引');
    }
    return new Type(bytes.buffer,bytes.byteOffset+end+8+(view.byteOffset??0)+(a.byteOffset??0),a.count*components);
  }
  const list=[];
  function visit(index,parent,station,cover=false) {
    const n=doc.nodes[index];
    const matrix=n.matrix?new T.Matrix4().fromArray(n.matrix):new T.Matrix4().compose(
      new T.Vector3(...(n.translation??[0,0,0])),new T.Quaternion(...(n.rotation??[0,0,0,1])),new T.Vector3(...(n.scale??[1,1,1])));
    matrix.premultiply(parent);
    if(n.extras?.station) {
      const {label,deviceId,pitchM,station:name}=n.extras;
      station={name,label,deviceId,cx:mm(matrix.elements[12]),cz:mm(matrix.elements[14]),
        pitch:mm(pitchM),faces:[],bounds:new T.Box3()};
      list.push(station);
    }
    cover ||= !!n.extras?.cover;
    if(station && n.mesh!=null) for(const primitive of doc.meshes[n.mesh].primitives) {
      const material=doc.materials?.[primitive.material]?.name;
      const pos=values(primitive.attributes.POSITION), vertices=[];
      for(let j=0;j<pos.length;j+=3) {
        const v=new T.Vector3().fromArray(pos,j).applyMatrix4(matrix);
        station.bounds.expandByPoint(v);
        vertices.push(v);
      }
      if(!['glass','shade','atlas'].includes(material)) station.faces.push({vertices,
        indices:primitive.indices==null ? vertices.map((_,i)=>i) : values(primitive.indices),
        material:Object.hasOwn(colors,material)?material:'other',cover});
    }
    for(const k of n.children??[]) visit(k,matrix,station,cover);
  }
  for(const root of scene.nodes) visit(root,new T.Matrix4());
  list.sort((a,b)=>order.indexOf(a.name)-order.indexOf(b.name));
  if(list.length!==8 || list.some((s,i)=>s.name!==order[i]||s.deviceId!=='SMT-U2-0'+(i+1)||
    !s.label||!s.faces.length||!(s.pitch>0))) throw Error('需要八个完整工位');
  return list;
}

// Sample the nearest triangle at each location. Only material boundaries are
// converted to SVG paths, so hidden tessellation never appears on the sheet.
function rasterize(face,grid) {
  const {width,depth,mask,u,v}=grid;
  const pts=face.vertices.map(p=>[p.x*density-u,p.z*density-v,p.y]);
  const value=Object.keys(colors).indexOf(face.material)+1;
  const ids=face.indices;
  for(let k=0;k<ids.length;k+=3) {
    const [a,b,c]=pts[ids[k]], [d,e,f]=pts[ids[k+1]], [g,h,i]=pts[ids[k+2]];
    const den=(d-a)*(h-b)-(g-a)*(e-b);
    if(Math.abs(den)<1e-7) continue;
    const right=Math.floor(Math.max(a,d,g)),bottom=Math.floor(Math.max(b,e,h));
    for(let y=Math.ceil(Math.min(b,e,h));y<=bottom;y++) {
      for(let x=Math.ceil(Math.min(a,d,g));x<=right;x++) {
        const s=((x-a)*(h-b)-(y-b)*(g-a))/den, t=((y-b)*(d-a)-(x-a)*(e-b))/den;
        if(s< -1e-7||t< -1e-7||s+t>1.0000001) continue;
        const z=c+s*(f-c)+t*(i-c), key=y*width+x;
        if(z>depth[key]) {depth[key]=z; mask[key]=value;}
      }
    }
  }
}

function simplify(points,a,b,out) {
  const [x,y]=points[a], dx=points[b][0]-x, dy=points[b][1]-y;
  let split=-1, distance=1.15;
  for(let i=a+1;i<b;i++) {
    const u=points[i][0]-x,v=points[i][1]-y;
    const t=Math.max(0,Math.min(1,(u*dx+v*dy)/(dx*dx+dy*dy||1)));
    const error=(u-dx*t)**2+(v-dy*t)**2;
    if(error>distance) {split=i;distance=error;}
  }
  if(split<0) {out.push(points[a]);return;}
  simplify(points,a,split,out);
  simplify(points,split,b,out);
}

function outlines({width:w,mask}) {
  const maps=Object.values(colors).map(()=>new Map());
  for(let a=w;a<mask.length-w;a++) {
    if(!mask[a]) continue;
    const graph=maps[mask[a]-1];
    function edge(i,j) {
      if(!graph.has(i)) graph.set(i,[]);
      graph.get(i).push(j);
    }
    if(mask[a-w]!==mask[a]) edge(a,a+1);
    if(mask[a+1]!==mask[a]) edge(a+1,a+w+1);
    if(mask[a+w]!==mask[a]) edge(a+w+1,a+w);
    if(mask[a-1]!==mask[a]) edge(a+w,a);
  }
  return maps.map((graph,index)=>{
    let d='';
    for(const start of graph.keys()) while(graph.has(start)) {
      const loop=[],out=[];
      let a=start;
      do {
        loop.push([a%w,Math.floor(a/w)]);
        const next=graph.get(a),b=next.pop();
        if(!next.length) graph.delete(a);
        a=b;
      } while(a!==start);
      if(loop.length<10) continue;
      loop.push(loop[0]);
      simplify(loop,0,loop.length-1,out);
      if(out.length>=3) d+='M'+out.join(' ')+'Z';
    }
    return d?'<path fill="'+Object.values(colors)[index]+'" d="'+d+'"/>':'';
  }).join('');
}

const density=420;
function view(s) {
  const {min,max}=s.bounds;
  const u=Math.floor(min.x*density)-2, v=Math.floor(min.z*density)-2;
  const width=Math.ceil(max.x*density)-u+3, height=Math.ceil(max.z*density)-v+3;
  const grid={width,u,v,mask:new Uint8Array(width*height),depth:new Float32Array(width*height).fill(-Infinity)};
  for(const face of s.faces) if(!face.cover) rasterize(face,grid);
  // The outermost part can be an offset HMI. Find the body on the actual leader axis.
  if(s.cz!==0) {
    const x=Math.round(s.cx*density/1000)-u, step=s.cz>0?-1:1;
    let seen=0;
    for(let y=step>0?0:height-1;y>=0&&y<height;y+=step) {
      seen=grid.mask[y*width+x]?seen+1:0;
      if(seen>=Math.round(.06*density)) {s.anchorZ=mm((v+y)/density);break;}
    }
  }
  return '<g id="plan-'+xml(s.name)+'" transform="translate('+(u-.5)+' '+(v-.5)+')">'+
    '<title>'+xml(s.label)+'</title>'+outlines(grid)+'</g>';
}

export function drawing(bytes) {
  const ss=stations(bytes), low=ss.slice(0,4), high=ss.slice(5).reverse(), shuttle=ss[4];
  const start=s=>s.cx-s.pitch/2, end=s=>s.cx+s.pitch/2;
  const left=start(high[0]), right=end(shuttle);
  const half=Math.max(...ss.flatMap(s=>[Math.abs(mm(s.bounds.min.z)),Math.abs(mm(s.bounds.max.z))]));
  const scale=Math.min(240/(right-left),86/half);
  const X=x=>fmt(155+scale*(x-(left+right)/2)), Z=z=>fmt(157+scale*z);
  const ink='#141718', orange='#d95706';
  const parts=[`<svg xmlns="http://www.w3.org/2000/svg" width="420mm" height="297mm" viewBox="0 0 420 297">
  <title>SMT-U2 表面贴装 U 形生产线设备布置图（模拟）</title>
  <defs><marker id="arrow" markerUnits="userSpaceOnUse" markerWidth="3" markerHeight="2" refX="3" refY="1" orient="auto-start-reverse"><path d="M0 0L3 1L0 2Z" fill="${ink}"/></marker></defs>
  <style>text{font-family:"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif} .dim{marker-start:url(#arrow);marker-end:url(#arrow)}</style>
  <rect width="420" height="297" fill="white"/>`];
  const line=(x,y,X,Y,width=.22,color=ink,attr='')=>parts.push(`<path d="M${x} ${y}L${X} ${Y}" stroke="${color}" stroke-width="${width}" ${attr}/>`);
  const text=(x,y,str,size=3.2,anchor='middle',color=ink,weight=500,attr='')=>parts.push(`<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" fill="${color}" font-weight="${weight}" ${attr}>${xml(str)}</text>`);
  const rect=(x,y,w,h,fill='none',stroke='none',sw=.25)=>parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`);
  const dim=(a,b,y,n)=>{line(a,y,b,y,.22,ink,'class="dim"');text(fmt((a+b)/2),y-1.4,n,3.15,'middle',ink,600);};
  const vertical=(x,a,b,label)=>{
    line(x,a,x,b,.22,ink,'class="dim"');
    const y=fmt((a+b)/2);
    text(x-1.8,y,label,3.4,'middle',ink,600,`transform="rotate(-90 ${x-1.8} ${y})"`);
  };
  rect(7,7,406,283,'none',ink,.58);
  text(14,19.6,'SMT-U2',7.4,'start',ink,750);
  line(51,11,51,22,.5);
  text(57,19.1,'U 形表面贴装生产线   /   设备布置图',5.8,'start',ink,650);
  text(299,18.5,'俯视投影     X–Z',4.1,'end',ink,600);
  line(307,7,307,290,.45);
  line(7,26,413,26,.45);
  text(314,18.8,'工位明细表',5.4,'start',ink,700);
  text(406,18.6,'单位  mm',3.6,'end');
  parts.push(`<g transform="translate(${X(0)} ${Z(0)}) scale(${scale*1000/density})" stroke="#141718" stroke-width="2.05" stroke-linejoin="round" fill-rule="evenodd">`);
  for(const s of ss) parts.push(view(s));
  parts.push('</g>');

  function callout(s,x,y) {
    text(x,y,s.label,3.95,'middle',ink,650);
    text(x,y+5.7,s.deviceId,3.15,'middle',ink,500);
  }
  function dot(x,y) {
    parts.push(`<circle cx="${x}" cy="${y}" r=".82" stroke="white" stroke-width=".2" fill="${ink}"/>`);
  }
  function row(list,top) {
    const y=top?40:277, dir=top?1:-1;
    const edges=[...list.map(start),end(list.at(-1))];
    for(const x of edges) line(X(x),y-dir*2,X(x),y+dir*7,.18);
    for(const s of list) {
      const x=X(s.cx);
      dim(X(start(s)),X(end(s)),y,s.pitch);
      callout(s,x,top?52:256);
      const y0=Z(s.anchorZ??s.cz);
      line(x,top?61:250,x,y0,.27);
      dot(x,y0);
    }
  }
  row(high,true);
  row(low,false);
  const zx=Z(mm(shuttle.bounds.min.z)), zz=Z(mm(shuttle.bounds.max.z));
  for(const y of [zx,zz]) line(X(right)+1,y,295,y,.19);
  vertical(293,zx,zz,mm(shuttle.bounds.max.z-shuttle.bounds.min.z));
  line(X(left),31,X(left),38,.18);
  line(X(right),31,X(right),47,.18);
  dim(X(left),X(right),33,right-left);
  dim(X(start(shuttle)),X(right),40,shuttle.pitch);
  const a=Z(high[0].cz), b=Z(low[0].cz), x5=X(shuttle.cx);
  for(const y of [a,b]) line(17,y,X(left)-2,y,.18);
  vertical(19,a,b,low[0].cz-high[0].cz);
  const mx=X(start(shuttle))-26;
  callout(shuttle,mx,155.5);
  line(mx+17,157,x5-8,157,.27);
  dot(x5-8,157);

  // The visible board route follows the two track axes and turns on the shuttle.
  const route=`M${X(start(low[0]))-7} ${b}H${x5}V${a}H${X(left)-7}`;
  for (const [color,width] of [['white',1.55],[orange,.87]]) {
    parts.push(`<path d="${route}" stroke="${color}" fill="none" stroke-linejoin="round" stroke-width="${width}"/>`);
  }
  function head(x,y,angle) {
    parts.push(`<path transform="translate(${x} ${y}) rotate(${angle})" d="M1.8 0L-2.4 -1.95L-1.8 0L-2.4 1.95Z" fill="${orange}"/>`);
  }
  for(const s of low) head(X(end(s)),b,0);
  for(const s of high.slice(1)) head(X(start(s)),a,180);
  for(const y of [a+12,157,b-12]) head(x5,y,-90);
  head(X(left)-7,a,180);
  text(27,a-4,'出板',3.3);
  text(27,b+7,'进板',3.3);
  line(47,157,68,157,.9,orange);
  head(68,157,0);
  text(74,158.4,'PCB 输送方向',3.8,'start',ink,600);

  // Register coordinates and pitch occupy separate columns from the model-derived depth.
  const cols=[307,351,371,391,413];
  rect(307.3,26.3,105.4,10.4,'#eceeef');
  for(const x of cols.slice(1,-1)) line(x,26,x,165,.2);
  const col=(i,y,v,size,weight)=>text((cols[i]+cols[i+1])/2,y,v,size,'middle',ink,weight);
  ['设备名称 / 编号','中心 X','中心 Z','分段 X'].forEach((name,i)=>col(i,32.8,name,3.55,650));
  for(const [i,s] of ss.entries()) {
    const y=37+i*16;
    line(307,y,413,y,.2);
    col(0,y+6.4,s.label,3.6,600);
    col(0,y+12.3,s.deviceId,3.1,500);
    [s.cx,s.cz,s.pitch].forEach((v,k)=>col(k+1,y+9.3,v,3.7,500));
  }
  line(307,165,413,165,.42);
  text(313,175,'制图说明',4.3,'start',ink,700);
  [
    '01   X 向右，Z 向下，坐标以模型原点为准。',
    '02   横向尺寸为工位分段，含设备间隙。',
    '03   左侧尺寸为两排输送轨道的中心距。',
    '04   右侧尺寸为横移站沿 Z 轴的包络长度。',
    '05   按模型初始姿态投影，省略外罩及贴图。',
    '06   本图用于模拟演示，不作为施工依据。',
  ].forEach((label,i)=>text(313,184+i*7.3,label,3.46,'start'));
  line(307,229,413,229,.45);
  text(313,240,'SMT-U2',6.4,'start',ink,700);
  text(406,239.6,'模拟工程',4.25,'end',ink,650);
  text(313,249,'U 形线设备布置图',4.55,'start',ink,600);
  line(307,255,413,255,.3);
  line(307,270,413,270,.3);
  line(332,255,332,270,.22);
  text(319.5,264,'图号',3.6);
  text(372.5,264,'SMT-U2-LAY-01',4.35,'middle',ink,700);
  for(const [i,[k,v]] of [['幅面','A3'],['单位','mm'],['页次','1 / 1']].entries()) {
    if(i) line(307+i*35,270,307+i*35,290,.22);
    text(324.5+i*35,277,k,3.3);
    text(324.5+i*35,285.4,v,4.15,'middle',ink,650);
  }
  return parts.join('\n')+'\n</svg>\n';
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [input,output]=process.argv.slice(2);
  if(!input||!output||!output.endsWith('.svg')) throw Error('node drawing.mjs source.glb output.svg');
  writeFileSync(output,drawing(readFileSync(input)));
}
