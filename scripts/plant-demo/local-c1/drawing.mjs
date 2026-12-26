// node drawing.mjs /abs/path/SMT-01.glb /abs/path/SMT-01.svg
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { T } from '../geometry.mjs';

const mm=v=>Math.round(v*1000);
const fmt=v=>+v.toFixed(3);
const xml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const colors={ivory:'#f2f6f8',dark:'#547287',steel:'#bfced7',blue:'#267ea3',alloy:'#9db5c4',rubber:'#30495c',
  black:'#1c3748',mint:'#45c0a9',jade:'#5ca99b',brass:'#dfab53',yellow:'#ecb95e',red:'#d7644c',ice:'#96d9de',
  laser:'#e28752',heat:'#e28752',lamp:'#f2c16f'};

function stations(bytes) {
  if(bytes.length<28||bytes.toString('ascii',0,4)!=='glTF'||bytes.readUInt32LE(4)!==2||
    bytes.readUInt32LE(8)!==bytes.length) throw Error('需要完整的 GLB 2.0 文件');
  const end=20+bytes.readUInt32LE(12), doc=JSON.parse(bytes.subarray(20,end));
  const scene=doc.scenes[doc.scene??0];
  if(scene.extras?.units!=='m'||scene.extras.lineId!=='SMT-01') throw Error('需要米制 SMT-01 模型');
  function values(index) {
    const a=doc.accessors[index], view=doc.bufferViews[a.bufferView];
    const Type=({5123:Uint16Array,5125:Uint32Array,5126:Float32Array})[a.componentType];
    if(!Type||(view.byteStride&&view.byteStride!==Type.BYTES_PER_ELEMENT*(a.type==='VEC3'?3:1))||a.sparse) throw Error('GLB 网格需要连续存储的坐标或索引');
    return new Type(bytes.buffer,bytes.byteOffset+end+8+(view.byteOffset??0)+(a.byteOffset??0),a.count*(a.type==='VEC3'?3:1));
  }
  const list=[];
  function visit(index,parent,station,cover=false) {
    const n=doc.nodes[index];
    const matrix=n.matrix?new T.Matrix4().fromArray(n.matrix):new T.Matrix4().compose(
      new T.Vector3(...(n.translation??[0,0,0])),new T.Quaternion(...(n.rotation??[0,0,0,1])),new T.Vector3(...(n.scale??[1,1,1])));
    matrix.premultiply(parent);
    if(n.extras?.station) {
      const {label,deviceId,pitchM}=n.extras;
      station={name:n.name,label,id:deviceId.slice(-2),cx:mm(matrix.elements[12]),pitch:mm(pitchM),faces:[],bounds:new T.Box3()};
      list.push(station);
    }
    cover ||= !!n.extras?.cover;
    if(station && n.mesh!=null) for(const primitive of doc.meshes[n.mesh].primitives) {
      const material=doc.materials[primitive.material].name;
      const pos=values(primitive.attributes.POSITION), vertices=[];
      for(let j=0;j<pos.length;j+=3) {
        const v=new T.Vector3().fromArray(pos,j).applyMatrix4(matrix);
        station.bounds.expandByPoint(v);
        vertices.push(v);
      }
      if(colors[material]) station.faces.push({vertices,indices:values(primitive.indices),material,
        cutaway:cover && station.name!=='reflow'});
    }
    for(const k of n.children??[]) visit(k,matrix,station,cover);
  }
  for(const root of scene.nodes) visit(root,new T.Matrix4());
  list.sort((a,b)=>a.cx-b.cx);
  if(list.length!==8 || list.some(s=>s.bounds.isEmpty()||!(s.pitch>0))) throw Error('需要八个完整工位');
  return list;
}

// Sample the nearest triangle at each location. Only material boundaries are
// converted to SVG paths, so hidden tessellation never appears on the sheet.
function rasterize(face,top,grid) {
  const {width,depth,mask,u,v}=grid;
  const pts=face.vertices.map(p=>[p.x*density-u,(top?p.z:-p.y)*density-v,top?p.y:p.z]);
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

const density=420, scale=20; // 1 metre projects to 20 mm on a 1:50 sheet.
function view(s,top) {
  const {min,max}=s.bounds;
  const u=Math.floor(min.x*density)-2, v=Math.floor((top?min.z:-max.y)*density)-2;
  const width=Math.ceil(max.x*density)-u+3, height=Math.ceil((top?max.z:-min.y)*density)-v+3;
  const grid={width,u,v,mask:new Uint8Array(width*height),depth:new Float32Array(width*height).fill(-Infinity)};
  for(const f of s.faces) if(!top||!f.cutaway) rasterize(f,top,grid);
  return '<g id="'+(top?'plan-':'front-')+xml(s.name)+'" transform="translate('+(u-.5)+' '+(v-.5)+')">'+
    '<title>'+xml(s.label)+'</title>'+outlines(grid)+'</g>';
}

export function drawing(bytes) {
  const ss=stations(bytes), first=ss[0], last=ss.at(-1);
  const L=first.cx-first.pitch/2, R=last.cx+last.pitch/2;
  const X=mm=>fmt(210+(mm-(L+R)/2)/50), left=X(L), right=X(R);
  const floor=193, axis=77;
  const ink='#183649',blue='#146683',muted='#456678',orange='#a64b25';
  const parts=[`<svg xmlns="http://www.w3.org/2000/svg" width="420mm" height="297mm" viewBox="0 0 420 297">
  <title>SMT-01 表面贴装生产线设备布置图（模拟）</title>
  <defs><marker id="arrow" markerUnits="userSpaceOnUse" markerWidth="3" markerHeight="2" refX="3" refY="1" orient="auto-start-reverse"><path d="M0 0L3 1L0 2Z" fill="${muted}"/></marker></defs>
  <style>text{font-family:"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif} .dim{marker-start:url(#arrow);marker-end:url(#arrow)}</style>
  <rect width="420" height="297" fill="white"/>`];
  const line=(x,y,X,Y,width=.22,color=muted,attr='')=>parts.push(`<path d="M${x} ${y}L${X} ${Y}" stroke="${color}" stroke-width="${width}" ${attr}/>`);
  const text=(x,y,str,size=3.2,anchor='middle',color=ink,weight=500,attr='')=>parts.push(`<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" fill="${color}" font-weight="${weight}" ${attr}>${xml(str)}</text>`);
  const rect=(x,y,w,h,fill='none',stroke='none',sw=.25)=>parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`);
  const dim=(a,b,y,n)=>{line(a,y,b,y,.22,muted,'class="dim"');text(fmt((a+b)/2),y-1.4,n,3.15,'middle',ink,600);};
  const heading=(y,n,name,detail)=>{
    rect(14,y-4.7,7,6,blue);text(17.5,y,n,3.5,'middle','white',700);
    text(24,y,name,4.2,'start',ink,700);text(406,y,detail,3.15,'end',muted);
  };
  rect(7,7,406,283,'none',ink,.55);
  text(14,19,'SMT-01',6.8,'start',blue,700);
  line(46,12,46,20,.4,muted);
  text(51,19,'表面贴装生产线设备布置图',6.3,'start',ink,700);
  text(406,18.6,'模拟工程    /    仅供工艺演示',4.4,'end',orange,600);
  line(7,24,413,24,.45,ink);
  heading(33,'A','俯视图','印刷、SPI、贴片和 AOI 工位隐藏机罩');
  heading(135,'B','正视图','从操作侧观察，透明观察窗及贴图省略');
  for(const top of [true,false]) {
    parts.push(`<g transform="translate(${X(0)} ${top?axis:floor}) scale(${scale/density})" stroke="#253f50" stroke-width="2.4" stroke-linejoin="round" fill-rule="evenodd">`);
    for(const s of ss) parts.push(view(s,top));
    parts.push('</g>');
  }
  text(left-7,44.6,'工位中心距',3.2,'end',muted);
  text(left-7,axis+1,'进板端',3.4,'end',blue,600);
  text(right+7,axis+1,'出板端',3.4,'start',blue,600);
  const edges=ss.map(s=>s.cx-s.pitch/2).concat(R);
  for(const [k,s] of ss.entries()) {
    const cx=X(s.cx), prev=ss[k-1];
    line(cx,41.5,cx,fmt(axis+s.bounds.min.z*scale-1.2),.19,muted);
    if(prev) dim(X(prev.cx),cx,45,s.cx-prev.cx);
    parts.push(`<circle cx="${cx}" cy="108" r="3.6" stroke="${blue}" stroke-width=".35" fill="white"/>`);
    text(cx,109.1,s.id,3.2,'middle',blue,700);
    text(cx,116.9,s.label,3.45,'middle',ink,600);
    const a=X(edges[k]),b=X(edges[k+1]);
    dim(a,b,205,edges[k+1]-edges[k]);
  }
  line(7,127,413,127,.32,ink);
  line(left,122,right-4,122,.6,blue);
  parts.push(`<path d="M${right} 122l-5 -1.7v3.4Z" fill="${blue}"/>`);
  text(left-7,123.1,'PCB 流向',3.25,'end',blue,600);
  line(left-5,floor,right+5,floor,.42,ink);
  text(left-7,floor+1,'地坪 ±0.000',3.2,'end',muted);
  text(left-7,204.5,'工位分段',3.2,'end',muted);
  text(left-7,215.5,'工位总长',3.2,'end',muted);
  for(const edge of edges) line(X(edge),floor+1.5,X(edge),edge===L||edge===R?218:207,.18);
  dim(left,right,216,R-L);
  const height=Math.max(...ss.map(s=>mm(s.bounds.max.y))),y=fmt(floor-height/50);
  const q=right+16;
  line(right+7,y,q+2,y);line(right+7,floor,q+2,floor);
  line(q,y,q,floor,.21,muted,'class="dim"');
  text(q-1.6,(y+floor)/2,height,3.25,'middle',ink,600,`transform="rotate(-90 ${q-1.6} ${(y+floor)/2})"`);
  text(q+5,(y+floor)/2,'最大高度',3.1,'middle',muted,500,`transform="rotate(-90 ${q+5} ${(y+floor)/2})"`);
  // Equipment register: all station coordinates and envelope dimensions are in mm.
  rect(7.3,223,202,8,'#e9f1f4');
  line(7,223,413,223,.5,ink);line(209.5,223,209.5,290,.45,ink);
  const cols=[7,26,65,101,139,175,209.5];
  for(const x of cols.slice(1,-1)) line(x,223,x,290,.17);
  const row=(items,y,color,weight)=>items.forEach((v,i)=>text((cols[i]+cols[i+1])/2,y,v,3.1,'middle',color,weight));
  row(['序号','设备名称','中心 X','分段长度','包络深度','最高点 Y'],228.3,blue,700);
  ss.forEach((s,i)=>{
    line(7,231+i*7.375,209.5,231+i*7.375,.16);
    row([s.id,s.label,s.cx,s.pitch,mm(s.bounds.max.z-s.bounds.min.z),mm(s.bounds.max.y)],236+i*7.375,ink,500);
  });
  text(215,230,'制图说明',3.9,'start',blue,700);
  text(215,236.7,'1.  以产线中点为 X 原点，沿进板至出板方向为正。Y 轴自地坪向上。',3.2,'start');
  text(215,242.8,'2.  设备轮廓按模型初始姿态投影。分段长度含工位间隙，包络深度沿 Z 轴测量。',3.2,'start');
  text(215,248.9,'3.  尺寸取自仿真模型，未作现场测绘，不可用于施工放样或设备安装。',3.2,'start',orange);
  line(209.5,254,413,254,.42,ink);
  text(215,265,'SMT-01  表面贴装生产线',5,'start',ink,700);
  text(215,274,'设备布置图',4.6,'start',blue,600);
  line(209.5,279,413,279,.3);
  text(215,285.8,'模型文件    SMT-01.glb',3.4,'start',muted);
  line(324,254,324,290,.3);
  line(324,266.5,413,266.5,.23);
  line(347,254,347,290,.2);
  line(369,266.5,369,290,.2);
  line(390,266.5,390,290,.2);
  text(335.5,261.5,'图号',3.2,'middle',muted);
  text(380,261.7,'SMT-01-LAY-01',4.15,'middle',ink,700);
  [['比例','1 : 50'],['单位','mm'],['幅面','A3'],['页次','1 / 1']].forEach(([k,v],i)=>{
    const x=[335.5,358,379.5,401.5][i];
    text(x,274.4,k,3.15,'middle',muted);text(x,286,v,3.6,'middle',ink,600);
  });
  return parts.join('\n')+'\n</svg>\n';
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [input,output]=process.argv.slice(2);
  if(!input||!output||!output.endsWith('.svg')) throw Error('node drawing.mjs source.glb output.svg');
  writeFileSync(output,drawing(readFileSync(input)));
}
