// 摆设：墙、兵器架、井、树、灯、旗……全部用代码搭，低多边形，颜色画在顶点上。
import { THREE, matte, solid, many, at, block, boulder, weld, mulberry, jitter, tuft, dress, TIME } from './mat.js';

const hex = (c) => new THREE.Color(c);
const cyl = (r0, r1, h, n = 7) => new THREE.CylinderGeometry(r1, r0, h, n).translate(0, h / 2, 0);
const VC = () => matte(0xffffff, { vc: true });

/** 一段石墙：两三层石块，上面压一排盖石，隔一段一根方柱。从 -len/2 到 len/2，朝 +z。 */
export function wall(rng, len, { h = 0.95, stone = 0x9b8c84, cap = 0xab9c93, post = 4.6 } = {}) {
  const parts = [];
  const rows = Math.max(2, Math.round(h / 0.34));
  const rh = h / rows;
  for (let r = 0; r < rows; r++) {
    let x = -len / 2 - rng() * 0.5;
    while (x < len / 2) {
      const w = 0.62 + rng() * 0.75;
      parts.push([block(w - 0.03, rh - 0.025, 0.6 + rng() * 0.05, 0.035), jitter(rng, stone, 0.035, 0.008), { at: [x + w / 2, rh * (r + 0.5), (rng() - 0.5) * 0.04] }]);
      x += w;
    }
  }
  let x = -len / 2;
  while (x < len / 2) {
    const w = 1.1 + rng() * 0.9;
    parts.push([block(w - 0.03, 0.2, 0.82, 0.045), jitter(rng, cap, 0.025, 0.006), { at: [x + w / 2, h + 0.09, (rng() - 0.5) * 0.03], rot: [0, (rng() - 0.5) * 0.02, (rng() - 0.5) * 0.015] }]);
    x += w;
  }
  for (let p = -len / 2 + post * 0.45; p < len / 2; p += post) {
    parts.push([block(0.72, h + 0.34, 0.86, 0.05), jitter(rng, stone, 0.02), { at: [p, (h + 0.34) / 2, 0.02] }]);
    parts.push([block(0.92, 0.2, 1.04, 0.05), jitter(rng, cap, 0.02), { at: [p, h + 0.42, 0.02] }]);
  }
  return solid(weld(parts), VC());
}

/** 兵器架：两头有斜撑，插着枪和斧。 */
export function rack(rng, { w = 2.1 } = {}) {
  const wood = 0x7a5341, dark = 0x5f3f32, steel = 0xb9bcc2;
  const p = [];
  for (const s of [-1, 1]) {
    p.push([block(0.13, 1.35, 0.13, 0.02), jitter(rng, wood), { at: [(s * w) / 2, 0.68, 0] }]);
    p.push([block(0.1, 0.72, 0.1, 0.02), dark, { at: [(s * w) / 2, 0.3, 0.24], rot: [-0.72, 0, 0] }]);
    p.push([block(0.1, 0.72, 0.1, 0.02), dark, { at: [(s * w) / 2, 0.3, -0.24], rot: [0.72, 0, 0] }]);
  }
  for (const y of [0.45, 1.02]) p.push([block(w + 0.34, 0.12, 0.14, 0.02), jitter(rng, wood), { at: [0, y, 0.02] }]);
  p.push([block(w + 0.1, 0.09, 0.3, 0.02), dark, { at: [0, 0.16, 0.02] }]);
  const stick = (x, h, tilt) => p.push([cyl(0.028, 0.026, h, 6), 0x8a6048, { at: [x, 0.16, 0.12], rot: [-0.06, 0, tilt] }]);
  const head = (x, y, kind) => {
    if (kind === 'spear') p.push([new THREE.ConeGeometry(0.075, 0.36, 4).scale(1, 1, 0.4).translate(0, 0.18, 0), steel, { at: [x, y, 0.04] }], [new THREE.ConeGeometry(0.06, 0.16, 5).rotateX(Math.PI), 0xa8382c, { at: [x, y - 0.06, 0.05] }]);
    else {
      p.push([new THREE.CylinderGeometry(0.3, 0.3, 0.05, 7, 1, false, 0.5, 2.2).rotateX(Math.PI / 2), steel, { at: [x, y - 0.03, 0.05] }]);
      p.push([new THREE.CylinderGeometry(0.22, 0.22, 0.05, 6, 1, false, Math.PI + 0.7, 1.7).rotateX(Math.PI / 2), steel, { at: [x, y - 0.03, 0.05] }]);
      p.push([new THREE.ConeGeometry(0.05, 0.22, 4).translate(0, 0.14, 0), steel, { at: [x, y, 0.05] }]);
    }
  };
  [[-0.62, 1.55, 'spear'], [-0.12, 1.62, 'spear'], [0.42, 1.55, 'axe']].forEach(([x, h, k]) => { stick(x, h, 0); head(x, h + 0.14, k); });
  return solid(weld(p), VC());
}

/** 八角石井，一汪水。 */
export function well(rng, { r = 1.25, stone = 0xa3938a, water = 0x3f6f74 } = {}) {
  const g = new THREE.Group();
  const p = [];
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    const w = 2 * r * Math.tan(Math.PI / n);
    p.push([block(w * 0.98, 0.52, 0.32, 0.05), jitter(rng, stone, 0.03), { at: [0, 0.26, r - 0.16] }]);
    p.push([block(w * 1.12, 0.17, 0.46, 0.05), jitter(rng, stone, 0.03).multiplyScalar(1.12), { at: [0, 0.58, r - 0.15] }]);
    for (const q of p.slice(-2)) q[2].turn = a;
  }
  const geo = weld(p.map(([geo, c, t]) => [geo.clone().translate(...t.at).rotateY(t.turn), c]));
  g.add(solid(geo, VC()));
  const w = new THREE.Mesh(new THREE.CircleGeometry(r * 0.92, 16).rotateX(-Math.PI / 2), waterMaterial(water));
  w.position.y = 0.4;
  w.receiveShadow = true;
  g.add(w);
  return g;
}

/** 水面：暗底，几道慢慢晃的亮纹。 */
export function waterMaterial(color = 0x3f6f74, light = 0x9fd0cc) {
  const m = new THREE.MeshLambertMaterial({ color });
  const L = { value: hex(light) };
  const extra = (sh) => {
    sh.uniforms.uLight = L;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uLight;')
      .replace('#include <opaque_fragment>', `
        vec2 q = vLjWorld.xz * 2.2;
        float w1 = ljNoise(q + vec2(uTime * 0.35, uTime * 0.2)), w2 = ljNoise(q * 1.7 - vec2(uTime * 0.28, -uTime * 0.22));
        float glint = smoothstep(0.08, 0.0, abs(w1 - w2)) * 0.55;
        outgoingLight = mix(outgoingLight, uLight, glint * 0.6);
        #include <opaque_fragment>`);
  };
  extra.key = 'water';
  return dress(m, { extra });
}

/** 一棵树：弯几弯的树干，一团团的树冠，边上飞着碎叶子。 */
export function tree(rng, { h = 3.2, r = 1.7, leaf = [0xb4552f, 0xc77538, 0x9c4327], trunk = 0x5d463a, blobs = 13, loose = 150 } = {}) {
  const g = new THREE.Group();
  const p = [];
  const line = [[0, 0, 0]];
  let x = 0, z = 0;
  const seg = 5;
  for (let i = 1; i <= seg; i++) {
    x += (rng() - 0.5) * 0.42;
    z += (rng() - 0.5) * 0.42;
    line.push([x, (h * 0.86 * i) / seg, z]);
  }
  const limb = (a, b, r0, r1) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const d = B.clone().sub(A);
    const geo = cyl(r0, r1, d.length(), 6);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    p.push([geo, jitter(rng, trunk, 0.03), { at: a }]);
  };
  for (let i = 0; i < seg; i++) limb(line[i], line[i + 1], 0.2 - i * 0.024, 0.18 - i * 0.026);
  const tops = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.283 + rng(), y = h * (0.62 + rng() * 0.2);
    const from = line[3];
    const to = [from[0] + Math.cos(a) * r * 0.62, y + 0.25, from[2] + Math.sin(a) * r * 0.62];
    limb(from, to, 0.075, 0.03);
    tops.push(to);
  }
  g.add(solid(weld(p), VC()));
  const crown = [];
  for (let i = 0; i < blobs; i++) {
    const t = i < tops.length ? tops[i] : [line[seg][0] + (rng() - 0.5) * r * 1.5, h * (0.86 + rng() * 0.28), line[seg][2] + (rng() - 0.5) * r * 1.5];
    const s = r * (0.34 + rng() * 0.2);
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const q = geo.attributes.position;
    const seen = new Map();
    for (let k = 0; k < q.count; k++) {
      const key = `${q.getX(k).toFixed(2)}|${q.getY(k).toFixed(2)}|${q.getZ(k).toFixed(2)}`;
      if (!seen.has(key)) seen.set(key, 0.82 + rng() * 0.34);
      const m = seen.get(key);
      q.setXYZ(k, q.getX(k) * m, q.getY(k) * m * 0.72, q.getZ(k) * m);
    }
    crown.push([geo, jitter(rng, leaf[Math.floor(rng() * leaf.length)], 0.04, 0.012), { at: t, scale: s }]);
  }
  const crownMesh = solid(weld(crown), matte(0xffffff, { vc: true, sway: 0.006 }));
  g.add(crownMesh);
  const tr = [], tint = [];
  for (let i = 0; i < loose; i++) {
    const c = crown[Math.floor(rng() * crown.length)][2];
    const u = rng() * 6.283, v = Math.acos(2 * rng() - 1), R = c.scale * (1.0 + rng() * 0.3);
    tr.push(at(c.at[0] + Math.sin(v) * Math.cos(u) * R, c.at[1] + Math.cos(v) * R * 0.75, c.at[2] + Math.sin(v) * Math.sin(u) * R, rng() * 6, 0.09 + rng() * 0.08, undefined, undefined, rng() * 3, rng() * 3));
    tint.push(jitter(rng, leaf[Math.floor(rng() * leaf.length)], 0.06, 0.015));
  }
  g.add(many(leafGeo(), matte(0xffffff, { side: THREE.DoubleSide, sway: 0.006 }), tr, { tints: tint, cast: false }));
  return g;
}
let _leaf = null;
export function leafGeo() {
  if (_leaf) return _leaf;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -1, 0.55, 0.1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 1, -0.55, 0.1, 0], 3));
  g.computeVertexNormals();
  return (_leaf = g);
}

/** 石灯笼。lit：里面点着灯。 */
export function lantern(rng, { stone = 0x9d9189, glow = 0xffc27a, power = 1.6, k = 1 } = {}) {
  const g = new THREE.Group();
  const c = () => jitter(rng, stone, 0.03);
  const p = [
    [cyl(0.42, 0.36, 0.16, 6), c()], [cyl(0.17, 0.14, 0.62, 6), c(), { at: [0, 0.16, 0] }], [cyl(0.2, 0.34, 0.14, 6), c(), { at: [0, 0.78, 0] }],
    [cyl(0.52, 0.16, 0.26, 6), c().multiplyScalar(1.05), { at: [0, 1.22, 0] }], [cyl(0.55, 0.52, 0.05, 6), c(), { at: [0, 1.18, 0] }], [new THREE.IcosahedronGeometry(0.09, 0), c(), { at: [0, 1.54, 0] }],
  ];
  for (let i = 0; i < 6; i++) p.push([block(0.07, 0.28, 0.07, 0.01), c(), { at: [Math.cos((i / 6) * 6.283) * 0.24, 1.06, Math.sin((i / 6) * 6.283) * 0.24] }]);
  g.add(solid(weld(p), VC()));
  if (power > 0) g.add(solid(cyl(0.2, 0.2, 0.24, 6).translate(0, 0.94, 0), matte(0x3a2a1c, { glow, power }), { cast: false }));
  g.scale.setScalar(k);
  return g;
}

/** 挂布幡的杆子。 */
export function banner(rng, { h = 3.4, w = 0.62, cloth = 0x9c3a2e, trim = 0xd9b36a, wood = 0x5f4335, glyph = null } = {}) {
  const g = new THREE.Group();
  g.add(solid(weld([
    [cyl(0.07, 0.05, h, 6), wood], [block(w + 0.3, 0.07, 0.07, 0.01), wood, { at: [w * 0.35, h - 0.22, 0] }], [new THREE.IcosahedronGeometry(0.1, 0), trim, { at: [0, h + 0.05, 0] }],
    [cyl(0.28, 0.2, 0.22, 6), 0x857a72],
  ]), VC()));
  const L = h * 0.62;
  const geo = new THREE.PlaneGeometry(w, L, 3, 8).translate(w * 0.42, -L / 2, 0);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide, map: clothTexture(cloth, trim, glyph) });
  const extra = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float q = -transformed.y;
      transformed.z += sin(uTime * 2.1 + q * 2.6 + position.x * 2.0) * 0.045 * q + sin(uTime * 0.7) * 0.05 * q;
      transformed.x += sin(uTime * 1.3 + q * 1.7) * 0.02 * q;`);
  };
  extra.key = 'flag';
  dress(mat, { extra });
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
  const w = 0x8a6248, d = 0x6d4b38;
  return solid(weld([
    [cyl(0.42, 0.36, 0.14, 7), d], [cyl(0.17, 0.16, 1.55, 8), jitter(rng, w), { at: [0, 0.12, 0] }], [cyl(0.19, 0.19, 0.07, 8), 0xb08a5c, { at: [0, 1.32, 0] }], [cyl(0.19, 0.19, 0.07, 8), 0xb08a5c, { at: [0, 0.6, 0] }],
    [cyl(0.05, 0.035, 0.62, 5), w, { at: [0, 1.18, 0], rot: [1.45, 0, 0.35] }], [cyl(0.05, 0.035, 0.62, 5), w, { at: [0, 1.18, 0], rot: [1.45, 0, -0.35] }], [cyl(0.05, 0.035, 0.58, 5), w, { at: [0, 0.82, 0], rot: [1.45, 0, 0] }],
  ]), VC());
}

/** 大鼓，架在架子上。 */
export function drum(rng) {
  const red = 0x9e3528, wood = 0x5f4335, skin = 0xe0cfae;
  const p = [];
  p.push([new THREE.CylinderGeometry(0.62, 0.62, 0.62, 12).rotateX(Math.PI / 2), red, { at: [0, 1.12, 0] }]);
  p.push([new THREE.CylinderGeometry(0.68, 0.68, 0.26, 12).rotateX(Math.PI / 2), hex(red).multiplyScalar(1.12), { at: [0, 1.12, 0] }]);
  for (const s of [-1, 1]) {
    p.push([new THREE.CylinderGeometry(0.57, 0.57, 0.03, 12).rotateX(Math.PI / 2), skin, { at: [0, 1.12, s * 0.32] }]);
    for (let i = 0; i < 12; i++) p.push([new THREE.IcosahedronGeometry(0.035, 0), 0xd2a84c, { at: [Math.cos((i / 12) * 6.283) * 0.6, 1.12 + Math.sin((i / 12) * 6.283) * 0.6, s * 0.29] }]);
    p.push([block(0.12, 1.5, 0.14, 0.02), jitter(rng, wood), { at: [s * 0.8, 0.75, 0] }], [block(0.14, 0.1, 0.9, 0.02), wood, { at: [s * 0.8, 0.05, 0] }]);
  }
  p.push([block(1.9, 0.12, 0.14, 0.02), wood, { at: [0, 0.4, 0] }]);
  return solid(weld(p), VC());
}

/** 一盆松。 */
export function pot(rng, { leaf = 0x5f7448 } = {}) {
  const p = [[cyl(0.26, 0.36, 0.42, 7), 0x7d4a3a], [cyl(0.4, 0.4, 0.07, 7), 0x8f5745, { at: [0, 0.4, 0] }], [cyl(0.05, 0.035, 0.5, 5), 0x5d463a, { at: [0, 0.42, 0], rot: [0.15, 0, -0.35] }]];
  for (const [x, y, z, s] of [[0.2, 0.92, 0, 0.3], [-0.12, 0.76, 0.06, 0.24], [0.34, 0.76, -0.12, 0.2]]) p.push([new THREE.IcosahedronGeometry(s, 0).scale(1, 0.6, 1), jitter(rng, leaf, 0.05), { at: [x, y, z] }]);
  return solid(weld(p), VC());
}

/** 几块石头堆在一起。 */
export function rocks(rng, { n = 3, s = 0.5, stone = 0x988a82, snow = null } = {}) {
  const p = [];
  for (let i = 0; i < n; i++) {
    const k = s * (0.5 + rng() * 0.7);
    const a = rng() * 6.283, d = i ? s * (0.6 + rng() * 0.8) : 0;
    const g = boulder(rng, 1, 0.75 + rng() * 0.3, 1);
    p.push([g, jitter(rng, stone, 0.03), { at: [Math.cos(a) * d, 0, Math.sin(a) * d], scale: k, rot: [0, rng() * 6, 0] }]);
    if (snow !== null) p.push([boulder(rng, 0.86, 0.4, 0.86), snow, { at: [Math.cos(a) * d, k * 0.42, Math.sin(a) * d], scale: k, rot: [0, rng() * 6, 0] }]);
  }
  return solid(weld(p), VC());
}

/** 草丛一批。list: [x, y, z, 大小] */
export function grass(rng, list, color = 0x868a55) {
  const tr = [], tint = [];
  for (const [x, y, z, k = 1] of list) for (let i = 0; i < 2; i++) {
    tr.push(at(x + (rng() - 0.5) * 0.12, y, z + (rng() - 0.5) * 0.12, rng() * 6.28, (0.6 + rng() * 0.6) * k));
    tint.push(jitter(rng, color, 0.05, 0.015));
  }
  return many(tuft(rng, 6, 0.2), matte(0xffffff, { side: THREE.DoubleSide, sway: 0.35 }), tr, { tints: tint, cast: false });
}

/** 天上飘的东西：花瓣、雪、萤火、尘。跟着镜头中心循环。 */
export function drift(rng, n, { box = [22, 7, 18], size = 0.09, color = 0xffffff, fall = 0.5, wind = [0.5, 0.15], glow = false, spin = 1, alpha = 1, geo = null, blink = false } = {}) {
  const g = new THREE.InstancedBufferGeometry();
  const src = geo ?? leafGeo();
  g.setAttribute('position', src.attributes.position);
  g.setAttribute('normal', src.attributes.normal);
  const a = new Float32Array(n * 4);
  for (let i = 0; i < n * 4; i++) a[i] = rng();
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(a, 4));
  g.instanceCount = n;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uTime: TIME, uBox: { value: new THREE.Vector3(...box) }, uSize: { value: size }, uColor: { value: hex(color) }, uFall: { value: fall }, uWind: { value: new THREE.Vector2(...wind) }, uSpin: { value: spin }, uAlpha: { value: alpha } },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; uniform float uTime; uniform vec3 uBox; uniform float uSize; uniform float uFall; uniform vec2 uWind; uniform float uSpin;
      varying float vA; varying float vS;
      void main() {
        vec3 p = aSeed.xyz;
        p.y = fract(p.y - uTime * uFall * (0.6 + aSeed.w * 0.8) / uBox.y);
        p.x = fract(p.x + uTime * uWind.x * (0.6 + aSeed.w) / uBox.x);
        p.z = fract(p.z + uTime * uWind.y / uBox.z);
        vA = smoothstep(0.0, 0.12, p.y) * smoothstep(1.0, 0.85, p.y) * smoothstep(0.0, 0.06, p.x) * smoothstep(1.0, 0.94, p.x);
        ${blink ? 'vA *= 0.5 + 0.5 * sin(uTime * (1.0 + aSeed.w * 2.0) + aSeed.x * 40.0);' : ''}
        p = (p - vec3(0.5, 0.0, 0.5)) * uBox;
        p.x += sin(uTime * 0.9 + aSeed.w * 30.0) * 0.4; p.z += cos(uTime * 0.7 + aSeed.x * 30.0) * 0.3;
        float a = uTime * uSpin * (1.0 + aSeed.w) + aSeed.x * 6.28, b = uTime * uSpin * 0.7 + aSeed.z * 6.28;
        vec3 v = position * uSize * (0.6 + aSeed.w * 0.8);
        v.yz = mat2(cos(a), -sin(a), sin(a), cos(a)) * v.yz; v.xy = mat2(cos(b), -sin(b), sin(b), cos(b)) * v.xy;
        vS = 0.75 + 0.35 * abs(sin(a + b));
        gl_Position = projectionMatrix * viewMatrix * vec4(p + v, 1.0);
      }`,
    fragmentShader: /* glsl */ `uniform vec3 uColor; uniform float uAlpha; varying float vA; varying float vS;
      void main() { gl_FragColor = vec4(uColor * vS${glow ? ' * 3.0' : ''}, vA * uAlpha);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return mesh;
}
void mulberry;

/** 一丛竹子：竹竿一节一节，上半截挂着一簇簇竹叶。 */
export function bamboo(rng, { n = 9, spread = 1.5, h = 6.5, stalk = 0x5f8a58, leaf = [0x4f7d50, 0x67935a, 0x3f6a48], lean = 0.12 } = {}) {
  const g = new THREE.Group();
  const p = [];
  const tr = [], tint = [];
  for (let i = 0; i < n; i++) {
    const a = rng() * 6.283, d = Math.sqrt(rng()) * spread;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const H = h * (0.7 + rng() * 0.5), r = 0.055 + rng() * 0.035;
    const lx = (rng() - 0.5) * lean * 2, lz = (rng() - 0.5) * lean * 2;
    const seg = 8;
    const c = jitter(rng, stalk, 0.05, 0.02);
    const at0 = (k) => [x + lx * H * (k / seg) ** 1.6, (H * k) / seg, z + lz * H * (k / seg) ** 1.6];
    for (let k = 0; k < seg; k++) {
      const A = new THREE.Vector3(...at0(k)), B = new THREE.Vector3(...at0(k + 1));
      const dir = B.clone().sub(A);
      const L = dir.length();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      p.push([cyl(r * (1 - k * 0.07), r * (1 - (k + 1) * 0.07), L * 0.97, 5).applyQuaternion(q), c, { at: at0(k) }]);
      p.push([cyl(r * 1.16 * (1 - k * 0.07), r * 1.16 * (1 - k * 0.07), 0.035, 5).applyQuaternion(q), hex(c).multiplyScalar(1.25), { at: at0(k) }]);
      if (k >= 3) for (let m = 0; m < 9; m++) {
        const b = rng() * 6.283, o = 0.18 + rng() * 0.42, t = rng();
        tr.push(at(A.x + (B.x - A.x) * t + Math.cos(b) * o, A.y + (B.y - A.y) * t - o * 0.25, A.z + (B.z - A.z) * t + Math.sin(b) * o, -b + 1.57 + (rng() - 0.5) * 0.6, 0.1 + rng() * 0.05, 0.1, 0.26 + rng() * 0.14, 0.5 + rng() * 0.5, 0));
        tint.push(jitter(rng, leaf[Math.floor(rng() * leaf.length)], 0.05, 0.02));
      }
    }
  }
  g.add(solid(weld(p), matte(0xffffff, { vc: true, sway: 0.0035 })));
  g.add(many(leafGeo(), matte(0xffffff, { side: THREE.DoubleSide, sway: 0.0035 }), tr, { tints: tint }));
  return g;
}

/** 松树：几层尖片，压着雪。 */
export function pine(rng, { h = 3.6, r = 1.35, leaf = 0x3f5a4c, snow = 0xeef4f9, trunk = 0x5a463c } = {}) {
  const p = [[cyl(0.16, 0.1, h * 0.4, 6), trunk]];
  const tiers = 5;
  for (let i = 0; i < tiers; i++) {
    const y = h * (0.22 + 0.155 * i), k = r * (1 - i / (tiers + 0.7)) * (0.92 + rng() * 0.16), H = h * 0.3;
    const cone = (s, up, c, wob) => {
      const g = new THREE.ConeGeometry(k * s, H, 8, 1, true);
      const q = g.attributes.position;
      for (let v = 0; v < q.count; v++) if (q.getY(v) < 0) { const w = v % 2 ? 1 + wob : 1 - wob; q.setXYZ(v, q.getX(v) * w, q.getY(v) - (v % 2 ? 0.08 : 0), q.getZ(v) * w); }
      p.push([g, c, { at: [0, y + H / 2 + up, 0], rot: [0, i * 0.7 + rng(), 0] }]);
    };
    cone(1, 0, jitter(rng, leaf, 0.03), 0.13);
    if (snow !== null) cone(0.8, 0.075, jitter(rng, snow, 0.015), 0.2);
  }
  return solid(weld(p), matte(0xffffff, { vc: true, side: THREE.DoubleSide, sway: 0.002 }));
}

/** 石栏杆：望柱、横栏，柱头上有雪。 */
export function rail(rng, len, { stone = 0x9aa5b2, snow = 0xf0f5fa, gap = 2.1 } = {}) {
  const p = [];
  for (let x = -len / 2; x <= len / 2; x += gap) {
    p.push([block(0.34, 1.02, 0.34, 0.03), jitter(rng, stone, 0.03), { at: [x, 0.5, 0] }], [block(0.42, 0.14, 0.42, 0.03), jitter(rng, stone, 0.03), { at: [x, 1.05, 0] }], [new THREE.IcosahedronGeometry(0.17, 0), stone, { at: [x, 1.24, 0] }]);
    if (snow !== null) p.push([new THREE.IcosahedronGeometry(0.17, 0).scale(1.05, 0.55, 1.05), snow, { at: [x, 1.36, 0] }], [block(0.46, 0.07, 0.46, 0.03), snow, { at: [x, 1.13, 0] }]);
    if (x + gap <= len / 2) {
      p.push([block(gap - 0.3, 0.14, 0.17, 0.02), jitter(rng, stone, 0.03), { at: [x + gap / 2, 0.8, 0] }], [block(gap - 0.3, 0.34, 0.11, 0.02), jitter(rng, stone, 0.03).multiplyScalar(0.92), { at: [x + gap / 2, 0.36, 0] }]);
      if (snow !== null) p.push([block(gap - 0.32, 0.06, 0.22, 0.02), snow, { at: [x + gap / 2, 0.89, 0] }]);
    }
  }
  return solid(weld(p), VC());
}

/** 石碑，刻着字。 */
export function stele(rng, { stone = 0x8f9aa8, snow = 0xf0f5fa, glyph = '论剑', ink = '#b5382c' } = {}) {
  const g = new THREE.Group();
  const p = [[block(1.5, 0.3, 0.9, 0.05), jitter(rng, stone, 0.03), { at: [0, 0.15, 0] }], [block(1.05, 2.1, 0.34, 0.06), jitter(rng, stone, 0.02), { at: [0, 1.32, 0] }], [block(1.2, 0.22, 0.46, 0.05), jitter(rng, stone, 0.03), { at: [0, 2.44, 0] }]];
  if (snow !== null) p.push([block(1.24, 0.1, 0.5, 0.04), snow, { at: [0, 2.6, 0] }], [block(1.4, 0.07, 0.8, 0.03), snow, { at: [0, 0.33, 0.02] }]);
  g.add(solid(weld(p), VC()));
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = ink;
  x.font = '100px LjTitle, serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  [...glyph].forEach((ch, i) => x.fillText(ch, 64, 70 + i * 116));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.8), new THREE.MeshLambertMaterial({ map: t, transparent: true }));
  m.position.set(0, 1.34, 0.176);
  g.add(m);
  return g;
}

/** 云海：崖下一大片慢慢翻的云，几座山尖露在外面。 */
export function cloudSea(rng, { low = 0x9fb4cf, high = 0xfff0e2, peak = 0x7f93ad, snow = 0xeaf1f8 } = {}) {
  const g = new THREE.Group();
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: TIME, uLow: { value: hex(low) }, uHigh: { value: hex(high) } },
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `varying vec3 vW; uniform float uTime; uniform vec3 uLow; uniform vec3 uHigh;
      float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
      float fbm(vec2 p) { return n(p) * 0.5 + n(p * 2.1 + 3.0) * 0.27 + n(p * 4.3 + 7.0) * 0.15 + n(p * 9.0) * 0.08; }
      void main() {
        vec2 p = vW.xz * 0.16 + vec2(uTime * 0.03, uTime * 0.012);
        float a = fbm(p + fbm(p * 1.4 - uTime * 0.02) * 0.9);
        float l = fbm(p + vec2(0.12, -0.16) + fbm(p * 1.4 - uTime * 0.02) * 0.9);
        float lit = smoothstep(-0.12, 0.16, a - l) * 0.6 + smoothstep(0.3, 0.7, a) * 0.5;
        gl_FragColor = vec4(mix(uLow, uHigh, clamp(lit, 0.0, 1.0)), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(120, 60).rotateX(-Math.PI / 2), m);
  sea.position.set(0, -5.5, -26);
  g.add(sea);
  const p = [];
  for (const [x, z, k] of [[-13, -11, 1.1], [-5, -15, 1.7], [4, -10, 0.8], [11, -14, 1.5], [18, -11, 1.0], [-20, -16, 1.6]]) {
    const cone = new THREE.ConeGeometry(2.6 * k, 5.4 * k, 6, 3);
    const q = cone.attributes.position;
    for (let i = 0; i < q.count; i++) if (Math.abs(q.getY(i)) < 2.6 * k) q.setXYZ(i, q.getX(i) * (0.8 + rng() * 0.45), q.getY(i) + (rng() - 0.5) * 0.7, q.getZ(i) * (0.8 + rng() * 0.45));
    p.push([cone, jitter(rng, peak, 0.03), { at: [x, -4.6, z] }]);
    p.push([new THREE.ConeGeometry(1.02 * k, 2.15 * k, 6), snow, { at: [x, -4.6 + 1.72 * k, z] }]);
  }
  g.add(solid(weld(p), VC(), { cast: false }));
  return g;
}

/** 贴地的雾：几片大而软的薄纱，慢慢飘。 */
export function mist(rng, n, { color = 0x9fc4c4, a = 0.16, box = [24, 14], y = 0.5 } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  for (let i = 0; i < 26; i++) {
    const px = 64 + (rng() - 0.5) * 62, py = 64 + (rng() - 0.5) * 40, r = 18 + rng() * 22;
    const gr = x.createRadialGradient(px, py, 0, px, py, r);
    gr.addColorStop(0, 'rgba(255,255,255,.16)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c);
  const g = new THREE.InstancedBufferGeometry();
  const src = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  g.setAttribute('position', src.attributes.position);
  g.setAttribute('uv', src.attributes.uv);
  g.setIndex(src.index);
  const s = new Float32Array(n * 4);
  for (let i = 0; i < n * 4; i++) s[i] = rng();
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, 4));
  g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTime: TIME, map: { value: t }, uC: { value: hex(color) }, uA: { value: a }, uBox: { value: new THREE.Vector2(...box) }, uY: { value: y } },
    vertexShader: `attribute vec4 aSeed; uniform float uTime; uniform vec2 uBox; uniform float uY; varying vec2 vUv; varying float vA;
      void main() { vUv = uv; float x = fract(aSeed.x + uTime * 0.012 * (0.5 + aSeed.w)); vA = smoothstep(0.0, 0.2, x) * smoothstep(1.0, 0.8, x);
        vec3 p = vec3((x - 0.5) * uBox.x, uY + aSeed.z * 0.7, (aSeed.y - 0.5) * uBox.y) + position * vec3(9.0 + aSeed.z * 6.0, 1.0, 4.0 + aSeed.w * 3.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: 'varying vec2 vUv; varying float vA; uniform sampler2D map; uniform vec3 uC; uniform float uA; void main() { gl_FragColor = vec4(uC, texture2D(map, vUv).a * vA * uA * 4.0);\n#include <colorspace_fragment>\n}',
  }));
  m.frustumCulled = false;
  m.renderOrder = 5;
  return m;
}

/** 木栅栏。 */
export function fence(rng, len, { wood = 0x5a4438 } = {}) {
  const p = [];
  for (let x = -len / 2; x <= len / 2; x += 0.42) p.push([cyl(0.06, 0.05, 0.95 + rng() * 0.3, 5), jitter(rng, wood, 0.04), { at: [x, 0, (rng() - 0.5) * 0.06], rot: [(rng() - 0.5) * 0.06, 0, (rng() - 0.5) * 0.08] }]);
  for (const y of [0.35, 0.8]) p.push([cyl(0.045, 0.045, len, 5).rotateZ(Math.PI / 2).translate(len / 2, 0, 0), jitter(rng, wood, 0.03), { at: [0, y, 0.05] }]);
  return solid(weld(p), VC());
}

/** 远山：几层叠在一起，越远越淡（靠雾）。 */
export function hills(rng, { near = 0x8b958f, far = 0xa3adb3 } = {}) {
  const p = [];
  for (const [z, n, k, c] of [[-24, 9, 1, near], [-36, 8, 1.7, far]]) for (let i = 0; i < n; i++) {
    const g = new THREE.ConeGeometry(5.2 * k * (0.8 + rng() * 0.5), (5 + rng() * 4) * k, 7, 3);
    const q = g.attributes.position;
    for (let v = 0; v < q.count; v++) if (q.getY(v) < 3 * k) q.setXYZ(v, q.getX(v) * (0.8 + rng() * 0.4), q.getY(v) + (rng() - 0.5) * 0.9 * k, q.getZ(v) * (0.8 + rng() * 0.4));
    p.push([g, jitter(rng, c, 0.03, 0.02), { at: [(i / (n - 1) - 0.5) * 74 * (0.7 + k * 0.3) + (rng() - 0.5) * 4, 1.2 * k, z + (rng() - 0.5) * 4] }]);
  }
  return solid(weld(p), VC(), { cast: false, receive: false });
}
