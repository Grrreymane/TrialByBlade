// 画出来的那一笔：贴在地上的一条墨色笔锋，越连越红；箭头在最前面。
import { THREE, TIME } from './mat.js';
import { ink } from './brush.js';

const MAX = 40 * 10;
const COLD = new THREE.Color(0x9fe9e2), GOLD = new THREE.Color(0xffc94a), HOT = new THREE.Color(0xf0502e);
const _c = new THREE.Color();
/** 第几连是什么颜色。 */
export function heat(n, out = _c) {
  if (n <= 0) return out.copy(COLD);
  if (n < 4) return out.copy(COLD).lerp(GOLD, Math.min(1, n / 3));
  return out.copy(GOLD).lerp(HOT, Math.min(1, (n - 3) / 5));
}

export class Trail {
  constructor() {
    const g = (this.geo = new THREE.BufferGeometry());
    this.pos = new Float32Array(MAX * 6);
    this.uv = new Float32Array(MAX * 4);
    this.col = new Float32Array(MAX * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const idx = new Uint16Array((MAX - 1) * 6);
    for (let i = 0; i < MAX - 1; i++) idx.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2], i * 6);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);
    this.u = { uTime: TIME, uLen: { value: 1 }, uGone: { value: -1 }, uAlpha: { value: 1 } };
    this.mesh = new THREE.Mesh(g, ink(this.u, /* glsl */ `
        varying vec2 vUv; varying vec3 vC; uniform float uTime; uniform float uLen; uniform float uGone; uniform float uAlpha;
        void main() {
          float y = vUv.y, x = vUv.x, q = abs(y);
          // 笔锋的毛边：两侧各毛各的，起笔收笔更碎
          float edge = 0.8 + 0.2 * n(vec2(x * 3.1, 3.0 + sign(y))) - 0.16 * n(vec2(x * 11.0, 7.0 + sign(y)));
          float body = smoothstep(edge, edge - 0.09, q);
          float hair = n(vec2(x * 0.9 - uTime * 0.4, y * 9.0)) * 0.5 + n(vec2(x * 2.6 - uTime * 0.9, y * 27.0)) * 0.5;
          float dry = smoothstep(0.22, 0.6, hair + (1.0 - q) * 0.22);
          float on = smoothstep(0.0, 0.5, x) * smoothstep(uGone - 0.1, uGone + 0.5, x) * uAlpha;
          float a = body * (0.42 + 0.58 * dry) * on;
          // 边上压一道深的，芯子透着光，光一段段往前流
          float rim = smoothstep(edge - 0.34, edge - 0.08, q);
          float core = pow(max(0.0, 1.0 - q), 1.6);
          float flow = pow(0.5 + 0.5 * sin(x * 2.2 - uTime * 8.0), 14.0) * (1.0 - q) * dry;
          vec3 c = vC * (0.7 + 0.2 * core + 0.62 * (hair - 0.45)) * (1.0 - 0.4 * rim) + mix(vC, vec3(1.0), 0.35) * flow * 0.45;
          // 正在烧掉的那一头亮一下
          c += vC * exp(-abs(x - uGone - 0.25) * 5.0) * step(-0.5, uGone) * 1.6;
          gl_FragColor = vec4(c * a, a * 0.94);
        }`, 'attribute vec3 color; varying vec2 vUv; varying vec3 vC; void main() { vUv = uv; vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    // 笔锋
    const t = new THREE.BufferGeometry();
    t.setAttribute('position', new THREE.Float32BufferAttribute([0.5, 0, 0, -0.16, 0, 0.36, -0.02, 0, 0, 0.5, 0, 0, -0.02, 0, 0, -0.16, 0, -0.36], 3));
    this.tip = new THREE.Mesh(t, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
    this.tip.renderOrder = 5;
    this.tip.visible = false;
    this.group = new THREE.Group();
    this.group.add(this.mesh, this.tip);
  }

  /** pts: [[x, z]…]，cuts: 到每个点时连了几下。curve：走圆滑的弧（箭）。 */
  set(pts, cuts, { width = 0.26, curve = false } = {}) {
    this.u.uGone.value = -1;
    this.u.uAlpha.value = 1;
    if (pts.length < 2) { this.geo.setDrawRange(0, 0); this.tip.visible = false; return; }
    const S = [];
    const per = 8;
    const P = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
    for (let i = 0; i < pts.length - 1; i++) {
      const [p0, p1, p2, p3] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
      const k = curve ? 0.5 : 0.26;
      for (let j = 0; j < per; j++) {
        const t = j / per, t2 = t * t, t3 = t2 * t;
        const h1 = 2 * t3 - 3 * t2 + 1, h2 = -2 * t3 + 3 * t2, h3 = t3 - 2 * t2 + t, h4 = t3 - t2;
        S.push([h1 * p1[0] + h2 * p2[0] + h3 * (p2[0] - p0[0]) * k + h4 * (p3[0] - p1[0]) * k, h1 * p1[1] + h2 * p2[1] + h3 * (p2[1] - p0[1]) * k + h4 * (p3[1] - p1[1]) * k, i + t]);
      }
    }
    const e = pts[pts.length - 1];
    S.push([e[0], e[1], pts.length - 1]);
    const n = Math.min(S.length, MAX);
    let len = 0;
    for (let i = 0; i < n; i++) {
      const a = S[Math.max(0, i - 1)], b = S[Math.min(n - 1, i + 1)];
      let dx = b[0] - a[0], dz = b[1] - a[1];
      const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      if (i) len += Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]);
      const at = S[i][2], c0 = cuts[Math.floor(at)] ?? 0, c1 = cuts[Math.ceil(at)] ?? c0;
      const w = width * (0.72 + Math.min(1, (c0 + (c1 - c0) * (at % 1)) / 6) * 0.6) * (i > n - 5 ? 1 - (i - n + 5) * 0.1 : 1);
      heat(c0 + (c1 - c0) * (at % 1));
      for (const s of [0, 1]) {
        const k = i * 2 + s, q = s ? 1 : -1;
        this.pos[k * 3] = S[i][0] - dz * w * q;
        this.pos[k * 3 + 1] = 0.05;
        this.pos[k * 3 + 2] = S[i][1] + dx * w * q;
        this.uv[k * 2] = len;
        this.uv[k * 2 + 1] = q;
        this.col[k * 3] = _c.r; this.col[k * 3 + 1] = _c.g; this.col[k * 3 + 2] = _c.b;
      }
      if (i === n - 1) {
        this.tip.visible = true;
        this.tip.position.set(S[i][0], 0.052, S[i][1]);
        this.tip.rotation.y = Math.atan2(-dz, dx);
        this.tip.scale.setScalar(0.75 + w);
        this.tip.material.color.copy(_c);
        this.tip.material.opacity = 1;
      }
    }
    for (const k of ['position', 'uv', 'color']) this.geo.attributes[k].needsUpdate = true;
    this.geo.setDrawRange(0, (n - 1) * 6);
    this.len = len;
    this.u.uLen.value = len;
  }
  /** 人冲过去以后，墨从头烧掉。u 0～1。 */
  burn(u) {
    this.u.uGone.value = u * (this.len + 0.8) - 0.4;
    this.tip.material.opacity = u > 0.85 ? (1 - u) / 0.15 : 1;
    this.u.uAlpha.value = 1 - u * 0.3;
    if (u >= 1) this.clear();
  }
  clear() { this.geo.setDrawRange(0, 0); this.tip.visible = false; }
}
