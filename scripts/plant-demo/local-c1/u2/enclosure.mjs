// SMT-U2. Local Y is vertical, +Z is the operator side, and the belt surface is at 990 mm.
import { T, box, cyl, graphic, group, flush, move, spin, front, side, top, PI } from '../../geometry.mjs';

const signs=[-1,1];
function part(p,name,label,x=0,y=0,z=0,data={}) {
  return group(p,p.name+'_'+name,x,y,z,{label,...data});
}

// Rear hardware is recessed into the original door thickness. In particular the
// handles and hinge barrels stay inside the aisle envelope at local -Z.
const rear=[0,PI,0];
function cabinetBack(g,x,pitch,z,j) {
  const hand=j%2 ? -1 : 1;
  box(g,'dark',x,.509,z+.023,pitch-.017,.568,.019);
  box(g,'black',x+hand*pitch*.311,.645,z+.011,.062,.151,.006);
  box(g,'alloy',x+hand*pitch*.311,.642,z+.006,.014,.101,.006);
  for(const s of signs) {
    const hinge=x-hand*(pitch/2-.033);
    box(g,'alloy',hinge,.505+s*.174,z+.009,.031,.073,.009);
    cyl(g,'steel',x+hand*(pitch/2-.048),.502+s*.236,z+.009,.009,.01,front,6);
  }
  const vent=x-hand*.046;
  if(j%2) graphic(g,10,vent,.437,z+.012,.334,.137,rear);
  else for(let k=0;k<6;k++) box(g,'rubber',vent,.345+k*.025,z+.009,.321,.012,.009);
}

function accessDoors(c,w,z,y0,y1,kind) {
  const g=part(c,'access','后侧分区检修门与散热格栅');
  const oven=kind==='heat', windowed=kind==='rack';
  const n=oven?6:2, pitch=w/n, h=y1-y0, y=(y0+y1)/2;
  if(!windowed) box(g,'rubber',0,y,z+.057,w,h,.032);
  for(let j=0;j<n;j++) {
    const x=(j-(n-1)/2)*pitch, width=pitch-.019, hand=j%2 ? -1 : 1;
    const color=oven?'ivory':'alloy';
    if(windowed) {
      // Narrow inspection slots reveal the stacked boards through smoked glazing.
      for(const s of signs) {
        box(g,'ivory',x+s*(width+.155)/4,y,z+.029,(width-.155)/2,h-.024,.026);
        box(g,'ivory',x,y+s*(h/2-.109),z+.029,.155,.194,.026);
        box(g,'dark',x+s*.078,y,z+.019,.019,h-.385,.027);
      }
      box(g,'shade',x,y,z+.031,.153,h-.41,.01);
    } else {
      box(g,color,x,y,z+.029,width,h-.032,.026,.006);
      const vent=x-hand*.035, level=y-.093;
      if(oven) {
        box(g,'dark',vent,level,z+.013,.403,.156,.006);
        for(let k=-2;k<=2;k++) box(g,'rubber',vent,level+k*.026,z+.007,.368,.013,.008);
      } else {
        graphic(g,10,vent,y-.272,z+.014,.372,.138,rear);
        for(let k=-3;k<=3;k++) box(g,'dark',vent,y+.252+k*.022,z+.012,.303,.011,.009);
      }
    }
    const handle=x+hand*(width/2-.061);
    box(g,'black',handle,y,z+.012,.058,.187,.008,.003);
    box(g,'steel',handle,y,z+.005,.017,.119,.007);
    for(const d of signs) {
      const edge=x-hand*(width/2-.016);
      box(g,'dark',edge,y+d*h*.29,z+.012,.032,.079,.011);
      cyl(g,'steel',edge-hand*.009,y+d*h*.29,z+.008,.007,.066,[],8);
      for(const s of signs) cyl(g,'dark',x+s*(width/2-.043),y+d*(h/2-.052),z+.012,.009,.01,front,6);
    }
    if(oven) box(g,'yellow',x,y0+.053,z+.012,width-.094,.016,.009);
    if(!oven||j===0||j===5) graphic(g,11,x,windowed?y1-.104:y+.107,z+.014,.151,.073,rear);
    else box(g,'dark',x,y+.139,z+.012,.168,.027,.008);
  }
}

function foundation(p,w,d,count) {
  const g=part(p,'base','分体式机座与调平支脚');
  const pitch=(w-.04)/count;
  for(let k=0;k<=count;k++) {
    const x=(k-count/2)*(w-.24)/count;
    for(const s of signs) {
      cyl(g,'rubber',x,.021,s*(d/2-.13),.072,.042);
      cyl(g,'steel',x,.079,s*(d/2-.13),.024,.074,[],10);
      cyl(g,'alloy',x,.078,s*(d/2-.13),.046,.026,[],6);
    }
  }
  box(g,'rubber',0,.168,0,w-.136,.118,d-.138,.016);
  box(g,'black',0,.51,0,w-.046,.61,d-.065,.016);
  for(let j=0;j<count;j++) {
    const x=(j-(count-1)/2)*pitch;
    box(g,'dark',x,.51,d/2-.013,pitch-.011,.578,.042,.008);
    box(g,'rubber',x,.697,d/2+.012,.145,.032,.012,.004);
    box(g,'alloy',x,.705,d/2+.022,.133,.009,.012);
    for(const s of signs) cyl(g,'alloy',x+s*(pitch/2-.044),.746,d/2+.013,.01,.011,front,8);
    cabinetBack(g,x,pitch,-d/2,j);
    if(j%2===0) graphic(g,10,x,.39,d/2+.009,.39,.119);
    else for(let r=0;r<6;r++) box(g,'rubber',x,.317+r*.022,d/2+.011,.325,.009,.009);
  }
  for(const s of signs) {
    box(g,'dark',s*(w/2-.017),.507,0,.034,.584,d-.021,.012);
    graphic(g,10,s*(w/2+.0005),.434,0,.491,.156,[0,s*PI/2,0]);
  }
  box(g,'alloy',0,.833,0,w,.066,d,.009);
  box(g,'rubber',0,.875,0,w-.017,.018,d-.014);
  box(g,'yellow',0,.809,d/2-.003,w-.089,.018,.01);
}

function conveyor(p,width) {
  const rail=part(p,'rails','双轨同步带输送机');
  for(const s of signs) {
    const z=s*.185;
    box(rail,'steel',0,.93,z,width,.077,.048);
    box(rail,'rubber',0,.979,z,width,.022,.032);
    box(rail,'dark',0,.936,s*.21,width,.032,.008);
    for(let k=-width/2+.087;k<width/2-.035;k+=.189) {
      cyl(rail,'alloy',k,.936,s*.218,.023,.009,front,10);
      cyl(rail,'black',k,.936,s*.226,.008,.007,front,6);
      box(rail,'alloy',k,.889,z,.043,.01,.062);
    }
  }
}

function indicator(p,x,h,z) {
  const mount=part(p,'beacon','信号灯支架',x,h,z);
  cyl(mount,'rubber',0,.017,0,.059,.034);
  cyl(mount,'steel',0,.097,0,.016,.128);
  const lights=part(p,'lights','三色状态指示灯',x,h,z,{tower:true});
  for(const [k,key] of ['mint','yellow','red'].entries()) {
    cyl(lights,key,0,.199+k*.077,0,.042,.067);
    cyl(mount,'black',0,.161+k*.077,0,.044,.011);
  }
  cyl(mount,'dark',0,.394,0,.044,.018);
}

function consolePanel(p,x,y,z) {
  const h=part(p,'hmi','操作终端与急停按钮',x,y,z);
  cyl(h,'alloy',0,0,-.095,.029,.145,front);
  box(h,'rubber',0,0,0,.357,.306,.052,.015);
  box(h,'black',0,.032,.03,.333,.211,.009);
  graphic(h,9,0,.032,.035,.319,.197);
  box(h,'alloy',0,-.109,.028,.333,.059,.009);
  for(const [i,m] of ['mint','black','yellow'].entries()) {
    cyl(h,'rubber',-.129+i*.058,-.109,.038,.021,.011,front);
    cyl(h,m,-.129+i*.058,-.109,.049,.015,.012,front);
  }
  cyl(h,'yellow',.119,-.109,.041,.036,.018,front);
  cyl(h,'red',.119,-.109,.065,.025,.032,front);
  cyl(h,'red',.119,-.109,.084,.031,.021,front);
}

function plate(c,i,x,y,z) {
  box(c,'rubber',x,y,z,.497,.117,.009,.004);
  graphic(c,i,x,y,z+.005,.477,.106);
}

// A sheared profile would distort the sheet thickness. Cut both cheeks from the
// same YZ polygon and place flat panels between its successive bend lines.
function cheek(c,w,profile) {
  const shape=new T.Shape(profile.map(([y,z])=>new T.Vector2(-z,y)));
  const geometry=new T.ExtrudeGeometry(shape,{depth:.045,bevelEnabled:false}).rotateY(PI/2);
  const material=c.children.find(n=>n.material?.name==='ivory').material;
  for(const s of signs) {
    const panel=new T.Mesh(geometry,material);
    panel.position.x=s*w/2-(s>0 ? .045 : 0);
    panel.name=c.name+(s>0?'_right':'_left');
    c.add(panel);
  }
}

function fold(c,mat,x,w,a,b,thickness) {
  const dy=b[0]-a[0], dz=b[1]-a[1];
  box(c,mat,x,(a[0]+b[0])/2,(a[1]+b[1])/2,w,Math.hypot(dy,dz),thickness,0,[Math.atan2(dz,dy),0,0]);
}

function magazine(p,c,w,d,i) {
  const dir=p.name==='loader'?1:-1;
  const post=w/2-.051, frontZ=d/2-.053;
  const h=dir>0?2.292:2.145;
  box(c,'ivory',0,h-.081,0,w,.162,d,.014);
  box(c,'rubber',0,h-.183,0,w-.011,.041,d-.029);
  box(c,'yellow',0,h-.151,d/2+.002,w-.09,.012,.006);
  plate(c,i,-dir*.282,h-.075,d/2+.005);
  for(const s of signs) {
    for(const f of signs) {
      box(c,'alloy',s*post,(h+.706)/2,f*frontZ,.102,h-1.062,.106,.009);
      box(c,'rubber',s*post,(h+.706)/2,f*(frontZ+.054),.033,h-1.082,.006);
    }
    box(c,'shade',s*(post+.043),(h+.925)/2,0,.012,h-1.34,d-.223);
    box(c,'yellow',s*post,1.24,d/2+.005,.097,.124,.011);
  }
  accessDoors(c,w-.204,-d/2,.884,h-.205,'rack');
  box(c,'ivory',0,.959,d/2-.041,w-.198,.15,.076,.01);
  graphic(c,12,0,.962,d/2,.632,.038);
  const guides=part(p,'guides','料箱直线导轨');
  const lift=part(p,'lift',dir>0?'上板料箱升降架':'成品料箱升降架');
  const layers=dir>0?14:11;
  for(const s of signs) {
    const x=s*.383;
    cyl(lift,'dark',x,1.446,-.334,.051,.138);
    box(lift,'alloy',x,1.446,-.283,.09,.115,.064);
    cyl(guides,'steel',x,(h+.681)/2,-.334,.025,h-1.087);
    for(const y of [.905,h-.226]) cyl(guides,'dark',x,y,-.334,.045,.045);
    for(const z of [-.227,.227]) box(lift,'dark',x,1.087+layers*.031,z,.051,layers*.062,.044);
  }
  for(let j=0;j<layers;j++) {
    const y=1.121+j*.062;
    for(const s of signs) {
      box(lift,'steel',0,y-.014,s*.19,.786,.019,.059);
      box(lift,'yellow',s*.385,y-.014,.251,.048,.016,.008);
    }
    if(dir>0?j!==3:j<7) {
      box(lift,'jade',0,y,0,.454,.016,.36);
      box(lift,'brass',0,y,.181,.241,.009,.004);
    }
  }
  const cap=1.097+layers*.062;
  box(lift,'alloy',0,cap,0,.822,.035,.502);
  for(const s of signs) box(lift,'rubber',s*.34,cap+.025,0,.067,.016,.433);
  move(lift,'y',[[0,0],[.13,0],[.27,-.062],[.68,-.062],[.85,0],[1,0]]);
  const ram=part(p,'pusher','料箱推板滑台',-dir*.507,1.019,0);
  box(ram,'yellow',0,0,0,.042,.051,.318);
  for(const s of signs) cyl(ram,'steel',-dir*.072,0,s*.111,.009,.113,side);
  move(ram,'x',[[0,0],[.29,0],[.55,dir*.238],[.68,0],[1,0]]);
  box(c,'dark',dir*(w/2-.131),1.39,d/2-.019,.19,.064,.059);
  graphic(c,11,-dir*.443,.959,d/2,.137,.065);
  consolePanel(p,dir*(w/2-.198),1.39,d/2+.143);
  indicator(p,dir*(w/2-.124),h,-d/2+.113);
}

// The SPI has a steep, narrow visor. The AOI's longer brow carries the optical hood.
function enclosure(p,c,w,d,i) {
  const printing=p.name==='printer', spi=p.name==='spi';
  const z=d/2, h=printing?1.94:spi?1.79:2.052;
  const sill=printing?1.163:spi?1.132:1.282;
  const nose=printing ? .269 : spi ? .129 : .372;
  const profile=[[1.086,-z],[1.086,z-.021],[sill,z-.021],[h-.213,z-nose],[h,z-nose],[h,-z]];
  const [,,a,b]=profile;
  for(const s of signs) {
    for(const f of signs) box(c,'dark',s*(w/2-.042),.99,f*(z-.094),.083,.213,.145);
    fold(c,'rubber',s*(w/2-.083),.079,a,b,.047);
  }
  accessDoors(c,w-.09,-z,.884,h-.078,'optics');
  box(c,'ivory',0,h-.039,-nose/2,w-.09,.078,d-nose,.011);
  box(c,'ivory',0,h-.107,z-nose-.04,w-.09,.213,.08,.012);
  box(c,'rubber',0,h-.207,z-nose,w-.106,.037,.039);
  box(c,'yellow',0,h-.18,z-nose+.004,w-.111,.019,.013);
  plate(c,i,-w/2+.372,h-.084,z-nose+.005);
  box(c,'alloy',0,(sill+.884)/2,z-.061,w-.09,sill-.884,.121,.012);
  box(c,'rubber',0,sill-.007,z-.004,w-.126,.031,.027);
  fold(c,'shade',0,w-.238,a,b,.014);
  if(printing) fold(c,'black',0,.029,a,b,.034);
  if(spi) {
    box(c,'dark',0,h+.029,-.164,w*.624,.058,.386,.018);
    graphic(c,10,0,h+.059,-.164,.579,.234,top);
  } else {
    for(const s of signs) {
      box(c,'alloy',s*(w/2-.163),h+.02,-nose/2,.115,.04,d-nose-.142,.009);
      for(let k=-3;k<=3;k++) box(c,'dark',s*(w/2-.163),h+.042,-nose/2+k*.05,.075,.006,.017);
    }
  }
  for(const x of [-.193,.1]) box(c,'black',x,sill+.049,z+.018,.026,.027,.106);
  box(c,'dark',-.046,sill+.049,z+.074,.343,.035,.032,.007);
  graphic(c,11,-w/2+.205,1.008,z+.001,.171,.078);
  box(c,'dark',w/2-.155,sill+.068,z-.029,.193,.062,.063);
  consolePanel(p,w/2-.216,sill+.068,z+.109);
  indicator(p,w/2-.298,h,-z+.112);
  return profile;
}

function printing(p) {
  const screen=part(p,'stencil','钢网张紧框');
  for(const s of signs) {
    box(screen,'dark',s*.416,1.075,0,.061,.054,.721);
    box(screen,'steel',0,1.075,s*.327,.782,.054,.051);
    cyl(screen,'steel',0,1.377,s*.399,.019,1.494,side);
    for(const u of signs) box(screen,'alloy',s*.691,1.158,u*.399,.053,.548,.073);
  }
  box(screen,'shade',0,1.08,0,.773,.007,.604);
  const squeegee=part(p,'squeegee','锡膏印刷双刮刀',0,1.377,0);
  box(squeegee,'dark',0,0,0,.186,.098,.872,.008);
  for(const s of signs) {
    box(squeegee,'steel',s*.051,-.161,0,.028,.23,.482,0,[0,0,-s*.142]);
    box(squeegee,'rubber',s*.035,-.281,0,.026,.02,.485);
    cyl(squeegee,'alloy',0,.102,s*.164,.041,.106);
    cyl(squeegee,'yellow',0,.166,s*.164,.024,.022,[],6);
    for(const d of signs) cyl(squeegee,'steel',d*.105,0,s*.399,.032,.024,side);
  }
  move(squeegee,'x',[[0,-.285],[.19,-.285],[.61,.285],[.75,.285],[1,-.285]]);
  const table=part(p,'table','印刷对位升降台');
  box(table,'alloy',0,.949,0,.456,.069,.29);
  for(const s of signs) cyl(table,'dark',s*.163,.889,0,.043,.061);
  move(table,'y',[[0,0],[.12,0],[.19,.007],[.76,.007],[.84,0],[1,0]]);
}

function inspect(p,w) {
  const spi=p.name==='spi';
  const g=part(p,'gantry','直线导向机构');
  const height=spi?1.463:1.585;
  for(const s of signs) {
    cyl(g,'steel',0,height,s*.321,.02,w-.136,side);
    for(const d of signs) box(g,'dark',d*(w/2-.109),(height+.928)/2,s*.321,.071,height-.84,.084);
  }
  const bridge=part(p,'bridge','扫描横梁',0,height,0);
  box(bridge,'alloy',0,0,0,.163,.083,.77,.007);
  for(const s of signs) {
    box(bridge,'rubber',s*.054,.045,0,.016,.013,.687);
    box(bridge,'yellow',0,0,s*.379,.133,.061,.029);
  }
  const cam=part(bridge,'camera',spi?'锡膏轮廓投影头':'多角度焊点检测相机');
  box(cam,'rubber',0,-.1,0,.183,.158,.156,.011);
  for(let k=0;k<4;k++) box(cam,'alloy',0,-.074-k*.021,.082,.125,.007,.009);
  for(const [mat,y,r,h] of [['alloy',-.196,.066,.036],['black',-.24,.056,.052],
    ['yellow',-.272,.053,.014],['black',-.284,.044,.013]]) cyl(cam,mat,0,y,0,r,h);
  if(spi) {
    for(const s of signs) {
      box(cam,'dark',s*.118,-.144,0,.083,.172,.122,.008,[0,0,-s*.29]);
      box(cam,'ice',s*.092,-.23,0,.058,.012,.095,0,[0,0,-s*.29]);
    }
    box(cam,'laser',0,1.051-height,0,.006,.002,.19);
  } else {
    for(let k=0;k<6;k++) {
      const a=k*PI/3,x=.143*Math.cos(a),z=-.143*Math.sin(a);
      box(cam,'steel',x*.72,-.127,z*.72,.137,.047,.056,0,[0,a,0]);
      cyl(cam,'dark',x,-.199,z,.039,.128);
      cyl(cam,k%2?'mint':'lamp',x,-.269,z,.035,.013);
      cyl(cam,'black',x,-.28,z,.024,.009);
    }
  }
  move(bridge,'x',[[0,-.211],[.12,-.211],[.42,.211],[.53,.211],[.83,-.211],[1,-.211]],2);
  move(cam,'z',[[0,-.106],[.4,-.106],[.52,.106],[.84,.106],[1,-.106]]);
}

function furnace(p,c,w,d,i) {
  const z=d/2, pitch=(w-.09)/6;
  const profile=[[1.09,-z],[1.09,z],[1.238,z],[1.628,.316],[1.628,-z]];
  const chamber=part(p,'tunnel','六段温区加热与冷却风道');
  const bank=part(p,'fanbank','可开启上风道与循环风机组件');
  accessDoors(c,w-.09,-z,.887,1.543,'heat');
  box(c,'dark',0,.985,z-.048,w-.091,.202,.088);
  for(let j=0;j<6;j++) {
    const x=(j-2.5)*pitch;
    box(c,'ivory',x,1.161,z-.047,pitch-.009,.152,.093,.009);
    fold(c,'ivory',x,pitch-.009,profile[2],profile[3],.043);
    fold(c,'dark',x,pitch-.064,[1.318,z-.055],[1.529,.469],.011);
    if(j===1||j===4) graphic(c,11,x,1.419,.606,.183,.084,[-Math.atan2(z-.316,.39),0,0]);
    box(c,'ivory',x,1.586,(.316-z)/2,pitch-.009,.083,z+.318,.01);
    box(c,'yellow',x,1.099,z+.002,pitch-.011,.019,.008);
    box(c,'black',x,1.189,z+.025,.277,.027,.048);
    for(const s of signs) box(c,'rubber',x+s*.127,1.189,z+.012,.021,.028,.033);
    for(const s of signs) {
      const color=j===5?'ice':j<2?'lamp':'heat';
      cyl(chamber,'steel',x,.953,s*.392,.034,pitch-.054,side);
      cyl(chamber,color,x,1.142,s*.362,.026,pitch-.054,side);
      for(let k=0;k<3;k++) cyl(k<2?bank:chamber,color,x,1.222,s*(.064+k*.113),.014,pitch-.054,side,10);
      box(chamber,'alloy',x-pitch/2+.021,1.081,s*.372,.036,.39,.139);
    }
    // Preserve rotor target names while making the upper plenum independently removable.
    cyl(bank,'dark',x,1.635,.023,.247,.026,[],32);
    cyl(bank,'rubber',x,1.655,.023,.221,.016,[],32);
    box(bank,'dark',x,1.282,0,pitch-.044,.074,.832,.014);
    cyl(bank,'alloy',x,1.39,.023,.106,.142);
    cyl(bank,'steel',x,1.535,.023,.045,.15);
    const fan=group(bank,'reflow_fan'+j,x,1.683,.023,{utility:true,label:'温区循环风机 '+(j+1)});
    cyl(fan,'steel',0,0,0,.056,.039);
    for(let k=0;k<9;k++) {
      const angle=k*2*PI/9;
      box(fan,'alloy',.131*Math.cos(angle),0,-.131*Math.sin(angle),.158,.009,.057,0,[.313,angle,0]);
    }
    spin(fan,[0,1,0],12);
    for(let k=-5;k<=5;k++) {
      const offset=.043*k, span=2*Math.sqrt(.234**2-offset**2);
      cyl(c,'dark',x,1.723,.023+offset,.005,span,side,8);
    }
    for(let k=0;k<24;k++) {
      const a=k*PI/12;
      box(c,'dark',x+.234*Math.cos(a),1.723,.023-.234*Math.sin(a),.013,.017,.063,0,[0,a,0]);
    }
    for(const s of signs) box(c,'dark',x+s*.229,1.683,.023,.023,.093,.037);
  }
  for(const s of signs) {
    const x=s*1.326;
    box(c,'alloy',x,1.692,-.468,.472,.131,.415,.019);
    cyl(c,'steel',x,1.951,-.468,.131,.398,[],24);
    for(const h of [1.772,2.06,2.122]) cyl(c,'dark',x,h,-.468,.151,.024,[],24);
    box(c,'alloy',x,2.213,-.665,.282,.208,.683,.056);
    box(c,'rubber',x,2.213,-1.012,.301,.232,.034,.016);
    graphic(c,10,x,2.213,-1.031,.258,.162,[0,PI,0]);
  }
  plate(c,i,0,.993,z+.002);
  consolePanel(p,-w/2+.28,1.165,z+.155);
  indicator(p,w/2-.181,1.628,-.451);
  return profile;
}

export function addMachine(p,id,w,i) {
  const width=w-.09;
  const depth={loader:1.063,printer:1.456,spi:1.167,reflow:1.542,aoi:1.394,unloader:1.063}[id];
  if(!depth||p.name!==id) throw Error('Invalid U2 station '+id);
  foundation(p,width,depth,id==='reflow'?6:2);
  conveyor(p,w);
  const c=part(p,'cover','安全防护罩',0,0,0,{cover:true});
  let profile;
  if(id==='loader'||id==='unloader') magazine(p,c,width,depth,i);
  else if(id==='reflow') profile=furnace(p,c,width,depth,i);
  else {
    profile=enclosure(p,c,width,depth,i);
    if(id==='printer') printing(p);
    else inspect(p,width);
  }
  flush();
  if(profile) cheek(c,width,profile);
}
