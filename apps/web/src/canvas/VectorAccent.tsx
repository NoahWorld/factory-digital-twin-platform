import { accentIllustrations, type AdditionalAccent } from "../../../../shared/accent-illustrations";
import "./vector-accents.css";

const tones = {
  none:"none", light:"var(--decoration-text)", fill:"var(--decoration-fill)",
  accent:"var(--decoration-accent)", border:"var(--decoration-border)",
};

export function VectorAccent({type}:{type:AdditionalAccent}) {
  return <svg className="vector-accent" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    {accentIllustrations[type].map(({d,stroke,paint,weight,effect,delay,opacity},i) =>
      <path key={i} d={d} fill={tones[paint]} stroke={tones[stroke]} strokeWidth={weight}
        vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" pathLength="100"
        className={effect ? "va-"+effect : undefined} style={{animationDelay:-delay+"s",opacity}} />)}
  </svg>;
}
