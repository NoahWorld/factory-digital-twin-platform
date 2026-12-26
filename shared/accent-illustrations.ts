import { additionalAccents } from "./dashboard-accents";
export type AdditionalAccent = keyof typeof additionalAccents;
export const hasAccentDrawing = (type:string):type is AdditionalAccent => Object.hasOwn(additionalAccents,type);

type Tone = "accent" | "border" | "fill" | "light" | "none";
type Motion = "" | "shine" | "blink" | "rise" | "spin" | "descend" | "float" | "pulse";
function line(d:string, stroke:Tone="accent", paint:Tone="none", weight=1.6, effect:Motion="", delay=0, opacity=1) {
  return {d, stroke, paint, weight, effect, delay, opacity};
}
const circle = (x:number,y:number,r:number) => `M${x-r} ${y}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0`;
const repeat=(n:number,make:(i:number)=>ReturnType<typeof line>)=>Array.from({length:n},(_,i)=>make(i));
function drawing(type:AdditionalAccent){
  switch(type) {
    case "crown-beam": return [
      line("M0 84Q50 -65 100 84Q50 -36 0 84Z","none","fill"),
      line("M0 84Q50 -65 100 84","border","none",2),
      line("M1 84Q50 -53 99 84","accent","none",2.5,"shine"),
      line("M4 86H39L41 91H59L61 86H96","accent"),
      line("M47 11L49.5 7L50 0L50.5 7L53 11L50.5 14L50 22L49.5 14Z","none","light",1,"blink"),
    ];
    case "tab-index": return [
      line("M1 4H88L99 42V96H1Z","border","fill"),
      line("M87 5L99 45H87Z","none","accent"),
      ...repeat(3,i=>line("M"+(5+i*4)+" 19v60","accent","none",3,"blink",i*.32)),
      line("M20 84H93","border"),line("M20 84H93","light","none",1.3,"shine"),
    ];
    case "bracket-pair": return [
      ...["M9 3Q4 3 4 23T1 50Q4 55 4 77T9 97","M91 3Q96 3 96 23T99 50Q96 55 96 77T91 97"].flatMap(d=>[
        line(d,"border","none",3), line(d,"light","none",2,"shine")
      ]),
      line("M7 44v12M93 44v12","accent","none",3,"pulse")
    ];
    case "calibration-frame": return [
      line("M2 98V2H98V98Z","border","fill",1,"",0,.36),
      ...repeat(21,i=>line(`M2 ${5+i*4.5}h${i%5?2:5}M98 ${5+i*4.5}h-${i%5?2:5}`,i%5?"border":"accent","none",1)),
      line("M3 50h94","accent","none",1.4,"float"),
      line("M2 50l4 -2v4Z M98 50l-4 -2v4Z","light","accent",1,"float")
    ];
    case "target-lock": return [
      line(circle(50,50,38),"border","fill",1,"",0,.48),
      line("M1 50h28M71 50H99M50 1v28M50 71v28","accent","none",1.5),
      line("M50 5A45 45 0 0 1 95 50M50 95A45 45 0 0 1 5 50","accent","none",3,"spin"),
      line(circle(50,50,12),"light","none",1.5,"pulse"),line(circle(50,50,2),"none","accent")
    ];
    case "callout-elbow": return [
      line("M6 84L35 14H99","border","none",2),line("M6 84L35 14H99","light","none",2,"shine"),
      line("M4 84a2 4 0 1 0 4 0a2 4 0 1 0 -4 0","light","accent"),
      line("M1 84a5 11 0 1 0 10 0a5 11 0 1 0 -10 0","accent","none",1.5,"pulse"),
      line("M89 10h10v8H89Z","none","accent")
    ];
    case "digital-rain": return repeat(23,i=>{
      const x=2+i*4.35;
      const d=Array.from({length:5+i%6},(_,j)=>{
        const y=(i*27)%74-10+j*6.8;
        return (i*7+j*j+i*j)%5<2 ? `M${x} ${y}h1.3v4h-1.3Z` : `M${x} ${y+1}l.8 -1v4`;
      }).join("");
      return line(d,i%4===1?"accent":"border","none",1,"descend",i*1.71,.62);
    });
    case "prism-field": return [
      line("M0 84L15 42L31 66L48 22L66 59L84 15L100 64V100H0Z","border","fill",1,"",0,.7),
      ...[84,42,66,22,59,15].map((y,i)=>line(`M${[0,15,31,48,66,84][i]} ${y}L${[15,31,48,66,84,100][i]} ${[42,66,22,59,15,64][i]}L${9+i*17} 100Z`,"border",i%2?"accent":"border",1,"blink",i*.4,.5)),
      line("M0 86L22 73L38 88L56 59L71 84L89 51L100 81V100H0Z","accent","fill",1,"",0,.72)
    ];
    case "bubble-lift": return repeat(22,i=>line(circle(5+i*37%90,8+i*23%85,1+i*7%6),i%4?"accent":"light",
      i%3?"none":"fill",1.3,"rise",i*1.63,.54));
  }
}
type Illustrations = Record<AdditionalAccent,ReturnType<typeof drawing>>;
export const accentIllustrations = Object.fromEntries(
  (Object.keys(additionalAccents) as AdditionalAccent[]).map(type=>[type,drawing(type)])) as Illustrations;
