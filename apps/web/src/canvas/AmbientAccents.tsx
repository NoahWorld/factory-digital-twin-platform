import { memo, useId, type CSSProperties } from "react";
import "./ambient-accents.css";

const accent = "var(--decoration-accent)";
const border = "var(--decoration-border)";
const fill = "var(--decoration-fill)";
const light = "var(--decoration-text)";

// The folded bands share a bright lower edge and disperse towards the top.
const crest = "M-75 120 C73 343 101 15 259 123 S419 -18 570 67";
const undertow = "M-45 70 C97 22 116 207 270 137 S443 99 539 184";
const folds = Array.from({ length: 12 }, (_, i) => {
  const t = (i + 1) / 12;
  return `${crest}
    L570 ${67 - 69 * t} C419 ${-18 - 48 * t} 417 ${231 - 136 * t} 259 ${123 - 66 * t}
    S73 ${343 - 81 * t} -75 ${120 - 76 * t} Z`;
});

function AuroraMist({ id }: { id: string }) {
  return (
    <svg className="ambient-art" viewBox="0 0 480 240" preserveAspectRatio="xMidYMid slice" fill="none">
      <defs>
        <linearGradient id={id}>
          <stop stopColor={border} />
          <stop offset=".24" stopColor={accent} />
          <stop offset=".49" stopColor={light} />
          <stop offset=".66" stopColor={border} />
          <stop offset=".86" stopColor={accent} />
          <stop offset="1" stopColor={fill} />
        </linearGradient>
        <radialGradient id={`${id}-mist`}>
          <stop stopColor={accent} stopOpacity=".3" />
          <stop offset=".6" stopColor={border} stopOpacity=".13" />
          <stop offset="1" stopColor={fill} stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="ambient-haze" fill={`url(#${id}-mist)`}>
        <ellipse cx="157" cy="121" rx="206" ry="84" transform="rotate(-21 157 121)" />
        <ellipse cx="375" cy="111" rx="160" ry="90" transform="rotate(-38 375 111)" />
      </g>
      <g className="ambient-silk" stroke={`url(#${id})`}>
        <path d={undertow} strokeWidth="36" opacity=".05" />
        <path d={undertow} strokeWidth="12" opacity=".09" />
        <path d={undertow} opacity=".48" />
        <path d="M-45 55 C97 22 112 216 270 139 S443 79 539 184" opacity=".25" />
      </g>
      <g className="ambient-veil">
        <g fill={`url(#${id})`}>
          {folds.map((d, i) => <path key={i} d={d} opacity={0.09 - i * 0.007} />)}
        </g>
        <g stroke={`url(#${id})`}>
          <path d={crest} strokeWidth="5" opacity=".12" />
          <path d={crest} strokeWidth="1.35" opacity=".72" />
          <path d="M-75 116 C73 354 94 9 259 123 S419 6 570 67" opacity=".36" />
        </g>
      </g>
    </svg>
  );
}

const contourScales = Array.from({ length: 21 }, (_, i) => 0.09 + i * 0.066);

function ContourField({ id }: { id: string }) {
  return (
    <svg className="ambient-art" viewBox="0 0 480 240" preserveAspectRatio="xMidYMid slice" fill="none">
      <defs>
        <path id={id} d="M-124 -4 C-136 -40 -83 -46 -48 -76 S12 -81 42 -57
          C64 -39 114 -46 121 -9 S97 17 67 54 S25 55 -11 62 S-64 100 -88 67 S-111 35 -124 -4Z" />
        <linearGradient id={`${id}-ridge`} x2=".86" y2=".62">
          <stop stopColor={border} />
          <stop offset=".35" stopColor={accent} />
          <stop offset=".6" stopColor={border} />
          <stop offset=".85" stopColor={accent} />
          <stop offset="1" stopColor={fill} />
        </linearGradient>
      </defs>
      {[["translate(70 49) rotate(21)", "ambient-ridge"], ["translate(410 193) rotate(195)", "ambient-valley"]].map(([pose, name]) => (
        <g key={name} transform={pose}>
          <g className={name}>
            {contourScales.map((s, i) => (
              <use key={i} href={`#${id}`} transform={`scale(${s}) rotate(${i * 0.5})`}
                stroke={i % 5 === 0 ? light : `url(#${id}-ridge)`} strokeWidth={(i % 5 === 0 ? 1.15 : 0.85) / s}
                strokeOpacity={i % 5 === 0 ? 0.53 : 0.48} fill={i % 5 === 0 ? fill : "none"} fillOpacity=".06" />
            ))}
          </g>
        </g>
      ))}
    </svg>
  );
}

// Flat-topped hexagons. Three edges per cell give a single stroke on every seam.
const halfRow = 6 * Math.sqrt(3);
const litCells = [
  [[0, 3], [5, 5], [11, 4], [16, 8], [21, 2]],
  [[1, 4], [6, 4], [8, 8], [14, 1], [17, 8]],
  [[3, 8], [7, 4], [12, 7], [17, 3], [20, 6]],
  [[2, 1], [6, 7], [10, 2], [15, 6], [18, 3]],
];

function HoneycombField({ id }: { id: string }) {
  return (
    <svg className="ambient-art" viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice" fill="none">
      <defs>
        <pattern id={id} width="36" height={2 * halfRow} patternUnits="userSpaceOnUse">
          <path d={`M0 ${halfRow / 2} h6 l6 ${halfRow} h12 l6 ${-halfRow} h6
            M6 ${halfRow / 2} L9 0 M27 0 L30 ${halfRow / 2}
            M12 ${1.5 * halfRow} L9 ${2 * halfRow} M24 ${1.5 * halfRow} L27 ${2 * halfRow}`}
            stroke={border} strokeWidth=".9" />
          <circle cx="6" cy={halfRow / 2} r="1.05" fill={accent} />
        </pattern>
        <linearGradient id={`${id}-glint`} x2=".45" y2="1">
          <stop stopColor={light} stopOpacity=".75" />
          <stop offset=".34" stopColor={accent} stopOpacity=".57" />
          <stop offset="1" stopColor={fill} stopOpacity=".35" />
        </linearGradient>
        <path id={`${id}-cell`} d={`M-12 0 l6 ${-halfRow} h12 l6 ${halfRow} -6 ${halfRow} h-12 Z`}
          fill={`url(#${id}-glint)`} stroke={accent} strokeWidth="1.15" />
      </defs>
      <rect width="400" height="220" fill={`url(#${id})`} opacity=".68" />
      {litCells.map((cells, i) => (
        <g key={i} className="ambient-cluster" style={{ animationDelay: `${i * -1.8}s` }} opacity={i % 2 ? 0.25 : 0.63}>
          {cells.map(([x, y]) => <use key={x} href={`#${id}-cell`} x={18 * x} y={(2 * y + x % 2 - 0.5) * halfRow} />)}
        </g>
      ))}
    </svg>
  );
}

const stars = [
  [4, 39], [66, 20], [143, 48], [211, 10], [267, 44], [326, 22], [413, 38],
  [44, 88], [97, 68], [197, 77], [231, 106], [312, 81], [361, 56], [401, 105],
  [1, 134], [57, 155], [132, 108], [181, 155], [264, 143], [344, 138], [411, 173],
  [18, 210], [107, 181], [151, 226], [202, 208], [307, 181], [373, 207], [239, 237], [297, 229],
];
const links = stars.flatMap(([x, y], i) => stars.slice(0, i)
  .filter(([u, v]) => Math.hypot(x - u, y - v) < 91)
  .map(([u, v]) => `M${x} ${y}L${u} ${v}`)).join("");
const flights = [[1, 7], [8, 2], [16, 17], [22, 15], [3, 4], [18, 10], [24, 27], [25, 19], [13, 12], [26, 20]];

function OrbitLinks({ id }: { id: string }) {
  return (
    <svg className="ambient-art" viewBox="0 0 420 240" preserveAspectRatio="xMidYMid slice" fill="none">
      <defs>
        <radialGradient id={id}>
          <stop stopColor={light} />
          <stop offset=".23" stopColor={accent} stopOpacity=".68" />
          <stop offset="1" stopColor={fill} stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d={links} stroke={border} strokeWidth=".88" opacity=".62" />
      {stars.map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <circle r={i % 3 ? 5 : 10} fill={`url(#${id})`} />
          <circle r={i % 3 ? 1.35 : 2.25} fill={i % 3 ? accent : light} />
          {i % 3 === 0 && <circle r="5.5" stroke={accent} opacity=".45" strokeWidth=".8" />}
        </g>
      ))}
      {flights.map(([from, to], i) => {
        const [x, y] = stars[from];
        const [u, v] = stars[to];
        const style = {
          "--flight-x": `${u - x}px`, "--flight-y": `${v - y}px`,
          animationDelay: `${-i * 1.83}s`, animationDuration: `${3.4 + (i % 4) * 0.65}s`,
        } as CSSProperties;
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <path d={`M0 0 L${u - x} ${v - y}`} stroke={accent} opacity=".44" strokeWidth=".75" />
            <g className="ambient-flight" style={style}>
              <circle r="6" fill={`url(#${id})`} />
              <circle r="1.35" fill={light} />
            </g>
          </g>
        );
      })}
    </svg>
  );
}

export const AmbientAccents = memo(function AmbientAccents({ type }: { type: string }) {
  const id = `ambient-${useId().replace(/:/g, "")}`;
  switch (type) {
    case "aurora-mist": return <AuroraMist id={id} />;
    case "contour-field": return <ContourField id={id} />;
    case "honeycomb-field": return <HoneycombField id={id} />;
    case "orbit-links": return <OrbitLinks id={id} />;
    default: return null;
  }
});
