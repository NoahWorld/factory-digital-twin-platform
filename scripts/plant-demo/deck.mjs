import { group,box,cyl,graphic,move,side,front,top,PI,flush,scene } from './geometry.mjs';
import { length,centers } from '../../apps/web/src/plant/line.ts';

function serviceCart(x,z) {
  const p=group(scene,'FeederCart',x,0,z);
  for(const a of [-1,1]) for(const b of [-1,1]) {
    const x=a*.39,z=b*.199;
    cyl(p,'rubber',x,.071,z,.067,.05,front,12);
    cyl(p,'alloy',x,.071,z,.031,.056,front,10);
    box(p,'alloy',x,.571,z,.042,.879,.042);
  }
  for(const y of [.174,.55,.932]) {
    box(p,'blue',0,y,0,.857,.071,.501,.01);
    for(let i=-4;i<=4;i++) {
      cyl(p,'dark',i*.084,y+.173,0,.132,.063,side);
      cyl(p,'alloy',i*.084-.031,y+.174,0,.135,.009,side);
    }
  }
  graphic(p,11,0,.932,.252,.134,.062);
}
function carrier() {
  const p=group(scene,'AGV',0,0,2.273,{utility:true});
  box(p,'rubber',0,.144,0,1.22,.198,.728,.087);
  box(p,'yellow',0,.274,0,1.186,.164,.751,.059);
  box(p,'dark',0,.371,0,1.035,.07,.651,.02);
  for(const s of [-1,1]) {
    box(p,'ice',s*.529,.263,0,.141,.046,.775,.018);
    box(p,'dark',s*.598,.175,0,.059,.112,.451,.024);
    box(p,'mint',s*.629,.179,0,.008,.034,.316);
    for(const a of [-1,1]) {
      cyl(p,'rubber',s*.383,.089,a*.338,.086,.06,front);
      cyl(p,'alloy',s*.383,.089,a*.375,.051,.018,front);
      cyl(p,'dark',s*.34,.614,a*.241,.022,.437);
    }
    graphic(p,15,0,.269,s*.378,.34,.082,[0,s===1?0:PI,0]);
  }
  for(let i=0;i<5;i++) {
    const y=.441+i*.073;
    box(p,'alloy',0,y,0,.726,.018,.48);
    box(p,'jade',0,y+.018,0,.643,.021,.438);
  }
  graphic(p,8,0,.765,0,.642,.437,top);
  cyl(p,'dark',-.454,.48,.231,.042,.161);
  cyl(p,'lamp',-.454,.591,.231,.036,.064);
  move(p,'x',[[0,-6.42],[.055,-6.42],[.104,-5.766],[.431,5.766],[.48,6.42],[.542,6.42],[.59,5.766],[.95,-5.766],[1,-6.42]]);
}
export function deck() {
  const p=group(scene,'LineDeck');
  const w=length+1.57, d=5.756;
  box(p,'dark',0,-.229,.41,w-.131,.312,d-.123,.119);
  box(p,'ice',0,-.099,.41,w-.045,.025,d-.038,.012);
  box(p,'alloy',0,-.064,.41,w,.065,d,.028);
  box(p,'floor',0,-.019,.41,w-.056,.038,d-.05,.014);
  // Expansion joints and a framed, anti-static service lane.
  for(let x=-8;x<=8;x+=1) box(p,'dark',x,.001,.41,.009,.002,d-.08);
  for(let z=-2;z<=3;z+=1) box(p,'dark',0,.001,z,w-.08,.002,.009);
  for(const s of [-1,1]) {
    box(p,'yellow',0,.003,s*1.463,16.25,.004,.036);
    box(p,'ivory',0,.003,s*1.519,16.25,.004,.014);
    box(p,'yellow',s*8.108,.003,0,.034,.004,2.902);
    for(let i=0;i<4;i++) {
      const x=s*(7.88-i*.112);
      box(p,'yellow',x,.003,-1.332,.046,.004,.189,0,[0,s*.5,0]);
    }
    for(let i=-7;i<=7;i++) box(p,'ivory',i,.005,2.274+s*.577,.506,.005,.032);
    for(let i=0;i<4;i++) {
      const z=1.851+i*.279;
      box(p,'yellow',s*7.95,.005,z,.58,.005,.137);
    }
    box(p,'blue',s*6.44,.003,2.267,1.704,.003,1.01,.001);
    graphic(p,12,s*7.3,.008,2.277,1.028,.089,[-PI/2,0,PI/2]);
    // Bollards at each end of the logistics path.
    for(const z of [1.555,3.014]) {
      const x=s*8.139;
      box(p,'dark',x,.03,z,.202,.052,.202,.011);
      cyl(p,'yellow',x,.295,z,.051,.526);
      for(const y of [.244,.434]) cyl(p,'rubber',x,y,z,.053,.072);
      cyl(p,'dark',x,.566,z,.055,.028);
    }
  }
  box(p,'dark',0,.006,2.274,14.576,.004,.069);
  box(p,'ice',0,.01,2.274,14.571,.002,.016);
  for (let i=-4;i<=4;i+=2) {
    for(const s of [-1,1]) box(p,'ice',i,.008,2.274+s*.077,.037,.006,.204,0,[0,s*.8,0]);
  }
  graphic(p,14,-4.82,.006,1.127,1.308,.321,top);
  graphic(p,14,4.6,.006,1.127,1.308,.321,top);
  // Rear utility rail and cable trunking.
  for(const x of [-7.9,-5.4,-3.0,-.6,2,4.6,7.85]) {
    box(p,'alloy',x,.297,-1.69,.067,.577,.067);
    box(p,'dark',x,.039,-1.69,.16,.078,.179);
  }
  box(p,'alloy',0,.506,-1.69,15.881,.166,.198,.019);
  for (const [i,mat] of ['blue','alloy','yellow'].entries()) {
    cyl(p,mat,0,.165+i*.09,-1.69,.034,15.761,side,10);
  }
  for(const x of Object.values(centers)) {
    box(p,'dark',x,.423,-1.086,.122,.102,1.066);
    box(p,'blue',x,.477,-1.086,.057,.018,1.066);
  }
  serviceCart(centers.placer,-1.153);
  carrier();
  flush();
}
