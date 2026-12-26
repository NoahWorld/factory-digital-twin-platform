// Single beam pick-and-place module. Origin at the centre of the process conveyor.
import {group,box,cyl,front,side,top,graphic,move,flush,PI} from '../../geometry.mjs';
const pair=[-1,1];
function feeder(p){
  const cart=group(p,'placer_feeders',0,0,.85,{label:'双列带式供料车'});
  for(const x of [-.88,0,.88])for(const z of [-.25,.21]){
    cyl(cart,'rubber',x,.062,z,.062,.071,side);
    cyl(cart,'steel',x,.062,z,.034,.086,side);
    box(cart,'alloy',x,.425,z,.041,.63,.053);
  }
  for(const y of [.15,.67])box(cart,'steel',0,y,-.013,1.82,.046,.539,.009);
  for(const y of [.372,.797])cyl(cart,'steel',0,y,.129,.022,1.83,side);
  for(let i=0;i<28;i++){
    const x=(i-13.5)*.062;
    const y=i%2?.797:.372;
    cyl(cart,'dark',x,y,.129,.157,.042,side,24);
    for(const s of pair){
      cyl(cart,i%5===0?'yellow':'ivory',x+s*.022,y,.129,.166,.005,side,24);
      graphic(cart,13,x+s*.025,y,.129,.32,.32,[0,s*PI/2,0],true);
    }
    box(cart,'dark',x,.945,-.222,.056,.082,.582,.004);
    box(cart,i%4===0?'yellow':'alloy',x,.976,-.239,.038,.042,.468);
    box(cart,'rubber',x,.999,-.342,.022,.005,.217);
    for(let k=0;k<6;k++)box(cart,'ivory',x,1.003,-.437+.035*k,.013,.006,.01);
    cyl(cart,'steel',x,.92,.012,.051,.046,side,12);
    box(cart,'steel',x,.835,-.064,.028,.153,.053);
  }
}
function gantry(p){
  for(const x of [-1.016,1.016]){
    for(const z of [-.52,.55])box(p,'alloy',x,1.247,z,.107,.7,.107,.01);
    box(p,'steel',x,1.591,0,.144,.108,1.29,.009);
    cyl(p,'alloy',x,1.66,0,.024,1.23,front);
  }
  const bridge=group(p,'placer_bridge',0,1.704,-.18,{label:'Y 轴龙门横梁'});
  box(bridge,'alloy',0,0,0,2.265,.117,.153,.01);
  for(const y of [-.04,.04])cyl(bridge,'steel',0,y,.089,.015,2.126,side);
  box(bridge,'black',.932,.031,.102,.219,.119,.129,.009);
  for(let i=-16;i<=16;i++)box(bridge,'rubber',i*.055,.076,0,.053,.027,.086);
  const head=group(bridge,'placer_head',0,-.22,.18,{label:'X 轴贴装头与基准相机'});
  box(head,'rubber',0,.102,-.021,.346,.356,.133,.014);
  box(head,'yellow',0,.13,.066,.329,.196,.06,.011);
  graphic(head,11,0,.146,.097,.134,.065);
  for(const x of [-.144,.144])for(const y of [.061,.195])cyl(head,'steel',x,y,.1,.008,.009,front,8);
  box(head,'alloy',0,-.08,.007,.34,.184,.124,.009);
  box(head,'dark',.209,-.101,0,.083,.247,.095,.009);
  cyl(head,'black',.209,-.244,0,.04,.064);
  cyl(head,'ice',.209,-.276,0,.028,.008);
  const spindle=group(head,'placer_spindle',0,0,0,{label:'八联 Z 轴吸嘴'});
  for(let i=0;i<8;i++){
    const x=(i-3.5)*.036;
    cyl(head,'steel',x,-.07,.073,.015,.159);
    cyl(head,'black',x,-.115,.091,.009,.009,front,8);
    cyl(head,'alloy',x,-.115,.096,.005,.002,front,6);
    cyl(head,'dark',x,-.04,.088,.011,.006,front,10);
    cyl(head,i===2?'mint':'brass',x,-.04,.093,.006,.005,front,8);
    cyl(head,'brass',x,.243,-.005,.012,.056,[],8);
    cyl(head,'rubber',x,-.175,0,.017,.012,[],12);
    cyl(spindle,'alloy',x,-.129,0,.011,.098,[],12);
    cyl(spindle,'brass',x,-.211,0,.016,.109,[],12);
    cyl(spindle,'steel',x,-.314,0,.01,.104,[],10);
    cyl(spindle,'black',x,-.379,0,.009,.027,[],10);
    cyl(spindle,'steel',x,-.399,0,.0045,.019,[],8);
  }
  const keys=[[],[],[]];
  for(let i=0;i<6;i++){
    const x=(i-2.5)*.19, target=(i%3-1)*.066, row=i<3?-.072:.072;
    const at=(t,a,b,c)=>[a,b,c].forEach((v,j)=>keys[j].push([(i+t)/6,v]));
    at(0,x,.413,0);at(.12,x,.413,-.071);at(.22,x,.413,0);
    at(.51,target,row,0);at(.62,target,row,-.068);at(.72,target,row,0);
  }
  [head,bridge,spindle].forEach((g,i)=>move(g,['x','z','y'][i],[...keys[i],[1,keys[i][0][1]]]));
}
export function addPlacer(p){
  box(p,'dark',0,.488,-.138,2.58,.694,1.203,.024);
  box(p,'steel',0,.865,-.125,2.625,.076,1.253,.012);
  const hood=group(p,'placer_cover',0,0,0,{cover:true,label:'斜窗防护罩'});
  for(const s of pair){
    for(const z of [-.565,.34]){
      cyl(p,'rubber',1.14*s,.031,z,.084,.062);
      cyl(p,'steel',1.14*s,.099,z,.036,.086);
    }
    box(p,'ivory',s*1.122,.5,.547,.358,.656,.397,.012);
    graphic(p,10,s*1.122,.346,.746,.282,.118);
    box(p,'rubber',s*1.122,.725,.751,.123,.03,.013);
    box(p,'steel',0,.943,s*.185,2.65,.072,.049);
    box(p,'rubber',0,.984,s*.185,2.65,.012,.039);
    box(hood,'ivory',s*1.214,1.407,-.518,.177,1.01,.453,.012);
    box(hood,'ivory',s*1.214,1.407,.492,.177,1.01,.42,.012);
    box(hood,'glass',s*1.237,1.508,0,.021,.744,.619);
    box(hood,'ivory',s*1.113,1.483,.608,.122,.904,.086,.013,[-.21,0,0]);
    box(hood,'glass',s*.533,1.476,.599,1.058,.9,.024,0,[-.21,0,0]);
    box(hood,'dark',s*.532,1.089,.691,1.057,.082,.054,.006,[-.21,0,0]);
    cyl(hood,'steel',s*.533,1.108,.752,.015,.323,side);
    for(const x of [-.14,.14])cyl(hood,'dark',s*.533+x,1.107,.727,.017,.055,front);
    box(hood,'glass',s*.512,1.906,-.125,.975,.012,1.02);
  }
  box(hood,'ivory',0,1.436,-.713,2.282,.98,.061,.01);
  for(const z of [-.697,.463])box(hood,'ivory',0,1.903,z,2.601,.101,.144,.014);
  for(const x of [-1.096,0,1.096])box(hood,'ivory',x,1.903,-.12,x?.217:.064,.101,1.12,.009);
  box(hood,'yellow',0,1.851,.545,2.558,.031,.011);
  graphic(hood,3,-.739,1.904,.541,.426,.098);
  for(const s of pair){
    graphic(p,10,s*1.291,.413,-.256,.483,.176,[0,s*PI/2,0]);
    for(const z of [-.573,.332])for(const y of [.239,.738])cyl(p,'alloy',s*1.291,y,z,.012,.011,side,8);
  }
  const hmi=group(p,'placer_hmi',1.186,1.418,.917,{label:'悬臂示教屏'});
  box(hmi,'alloy',0,-.217,-.108,.062,.613,.058);
  box(hmi,'alloy',0,-.509,-.209,.062,.051,.254);
  box(hmi,'dark',0,.012,-.062,.08,.078,.068);
  box(hmi,'rubber',0,0,0,.386,.304,.067,.011);
  graphic(hmi,9,0,.013,.034,.345,.247);
  cyl(hmi,'yellow',0,-.212,0,.046,.051,front);
  cyl(hmi,'red',0,-.212,.048,.027,.055,front);
  const lights=group(hood,'placer_lights',-1.22,1.972,-.493,{tower:true});
  cyl(hood,'steel',-1.22,2.05,-.493,.021,.224);
  ['mint','yellow','red'].forEach((m,i)=>cyl(lights,m,0,.208+i*.071,0,.045,.061));
  gantry(p);feeder(p);flush();
}
