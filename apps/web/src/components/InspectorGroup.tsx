import type { ReactNode } from "react";
import "./inspector-group.css";

type InspectorGroupProps = {
  title: string;
  summary?: string;
  children: ReactNode;
  defaultOpen?: boolean;
  collapsible?: boolean;
  className?: string;
};

// Keep fields mounted when folded so draft values and validation survive.
export function InspectorGroup({ title, summary, children, defaultOpen = false, collapsible = true, className = "" }: InspectorGroupProps) {
  if (!collapsible) return <section className={`inspector-section ${className}`}>
    <div className="inspector-section-title"><strong>{title}</strong>{summary && <span>{summary}</span>}</div>
    {children}
  </section>;
  return <details className={`inspector-group ${className}`} open={defaultOpen}>
    <summary>
      <strong>{title}</strong>
      {summary && <span title={summary}>{summary}</span>}
    </summary>
    <div className="inspector-group-fields">{children}</div>
  </details>;
}
