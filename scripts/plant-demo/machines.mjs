import { group,box,cyl,graphic,move,spin,side,front,top,PI,flush,scene } from './geometry.mjs';
import { stations,centers } from '../../apps/web/src/plant/line.ts';

const sides = [-1,1];
function stackLight(parent,x,y,z) {
  cyl(parent,'dark',x,y+.032,z,.066,.065);
  cyl(parent,'steel',x,y+.126,z,.018,.17);
  const lights = group(parent,parent.name+'_lights',0,0,0,{ tower:true });
  for (const [i,m] of ['mint','yellow','red'].entries()) {
    cyl(lights,m,x,y+.241+i*.07,z,.048,.063);
    cyl(parent,'dark',x,y+.274+i*.07,z,.05,.009);
  }
}
function base(p,w,d,panels) {
  for (const sx of sides) for (const sz of sides) {
    const x=sx*(w/2-.12),z=sz*(d/2-.12);
    cyl(p,'rubber',x,.035,z,.073,.055);
    cyl(p,'steel',x,.096,z,.039,.068);
    cyl(p,'dark',x,.117,z,.062,.031);
  }
  box(p,'dark',0,.49,0,w,.74,d,.028);
  box(p,'rubber',0,.819,0,w+.014,.076,d+.05,.01);
  box(p,'alloy',0,.87,0,w+.012,.038,d+.03);
  for (let i=0;i<panels;i++) {
    const x=-w/2+(i+.5)*w/panels, pw=w/panels-.016;
    box(p,'ivory',x,.475,d/2+.013,pw,.59,.046,.014);
    box(p,'blue',x,.74,d/2+.037,pw-.007,.048,.004);
    box(p,'rubber',x+pw*.34,.63,d/2+.04,.032,.095,.012,.005);
    cyl(p,'steel',x+pw*.34,.649,d/2+.05,.01,.012,front,8);
    if (!(i%2)) graphic(p,10,x,.335,d/2+.038,Math.min(.37,pw*.72),.12);
    else graphic(p,11,x-pw*.24,.56,d/2+.038,.125,.066);
    for (const y of [.254,.68]) box(p,'alloy',x-pw*.43,y,d/2+.042,.02,.052,.012);
    box(p,'ivory',x,.46,-d/2,pw,.6,.025);
  }
  for(const s of sides) {
    box(p,'ivory',s*(w/2+.003),.47,0,.02,.602,d-.045);
    graphic(p,10,s*(w/2+.014),.34,.03,.45,.165,[0,s*PI/2,0]);
  }
}
function control(p,x,y,z,scale=1) {
  const node=group(p,p.name+'_hmi',x,y,z);
  node.scale.setScalar(scale);
  cyl(node,'steel',.08,0,-.09,.026,.20,front);
  box(node,'dark',0,.02,0,.39,.41,.083,.022);
  box(node,'black',0,.068,.041,.362,.271,.014,.009);
  graphic(node,9,0,.068,.05,.347,.254);
  box(node,'alloy',0,-.127,.045,.36,.083,.012);
  for(const [i,m] of ['mint','ice','black','yellow'].entries()) {
    const x=-.139+i*.061;
    cyl(node,'dark',x,-.124,.057,.023,.014,front,12);
    cyl(node,m,x,-.124,.068,.016,.012,front,12);
  }
  cyl(node,'yellow',.127,-.124,.058,.041,.014,front);
  cyl(node,'red',.127,-.124,.092,.029,.046,front);
  cyl(node,'red',.127,-.124,.115,.038,.027,front);
}
function rails(p,w) {
  for(const s of sides) {
    const z=s*.185;
    box(p,'steel',0,.943,z,w,.074,.051);
    box(p,'rubber',0,.978,z-s*.022,w,.018,.03);
    box(p,'blue',0,.94,z+s*.027,w,.027,.008);
    for(let x=-w/2+.075; x<w/2; x+=.28) {
      cyl(p,'alloy',x,.948,z+s*.032,.021,.012,front,10);
      cyl(p,'black',x,.948,z+s*.04,.009,.012,front,8);
    }
  }
}
function casing(p,shell,w,d,height,index) {
  const z=d/2;
  box(p,'dark',0,1.34,-z+.047,w,.914,.095,.015);
  box(p,'ice',0,1.27,-z+.103,w-.17,.028,.015);
  for (const s of sides) {
    const x=s*(w/2-.065);
    for(const sz of sides) box(p,'ivory',x,(height+.85)/2,sz*(z-.065),.132,height-.85,.132,.018);
    box(p,'dark',x,1.415,0,.09,.56,d-.16,.015);
    box(p,'ivory',x,1.43,0,.102,.505,d-.17,.012);
    graphic(p,11,x+s*.053,1.43,0,.19,.09,[0,s*PI/2,0]);
  }
  box(shell,'dark',0,height-.137,0,w+.016,.058,d+.016,.013);
  box(shell,'ivory',0,height-.04,0,w+.02,.16,d+.024,.033);
  box(shell,'steel',0,height+.034,0,w*.54,.015,d*.64);
  graphic(shell,10,0,height+.043,0,w*.52,d*.58,top);
  box(shell,'blue',0,height-.093,z+.013,w-.065,.035,.014);
  graphic(shell,index,-w/2+.39,height-.026,z+.014,.66,.155);
  box(shell,'dark',0,1.031,z,w-.19,.093,.1,.016);
  box(shell,'ivory',0,.949,z,w-.185,.146,.108,.016);
  box(shell,'glass',0,(height+.913)/2,z-.013,w-.22,height-1.236,.016);
  box(shell,'alloy',-.147,1.094,z+.055,.36,.024,.042,.007);
  for (const x of [-.31,.02]) box(shell,'dark',x,1.094,z+.021,.022,.026,.061);
  for (const x of [w/2-.19,.01,-w/2+.19]) box(shell,'dark',x,height-.168,z+.02,.114,.035,.04);
  graphic(shell,11,-w/2+.19,.951,z+.056,.147,.076);
  control(p,w/2-.093,1.44,z+.16,.97);
  stackLight(p,w/2-.135,height+.04,-z+.19);
}
function printer(p,w) {
  for (const s of sides) {
    box(p,'alloy',s*.389,1.069,0,.036,.046,.612);
    box(p,'steel',0,1.091,s*.298,1.13,.038,.034);
    cyl(p,'steel',0,1.414,s*.335,.021,w-.13,side);
  }
  const shoe=group(p,'printer_squeegee',0,1.129,0);
  box(shoe,'blue',0,.205,0,.156,.13,.79,.013);
  box(shoe,'alloy',0,.071,0,.036,.144,.453);
  box(shoe,'black',0,-.008,0,.022,.033,.45);
  for (const z of [-.18,.18]) cyl(shoe,'steel',0,.137,z,.021,.22);
  graphic(shoe,12,0,.208,.397,.154,.03);
  move(shoe,'x',[[0,-.32],[.24,-.32],[.65,.325],[.73,.325],[1,-.32]]);
  const table=group(p,'printer_table');
  box(table,'alloy',0,.933,0,.408,.076,.29);
  move(table,'y',[[0,0],[.19,0],[.22,.018],[.71,.018],[.76,0],[1,0]]);
}
function inspection(p,w) {
  const id=p.name, color=id==='spi'?'ice':'laser';
  for (const s of sides) cyl(p,'steel',0,1.517,s*.338,.024,w-.09,side);
  const slide=group(p,id+'_bridge',0,1.505,0);
  box(slide,'blue',0,0,0,.17,.08,.74,.015);
  const camera=group(slide,id+'_camera');
  box(camera,'alloy',0,-.103,0,.151,.164,.149,.018);
  cyl(camera,'dark',0,-.219,0,.067,.091);
  cyl(camera,color,0,-.26,0,.058,.028);
  cyl(camera,'black',0,-.277,0,.044,.012);
  box(camera,color,0,-.459,0,.013,.006,.182);
  move(slide,'x',[[0,-.208],[.17,-.208],[.4,.204],[.62,-.208],[.84,.204],[1,-.208]]);
  move(camera,'z',[[0,-.114],[.39,-.114],[.42,0],[.61,0],[.64,.114],[.87,.114],[1,-.114]]);
}
function cassette(p,w,d,i) {
  const dir=p.name==='loader'?1:-1;
  box(p,'dark',0,1.29,-d/2+.035,w-.05,.84,.062);
  box(p,'ivory',0,1.8,0,w,.146,d,.022);
  graphic(p,i,-.24,1.803,d/2+.002,.571,.128);
  for (const a of sides) {
    const x=a*(w/2-.072);
    box(p,'ivory',x,1.355,d/2-.062,.134,.876,.131,.018);
    box(p,'blue',x,1.282,d/2+.005,.118,.042,.005);
    cyl(p,'steel',a*.365,1.349,-.372,.025,.874);
    box(p,'dark',x,1.51,0,.1,.38,d-.135,.014);
    graphic(p,11,x+a*.052,1.47,0,.137,.075,[0,a*PI/2,0]);
  }
  stackLight(p,-dir*(w/2-.14),1.868,-.3);
  const lift=group(p,p.name+'_lift');
  for (const a of sides) box(lift,'alloy',a*.289,1.349,-.243,.046,.59,.044);
  box(lift,'rubber',0,1.645,0,.655,.035,.526);
  for(let j=0;j<9;j++) {
    const y=1.115+j*.057;
    box(lift,'jade',0,y,0,.478,.014,.361);
    for (const a of sides) box(lift,'steel',0,y-.013,a*.197,.615,.02,.063);
  }
  graphic(lift,8,0,1.579,0,.47,.356,top);
  move(lift,'y',[[0,0],[.08,.054],[.69,.054],[.83,-.049],[1,0]]);
  const ram=group(p,p.name+'_pusher',-dir*.389,1.016,0);
  box(ram,'yellow',0,0,0,.049,.054,.304);
  cyl(ram,'steel',-dir*.102,0,0,.016,.211,side);
  move(ram,'x',[[0,0],[.23,0],[.56,dir*.327],[.87,0],[1,0]]);
  control(p,dir*.442,1.396,d/2+.07,.77);
}
function buffer(p,w) {
  stackLight(p,-.354,1.847,-.32);
  const rack=group(p,'buffer_elevator');
  for(const s of sides) {
    box(p,'blue',s*(w/2-.055),1.327,-.339,.092,.91,.138,.01);
    cyl(p,'steel',s*.387,1.327,.344,.024,.88);
    box(rack,'dark',s*.358,1.292,.304,.067,.59,.049);
    for(let j=0;j<8;j++) box(rack,'alloy',0,.968+j*.066,s*.214,.76,.022,.055);
  }
  box(p,'ivory',0,1.796,0,w,.115,.94,.019);
  graphic(p,4,0,1.801,.471,.475,.107);
  move(rack,'y',[[0,0],[.39,.053],[.67,.053],[1,0]]);
  control(p,.327,.677,.615,.58);
}
function placement(p) {
  for(const s of sides) {
    cyl(p,'steel',0,1.578,s*.492,.024,2.34,side);
    box(p,'dark',0,1.517,s*.512,2.362,.044,.105);
  }
  for(let j=0; j<2; j++) {
    const sign=j?1:-1;
    const car=group(p,'placer_bridge'+j,sign*.38,1.541,0);
    box(car,'blue',0,0,0,.193,.125,1.146,.019);
    cyl(car,'steel',0,-.082,0,.013,1.08,front);
    const head=group(car,'placer_head'+j,0,-.19,0);
    box(head,'alloy',0,0,0,.249,.219,.172,.017);
    box(head,'dark',0,-.104,0,.273,.075,.147,.008);
    graphic(head,12,0,0,.087,.226,.037);
    const pick=group(head,'placer_nozzles'+j);
    for(let n=-2;n<=2;n++) {
      const x=n*.047;
      cyl(pick,'steel',x,-.156,0,.016,.103,[0,0,0],10);
      cyl(pick,'brass',x,-.224,0,.012,.048,[0,0,0],10);
      cyl(pick,'black',x,-.257,0,.007,.026,[0,0,0],8);
    }
    const a=j?.078:-.084;
    move(car,'x',[[0,sign*.227],[.17,sign*.227],[.45,-sign*.231],[.68,-sign*.231],[1,sign*.227]],8);
    move(head,'z',[[0,.438],[.18,.438],[.449,a],[.68,a],[1,.438]],8);
    move(pick,'y',[[0,0],[.08,-.072],[.17,0],[.449,0],[.551,-.055],[.65,0],[1,0]],8);
    // Bank of feeders. Reels rotate around a shared spindle.
    const bank=group(p,'placer_reels'+j,sign*.562,.694,.998);
    spin(bank,[1,0,0],-3);
    cyl(p,'steel',sign*.562,.694,.998,.027,1.058,side);
    for(let i=-5;i<=5;i++) {
      const offset=i*.089,x=sign*.562+offset;
      cyl(bank,'rubber',offset,0,0,.186,.036,side,20);
      cyl(bank,i%3?'alloy':'ivory',offset,0,0,.211,.052,side,20);
      for(const s of sides) graphic(bank,13,offset+s*.027,0,0,.424,.424,[0,s*PI/2,0],true);
      box(p,'dark',x,.955,.686,.073,.095,.636,.01);
      box(p,'steel',x,1.01,.689,.044,.022,.585);
      box(p,i%4?'blue':'yellow',x,.97,1.023,.059,.046,.039);
      box(p,'black',x,.919,.96,.032,.018,.269,0,[.474,0,0]);
    }
    for(const edge of [-.519,.519]) {
      box(p,'alloy',sign*.562+edge,.719,.839,.045,.058,.427,0,[.25,0,0]);
      box(p,'dark',sign*.562+edge,.583,.727,.042,.273,.092);
    }
  }
  box(p,'blue',0,.374,.83,2.26,.101,.29,.011);
  graphic(p,12,0,.375,.976,.62,.069);
}
function oven(p,shell,w) {
  const n=6,unit=w/n;
  box(p,'dark',0,1.073,-.559,w,.371,.121);
  for(const s of sides) {
    box(p,'dark',s*(w/2-.063),1.249,0,.113,.258,1.268,.016);
    box(p,'ivory',s*(w/2-.062),1.303,0,.119,.134,1.285,.014);
    graphic(p,12,s*(w/2+.002),1.204,0,.721,.047,[0,s*PI/2,0]);
  }
  for(let j=0; j<n; ++j) {
    const x=unit*(j+.5)-w/2;
    const color=j===5?'ice':j>1?'heat':'lamp';
    box(shell,'ivory',x,1.312,0,unit-.012,.446,1.35,.03);
    box(shell,'blue',x,1.147,.677,unit-.018,.065,.012);
    box(shell,'dark',x,1.374,.681,unit*.846,.155,.037,.018);
    graphic(shell,10,x,1.374,.701,unit*.77,.123);
    box(shell,'glass',x,.99,.64,unit-.039,.199,.015);
    box(p,'dark',x-unit/2+.016,1.065,.627,.032,.363,.071);
    for(const z of [-.338,.33]) {
      cyl(p,color,x,1.09,z,.023,unit-.059,side);
      cyl(p,'alloy',x,.932,z,.024,unit-.05,side);
    }
    const fan=group(shell,'reflow_fan'+j,x,1.584,-.05,{ utility: true });
    cyl(shell,'alloy',x,1.535,-.05,.253,.047,[0,0,0],32);
    cyl(shell,'rubber',x,1.554,-.05,.229,.025,[0,0,0],32);
    cyl(fan,'alloy',0,0,0,.052,.039);
    for(let k=0;k<7;k++) {
      const angle=PI*2*k/7;
      box(fan,'dark',Math.cos(angle)*.127,0,-Math.sin(angle)*.127,.168,.013,.069,0,[.24,angle,0]);
    }
    spin(fan,[0,1,0],18);
    box(shell,'steel',x,1.257,.704,.253,.023,.052,.006);
    if (j%2) graphic(shell,11,x+.246,1.231,.683,.118,.059);
  }
  for(const x of [-1.65,1.66]) {
    box(p,'dark',x,1.521,-.52,.454,.131,.35,.025);
    cyl(p,'steel',x,1.824,-.518,.125,.534,[0,0,0],24);
    for(const y of [1.606,1.919,2.088]) cyl(p,'alloy',x,y,-.518,.148,.038,[0,0,0],24);
    box(p,'steel',x,2.079,-.817,.258,.233,.853,.062);
    box(p,'dark',x,2.081,-1.15,.285,.251,.063,.021);
    cyl(p,'steel',x,1.474,-1.138,.118,1.188);
    box(p,'alloy',x,.479,-1.141,.441,.814,.406,.022);
  }
  stackLight(p,w/2-.166,1.534,.409);
  control(p,-w/2+.176,1.417,.905,.93);
  graphic(p,5,0,.581,.693,.606,.147);
}
export function machines() {
  for(const [index,s] of stations.entries()) {
    const p=group(scene,s.id,centers[s.id],0,0,{ station:s.id, name:s.label });
    const w=s.width-.096;
    const end=s.id==='loader'||s.id==='unloader';
    const d=end?1.015:s.id==='buffer'?.905:s.id==='placer'?1.474:s.id==='reflow'?1.302:1.241;
    base(p,w,d,s.id==='reflow'?6:s.id==='placer'?4:2);
    rails(p,s.width);
    if(end) cassette(p,w,d,index);
    else if(s.id==='buffer') buffer(p,w);
    else {
      const shell=group(p,s.id+'_cover',0,0,0,{ cover:true });
      if(s.id==='reflow') oven(p,shell,w);
      else {
        casing(p,shell,w,d,s.id==='placer'?2.005:1.891,index);
        if(s.id==='placer') placement(p);
        else if(s.id==='printer') printer(p,w);
        else inspection(p,w);
      }
    }
    flush();
  }
}
