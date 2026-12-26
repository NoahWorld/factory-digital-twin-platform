// Transverse ball-screw shuttle. Local X is the direction of travel onto the belt.
import { T,scene,group,box,cyl,flush,graphic,front,side,top,PI } from '../../geometry.mjs';

const signs=[-1,1], outside=[0,PI/2,0], travel=1.68;
const bolt=(p,x,y,z,r=.008)=>cyl(p,'rubber',x,y,z,r,.005,[],6);

function chassis(p) {
  box(p,'dark',0,.355,0,1.01,.46,5.214,.028);
  box(p,'rubber',0,.16,0,1.043,.104,5.26,.016);
  box(p,'alloy',0,.589,0,1.046,.068,5.277);
  box(p,'dark',0,.627,0,1.04,.019,5.274);
  for(const s of signs) {
    for(const z of [-2.422,-.84,.84,2.422]) {
      cyl(p,'rubber',s*.419,.021,z,.073,.042);
      cyl(p,'alloy',s*.419,.048,z,.056,.013);
      cyl(p,'steel',s*.419,.087,z,.017,.077);
      cyl(p,'dark',s*.419,.073,z,.032,.022,[],6);
    }
    // Front and rear service panels. Keep their identical seams off the travel rails.
    box(p,'ivory',0,.38,s*2.618,.988,.33,.041,.012);
    if(s<0) graphic(p,10,-.219,.347,-2.64,.377,.128,[0,PI,0]);
    else graphic(p,10,-.36,.348,2.64,.192,.082);
    box(p,'rubber',.309,.46,s*2.644,.146,.029,.011);
    for(const z of [-1.95,-.65,.65,1.95]) {
      box(p,'ivory',s*.516,.38,z,.043,.332,1.278,.013);
      box(p,'alloy',s*.538,.507,z,.008,.012,1.248);
      for(const a of signs) {
        cyl(p,'dark',s*.541,.459,z+a*.552,.014,.01,side,10);
        box(p,'steel',s*.547,.459,z+a*.552,.004,.012,.003);
      }
      if(s>0) {
        box(p,'rubber',.541,.444,z,.01,.036,.165,.004);
        box(p,'steel',.546,.45,z,.007,.009,.13);
        if(z<0) graphic(p,10,.54,.32,z,.393,.109,outside);
      }
    }
    // Stacked T-slot beams with inset elastomer strips.
    box(p,'steel',s*.478,.684,0,.084,.101,5.228);
    for(const y of [.661,.706]) box(p,'rubber',s*.521,y,0,.005,.008,5.217);
    box(p,'rubber',s*.478,.736,0,.012,.004,5.202);
    for(const z of [-2.56,-1.13,0,1.13,2.56]) {
      box(p,'alloy',s*.478,.746,z,.084,.019,.096);
      for(const d of signs) bolt(p,s*.478,.757,z+d*.029);
    }
  }
}

function linearAxis(p) {
  for(const s of signs) {
    const x=s*.232;
    box(p,'dark',x,.67,0,.134,.068,4.409);
    box(p,'alloy',x,.719,0,.087,.034,4.34);
    box(p,'rubber',x,.743,0,.032,.016,4.34);
    box(p,'steel',x,.757,0,.048,.017,4.34);
    for(let i=-15;i<=15;i++) bolt(p,x,.7652,i*.137,.0055);
    for(const end of signs) {
      box(p,'dark',x,.776,end*2.05,.101,.076,.077);
      cyl(p,'steel',x,.786,end*1.996,.015,.061,front);
      cyl(p,'rubber',x,.786,end*1.962,.019,.029,front);
      box(p,'yellow',x,.818,end*2.05,.088,.009,.056);
    }
    box(p,'alloy',0,.705,s*2.072,.146,.137,.091,.009);
    cyl(p,'dark',0,.725,s*2.021,.051,.025,front);
    cyl(p,'steel',0,.725,s*2.003,.035,.015,front);
    for(const a of signs) bolt(p,a*.052,.775,s*2.072);
  }
  cyl(p,'steel',0,.725,0,.022,4.016,front,24);
  // Motor coupling, heat sink, encoder cap and two plug housings.
  cyl(p,'rubber',0,.725,-2.184,.046,.145,front);
  for(let i=0;i<5;i++) cyl(p,'alloy',0,.725,-2.134-i*.023,.048,.01,front);
  box(p,'alloy',0,.724,-2.266,.188,.177,.046,.007);
  box(p,'dark',0,.735,-2.411,.148,.144,.261,.012);
  for(let i=-3;i<=3;i++) {
    box(p,'rubber',i*.018,.811,-2.412,.009,.012,.204);
    for(const s of signs) box(p,'rubber',s*.077,.735+i*.018,-2.412,.009,.009,.204);
  }
  cyl(p,'dark',0,.735,-2.557,.067,.058,front);
  for(const z of [-2.469,-2.376]) {
    cyl(p,'steel',.093,.746,z,.023,.048,side,8);
    cyl(p,'rubber',.134,.746,z,.017,.042,side);
  }
  // Segmented cable guide and fixed supply channel alongside the guideway.
  box(p,'alloy',.371,.65,0,.106,.032,4.628);
  box(p,'rubber',.371,.692,0,.081,.055,4.39);
  for(let i=-33;i<=33;i++) {
    const z=i*.065;
    box(p,'dark',.371,.72,z,.093,.028,.056);
    for(const s of signs) box(p,'alloy',.371+s*.035,.736,z,.014,.005,.034);
  }
  for(const [i,mat] of ['rubber','yellow','rubber'].entries()) {
    cyl(p,mat,-.324-i*.027,.669,0,.011,4.944,front,10);
  }
  for(let i=-6;i<=6;i++) box(p,'alloy',-.351,.663,i*.386,.103,.055,.027);
}

// Helical root of a high-lead screw, as a single indexed strip.
function thread(p) {
  const xyz=[],uv=[],indices=[], steps=125*16;
  for(let n=0;n<=steps;n++) {
    const a=n*PI/8,z=-1.99+3.98*n/steps;
    for(const dz of [-.003,.003]) xyz.push(.0229*Math.cos(a),.725+.0229*Math.sin(a),z+dz);
    uv.push(n/16,0,n/16,1);
    const i=n*2;
    if(n) indices.push(i-2,i,i+1,i-2,i+1,i-1);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh=new T.Mesh(geo,p.getObjectByName('transfer-dark').material);
  mesh.name='transfer_screwThread';
  p.add(mesh);
}

function carriage(sled) {
  box(sled,'dark',0,.769,0,.112,.121,.18,.009);
  cyl(sled,'alloy',0,.725,0,.049,.219,front);
  for (const s of signs) for (const d of signs) {
    box(sled,'dark',s*.232,.796,d*.142,.102,.055,.118);
    box(sled,'alloy',s*.232,.782,d*.142,.108,.019,.091);
    bolt(sled,s*.232,.854,d*.142,.011);
  }
  box(sled,'alloy',-.102,.836,0,.879,.032,.505,.009);
  box(sled,'dark',-.086,.865,0,.833,.029,.446);
  for (const s of signs) {
    const z=s*.185;
    box(sled,'steel',-.128,.925,z,.844,.094,.059);
    box(sled,'rubber',-.128,.981,z,.844,.018,.031);
    box(sled,'dark',-.128,.968,s*.211,.844,.082,.017);
    box(sled,'steel',-.128,1.008,s*.211,.844,.008,.017);
    for (const x of [-.513,-.327,-.12,.084,.254]) {
      cyl(sled,'alloy',x,.961,s*.223,.025,.015,front,12);
      cyl(sled,'rubber',x,.961,s*.234,.011,.009,front,8);
    }
    // Opposed photoelectric sensors sit outside the board edge.
    for(const x of [-.374,.162]) {
      box(sled,'alloy',x,.935,s*.254,.041,.155,.024);
      box(sled,'dark',x,1.006,s*.244,.063,.063,.048,.006);
      cyl(sled,'black',x,1.003,s*.216,.015,.013,front,12);
      box(sled,'lamp',x,1.038,s*.245,.024,.004,.009);
    }
    box(sled,'dark',.27,.928,s*.111,.081,.126,.058,.006);
    box(sled,'yellow',.256,1.006,s*.111,.03,.041,.047,.004);
    box(sled,'rubber',.237,1.004,s*.111,.009,.037,.037);
    bolt(sled,.263,1.028,s*.111);
  }
  // Reversible conveyor drive and cross shaft below the upper belt.
  cyl(sled,'steel',-.469,.932,0,.018,.416,front);
  cyl(sled,'dark',-.393,.924,0,.044,.236,front);
  for (const z of [-.112,-.079,.079,.112]) cyl(sled,'alloy',-.393,.924,z,.047,.011,front);
  box(sled,'dark',-.431,.924,.132,.143,.094,.036,.013);
  box(sled,'steel',-.08,.904,0,.419,.048,.209,.012);
  graphic(sled,11,-.079,.929,0,.148,.071,top);
  box(sled,'dark',.357,.813,0,.093,.092,.117);
  box(sled,'yellow',.364,.86,0,.034,.005,.082);
}

function guards(p) {
  const c=group(p,'transfer_cover',0,0,0,{cover:true,label:'烟灰聚碳酸酯护屏与端部防护网'});
  for (const z of [-2.58,-1.18,0,1.18,2.58]) {
    box(c,'alloy',.494,1.081,z,.071,.694,.061);
    box(c,'rubber',.531,1.081,z,.004,.682,.01);
    box(c,'steel',.5,.778,z,.082,.083,.1);
    cyl(c,'dark',.543,.778,z,.012,.009,side,8);
  }
  for (const y of [.808,1.393]) {
    box(c,'dark',.495,y,0,.07,.064,5.226);
    box(c,'alloy',.532,y,0,.006,.014,5.217);
  }
  for(const s of signs) {
    for(const [z,d] of [[.59,1.13],[1.88,1.35]]) {
      box(c,'shade',.493,1.102,z*s,.008,.544,d);
      for(const a of signs) {
        const u=z*s+a*(d/2-.064);
        box(c,'rubber',.506,1.1,u,.024,.551,.016);
        for(const y of [.872,1.327]) cyl(c,'steel',.521,y,u,.011,.008,side,8);
      }
    }
    box(c,'steel',-.489,1.074,2.58*s,.067,.679,.066);
    for(const y of [.784,1.392]) box(c,'dark',0,y,2.583*s,1.05,.067,.065);
    for(let i=-10;i<=10;i++) box(c,'dark',i*.043,1.082,2.577*s,.005,.576,.006);
    for(let i=-6;i<=6;i++) box(c,'dark',0,1.082+i*.043,2.582*s,.937,.005,.006);
    box(c,'yellow',0,1.419,2.584*s,1.043,.013,.061);
    box(c,'dark',-.48,1.063,2.347*s,.064,.64,.424);
    graphic(c,11,-.3,1.236,2.595*s,.174,.083,[0,s===1?0:PI,0]);
    box(c,'ivory',-.3,1.236,2.587*s,.195,.107,.011);
    for(const z of [1.37,2]) {
      box(c,'yellow',.529,.863,z*s,.022,.081,.042);
      box(c,'dark',.54,.865,z*s,.013,.052,.017);
    }
  }
  box(c,'ivory',.509,1.171,0,.066,.332,.47,.014);
  box(c,'yellow',.543,1.187,0,.008,.069,.464);
  graphic(c,11,.545,1.273,0,.209,.098,outside);
  box(c,'dark',.529,1.148,.795,.029,.212,.39,.012);
  graphic(c,12,.545,1.15,.795,.35,.045,outside);
}

function stationControls(p) {
  const x=.353,z=2.313;
  box(p,'alloy',x,.784,z,.143,.297,.137);
  cyl(p,'dark',x,.937,z,.059,.038);
  cyl(p,'steel',x,1.267,z,.022,.64);
  const lights=group(p,'transfer_lights',0,0,0,{tower:true,label:'三色信号塔'});
  cyl(p,'dark',x,1.579,z,.054,.059);
  for(const [i,m] of ['mint','yellow','red'].entries()) {
    cyl(lights,m,x,1.641+i*.076,z,.049,.063);
    cyl(p,'rubber',x,1.679+i*.076,z,.051,.013);
  }
  box(p,'dark',.293,1.2,2.596,.226,.326,.074,.014);
  box(p,'alloy',.293,1.203,2.631,.207,.3,.009);
  cyl(p,'yellow',.293,1.255,2.637,.062,.009,front);
  cyl(p,'dark',.293,1.255,2.643,.028,.008,front);
  cyl(p,'red',.293,1.255,2.646,.043,.008,front);
  for(const d of signs) cyl(p,d>0?'lamp':'rubber',.293+d*.043,1.123,2.639,.024,.014,front);
  graphic(p,4,0,.38,2.641,.45,.1);
}

export function addTransfer() {
  const root=group(scene,'transfer',3.75,0,0,{station:'transfer',deviceId:'SMT-U2-05',label:'横移接驳'});
  const sled=group(root,'transfer_shuttle',0,0,travel,{label:'横移托架与双向输送带'});
  chassis(root);
  linearAxis(root);
  carriage(sled);
  guards(root);
  stationControls(root);
  flush();
  thread(root);
  const pane=root.getObjectByName('transfer_cover-shade');
  pane.material=pane.material.clone();
  pane.material.setValues({name:'smokedPC',color:0x546067,opacity:.17,roughness:.19,metalness:.11});
  return root;
}
