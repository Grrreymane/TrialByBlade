// 画在地面上的标记：移动范围、落点、招式的扇形、对手走得到 / 够得着的圈。都贴着台面，出了场地边界就不画。
import * as THREE from 'three';

/** 场地半径：超出这个范围的标记不画（台子外面是低一截的地面或水面）。 */
export const CLIP = { value: 99 };

export const TONE = {
  me: 0x2f4d75,
  meSoft: 0x5f7fa6,
  foe: 0xb5382c,
  gold: 0xb07c1e,
  ink: 0x26221e,
  mute: 0x7a7468,
  white: 0xfffaf0,
};

const VERT = `
  varying vec3 vW;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const FRAG = `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uClip;
  uniform float uGrad;
  uniform float uDash;
  uniform float uTime;
  varying vec3 vW;
  varying vec2 vUv;
  void main() {
    if (length(vW.xz) > uClip) discard;
    float a = uOpacity * mix(1.0, vUv.x, uGrad);
    if (uDash > 0.0) a *= step(0.5, fract(vUv.y * uDash - uTime));
    gl_FragColor = vec4(uColor, a);
    #include <colorspace_fragment>
  }`;

export const MARK_TIME = { value: 0 };

/** 贴地的纯色材质。grad: 0~1，沿半径由淡到浓；dash: 沿边线画成会流动的虚线（每单位几段）。 */
export function markMaterial(color, opacity, { grad = 0, dash = 0, order = 2 } = {}) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uClip: CLIP, uGrad: { value: grad }, uDash: { value: dash }, uTime: MARK_TIME },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  m.userData.order = order;
  return m;
}

function build(positions, uvs, indices) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  return g;
}

/** 扇环：以本地 +X 为正前方，左右各张开 angle/2 度，从 minR 到 maxR。uv.x 是半径上的位置。 */
export function sectorFill(minR, maxR, angle, seg = 40) {
  const pos = [];
  const uv = [];
  const idx = [];
  const half = (Math.min(angle, 360) * Math.PI) / 360;
  const n = Math.max(4, Math.round((seg * angle) / 180));
  for (let i = 0; i <= n; i++) {
    const a = -half + (2 * half * i) / n;
    const c = Math.cos(a);
    const s = Math.sin(a);
    pos.push(c * minR, 0, s * minR, c * maxR, 0, s * maxR);
    uv.push(0.25, i / n, 1, i / n);
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  return build(pos, uv, idx);
}

/** 扇环的边线，线宽 w。uv.y 沿着边线走（给虚线用）。 */
export function sectorOutline(minR, maxR, angle, w = 0.05, seg = 40) {
  const pos = [];
  const uv = [];
  const idx = [];
  const half = (Math.min(angle, 360) * Math.PI) / 360;
  const n = Math.max(4, Math.round((seg * angle) / 180));
  let run = 0;
  const strip = (pts) => {
    const base = pos.length / 3;
    for (let i = 0; i < pts.length; i++) {
      const [x0, z0, x1, z1] = pts[i];
      if (i > 0) run += Math.hypot(x0 - pts[i - 1][0], z0 - pts[i - 1][1]);
      pos.push(x0, 0, z0, x1, 0, z1);
      uv.push(1, run, 1, run);
      if (i < pts.length - 1) idx.push(base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2 + 2);
    }
  };
  const arc = (r) => {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = -half + (2 * half * i) / n;
      pts.push([Math.cos(a) * (r - w / 2), Math.sin(a) * (r - w / 2), Math.cos(a) * (r + w / 2), Math.sin(a) * (r + w / 2)]);
    }
    return pts;
  };
  strip(arc(maxR));
  if (minR > 0.05) strip(arc(minR));
  if (angle < 359) {
    for (const s of [-1, 1]) {
      const a = s * half;
      const c = Math.cos(a);
      const sn = Math.sin(a);
      const nx = -sn * (w / 2);
      const nz = c * (w / 2);
      strip([[c * minR - nx, sn * minR - nz, c * minR + nx, sn * minR + nz], [c * maxR - nx, sn * maxR - nz, c * maxR + nx, sn * maxR + nz]]);
    }
  }
  return build(pos, uv, idx);
}

export const ringGeo = (r, w, seg = 56) => sectorOutline(0, r, 360, w, seg);
export const discGeo = (r, seg = 56) => sectorFill(0, r, 360, seg);

/** 从 a 到 b 的一条带子（世界坐标的 Vector3，y 取 a 的）。 */
export function pathGeo(a, b, w = 0.07) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1e-6;
  const nx = (-dz / len) * (w / 2);
  const nz = (dx / len) * (w / 2);
  return build([a.x - nx, 0, a.z - nz, a.x + nx, 0, a.z + nz, b.x - nx, 0, b.z - nz, b.x + nx, 0, b.z + nz], [1, 0, 1, 0, 1, len, 1, len], [0, 1, 2, 1, 3, 2]);
}

/** 指向本地 +X 的箭头，尖端在 x=tip。 */
export function arrowGeo(tip, len = 0.34, w = 0.3) {
  return build([tip, 0, 0, tip - len, 0, -w / 2, tip - len, 0, w / 2], [1, 0, 1, 0, 1, 0], [0, 1, 2]);
}

export function mark(geometry, material, y = 0.03) {
  const m = new THREE.Mesh(geometry, material);
  m.position.y = y;
  m.renderOrder = material.userData.order ?? 2;
  m.frustumCulled = false;
  return m;
}

/** 清空一个组并释放里面的几何体。 */
export function clearGroup(group) {
  for (let i = group.children.length - 1; i >= 0; i--) {
    const c = group.children[i];
    group.remove(c);
    c.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  }
}
