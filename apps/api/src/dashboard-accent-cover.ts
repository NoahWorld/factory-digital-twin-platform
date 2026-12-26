import { hasAccentDrawing, accentIllustrations } from "../../../shared/accent-illustrations";
import type { DashboardAccent } from "../../../shared/dashboard-accents";

// Static equivalents for the SVG cover renderer. Use the validated palette supplied by renderDecoration.
export function dashboardAccentCover(type: DashboardAccent, width: number, height: number,
  accent: string, border: string, fill: string, highlight: string): string {
  const path = (d: string, stroke = accent, paint = "none", thickness = 1) =>
    `<path d="${d}" stroke="${stroke}" stroke-width="${thickness}" fill="${paint}" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
  const repeat = (n: number, draw: (i: number) => string) => Array.from({length:n}, (_,i) => draw(i)).join("");
  function artwork() {
    const kind = type;
    if (hasAccentDrawing(kind)) {
      const tones={accent, border, fill, light:highlight, none:"none"};
      return accentIllustrations[kind].map(({d,stroke,paint,weight,opacity})=>
        `<g opacity="${opacity}">${path(d,tones[stroke],tones[paint],weight)}</g>`).join("");
    }
    switch (kind) {
      case "title-wings":
        return path("M1 20H21L27 76H73L79 20H99L93 61H80L76 90H24L20 61H7Z", border, fill)
          + path("M2 34H20L26 85H74L80 34H98") + path("M42 86H58", highlight);
      case "ribbon-tag":
        return path("M0 28H100L93 56L100 90H0L7 56Z", border, border)
          + path("M13 8H87V76H13Z", accent, fill);
      case "side-spine":
        return path("M50 1V99", border) + repeat(15, i =>
          path("M" + (i % 3 ? 30 : 10) + " " + (8+6*i) + "H" + (i%3 ? 70 : 90), i===6 ? highlight : accent));
      case "chapter-rail":
        return path("M4 50H96", border) + repeat(7, i =>
          `<ellipse cx="${5+i*15}" cy="50" rx="2" ry="15" fill="${i===3 ? highlight : accent}"/>`);
      case "comet-frame":
        return path("M1 1H99V99H1Z",border) + path("M45 1H99V32",accent,"none",1.7) + path("M95 1H99V8",highlight);
      case "beacon-pin":
        return `<ellipse cx="50" cy="90" rx="31" ry="7" fill="${border}" opacity=".65"/>`
          + path("M50 80Q12 44 14 28A36 26 0 1 1 86 28Q88 44 50 80ZM50 17A14 10 0 1 0 50 37A14 10 0 1 0 50 17Z", highlight, accent, .6);
      case "orbit-base":
        return path("M20 9L31 67H69L80 9",border,fill,.7)
          + repeat(3,i=>`<ellipse cx="50" cy="${61+i*9}" rx="${34+i*6}" ry="17" fill="none" stroke="${i===1 ? highlight : accent}" stroke-width="1" vector-effect="non-scaling-stroke"/>`);
      case "hazard-band":
        return `<rect width="100" height="100" fill="${fill}"/>` + repeat(10,i =>
          path("M"+(i*10-2)+" 100l5-100h5l-5 100Z","none",accent));
      case "aurora-mist":
        return repeat(8,i=>path(`M-5 ${80-i*3} Q20 ${60-i*6} 50 ${57-i*2} T110 ${7+i*3}`,
          i<4 ? accent : border,"none",Math.max(1,height/15)));
      case "contour-field":
        return repeat(12,i=>path(`M-3 ${i*10+12} C20 ${i*8-43} 48 ${i*11+58} 105 ${i*10-12}`,i%4 ? border : accent,"none",.6));
      case "honeycomb-field":
        return repeat(9,i=>repeat(5,j=>path(`M${i*12} ${j*20+(i%2)*10}l4-10h8l4 10-4 10h-8Z`,
          border,(i*3+j)%13===0 ? accent : fill,.5)));
      case "orbit-links":
        return path("M2 68L27 22L68 32L91 5M27 22L39 82L68 32L87 69L39 82L2 68",border)
          + [[2,68],[27,22],[68,32],[91,5],[39,82],[87,69]].map(([x,y]) =>
            `<ellipse cx="${x}" cy="${y}" rx="1.5" ry="3" fill="${accent}"/>`).join("");
    }
  }
  return `<svg width="${width}" height="${height}" viewBox="0 0 100 100" preserveAspectRatio="none" overflow="hidden">${artwork()}</svg>`;
}
