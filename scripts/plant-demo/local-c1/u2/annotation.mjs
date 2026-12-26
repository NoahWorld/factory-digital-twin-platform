import { Vector3 } from 'three';

// Anchor each leader in assembly coordinates so it follows orbit, zoom and the moving head.
export function labels(host,root,camera){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  Object.assign(svg.style,{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none'});
  const specs=[
    ['01','安全防护罩','placer_cover',[-1.1,1.86,.47],-1,.218],
    ['02','龙门横梁','placer_bridge',[.833,.01,.04],1,.358],
    ['03','八吸嘴贴装头','placer_head',[0,-.09,.06],-1,.464],
    ['04','悬臂操作屏','placer_hmi',[0,.026,.03],1,.637],
    ['05','带式供料车','placer_feeders',[-.713,.75,.11],-1,.736],
    ['06','机座与双轨','placer',[1.28,.54,.27],1,.806]
  ];
  const items=specs.map(([index,label,id,v,side,y])=>{
    const g=document.createElementNS(svg.namespaceURI,'g');
    g.innerHTML='<path fill="none" stroke="#585a56" stroke-width="1"/><circle r="3" fill="#db560e" stroke="#fff"/><text fill="#262923" font-family="PingFang SC,Microsoft YaHei,sans-serif" font-weight="600" paint-order="stroke" stroke="#f7f7f4" stroke-width="4" text-anchor="'+(side<0?'end':'start')+'"><tspan fill="#b34609" font-family="monospace">'+index+'</tspan>　'+label+'</text>';
    svg.append(g);
    return {g,node:root.getObjectByName(id),v:new Vector3(...v),side,y};
  });
  host.append(svg);
  const pos=new Vector3();
  return (view)=>{
    const w=host.clientWidth,h=host.clientHeight;
    const show=view.kind==='split'&&w>=620&&h>=390;
    svg.style.display=show?'block':'none';
    if(!show)return;
    const size=Math.max(12,Math.min(21,Math.round(Math.min(w*.013,h*.021))));
    for(const {g,node,v,side,y} of items){
      const [path,dot,text]=g.children;
      pos.copy(v).applyMatrix4(node.matrixWorld).project(camera);
      const x1=Math.round((1+pos.x)*w/2),y1=Math.round((1-pos.y)*h/2);
      const x2=Math.round(w/2+side*Math.min(w/2-size*10.7,Math.min(w*.315,h*.418))), y2=Math.round(h*y);
      g.style.display=(x1-x2)*side>0||Math.max(Math.abs(pos.x),Math.abs(pos.y))>1?'none':'';
      path.setAttribute('d','M'+x1+' '+y1+'L'+(x2-24*side)+' '+y2+'H'+x2);
      dot.setAttribute('cx',x1);dot.setAttribute('cy',y1);
      text.setAttribute('x',x2+9*side);text.setAttribute('y',y2+size*.34);text.setAttribute('font-size',size);
    }
  };
}
