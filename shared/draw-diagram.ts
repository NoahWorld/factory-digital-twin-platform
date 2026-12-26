import { polygonSides, type DiagramType } from "./diagram-paths";
type Point = readonly [number,number];

// Coordinates are projected through the same rotation and stroke inset as the legacy primitives.
export function drawDiagram(type:DiagramType, project:(p:Point)=>string, r:number, w:number, h:number) {
  const p = (x:number,y:number) => project([x,y]);
  const path = (...pts:Point[]) => "M "+pts.map(project).join(" L ");
  const closed = (...pts:Point[]) => path(...pts)+" Z";
  const radial = (angle:number, radius=.5):Point => [.5+radius*Math.cos(angle),.5+radius*Math.sin(angle)];
  const fan = (n:number, radius:(i:number)=>number) =>
    closed(...Array.from({length:n},(_,i)=>radial(i*2*Math.PI/n,radius(i))));
  const ellipse = (x:number,y:number,rx:number,ry:number) => {
    const a=rx*.552285,b=ry*.552285;
    return "M "+p(x+rx,y)+" C "+p(x+rx,y+b)+" "+p(x+a,y+ry)+" "+p(x,y+ry)
      +" C "+p(x-a,y+ry)+" "+p(x-rx,y+b)+" "+p(x-rx,y)
      +" C "+p(x-rx,y-b)+" "+p(x-a,y-ry)+" "+p(x,y-ry)
      +" C "+p(x+a,y-ry)+" "+p(x+rx,y-b)+" "+p(x+rx,y)+" Z";
  };
  const dx=Math.min(.075,10/(w||1)), dy=Math.min(.125,10/(h||1));
  const tip = (x:number,y:number,sign=1) => path([x-sign*dx,y-dy],[x,y],[x-sign*dx,y+dy]);
  switch(type) {
    case "star-five": return fan(10,i=>i%2?r*.5:.5);
    case "regular-polygon": return fan(polygonSides(100*r),()=>.5);
    case "radial-sector":
    case "radial-arc": {
      const start=-r*Math.PI, count=Math.ceil(r*4), step=-start*2/count;
      let arc="M "+project(radial(start));
      for(let i=0;i<count;i++){
        const a=start+i*step,b=a+step,t=2/3*Math.tan(step/4);
        const [x,y]=radial(a),[u,v]=radial(b);
        arc+=" C "+p(x-t*Math.sin(a),y+t*Math.cos(a))+" "+p(u+t*Math.sin(b),v-t*Math.cos(b))+" "+p(u,v);
      }
      return type==="radial-arc"?arc:arc+" L "+p(.5,.5)+" Z";
    }
    case "annulus": return ellipse(.5,.5,.5,.5)+ellipse(.5,.5,.5*r,.5*r);
    case "gear-wheel": return fan(48,i=>i%4<2?.5:.397)+ellipse(.5,.5,.38*r,.38*r);
    case "slanted-box": return closed([r/2,0],[1,0],[1-r/2,1],[0,1]);
    case "plus-cross": {
      const a=(1-r)/2,b=1-a;
      return closed([a,0],[b,0],[b,a],[1,a],[1,b],[b,b],[b,1],[a,1],[a,b],[0,b],[0,a],[a,a]);
    }
    case "lunar-phase": return "M "+p(0,0)+" C "+p(1.32,0)+" "+p(1.32,1)+" "+p(0,1)
      +" C "+p(1.27*r,.78)+" "+p(1.27*r,.22)+" "+p(0,0)+" Z";
    case "water-drop": return "M "+p(1,.5)+" C "+p(1-.55*r,.42)+" "+p(.56,0)+" "+p(.35,0)
      +" C "+p(-.115,0)+" "+p(-.115,1)+" "+p(.35,1)+" C "+p(.56,1)+" "+p(1-.55*r,.58)+" "+p(1,.5)+" Z";
    case "orthogonal-link": return path([0,.13],[r,.13],[r,.87],[1,.87])+tip(1,.87);
    case "bezier-link": return "M "+p(0,.13)+" C "+p(r,.13)+" "+p(1-r,.87)+" "+p(1,.87)+tip(1,.87);
    case "fork-link": return path([0,.5],[r,.5])+[.13,.87].map(y=>path([r,.5],[r,y],[1,y])+tip(1,y)).join("");
    case "join-link": return path([0,.1],[r,.1],[r,.9],[0,.9])+path([r,.5],[1,.5])+tip(1,.5);
    case "bus-link": return path([0,.5],[r,.5])+path([r,.05],[r,.95])+[.05,.35,.65,.95].map(y=>path([r,y],[1,y])).join("");
    case "return-link": return path([0,.13],[.4+.66*r,.13],[.4+.66*r,.87],[0,.87])+tip(0,.87,-1);
    case "measure-link": {
      const y=.1+r*.8;
      return path([0,0],[0,1])+path([1,0],[1,1])+path([0,y],[1,y])+tip(0,y,-1)+tip(1,y);
    }
    case "overpass-link": {
      const x=.12+.76*r;
      return path([0,.75],[x-.1,.75])+" C "+p(x-.1,.02)+" "+p(x+.1,.02)+" "+p(x+.1,.75)+" L "+p(1,.75);
    }
    case "terminator-node": {
      const a=Math.min(.5,h/(2*(w||1)));
      return path([a,0],[1-a,0])+" C "+p(1+a*.33,0)+" "+p(1+a*.33,1)+" "+p(1-a,1)
        +" L "+p(a,1)+" C "+p(-a*.33,1)+" "+p(-a*.33,0)+" "+p(a,0)+" Z";
    }
    case "storage-node": {
      const t=.05+r*.18;
      return path([t,0],[1-t,0])+" C "+p(1+t*.33,0)+" "+p(1+t*.33,1)+" "+p(1-t,1)
        +" L "+p(t,1)+" C "+p(-t*.33,1)+" "+p(-t*.33,0)+" "+p(t,0)+" Z M "+p(t,0)
        +" C "+p(t*2.33,0)+" "+p(t*2.33,1)+" "+p(t,1);
    }
    case "document-node": return path([0,0],[1-.23*r,0])+" C "+p(1-.92*r,.3)+" "+p(1+.45*r,.7)+" "+p(1-.23*r,1)+" L "+p(0,1)+" Z";
  }
}
