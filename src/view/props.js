// 场上的摆设：墙、兵器架、井、灯笼、旗、鼓、石头……用代码搭，低多边形；每个零件说清楚是什么材料。
import { THREE, matte, solid, at, block, boulder, weld, jitter, dress, many } from './mat.js';
import { tree } from './trees.js';
import { halo } from './vista.js';

const hex = (c) => new THREE.Color(c);
const cyl = (r0, r1, h, n = 7) => new THREE.CylinderGeometry(r1, r0, h, n).translate(0, h / 2, 0);
const VC = () => matte(0xffffff, { vc: true });

/** 一段石墙：两三层石块，上面压一排盖石，隔一段一根方柱。从 -len/2 到 len/2，朝 +z。 */
export function wall(rng, len, { h = 0.95, stone = 0x9b8c84, cap = 0xb0a197, post = 4.6 } = {}) {
  const parts = [];
  const rows = Math.max(2, Math.round(h / 0.34));
  const rh = h / rows;
  for (let r = 0; r < rows; r++) {
    let x = -len / 2 - rng() * 0.5;
    while (x < len / 2) {
      const w = 0.62 + rng() * 0.75;
      parts.push([block(w - 0.035, rh - 0.03, 0.6 + rng() * 0.07, 0.04), jitter(rng, stone, 0.055, 0.012, 0.03), { at: [x + w / 2, rh * (r + 0.5), (rng() - 0.5) * 0.05], rot: [0, (rng() - 0.5) * 0.03, 0], kind: 'brick' }]);
      x += w;
    }
  }
  let x = -len / 2;
  while (x < len / 2) {
    const w = 1.1 + rng() * 0.9;
    parts.push([block(w - 0.03, 0.2, 0.82, 0.05), jitter(rng, cap, 0.03, 0.008), { at: [x + w / 2, h + 0.09, (rng() - 0.5) * 0.03], rot: [0, (rng() - 0.5) * 0.02, (rng() - 0.5) * 0.015] }]);
    x += w;
  }
  for (let p = -len / 2 + post * 0.45; p < len / 2; p += post) {
    parts.push([block(0.72, h + 0.34, 0.86, 0.05), jitter(rng, stone, 0.03), { at: [p, (h + 0.34) / 2, 0.02], kind: 'brick' }]);
    parts.push([block(0.92, 0.2, 1.04, 0.06), jitter(rng, cap, 0.02), { at: [p, h + 0.42, 0.02] }], [block(0.6, 0.12, 0.7, 0.04), jitter(rng, cap, 0.02), { at: [p, h + 0.57, 0.02] }]);
  }
  return solid(weld(parts, { sink: 0.55 }), VC());
}

/** 兵器架：两头有斜撑，插着枪和斧。 */
export function rack(rng, { w = 2.1 } = {}) {
  const wood = 0x8a5c44, dark = 0x65432f, steel = 0xd8dce2;
  const p = [];
  const W = (g, c, t) => p.push([g, c, { ...t, kind: 'wood' }]);
  for (const s of [-1, 1]) {
    W(block(0.14, 1.38, 0.14, 0.025), jitter(rng, wood), { at: [(s * w) / 2, 0.69, 0] });
    p.push([block(0.17, 0.07, 0.17, 0.02), 0xd8ae5c, { at: [(s * w) / 2, 1.4, 0], kind: 'gold' }]);
    W(block(0.1, 0.72, 0.1, 0.02), dark, { at: [(s * w) / 2, 0.3, 0.24], rot: [-0.72, 0, 0] });
    W(block(0.1, 0.72, 0.1, 0.02), dark, { at: [(s * w) / 2, 0.3, -0.24], rot: [0.72, 0, 0] });
  }
  for (const y of [0.45, 1.02]) W(block(w + 0.34, 0.12, 0.14, 0.025), jitter(rng, wood), { at: [0, y, 0.02] });
  W(block(w + 0.1, 0.09, 0.3, 0.02), dark, { at: [0, 0.16, 0.02] });
  const head = (x, y, kind) => {
    if (kind === 'spear') p.push([new THREE.ConeGeometry(0.075, 0.38, 4).scale(1, 1, 0.35).translate(0, 0.19, 0), steel, { at: [x, y, 0.04], kind: 'steel' }], [new THREE.CylinderGeometry(0.03, 0.085, 0.24, 7), 0xb23a2c, { at: [x, y - 0.14, 0.05], kind: 'cloth' }], [cyl(0.035, 0.035, 0.07, 7), 0xd8ae5c, { at: [x, y - 0.03, 0.045], kind: 'gold' }]);
    else {
      p.push([new THREE.CylinderGeometry(0.3, 0.3, 0.045, 9, 1, false, 0.5, 2.2).rotateX(Math.PI / 2), steel, { at: [x, y - 0.03, 0.05], kind: 'steel' }], [new THREE.CylinderGeometry(0.22, 0.22, 0.045, 7, 1, false, Math.PI + 0.7, 1.7).rotateX(Math.PI / 2), steel, { at: [x, y - 0.03, 0.05], kind: 'steel' }]);
      p.push([new THREE.ConeGeometry(0.05, 0.24, 4).translate(0, 0.14, 0), steel, { at: [x, y, 0.05], kind: 'steel' }], [cyl(0.045, 0.045, 0.2, 7), 0xd8ae5c, { at: [x, y - 0.14, 0.05], kind: 'gold' }]);
    }
  };
  for (const [x, h, k] of [[-0.62, 1.55, 'spear'], [-0.12, 1.62, 'spear'], [0.42, 1.55, 'axe']]) { p.push([cyl(0.028, 0.026, h, 7), 0x9a6a4c, { at: [x, 0.16, 0.12], rot: [-0.06, 0, 0], kind: 'lacquer' }]); head(x, h + 0.14, k); }
  return solid(weld(p, { sink: 0.65 }), VC());
}

/** 八角石井，一汪水。 */
export function well(rng, { r = 1.25, stone = 0xa8988f, water = 0x2f6066 } = {}) {
  const g = new THREE.Group();
  const p = [], n = 8;
  const push = (geo, c, x, y, z, a, kind) => { const w = geo.userData.worn; const q = geo.translate(x, y, z).rotateY(a); q.userData.worn = w; p.push([q, c, { kind }]); };
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2, w = 2 * r * Math.tan(Math.PI / n);
    push(block(w * 0.98, 0.52, 0.32, 0.05), jitter(rng, stone, 0.04), 0, 0.26, r - 0.16, a, 'brick');
    push(block(w * 1.12, 0.17, 0.46, 0.06), jitter(rng, stone, 0.03).multiplyScalar(1.12), 0, 0.58, r - 0.15, a, 'stone');
  }
  g.add(solid(weld(p, { sink: 0.6 }), VC()));
  const w = new THREE.Mesh(new THREE.CircleGeometry(r * 0.92, 16).rotateX(-Math.PI / 2), waterMaterial(water));
  w.position.y = 0.4;
  w.receiveShadow = true;
  g.add(w);
  return g;
}

/** 水面：照得见天，波纹是两层慢慢错开的起伏。 */
export function waterMaterial(color = 0x3f6f74, light = 0x9fd0cc) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.06, metalness: 0 });
  const L = { value: hex(light) };
  const extra = (sh) => {
    sh.uniforms.uLight = L;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uLight;')
      .replace('#include <lights_physical_fragment>', `{
        vec2 q = vLjWorld.xz * 1.6;
        vec2 r = vec2(ljNoise(q + uTime * 0.25) - ljNoise(q + vec2(0.35, 0.0) + uTime * 0.25), ljNoise(q + 7.0 - uTime * 0.2) - ljNoise(q + vec2(7.0, 7.35) - uTime * 0.2));
        normal = normalize(normal + (viewMatrix * vec4(r.x, 0.0, r.y, 0.0)).xyz * 0.55);
        float w1 = ljNoise(q * 1.4 + vec2(uTime * 0.35, uTime * 0.2)), w2 = ljNoise(q * 2.4 - vec2(uTime * 0.28, -uTime * 0.22));
        diffuseColor.rgb = mix(diffuseColor.rgb, uLight, smoothstep(0.07, 0.0, abs(w1 - w2)) * 0.35);
      }
      #include <lights_physical_fragment>`);
  };
  extra.key = 'water';
  return dress(m, { extra });
}

/** 石灯笼。power 大于 0：里面点着灯。 */
export function lantern(rng, { stone = 0xa1958c, glow = 0xffb45e, power = 1.6, k = 1 } = {}) {
  const g = new THREE.Group();
  const c = () => jitter(rng, stone, 0.04);
  const p = [
    [cyl(0.42, 0.36, 0.16, 6), c()], [cyl(0.3, 0.2, 0.1, 6), c(), { at: [0, 0.16, 0] }], [cyl(0.17, 0.14, 0.56, 6), c(), { at: [0, 0.24, 0] }], [cyl(0.2, 0.34, 0.14, 6), c(), { at: [0, 0.78, 0] }],
    [cyl(0.56, 0.2, 0.2, 6), c().multiplyScalar(1.06), { at: [0, 1.23, 0] }], [cyl(0.2, 0.1, 0.08, 6), c(), { at: [0, 1.43, 0] }], [cyl(0.59, 0.56, 0.05, 6), c(), { at: [0, 1.18, 0] }], [new THREE.IcosahedronGeometry(0.095, 0).scale(1, 1.3, 1), c(), { at: [0, 1.58, 0] }],
  ];
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; p.push([block(0.08, 0.28, 0.08, 0.01), c(), { at: [Math.cos(a) * 0.25, 1.05, Math.sin(a) * 0.25], rot: [0, -a, 0] }]); }
  // 飞檐的六个角翘起来一点
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + 0.0; p.push([new THREE.ConeGeometry(0.05, 0.16, 4).rotateZ(-1.0), c(), { at: [Math.cos(a) * 0.57, 1.25, Math.sin(a) * 0.57], rot: [0, -a, 0] }]); }
  g.add(solid(weld(p, { sink: 0.6 }), VC()));
  if (power > 0) {
    g.add(solid(cyl(0.2, 0.2, 0.24, 6).translate(0, 0.94, 0), matte(0x3a2a1c, { glow, power }), { cast: false }));
    const s = halo(glow, 1.5 + power * 0.5, Math.min(0.75, 0.16 * power));
    s.position.y = 1.08;
    g.add(s);
  }
  g.scale.setScalar(k);
  return g;
}

/** 挂布幡的杆子。 */
export function banner(rng, { h = 3.4, w = 0.7, cloth = 0xa83a2c, trim = 0xe0b45c, wood = 0x6b4a38, glyph = null } = {}) {
  const g = new THREE.Group();
  g.add(solid(weld([
    [cyl(0.07, 0.05, h, 7), wood, { kind: 'lacquer' }], [block(w + 0.3, 0.07, 0.07, 0.01), wood, { at: [w * 0.35, h - 0.22, 0], kind: 'lacquer' }], [new THREE.IcosahedronGeometry(0.1, 0).scale(1, 1.4, 1), trim, { at: [0, h + 0.07, 0], kind: 'gold' }], [cyl(0.075, 0.075, 0.08, 7), trim, { at: [0, h - 0.34, 0], kind: 'gold' }],
    [cyl(0.32, 0.22, 0.24, 7), 0x8d8178], [new THREE.ConeGeometry(0.05, 0.18, 5).rotateX(Math.PI), 0xb23a2c, { at: [w * 0.35 + w / 2 + 0.12, h - 0.38, 0], kind: 'cloth' }],
  ], { sink: 0.7 }), VC()));
  const L = h * 0.62;
  const geo = new THREE.PlaneGeometry(w, L, 5, 12).translate(w * 0.5, -L / 2, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.9, map: clothTexture(cloth, trim, glyph) });
  const extra = (sh) => {
    // 旗面随风一道道地鼓，法线跟着变，光影才会在上面滚
    sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      float q0 = -position.y;
      objectNormal = normalize(vec3(-cos(uTime * 2.1 + q0 * 2.6 + position.x * 4.0) * 0.3 * q0, cos(uTime * 2.1 + q0 * 2.6 + position.x * 4.0) * 0.19 * q0, 1.0));`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      float q = -transformed.y;
      transformed.z += sin(uTime * 2.1 + q * 2.6 + position.x * 4.0) * 0.075 * q + sin(uTime * 0.7) * 0.06 * q;
      transformed.x += sin(uTime * 1.3 + q * 1.7) * 0.02 * q;`);
  };
  extra.key = 'flag';
  dress(mat, { extra, surf: 'cloth', thin: 0.4 });
  const f = new THREE.Mesh(geo, mat);
  f.position.set(0, h - 0.26, 0);
  f.castShadow = f.receiveShadow = true;
  g.add(f);
  return g;
}
function clothTexture(cloth, trim, glyph) {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 320;
  const x = c.getContext('2d');
  const s = (h) => '#' + hex(h).getHexString();
  x.fillStyle = s(cloth);
  x.fillRect(0, 0, 96, 320);
  x.strokeStyle = s(trim);
  x.lineWidth = 5;
  x.strokeRect(8, 8, 80, 304);
  x.fillStyle = s(trim);
  if (glyph) {
    x.font = '64px LjTitle, serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    [...glyph].forEach((ch, i) => x.fillText(ch, 48, 78 + i * 78));
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** 木人桩。 */
export function dummy(rng) {
  const w = 0x9a6e50, d = 0x74503c;
  const p = [
    [cyl(0.42, 0.36, 0.14, 8), 0x8d8178, { kind: 'stone' }], [cyl(0.17, 0.16, 1.55, 9), jitter(rng, w), { at: [0, 0.12, 0] }], [cyl(0.13, 0.05, 0.08, 9), d, { at: [0, 1.67, 0] }],
    [cyl(0.05, 0.035, 0.62, 6), w, { at: [0, 1.18, 0], rot: [1.45, 0, 0.35] }], [cyl(0.05, 0.035, 0.62, 6), w, { at: [0, 1.18, 0], rot: [1.45, 0, -0.35] }], [cyl(0.05, 0.035, 0.58, 6), w, { at: [0, 0.82, 0], rot: [1.45, 0, 0] }],
  ];
  for (const y of [1.3, 1.36, 0.58, 0.64]) p.push([cyl(0.19, 0.19, 0.055, 9), jitter(rng, 0xc7a46c, 0.05), { at: [0, y, 0], kind: 'cloth' }]);
  return solid(weld(p, { kind: 'wood', sink: 0.6 }), VC());
}

/** 大鼓，架在架子上。 */
export function drum(rng) {
  const red = 0xb03426, wood = 0x6b4836, skin = 0xead9b8;
  const p = [];
  p.push([new THREE.CylinderGeometry(0.62, 0.62, 0.62, 16).rotateX(Math.PI / 2), red, { at: [0, 1.12, 0], kind: 'lacquer' }], [new THREE.CylinderGeometry(0.69, 0.69, 0.28, 16).rotateX(Math.PI / 2), hex(red).multiplyScalar(1.15), { at: [0, 1.12, 0], kind: 'lacquer' }]);
  for (const s of [-1, 1]) {
    p.push([new THREE.CylinderGeometry(0.57, 0.57, 0.03, 16).rotateX(Math.PI / 2), skin, { at: [0, 1.12, s * 0.32], kind: 'bone' }], [new THREE.CylinderGeometry(0.2, 0.2, 0.032, 14).rotateX(Math.PI / 2), 0xd9bd92, { at: [0, 1.12, s * 0.322], kind: 'bone' }]);
    for (let i = 0; i < 16; i++) p.push([new THREE.IcosahedronGeometry(0.034, 0), 0xe0b45c, { at: [Math.cos((i / 16) * 6.283) * 0.6, 1.12 + Math.sin((i / 16) * 6.283) * 0.6, s * 0.3], kind: 'gold' }]);
    p.push([block(0.12, 1.5, 0.14, 0.02), jitter(rng, wood), { at: [s * 0.8, 0.75, 0], kind: 'wood' }], [block(0.14, 0.1, 0.9, 0.02), wood, { at: [s * 0.8, 0.05, 0], kind: 'wood' }], [block(0.16, 0.08, 0.18, 0.02), 0xe0b45c, { at: [s * 0.8, 1.52, 0], kind: 'gold' }]);
  }
  p.push([block(1.9, 0.12, 0.14, 0.02), wood, { at: [0, 0.4, 0], kind: 'wood' }]);
  return solid(weld(p, { sink: 0.65 }), VC());
}

/** 一盆小树。 */
export function pot(rng, { leaf = [0x5f7a48, 0x74904f, 0x4c6a42], glaze = 0x3f6a70 } = {}) {
  const g = new THREE.Group();
  g.add(solid(weld([
    [cyl(0.27, 0.37, 0.4, 9), glaze, { kind: 'glaze' }], [cyl(0.42, 0.42, 0.07, 9), hex(glaze).multiplyScalar(1.25), { at: [0, 0.38, 0], kind: 'glaze' }], [cyl(0.34, 0.34, 0.03, 9), 0x4a3a2e, { at: [0, 0.42, 0], kind: 'soil' }], [cyl(0.3, 0.24, 0.05, 9), hex(glaze).multiplyScalar(0.7), { kind: 'glaze' }],
  ], { sink: 0.7 }), VC()));
  const t = tree(rng, { h: 0.95, r: 0.46, leaf, clumps: 5, leaves: 46, lean: 1.4, sway: 0.01 });
  t.scale.setScalar(0.86);
  t.position.y = 0.42;
  g.add(t);
  return g;
}

/** 几块石头堆在一起。snow：上面压着雪。 */
export function rocks(rng, { n = 3, s = 0.5, stone = 0x9a8d85, snow = null } = {}) {
  const p = [];
  for (let i = 0; i < n; i++) {
    const k = s * (0.5 + rng() * 0.7);
    const a = rng() * 6.283, d = i ? s * (0.6 + rng() * 0.8) : 0, ry = rng() * 6;
    p.push([boulder(rng, 1, 0.75 + rng() * 0.3, 1), jitter(rng, stone, 0.04), { at: [Math.cos(a) * d, 0, Math.sin(a) * d], scale: k, rot: [0, ry, 0], kind: 'rock' }]);
    if (snow !== null) p.push([boulder(rng, 0.88, 0.42, 0.88), snow, { at: [Math.cos(a) * d, k * 0.44, Math.sin(a) * d], scale: k, rot: [0, ry + 1, 0], kind: 'snow' }]);
  }
  return solid(weld(p, { sink: 0.6 }), VC());
}

/** 石栏杆：望柱、横栏，柱头上有雪。 */
export function rail(rng, len, { stone = 0xa3aebb, snow = 0xf2f6fb, gap = 2.1 } = {}) {
  const p = [];
  for (let x = -len / 2; x <= len / 2; x += gap) {
    p.push([block(0.34, 1.02, 0.34, 0.03), jitter(rng, stone, 0.03), { at: [x, 0.5, 0] }], [block(0.24, 0.5, 0.37, 0.02), jitter(rng, stone, 0.03).multiplyScalar(0.86), { at: [x, 0.52, 0] }], [block(0.42, 0.14, 0.42, 0.03), jitter(rng, stone, 0.03), { at: [x, 1.05, 0] }], [new THREE.IcosahedronGeometry(0.17, 0).scale(1, 1.2, 1), stone, { at: [x, 1.27, 0] }]);
    if (snow !== null) p.push([new THREE.IcosahedronGeometry(0.18, 1).scale(1.05, 0.6, 1.05), snow, { at: [x, 1.42, 0], kind: 'snow' }], [block(0.47, 0.07, 0.47, 0.03), snow, { at: [x, 1.13, 0], kind: 'snow' }]);
    if (x + gap <= len / 2) {
      p.push([block(gap - 0.3, 0.14, 0.17, 0.03), jitter(rng, stone, 0.03), { at: [x + gap / 2, 0.8, 0] }], [block(gap - 0.3, 0.34, 0.11, 0.02), jitter(rng, stone, 0.03).multiplyScalar(0.92), { at: [x + gap / 2, 0.36, 0] }]);
      for (const q of [-0.45, 0, 0.45]) p.push([block(0.09, 0.24, 0.13, 0.02), jitter(rng, stone, 0.03), { at: [x + gap / 2 + q, 0.64, 0] }]);
      if (snow !== null) p.push([block(gap - 0.32, 0.075, 0.24, 0.035), snow, { at: [x + gap / 2, 0.9, 0], kind: 'snow' }]);
    }
  }
  return solid(weld(p, { sink: 0.75 }), VC());
}

/** 石碑，刻着字。 */
export function stele(rng, { stone = 0x97a2b0, snow = 0xf2f6fb, glyph = '论剑', ink = '#c23a2a' } = {}) {
  const g = new THREE.Group();
  const p = [[block(1.7, 0.2, 1.1, 0.05), jitter(rng, stone, 0.03), { at: [0, 0.1, 0] }], [block(1.45, 0.26, 0.86, 0.05), jitter(rng, stone, 0.03), { at: [0, 0.3, 0] }], [block(1.05, 2.1, 0.34, 0.06), jitter(rng, stone, 0.02), { at: [0, 1.42, 0] }], [block(1.24, 0.24, 0.48, 0.06), jitter(rng, stone, 0.03), { at: [0, 2.54, 0] }], [block(0.9, 0.16, 0.38, 0.05), jitter(rng, stone, 0.03), { at: [0, 2.72, 0] }]];
  if (snow !== null) p.push([block(1.02, 0.12, 0.46, 0.05), snow, { at: [0, 2.84, 0], kind: 'snow' }], [block(1.5, 0.08, 0.9, 0.03), snow, { at: [0, 0.45, 0.02], kind: 'snow' }]);
  g.add(solid(weld(p, { sink: 0.75 }), VC()));
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const x = c.getContext('2d');
  x.font = '100px LjTitle, serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  [...glyph].forEach((ch, i) => { x.fillStyle = 'rgba(30,24,30,.55)'; x.fillText(ch, 61, 67 + i * 116); x.fillStyle = ink; x.fillText(ch, 64, 70 + i * 116); });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.8), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.75 }));
  m.position.set(0, 1.44, 0.177);
  g.add(m);
  return g;
}

/** 木栅栏。 */
export function fence(rng, len, { wood = 0x6b5040 } = {}) {
  const p = [];
  for (let x = -len / 2; x <= len / 2; x += 0.42) p.push([cyl(0.06, 0.045, 0.95 + rng() * 0.3, 6), jitter(rng, wood, 0.05), { at: [x, 0, (rng() - 0.5) * 0.06], rot: [(rng() - 0.5) * 0.06, 0, (rng() - 0.5) * 0.08] }]);
  for (const y of [0.35, 0.8]) p.push([cyl(0.045, 0.045, len, 6).rotateZ(Math.PI / 2).translate(len / 2, 0, 0), jitter(rng, wood, 0.03), { at: [0, y, 0.05] }]);
  for (let x = -len / 2; x <= len / 2; x += 1.26) p.push([cyl(0.085, 0.085, 0.09, 7), 0xb89a64, { at: [x, 0.76, 0], kind: 'cloth' }]);
  return solid(weld(p, { kind: 'wood', sink: 0.6 }), VC());
}

/** 茅草亭子：林子深处点着灯的一间。 */
export function hut(rng, { wood = 0x7a5a44, straw = 0xa88f5e, glow = 0xffa850 } = {}) {
  const g = new THREE.Group();
  const p = [], lit = [];
  p.push([block(4.6, 0.4, 3.6, 0.06), 0x77827f, { at: [0, 0.2, 0], kind: 'brick' }]);
  for (const x of [-1.9, 1.9]) for (const z of [-1.4, 1.4]) p.push([cyl(0.11, 0.1, 2.3, 8), jitter(rng, wood), { at: [x, 0.4, z] }]);
  p.push([block(3.9, 1.9, 0.1, 0.02), hex(wood).multiplyScalar(0.7), { at: [0, 1.35, -1.4] }]);
  for (const x of [-1.9, 1.9]) lit.push([new THREE.BoxGeometry(0.04, 1.5, 2.5), glow, { at: [x * 0.99, 1.4, 0] }]);
  lit.push([new THREE.BoxGeometry(1.5, 1.6, 0.04), glow, { at: [-1.05, 1.4, 1.32] }], [new THREE.BoxGeometry(1.1, 1.6, 0.04), glow, { at: [1.25, 1.4, 1.32] }]);
  for (let i = 0; i < 9; i++) { const x = -1.8 + i * 0.45; if (x > -0.25 && x < 0.65) continue; p.push([block(0.05, 1.7, 0.07, 0.01), wood, { at: [x, 1.4, 1.38] }]); }
  for (const y of [0.62, 1.15, 1.7, 2.24]) p.push([block(3.9, 0.06, 0.08, 0.01), wood, { at: [0, y, 1.38] }]);
  // 一层层往上收的草顶
  for (let i = 0; i < 7; i++) { const k = 1 - i / 7.4; p.push([new THREE.CylinderGeometry(2.05 * k + 0.1, 2.5 * k + 0.24, 0.34, 4, 1).rotateY(Math.PI / 4).scale(1.35, 1, 1.02), jitter(rng, straw, 0.05).multiplyScalar(0.7 + i * 0.06), { at: [0, 2.72 + i * 0.27, 0], kind: 'bark' }]); }
  p.push([block(1.3, 0.2, 0.3, 0.05), hex(straw).multiplyScalar(0.7), { at: [0, 4.6, 0], kind: 'bark' }]);
  g.add(solid(weld(p, { kind: 'wood', sink: 0.7 }), VC()));
  g.add(solid(weld(lit, { kind: 'plain' }), matte(0xffffff, { vc: true, glow: 0xffffff, power: 2.2 }), { cast: false }));
  const s = halo(glow, 7, 0.4);
  s.position.set(0, 1.4, 1.6);
  g.add(s);
  return g;
}

/** 屋顶上、石板上零碎的雪堆。 */
export function drifts(rng, n, { box = [24, 3], snow = 0xf4f8fc } = {}) {
  const tr = [];
  for (let i = 0; i < n; i++) tr.push(at((rng() - 0.5) * box[0], -0.06, (rng() - 0.5) * box[1], rng() * 6, 0.5 + rng() * 1.1, 0.16 + rng() * 0.2, 0.4 + rng() * 0.7));
  return many(boulder(rng, 1, 0.7, 1), matte(snow, { rough: 0.75, thin: 0.2 }), tr, { cast: false });
}
