// 各色人物的头、帽子、兵器和披挂：低多边形，一片一片上色，和三个主角的画法一个路子。
// 坐标和身架一样：朝前 +X，上 +Y，右 +Z，单位米。头的原点在脖子根。
import { THREE, lively, lay, surfOf, mulberry } from './mat.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _a = V(0, 0, 0), _b = V(0, 0, 0), _n = V(0, 0, 0);

const STEEL = 0xe2e6ea, STEEL2 = 0xb4b9c0, IRON = 0x7d808a, WOOD = 0x7b5a40, WRAP = 0x4a3326, GOLD = 0xe0b45c;
/** 看颜色就知道是什么材料的。 */
const METAL = new Map([
  ...[STEEL, STEEL2, 0x9aa0a8].map((c) => [c, 'steel']), ...[IRON, 0x64666f, 0x9094a0, 0x6b6a70, 0x54535a].map((c) => [c, 'iron']),
  ...[GOLD, 0xd9a94a, 0xf0c95c, 0xe6b54c].map((c) => [c, 'gold']), [WOOD, 'wood'], [WRAP, 'leather'],
]);

/** 攒三角形。每一片的颜色抖一点，朝下的暗、朝上的亮，像画上去的。 */
export class Clay {
  constructor(seed = 1) {
    this.p = [];
    this.c = [];
    this.s = [];
    this.rng = mulberry(seed);
    this.m = 'fur'; // 接下来捏的是什么材料（铁、金、木这些看颜色就认得出来，见 METAL）
  }
  /** 换一种材料接着捏。 */
  as(kind) { this.m = kind; return this; }
  tri(a, b, c, hex, center, flat = 0) {
    _a.subVectors(b, a);
    _b.subVectors(c, a);
    _n.crossVectors(_a, _b).normalize();
    if (center) {
      const mx = (a.x + b.x + c.x) / 3 - center.x, my = (a.y + b.y + c.y) / 3 - center.y, mz = (a.z + b.z + c.z) / 3 - center.z;
      if (_n.x * mx + _n.y * my + _n.z * mz < 0) { [b, c] = [c, b]; _n.negate(); }
    }
    this.p.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    const col = new THREE.Color(hex);
    const s = flat ? 1 : (0.93 + 0.13 * _n.y + 0.05 * _n.x) * (0.96 + this.rng() * 0.08);
    for (let i = 0; i < 3; i++) this.c.push(col.r * s, col.g * s, col.b * s);
    const k = surfOf(flat ? 'glaze' : METAL.get(hex) ?? this.m); // 眼睛是亮的
    for (let i = 0; i < 3; i++) this.s.push(...k);
  }
  quad(a, b, c, d, hex, center, flat) {
    this.tri(a, b, c, hex, center, flat);
    this.tri(a, c, d, hex, center, flat);
  }
  /**
   * 沿一根轴一圈一圈搭。rings: [x, y, 半宽, 半高]…（axis 'x' 时朝前长；'y' 时 rings 是 [y, x, 半宽z, 半深x]，朝上长）。
   * color: 颜色，或 (第几段, 高低 -1～1, 左右 -1～1) => 颜色。
   */
  loft(rings, color, { n = 8, axis = 'x', caps = true, z = 0, power = 1 } = {}) {
    const f = typeof color === 'function' ? color : () => color;
    const pt = (r, k) => {
      const a = (k / n) * Math.PI * 2;
      const e = (v) => Math.sign(v) * Math.abs(v) ** power;
      return axis === 'x' ? V(r[0], r[1] + r[3] * e(Math.cos(a)), z + r[2] * e(Math.sin(a))) : V(r[1] + r[3] * e(Math.cos(a)), r[0], z + r[2] * e(Math.sin(a)));
    };
    const mid = (r) => (axis === 'x' ? V(r[0], r[1], z) : V(r[1], r[0], z));
    for (let i = 0; i < rings.length - 1; i++) {
      const A = rings[i], B = rings[i + 1];
      const c = mid(A).add(mid(B)).multiplyScalar(0.5);
      for (let k = 0; k < n; k++) {
        const a = ((k + 0.5) / n) * Math.PI * 2;
        this.quad(pt(A, k), pt(A, k + 1), pt(B, k + 1), pt(B, k), f(i, Math.cos(a), Math.sin(a)), c);
      }
    }
    if (caps) for (const [r, i, s] of [[rings[0], 0, 1], [rings[rings.length - 1], rings.length - 2, -1]]) {
      const o = mid(r);
      const inside = mid(rings[s > 0 ? 1 : rings.length - 2]);
      for (let k = 0; k < n; k++) {
        const a = ((k + 0.5) / n) * Math.PI * 2;
        this.tri(o, pt(r, k), pt(r, k + 1), f(i, Math.cos(a), Math.sin(a)), inside);
      }
    }
    return this;
  }
  /** 两边各来一个。 */
  pair(fn) { fn(1); fn(-1); return this; }
  /** 尖耳朵：根在 at，尖在 tip，w 半宽，t 厚；in 是耳朵里面的颜色（朝前）。 */
  ear(at, tip, w, t, hex, inner, side = 1) {
    const A = V(...at), T = V(...tip);
    const up = T.clone().sub(A);
    const across = V(0, 0, side).addScaledVector(up, -up.z * side / up.lengthSq()).normalize();
    const front = V().crossVectors(across, up).normalize();
    if (front.x < 0) front.negate();
    const m = A.clone().lerp(T, 0.42);
    const l = m.clone().addScaledVector(across, w), r = m.clone().addScaledVector(across, -w);
    const f = m.clone().addScaledVector(front, t * 0.2), b = m.clone().addScaledVector(front, -t);
    const bl = A.clone().addScaledVector(across, w * 0.75), br = A.clone().addScaledVector(across, -w * 0.75);
    const c = m.clone().addScaledVector(front, -t * 0.3);
    this.tri(T, l, f, inner, c); this.tri(T, f, r, inner, c);
    this.tri(A, f, l, inner, c); this.tri(A, r, f, inner, c); this.tri(A, l, bl, hex, c); this.tri(A, br, r, hex, c);
    this.tri(T, b, l, hex, c); this.tri(T, r, b, hex, c); this.tri(b, bl, l, hex, c); this.tri(b, r, br, hex, c); this.tri(b, br, bl, hex, c);
    return this;
  }
  /** 一根越来越细的管子（角、尾、绳）。pts: [[x,y,z]…]，rs: 每点半径。 */
  tube(pts, rs, color, n = 5) {
    const f = typeof color === 'function' ? color : () => color;
    const P = pts.map((p) => V(...p));
    const rings = P.map((p, i) => {
      const d = (P[i + 1] ?? p).clone().sub(P[i - 1] ?? p).normalize();
      const ref = Math.abs(d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0);
      const u = V().crossVectors(d, ref).normalize(), w = V().crossVectors(d, u);
      return Array.from({ length: n }, (_, k) => {
        const a = (k / n) * Math.PI * 2;
        return p.clone().addScaledVector(u, Math.cos(a) * rs[i]).addScaledVector(w, Math.sin(a) * rs[i]);
      });
    });
    for (let i = 0; i < P.length - 1; i++) {
      const c = P[i].clone().lerp(P[i + 1], 0.5);
      for (let k = 0; k < n; k++) {
        if (rs[i + 1] < 0.002) this.tri(rings[i][k], rings[i][(k + 1) % n], P[i + 1], f(i), c);
        else this.quad(rings[i][k], rings[i][(k + 1) % n], rings[i + 1][(k + 1) % n], rings[i + 1][k], f(i), c);
      }
    }
    for (const [i, j] of [[0, 1], [P.length - 1, P.length - 2]]) if (rs[i] >= 0.002) for (let k = 0; k < n; k++) this.tri(P[i], rings[i][k], rings[i][(k + 1) % n], f(Math.min(i, P.length - 2)), P[j]);
    return this;
  }
  ball(at, r, hex, squash = [1, 1, 1], detail = 0) {
    const g = new THREE.IcosahedronGeometry(r, detail);
    const p = g.attributes.position;
    const c = V(...at);
    for (let i = 0; i < p.count; i += 3) {
      const t = [0, 1, 2].map((k) => V(p.getX(i + k) * squash[0] + c.x, p.getY(i + k) * squash[1] + c.y, p.getZ(i + k) * squash[2] + c.z));
      this.tri(t[0], t[1], t[2], hex, c);
    }
    return this;
  }
  box(at, size, hex, rot = [0, 0, 0]) {
    const g = new THREE.BoxGeometry(...size).toNonIndexed();
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)));
    const p = g.attributes.position;
    const c = V(...at);
    for (let i = 0; i < p.count; i += 3) {
      const t = [0, 1, 2].map((k) => V(p.getX(i + k) + c.x, p.getY(i + k) + c.y, p.getZ(i + k) + c.z));
      this.tri(t[0], t[1], t[2], hex, c);
    }
    return this;
  }
  /** 一对斜着的眼睛：x,y 位置，z 左右分开多少，s 大小，glow 眼白的颜色；眉毛压下来显得凶。 */
  eyes(x, y, z, s, { white = 0xf3e6c8, dark = 0x1c1614, brow = null, slant = 0.4, turn = 0.5 } = {}) {
    return this.pair((k) => {
      const at = (dx, dy, dz) => V(x + dx * s - Math.abs(dz) * s * turn, y + dy * s, k * (z + dz * s));
      const q = [at(0, 0.1 - slant * 0.4, -0.9), at(0.02, 0.55, 0.1), at(0, 0.3 + slant, 1), at(0.02, -0.45, 0.2)];
      const c = V(x - 0.2, y, k * z);
      this.tri(q[0], q[1], q[3], white, c, 1); this.tri(q[1], q[2], q[3], white, c, 1);
      const d = [at(0.06, 0.05, -0.35), at(0.08, 0.5, 0.05), at(0.06, 0.25, 0.45), at(0.08, -0.4, 0.1)];
      this.tri(d[0], d[1], d[3], dark, c, 1); this.tri(d[1], d[2], d[3], dark, c, 1);
      if (brow !== null) {
        const b = [at(0.16, 0.35 - slant * 0.6, -1.2), at(0.18, 1.05, 0), at(0.1, 1.0 + slant, 1.3), at(0.2, 0.55 + slant * 0.2, 0.1)];
        this.tri(b[0], b[1], b[3], brow, c); this.tri(b[1], b[2], b[3], brow, c);
      }
    });
  }
  geo(scale = 1, at = [0, 0, 0]) {
    const g = new THREE.BufferGeometry();
    const p = Float32Array.from(this.p, (v, i) => v * scale + at[i % 3]);
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aSurf', new THREE.BufferAttribute(Uint8Array.from(this.s), 4, true));
    lay(g, 0.5);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

/** 这些零件用的材质：每个人物一份（闪白、淡出各管各的）。 */
export function clayMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  m.userData.art = lively(m, { surf: 'attr' });
  return m;
}

const neck = (c, r, hex, x = -0.02) => c.loft([[-0.14, x - 0.02, r * 1.05, r], [0.02, x, r, r * 0.95], [0.14, x + 0.01, r * 0.9, r * 0.9]], hex, { axis: 'y', caps: false, n: 7 });

/** 每种头：画到 Clay 上。 */
export const HEADS = {
  monkey(c, { fur = 0x7d5a3c, face = 0xdba98a } = {}) {
    neck(c, 0.085, fur);
    c.loft([[-0.12, 0.17, 0.06, 0.07], [-0.07, 0.185, 0.125, 0.13], [0.02, 0.195, 0.15, 0.155], [0.09, 0.19, 0.135, 0.145], [0.12, 0.185, 0.105, 0.115]], (i, v) => (v < -0.6 ? 0x6b4c33 : fur));
    c.loft([[0.11, 0.175, 0.105, 0.105], [0.135, 0.17, 0.085, 0.085]], (i, v) => (v > 0.55 ? 0xc9967a : face));
    c.loft([[0.115, 0.12, 0.078, 0.058], [0.17, 0.115, 0.066, 0.05], [0.188, 0.115, 0.035, 0.028]], (i, v) => (v < -0.2 ? 0xc79376 : 0xe5b698));
    c.pair((k) => c.loft([[0.0, 0.185, 0.012, 0.03], [0.012, 0.185, 0.03, 0.055], [0.03, 0.185, 0.02, 0.04]], face, { z: k * 0.165, n: 6 }));
    c.box([0.128, 0.225, 0], [0.035, 0.028, 0.17], 0x5e432d);
    c.eyes(0.139, 0.19, 0.045, 0.026, {});
    c.box([0.186, 0.135, 0], [0.012, 0.014, 0.03], 0x5a3628);
    c.ear([-0.02, 0.32, 0], [-0.08, 0.45, 0], 0.05, 0.05, fur, fur);
  },
  rabbit(c, { fur = 0xd9d2c8, inner = 0xdcb3aa, dark = 0xb9afa4 } = {}) {
    neck(c, 0.075, fur);
    c.loft([[-0.11, 0.16, 0.06, 0.07], [-0.06, 0.175, 0.115, 0.12], [0.03, 0.18, 0.125, 0.13], [0.1, 0.16, 0.1, 0.1], [0.155, 0.135, 0.062, 0.062], [0.18, 0.13, 0.03, 0.03]], (i, v) => (v < -0.5 ? 0xece6dd : i > 2 ? 0xe6dfd5 : fur));
    c.pair((k) => c.ear([-0.02, 0.27, k * 0.055], [-0.13, 0.7, k * 0.13], 0.058, 0.035, fur, inner, k));
    c.eyes(0.105, 0.19, 0.082, 0.028, { white: 0x8c2f28, dark: 0x1c1110, turn: 1.2, brow: dark });
    c.box([0.182, 0.145, 0], [0.018, 0.018, 0.028], 0xc77d78);
    c.pair((k) => c.ball([0.13, 0.115, k * 0.045], 0.04, 0xf1ebe2));
    c.box([0.176, 0.098, 0], [0.012, 0.03, 0.022], 0xfaf6ee);
  },
  turtle(c, { fur = 0x6f8a63, dark = 0x4f6a4a, belly = 0xc9c48f } = {}) {
    c.loft([[-0.14, -0.03, 0.085, 0.08], [0.02, 0.0, 0.078, 0.075], [0.12, 0.03, 0.08, 0.075]], (i, v) => (v > 0 ? belly : fur), { axis: 'y', caps: false, n: 7 });
    c.loft([[-0.1, 0.15, 0.05, 0.05], [-0.06, 0.165, 0.1, 0.095], [0.04, 0.175, 0.118, 0.105], [0.12, 0.165, 0.1, 0.085], [0.18, 0.145, 0.06, 0.055], [0.205, 0.12, 0.022, 0.03]], (i, v) => (v < -0.35 ? belly : v > 0.8 ? dark : fur));
    c.box([0.17, 0.118, 0], [0.09, 0.008, 0.1], 0x33432f);
    c.eyes(0.115, 0.2, 0.088, 0.028, { white: 0xe8d27a, turn: 1.1, brow: dark });
    c.pair((k) => c.box([0.2, 0.158, k * 0.016], [0.01, 0.01, 0.008], 0x2a3626));
  },
  rat(c, { fur = 0x8d8580, inner = 0xcfa39a } = {}) {
    neck(c, 0.07, fur);
    c.loft([[-0.1, 0.15, 0.06, 0.06], [-0.05, 0.165, 0.11, 0.11], [0.03, 0.165, 0.11, 0.11], [0.1, 0.14, 0.078, 0.075], [0.18, 0.115, 0.045, 0.043], [0.235, 0.11, 0.022, 0.022]], (i, v) => (v < -0.4 ? 0xb8aea6 : i > 2 ? 0x9b918b : fur));
    c.ball([0.245, 0.115, 0], 0.024, 0xc4716a);
    c.pair((k) => {
      c.loft([[-0.03, 0.29, 0.02, 0.03], [-0.02, 0.3, 0.085, 0.09], [-0.005, 0.3, 0.07, 0.075]], (i) => (i ? inner : fur), { z: k * 0.115, n: 7 });
    });
    c.eyes(0.1, 0.178, 0.07, 0.024, { white: 0xefdca0, turn: 1.2, brow: 0x5c5550 });
    c.pair((k) => c.tube([[0.2, 0.105, k * 0.03], [0.21, 0.12, k * 0.11]], [0.004, 0.001], 0x3b3532, 3));
    c.box([0.215, 0.083, 0], [0.012, 0.028, 0.018], 0xf6efdd);
  },
  bear(c, { fur = 0x7a5238, muzzle = 0xb78d66, dark = 0x573a28 } = {}) {
    neck(c, 0.12, fur);
    c.loft([[-0.14, 0.17, 0.09, 0.09], [-0.08, 0.19, 0.16, 0.16], [0.03, 0.2, 0.175, 0.17], [0.1, 0.18, 0.145, 0.14], [0.135, 0.165, 0.105, 0.105]], (i, v) => (v < -0.65 ? dark : fur));
    c.loft([[0.12, 0.13, 0.095, 0.08], [0.19, 0.125, 0.075, 0.062], [0.225, 0.125, 0.05, 0.045]], (i, v) => (v < -0.4 ? 0x9a7452 : muzzle));
    c.box([0.228, 0.155, 0], [0.028, 0.03, 0.055], 0x2b1d17);
    c.pair((k) => c.loft([[-0.035, 0.345, 0.03, 0.03], [-0.02, 0.35, 0.062, 0.062], [0.012, 0.35, 0.045, 0.045]], (i) => (i ? muzzle : fur), { z: k * 0.125, n: 7 }));
    c.eyes(0.13, 0.215, 0.075, 0.03, { brow: dark, white: 0xe8cf9b });
  },
  cat(c, { fur = 0x35323a, eye = 0xe9c84a, dark = 0x232028 } = {}) {
    neck(c, 0.075, fur);
    c.loft([[-0.11, 0.16, 0.06, 0.065], [-0.05, 0.18, 0.12, 0.12], [0.04, 0.18, 0.128, 0.12], [0.1, 0.165, 0.1, 0.095], [0.135, 0.15, 0.06, 0.06]], (i, v) => (v < -0.5 ? 0x4a464f : fur));
    c.loft([[0.12, 0.13, 0.055, 0.04], [0.165, 0.128, 0.035, 0.027]], 0x55505a);
    c.pair((k) => c.ear([0.0, 0.27, k * 0.075], [-0.02, 0.43, k * 0.11], 0.055, 0.045, fur, 0x7a5560, k));
    c.eyes(0.122, 0.185, 0.058, 0.032, { white: eye, dark: 0x141014, slant: 0.55 });
    c.box([0.168, 0.143, 0], [0.012, 0.012, 0.02], 0xb06a6a);
    // 蒙面巾
    c.loft([[0.0, 0.1, 0.12, 0.06], [0.1, 0.1, 0.095, 0.06], [0.18, 0.105, 0.045, 0.045]], dark, { n: 6 });
  },
  goat(c, { fur = 0xd8ccb4, horn = 0x7b6a55, dark = 0xa89a80 } = {}) {
    neck(c, 0.08, fur);
    c.loft([[-0.11, 0.17, 0.055, 0.06], [-0.05, 0.185, 0.105, 0.11], [0.04, 0.18, 0.105, 0.11], [0.12, 0.15, 0.075, 0.08], [0.19, 0.12, 0.052, 0.052], [0.215, 0.11, 0.035, 0.035]], (i, v) => (v > 0.7 && i > 1 ? 0xeee4cf : fur));
    c.pair((k) => {
      c.tube([[0.0, 0.27, k * 0.05], [-0.05, 0.38, k * 0.08], [-0.15, 0.42, k * 0.12], [-0.23, 0.36, k * 0.15], [-0.24, 0.28, k * 0.16]], [0.036, 0.032, 0.026, 0.017, 0.001], (i) => (i % 2 ? horn : 0x8c7a62), 6);
      c.ear([-0.02, 0.2, k * 0.1], [-0.05, 0.16, k * 0.25], 0.035, 0.03, fur, 0xd6a08e, k);
    });
    c.eyes(0.1, 0.19, 0.07, 0.024, { white: 0xe9c96a, turn: 1.1, brow: dark });
    c.tube([[0.17, 0.085, 0], [0.165, 0.0, 0], [0.13, -0.1, 0]], [0.035, 0.028, 0.001], 0xf0e8d6, 5);
    c.box([0.213, 0.125, 0], [0.012, 0.016, 0.04], 0x6d5246);
  },
  ox(c, { fur = 0x5b4437, muzzle = 0xb39580, horn = 0xd9cdb2 } = {}) {
    neck(c, 0.125, fur);
    c.loft([[-0.13, 0.18, 0.08, 0.09], [-0.07, 0.2, 0.145, 0.15], [0.03, 0.2, 0.15, 0.145], [0.11, 0.165, 0.115, 0.12], [0.17, 0.13, 0.088, 0.09]], (i, v) => (v > 0.8 && i > 1 ? 0x74594a : v < -0.6 ? 0x483529 : fur));
    c.loft([[0.16, 0.115, 0.098, 0.078], [0.215, 0.105, 0.09, 0.07], [0.235, 0.105, 0.06, 0.045]], (i, v) => (v < -0.4 ? 0x9b7f6c : muzzle));
    c.pair((k) => {
      c.tube([[-0.01, 0.29, k * 0.1], [0.0, 0.32, k * 0.22], [0.03, 0.4, k * 0.3], [0.06, 0.5, k * 0.29]], [0.045, 0.04, 0.027, 0.001], (i) => (i > 1 ? 0x8a7a63 : horn), 6);
      c.ear([-0.04, 0.23, k * 0.14], [-0.06, 0.18, k * 0.28], 0.045, 0.03, fur, 0xb08474, k);
      c.box([0.238, 0.13, k * 0.035], [0.012, 0.022, 0.02], 0x3a2a22);
    });
    c.tube([[0.235, 0.1, -0.03], [0.262, 0.065, -0.026], [0.27, 0.05, 0], [0.262, 0.065, 0.026], [0.235, 0.1, 0.03]], [0.009, 0.009, 0.009, 0.009, 0.009], 0xd2a84c, 4);
    c.eyes(0.135, 0.215, 0.092, 0.028, { brow: 0x3a2a22, white: 0xe9d9b0, turn: 0.8 });
  },
  boar(c, { fur = 0x4a3d3a, snout = 0xb07a70, tusk = 0xf0e4c8, mane = 0x2a2220 } = {}) {
    neck(c, 0.13, fur);
    c.loft([[-0.14, 0.18, 0.09, 0.1], [-0.08, 0.2, 0.155, 0.165], [0.03, 0.195, 0.165, 0.165], [0.11, 0.16, 0.125, 0.13], [0.2, 0.125, 0.085, 0.082]], (i, v) => (v < -0.6 ? 0x3a2f2d : v > 0.75 ? 0x584945 : fur));
    c.loft([[0.19, 0.12, 0.08, 0.075], [0.25, 0.12, 0.078, 0.072], [0.262, 0.12, 0.055, 0.05]], snout);
    c.pair((k) => {
      c.box([0.264, 0.125, k * 0.025], [0.01, 0.03, 0.018], 0x54302c);
      c.tube([[0.17, 0.075, k * 0.085], [0.2, 0.09, k * 0.135], [0.215, 0.17, k * 0.15]], [0.024, 0.02, 0.001], tusk, 5);
      c.ear([-0.02, 0.3, k * 0.11], [-0.03, 0.42, k * 0.17], 0.052, 0.04, fur, 0x8a5a54, k);
    });
    for (let i = 0; i < 5; i++) c.ear([0.07 - i * 0.06, 0.34 - i * 0.012, 0], [0.03 - i * 0.07, 0.47 - i * 0.02, 0], 0.02, 0.05, mane, mane);
    c.eyes(0.125, 0.215, 0.085, 0.03, { white: 0xf0c04a, brow: mane, turn: 0.7, slant: 0.55 });
  },
  lion(c, { fur = 0xcf9a52, mane = 0x8a4a24, muzzle = 0xe8c894, dark = 0x5f3016 } = {}) {
    neck(c, 0.13, fur);
    // 鬃毛：一圈一圈往外炸的尖片
    for (const [n, r0, r1, x, back, hex] of [[13, 0.13, 0.33, 0.02, -0.1, mane], [11, 0.12, 0.27, 0.07, -0.02, 0xa8622f], [12, 0.12, 0.33, -0.07, -0.18, dark]]) {
      for (let i = 0; i < n; i++) {
        const a = ((i + (n % 2 ? 0 : 0.5)) / n) * Math.PI * 2;
        const w = (Math.PI / n) * 1.25;
        const p = (t, r, xx) => V(xx, 0.18 + Math.cos(t) * r, Math.sin(t) * r);
        const L = r1 * (0.9 + c.rng() * 0.22) * (Math.cos(a) < -0.5 ? 1.2 : 1);
        const A = p(a - w, r0, x), B = p(a + w, r0, x), T = p(a, L, x + back * 0.6), K = p(a, r0 * 1.15, x + back), F = p(a, (r0 + L) * 0.52, x + 0.03);
        const o = V(x + back * 0.4, 0.18 + Math.cos(a) * r0, Math.sin(a) * r0);
        c.tri(A, F, T, hex, o); c.tri(F, B, T, hex, o); c.tri(A, B, F, hex, o); c.tri(A, T, K, hex, o); c.tri(B, K, T, hex, o);
      }
    }
    c.loft([[-0.02, 0.185, 0.13, 0.13], [0.07, 0.185, 0.14, 0.14], [0.13, 0.175, 0.11, 0.11], [0.16, 0.165, 0.08, 0.08]], (i, v) => (v < -0.6 ? muzzle : fur));
    c.loft([[0.14, 0.13, 0.085, 0.065], [0.21, 0.125, 0.072, 0.052], [0.235, 0.125, 0.045, 0.035]], (i, v) => (v < -0.3 ? 0xf2dcb4 : muzzle));
    c.box([0.232, 0.155, 0], [0.03, 0.028, 0.055], 0x4a241a);
    c.box([0.17, 0.2, 0], [0.09, 0.03, 0.05], 0xb98343, [0, 0, -0.35]);
    c.tube([[0.2, 0.08, 0], [0.19, 0.0, 0], [0.15, -0.08, 0]], [0.045, 0.035, 0.001], mane, 5);
    c.pair((k) => c.loft([[0.0, 0.335, 0.02, 0.02], [0.012, 0.34, 0.046, 0.046], [0.035, 0.34, 0.03, 0.03]], (i) => (i ? 0xe0b27a : fur), { z: k * 0.12, n: 6 }));
    c.eyes(0.158, 0.205, 0.07, 0.03, { white: 0xffd76a, brow: dark, slant: 0.5 });
  },
  deer(c, { fur = 0xb08a63, light = 0xe6d3b4, horn = 0x9b8468 } = {}) {
    neck(c, 0.08, fur);
    c.loft([[-0.11, 0.18, 0.055, 0.06], [-0.05, 0.195, 0.105, 0.11], [0.04, 0.19, 0.105, 0.105], [0.12, 0.155, 0.07, 0.072], [0.2, 0.125, 0.045, 0.045], [0.225, 0.12, 0.028, 0.028]], (i, v) => (v < -0.45 ? light : v > 0.75 && i > 1 ? 0x8d6b4a : fur));
    c.ball([0.23, 0.128, 0], 0.022, 0x2c201b);
    c.pair((k) => {
      const main = [[-0.01, 0.28, k * 0.045], [-0.06, 0.42, k * 0.13], [-0.08, 0.58, k * 0.24], [-0.02, 0.76, k * 0.27]];
      c.tube(main, [0.023, 0.02, 0.016, 0.001], horn, 5);
      c.tube([[-0.055, 0.41, k * 0.125], [0.05, 0.5, k * 0.15]], [0.016, 0.001], 0xb9a282, 4);
      c.tube([[-0.075, 0.52, k * 0.2], [-0.17, 0.66, k * 0.2]], [0.015, 0.001], 0xb9a282, 4);
      c.tube([[-0.08, 0.58, k * 0.24], [-0.1, 0.7, k * 0.38]], [0.014, 0.001], 0xb9a282, 4);
      c.ear([-0.04, 0.22, k * 0.1], [-0.09, 0.27, k * 0.27], 0.045, 0.035, fur, 0xe0b49a, k);
    });
    c.eyes(0.1, 0.2, 0.07, 0.027, { white: 0xf1e7cf, turn: 1.1, brow: 0x7c5c3f });
  },
  crane(c, { fur = 0xeeece6, black = 0x26252c, beak = 0xb7a36a, crown = 0xc23a2e } = {}) {
    c.loft([[-0.16, -0.03, 0.15, 0.13], [-0.03, -0.03, 0.135, 0.12], [0.03, -0.02, 0.075, 0.075], [0.18, 0.02, 0.05, 0.05], [0.31, 0.05, 0.052, 0.052]], (i) => (i < 2 ? fur : black), { axis: 'y', caps: false, n: 8 });
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; c.ear([Math.cos(a) * 0.09 - 0.02, 0.02, Math.sin(a) * 0.1], [Math.cos(a) * 0.17 - 0.02, -0.12, Math.sin(a) * 0.19], 0.05, 0.03, fur, 0xd9d6ce); }
    c.loft([[-0.06, 0.36, 0.03, 0.035], [-0.02, 0.37, 0.075, 0.07], [0.06, 0.37, 0.08, 0.072], [0.13, 0.355, 0.05, 0.046], [0.16, 0.35, 0.028, 0.028]], (i, v) => (v < -0.4 ? black : fur));
    c.loft([[-0.01, 0.41, 0.03, 0.025], [0.05, 0.425, 0.052, 0.03], [0.11, 0.405, 0.03, 0.022]], crown, { n: 6 });
    c.loft([[0.14, 0.352, 0.03, 0.028], [0.28, 0.34, 0.017, 0.016], [0.42, 0.325, 0.003, 0.004]], (i, v) => (v < 0 ? 0x93814f : beak), { n: 6 });
    c.eyes(0.1, 0.378, 0.058, 0.02, { white: 0xe9b84a, turn: 1.4, brow: black });
    c.ear([-0.05, 0.38, 0], [-0.24, 0.44, 0], 0.03, 0.03, black, black);
  },
};

/** 头上戴的。r 头有多大。 */
export const HATS = {
  band(c, { hex = 0xb5382c, y = 0.255, r = 0.152, x = 0.015 } = {}) {
    c.loft([[y - 0.02, x, r, r * 1.02], [y + 0.022, x, r * 0.98, r]], hex, { axis: 'y', caps: false, n: 8 });
    c.tube([[x - r, y, 0.02], [x - r - 0.12, y - 0.06, 0.05], [x - r - 0.2, y - 0.16, 0.06]], [0.022, 0.02, 0.004], hex, 4);
    c.tube([[x - r, y, -0.02], [x - r - 0.09, y - 0.1, -0.02], [x - r - 0.13, y - 0.21, -0.03]], [0.022, 0.018, 0.004], hex, 4);
  },
  straw(c, { hex = 0xcdb074, y = 0.3, r = 0.34, x = 0.01 } = {}) {
    c.loft([[y - 0.05, x, r, r], [y - 0.02, x, r * 0.98, r * 0.98], [y + 0.07, x, r * 0.5, r * 0.5], [y + 0.16, x, 0.02, 0.02]], (i, v, s) => ((Math.round((Math.atan2(s, v) / Math.PI) * 5) + i) % 2 ? hex : 0xb99a5e), { axis: 'y', n: 10 });
  },
  helm(c, { hex = 0x6b6a70, y = 0.27, r = 0.165, x = 0, plume = 0xb5382c } = {}) {
    c.loft([[y - 0.06, x, r * 1.12, r * 1.14], [y - 0.03, x, r * 1.02, r * 1.04], [y + 0.06, x, r * 0.8, r * 0.8], [y + 0.13, x, 0.03, 0.03]], (i) => (i ? hex : 0x54535a), { axis: 'y', n: 8 });
    c.tube([[x, y + 0.12, 0], [x - 0.02, y + 0.22, 0], [x - 0.13, y + 0.25, 0], [x - 0.2, y + 0.14, 0]], [0.014, 0.03, 0.028, 0.004], plume, 5);
  },
  cap(c, { hex = 0x5b6b57, y = 0.27, r = 0.13, x = -0.01 } = {}) {
    c.loft([[y - 0.03, x, r * 1.05, r * 1.05], [y + 0.02, x, r, r], [y + 0.09, x, r * 0.72, r * 0.72], [y + 0.1, x, 0.02, 0.02]], hex, { axis: 'y', n: 7 });
  },
};


/** 兵器：握在手心，+X 朝尖。返回 {tip, base}。 */
export const ARMS = {
  saber(c, k = 1) {
    c.tube([[-0.16, 0, 0], [0.09, 0, 0]], [0.018, 0.018], WRAP, 6);
    c.loft([[0.09, 0, 0.06, 0.045], [0.11, 0, 0.06, 0.045]], GOLD, { n: 6 });
    const e = [[0.11, 0.03, -0.035], [0.4 * k, 0.035, -0.05], [0.68 * k, 0.075, -0.05], [0.9 * k, 0.16, 0.13]];
    blade(c, e, 0.012);
    c.tube([[-0.16, 0, 0], [-0.24, -0.05, 0], [-0.27, -0.14, 0.02]], [0.012, 0.02, 0.003], 0xb5382c, 4);
    return { tip: 0.86 * k, base: 0.18 };
  },
  broad(c) {
    c.tube([[-0.24, 0, 0], [0.1, 0, 0]], [0.022, 0.022], WRAP, 6);
    c.loft([[0.1, 0, 0.09, 0.07], [0.13, 0, 0.09, 0.07]], GOLD, { n: 6 });
    blade(c, [[0.13, 0.05, -0.07], [0.45, 0.06, -0.11], [0.85, 0.09, -0.15], [1.12, 0.2, 0.1]], 0.018);
    for (let i = 0; i < 3; i++) c.ball([0.45 + i * 0.18, 0.1 + i * 0.012, 0], 0.028, GOLD);
    c.loft([[-0.3, 0, 0.035, 0.035], [-0.24, 0, 0.035, 0.035]], GOLD, { n: 6 });
    return { tip: 1.08, base: 0.25 };
  },
  dagger(c) {
    c.tube([[-0.1, 0, 0], [0.06, 0, 0]], [0.016, 0.016], WRAP, 5);
    blade(c, [[0.06, 0.025, -0.025], [0.24, 0.03, -0.02], [0.44, 0.03, 0.028]], 0.01);
    return { tip: 0.44, base: 0.08 };
  },
  mace(c) {
    c.tube([[-0.2, 0, 0], [0.42, 0, 0]], [0.026, 0.026], WOOD, 6);
    c.loft([[0.4, 0, 0.1, 0.1], [0.48, 0, 0.2, 0.2], [0.62, 0, 0.25, 0.25], [0.76, 0, 0.2, 0.2], [0.84, 0, 0.09, 0.09]], (i, v, h) => (Math.round((Math.atan2(h, v) / Math.PI) * 4) % 2 ? IRON : 0x9094a0), { n: 8 });
    c.loft([[0.595, 0, 0.262, 0.262], [0.645, 0, 0.262, 0.262]], GOLD, { n: 8, caps: false });
    c.loft([[0.38, 0, 0.07, 0.07], [0.44, 0, 0.11, 0.11]], GOLD, { n: 7 });
    return { tip: 0.95, base: 0.4 };
  },
  axe(c) {
    c.tube([[-0.26, 0, 0], [0.8, 0, 0]], [0.022, 0.022], WOOD, 6);
    const o = V(0.66, 0, 0);
    const a = V(0.56, -0.03, 0), b = V(0.76, -0.03, 0), d = V(0.88, -0.3, 0), e = V(0.66, -0.36, 0), f = V(0.46, -0.3, 0);
    for (const s of [0.022, -0.022]) {
      const q = (p, k = 1) => V(p.x, p.y, s * k);
      const cc = o.clone().setZ(-s);
      c.tri(q(a), q(b), q(e, 0.15), STEEL2, cc); c.tri(q(b), q(d, 0.15), q(e, 0.15), STEEL, cc); c.tri(q(a), q(e, 0.15), q(f, 0.15), STEEL, cc);
    }
    c.loft([[0.54, 0, 0.035, 0.045], [0.78, 0, 0.035, 0.045]], IRON, { n: 6 });
    c.ear([0.66, 0.04, 0], [0.66, 0.17, 0.001], 0.05, 0.03, IRON, IRON);
    return { tip: 0.86, base: 0.45 };
  },
  bomb(c) {
    c.ball([0.02, 0.05, 0.0], 0.13, 0x33323a, [1, 1, 1], 1);
    c.loft([[0.16, 0, 0.04, 0.04], [0.19, 0, 0.04, 0.04]], GOLD, { n: 6, axis: 'y' });
    c.tube([[0.0, 0.18, 0], [0.03, 0.25, 0.01], [0.0, 0.31, 0.02]], [0.009, 0.009, 0.008], 0xcdb58a, 4);
    c.ball([0.0, 0.32, 0.02], 0.025, 0xffb347);
    return { tip: 0.2, base: 0.02 };
  },
  none(c) {
    c.box([0, 0, 0], [0.001, 0.001, 0.001], WOOD);
    return { tip: 0.2, base: 0.02 };
  },
  staff(c) {
    c.tube([[0, -0.85, 0], [0, 0.72, 0]], [0.02, 0.022], WOOD, 6);
    c.tube([[0, 0.7, 0], [0.09, 0.82, 0], [0.08, 0.93, 0], [-0.02, 0.92, 0]], [0.022, 0.02, 0.017, 0.012], WOOD, 6);
    c.ball([0.11, 0.62, 0], 0.075, 0xc58a3e, [1, 1, 1], 1);
    c.ball([0.11, 0.73, 0], 0.048, 0xd09a4c, [1, 1, 1], 1);
    c.tube([[0.1, 0.77, 0], [0.07, 0.84, 0]], [0.01, 0.008], 0xb5382c, 4);
    return { tip: 0.6, base: 0.1 };
  },
};
/** 刀身：pts 每行 [x, 刀背 y, 刀刃 y]。 */
function blade(c, pts, t) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, b0, e0] = pts[i], [x1, b1, e1] = pts[i + 1];
    const m0 = b0 + (e0 - b0) * 0.45, m1 = b1 + (e1 - b1) * 0.45;
    for (const s of [1, -1]) {
      const o = V((x0 + x1) / 2, (m0 + m1) / 2, -s);
      c.quad(V(x0, b0, s * t), V(x1, b1, s * t * 0.8), V(x1, m1, s * t * 0.8), V(x0, m0, s * t), STEEL2, o);
      c.quad(V(x0, m0, s * t), V(x1, m1, s * t * 0.8), V(x1, e1, 0), V(x0, e0, 0), STEEL, o);
    }
    c.quad(V(x0, b0, t), V(x1, b1, t * 0.8), V(x1, b1, -t * 0.8), V(x0, b0, -t), 0x9aa0a8, V((x0 + x1) / 2, m0, 0));
  }
}

/** 身上的披挂。返回 [[挂在哪根骨头, Clay 或几何体]…]；size: 这个身子的肩宽、肩高（相对 torso）。 */
export const GEAR = {
  pads(c, S, { hex = IRON, rim = GOLD } = {}) {
    c.pair((k) => {
      c.loft([[S.y - 0.1, S.x, 0.13, 0.15], [S.y + 0.01, S.x, 0.125, 0.145], [S.y + 0.1, S.x, 0.06, 0.09]], (i) => (i ? hex : 0x64666f), { axis: 'y', z: k * (S.z + 0.045), n: 7 });
      c.loft([[S.y - 0.125, S.x, 0.135, 0.155], [S.y - 0.1, S.x, 0.137, 0.157]], rim, { axis: 'y', z: k * (S.z + 0.045), n: 7, caps: false });
    });
  },
  plate(c, S, { hex = IRON, rim = GOLD } = {}) {
    c.loft([[S.y - 0.42, 0.01, S.z * 0.86, 0.2], [S.y - 0.2, 0.02, S.z * 0.98, 0.235], [S.y - 0.02, 0.0, S.z * 0.86, 0.2]], (i, v) => (v > 0.9 ? 0x9094a0 : hex), { axis: 'y', n: 8, caps: false });
    c.loft([[S.y - 0.44, 0.01, S.z * 0.88, 0.205], [S.y - 0.41, 0.01, S.z * 0.88, 0.205]], rim, { axis: 'y', n: 8, caps: false });
    c.ball([0.24, S.y - 0.19, 0], 0.055, rim, [0.5, 1, 1]);
  },
  shell(c, S) {
    const o = V(-0.1, S.y - 0.24, 0);
    const n = 8;
    const ring = (r, x) => Array.from({ length: n }, (_, k) => V(x, S.y - 0.24 + Math.cos((k / n) * 6.283) * r * 1.2, Math.sin((k / n) * 6.283) * r));
    const A = ring(0.32, -0.13), B = ring(0.28, -0.24), D = ring(0.14, -0.33);
    for (let k = 0; k < n; k++) {
      const j = (k + 1) % n;
      c.quad(A[k], A[j], B[j], B[k], 0x6b5a3a, o);
      c.quad(B[k], B[j], D[j], D[k], k % 2 ? 0x55683f : 0x4b5d39, o);
      c.tri(D[k], D[j], V(-0.35, S.y - 0.24, 0), 0x617548, o);
      c.tri(A[k], V(-0.1, S.y - 0.24, 0), A[j], 0xb5a878, V(-0.4, S.y - 0.24, 0));
    }
  },
  pack(c, S) {
    // 火药郎背的：一捆爆竹
    c.box([-0.27, S.y - 0.22, 0], [0.18, 0.36, 0.34], 0x7b5a40);
    for (let i = 0; i < 3; i++) c.tube([[-0.27, S.y - 0.1, -0.1 + i * 0.1], [-0.27, S.y + 0.2, -0.12 + i * 0.12]], [0.05, 0.05], i % 2 ? 0xc2442f : 0xa93628, 6);
    for (let i = 0; i < 3; i++) c.tube([[-0.27, S.y + 0.2, -0.12 + i * 0.12], [-0.25, S.y + 0.29, -0.12 + i * 0.12]], [0.008, 0.006], 0xe0cf9c, 3);
  },
  basket(c, S) {
    c.loft([[S.y - 0.42, -0.27, 0.13, 0.12], [S.y - 0.05, -0.28, 0.18, 0.16]], (i, v, s) => (Math.round(Math.atan2(s, v) * 4) % 2 ? 0xb99a5e : 0x9f814a), { axis: 'y', n: 8 });
    for (const [y, z, h] of [[0.05, -0.08, 0x6f8a4b], [0.1, 0.03, 0x87a157], [0.02, 0.1, 0x5f7c44]]) c.ball([-0.28, S.y + y, z], 0.085, h);
  },
  scarf(c, S, { hex = 0xb5382c } = {}) {
    c.loft([[S.y + 0.02, 0.0, 0.17, 0.16], [S.y + 0.09, 0.01, 0.16, 0.15], [S.y + 0.15, 0.02, 0.12, 0.12]], hex, { axis: 'y', n: 7, caps: false });
  },
};

/** 盾：挂在左小臂外侧。 */
export function shield(c) {
  const o = V(0, 0, 0.3);
  const n = 8, R = 0.4;
  const ring = (r, z) => Array.from({ length: n }, (_, k) => V(Math.cos(((k + 0.5) / n) * 6.283) * r, Math.sin(((k + 0.5) / n) * 6.283) * r, z));
  const A = ring(R, 0), B = ring(R * 0.86, -0.05), D = ring(R * 0.36, -0.1);
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    c.quad(A[k], A[j], B[j], B[k], IRON, o);
    c.quad(B[k], B[j], D[j], D[k], k % 2 ? 0x8d3a2c : 0x7c3226, o);
    c.tri(D[k], D[j], V(0, 0, -0.17), GOLD, o);
    c.tri(A[k], V(0, 0, 0), A[j], 0x6b4d36, V(0, 0, -0.3));
  }
  return c;
}
