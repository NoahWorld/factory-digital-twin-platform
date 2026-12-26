// Local demonstration. Coordinates are metres in the original rig's Y-up frames.
import { T, PI, scene, group, box, cyl, front, side, flush } from '../geometry.mjs';
import { stations } from '../../../apps/web/src/plant/line.ts';

const signs = [-1,1];
function assembly(parent,name,label,x=0,y=0,z=0) {
  const root=scene.getObjectByName(parent);
  if (!root) throw Error('Missing SMT rig: '+parent);
  return group(root,name,x,y,z,{label});
}

// Segmenting short runs keeps hoses in the same material batches as their fittings.
const up = new T.Vector3(0,1,0);
function hose(p,mat,r,points,segments=12) {
  const curve=new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v)));
  const path=curve.getPoints(segments);
  for (let i=1;i<path.length;i++) {
    const a=path[i-1], b=path[i], delta=b.clone().sub(a);
    const length=delta.length(), mid=a.clone().lerp(b,.5);
    const q=new T.Quaternion().setFromUnitVectors(up,delta.normalize());
    const rot=new T.Euler().setFromQuaternion(q);
    cyl(p,mat,mid.x,mid.y,mid.z,r,length+r*.44,[rot.x,rot.y,rot.z],8);
  }
}

function gantry(i,s) {
  const p=assembly('placer_bridge'+i,'placer_drive'+i,'贴装横梁同步带与伺服电机 '+(i+1));
  // The two pulleys and motor travel with the bridge. The slide travels with the head.
  for(const d of signs) {
    const z=d*.452;
    cyl(p,'alloy',0,.069,z,.055,.013);
    cyl(p,'rubber',0,.091,z,.046,.031);
    cyl(p,'steel',0,.11,z,.041,.008);
    cyl(p,'dark',0,.119,z,.017,.01,[],6);
    box(p,'rubber',d*.043,.091,0,.006,.03,.904);
    box(p,'steel',d*.077,.07,0,.02,.015,1.092);
    for(let k=-8;k<=8;k++) cyl(p,'dark',d*.077,.079,k*.065,.004,.004,[],6);
    // End bearings slide along the machine's X rails.
    for (const edge of signs) {
      cyl(p,'alloy',edge*.11,.037,d*.492,.038,.028,side);
      cyl(p,'dark',edge*.128,.037,d*.492,.031,.008,side);
    }
  }
  box(p,'dark',0,.134,-.452,.091,.04,.091,.006);
  box(p,'alloy',0,.185,-.452,.082,.062,.082,.006);
  for(let k=0;k<4;k++) box(p,'dark',0,.165+k*.013,-.452,.091,.005,.09);
  cyl(p,'dark',0,.225,-.452,.039,.02);
  box(p,'blue',s*.056,.185,-.452,.03,.039,.045);
  hose(p,'rubber',.008,[[s*.068,.187,-.452],[s*.103,.182,-.452],[s*.114,.12,-.5],[s*.077,.076,-.526]],8);
}

function head(i,s) {
  const parent='placer_head'+i;
  const p=assembly(parent,'placer_pneumatics'+i,'五路真空阀组与气管 '+(i+1));
  const chuck=assembly('placer_nozzles'+i,'placer_collets'+i,'五联吸嘴锁紧套 '+(i+1));
  for (const y of [.063,-.094]) box(p,'dark',0,y,.096,.237,.034,.046,.005);
  for (let n=-2;n<=2;n++) {
    const x=n*.047;
    for (const y of [.063,-.094]) {
      cyl(p,'brass',x,y,.127,.013,.017,front,6);
      cyl(p,'rubber',x,y,.139,.01,.009,front,10);
    }
    hose(p,n===0?'yellow':'blue',.0065,[[x,.063,.142],[x,.061,.162],
      [x,.034,.18],[x,-.061,.18],[x,-.093,.162],[x,-.094,.142]],10);
    cyl(chuck,'dark',x,-.164,0,.021,.027,[],12);
    cyl(chuck,'blue',x,-.18,0,.019,.006,[],12);
    cyl(chuck,'brass',x,-.19,0,.018,.012,[],6);
  }
  const cam=assembly(parent,'placer_vision'+i,'贴装头基准点相机与随动线束 '+(i+1));
  const x=s*.184;
  box(cam,'alloy',s*.149,.018,0,.053,.075,.071);
  box(cam,'dark',x,-.009,0,.085,.132,.093,.008);
  for (let j=0;j<4;j++) box(cam,'alloy',x,.02-j*.012,.048,.065,.005,.005);
  for (const [mat,y,r,h] of [['steel',-.083,.041,.016],['rubber',-.112,.033,.043],
    ['steel',-.14,.04,.014],['ice',-.15,.038,.006],['black',-.154,.026,.005]]) {
    cyl(cam,mat,x,y,0,r,h);
  }
  // A carriage above the outer linear guide closes the cable loop on the same moving axis.
  box(cam,'alloy',s*.104,.282,0,.085,.029,.108,.004);
  box(cam,'blue',s*.111,.306,0,.064,.021,.092);
  for (const d of signs) {
    const z=d*.021;
    cyl(cam,'steel',x,.067,z,.014,.021);
    cyl(cam,'steel',s*.114,.325,z,.013,.017);
    hose(cam,d>0?'rubber':'blue',.009,[[x,.077,z],[s*.203,.127,z],[s*.217,.207,z],
      [s*.21,.321,z],[s*.17,.365,z],[s*.127,.36,z],[s*.114,.332,z]],16);
  }
}

function feeders(i,s) {
  const bank=s*.562;
  const p=assembly('placer','placer_feeders'+i,'载带步进供料器组 '+(i+1),bank);
  const hubs=assembly('placer_reels'+i,'placer_hubs'+i,'料盘锁环与定位销 '+(i+1));
  for(let j=-5;j<=5;j++) {
    const x=j*.089;
    for(const d of signs) {
      cyl(hubs,'dark',x+d*.03,0,0,.052,.006,side,12);
      cyl(hubs,'steel',x+d*.035,0,0,.035,.006,side,8);
      cyl(hubs,'yellow',x+d*.034,.042,0,.006,.004,side,6);
    }
    // Stop before the pick window. Keep the front latch below the hood sill.
    // Leave the existing sill and the enclosed portion of the tape channel intact.
    box(p,'rubber',x,1.023,.58,.032,.004,.196);
    box(p,'rubber',x,1.023,.885,.032,.004,.178);
    for (const z of [.501,.597,.629,.661,.821,.845,.956]) {
      box(p,'alloy',x-.003,1.026,z,.014,.002,.015);
      box(p,'steel',x+.012,1.026,z,.003,.002,.004);
    }
    box(p,'blue',x,1.035,.555,.053,.014,.059);
    cyl(p,'steel',x,1.043,.555,.009,.005,[],6);
    box(p,'dark',x,1.033,.895,.054,.016,.076);
    box(p,j%4?'mint':'lamp',x,1.043,.912,.028,.004,.009);
    for (const d of signs) {
      cyl(p,'alloy',x+d*.032,.986,.943,.025,.009,side,10);
      cyl(p,'dark',x+d*.038,.986,.943,.011,.005,side,8);
    }
    box(p,'steel',x,.97,1.046,.032,.009,.008);
  }
}

function cassette(id) {
  const rack=assembly(id+'_lift',id+'_guides',id==='loader'?'上板料框导向座':'下板料框导向座');
  for (const d of signs) {
    const x=d*.289;
    box(rack,'alloy',x,1.35,.242,.032,.556,.03);
    for(let j=0;j<9;j++) {
      const y=1.102+j*.057;
      box(rack,'dark',x,y,.255,.052,.024,.026);
      cyl(rack,'steel',x,y,.271,.008,.008,front,6);
      box(rack,'blue',x-d*.041,y,.228,.034,.014,.018);
    }
    for(const y of [1.175,1.531]) {
      box(rack,'blue',d*.327,y,-.299,.089,.062,.091);
      cyl(rack,'dark',d*.365,y,-.372,.044,.082);
      cyl(rack,'steel',d*.365,y+.046,-.372,.037,.01);
    }
  }
}

function printer() {
  const p=assembly('printer_squeegee','printer_pressure','刮刀双气缸与调压管路');
  for(const s of signs) {
    const z=s*.18;
    cyl(p,'steel',0,.289,z,.024,.038);
    cyl(p,'alloy',0,.36,z,.049,.104);
    for(const y of [.315,.409]) box(p,'dark',0,y,z,.096,.014,.096);
    cyl(p,'steel',0,.431,z,.03,.029,[],8);
    cyl(p,'brass',0,.454,z,.016,.018,[],6);
    for(const d of signs) cyl(p,'steel',d*.039,.36,z+.039,.005,.102,[],8);
    hose(p,'blue',.008,[[0,.462,z],[0,.49,z],[.031,.51,z-s*.053],
      [.068,.428,z-s*.091],[.062,.316,z-s*.091],[.045,.268,z-s*.091]]);
    // Two end blocks connect the existing squeegee carriage to the fixed guide rods.
    box(p,'alloy',0,.275,s*.335,.12,.076,.076,.008);
    for(const d of signs) cyl(p,'dark',d*.064,.285,s*.335,.029,.009,side);
  }
  for(let k=-3;k<=3;k++) cyl(p,'steel',.021,.045,k*.046,.008,.006,side,6);
}

function optics(id) {
  const spi=id==='spi';
  const p=assembly(id+'_camera',id+'_optics',spi?'锡膏结构光双投影模组':'焊点斜视相机与多色照明');
  for (const d of signs) {
    const x=d*.114;
    box(p,'steel',d*.093,-.093,0,.049,.071,.066);
    box(p,spi?'blue':'dark',x,-.138,0,.064,.124,.088,.007,[0,0,-d*.31]);
    for(const [mat,y,r,h] of [['steel',-.201,.033,.021],['rubber',-.221,.028,.023],
      [spi?'ice':'lamp',-.236,.026,.008],['black',-.242,.018,.006]]) {
      cyl(p,mat,x+d*(y+.138)*Math.tan(.31),y,0,r,h,[0,0,-d*.31]);
    }
    for(let j=0;j<4;j++) box(p,'steel',x,-.114-j*.012,.046,.037,.004,.004);
  }
  for (let k=0;k<16;k++) {
    const a=k*PI/8;
    cyl(p,spi?'ice':k%2?'mint':'lamp',.062*Math.cos(a),-.269,.062*Math.sin(a),.005,.01,[],8);
  }
  for(const y of [-.188,-.211,-.234]) cyl(p,'steel',0,y,0,.069,.006,[],24);
}

function buffer() {
  const p=assembly('buffer_elevator','buffer_trays','缓存层架导槽与限位块');
  for(const d of signs) {
    const x=d*.349;
    box(p,'blue',x,1.211,-.26,.045,.521,.041);
    for(let j=0;j<8;j++) {
      const y=.968+j*.066;
      box(p,'dark',x,y,.262,.054,.022,.043);
      const stop=d*.343;
      box(p,'blue',stop,y,.338,.036,.021,.019);
      cyl(p,'steel',stop,y,.351,.007,.007,front,6);
      box(p,'dark',x,y,-.23,.048,.027,.039);
    }
  }
}

function reflow() {
  const w=stations.find(s=>s.id==='reflow').width-.096;
  const guards=assembly('reflow_cover','reflow_guards','六温区循环风机安全格栅');
  const rails=assembly('reflow','reflow_probes','分区测温探头与支座');
  for(let j=0;j<6;j++) {
    const x=(j+.5)*w/6-w/2;
    for (const d of signs) {
      box(guards,'dark',x+d*.236,1.599,-.05,.025,.084,.038);
      cyl(guards,'steel',x+d*.236,1.65,-.05,.012,.018,[],6);
      box(rails,'steel',x,.964,d*.335,.083,.027,.095);
      cyl(rails,'dark',x,1.005,d*.335,.018,.057,[],8);
      cyl(rails,'brass',x,1.043,d*.335,.009,.032,[],8);
    }
    for(let k=-4;k<=4;k++) {
      const offset=k*.048;
      const length=2*Math.sqrt(.24**2-offset**2);
      cyl(guards,'steel',x,1.64,-.05+offset,.005,length,side,8);
      cyl(guards,'steel',x+offset,1.63,-.05,.005,length,front,8);
    }
    const rim=[];
    for(let k=0;k<=24;k++) rim.push([x+.24*Math.cos(k*PI/12),1.637,-.05+.24*Math.sin(k*PI/12)]);
    hose(guards,'dark',.009,rim,24);
  }
}

function cover(id) {
  const {width}=stations.find(s=>s.id===id);
  const placer=id==='placer';
  const z=placer ? .737 : .6205, h=placer ? 2.005 : 1.891;
  const p=assembly(id+'_cover',id+'_guards','观察窗锁扣与密封条');
  for(const d of signs) {
    const x=d*(width/2-.2);
    box(p,'rubber',x,(h+.913)/2,z,.021,h-1.236,.018);
    for(const y of [1.183,h-.276]) {
      box(p,'alloy',x,y,z+.019,.052,.083,.026,.005);
      for(const a of signs) cyl(p,'dark',x,y+a*.024,z+.037,.008,.01,front,6);
    }
  }
}

export function addDetail() {
  for (const i of [0,1]) {
    const s=signs[i];
    gantry(i,s);
    head(i,s);
    feeders(i,s);
  }
  for (const id of ['loader','unloader']) cassette(id);
  for (const id of ['aoi','spi']) optics(id);
  for (const id of ['printer','aoi','spi','placer']) cover(id);
  printer();
  buffer();
  reflow();
  flush();
}
