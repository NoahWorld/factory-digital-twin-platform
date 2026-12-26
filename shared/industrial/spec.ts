/** A machine reads only its instance's values. No timers, network calls or project IDs in a spec. */
export type MachineField = {
  label: string;
  unit: string;
  min: number;
  max: number;
  integer?: boolean;
  /** Bit zero is the first button. Point bindings still send a single integer. */
  bits?: readonly string[];
  initial: number;
};

type Reading = { label: string; value: string };
export type MachineResult = {
  status: string;
  tone: "normal" | "warning" | "danger" | "idle";
  metrics: [Reading, Reading];
  note: string;
};

export type MachineSpec = {
  label: string;
  category: string;
  description: string;
  keywords: string;
  fields: Record<string, MachineField> & { value: MachineField };
  rules?: readonly { left: string; op: "<" | "<="; right: string; message: string }[];
  evaluate: (v: Record<string, number>) => MachineResult;
};

export type MachineProps = {
  title: string;
  accentColor: string;
  display: "panel" | "symbol" | "graphic";
  rotation?: 0 | 90 | 180 | 270;
  stretch?: boolean;
  motion: boolean;
  values: Record<string, number>;
};
