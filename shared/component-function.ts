/** Function bodies are interpreted in the 2D runtime. Never store a sample or connection options. */
export type ComponentFunction = {
  code: string;
  sourceId?: string;
};

export const COMPONENT_FUNCTION_LIMIT = 4096;
