// 搭场景用的零件：手绘感的地面贴图、石头、松、竹、灯、雾、落叶。
import * as THREE from 'three';
import { toon, outlineMaterial, part, paperFade, seeded, FADE, TIME, PAPER, INK } from './toon.js';

export const css = (hex, a = 1) => `rgba(${(hex >> 16) & 255},${(hex >> 8) & 255},${hex & 255},${a})`;

/** 画一张地面贴图。paint(ctx, size, px)：px(米) → 像素。贴图覆盖边长 meters 的正方形，圆心在正中。 */
export function paintTexture(size, meters, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const k = size / meters;
  ctx.translate(size / 2, size / 2);
  paint(ctx, (m) => m * k, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** 水墨的晕染：一片片边缘柔和的色块。area(rng) 返回 [x, y]（像素，已以圆心为原点）。 */
export function wash(ctx, rng, { count, color, rMin, rMax, alpha, area }) {
  for (let i = 0; i < count; i++) {
    const [x, y] = area(rng);
    const r = rMin + rng() * (rMax - rMin);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const a = alpha * (0.4 + rng() * 0.6);
    g.addColorStop(0, css(color, a));
    g.addColorStop(0.6, css(color, a * 0.55));
    g.addColorStop(1, css(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.6 + rng() * 0.4), rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** 细碎的点（砂砾、苔点、落叶）。 */
export function speckle(ctx, rng, { count, colors, sMin, sMax, alpha, area, long = 1 }) {
  for (let i = 0; i < count; i++) {
    const [x, y] = area(rng);
    const s = sMin + rng() * (sMax - sMin);
    ctx.fillStyle = css(colors[Math.floor(rng() * colors.length)], alpha * (0.5 + rng() * 0.5));
    ctx.beginPath();
    ctx.ellipse(x, y, s * long, s, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** 一笔毛笔画的圆：粗细和浓淡都不匀，偶尔飞白。 */
export function inkRing(ctx, rng, r, width, color, alpha = 0.85) {
  const n = 220;
  for (let pass = 0; pass < 3; pass++) {
    let a0 = rng() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const a1 = a0 + (Math.PI * 2) / n;
      const w = width * (0.55 + 0.5 * Math.sin(a0 * 3 + pass * 2) ** 2 + rng() * 0.25) * (pass === 0 ? 1 : 0.5);
      const dry = rng() < 0.05 ? 0.15 : 1;
      ctx.strokeStyle = css(color, alpha * dry * (pass === 0 ? 0.8 : 0.45));
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      const rr = r + (pass - 1) * width * 0.35 + Math.sin(a0 * 5 + pass) * width * 0.12;
      ctx.beginPath();
      ctx.arc(0, 0, rr, a0, a1 + 0.01);
      ctx.stroke();
      a0 = a1;
    }
  }
}

export const inDisc = (r0, r1) => (rng) => {
  const a = rng() * Math.PI * 2;
  const r = Math.sqrt(r0 * r0 + rng() * (r1 * r1 - r0 * r0));
  return [Math.cos(a) * r, Math.sin(a) * r];
};

/** 铺地用的平面：贴图覆盖边长 meters 的正方形。 */
export function groundDisc(radius, tex, meters, y = 0) {
  const geo = new THREE.CircleGeometry(radius, 72);
  const uv = geo.attributes.uv;
  const pos = geo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / meters + 0.5, pos.getY(i) / meters + 0.5);
  const mesh = new THREE.Mesh(geo, toon(0xffffff, { map: tex }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.receiveShadow = true;
  return mesh;
}

/** 一块石头：把多面体的顶点推得高低不平，底下压扁。 */
export function rockGeometry(rng, sx = 1, sy = 0.7, sz = 1, detail = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('uv');
  const merged = mergeVertices(g);
  const p = merged.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
    const n = 0.78 + rng() * 0.42;
    v.multiplyScalar(n);
    if (v.y < -0.25) v.y = -0.25 + (v.y + 0.25) * 0.2;
    p.setXYZ(i, v.x * sx, (v.y + 0.25) * sy, v.z * sz);
  }
  merged.computeVertexNormals();
  return merged;
}

/** 把位置相同的顶点合成一个（墨线才不会在棱上裂开）。 */
export function mergeVertices(geo) {
  const pos = geo.attributes.position;
  const map = new Map();
  const verts = [];
  const index = [];
  const src = geo.index ? geo.index.array : null;
  const count = src ? src.length : pos.count;
  for (let i = 0; i < count; i++) {
    const vi = src ? src[i] : i;
    const x = pos.getX(vi), y = pos.getY(vi), z = pos.getZ(vi);
    const key = `${Math.round(x * 1e4)}|${Math.round(y * 1e4)}|${Math.round(z * 1e4)}`;
    let id = map.get(key);
    if (id === undefined) {
      id = verts.length / 3;
      verts.push(x, y, z);
      map.set(key, id);
    }
    index.push(id);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  out.setIndex(index);
  out.computeVertexNormals();
  return out;
}

/** 一批同样的东西（竹竿、石头、木桩）：一次画完，连墨线。transforms: Matrix4[]。 */
export function instances(geometry, color, transforms, opts = {}) {
  const group = new THREE.Group();
  const material = typeof color === 'number' ? toon(color, { sway: opts.sway, side: opts.side }) : color;
  const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
  transforms.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.castShadow = opts.cast ?? true;
  mesh.receiveShadow = opts.receive ?? false;
  mesh.frustumCulled = false;
  group.add(mesh);
  if (opts.tints) {
    transforms.forEach((_, i) => mesh.setColorAt(i, opts.tints[i]));
    mesh.instanceColor.needsUpdate = true;
  }
  const t = opts.outline ?? 1.5;
  if (t > 0) {
    const line = new THREE.InstancedMesh(geometry, outlineMaterial(t, opts.sway ?? 0), transforms.length);
    transforms.forEach((m, i) => line.setMatrixAt(i, m));
    line.frustumCulled = false;
    group.add(line);
  }
  return group;
}

const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
export function xform(x, y, z, yaw = 0, sx = 1, sy = sx, sz = sx, tiltX = 0, tiltZ = 0) {
  _e.set(tiltX, yaw, tiltZ, 'YXZ');
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(sx, sy, sz));
}

/**
 * 在场地外面撒点。fn(x, z, rng)；南侧（靠镜头）的东西如果高，会挡住场地，所以用 maxHeightAt(x, z) 问一下这里最多能放多高。
 * 世界坐标：+z 朝镜头（南），-z 朝远处（北）。
 */
export function ringPoints(rng, count, rMin, rMax, { arc = [0, Math.PI * 2], minGap = 0, avoid = [] } = {}) {
  const pts = [];
  let guard = 0;
  while (pts.length < count && guard++ < count * 40) {
    const a = arc[0] + rng() * (arc[1] - arc[0]);
    const r = Math.sqrt(rMin * rMin + rng() * (rMax * rMax - rMin * rMin));
    const x = Math.cos(a) * r;
    const z = -Math.sin(a) * r;
    if (minGap > 0 && pts.some((p) => (p[0] - x) ** 2 + (p[1] - z) ** 2 < minGap * minGap)) continue;
    if (avoid.some((c) => (c[0] - x) ** 2 + (c[1] - z) ** 2 < c[2] * c[2])) continue;
    pts.push([x, z]);
  }
  return pts;
}

/** 这个位置上的东西最多能多高而不挡住半径 r 的场地（俯角 pitch 弧度）。北边不限。 */
export function clearHeight(x, z, r, pitch = 0.87) {
  if (z <= 0) return 99;
  // 物体在画面上向“北”投下的遮挡长度 = 高 / tan(pitch)
  const edge = Math.sqrt(Math.max(0, r * r - Math.min(r * r, x * x)));
  const gap = z - edge;
  return Math.max(0, gap) * Math.tan(pitch) * 0.9;
}

/** 松树：弯曲的树干，几层压扁的云片状树冠。 */
export function pine(rng, height = 4.5, lean = 0.5, opts = {}) {
  const g = new THREE.Group();
  const dir = rng() * Math.PI * 2;
  const pts = [];
  const n = 6;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const bend = lean * height * 0.35 * u * u;
    pts.push(new THREE.Vector3(Math.cos(dir) * bend + (rng() - 0.5) * 0.25 * u, u * height, Math.sin(dir) * bend + (rng() - 0.5) * 0.25 * u));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const trunk = new THREE.TubeGeometry(curve, 14, 0.16 * (height / 4.5), 7);
  // 树干往上收细
  const tp = trunk.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const y = tp.getY(i) / height;
    const c = curve.getPoint(Math.min(1, Math.max(0, y)));
    const k = 1.25 - y * 0.75;
    tp.setXYZ(i, c.x + (tp.getX(i) - c.x) * k, tp.getY(i), c.z + (tp.getZ(i) - c.z) * k);
  }
  trunk.computeVertexNormals();
  g.add(part(trunk, opts.bark ?? 0x4f3b2c, { outline: 1.6 }));
  const padGeo = new THREE.SphereGeometry(1, 14, 9);
  const pads = [];
  const layers = opts.layers ?? 5;
  for (let i = 0; i < layers; i++) {
    const u = 0.5 + (i / (layers - 1)) * 0.5;
    const c = curve.getPoint(u);
    const out = (1.15 - u) * height * 0.42 + 0.3;
    const a = dir + (i % 2 ? 2.2 : -1.2) + (rng() - 0.5) * 1.2;
    const w = (0.75 + rng() * 0.5) * height * 0.24 * (1.2 - u * 0.5);
    pads.push(xform(c.x + Math.cos(a) * out * 0.6, c.y + (rng() - 0.3) * 0.2, c.z + Math.sin(a) * out * 0.6, rng() * 3, w, w * 0.34, w * 0.8));
    if (rng() < 0.7) pads.push(xform(c.x - Math.cos(a) * out * 0.45, c.y + 0.25, c.z - Math.sin(a) * out * 0.45, rng() * 3, w * 0.7, w * 0.26, w * 0.6));
  }
  const top = curve.getPoint(1);
  pads.push(xform(top.x, top.y + 0.1, top.z, rng() * 3, height * 0.2, height * 0.085, height * 0.17));
  g.add(instances(padGeo, opts.leaf ?? 0x4a6b52, pads, { outline: 1.6, sway: 0.0012 }));
  g.userData.height = height;
  return g;
}

/** 石灯笼。 */
export function stoneLantern(scale = 1) {
  const g = new THREE.Group();
  const stone = 0x9c9a90;
  const add = (geo, y, color = stone, opts = {}) => {
    const m = part(geo, color, { outline: 1.4, ...opts });
    m.position.y = y;
    g.add(m);
    return m;
  };
  add(new THREE.CylinderGeometry(0.3, 0.36, 0.14, 6), 0.07);
  add(new THREE.CylinderGeometry(0.1, 0.13, 0.62, 6), 0.45);
  add(new THREE.CylinderGeometry(0.26, 0.14, 0.12, 6), 0.82);
  add(new THREE.BoxGeometry(0.34, 0.3, 0.34), 1.03);
  const glow = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.36), new THREE.MeshBasicMaterial({ color: 0xffd98a }));
  glow.position.y = 1.03;
  g.add(glow);
  const glow2 = glow.clone();
  glow2.rotation.y = Math.PI / 2;
  g.add(glow2);
  add(new THREE.ConeGeometry(0.42, 0.26, 6), 1.31);
  add(new THREE.SphereGeometry(0.07, 8, 6), 1.47);
  g.scale.setScalar(scale);
  return g;
}

let _softTex = null;
/** 一团柔和的圆（雾、云、光晕都用它）。 */
export function softTexture() {
  if (_softTex) return _softTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.62)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.18)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  _softTex = new THREE.CanvasTexture(c);
  _softTex.userData.shared = true;
  return _softTex;
}

/**
 * 贴着地面慢慢飘的雾。spots: [[x, y, z, 宽, 深]]。返回 {group, update(t)}。
 */
export function mist(spots, color = 0xffffff, opacity = 0.5) {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ map: softTexture(), color, transparent: true, opacity, depthWrite: false });
  const geo = new THREE.PlaneGeometry(1, 1);
  const items = spots.map(([x, y, z, w, d], i) => {
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.scale.set(w, d, 1);
    m.renderOrder = 5;
    group.add(m);
    return { m, x, z, w, phase: i * 1.7 };
  });
  return {
    group,
    update(t) {
      for (const it of items) {
        it.m.position.x = it.x + Math.sin(t * 0.07 + it.phase) * it.w * 0.25;
        it.m.position.z = it.z + Math.cos(t * 0.05 + it.phase * 1.3) * 0.6;
        it.m.material.opacity = opacity;
      }
    },
  };
}

/**
 * 飘落的东西（竹叶、花瓣、雪）。在半径 radius 的范围里循环下落。
 * opts: {count, color(s), size, long, fall, drift: [x, z], top}
 */
export function falling(rng, opts) {
  const count = opts.count ?? 60;
  const colors = (opts.colors ?? [0x7d9a5b]).map((c) => new THREE.Color(c));
  const geo = new THREE.PlaneGeometry(opts.size * (opts.long ?? 1), opts.size);
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, opacity: opts.opacity ?? 0.95, depthWrite: false });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  const top = opts.top ?? 7;
  const R = opts.radius ?? 11;
  const items = [];
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * R;
    items.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: rng() * top, spin: rng() * 6, rate: 1.5 + rng() * 3, sway: rng() * 6, speed: 0.6 + rng() * 0.8 });
    mesh.setColorAt(i, colors[i % colors.length]);
  }
  mesh.instanceColor.needsUpdate = true;
  const m = new THREE.Matrix4();
  const e = new THREE.Euler();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();
  const drift = opts.drift ?? [0.5, 0.2];
  return {
    mesh,
    update(dt, t) {
      for (let i = 0; i < count; i++) {
        const it = items[i];
        it.y -= (opts.fall ?? 0.8) * it.speed * dt;
        it.x += (drift[0] + Math.sin(t * 1.3 + it.sway) * 0.5) * dt;
        it.z += (drift[1] + Math.cos(t * 1.1 + it.sway) * 0.35) * dt;
        if (it.y < 0.02) {
          it.y = top;
          const a = rng() * Math.PI * 2;
          const r = Math.sqrt(rng()) * R;
          it.x = Math.cos(a) * r - drift[0] * 3;
          it.z = Math.sin(a) * r - drift[1] * 3;
        }
        e.set(t * it.rate + it.spin, t * it.rate * 0.7 + it.spin, it.spin);
        m.compose(p.set(it.x, it.y, it.z), q.setFromEuler(e), one);
        mesh.setMatrixAt(i, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/** 一面旗：竖旗杆加一条长幡，幡随风飘。 */
export function banner(color, height = 3.6, text = '') {
  const g = new THREE.Group();
  g.add(part(new THREE.CylinderGeometry(0.035, 0.045, height, 6).translate(0, height / 2, 0), 0x4a3324, { outline: 1.3 }));
  const w = 0.62;
  const h = height * 0.55;
  const geo = new THREE.PlaneGeometry(w, h, 6, 8);
  geo.translate(w / 2 + 0.04, 0, 0);
  let material;
  if (text) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = Math.round((128 * h) / w);
    const ctx = c.getContext('2d');
    ctx.fillStyle = css(color);
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = 'rgba(245,236,214,0.92)';
    ctx.font = '92px "LjTitle", "Ma Shan Zheng", "KaiTi", "STKaiti", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    [...text].forEach((ch, i, arr) => ctx.fillText(ch, 64, (c.height * (i + 0.6)) / (arr.length + 0.2)));
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    material = new THREE.MeshToonMaterial({ map: tex, side: THREE.DoubleSide });
    material.gradientMap = toon(0xffffff).gradientMap;
    paperFade(material, -0.22);
  } else material = toon(color, { side: THREE.DoubleSide, sway: -0.22 });
  const cloth = new THREE.Mesh(geo, material);
  cloth.position.y = height - h / 2 - 0.15;
  cloth.castShadow = true;
  g.add(cloth);
  const bar = part(new THREE.CylinderGeometry(0.02, 0.02, w + 0.1, 5).rotateZ(Math.PI / 2).translate(w / 2, height - 0.15, 0), 0x4a3324, { outline: 1 });
  g.add(bar);
  return g;
}

export { THREE, toon, part, seeded, FADE, TIME, PAPER, INK, paperFade };
