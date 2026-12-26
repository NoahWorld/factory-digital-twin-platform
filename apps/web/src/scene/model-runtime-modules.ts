// Keep offline readiness and the single-model viewer on the same lazy module graph.
export const loadModelRuntimeModules = () => Promise.all([
  import("three"),
  import("./model-loader"),
  import("three/examples/jsm/controls/OrbitControls.js"),
  import("three/examples/jsm/environments/RoomEnvironment.js"),
  import("three/examples/jsm/postprocessing/EffectComposer.js"),
  import("three/examples/jsm/postprocessing/RenderPass.js"),
  import("three/examples/jsm/postprocessing/UnrealBloomPass.js"),
  import("three/examples/jsm/postprocessing/OutputPass.js"),
  import("./runtime-selection-outline"),
]);
