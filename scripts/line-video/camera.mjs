import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

window.cameraReady = (async () => {
  const bytes = Uint8Array.from(atob(window.model), c => c.charCodeAt(0));
  const { scene: model, animations } = await new GLTFLoader().parseAsync(bytes.buffer, '');
  const scene = new T.Scene();
  scene.add(model);
  if (!scene.getObjectByName('transfer_shuttle') || animations[0]?.name !== 'U2_Assembly') {
    throw Error('需要带 U2_Assembly 动画的 SMT-U2 模型');
  }
  const mixer = new T.AnimationMixer(scene);
  mixer.clipAction(animations[0]).play();
  mixer.setTime(0);
  const shuttle = scene.getObjectByName('transfer_shuttle');
  const board = model.children.find(n => /^PCB_/.test(n.name) && n.scale.x > .5 &&
    Math.abs(n.position.z - shuttle.position.z) < .01 && n.position.x > 3.3);
  if (!board) throw Error('SMT-U2 横移托架缺少在板');
  const renderer = new T.WebGLRenderer({ antialias: true });
  renderer.setSize(640, 360);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .78;
  scene.environment = new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = .56;
  const light = new T.DirectionalLight(0xfff8f0, 2);
  light.position.set(-1, 6, 2);
  scene.add(light, new T.HemisphereLight(0xffffff, 0x888888, 1.1));
  scene.background = new T.Color(0xb7bdbf);
  const floor = new T.GridHelper(40, 80, 0x8e999c, 0x9fa7aa);
  scene.add(floor);
  const camera = new T.PerspectiveCamera(44, 16 / 9, .1, 40);
  camera.position.set(6.55, 3.98, 1.4);
  camera.lookAt(2.97, .89, .0);
  window.capture = z => {
    shuttle.position.z = z;
    board.position.z = z;
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/jpeg', .92).split(',')[1];
  };
})();
