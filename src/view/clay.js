// 现捏的小东西（草人、掉在地上的酒和银子……）：低多边形，一片一片上色，和人物的画法一个路子。
// 坐标和身架一样：朝前 +X，上 +Y，右 +Z，单位米。
import { THREE, lay, surfOf, mulberry } from './mat.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _a = V(0, 0, 0), _b = V(0, 0, 0), _n = V(0, 0, 0);
/** 金色的一看就是金的。 */
const GOLD = new Set([0xf0c95c, 0xe6b54c]);

/** 攒三角形。每一片的颜色抖一点，朝下的暗、朝上的亮，像画上去的。 */
export class Clay {
  constructor(seed = 1) {
    this.p = [];
    this.c = [];
    this.s = [];
    this.rng = mulberry(seed);
  }
  tri(a, b, c, hex, center) {
    _a.subVectors(b, a);
    _b.subVectors(c, a);
    _n.crossVectors(_a, _b).normalize();
    if (center) {
      const mx = (a.x + b.x + c.x) / 3 - center.x, my = (a.y + b.y + c.y) / 3 - center.y, mz = (a.z + b.z + c.z) / 3 - center.z;
      if (_n.x * mx + _n.y * my + _n.z * mz < 0) { [b, c] = [c, b]; _n.negate(); }
    }
    this.p.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    const col = new THREE.Color(hex);
    const s = (0.93 + 0.13 * _n.y + 0.05 * _n.x) * (0.96 + this.rng() * 0.08);
    for (let i = 0; i < 3; i++) this.c.push(col.r * s, col.g * s, col.b * s);
    const k = surfOf(GOLD.has(hex) ? 'gold' : 'fur');
    for (let i = 0; i < 3; i++) this.s.push(...k);
  }
  quad(a, b, c, d, hex, center) {
    this.tri(a, b, c, hex, center);
    this.tri(a, c, d, hex, center);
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
  /** 一片平的，贴在朝前 x 的地方。pts: [右, 上]…，从凸出的那一点（第一个）往外扇着铺。 */
  flat(pts, x, y, hex) {
    const c = V(x - 1, y, 0);
    const o = V(x, y - 0.03, 0);
    for (let i = 0; i < pts.length; i++) {
      const [z0, y0] = pts[i], [z1, y1] = pts[(i + 1) % pts.length];
      this.tri(o, V(x, y + y0, z0), V(x, y + y1, z1), hex, c);
    }
    return this;
  }
  /** 里面捏的东西绕着竖轴转 a。 */
  on(a, make) {
    const from = this.p.length, cos = Math.cos(a), sin = Math.sin(a);
    make();
    for (let i = from; i < this.p.length; i += 3) {
      const x = this.p[i], z = this.p[i + 2];
      this.p[i] = x * cos - z * sin;
      this.p[i + 2] = x * sin + z * cos;
    }
    return this;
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
