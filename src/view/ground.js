// 地面：一整片不规则石板（泰森多边形）。棋盘的格子就是正中那几十块，形状跟着六角格走，边角略有出入；
// 外圈的石板更大、更旧、低一点。缝里有土，缝口长青苔。标格子用的那层颜色也在这里（一次画完，改颜色只动 uniform）。
import { THREE, dress, mulberry, jitter, solid, at, many, matte } from './mat.js';
import { leafGeo } from './trees.js';

const clip = (poly, px, pz, nx, nz) => {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = (a[0] - px) * nx + (a[1] - pz) * nz, db = (b[0] - px) * nx + (b[1] - pz) * nz;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
};

/** 一块石板的轮廓：和每个邻居的中垂线往里收 gap/2。 */
function cell(sites, i, gap, R) {
  const [x, z] = sites[i];
  let poly = [[-R, -R], [R, -R], [R, R], [-R, R]];
  const near = [];
  for (let j = 0; j < sites.length; j++) {
    if (j === i) continue;
    const d = Math.hypot(sites[j][0] - x, sites[j][1] - z);
    if (d < 9) near.push([d, j]);
  }
  near.sort((a, b) => a[0] - b[0]);
  for (const [d, j] of near) {
    let far = 0;
    for (const p of poly) far = Math.max(far, Math.hypot(p[0] - x, p[1] - z));
    if (d / 2 - gap / 2 > far) break;
    const nx = (sites[j][0] - x) / d, nz = (sites[j][1] - z) / d;
    const m = d / 2 - gap / 2;
    poly = clip(poly, x + nx * m, z + nz * m, nx, nz);
    if (poly.length < 3) return [];
  }
  return poly;
}

/** 每个角随机切掉一点：三块石板碰头的地方就空出一个小三角，青苔长在那里。 */
function chip(poly, rng, lo, hi) {
  const out = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[(i + n - 1) % n], b = poly[i], c = poly[(i + 1) % n];
    const la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const ka = Math.min(0.34, (lo + rng() * (hi - lo)) / la), kc = Math.min(0.34, (lo + rng() * (hi - lo)) / lc);
    if (la > 0.05) out.push([b[0] + (a[0] - b[0]) * ka, b[1] + (a[1] - b[1]) * ka]);
    if (lc > 0.05) out.push([b[0] + (c[0] - b[0]) * kc, b[1] + (c[1] - b[1]) * kc]);
  }
  return out;
}

/** 往里收 k（近似：每个点沿两边法线的角平分线退）。 */
function inset(poly, k) {
  const n = poly.length;
  return poly.map((b, i) => {
    const a = poly[(i + n - 1) % n], c = poly[(i + 1) % n];
    let e1x = b[0] - a[0], e1z = b[1] - a[1], e2x = c[0] - b[0], e2z = c[1] - b[1];
    const l1 = Math.hypot(e1x, e1z) || 1, l2 = Math.hypot(e2x, e2z) || 1;
    e1x /= l1; e1z /= l1; e2x /= l2; e2z /= l2;
    // 顺着 [x,z] 从上往下看是顺时针还是逆时针由外面保证：内侧法线 = 边方向转 +90°
    let nx = -e1z - e2z, nz = e1x + e2x;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l; nz /= l;
    const cos = Math.max(0.5, nx * -e1z + nz * e1x);
    return [b[0] + (nx * k) / cos, b[1] + (nz * k) / cos];
  });
}
const area = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;

/** 收集三角形，最后一次变成网格。每个点除了颜色还记：离石板边多远（负的是侧面，不算边），以及取纹理的坐标。 */
class Soup {
  constructor() { this.p = []; this.c = []; this.e = []; this.t = []; this.frame(0, 0, 0, 1); }
  /** 接下来这块石板的纹理：绕 (ox, oz) 转 turn，再错开。 */
  frame(ox, oz, turn, size, du = 0, dv = 0) { this.f = [ox, oz, Math.cos(turn) / size, Math.sin(turn) / size, du, dv]; }
  tri(a, b, c, ca, cb = ca, cc = ca, ea = -1, eb = ea, ec = ea) {
    this.p.push(...a, ...c, ...b);
    for (const k of [ca, cc, cb]) this.c.push(k.r, k.g, k.b);
    this.e.push(ea, ec, eb);
    const [ox, oz, cs, sn, du, dv] = this.f;
    for (const q of [a, c, b]) {
      const x = q[0] - ox, z = q[2] - oz + q[1]; // 立面上靠高低拉开
      this.t.push(x * cs - z * sn + du, x * sn + z * cs + dv);
    }
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    g.setAttribute('aEdge', new THREE.Float32BufferAttribute(this.e, 1));
    g.computeVertexNormals();
    return g;
  }
}

/**
 * 石板的材质：棱磨得发亮，缝边积灰、长苔，低洼的地方有水光（水是平的，照得见天）。
 * pal.wet 湿到几成，pal.dirt 灰什么颜色，pal.creep 青苔爬上来几成。
 */
function slabMaterial(pal) {
  const u = {
    uDirt: { value: new THREE.Color(pal.dirt ?? 0x8a7a6c) }, uMoss: { value: new THREE.Color(pal.moss[0]) },
    uWear: { value: new THREE.Vector4(pal.wet ?? 0, pal.creep ?? 0.4, pal.worn ?? 0.22, pal.dust ?? 0.7) },
  };
  const extra = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aEdge; varying float vEdge;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEdge = aEdge;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vEdge; uniform vec3 uDirt; uniform vec3 uMoss; uniform vec4 uWear;')
      .replace('#include <lights_physical_fragment>', `{
        float on = step(0.0, vEdge), e = max(vEdge, 0.0);
        vec2 w = vLjWorld.xz;
        vec4 fine = ljNoises(w * 7.7), broad = ljNoises(w * 0.62 + 21.0); // 细的、大片的各取一次，够用了
        float n2 = fine.r, n3 = fine.a;
        float brk = (n2 - 0.5) * 0.11 + (n3 - 0.5) * 0.06;
        float worn = (1.0 - smoothstep(0.0, 0.05, e + brk * 0.45)) * on;
        diffuseColor.rgb *= 1.0 + worn * uWear.z;
        float dirt = (1.0 - smoothstep(0.02, 0.3, e + brk * 1.6)) * on * (1.0 - worn * 0.7);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * uDirt * 1.5, dirt * uWear.w);
        float mo = on * smoothstep(0.55, 0.75, broad.r * 0.7 + n2 * 0.3 + (0.16 - e) * 1.5) * uWear.y;
        diffuseColor.rgb = mix(diffuseColor.rgb, uMoss * (0.75 + 0.6 * n3), mo);
        roughnessFactor = mix(roughnessFactor, 0.98, mo);
        #if LJ_LEVEL > 0
        float wet = uWear.x * smoothstep(0.5, 0.68, broad.g - brk) * (1.0 - mo) * smoothstep(0.75, 0.95, abs((vec4(nonPerturbedNormal, 0.0) * viewMatrix).y));
        diffuseColor.rgb *= 1.0 - 0.45 * wet;
        roughnessFactor = mix(roughnessFactor, 0.2, wet);
        normal = normalize(mix(normal, nonPerturbedNormal, wet * 0.8));
        #endif
      }
      #include <lights_physical_fragment>`);
  };
  extra.key = 'slab';
  return dress(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true }), { surf: 'stone', bump: 1.25, extra });
}

/**
 * pal: {stone:[…], outer:[…], soil, moss:[…], mossy 0～1, wet, creep, worn, litter: [颜色…], pebble}
 * off(x, z)：这个地方没有地（崖外）。
 * 返回 {group, polys（每格的轮廓，[x,y,z] 一圈）}
 */
export function buildGround(B, terr, pal, seed = 7, off = null) {
  const rng = mulberry(seed);
  const R = 19;
  const sites = [];
  for (let i = 0; i < B.n; i++) sites.push([B.x[i] + (rng() - 0.5) * 0.2, B.z[i] + (rng() - 0.5) * 0.2]);
  const SQ = Math.sqrt(3);
  const inBoard = new Set(Array.from({ length: B.n }, (_, i) => `${Math.round(B.x[i] * 100)}|${Math.round(B.z[i] * 100)}`));
  for (let row = -2; row < B.h + 2; row++) for (let c = -2; c < B.w + 2; c++) {
    const x = SQ * (c + (row & 1 ? 0.5 : 0) - (B.w - 1) / 2), z = 1.5 * (row - (B.h - 1) / 2);
    if (inBoard.has(`${Math.round(x * 100)}|${Math.round(z * 100)}`)) continue;
    let d = 99;
    for (let i = 0; i < B.n; i++) d = Math.min(d, Math.hypot(B.x[i] - x, B.z[i] - z));
    if (d < 1.8) sites.push([x + (rng() - 0.5) * 0.3, z + (rng() - 0.5) * 0.3]);
  }
  const ringEnd = sites.length;
  for (let t = 0; t < 5200 && sites.length < 260; t++) {
    const x = (rng() * 2 - 1) * (R - 1), z = (rng() * 2 - 1) * (R - 1);
    let ok = true;
    for (let j = 0; j < sites.length && ok; j++) if (Math.hypot(sites[j][0] - x, sites[j][1] - z) < (j < ringEnd ? 2.0 : 2.9)) ok = false;
    if (ok) sites.push([x, z]);
  }

  const S = new Soup();
  const col = (hex, l = 0.03) => jitter(rng, hex, l, 0.008, 0.02);
  const mul = (c, k) => c.clone().multiplyScalar(k);
  const polys = [];
  for (let i = 0; i < sites.length; i++) {
    const isCell = i < B.n;
    if (isCell && terr[i] === 2) { polys.push(null); }
    if (!isCell && off?.(sites[i][0], sites[i][1])) continue;
    const gap = isCell ? 0.06 : 0.07;
    let poly = cell(sites, i, gap, R + 1);
    if (poly.length < 3) continue;
    if (area(poly) < 0) poly.reverse();
    poly = chip(poly, rng, isCell ? 0.05 : 0.07, isCell ? 0.17 : 0.34);
    if (isCell && terr[i] === 2) { polys[i] = { hole: poly }; continue; }
    const y = isCell ? 0 : -0.075 - rng() * 0.05 - (i >= ringEnd ? rng() * 0.04 : 0);
    const tx = (rng() - 0.5) * (isCell ? 0.022 : 0.05), tz = (rng() - 0.5) * (isCell ? 0.022 : 0.05);
    const [cx, cz] = sites[i];
    const lift = (p, dy = 0) => [p[0], y + (p[0] - cx) * tx + (p[1] - cz) * tz + dy, p[1]];
    const base = col(isCell ? pal.stone[Math.floor(rng() * pal.stone.length)] : pal.outer[Math.floor(rng() * pal.outer.length)], isCell ? 0.016 : 0.028);
    const Q = inset(poly, 0.035), I = inset(poly, 0.24);
    const n = poly.length;
    const rim = mul(base, isCell ? 1.05 : 1.02), side = mul(base, 0.6), foot = mul(base, 0.3), near = mul(base, 0.96);
    S.frame(cx, cz, rng() * 6.283, isCell ? 2.5 : 3.1, rng(), rng());
    const far = 0.24;
    for (let k = 0; k < n; k++) {
      const k2 = (k + 1) % n;
      const a = lift(poly[k], -0.03), b = lift(poly[k2], -0.03), qa = lift(Q[k]), qb = lift(Q[k2]), ia = lift(I[k]), ib = lift(I[k2]);
      const da = [a[0], y - 0.32, a[2]], db = [b[0], y - 0.32, b[2]];
      S.tri(a, da, b, side, foot, side); S.tri(b, da, db, side, foot, foot);
      S.tri(qa, a, b, rim, rim, rim, 0, 0, 0); S.tri(qa, b, qb, rim, rim, rim, 0, 0, 0);
      S.tri(ia, qa, qb, base, near, near, far, 0.01, 0.01); S.tri(ia, qb, ib, base, near, base, far, 0.01, far);
    }
    // 顶面：从一个角散开的几大片，明暗差一点点，像凿出来的
    const k0 = Math.floor(rng() * n);
    const cut1 = 1 + Math.floor(rng() * (n - 2)), cut2 = 1 + Math.floor(rng() * (n - 2));
    const spread = isCell ? 0.045 : 0.08;
    const tone = [1, 1 + (rng() - 0.5) * 2 * spread, 1 + (rng() - 0.5) * 2 * spread];
    for (let k = 1; k < n - 1; k++) {
      const g = tone[(k > cut1 ? 1 : 0) + (k > cut2 ? 1 : 0)];
      const c = mul(base, g);
      S.tri(lift(I[k0]), lift(I[(k0 + k) % n]), lift(I[(k0 + k + 1) % n]), c, c, c, far, far, far);
    }
    if (isCell) polys.push({ rim: Q.map((p) => lift(p, 0.014)), c: lift([cx, cz], 0.014) });
  }
  const group = new THREE.Group();
  const slabs = solid(S.geo(), slabMaterial(pal), { cast: false });
  slabs.name = 'slabs';
  group.add(slabs);

  // 缝底的土，和缝口的青苔
  const under = new Soup();
  const soil = new THREE.Color(pal.soil);
  // 土：铺一层方格，崖外的不铺
  const G = off ? 1.5 : 60;
  for (let x = -60; x < 60; x += G) for (let z = -60; z < 60; z += G) {
    if (off && (Math.hypot(x, z) > 27 || off(x + G / 2, z + G / 2))) continue;
    under.tri([x, -0.2, z], [x, -0.2, z + G], [x + G, -0.2, z + G], soil);
    under.tri([x, -0.2, z], [x + G, -0.2, z + G], [x + G, -0.2, z], soil);
  }
  const joints = new Map();
  for (let i = 0; i < Math.min(sites.length, 330); i++) {
    if (Math.hypot(sites[i][0], sites[i][1]) > 15) continue;
    const p = cell(sites, i, 0, R + 1);
    const n = p.length;
    for (let k = 0; k < n; k++) {
      const key = `${Math.round(p[k][0] * 20)}|${Math.round(p[k][1] * 20)}`;
      if (!joints.has(key)) joints.set(key, { at: p[k], arms: [], on: i < B.n });
      const J = joints.get(key);
      J.on ||= i < B.n;
      for (const q of [p[(k + 1) % n], p[(k + n - 1) % n]]) {
        const dx = q[0] - p[k][0], dz = q[1] - p[k][1], l = Math.hypot(dx, dz);
        if (l < 0.08) continue;
        const a = Math.atan2(dz, dx);
        if (!J.arms.some((o) => Math.abs(Math.atan2(Math.sin(o.a - a), Math.cos(o.a - a))) < 0.2)) J.arms.push({ a, l });
      }
    }
  }
  const tufts = [];
  for (const J of joints.values()) {
    if (rng() > (J.on ? pal.mossy * 0.7 : pal.mossy)) continue;
    const big = J.on ? 1 : 1.35;
    J.arms.sort((a, b) => a.a - b.a);
    const top = J.on ? -0.045 : -0.115;
    const [x, z] = J.at;
    if (off?.(x, z)) continue;
    const core = J.arms.map((m, i) => {
      const nx = J.arms[(i + 1) % J.arms.length];
      let mid = (m.a + nx.a) / 2;
      if (nx.a < m.a) mid += Math.PI;
      const r = (0.11 + rng() * 0.09) * big;
      return [x + Math.cos(mid) * r, top, z + Math.sin(mid) * r];
    });
    const c0 = jitter(rng, pal.moss[Math.floor(rng() * pal.moss.length)], 0.03, 0.01, 0.04);
    J.arms.forEach((m, i) => {
      const L = Math.min(m.l * 0.62, (0.15 + rng() * 0.75) * big);
      const w = 0.1 * big;
      const px = -Math.sin(m.a) * w, pz = Math.cos(m.a) * w;
      const tip = [x + Math.cos(m.a) * L, top - 0.03, z + Math.sin(m.a) * L];
      const A = core[(i + J.arms.length - 1) % J.arms.length], C = core[i];
      const c = c0.clone().multiplyScalar(0.92 + rng() * 0.16);
      const O = [x, top + 0.02, z];
      under.tri(O, C, A, c);
      under.tri([x + px * 0.8 + Math.cos(m.a) * 0.08, top, z + pz * 0.8 + Math.sin(m.a) * 0.08], tip, [x - px * 0.8 + Math.cos(m.a) * 0.08, top, z - pz * 0.8 + Math.sin(m.a) * 0.08], c);
    });
    if (rng() < 0.35) tufts.push([x, top, z, big]);
  }
  const low = solid(under.geo(), dress(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }), { surf: pal.soft ?? 'soil' }), { cast: false });
  low.name = 'soil';
  group.add(low);
  scatter(rng, group, [...joints.values()], sites, pal, off);
  return { group, polys, tufts, sites, ringEnd };
}

/** 散在地上的小东西：缝里的碎石子，风吹来的落叶（多半堆在缝边）。 */
function scatter(rng, group, joints, sites, pal, off) {
  if (pal.pebble) {
    const tr = [], tint = [];
    for (const J of joints) {
      if (rng() > 0.4 || off?.(J.at[0], J.at[1])) continue;
      for (let i = 0; i < 1 + rng() * 3; i++) {
        const a = rng() * 6.283, d = rng() * 0.2;
        tr.push(at(J.at[0] + Math.cos(a) * d, J.on ? -0.06 : -0.13, J.at[1] + Math.sin(a) * d, rng() * 6, 0.022 + rng() * 0.035));
        tint.push(jitter(rng, pal.pebble, 0.07));
      }
    }
    group.add(many(new THREE.IcosahedronGeometry(1, 0).scale(1, 0.75, 1), matte(0xffffff, { rough: 0.9 }), tr, { tints: tint, cast: false }));
  }
  if (pal.litter) {
    const tr = [], tint = [];
    const drop = (x, z, y) => {
      if (off?.(x, z)) return;
      tr.push(at(x, y, z, rng() * 6.283, 0.075 + rng() * 0.05, undefined, undefined, (rng() - 0.5) * 0.5, (rng() - 0.5) * 0.5));
      tint.push(jitter(rng, pal.litter[Math.floor(rng() * pal.litter.length)], 0.07, 0.02));
    };
    for (const J of joints) {
      const n = rng() < 0.3 ? 1 + Math.floor(rng() * 4) : 0;
      for (let i = 0; i < n; i++) drop(J.at[0] + (rng() - 0.5) * 0.7, J.at[1] + (rng() - 0.5) * 0.7, J.on ? 0.015 : -0.05);
    }
    for (let i = 0; i < (pal.litterN ?? 90); i++) { const s = sites[Math.floor(rng() * sites.length)]; if (Math.hypot(s[0], s[1]) < 15) drop(s[0] + (rng() - 0.5) * 1.8, s[1] + (rng() - 0.5) * 1.8, 0.012); }
    group.add(many(leafGeo(pal.leaf), matte(0xffffff, { side: THREE.DoubleSide, thin: 0.3, rough: 0.7 }), tr, { tints: tint, cast: false }));
  }
}

// ---------- 标格子的那一层 ----------

const MARK_VERT = /* glsl */ `
#define N ${64}
attribute float aCell; attribute vec2 aEdge;
uniform vec4 uFill[N]; uniform vec4 uLine[N]; uniform vec4 uKind[N];
varying vec2 vEdge; flat varying vec4 vFill; flat varying vec4 vLine; flat varying vec4 vKind; varying vec3 vP;
void main() {
  int i = int(aCell + 0.5);
  vFill = uFill[i]; vLine = uLine[i]; vKind = uKind[i]; vEdge = aEdge; vP = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const MARK_FRAG = /* glsl */ `
uniform float uTime; uniform float uAll;
varying vec2 vEdge; flat varying vec4 vFill; flat varying vec4 vLine; flat varying vec4 vKind; varying vec3 vP;
void main() {
  float d = vEdge.x * vEdge.y; // 离格子边多远（米）
  float aa = fwidth(d) * 1.2 + 0.002;
  // vKind: x 斜纹（正的往这边斜，负的往那边斜） y 线往里收多少 z 线宽 w 一闪一闪
  float beat = 1.0 + vKind.w * 0.35 * sin(uTime * 6.0);
  float glow = exp(-d * 5.0);
  float fill = vFill.a * (0.62 + 0.7 * glow) * beat;
  float s = (vP.x + (vKind.x < 0.0 ? -vP.z : vP.z)) * 5.2 - uTime * 0.35;
  float hatch = smoothstep(0.42, 0.5, abs(fract(s) - 0.5) * 2.0 * 0.62 + 0.18);
  fill *= mix(1.0, 0.55 + 0.75 * hatch, abs(vKind.x));
  float line = (1.0 - smoothstep(vKind.z * 0.5, vKind.z * 0.5 + aa, abs(d - vKind.y))) * vLine.a * beat;
  float a = clamp(fill + line, 0.0, 1.0) * uAll;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(vFill.rgb, vLine.rgb, clamp(line / max(fill + line, 0.001), 0.0, 1.0)), a);
  #include <colorspace_fragment>
}`;

export class Marks {
  constructor(polys) {
    const pos = [], cell = [], edge = [];
    polys.forEach((p, i) => {
      if (!p || p.hole) return;
      const n = p.rim.length;
      for (let k = 0; k < n; k++) {
        const a = p.rim[k], b = p.rim[(k + 1) % n];
        const ex = b[0] - a[0], ez = b[2] - a[2], l = Math.hypot(ex, ez) || 1;
        const apo = Math.abs((p.c[0] - a[0]) * ez - (p.c[2] - a[2]) * ex) / l;
        pos.push(...p.c, ...b, ...a);
        cell.push(i, i, i);
        edge.push(1, apo, 0, apo, 0, apo);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aCell', new THREE.Float32BufferAttribute(cell, 1));
    g.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 2));
    const v = () => Array.from({ length: 64 }, () => new THREE.Vector4(0, 0, 0, 0));
    this.u = { uFill: { value: v() }, uLine: { value: v() }, uKind: { value: v() }, uTime: { value: 0 }, uAll: { value: 1 } };
    const m = new THREE.ShaderMaterial({ vertexShader: MARK_VERT, fragmentShader: MARK_FRAG, uniforms: this.u, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.goal = Array.from({ length: 64 }, () => ({ fill: new THREE.Vector4(0, 0, 0, 0), line: new THREE.Vector4(0, 0, 0, 0), kind: new THREE.Vector4(0, 0.05, 0.05, 0) }));
    for (const k of this.u.uKind.value) k.set(0, 0.05, 0.05, 0);
  }

  /** o: {fill, fa, line, la, hatch, inset, width, beat}；不给就是什么都不标。 */
  set(i, o = null) {
    const g = this.goal[i];
    if (!o) { g.fill.w = 0; g.line.w = 0; g.kind.x = 0; g.kind.w = 0; return; }
    if (o.fill !== undefined) { _c.set(o.fill); g.fill.set(_c.r, _c.g, _c.b, o.fa ?? 0.4); } else g.fill.w = 0;
    if (o.line !== undefined) { _c.set(o.line); g.line.set(_c.r, _c.g, _c.b, o.la ?? 0.9); } else g.line.w = 0;
    g.kind.set(o.hatch ?? 0, o.inset ?? 0.05, o.width ?? 0.05, o.beat ?? 0);
  }

  update(dt, time) {
    this.u.uTime.value = time;
    const k = 1 - Math.exp(-dt * 16);
    for (let i = 0; i < 64; i++) {
      const g = this.goal[i], f = this.u.uFill.value[i], l = this.u.uLine.value[i], n = this.u.uKind.value[i];
      // 从没有到有：颜色先换好，只让深浅慢慢来，不会从黑里透出来
      if (f.w < 0.01) { f.x = g.fill.x; f.y = g.fill.y; f.z = g.fill.z; }
      if (l.w < 0.01) { l.x = g.line.x; l.y = g.line.y; l.z = g.line.z; }
      f.lerp(g.fill, k);
      l.lerp(g.line, k);
      n.lerp(g.kind, k);
    }
  }
}
const _c = new THREE.Color();
