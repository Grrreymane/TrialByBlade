// 草木：枫树、竹子、松树、草丛。叶子一片片长出来，明暗按“这一团朝哪边”算（不按每一片的朝向），远看是一团，近看是叶子。
import { THREE, matte, solid, many, at, weld, jitter, dress, clamp01 } from './mat.js';

/** 叶子多密（跟着画质走）。 */
export const RICH = { value: 1 };

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _r = V(), _u = V(), _d = V(), _q = V();

/** 攒叶子：一片叶子四个点、中间折一道。 */
class Leaves {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; }
  /** at 叶柄，dir 叶尖朝哪，face 叶面朝哪，len 长，wid 宽，n 按哪个方向受光，c 颜色，tip 叶尖亮多少。 */
  add(o, dir, face, len, wid, n, c, tip = 1.12) {
    _d.copy(dir).normalize();
    _r.crossVectors(_d, face).normalize();
    _u.crossVectors(_r, _d);
    const b = this.p.length / 3;
    const put = (a, w, h, k) => {
      _q.copy(o).addScaledVector(_d, a * len).addScaledVector(_r, w * wid).addScaledVector(_u, h * wid);
      this.p.push(_q.x, _q.y, _q.z);
      this.n.push(n.x, n.y, n.z);
      this.c.push(c.r * k, c.g * k, c.b * k);
    };
    put(0, 0, 0, 0.86);
    put(0.45, 0.5, 0.16, 1);
    put(1, 0, -0.08, tip);
    put(0.45, -0.5, 0.16, 1);
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    return g;
  }
}

const mats = new Map();
/** 叶子的材质：背着光也透亮，风里抖。 */
function leafMaterial(sway, { thin = 0.5, flutter = 0.018, rough = 0.62 } = {}) {
  const key = `${sway}|${thin}|${flutter}|${rough}`;
  if (!mats.has(key)) {
    const m = dress(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: rough }), { sway, flutter, thin, soft: true });
    m.userData.shared = true;
    mats.set(key, m);
  }
  return mats.get(key);
}

/** 一根弯弯的枝干。 */
function limb(p, pts, r0, r1, color, rng, n = 7) {
  for (let i = 0; i < pts.length - 1; i++) {
    const A = pts[i], B = pts[i + 1], d = _d.copy(B).sub(A), L = d.length();
    const a = r0 + ((r1 - r0) * i) / (pts.length - 1), b = r0 + ((r1 - r0) * (i + 1)) / (pts.length - 1);
    const g = new THREE.CylinderGeometry(b, a, L * 1.04, n, 1, true).translate(0, L / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()));
    p.push([g, jitter(rng, color, 0.03), { at: A.toArray(), kind: 'bark' }]);
  }
}

/**
 * 阔叶树（枫）。h 高，r 树冠半径，leaf 几种叶色。
 * 树冠是一团团的：里面垫一块暗的实心，外面贴满叶子，朝上的亮、压在底下的暗。
 */
export function tree(rng, { h = 3.4, r = 1.8, leaf = [0xb8502a, 0xcf7432, 0xa5401f, 0xdb9440], trunk = 0x5d483c, clumps = 11, leaves = 150, lean = 0.5, sway = 0.0035 } = {}) {
  const g = new THREE.Group();
  const p = [];
  const spine = [V()];
  const lx = (rng() - 0.5) * lean, lz = (rng() - 0.5) * lean;
  for (let i = 1; i <= 5; i++) { const u = i / 5; spine.push(V(lx * u * h * 0.5 + Math.sin(u * 4 + lx * 9) * 0.13, h * 0.8 * u, lz * u * h * 0.5 + Math.cos(u * 3 + lz * 9) * 0.1)); }
  limb(p, spine, 0.21, 0.075, trunk, rng, 8);
  // 树根：往外撑开几瓣
  for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283 + rng(); limb(p, [V(0, 0.34, 0), V(Math.cos(a) * 0.2, 0.09, Math.sin(a) * 0.2), V(Math.cos(a) * 0.42, -0.06, Math.sin(a) * 0.42)], 0.13, 0.04, trunk, rng, 5); }
  const top = spine[5], blobs = [];
  for (let i = 0; i < clumps; i++) {
    // 从下往上、从外往里排，像伞一样撑开
    const u = i / (clumps - 1), a = i * 2.4 + rng() * 0.7;
    const d = r * (0.86 - 0.7 * u * u) * (0.75 + rng() * 0.35), y = h * (0.66 + u * 0.42 + (rng() - 0.5) * 0.09);
    const c = V(top.x + Math.cos(a) * d, y, top.z + Math.sin(a) * d);
    blobs.push({ c, s: r * (0.36 + rng() * 0.17) * (1 - u * 0.12) });
    if (i < 7) { const from = spine[3].clone().lerp(spine[4], rng()); limb(p, [from, from.clone().lerp(c, 0.5).add(V(0, -0.12, 0)), c], 0.075, 0.025, trunk, rng, 5); }
  }
  const wood = solid(weld(p, { kind: 'bark', sink: 0.75 }), matte(0xffffff, { vc: true }));
  g.add(wood);
  const mid = V(top.x, h * 0.84, top.z);
  const L = new Leaves(), core = [];
  const n = V(), o = V(), dir = V(), out = V();
  for (const b of blobs) {
    const tone = leaf[Math.floor(rng() * leaf.length)];
    core.push([new THREE.IcosahedronGeometry(b.s * 0.62, 1).scale(1, 0.7, 1), jitter(rng, tone, 0.02).multiplyScalar(0.34), { at: b.c.toArray(), kind: 'plain' }]);
    const count = Math.round(leaves * RICH.value * (0.6 + b.s / r));
    for (let k = 0; k < count; k++) {
      const v = 1 - 1.75 * rng(), a = rng() * 6.283, w = Math.sqrt(Math.max(0, 1 - v * v));
      out.set(Math.cos(a) * w, v, Math.sin(a) * w);
      const q = 0.74 + rng() * 0.42;
      o.set(b.c.x + out.x * b.s * q, b.c.y + out.y * b.s * q * 0.74, b.c.z + out.z * b.s * q);
      // 受光的方向：这一团的朝向和整个树冠的朝向各一半
      n.copy(o).sub(mid).setY((o.y - mid.y) * 1.3 + r * 0.25).normalize().multiplyScalar(0.8).add(out).normalize();
      const up = clamp01(0.5 + n.y * 0.5), deep = clamp01((o.distanceTo(mid) / r - 0.35) * 1.5);
      const c = jitter(rng, rng() < 0.75 ? tone : leaf[Math.floor(rng() * leaf.length)], 0.055, 0.014, 0.05).multiplyScalar(0.42 + 0.44 * up + 0.3 * deep);
      dir.copy(out).multiplyScalar(0.55).add(_q.set(rng() - 0.5, -0.45 - rng() * 0.5, rng() - 0.5));
      const len = (0.2 + rng() * 0.13) * (0.7 + b.s * 0.45);
      L.add(o, dir, out, len, len * 0.82, n, c);
    }
  }
  g.add(solid(weld(core), matte(0xffffff, { vc: true, sway }), { receive: false }));
  g.add(solid(L.geo(), leafMaterial(sway)));
  return g;
}

let _leaf = null, _blade = null;
/** 单独一片叶子（地上的、空中飘的）。long：竹叶。 */
export function leafGeo(long = false) {
  const mk = (w, l) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -l, w, 0.12, 0, 0, 0, l, 0, 0, -l, 0, 0, l, -w, 0.12, 0], 3));
    g.computeVertexNormals();
    return g;
  };
  return long ? (_blade ??= mk(0.2, 1.35)) : (_leaf ??= mk(0.62, 1));
}

/** 草：一丛丛，根暗尖亮。list: [x, y, z, 大小] */
export function grass(rng, list, color = 0x868a55) {
  const L = new Leaves(), c = new THREE.Color(0.74, 0.74, 0.74);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * 6.283 + rng(), lean = 0.2 + rng() * 0.75, d = rng() * 0.05;
    const o = V(Math.cos(a) * d, -0.02, Math.sin(a) * d), dir = V(Math.cos(a) * lean, 1, Math.sin(a) * lean);
    L.add(o, dir, V(-Math.sin(a), 0.2, Math.cos(a)), 0.14 + rng() * 0.17, 0.035 + rng() * 0.012, V(Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4).normalize(), c, 1.9);
  }
  const tr = [], tint = [];
  for (const [x, y, z, k = 1] of list) for (let i = 0; i < 2; i++) {
    tr.push(at(x + (rng() - 0.5) * 0.14, y, z + (rng() - 0.5) * 0.14, rng() * 6.28, (0.55 + rng() * 0.6) * k));
    tint.push(jitter(rng, color, 0.05, 0.02));
  }
  return many(L.geo(), leafMaterial(0.35, { flutter: 0, thin: 0.6 }), tr, { tints: tint, cast: false });
}

/** 一丛竹子：竹竿一节一节，上半截挂着一簇簇垂下来的竹叶。 */
export function bamboo(rng, { n = 9, spread = 1.5, h = 6.5, stalk = 0x6f9a5e, leaf = [0x5a8a52, 0x74a35e, 0x47744c], lean = 0.12, sway = 0.0035 } = {}) {
  const g = new THREE.Group();
  const p = [], L = new Leaves();
  const o = V(), dir = V(), nn = V();
  for (let i = 0; i < n; i++) {
    const a = rng() * 6.283, d = Math.sqrt(rng()) * spread, x = Math.cos(a) * d, z = Math.sin(a) * d;
    const H = h * (0.7 + rng() * 0.5), r = 0.055 + rng() * 0.035, lx = (rng() - 0.5) * lean * 2, lz = (rng() - 0.5) * lean * 2;
    const seg = 9, c = jitter(rng, stalk, 0.06, 0.03);
    const P = (k) => V(x + lx * H * (k / seg) ** 1.7, (H * k) / seg, z + lz * H * (k / seg) ** 1.7);
    for (let k = 0; k < seg; k++) {
      const A = P(k), B = P(k + 1), dd = B.clone().sub(A), len = dd.length();
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dd.normalize());
      const r0 = r * (1 - k * 0.07), r1 = r * (1 - (k + 1) * 0.07);
      p.push([new THREE.CylinderGeometry(r1, r0, len, 7, 1, true).translate(0, len / 2, 0).applyQuaternion(q), c, { at: A.toArray(), kind: 'bamboo' }]);
      p.push([new THREE.CylinderGeometry(r0 * 1.17, r0 * 1.17, 0.04, 7).applyQuaternion(q), new THREE.Color(c).multiplyScalar(1.4), { at: A.toArray(), kind: 'bamboo' }]);
      if (k < 3) continue;
      const twigs = Math.round(5 * RICH.value) + (k > 5 ? 1 : 0);
      for (let m = 0; m < twigs; m++) {
        const b = rng() * 6.283, reach = 0.25 + rng() * 0.5, t = rng();
        const base = A.clone().lerp(B, t).add(_q.set(Math.cos(b) * reach, 0.05 - reach * 0.18, Math.sin(b) * reach));
        const shade = 0.5 + 0.5 * clamp01(k / seg + (rng() - 0.5) * 0.4);
        const col = leaf[Math.floor(rng() * leaf.length)];
        for (let f = 0; f < 5; f++) {
          // 一簇五片，往外往下撒开
          const bb = b + (f - 2) * 0.42 + (rng() - 0.5) * 0.3;
          o.copy(base);
          dir.set(Math.cos(bb), -0.55 - rng() * 0.6, Math.sin(bb));
          nn.set(Math.cos(b) * 0.7, 0.75, Math.sin(b) * 0.7).normalize();
          const len2 = 0.3 + rng() * 0.2;
          L.add(o, dir, V(-Math.sin(bb) * 0.3, 1, Math.cos(bb) * 0.3), len2, 0.062, nn, jitter(rng, col, 0.05, 0.02).multiplyScalar(shade), 1.2);
        }
      }
    }
  }
  g.add(solid(weld(p, { sink: 0.7 }), matte(0xffffff, { vc: true, sway })));
  g.add(solid(L.geo(), leafMaterial(sway, { flutter: 0.012, thin: 0.55, rough: 0.5 })));
  return g;
}

/** 松树：一层层枝子往外伸、往下坠，枝子上压着雪。 */
export function pine(rng, { h = 3.8, r = 1.35, leaf = 0x3f5f4e, snow = 0xf2f6fb, trunk = 0x5a463c, sway = 0.0016 } = {}) {
  const g = new THREE.Group();
  const p = [];
  limb(p, [V(), V(0.02, h * 0.45, 0.01), V(0, h * 0.97, 0)], 0.17, 0.03, trunk, rng, 7);
  g.add(solid(weld(p, { kind: 'bark', sink: 0.8 }), matte(0xffffff, { vc: true, sway })));
  const L = new Leaves(), S = new Leaves();
  const tiers = Math.round(8 * (h / 3.8) ** 0.5), o = V(), d = V(), nn = V(), up = V(0, 1, 0);
  for (let i = 0; i < tiers; i++) {
    const u = i / tiers, y = h * (0.17 + 0.78 * u), R = r * (1 - u) ** 0.86 * (0.9 + rng() * 0.2) + 0.1;
    const cnt = Math.max(5, Math.round(12 - u * 6)), droop = 0.42 - u * 0.2;
    for (let k = 0; k < cnt; k++) {
      const a = (k / cnt) * 6.283 + i * 0.7 + (rng() - 0.5) * 0.25, len = R * (0.82 + rng() * 0.3);
      const c = jitter(rng, leaf, 0.035, 0.02).multiplyScalar(0.62 + 0.5 * u + rng() * 0.12);
      nn.set(Math.cos(a) * 0.75, 0.7, Math.sin(a) * 0.75).normalize();
      d.set(Math.cos(a), -droop, Math.sin(a));
      o.set(Math.cos(a) * 0.04, y, Math.sin(a) * 0.04);
      L.add(o, d, up, len, len * 0.42, nn, c, 1.5);
      // 枝子两边再分两叉，边缘才碎
      for (const s of [-1, 1]) {
        const o2 = o.clone().addScaledVector(_q.copy(d).normalize(), len * (0.36 + rng() * 0.12));
        const a2 = a + s * (0.62 + rng() * 0.15);
        L.add(o2, _u.set(Math.cos(a2), -droop * 1.3, Math.sin(a2)).clone(), up, len * 0.5, len * 0.24, nn, c, 1.5);
      }
      if (snow !== null && rng() < 0.86) {
        const w = jitter(rng, snow, 0.012, 0.004, 0.01), o3 = o.clone().addScaledVector(_q.copy(d).normalize(), len * 0.16).add(V(0, 0.035, 0));
        S.add(o3, d, up, len * (0.52 + rng() * 0.2), len * 0.24, V(nn.x * 0.5, 1, nn.z * 0.5).normalize(), w, 1);
      }
    }
  }
  if (snow !== null) S.add(V(0, h * 0.93, 0), V(0.05, 1, 0), V(1, 0, 0), 0.22, 0.14, up, new THREE.Color(snow), 1);
  g.add(solid(L.geo(), leafMaterial(sway, { flutter: 0.004, thin: 0.25, rough: 0.8 })));
  if (snow !== null) g.add(solid(S.geo(), leafMaterial(sway, { flutter: 0, thin: 0.3, rough: 0.7 }), { cast: false }));
  return g;
}
