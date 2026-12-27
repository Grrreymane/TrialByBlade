// 远处的东西和空气：大殿、远山、云海、飞鸟、斜着照下来的光、火、灯晕、雾、飘的叶子和雪。
import { THREE, matte, solid, many, at, block, boulder, weld, jitter, noise2, clamp01, TIME, AIR } from './mat.js';
import { leafGeo } from './trees.js';
import { NOISE } from './glsl.js';

const hex = (c) => new THREE.Color(c);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const VC = () => matte(0xffffff, { vc: true });

// ---------- 大殿 ----------

/**
 * 一层四面坡的瓦顶。W、D 檐口的宽和深，H 多高，rl 正脊半长，lift 四角翘多高。瓦楞一条条顺着坡下来，檐口有滴水。
 * 往 p 里加零件（零件的 at 是屋顶中心、檐口的高度）。
 */
function roof(p, rng, at, { W, D, H, rl, lift = 0.7, tile = 0x4d5b66, ridge = 0x3c4850, gold = 0xd8ae5c, wood = 0x6b3a2c }) {
  const curve = (v) => H * (0.42 * v + 0.58 * v * v); // 上陡下缓
  const hw = (v) => W / 2 + (rl - W / 2) * v, hd = (v) => (D / 2) * (1 - v);
  const up = (u, v) => lift * Math.abs(u) ** 5 * (1 - v) ** 2;
  const front = (x, v, s, dy = 0) => { const u = clamp01(Math.abs(x) / hw(v)); return [x * (1 + 0.03 * up(u, v)), curve(v) + up(u, v) + dy, s * (hd(v) + 0.12 * up(u, v))]; };
  const side = (z, v, s, dy = 0) => { const d = hd(v) || 1e-3, u = clamp01(Math.abs(z) / d); return [s * (hw(v) + 0.12 * up(u, v)), curve(v) + up(u, v) + dy, z * (1 + 0.03 * up(u, v))]; };
  const tri = [], push = (a, b, c) => tri.push(...a, ...b, ...c);
  const quad = (a, b, c, d) => { push(a, b, c); push(a, c, d); };
  const NV = 7, NU = 22;
  // 底下一层平的坡面
  for (const s of [1, -1]) for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
    const v0 = j / NV, v1 = (j + 1) / NV, u0 = (i / NU) * 2 - 1, u1 = ((i + 1) / NU) * 2 - 1;
    const A = front(u0 * hw(v0), v0, s), B = front(u1 * hw(v0), v0, s), C = front(u1 * hw(v1), v1, s), E = front(u0 * hw(v1), v1, s);
    if (s > 0) quad(A, B, C, E); else quad(B, A, E, C);
    const a = side(u0 * hd(v0), v0, s), b = side(u1 * hd(v0), v0, s), c = side(u1 * hd(v1), v1, s), e = side(u0 * hd(v1), v1, s);
    if (s > 0) quad(b, a, e, c); else quad(a, b, c, e);
  }
  // 瓦楞：一条条三角形的棱，从檐口爬到脊
  const rib = (f, x, half, s, sideways) => {
    const top = 1 - 0.02;
    let end = 1;
    for (let v = 0; v <= 1.001; v += 0.02) if (Math.abs(x) > half(v) - 0.05) { end = v; break; }
    if (end < 0.06) return;
    const n = Math.max(2, Math.round(NV * end)), w = 0.075;
    for (let j = 0; j < n; j++) {
      const v0 = (j / n) * Math.min(end, top), v1 = ((j + 1) / n) * Math.min(end, top);
      const L0 = f(x - w, v0, s, 0.012), M0 = f(x, v0, s, 0.1), R0 = f(x + w, v0, s, 0.012), L1 = f(x - w, v1, s, 0.012), M1 = f(x, v1, s, 0.1), R1 = f(x + w, v1, s, 0.012);
      const flip = s > 0 !== sideways;
      if (flip) { quad(L0, M0, M1, L1); quad(M0, R0, R1, M1); if (!j) push(L0, R0, M0); } else { quad(M0, L0, L1, M1); quad(R0, M0, M1, R1); if (!j) push(R0, L0, M0); }
    }
  };
  for (let x = -W / 2 + 0.2; x < W / 2; x += 0.3) rib(front, x, hw, 1, false);
  for (let z = -D / 2 + 0.2; z < D / 2; z += 0.3) for (const s of [1, -1]) rib(side, z, hd, s, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
  p.push([g, tile, { at, kind: 'tile' }]);
  // 檐口下面：一圈椽子和望板
  const o = V(...at);
  p.push([block(W - 0.5, 0.1, D - 0.5, 0.01), hex(wood).multiplyScalar(0.55), { at: [o.x, o.y - 0.05, o.z], kind: 'wood' }]);
  for (let x = -W / 2 + 0.3; x < W / 2 - 0.2; x += 0.42) { const u = Math.abs(x) / (W / 2); if (u > 0.9) continue; p.push([block(0.1, 0.1, 0.9, 0.01), wood, { at: [o.x + x, o.y - 0.08 + up(u, 0) * 0.92, o.z + D / 2 - 0.42], kind: 'wood' }]); }
  // 正脊、四条戗脊
  for (let i = 0; i < 9; i++) { const t = (i / 8) * 2 - 1; p.push([block((rl * 2) / 8 + 0.04, 0.34, 0.3, 0.01), ridge, { at: [o.x + t * rl, o.y + H + 0.1 + 0.2 * t ** 4, o.z], rot: [0, 0, Math.sign(t) * 0.12 * Math.abs(t) ** 3], kind: 'tile' }]); }
  for (const s of [1, -1]) {
    // 脊两头的吻兽：往里卷的一弯
    for (let i = 0; i < 6; i++) { const a = i * 0.42; p.push([block(0.34 - i * 0.03, 0.26, 0.26 - i * 0.02, 0.01), i > 3 ? gold : ridge, { at: [o.x + s * (rl + 0.1 - Math.sin(a) * 0.36), o.y + H + 0.36 + (1 - Math.cos(a)) * 0.42 + i * 0.07, o.z], rot: [0, 0, s * a * 0.6], kind: i > 3 ? 'gold' : 'tile' }]); }
    for (const q of [1, -1]) for (let j = 0; j < 9; j++) {
      const v0 = j / 9, v1 = (j + 1) / 9, A = V(...front(s * hw(v0), v0, q, 0.12)), B = V(...front(s * hw(v1), v1, q, 0.12));
      const d = B.clone().sub(A), len = d.length();
      const b = block(0.2, len * 1.05, 0.2, 0.01).translate(0, len / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()));
      p.push([b, ridge, { at: A.add(o).toArray(), kind: 'tile' }]);
      if (j < 3) p.push([new THREE.IcosahedronGeometry(0.1, 0).scale(1, 1.5, 1), j ? ridge : gold, { at: V(...front(s * hw(v0 + 0.05), v0 + 0.05, q, 0.32)).add(o).toArray(), kind: j ? 'tile' : 'gold' }]);
    }
  }
}

/** 挂着的红灯笼。 */
function hung(p, x, y, z, k = 1) {
  p.push([new THREE.CylinderGeometry(0.012, 0.012, 0.5 * k, 4), 0x3a2a24, { at: [x, y + 0.45 * k, z], kind: 'wood' }]);
  p.push([new THREE.CylinderGeometry(0.12 * k, 0.12 * k, 0.06 * k, 8), 0xd8ae5c, { at: [x, y + 0.22 * k, z], kind: 'gold' }], [new THREE.CylinderGeometry(0.12 * k, 0.12 * k, 0.06 * k, 8), 0xd8ae5c, { at: [x, y - 0.22 * k, z], kind: 'gold' }]);
  p.push([new THREE.CylinderGeometry(0.03 * k, 0.05 * k, 0.26 * k, 6), 0xc23a2c, { at: [x, y - 0.38 * k, z], kind: 'cloth' }]);
}

/** 武馆的大殿：台基、台阶、红柱、格子门里透出灯光、两重檐。正面朝 +z，原点在台阶前面的地上。 */
export function hall(rng, { w = 15, d = 7.5, h = 3.7, red = 0x9c3426, wall = 0xd8c8ae, stone = 0xa49488, glyph = '论剑', glow = 0xff9c46, power = 1.0 } = {}) {
  const g = new THREE.Group();
  const p = [], lit = [], lamp = [];
  const z0 = -3.2, base = 1.15; // 台基前沿、台基高
  p.push([block(w + 2.6, base, d + 2.4, 0.06), stone, { at: [0, base / 2 - 0.05, z0 - (d + 2.4) / 2], kind: 'brick' }], [block(w + 2.9, 0.18, d + 2.7, 0.05), hex(stone).multiplyScalar(1.12), { at: [0, base, z0 - (d + 2.4) / 2], kind: 'stone' }]);
  for (let i = 0; i < 5; i++) p.push([block(4.4, 0.24, 0.5, 0.04), jitter(rng, stone, 0.02), { at: [0, 0.11 + i * 0.215, z0 + 1.45 - i * 0.36], kind: 'stone' }]);
  for (const s of [1, -1]) p.push([block(0.42, 0.34, 2.3, 0.05), hex(stone).multiplyScalar(1.05), { at: [s * 2.42, 0.62, z0 + 0.75], rot: [0.54, 0, 0], kind: 'stone' }]);
  // 台基上的栏杆
  for (const s of [1, -1]) for (let x = 3.1; x < w / 2 + 1.2; x += 1.25) {
    p.push([block(0.22, 0.95, 0.22, 0.01), stone, { at: [s * x, base + 0.5, z0 - 0.12] }], [new THREE.IcosahedronGeometry(0.14, 0), hex(stone).multiplyScalar(1.1), { at: [s * x, base + 1.08, z0 - 0.12] }]);
    if (x + 1.25 < w / 2 + 1.2) p.push([block(1.05, 0.12, 0.14, 0.01), stone, { at: [s * (x + 0.62), base + 0.8, z0 - 0.12] }], [block(1.05, 0.36, 0.09, 0.01), hex(stone).multiplyScalar(0.94), { at: [s * (x + 0.62), base + 0.42, z0 - 0.12] }]);
  }
  const zc = z0 - 1.7, bays = 7, bw = (w - 0.8) / bays, top = base + h;
  // 屋身
  p.push([block(w - 0.9, h, d - 1.8, 0.04), wall, { at: [0, base + h / 2, zc - (d - 1.8) / 2 - 0.25], kind: 'snow' }]);
  for (let i = 0; i <= bays; i++) {
    const x = -((w - 0.8) / 2) + i * bw;
    p.push([new THREE.CylinderGeometry(0.2, 0.23, h, 10), red, { at: [x, base + h / 2, zc], kind: 'lacquer' }], [new THREE.CylinderGeometry(0.3, 0.36, 0.2, 10), hex(stone).multiplyScalar(1.1), { at: [x, base + 0.15, zc], kind: 'stone' }]);
    // 斗拱：一层比一层宽
    for (let k = 0; k < 3; k++) p.push([block(0.34 + k * 0.32, 0.13, 0.3 + k * 0.26, 0.01), k % 2 ? 0x3f6f78 : 0x2f565f, { at: [x, top + 0.02 + k * 0.15, zc], kind: 'lacquer' }]);
    if (i === bays) continue;
    const cx = x + bw / 2, door = Math.abs(i - (bays - 1) / 2) < 1.5;
    const y0 = base + (door ? 0.12 : 1.0), y1 = top - 0.62;
    if (!door) p.push([block(bw - 0.4, 0.95, 0.16, 0.01), hex(red).multiplyScalar(0.8), { at: [cx, base + 0.5, zc - 0.16], kind: 'lacquer' }]);
    lit.push([new THREE.BoxGeometry(bw - 0.42, y1 - y0, 0.04, 2, 6), glow, { at: [cx, (y0 + y1) / 2, zc - 0.2] }]);
    const cols = 6, rows = Math.round((y1 - y0) / 0.32);
    for (let k = 0; k <= cols; k++) p.push([block(k % 3 ? 0.045 : 0.1, y1 - y0, 0.07, 0.01), hex(red).multiplyScalar(0.72), { at: [cx + (k / cols - 0.5) * (bw - 0.42), (y0 + y1) / 2, zc - 0.14], kind: 'lacquer' }]);
    for (let k = 0; k <= rows; k++) p.push([block(bw - 0.42, k % rows ? 0.04 : 0.1, 0.06, 0.01), hex(red).multiplyScalar(0.72), { at: [cx, y0 + (k / rows) * (y1 - y0), zc - 0.13], kind: 'lacquer' }]);
    for (let k = 0; k < 2; k++) p.push([block(0.24 + k * 0.3, 0.13, 0.24 + k * 0.24, 0.01), k ? 0x2f565f : 0x3f6f78, { at: [cx, top + 0.14 + k * 0.15, zc], kind: 'lacquer' }]);
    if (i % 2 === 0) { hung(p, cx, top - 0.95, zc + 0.75, 1.15); lamp.push([new THREE.IcosahedronGeometry(0.3, 1).scale(1, 0.86, 1), 0xd8280f, { at: [cx, top - 0.95, zc + 0.75] }]); }
  }
  // 额枋：青绿的彩画，描金边
  p.push([block(w - 0.4, 0.34, 0.3, 0.01), 0x2f5f68, { at: [0, top - 0.24, zc], kind: 'lacquer' }], [block(w - 0.36, 0.06, 0.34, 0.01), 0xd8ae5c, { at: [0, top - 0.42, zc], kind: 'gold' }], [block(w - 0.36, 0.06, 0.34, 0.01), 0xd8ae5c, { at: [0, top - 0.06, zc], kind: 'gold' }]);
  const zm = zc - (d - 1.8) / 2;
  roof(p, rng, [0, top + 0.5, zm], { W: w + 3.4, D: d + 2.4, H: 2.0, rl: w / 2 - 2.6, lift: 0.95 });
  // 二层
  const y2 = top + 1.75, w2 = w - 4.6, d2 = d - 3.4;
  p.push([block(w2, 1.5, d2, 0.04), hex(red).multiplyScalar(0.72), { at: [0, y2 + 0.6, zm], kind: 'lacquer' }]);
  for (let i = 0; i < 6; i++) { const x = (i / 5 - 0.5) * (w2 - 1.2); lit.push([new THREE.BoxGeometry(0.95, 0.66, 0.05), glow, { at: [x, y2 + 0.72, zm + d2 / 2 + 0.01] }]); for (let k = 0; k < 4; k++) p.push([block(0.05, 0.66, 0.05, 0.01), hex(red).multiplyScalar(0.6), { at: [x + (k / 3 - 0.5) * 0.9, y2 + 0.72, zm + d2 / 2 + 0.05], kind: 'lacquer' }]); p.push([block(0.05 + 1.0, 0.05, 0.05, 0.01), hex(red).multiplyScalar(0.6), { at: [x, y2 + 0.72, zm + d2 / 2 + 0.05], kind: 'lacquer' }]); }
  roof(p, rng, [0, y2 + 1.4, zm], { W: w2 + 2.9, D: d2 + 3.0, H: 2.3, rl: w2 / 2 - 0.9, lift: 0.9 });
  g.add(solid(weld(p), VC(), { cast: false })); // 在影子图的范围外面
  // 窗纸：灯在屋里低处，越往上越暗，左右也不匀
  const paper = weld(lit, { kind: 'plain' }), q = paper.attributes.position, k = paper.attributes.color;
  for (let i = 0; i < q.count; i++) {
    const y = clamp01((q.getY(i) - base) / (h - 0.6)), f = (1.12 - 0.72 * y ** 1.5) * (0.86 + 0.24 * Math.sin(q.getX(i) * 0.9 + 1.0));
    k.setXYZ(i, k.getX(i) * f, k.getY(i) * f * (1 - 0.1 * y), k.getZ(i) * f * (1 - 0.3 * y));
  }
  g.add(solid(paper, matte(0xffffff, { vc: true, glow: 0xffffff, power }), { cast: false }));
  g.add(solid(weld(lamp, { kind: 'plain' }), matte(0xffffff, { vc: true, glow: 0xffffff, power: 1.3 }), { cast: false }));
  // 匾
  const c = document.createElement('canvas');
  c.width = 256; c.height = 112;
  const x = c.getContext('2d');
  x.fillStyle = '#1f1a1c'; x.fillRect(0, 0, 256, 112);
  x.strokeStyle = '#d8ae5c'; x.lineWidth = 9; x.strokeRect(5, 5, 246, 102);
  x.fillStyle = '#f0cc7c'; x.font = '78px LjTitle, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(glyph, 128, 60);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.92), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.18 }));
  m.position.set(0, top + 0.06, zc + 0.42);
  m.rotation.x = 0.16;
  g.add(m);
  return g;
}

// ---------- 远山 ----------

/**
 * 一层山：一排起伏的峰，山脚没在雾里。颜色事先按太阳算好（离得远，不参加场景的光）。
 * o: {z, w 多宽, h 峰高, y 山脚, top 山色, base 雾色, sharp 尖不尖, wide 山头多宽, snow 雪线以上的颜色, line 雪线（0～1）, lit 太阳的颜色, dim 背阴处的颜色}
 */
function range(seed, o) {
  const f = noise2(seed), nx = 128, nz = 11, wide = o.wide ?? 1;
  const H = (x, k) => {
    // 前后两道坡夹着一条脊；峰的高低靠几层噪声叠
    const u = x / o.w;
    let r = 0, a = 0.55, q = 5.5 / wide;
    for (let i = 0; i < 4; i++) { const v = 1 - Math.abs(2 * f(u * q * 3 + 40 + i * 13, i * 7.3 + k * 0.35) - 1); r += a * v ** (o.sharp ?? 1.7); a *= 0.5; q *= 2.05; }
    const big = 0.45 + 0.75 * f((u * 4.2) / wide + 9, seed * 0.13);
    const slope = 1 - Math.abs(k - 0.62) / (k < 0.62 ? 0.62 : 0.38); // 迎着看的这面缓，背面陡
    return o.h * (r * big) * Math.max(0, slope) ** 0.85;
  };
  const sun = AIR.sunDir.value, pos = [], col = [];
  const base = hex(o.base), top = hex(o.top), snow = o.snow !== undefined ? hex(o.snow) : null, lit = hex(o.lit ?? 0xffe2bc), dim = hex(o.dim ?? 0xb8c2dc), c = new THREE.Color();
  const P = (i, j) => { const k = j / nz, x = (i / nx - 0.5) * o.w + ((j % 2) * o.w) / nx / 2; return V(x, o.y + H(x, k), o.z + (0.5 - k) * o.d); };
  const N = V(), e1 = V(), e2 = V();
  const tri = (a, b, d) => {
    N.crossVectors(e1.subVectors(b, a), e2.subVectors(d, a)).normalize();
    const y = (a.y + b.y + d.y) / 3, t = clamp01((y - o.y) / o.h), l = Math.max(0, N.dot(sun));
    c.copy(top);
    if (snow && t > (o.line ?? 0.5) - N.y * 0.12) c.copy(snow);
    _c.copy(c).multiply(lit).multiplyScalar(1.45);
    c.multiply(dim).multiplyScalar(0.78 + 0.22 * N.y).lerp(_c, clamp01(l * 1.25));
    c.lerp(base, (1 - clamp01(t * (o.clear ?? 1.7))) ** 1.4 * 0.97);
    c.lerp(base, o.air ?? 0);
    for (const v of [a, b, d]) { pos.push(v.x, v.y, v.z); col.push(c.r, c.g, c.b); }
  };
  const _c = new THREE.Color();
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = P(i, j), b = P(i + 1, j), d = P(i + 1, j + 1), e = P(i, j + 1);
    if (j % 2) { tri(a, b, e); tri(b, d, e); } else { tri(a, b, d); tri(a, d, e); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
export function mountains(list) {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide });
  m.color = AIR.far.value;
  list.forEach((o, i) => { const q = new THREE.Mesh(range(o.seed ?? 11 + i * 17, { w: 130, d: 16, y: -3, ...o }), m); q.frustumCulled = false; g.add(q); });
  return g;
}

/** 顶上亮、底下暗：远处的一团树冠靠这个鼓起来。 */
function shadeUp(g, lo, hi) {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox, p = g.attributes.position, c = g.attributes.color;
  for (let i = 0; i < p.count; i++) { const u = clamp01((p.getY(i) - min.y) / (max.y - min.y)), k = lo + (hi - lo) * u * u * (3 - 2 * u); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); }
  return g;
}
/** 远处的林子：一团团树冠，高高低低排几行，没在雾里。near：z 到这个数为止都算近处，中间那座殿的左右 clear 米以内不长。 */
export function woods(rng, n, { near = -99, clear = 11, x = 46, z = [-17, -40], s = [0.75, 1.5], y = 0.3, colors = [0xd8602c, 0xf0a844, 0xa0a850, 0xe08a40, 0xb4bc58] } = {}) {
  const parts = [[boulder(rng, 1, 1.05, 1), 0xffffff, { at: [0, 0, 0] }]];
  for (let i = 0; i < 2; i++) { const a = i * 3 + rng(); parts.push([boulder(rng, 1, 1, 1), 0xffffff, { at: [Math.cos(a) * 0.75, -0.2 + rng() * 0.3, Math.sin(a) * 0.75], scale: 0.6 + rng() * 0.2 }]); }
  const crown = shadeUp(weld(parts, { kind: 'leaf' }), 0.3, 1.25);
  const tr = [], tint = [];
  for (let i = 0; i < n; i++) {
    const u = rng() ** 0.8, k = (s[0] + rng() * (s[1] - s[0])) * (0.8 + u * 0.6), Z = z[0] + (z[1] - z[0]) * u;
    let X = (rng() * 2 - 1) * x;
    if (Z > near && Math.abs(X) < clear) X += (X < 0 ? -1 : 1) * clear;
    tr.push(at(X, y * k + u * 1.6, Z, rng() * 6.3, k, k * (0.85 + rng() * 0.6), k));
    tint.push(jitter(rng, colors[Math.floor(rng() * colors.length)], 0.06, 0.02));
  }
  return many(crown, VC(), tr, { tints: tint, cast: false, receive: false });
}
/** 场子外头的野地：微微起伏，两种草色掺着。殿前那一块是石板，压下去不露出来。 */
export function meadow(rng, { hallX = 1.2, color = 0x8f8a4e, color2 = 0xb08c4c, z = [-8, -60], w = 130 } = {}) {
  const f = noise2(77), g = new THREE.PlaneGeometry(w, z[0] - z[1], 44, 20).rotateX(-Math.PI / 2).translate(0, 0, (z[0] + z[1]) / 2).toNonIndexed();
  const p = g.attributes.position, c = new Float32Array(p.count * 3), a = hex(color), b = hex(color2), m = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const X = p.getX(i), Z = p.getZ(i), u = clamp01((z[0] - Z) / 40); const out = Math.max(clamp01((Math.abs(X - hallX) - 9) / 4), clamp01((-20 - Z) / 4)); p.setY(i, -0.32 + out * (0.15 + u * 1.9 * f(X * 0.09 + 5, Z * 0.09) + u * 0.4)); m.copy(a).lerp(b, f(X * 0.2, Z * 0.2)).multiplyScalar(0.8 + 0.4 * f(X * 0.7 + 9, Z * 0.7)); c.set([m.r, m.g, m.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.computeVertexNormals();
  return solid(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }), { cast: false, receive: false });
}
/** 远处的竹竿：一根根细影子，越远越淡。 */
export function stalks(rng, n, { x = 40, z = [-11, -28], h = 13, color = 0x3f6a5c } = {}) {
  const tr = [], tint = [];
  for (let i = 0; i < n; i++) {
    const u = rng();
    tr.push(at((rng() * 2 - 1) * x, -0.5, z[0] + (z[1] - z[0]) * u, rng() * 6.3, 0.9 + rng() * 0.5, h * (0.75 + rng() * 0.5), 0.9 + rng() * 0.5, (rng() - 0.5) * 0.09, (rng() - 0.5) * 0.12));
    tint.push(jitter(rng, color, 0.05, 0.02));
  }
  return many(new THREE.CylinderGeometry(0.035, 0.075, 1, 5, 1, true).translate(0, 0.5, 0), matte(0xffffff, { rough: 0.6 }), tr, { tints: tint, cast: false, receive: false });
}

/** 云海：崖下一大片慢慢翻的云。 */
export function cloudSea({ low = 0x9fb4cf, high = 0xfff0e2, far = 0xd9e2ec } = {}) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: TIME, uLow: { value: hex(low) }, uHigh: { value: hex(high) }, uFar: { value: hex(far) }, uSun: AIR.sunDir, uTint: AIR.far },
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `varying vec3 vW; uniform float uTime; uniform vec3 uLow; uniform vec3 uHigh; uniform vec3 uFar; uniform vec3 uSun; uniform vec3 uTint; ${NOISE}
      void main() {
        vec2 p = vW.xz * 0.13 + vec2(uTime * 0.025, uTime * 0.01);
        vec2 w = p + fbm(p * 1.4 - uTime * 0.02) * 0.9;
        float a = fbm(w), l = fbm(w - uSun.xz * 0.2);
        float lit = clamp((a - l) * 3.4 + 0.32 + smoothstep(0.35, 0.75, a) * 0.5, 0.0, 1.0);
        lit = mix(lit, floor(lit * 4.0 + 0.5) / 4.0, 0.45);
        vec3 c = mix(uLow, uHigh, lit);
        gl_FragColor = vec4(mix(c, uFar, smoothstep(26.0, 92.0, length(vW.xz)) * 0.85) * uTint, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(190, 80).rotateX(-Math.PI / 2), m);
  sea.position.set(0, -5.5, -34);
  return sea;
}

/** 远处几只鸟，绕着圈慢慢飞。 */
export function birds(rng, n = 7, { y = 9, z = -30, color = 0x2f3036 } = {}) {
  const g = new THREE.InstancedBufferGeometry();
  // 左右两片翅膀，翅尖那头 aTip 是 1，跟着扇
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.16, 0, 0, -0.12, 0.62, 0, -0.1, 0, 0, 0.16, -0.62, 0, -0.1, 0, 0, -0.12], 3));
  g.setAttribute('aTip', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 0], 1));
  const s = Float32Array.from({ length: n * 4 }, () => rng());
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, 4));
  g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uTime: TIME, uC: { value: hex(color) }, uAt: { value: new THREE.Vector2(y, z) } },
    vertexShader: `attribute float aTip; attribute vec4 aSeed; uniform float uTime; uniform vec2 uAt;
      void main() {
        float a = uTime * (0.09 + aSeed.x * 0.03) + aSeed.y * 1.4, r = 11.0 + aSeed.z * 5.0;
        vec3 c = vec3(cos(a) * r * 1.5, uAt.x + aSeed.w * 3.0 + sin(a * 2.0) * 0.8, uAt.y + sin(a) * r * 0.5);
        float flap = sin(uTime * (5.0 + aSeed.x * 3.0) + aSeed.w * 9.0) * smoothstep(-0.4, 0.5, sin(uTime * 0.6 + aSeed.y * 9.0));
        vec3 p = position; p.y += aTip * flap * 0.34;
        float b = a + 1.5708; vec2 f = normalize(vec2(-sin(a) * 1.5, cos(a) * 0.5));
        p = vec3(p.z * f.x + p.x * f.y, p.y, p.z * f.y - p.x * f.x) * (0.8 + aSeed.z * 0.4);
        gl_Position = projectionMatrix * viewMatrix * vec4(c + p, 1.0);
      }`,
    fragmentShader: 'uniform vec3 uC; void main() { gl_FragColor = vec4(uC, 1.0);\n#include <colorspace_fragment>\n}',
  }));
  m.frustumCulled = false;
  return m;
}

// ---------- 光和火 ----------

/** 朝着镜头转的一片：axis 是长轴（世界坐标），给一个片元着色器。 */
const beamVert = /* glsl */ `
attribute vec4 aSeed; uniform vec3 uAxis; uniform vec3 uBox; uniform vec2 uSize; uniform float uTime; varying vec2 vUv; varying float vSeed; varying float vSoft;
void main() {
  vUv = uv; vSeed = aSeed.x;
  vec4 c = modelMatrix * vec4((aSeed.xyz - 0.5) * uBox, 1.0);
  vec3 eye = normalize(cameraPosition - c.xyz);
  vSoft = smoothstep(0.92, 0.35, eye.y);
  vec3 side = normalize(cross(uAxis, eye));
  vec3 p = c.xyz + uAxis * (uv.y - 0.12) * uSize.y * (0.8 + aSeed.w * 0.4) + side * (uv.x - 0.5) * uSize.x * (0.5 + aSeed.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
/** 从树缝里斜着照下来的光。box 散布的范围，size [宽, 长]。 */
export function shafts(rng, n, { color = 0xffdfa8, a = 0.16, box = [20, 0.2, 5], size = [1.6, 9] } = {}) {
  const g = new THREE.InstancedBufferGeometry();
  const q = new THREE.PlaneGeometry(1, 1);
  g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); g.setIndex(q.index);
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => rng()), 4));
  g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTime: TIME, uAxis: AIR.sunDir, uBox: { value: V(...box) }, uSize: { value: new THREE.Vector2(...size) }, uC: { value: hex(color) }, uA: { value: a }, uK: AIR.beam },
    vertexShader: beamVert,
    fragmentShader: `varying vec2 vUv; varying float vSeed; varying float vSoft; uniform vec3 uC; uniform float uA; uniform float uK; uniform float uTime; ${NOISE}
      void main() {
        float x = abs(vUv.x - 0.5) * 2.0;
        float s = n(vec2(vUv.x * 5.0 + vSeed * 40.0, uTime * 0.12 + vSeed * 9.0)) * 0.7 + n(vec2(vUv.x * 13.0 + vSeed * 20.0, uTime * 0.2)) * 0.3;
        float f = (1.0 - x * x) * (1.0 - x * x) * (0.25 + 0.75 * vSoft) * smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.35, vUv.y) * smoothstep(0.25, 0.8, s);
        gl_FragColor = vec4(uC * f * uA * uK * (0.7 + 0.3 * sin(uTime * 0.5 + vSeed * 20.0)), 1.0);
      }`,
  }));
  m.frustumCulled = false;
  m.renderOrder = 6;
  return m;
}

/** 一团火苗：竖着、永远朝着镜头。w 宽 h 高。 */
export function flame({ w = 0.95, h: tall = 1.35, power = 2.4 } = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uTime: TIME, uS: { value: new THREE.Vector2(w, tall) }, uP: { value: power } },
    vertexShader: `uniform vec2 uS; varying vec2 vUv; void main() { vUv = uv; vec4 c = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0); vec3 f = cameraPosition - c.xyz; f.y = 0.0; vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), f));
      gl_Position = projectionMatrix * viewMatrix * vec4(c.xyz + r * position.x * uS.x + vec3(0.0, position.y * uS.y, 0.0), 1.0); }`,
    fragmentShader: `varying vec2 vUv; uniform float uTime; uniform float uP; ${NOISE}
      void main() {
        vec2 q = vec2((vUv.x - 0.5) * 2.0, vUv.y);
        float t = uTime * 1.55;
        q.x += (n(vec2(q.x * 1.6, q.y * 2.6 - t * 1.7)) - 0.5) * 0.75 * q.y + (n(vec2(q.x * 4.0 + 9.0, q.y * 6.0 - t * 3.0)) - 0.5) * 0.3 * q.y;
        float body = 1.0 - abs(q.x) / (0.62 * pow(max(1.0 - q.y, 0.0), 0.72) * smoothstep(-0.06, 0.16, q.y) + 0.001);
        float lick = fbm(vec2(q.x * 3.2, q.y * 3.4 - t * 2.4));
        float k = body - lick * (0.35 + q.y * 0.95);
        float a = smoothstep(0.0, 0.07, k);
        // 一层层的：外红、中橙、芯黄
        vec3 c = mix(vec3(0.95, 0.16, 0.03), vec3(1.0, 0.46, 0.08), smoothstep(0.1, 0.2, k));
        c = mix(c, vec3(1.0, 0.86, 0.42), smoothstep(0.32, 0.46, k));
        gl_FragColor = vec4(c * uP * a, a * 0.75);
      }`,
  }));
  m.frustumCulled = false;
  m.renderOrder = 7;
  return m;
}

let _halo = null;
/** 灯的光晕。 */
export function halo(color, size, a = 0.5) {
  if (!_halo) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [k, v] of [[0, 1], [0.12, 0.62], [0.3, 0.26], [0.6, 0.07], [1, 0]]) g.addColorStop(k, `rgba(255,255,255,${v})`);
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    _halo = new THREE.CanvasTexture(c);
    _halo.userData.shared = true;
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: _halo, color, opacity: a, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  s.scale.setScalar(size);
  s.renderOrder = 6;
  return s;
}

// ---------- 飘的 ----------

/** 天上飘的东西：花瓣、雪、萤火、尘。跟着镜头中心循环。 */
export function drift(rng, n, { box = [22, 7, 18], size = 0.09, color = 0xffffff, color2 = color, fall = 0.5, wind = [0.5, 0.15], glow = false, spin = 1, alpha = 1, long = false, blink = false, power = 3 } = {}) {
  const g = new THREE.InstancedBufferGeometry();
  const src = leafGeo(long);
  g.setAttribute('position', src.attributes.position);
  g.setAttribute('normal', src.attributes.normal);
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => rng()), 4));
  g.instanceCount = n;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uTime: TIME, uBox: { value: V(...box) }, uSize: { value: size }, uColor: { value: hex(color) }, uColor2: { value: hex(color2) }, uFall: { value: fall }, uWind: { value: new THREE.Vector2(...wind) }, uSpin: { value: spin }, uAlpha: { value: alpha }, uSun: AIR.sunDir },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; uniform float uTime; uniform vec3 uBox; uniform float uSize; uniform float uFall; uniform vec2 uWind; uniform float uSpin; uniform vec3 uSun; uniform vec3 uColor; uniform vec3 uColor2;
      varying float vA; varying vec3 vC;
      mat2 rot(float a) { return mat2(cos(a), -sin(a), sin(a), cos(a)); }
      void main() {
        vec3 p = aSeed.xyz;
        p.y = fract(p.y - uTime * uFall * (0.6 + aSeed.w * 0.8) / uBox.y);
        p.x = fract(p.x + uTime * uWind.x * (0.6 + aSeed.w) / uBox.x);
        p.z = fract(p.z + uTime * uWind.y / uBox.z);
        vA = smoothstep(0.0, 0.12, p.y) * smoothstep(1.0, 0.85, p.y) * smoothstep(0.0, 0.06, p.x) * smoothstep(1.0, 0.94, p.x);
        ${blink ? 'vA *= pow(0.5 + 0.5 * sin(uTime * (1.0 + aSeed.w * 2.0) + aSeed.x * 40.0), 2.0);' : ''}
        p = (p - vec3(0.5, 0.0, 0.5)) * uBox;
        p.x += sin(uTime * 0.9 + aSeed.w * 30.0) * 0.4; p.z += cos(uTime * 0.7 + aSeed.x * 30.0) * 0.3;
        float a = uTime * uSpin * (1.0 + aSeed.w) + aSeed.x * 6.28, b = uTime * uSpin * 0.7 + aSeed.z * 6.28;
        vec3 v = position * uSize * (0.6 + aSeed.w * 0.8), nn = normal;
        v.yz = rot(a) * v.yz; v.xy = rot(b) * v.xy; nn.yz = rot(a) * nn.yz; nn.xy = rot(b) * nn.xy;
        // 正对太阳的时候一亮
        vC = mix(uColor, uColor2, step(0.5, fract(aSeed.w * 7.0))) * (0.62 + 0.75 * abs(dot(nn, uSun)));
        gl_Position = projectionMatrix * viewMatrix * vec4(p + v, 1.0);
      }`,
    fragmentShader: /* glsl */ `uniform float uAlpha; varying float vA; varying vec3 vC;
      void main() { gl_FragColor = vec4(vC${glow ? ` * ${power.toFixed(2)}` : ''}, vA * uAlpha);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return mesh;
}

/** 贴地的雾：几片大而软的薄纱，慢慢飘。 */
export function mist(rng, n, { color = 0x9fc4c4, a = 0.16, box = [24, 14], y = 0.5 } = {}) {
  const g = new THREE.InstancedBufferGeometry();
  const src = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  g.setAttribute('position', src.attributes.position);
  g.setAttribute('uv', src.attributes.uv);
  g.setIndex(src.index);
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => rng()), 4));
  g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTime: TIME, uC: { value: hex(color) }, uA: { value: a }, uBox: { value: new THREE.Vector2(...box) }, uY: { value: y } },
    vertexShader: `attribute vec4 aSeed; uniform float uTime; uniform vec2 uBox; uniform float uY; varying vec2 vUv; varying float vA; varying float vS;
      void main() { vUv = uv; vS = aSeed.w; float x = fract(aSeed.x + uTime * 0.012 * (0.5 + aSeed.w)); vA = smoothstep(0.0, 0.2, x) * smoothstep(1.0, 0.8, x);
        vec3 p = vec3((x - 0.5) * uBox.x, uY + aSeed.z * 0.7, (aSeed.y - 0.5) * uBox.y) + position * vec3(9.0 + aSeed.z * 6.0, 1.0, 4.0 + aSeed.w * 3.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `varying vec2 vUv; varying float vA; varying float vS; uniform vec3 uC; uniform float uA; uniform float uTime; ${NOISE}
      void main() { vec2 q = (vUv - 0.5) * 2.0; float f = max(0.0, 1.0 - dot(q, q)); f *= smoothstep(0.25, 0.8, fbm(vUv * vec2(3.0, 1.6) + vS * 20.0 + uTime * 0.03));
        gl_FragColor = vec4(uC, f * vA * uA * 3.2);\n#include <colorspace_fragment>\n}`,
  }));
  m.frustumCulled = false;
  m.renderOrder = 5;
  return m;
}
