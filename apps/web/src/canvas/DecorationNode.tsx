import { hasAccentDrawing } from "../../../../shared/accent-illustrations";
import { VectorAccent } from "./VectorAccent";
import { dashboardAccents, isDashboardAccent } from "../../../../shared/dashboard-accents";
import { HeaderAccents } from "./HeaderAccents";
import { DetailAccents } from "./DetailAccents";
import { AmbientAccents } from "./AmbientAccents";
import { memo, useSyncExternalStore, type CSSProperties } from "react";
import {
  componentLabels,
  isDecorationNodeType,
  parseDecorationProps,
  type CanvasNode,
  type DecorationProps,
} from "./types";
import "./decoration-accents.css";

type DecorationNodeProps = {
  node: CanvasNode;
};

type DecorationStyle = CSSProperties & {
  "--decoration-accent": string;
  "--decoration-border": string;
  "--decoration-fill": string;
  "--decoration-text": string;
};

// The resting profile stays visible when the user prefers reduced motion.
const waveEnvelope = [
  10, 18, 32, 51, 74, 56, 34, 24, 42, 68, 86, 98, 75, 44, 26,
  31, 52, 81, 95, 76, 57, 36, 22, 32, 51, 66, 47, 26, 12,
];

let clockSnapshot = Date.now();
let clockTimer: number | null = null;
const clockListeners = new Set<() => void>();

const publishClock = () => {
  clockSnapshot = Date.now();
  for (const listener of clockListeners) listener();
};

const subscribeClock = (listener: () => void) => {
  clockListeners.add(listener);
  if (clockTimer === null) {
    clockTimer = window.setInterval(publishClock, 1_000);
  }

  return () => {
    clockListeners.delete(listener);
    if (clockListeners.size === 0 && clockTimer !== null) {
      window.clearInterval(clockTimer);
      clockTimer = null;
    }
  };
};

const subscribeStatic = () => () => undefined;
const getClockSnapshot = () => clockSnapshot;

const formatClock = (timestamp: number, showDate: boolean, showSeconds: boolean) => {
  const date = new Date(timestamp);
  const dateText = showDate
    ? new Intl.DateTimeFormat("zh-CN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        weekday: "short",
      }).format(date)
    : "";
  const timeText = new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: showSeconds ? "2-digit" : undefined,
    hour12: false,
  }).format(date);

  return { dateText, timeText };
};

const accentViews = {
  "标题与分区": HeaderAccents,
  "边框与标记": DetailAccents,
  "氛围背景": AmbientAccents,
};

const decorationStyle = (props: DecorationProps): DecorationStyle => ({
  "--decoration-accent": props.accentColor,
  "--decoration-border": props.borderColor,
  "--decoration-fill": props.fillColor,
  "--decoration-text": props.textColor,
  opacity: props.opacity,
});

export const DecorationNode = memo(function DecorationNode({ node }: DecorationNodeProps) {
  if (!isDecorationNodeType(node.type)) {
    throw new Error(`DecorationNode received unsupported node type: ${node.type}`);
  }

  const result = parseDecorationProps(node.type, node.props);
  const timestamp = useSyncExternalStore(
    node.type === "datetime" ? subscribeClock : subscribeStatic,
    getClockSnapshot,
    getClockSnapshot,
  );

  if (!result.ok) {
    return (
      <div className="decoration-invalid" role="alert">
        <strong>{componentLabels[node.type]}配置无效</strong>
        <span>{result.message}</span>
      </div>
    );
  }

  const props = result.value;
  const style = decorationStyle(props);
  const alignClassName = ` is-align-${props.align}`;

  if (node.type === "screen-title") {
    return (
      <div className={`decoration-node decoration-screen-title${alignClassName}`} style={style}>
        <span className="decoration-screen-wing is-left" />
        <span className="decoration-screen-center">
          <strong>{props.text}</strong>
          {props.subtitle ? <small>{props.subtitle}</small> : null}
        </span>
        <span className="decoration-screen-wing is-right" />
      </div>
    );
  }

  if (node.type === "background-decoration") {
    return (
      <div className="decoration-node decoration-background" style={style}>
        <span className="decoration-background-grid" />
        <span className="decoration-background-orbit is-outer" />
        <span className="decoration-background-orbit is-inner" />
        <span className="decoration-background-core" />
      </div>
    );
  }

  if (node.type === "radar-sweep") {
    return (
      <div aria-hidden="true" className="decoration-node decoration-radar" style={style}>
        <span className="decoration-radar-ring is-outer" />
        <span className="decoration-radar-ring is-middle" />
        <span className="decoration-radar-ring is-inner" />
        <span className="decoration-radar-axis is-horizontal" />
        <span className="decoration-radar-axis is-vertical" />
        <span className="decoration-radar-sweep" />
        <i className="decoration-radar-target is-one" />
        <i className="decoration-radar-target is-two" />
        <i className="decoration-radar-target is-three" />
        <span className="decoration-radar-core" />
      </div>
    );
  }

  if (node.type === "data-stream") {
    return (
      <div aria-hidden="true" className="decoration-node decoration-data-stream" style={style}>
        <span className="decoration-stream-rail is-one"><i /><i /><i /></span>
        <span className="decoration-stream-rail is-two"><i /><i /><i /></span>
        <span className="decoration-stream-rail is-three"><i /><i /><i /></span>
        <span className="decoration-stream-rail is-four"><i /><i /><i /></span>
        <span className="decoration-stream-cap is-left" />
        <span className="decoration-stream-cap is-right" />
      </div>
    );
  }

  if (node.type === "circuit-pulse") {
    return (
      <div aria-hidden="true" className="decoration-node decoration-circuit" style={style}>
        <span className="decoration-circuit-path is-alpha"><i /></span>
        <span className="decoration-circuit-path is-beta"><i /></span>
        <span className="decoration-circuit-path is-gamma"><i /></span>
        <span className="decoration-circuit-path is-delta"><i /></span>
        <span className="decoration-circuit-node is-one" />
        <span className="decoration-circuit-node is-two" />
        <span className="decoration-circuit-node is-three" />
        <span className="decoration-circuit-node is-four" />
        <span className="decoration-circuit-hub"><i /></span>
      </div>
    );
  }

  if (node.type === "energy-core") {
    return (
      <div aria-hidden="true" className="decoration-node decoration-energy-core" style={style}>
        <span className="decoration-energy-halo" />
        <span className="decoration-energy-ring is-outer" />
        <span className="decoration-energy-ring is-middle" />
        <span className="decoration-energy-ring is-inner" />
        <span className="decoration-energy-orbit"><i /><i /><i /></span>
        <span className="decoration-energy-center" />
      </div>
    );
  }

  if (node.type === "industrial-flow") {
    return (
      <div aria-hidden="true" className="decoration-node decoration-industrial-flow" style={style}>
        <span className="decoration-industrial-rail is-top" />
        <span className="decoration-industrial-track">
          <i /><i /><i /><i /><i /><i /><i /><i />
        </span>
        <span className="decoration-industrial-rail is-bottom" />
        <span className="decoration-industrial-bolt is-left" />
        <span className="decoration-industrial-bolt is-right" />
      </div>
    );
  }

  if (node.type === "scan-grid") {
    return (
      <div aria-hidden="true" className="decoration-node decoration-scan-grid" style={style}>
        <span className="decoration-scan-grid-plane" />
        <span className="decoration-scan-beam" />
        <span className="decoration-scan-marker is-one" />
        <span className="decoration-scan-marker is-two" />
        <span className="decoration-scan-marker is-three" />
        <span className="decoration-scan-corner is-top-left" />
        <span className="decoration-scan-corner is-top-right" />
        <span className="decoration-scan-corner is-bottom-left" />
        <span className="decoration-scan-corner is-bottom-right" />
      </div>
    );
  }

  if (isDashboardAccent(node.type)) {
    const Accent = accentViews[dashboardAccents[node.type].family];
    return (
      <div aria-hidden="true" className={"decoration-node decoration-accent decoration-" + node.type} style={style}>
        {hasAccentDrawing(node.type) ? <VectorAccent type={node.type} /> : <Accent type={node.type} />}
      </div>
    );
  }

  if (node.type === "light-divider") {
    return (
      <div aria-hidden="true" className="decoration-node decoration-accent decoration-light-divider" style={style}>
        <span className="accent-track"><i /></span>
        <span className="accent-jewel"><i /></span>
        <span className="accent-track"><i /></span>
      </div>
    );
  }

  if (node.type === "focus-corners") {
    return (
      <div aria-hidden="true" className="decoration-node decoration-accent decoration-focus-corners" style={style}>
        {["nw", "ne", "se", "sw"].map((corner) => (
          <svg key={corner} className={"accent-bracket is-" + corner} viewBox="0 0 64 64" fill="none">
            <path d="M3 53V16L16 3H53" stroke="var(--decoration-border)" strokeWidth="5" />
            <path d="M3 46V16L16 3H46M3 52v6M52 3h6" stroke="currentColor" strokeWidth="4" />
            <path d="M11 47V20L20 11H47L41 17H23L17 23V41Z" fill="var(--decoration-fill)" />
            <path d="M11 42V20L20 11H42" stroke="currentColor" strokeWidth="1.5" opacity=".64" />
            <path d="M3 24V16L16 3H24" stroke="var(--decoration-text)" strokeWidth="2.5" />
          </svg>
        ))}
        {["top", "right", "bottom", "left"].map((edge) => (
          <span className={"accent-sight is-" + edge} key={edge} />
        ))}
      </div>
    );
  }

  if (node.type === "pulse-marker") {
    return (
      <div aria-hidden="true" className="decoration-node decoration-accent decoration-pulse-marker" style={style}>
        <span className="accent-echo" />
        <span className="accent-echo" />
        <span className="accent-beacon" />
      </div>
    );
  }

  if (node.type === "wave-bars") {
    return (
      <div aria-hidden="true" className="decoration-node decoration-accent decoration-wave-bars" style={style}>
        {waveEnvelope.map((height, index) => (
          <i key={index} style={{ height: height + "%", animationDelay: -index * 83 + "ms" }} />
        ))}
      </div>
    );
  }

  if (node.type === "datetime") {
    const formatted = formatClock(timestamp, props.showDate, props.showSeconds);
    return (
      <div className={`decoration-node decoration-datetime${alignClassName}`} style={style}>
        <span className="decoration-datetime-mark" />
        <span className="decoration-datetime-content">
          <small>{props.text}</small>
          {formatted.dateText ? <span>{formatted.dateText}</span> : null}
          <strong>{formatted.timeText}</strong>
        </span>
      </div>
    );
  }

  if (node.type === "section-title") {
    return (
      <div className={`decoration-node decoration-section-title${alignClassName}`} style={style}>
        <span className="decoration-section-mark" />
        <strong>{props.text}</strong>
        <span className="decoration-section-line" />
      </div>
    );
  }

  if (node.type === "card-background") {
    return (
      <div className="decoration-node decoration-card-background" style={style}>
        <span className="decoration-card-scanline" />
        <span className="decoration-corner is-north-west" />
        <span className="decoration-corner is-north-east" />
        <span className="decoration-corner is-south-east" />
        <span className="decoration-corner is-south-west" />
      </div>
    );
  }

  return (
    <div className="decoration-node decoration-icon-background" style={style}>
      <span className="decoration-icon-diamond is-outer" />
      <span className="decoration-icon-diamond is-inner" />
      <strong>{props.text}</strong>
    </div>
  );
});
