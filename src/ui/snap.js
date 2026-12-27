// 小像：借台子的渲染器给一个人拍一张，存成图片。同一个人只拍一次。full 拍全身，不然拍头和肩；bare 不拿兵器（大头像里兵器会挡脸）。
import { THREE, CLOUD, AIR, ART_SELF } from '../view/mat.js';
import { make } from '../view/cast.js';
import { Animator } from '../view/animator.js';

const done = new Map();
export function snap(stage, type, { w = 176, h = 176, zoom = 1, turn = -0.62, lift = 0, pitch = 0.16, full = false, bare = false } = {}) {
  const key = `${type}|${w}|${h}|${zoom}|${turn}|${lift}|${full}|${bare}`;
  if (done.has(key)) return done.get(key);
  const r = stage.renderer;
  const scene = new THREE.Scene();
  const f = make(type);
  const a = new Animator(f);
  if (!full) a.calm(true, 0);
  a.update(0.2);
  f.root.rotation.y = turn - Math.PI / 2 + 0.2;
  if (bare) f.weapon.visible = false;
  scene.add(f.root);
  const sun = new THREE.DirectionalLight(0xfff0d8, 3.1);
  sun.position.set(-3, 5, 5);
  const rim = new THREE.DirectionalLight(0x9fc4ff, 1.2);
  rim.position.set(4, 3, -4);
  scene.add(sun, rim, new THREE.HemisphereLight(0xe8eef8, 0x8a7a70, 1.3));
  scene.environment = stage.sky.made.get('yard') ?? stage.scene.environment; // 铁甲、刀刃要有东西可照，不然是黑的
  scene.environmentIntensity = 0.75;
  const tall = f.tall * f.size;
  const cam = new THREE.PerspectiveCamera(20, w / h, 0.1, 50);
  const y = full ? tall * 0.5 : f.joints.head.getWorldPosition(new THREE.Vector3()).y + (f.face - 0.1) * f.size + lift;
  const d = (full ? tall * 3.5 : 2.3 * f.size * Math.max(1, f.joints.shoulderR.position.z / 0.26)) / zoom; // 膀大的人退远一点
  cam.position.set(0, y + Math.sin(pitch) * d, Math.cos(pitch) * d);
  cam.lookAt(0, y, 0);
  const K = 2;
  const rt = new THREE.WebGLRenderTarget(w * K, h * K, { samples: 4, type: THREE.UnsignedByteType });
  // 不管现在在哪个场子，小像都用同一套光
  const was = [CLOUD.power.value, CLOUD.leaf.value, ART_SELF.value, AIR.key.value.clone(), AIR.rim.value.clone()];
  CLOUD.power.value = CLOUD.leaf.value = 0;
  ART_SELF.value = 0.3;
  AIR.key.value.set(0xffffff).multiplyScalar(0.1);
  AIR.rim.value.set(0x9fc4ff);
  const old = r.getRenderTarget(), clear = r.getClearColor(new THREE.Color()).clone(), alpha = r.getClearAlpha(), auto = r.shadowMap.enabled;
  r.shadowMap.enabled = false;
  r.setRenderTarget(rt);
  r.setClearColor(0x000000, 0);
  r.clear();
  r.render(scene, cam);
  const px = new Uint8Array(w * K * h * K * 4);
  r.readRenderTargetPixels(rt, 0, 0, w * K, h * K, px);
  r.setRenderTarget(old);
  r.setClearColor(clear, alpha);
  r.shadowMap.enabled = auto;
  [CLOUD.power.value, CLOUD.leaf.value, ART_SELF.value] = was;
  AIR.key.value.copy(was[3]);
  AIR.rim.value.copy(was[4]);
  rt.dispose();
  const c = document.createElement('canvas');
  c.width = w * K;
  c.height = h * K;
  const x = c.getContext('2d');
  const img = x.createImageData(c.width, c.height);
  const lut = LUT;
  for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) {
    const s = ((c.height - 1 - j) * c.width + i) * 4, t = (j * c.width + i) * 4;
    img.data[t] = lut[px[s]]; img.data[t + 1] = lut[px[s + 1]]; img.data[t + 2] = lut[px[s + 2]]; img.data[t + 3] = px[s + 3];
  }
  x.putImageData(img, 0, 0);
  const url = c.toDataURL('image/webp', 0.9);
  f.dispose();
  done.set(key, url);
  return url;
}
const LUT = Uint8Array.from({ length: 256 }, (_, i) => { const v = i / 255; return Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255); });
