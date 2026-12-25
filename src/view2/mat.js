// 材质和零件：低多边形、平面着色、真实的光影。石头木头瓦都用哑光材质；大片云影压在太阳光上。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export { THREE, mergeGeometries, mergeVertices };

export const TIME = { value: 0 };
/** 云影：power 为 0 时没有。 */
export const CLOUD = { power: { value: 0 }, scale: { value: 0.05 }, speed: { value: new THREE.Vector2(0.5, 0.2) } };

const CLOUD_GLSL = /* glsl */ `
uniform float uTime; uniform float uCloudPower; uniform float uCloudScale; uniform vec2 uCloudSpeed;
varying vec3 vLjWorld;
float ljHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ljNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ljHash(i), ljHash(i + vec2(1.0, 0.0)), f.x), mix(ljHash(i + vec2(0.0, 1.0)), ljHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float ljCloud(vec2 xz) {
  vec2 p = (xz + uTime * uCloudSpeed) * uCloudScale;
  float n = ljNoise(p) * 0.62 + ljNoise(p * 2.3 + 7.1) * 0.38;
  return 1.0 - uCloudPower * smoothstep(0.4, 0.75, n);
}`;

/** 往一份内置材质里加：云影、随风摆（sway：越高摆得越大）。 */
export function dress(m, { sway = 0, extra = null } = {}) {
  const bend = !sway ? '' : /* glsl */ `{
    vec4 b0 = vec4(0.0, 0.0, 0.0, 1.0);
    #ifdef USE_INSTANCING
      b0 = instanceMatrix * b0;
    #endif
    b0 = modelMatrix * b0;
    float ph = b0.x * 0.9 + b0.z * 1.3;
    float am = ${sway.toFixed(4)} * max(transformed.y, 0.0) * max(transformed.y, 0.0);
    transformed.x += (sin(uTime * 1.3 + ph) * 0.7 + sin(uTime * 2.9 + ph * 2.1) * 0.3) * am;
    transformed.z += cos(uTime * 1.0 + ph * 1.7) * am * 0.6;
  }`;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: TIME, uCloudPower: CLOUD.power, uCloudScale: CLOUD.scale, uCloudSpeed: CLOUD.speed });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec3 vLjWorld;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + bend)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 ljW = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          ljW = instanceMatrix * ljW;
        #endif
        vLjWorld = (modelMatrix * ljW).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + CLOUD_GLSL)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= ljCloud(vLjWorld.xz);`);
    extra?.(sh);
  };
  m.customProgramCacheKey = () => `lj-${sway}-${extra ? extra.key : ''}`;
  if (sway) {
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = TIME;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\n' + bend);
    };
    depth.customProgramCacheKey = () => `lj-depth-${sway}`;
    m.userData.depth = depth;
  }
  return m;
}

const cache = new Map();
/** 哑光材质，同样的参数共用一份。opts: {vc 顶点色, flat 默认平面着色, sway, glow 自发光颜色, power, side, map, alpha} */
export function matte(color = 0xffffff, opts = {}) {
  const key = JSON.stringify([color, opts.vc, opts.flat, opts.sway, opts.glow, opts.power, opts.side, opts.map?.uuid, opts.alpha]);
  if (cache.has(key)) return cache.get(key);
  const m = new THREE.MeshLambertMaterial({
    color, vertexColors: !!opts.vc, flatShading: opts.flat ?? true, side: opts.side ?? THREE.FrontSide, map: opts.map ?? null,
    transparent: opts.alpha !== undefined, opacity: opts.alpha ?? 1,
  });
  if (opts.glow !== undefined) {
    m.emissive = new THREE.Color(opts.glow);
    m.emissiveIntensity = opts.power ?? 1;
  }
  dress(m, { sway: opts.sway ?? 0 });
  cache.set(key, m);
  return m;
}

export function solid(geo, mat, opts = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = opts.receive ?? true;
  if (mat.userData?.depth) m.customDepthMaterial = mat.userData.depth;
  if (opts.at) m.position.set(...opts.at);
  if (opts.rot) m.rotation.set(...opts.rot);
  return m;
}

/** 一批同样的东西一次画完。transforms: Matrix4[]，tints: Color[]（可省）。 */
export function many(geo, mat, transforms, opts = {}) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, transforms.length));
  m.count = transforms.length;
  transforms.forEach((t, i) => m.setMatrixAt(i, t));
  if (opts.tints) {
    opts.tints.forEach((c, i) => m.setColorAt(i, c));
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = opts.receive ?? true;
  m.frustumCulled = false;
  if (mat.userData?.depth) m.customDepthMaterial = mat.userData.depth;
  return m;
}

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler();
export function at(x, y, z, yaw = 0, sx = 1, sy = sx, sz = sx, tiltX = 0, tiltZ = 0) {
  _e.set(tiltX, yaw, tiltZ, 'YXZ');
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(sx, sy, sz));
}

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 一个颜色上下浮动一点（明暗、冷暖、浓淡）。 */
export function jitter(rng, hex, light = 0.05, hue = 0.012, sat = 0.04) {
  const c = new THREE.Color(hex);
  const h = {};
  c.getHSL(h, THREE.SRGBColorSpace);
  return c.setHSL((h.h + (rng() - 0.5) * hue * 2 + 1) % 1, clamp01(h.s + (rng() - 0.5) * sat * 2), clamp01(h.l + (rng() - 0.5) * light * 2), THREE.SRGBColorSpace);
}
export const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** 平滑的二维值噪声（0～1）。 */
export function noise2(seed) {
  const rng = mulberry(seed);
  const N = 128;
  const g = Float32Array.from({ length: N * N }, () => rng());
  const v = (i, j) => g[(((j % N) + N) % N) * N + (((i % N) + N) % N)];
  return (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const tx = x - x0, ty = y - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    return (v(x0, y0) * (1 - sx) + v(x0 + 1, y0) * sx) * (1 - sy) + (v(x0, y0 + 1) * (1 - sx) + v(x0 + 1, y0 + 1) * sx) * sy;
  };
}

// ---------- 造型 ----------

/** 圆角的方块：棱上有一圈小倒角，受光才有那道亮边。 */
export const block = (w, h, d, r = 0.04) => new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 3, h / 3, d / 3));

/** 棱角分明的石头。 */
export function boulder(rng, sx = 1, sy = 0.7, sz = 1) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  const seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)}|${p.getY(i).toFixed(3)}|${p.getZ(i).toFixed(3)}`;
    if (!seen.has(k)) seen.set(k, 0.78 + rng() * 0.36);
    const s = seen.get(k);
    let y = p.getY(i) * s;
    if (y < -0.2) y = -0.2 + (y + 0.2) * 0.25;
    p.setXYZ(i, p.getX(i) * s * sx, (y + 0.2) * sy, p.getZ(i) * s * sz);
  }
  g.computeVertexNormals();
  return g;
}

/** 一簇草。 */
export function tuft(rng, blades = 7, height = 0.24) {
  const pos = [], nor = [];
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + rng() * 0.6;
    const h = height * (0.6 + rng() * 0.6);
    const lean = 0.25 + rng() * 0.5;
    const w = 0.022 + rng() * 0.016;
    const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
    pos.push(px, 0, pz, -px, 0, -pz, Math.cos(a) * h * lean, h, Math.sin(a) * h * lean);
    nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** 给一个几何体涂上单一颜色（合并成一块时用）。 */
export function paint(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  g.computeVertexNormals();
  return g;
}

/** 把几块涂好色的零件并成一块。parts: [geo, color, {at, rot, scale}] */
export function weld(parts) {
  const gs = parts.map(([geo, color, t = {}]) => {
    const g = paint(geo, color);
    if (t.scale) g.scale(...(Array.isArray(t.scale) ? t.scale : [t.scale, t.scale, t.scale]));
    if (t.rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...t.rot)));
    if (t.at) g.translate(...t.at);
    return g;
  });
  const g = mergeGeometries(gs);
  g.computeVertexNormals();
  return g;
}
