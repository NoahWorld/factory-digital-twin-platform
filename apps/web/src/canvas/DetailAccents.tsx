import "./detail-accents.css";

function CometFrame() {
  return (
    <span className="accent-comet-frame">
      <span className="accent-comet-rim">
        <span className="accent-comet-tail" />
      </span>
    </span>
  );
}

function BeaconPin() {
  return (
    <svg className="accent-map-pin" viewBox="0 0 82 116" fill="none" strokeLinejoin="round">
      <g className="accent-pin-shadow">
        <ellipse cx="41" cy="101" rx="35" ry="11" fill="currentColor" opacity=".12" />
        <ellipse cx="41" cy="101" rx="28" ry="8" stroke="var(--decoration-border)" strokeWidth="2" />
        <ellipse cx="41" cy="101" rx="20" ry="5" fill="var(--decoration-fill)" stroke="currentColor" strokeWidth="2" />
        <ellipse cx="41" cy="101" rx="8" ry="2.5" fill="var(--decoration-text)" />
      </g>
      <g className="accent-pin-body">
        {/* The aperture is transparent so the underlying map stays visible. */}
        <path fill="currentColor" fillRule="evenodd" stroke="var(--decoration-border)" strokeWidth="2.5"
          d="M41 88C32 74 11 55 11 37a30 30 0 1 1 60 0C71 55 50 74 41 88Z
             M41 21a15 15 0 1 0 0 30 15 15 0 1 0 0-30Z" />
        <path d="M41 85C49 72 69 53 69 37Q62 58 41 58Z" fill="var(--decoration-fill)" opacity=".32" />
        <circle cx="41" cy="36" r="15" stroke="var(--decoration-text)" strokeWidth="2" />
        <path d="M17 32Q21 15 38 13" stroke="var(--decoration-text)" strokeWidth="3" strokeLinecap="round" opacity=".9" />
      </g>
    </svg>
  );
}

function OrbitBase() {
  return (
    <>
      <svg className="accent-orbit-disk" viewBox="0 0 260 126" preserveAspectRatio="none" fill="none">
        <ellipse cx="130" cy="97" rx="128" ry="28" fill="currentColor" opacity=".12" />
        <g fill="var(--decoration-fill)" stroke="var(--decoration-border)" strokeWidth="2">
          <path d="M6 89v7a124 25 0 0 0 248 0v-7" />
          <ellipse cx="130" cy="89" rx="124" ry="25" />
          <path d="M19 81v7a111 21 0 0 0 222 0v-7" />
          <ellipse cx="130" cy="81" rx="111" ry="21" />
        </g>
        <path d="M11 96C40 120 220 120 249 96" stroke="currentColor" strokeWidth="2" opacity=".6" />
        <path d="M33 94C69 112 191 112 227 94" stroke="currentColor" strokeWidth="3" />
        <ellipse cx="130" cy="81" rx="78" ry="14" fill="currentColor" fillOpacity=".13" stroke="currentColor" />
        <ellipse cx="130" cy="81" rx="67" ry="11" stroke="var(--decoration-text)" opacity=".38" />
        {/* Rotate in the unprojected circle, then flatten it to the surface of the base. */}
        <g transform="translate(130 81) scale(1 .19)">
          <g className="accent-orbit-track">
            <circle r="96" stroke="currentColor" strokeWidth="11" strokeDasharray="104 23 35 12 95 33" />
            <path d="M-96 0a96 96 0 0 1 13-48M96 0a96 96 0 0 1-13 48"
              stroke="var(--decoration-text)" strokeWidth="15" strokeLinecap="round" />
          </g>
        </g>
        <path d="M115 113h30l-4 4h-22Z" fill="var(--decoration-text)" />
      </svg>
      <span className="accent-orbit-column" />
    </>
  );
}

function HazardBand() {
  return (
    <span className="accent-hazard-band">
      <span className="accent-hazard-stripes" />
    </span>
  );
}

export function DetailAccents({ type }: { type: string }) {
  switch (type) {
    case "comet-frame": return <CometFrame />;
    case "beacon-pin": return <BeaconPin />;
    case "orbit-base": return <OrbitBase />;
    case "hazard-band": return <HazardBand />;
    default: return null;
  }
}
