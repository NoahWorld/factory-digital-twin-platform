import type { MachineProps, MachineResult } from "../../../../../shared/industrial/spec";

export type MachineArtProps = {
  v: MachineProps["values"];
  result: MachineResult;
  motion: boolean;
};
