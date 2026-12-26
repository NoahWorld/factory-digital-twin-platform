// A section through the cleanroom. Everything above floor level sits behind the line.
import { T, scene, group, box, cyl, graphic, flush, side } from '../geometry.mjs';

const wall = -4.6, bay = 5, span = 45, height = 9;
const signs = [-1,1];

// Continue the actual textured, flat face up to its tangent with the rolled edge.
// Sharing its boundary coordinates also avoids a second face under the lane markings.
function apron(hall) {
  const deck = scene.getObjectByName('LineDeck-floor');
  const { position, uv } = deck.geometry.attributes;
  const corners = [];
  for (let i=0;i<position.count;i++) if (position.getY(i)>-1e-6) {
    corners.push({ x:position.getX(i), z:position.getZ(i), u:uv.getX(i), v:uv.getY(i) });
  }
  if (corners.length!==4) throw new Error('Expected a rectangular deck top');
  corners.sort((a,b)=>a.z-b.z || a.x-b.x);
  const [rear,right,front] = corners;
  const across = (right.u-rear.u)/(right.x-rear.x), along = (front.v-rear.v)/(front.z-rear.z);
  const vertices=[], texcoords=[], indices=[];
  const rim = [[rear.x,rear.z],[rear.x,front.z],[right.x,front.z],[right.x,rear.z],
    [-36,-12],[-36,34],[36,34],[36,-12]];
  for (const [x,z] of rim) {
    vertices.push(x,0,z);
    texcoords.push(rear.u+(x-rear.x)*across,rear.v+(z-rear.z)*along);
  }
  for (let i=0;i<4;i++) {
    const j=(i+1)%4;
    indices.push(i,i+4,j+4, i,j+4,j);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(texcoords,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const floor = new T.Mesh(geo,deck.material);
  floor.name='Workshop-floor';
  hall.add(floor);

  // Match the one-metre joints. Leave the original central grid untouched.
  const seam = (x,z,w,d)=>box(hall,'dark',x,.001,z,w,.002,d);
  for (let x=-23;x<=23;x++) {
    if (Math.abs(x)>8) seam(x,6,.009,24);
    else {
      seam(x,(rear.z-6)/2,.009,6+rear.z);
      seam(x,(18+front.z)/2,.009,18-front.z);
    }
  }
  for (let z=-5;z<=17;z++) {
    if (z<-2||z>3) seam(0,z,46,.009);
    else for (const s of signs) seam(s*(23+right.x)/2,z,23-right.x,.009);
  }
  // Fine perimeter lines around the service aisles and door approaches.
  for (const s of signs) {
    box(hall,'ivory',s*8.74,.003,.35,.033,.003,6.22);
    box(hall,'ivory',s*9.96,.003,.35,.033,.003,6.22);
    for (let i=0;i<6;i++) box(hall,'ivory',s*9.35,.003,1.73+i*.228,.84,.003,.105);
  }
  box(hall,'ivory',0,.003,-2.76,17.47,.003,.033);
}

// A dimmer second room behind the vision panels gives the glazing real parallax.
function gallery(hall) {
  box(hall,'black',0,2.8,-8.4,span+6,5.6,.18);
  box(hall,'alloy',0,3.13,-6.56,span+6,.13,3.82);
  for (let i=-8;i<=8;i++) {
    const x=i*2.65+.51;
    box(hall,'ice',x,2.97,-7.06,2.28,.065,.18);
    box(hall,'steel',x,1.5,-8.23,.11,3,.11);
    box(hall,'rubber',x,1.08,-7.45,2.32,1.94,.88);
    box(hall,'black',x,1.48,-6.99,2.2,.81,.1);
    box(hall,'alloy',x,1.98,-6.97,2.31,.17,.16);
    box(hall,'alloy',x,1.01,-6.93,2.31,.12,.16);
    for (const s of signs) box(hall,'alloy',x+s*1.11,1.51,-6.93,.08,.84,.12);
    if (i%2) box(hall,'ice',x,1.81,-6.91,1.92,.025,.02);
  }
}

function windows(hall,x) {
  const frame = (mat,y,z,w,h,d)=>box(hall,mat,x,y,wall+z,w,h,d);
  frame('ivory',.452,0,bay,.904,.18);
  frame('dark',.901,.039,bay,.092,.16);
  frame('steel',.941,.073,bay,.032,.158);
  frame('rubber',2.789,.013,bay,.095,.164);
  frame('glass',1.85,.005,bay-.28,1.81,.018);
  // Two narrow ceramic safety stripes are printed on the glass.
  for (const y of [1.31,1.35]) frame('alloy',y,.018,bay-.32,.013,.006);
  for (const s of signs) {
    const m=x+s*.79;
    box(hall,'rubber',m,1.853,wall+.031,.087,1.82,.112);
    box(hall,'steel',m,1.853,wall+.091,.057,1.82,.048);
    box(hall,'alloy',m,.513,wall+.092,.013,.693,.006);
  }
  frame('steel',.119,.083,bay,.208,.065);
  frame('dark',.033,.119,bay,.061,.022);
}

function airlock(hall,x) {
  box(hall,'ivory',x,1.4,wall-.052,bay,2.8,.168);
  box(hall,'rubber',x,1.242,wall+.048,2.83,2.484,.13);
  for (const s of signs) {
    const d=x+s*.636;
    box(hall,'alloy',d,1.18,wall+.121,1.25,2.34,.063);
    box(hall,'ivory',d,1.28,wall+.171,1.237,2.084,.058);
    box(hall,'dark',d,1.592,wall+.208,.957,.957,.037,.062);
    box(hall,'jade',d,1.592,wall+.229,.857,.854,.021,.049);
    box(hall,'alloy',d,1.594,wall+.243,.848,.025,.012);
    box(hall,'steel',d,.123,wall+.164,1.237,.222,.063);
    box(hall,'dark',x+s*.088,1.057,wall+.218,.052,.316,.06,.013);
    box(hall,'steel',x+s*1.337,1.22,wall+.125,.122,2.44,.19);
    box(hall,'steel',x+s*1.95,.088,wall+.036,1.1,.176,.053);
  }
  box(hall,'blue',x,2.477,wall+.111,2.882,.235,.299);
  box(hall,'ice',x,2.391,wall+.264,2.44,.023,.01);
  box(hall,'dark',x+1.65,1.301,wall+.078,.156,.283,.102);
  box(hall,'mint',x+1.65,1.391,wall+.132,.113,.032,.01);
  graphic(hall,11,x+1.66,1.656,wall+.039,.253,.122);
  for (const s of signs) box(hall,'ivory',x+s*1.41,.003,-3.57,.035,.003,1.58);
  if (x<0) graphic(hall,14,x,2.492,wall+.264,.674,.162);
}

function pilaster(hall,x) {
  const post=(mat,y,z,w,h,d)=>box(hall,mat,x,y,wall+z,w,h,d);
  post('alloy',height/2,0,.461,height,.585);
  post('ivory',height/2,.28,.382,height,.091);
  post('steel',.452,.074,.48,.904,.595);
  post('dark',.108,.075,.5,.216,.635);
  post('blue',.95,.075,.475,.125,.611);
  post('blue',1.049,.075,.464,.032,.611);
  post('steel',3.751,.234,.474,.609,.429);
  // A wall-mounted cantilever, with its tie rod and shared lighting trunk.
  post('steel',3.83,1.347,.091,.118,2.017);
  box(hall,'alloy',x,4.171,wall+1.048,.064,.065,1.547,0,[.433,0,0]);
  for (const z of [1.883,2.312]) post('steel',3.607,z,.032,.372,.032);
  post('alloy',3.415,2.098,.058,.034,.54);
}

function services(hall) {
  box(hall,'ivory',0,(height+2.8)/2,wall,span,height-2.8,.187);
  // Upper service panels extend past the top of the narrower overview camera.
  for (const y of [5.78,8.38]) {
    box(hall,'alloy',0,y,wall+.099,span,.047,.018);
    box(hall,'steel',0,y+.091,wall+.161,span,.139,.154);
  }
  box(hall,'blue',0,2.832,wall+.108,span,.048,.051);
  box(hall,'alloy',0,3.356,wall+.16,span,.116,.184);
  box(hall,'alloy',0,4.86,wall+.315,span,.479,.519);
  for (let i=-4;i<=4;i++) {
    const x=bay*i;
    for (const s of signs) box(hall,'alloy',x+s*.833,7.15,wall+.099,.018,2.43,.018);
    // Inset return-air grille above each room, with folded louvers.
    box(hall,'alloy',x,3.075,wall+.118,2.6,.306,.063);
    box(hall,'dark',x,3.075,wall+.157,2.521,.244,.023);
    for(let k=-2;k<=2;k++) box(hall,'steel',x,3.075+k*.045,wall+.175,2.516,.017,.044,0,[.32,0,0]);
    for(const s of signs) {
      box(hall,'alloy',x+s*.648,3.075,wall+.193,.024,.249,.024);
      box(hall,'steel',x+s*1.235,4.86,wall+.315,.05,.526,.575);
      box(hall,'alloy',x+s*1.235,3.381,wall+.622,.05,.055,.824);
    }
    // Recessed diffusers sit just below a suspended aluminium housing.
    for (const s of signs) {
      const cx=x+s*1.23;
      box(hall,'alloy',cx,3.342,wall+2.098,2.407,.116,.41);
      box(hall,'rubber',cx,3.289,wall+2.098,2.352,.047,.379);
      box(hall,'ice',cx,3.261,wall+2.098,2.274,.037,.315);
      box(hall,'steel',cx,3.314,wall+2.302,2.375,.03,.022);
    }
  }
  for (const [mat,z,r] of [['steel',.563,.091],['blue',.791,.063],['alloy',.953,.046]]) {
    const y=3.409+r;
    cyl(hall,mat,0,y,wall+z,r,span,side,12);
    for (let i=-4;i<=4;i++) for (const s of signs) cyl(hall,'steel',bay*i+s*1.235,y,wall+z,r+.012,.044,side,12);
  }
  box(hall,'steel',0,3.398,wall+2.098,span,.047,.161);
}

// The workshop has its own finish palette. Never tint the machines' shared materials.
const finishes = {
  ivory: [0xc5d1d8,.46,.12], alloy: [0x8598a6,.44,.32], steel: [0xadbec9,.37,.44],
  rubber: [0x334653,.54,.17], blue: [0x186995,.38,.23], jade: [0x3c6477,.21,.43],
  black: [0x627986,.58,.07], glass: [0x71a8bf,.19,.21], ice: [0xe0efff,.42,.08],
};

export function addHall() {
  const hall = group(scene,'Workshop');
  apron(hall);
  gallery(hall);
  for (let i=-4;i<=4;i++) {
    if (i===-1 || i===2) airlock(hall,bay*i);
    else windows(hall,bay*i);
  }
  for (let i=-5;i<=4;i++) pilaster(hall,bay*(i+.5));
  services(hall);
  flush();
  for (const mesh of hall.children) {
    const key = mesh.material.name;
    if (!finishes[key]) continue;
    const [color,roughness,metalness] = finishes[key];
    const mat = mesh.material.clone();
    mat.name='Workshop-'+key;
    mat.setValues({color,roughness,metalness});
    if(key==='glass') mat.opacity=.32;
    if(key==='ice') {
      mat.emissive.setHex(0xe1f3ff);
      mat.emissiveIntensity=1.65;
    }
    mesh.material=mat;
  }
  return hall;
}
