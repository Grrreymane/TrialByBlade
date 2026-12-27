// 特效用的几种笔触：兵器划过去的拖尾、一弯刀光、一道斩痕、留在地上的印子、烟和火。全在着色器里画。
// 混色一律“自己多亮就加多亮，自己多实就盖住多少”（预乘），亮的石板上、暗的夜里都看得清。
import { THREE, TIME, AIR } from './mat.js';
import { NOISE } from './glsl.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const PASS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

/** 笔触的材质。片元里算出 c（已经乘过浓淡的颜色）和 a（盖住几成）。 */
export function ink(uniforms, fragmentShader, vertexShader = PASS, more = {}) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms, vertexShader,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    fragmentShader: `${NOISE}\n${fragmentShader}`, ...more,
  });
}

// ---------- 拖尾 ----------

const RN = 56, LIFE = 0.17;
const _a = V(), _b = V(), _d0 = V(), _d1 = V(), _q = new THREE.Quaternion(), _q1 = new THREE.Quaternion();
/** 兵器划过去留下的一片光：每帧喂两头的位置，中间按转过的弧补上。 */
export class Ribbon {
  constructor() {
    this.s = [];
    this.run = 0;
    const g = (this.geo = new THREE.BufferGeometry());
    this.pos = new Float32Array(RN * 6);
    this.inf = new Float32Array(RN * 8);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aI', new THREE.BufferAttribute(this.inf, 4)); // 多旧、哪一头、多亮、走了多远
    const idx = [];
    for (let i = 0; i < RN - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(idx);
    g.setDrawRange(0, 0);
    this.color = new THREE.Color(1, 1, 1);
    this.mesh = new THREE.Mesh(g, ink({ uColor: { value: this.color } }, /* glsl */ `varying vec4 vI; uniform vec3 uColor;
      void main() {
        float old = vI.x, y = vI.y;
        float st = n(vec2(y * 21.0, vI.w * 1.3)) * 0.7 + n(vec2(y * 55.0, vI.w * 2.6)) * 0.3;
        float a = vI.z * pow(1.0 - old, 1.3) * smoothstep(0.0, 0.5, y) * smoothstep(0.12, 0.7, st + (1.0 - old) * 0.75);
        float edge = smoothstep(0.8, 0.97, y) * vI.z * pow(1.0 - old, 2.2);
        gl_FragColor = vec4(uColor * a * 1.05 + mix(uColor, vec3(1.0), 0.55) * edge * 2.4, a * 0.5 + edge * 0.3);
      }`, 'attribute vec4 aI; varying vec4 vI; void main() { vI = aI; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.visible = false;
  }
  /** base、tip：兵器两头（和 mesh 同一套坐标）。k 多亮，0 就断开。 */
  feed(base, tip, k) {
    const L = this.s[0];
    if (L) {
      const go = L.b.distanceTo(tip);
      if (go < 0.012) return;
      this.run += go;
      _d0.copy(L.b).sub(L.a);
      _d1.copy(tip).sub(base);
      const l0 = _d0.length(), l1 = _d1.length();
      _q1.setFromUnitVectors(_d0.divideScalar(l0), _d1.divideScalar(l1));
      const m = Math.min(4, 1 + Math.floor(go / 0.22));
      for (let i = 1; i <= m; i++) {
        const u = i / m;
        const a = L.a.clone().lerp(base, u);
        const d = _a.copy(_d0).applyQuaternion(_q.identity().slerp(_q1, u)).multiplyScalar(l0 + (l1 - l0) * u);
        this.s.unshift({ a, b: a.clone().add(d), t: 0, k: L.k + (k - L.k) * u, r: this.run - go * (1 - u) });
      }
    } else this.s.unshift({ a: base.clone(), b: tip.clone(), t: 0, k: 0, r: this.run });
    if (this.s.length > RN) this.s.length = RN;
  }
  update(dt) {
    if (!this.s.length) { this.mesh.visible = false; return; }
    for (const s of this.s) s.t += dt;
    while (this.s.length && this.s[this.s.length - 1].t > LIFE) this.s.pop();
    const n = this.s.length;
    this.mesh.visible = n > 1;
    for (let i = 0; i < n; i++) {
      const { a, b, t, k, r } = this.s[i], o = i * 6, q = i * 8, u = Math.min(1, t / LIFE);
      this.pos[o] = a.x; this.pos[o + 1] = a.y; this.pos[o + 2] = a.z; this.pos[o + 3] = b.x; this.pos[o + 4] = b.y; this.pos[o + 5] = b.z;
      this.inf[q] = u; this.inf[q + 1] = 0; this.inf[q + 2] = k; this.inf[q + 3] = r;
      this.inf[q + 4] = u; this.inf[q + 5] = 1; this.inf[q + 6] = k; this.inf[q + 7] = r;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aI.needsUpdate = true;
    this.geo.setDrawRange(0, Math.max(0, n - 1) * 6);
  }
  clear() { this.s = []; this.geo.setDrawRange(0, 0); this.mesh.visible = false; }
}

// ---------- 一弯刀光、一道斩痕 ----------

/** 一弯刀光（配 arc 那种 uv：x 沿弧，y 从里到外）。 */
export const arcInk = () => ink({ uT: { value: 0 }, uColor: { value: new THREE.Color(1, 1, 1) }, uPower: { value: 1.6 }, uSeed: { value: 0 } }, /* glsl */ `
  varying vec2 vUv; uniform float uT; uniform vec3 uColor; uniform float uPower; uniform float uSeed;
  void main() {
    float x = vUv.x, y = clamp(vUv.y, 0.0, 1.0);
    float lead = smoothstep(0.0, 0.4, uT) * 1.2, tail = smoothstep(0.2, 1.0, uT) * 1.3;
    float body = (1.0 - smoothstep(lead - 0.05, lead, x)) * smoothstep(tail - 0.4, tail + 0.05, x);
    float st = n(vec2(y * 15.0 + uSeed, x * 3.0 + uSeed)) * 0.62 + n(vec2(y * 41.0 + uSeed, x * 6.0)) * 0.38;
    float dry = smoothstep(0.18, 0.66, st + y * 0.5 + (1.0 - uT) * 0.3 - (lead - x) * 0.35);
    float a = body * dry * smoothstep(0.0, 0.3, y);
    float edge = smoothstep(0.76, 0.95, y) * body * (1.0 - uT * 0.8);
    gl_FragColor = vec4(uColor * uPower * a * (0.4 + 0.6 * y) + mix(uColor, vec3(1.0), 0.6) * edge * uPower * 1.5, a * 0.62 + edge * 0.3);
  }`);

/** 一道斩痕（配 2×1 的方片，uv 0～1）。uT 0 起笔 → 1 散掉；uHold 大于 0：停在半路不散（记在身上的朱痕）。 */
export const cutInk = () => ink({ uT: { value: 0 }, uColor: { value: new THREE.Color(1, 1, 1) }, uPower: { value: 2.4 }, uSeed: { value: 0 }, uDark: { value: 0.6 }, uWhite: { value: 0.65 } }, /* glsl */ `
  varying vec2 vUv; uniform float uT; uniform vec3 uColor; uniform float uPower; uniform float uSeed; uniform float uDark; uniform float uWhite;
  void main() {
    float x = vUv.x * 2.0 - 1.0, y0 = vUv.y * 2.0 - 1.0;
    float head = mix(-1.3, 1.25, clamp(uT * 4.5, 0.0, 1.0));
    float on = smoothstep(head, head - 0.3, x);
    float st = n(vec2(x * 2.6 + uSeed, y0 * 9.0 + uSeed)) * 0.65 + n(vec2(x * 6.0 + uSeed, y0 * 26.0)) * 0.35;
    // 起笔重、收笔轻，尾巴上飞白
    float w = pow(max(0.0, 1.0 - pow(abs(x), 1.8)), 0.8) * mix(1.0, 0.42, vUv.x) * (1.0 - 0.94 * smoothstep(0.22, 1.0, uT));
    float y = abs(y0 + (x * x - 0.4) * 0.16);
    float body = smoothstep(w, w * 0.55, y + (st - 0.5) * 0.6 * w) * on * smoothstep(0.2, 0.62, st + 0.62 - vUv.x * 0.55);
    float core = smoothstep(w * 0.42, w * 0.06, y) * on * (1.0 - smoothstep(0.45, 1.0, uT));
    float a = body * (1.0 - smoothstep(0.6, 1.0, uT));
    vec3 c = mix(uColor, vec3(1.0), uWhite) * core * uPower + uColor * a * 0.75;
    gl_FragColor = vec4(c, clamp(a * uDark + core * 0.5, 0.0, 1.0));
  }`);

// ---------- 留在地上的印子 ----------

const SN = 48;
/** 斩痕、焦痕、墨迹、裂纹：贴在石板上，过几秒淡掉。一次画完。kind：0 斩痕 1 焦痕 2 墨迹 3 裂纹。 */
export class Scars {
  constructor() {
    const src = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.setAttribute('position', src.attributes.position);
    g.setAttribute('uv', src.attributes.uv);
    g.setIndex(src.index);
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(SN * 4), 4); // x z 转多少 哪一种
    this.sz = new THREE.InstancedBufferAttribute(new Float32Array(SN * 4), 4); // 长 宽 什么时候留的 留多久
    this.cl = new THREE.InstancedBufferAttribute(new Float32Array(SN * 3), 3); // 刚留下时烧着的颜色
    g.setAttribute('aAt', this.at);
    g.setAttribute('aSz', this.sz);
    g.setAttribute('aCl', this.cl);
    g.instanceCount = SN;
    this.i = 0;
    this.mesh = new THREE.Mesh(g, ink({ uTime: TIME }, /* glsl */ `
      varying vec2 vUv; flat varying vec4 vS; flat varying vec3 vCl;
      void main() {
        float old = vS.x, sec = vS.y, kind = vS.z, sd = vS.w;
        if (old < 0.0 || old > 1.0) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p), a = 0.0, hot = 0.0;
        if (kind < 0.5) {
          float w = pow(max(0.0, 1.0 - pow(abs(p.x), 1.7)), 0.9);
          float y = abs(p.y) + (n(vec2(p.x * 7.0 + sd, p.y * 5.0 + sd)) - 0.5) * 0.55 * w;
          a = smoothstep(w, w * 0.4, y) * 0.72;
          hot = smoothstep(w * 0.42, 0.0, y);
        } else if (kind < 1.5) {
          float e = r + (fbm(p * 2.6 + sd) - 0.5) * 0.7;
          a = smoothstep(0.95, 0.25, e) * 0.82;
          hot = smoothstep(0.12, 0.0, abs(e - 0.55)) * 0.7 + smoothstep(0.62, 0.9, n(p * 9.0 + sd)) * smoothstep(0.7, 0.2, e);
        } else if (kind < 2.5) {
          float an = atan(p.y, p.x);
          float e = r - 0.42 - 0.2 * n(vec2(an * 2.4 + sd, sd)) - 0.12 * n(vec2(an * 7.0, sd + 3.0));
          float drops = smoothstep(0.73, 0.78, n(p * 6.5 + sd)) * smoothstep(1.0, 0.7, r);
          a = max(smoothstep(0.06, -0.05, e) * (0.62 + 0.3 * fbm(p * 5.0 + sd)), drops) * 0.8;
        } else {
          float an = atan(p.y, p.x) + (n(p * 4.0 + sd) - 0.5) * 0.9;
          float k = abs(fract(an * 1.114 + sd) - 0.5) * r; // 七道裂
          float w = 0.055 * (1.0 - r) + 0.006;
          a = smoothstep(w, w * 0.35, k) * smoothstep(1.0, 0.6, r) * 0.92;
          float ring = abs(r - 0.45 - 0.08 * n(vec2(an * 3.0, sd)));
          a = max(a, smoothstep(0.03, 0.0, ring) * 0.5 * step(0.45, n(vec2(an * 2.0 + sd, 1.0))));
        }
        a *= smoothstep(1.0, 0.55, old) * smoothstep(0.0, 0.006, old);
        float ember = hot * exp(-old * sec * 2.6);
        gl_FragColor = vec4(vec3(0.045, 0.032, 0.036) * a + vCl * ember * 2.2, a);
      }`, /* glsl */ `attribute vec4 aAt; attribute vec4 aSz; attribute vec3 aCl; uniform float uTime; varying vec2 vUv; flat varying vec4 vS; flat varying vec3 vCl;
      void main() {
        vUv = uv; vCl = aCl;
        vS = vec4((uTime - aSz.z) / max(aSz.w, 0.001), aSz.w, floor(aAt.w), fract(aAt.w) * 57.0);
        float c = cos(aAt.z), s = sin(aAt.z);
        vec2 p = position.xz * aSz.xy;
        vec3 w = vec3(aAt.x + p.x * c + p.y * s, 0.014, aAt.y - p.x * s + p.y * c);
        gl_Position = aSz.w > 0.0 ? projectionMatrix * modelViewMatrix * vec4(w, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
      }`, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }
  add(kind, x, z, { yaw = 0, len = 1, wid = len, sec = 7, color = 0xff7a30 } = {}) {
    const i = this.i++ % SN;
    this.at.setXYZW(i, x, z, yaw, kind + 0.02 + Math.random() * 0.9);
    this.sz.setXYZW(i, len, wid, TIME.value, sec);
    _c.set(color);
    this.cl.setXYZ(i, _c.r, _c.g, _c.b);
    for (const a of [this.at, this.sz, this.cl]) a.needsUpdate = true;
  }
  clear() { this.sz.array.fill(0); this.sz.needsUpdate = true; }
}
const _c = new THREE.Color();

// ---------- 烟和火 ----------

/** 一团团的烟（也管火）：朝着镜头的片，着色器里做出圆鼓鼓的明暗，越老边上化得越碎。heat 1 是火，凉下来变成烟。 */
export class Smoke {
  constructor(max) {
    const src = new THREE.PlaneGeometry(2, 2);
    const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.setAttribute('position', src.attributes.position);
    g.setIndex(src.index);
    this.p = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); // 位置、大小
    this.c = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); // 颜色、浓淡
    this.i = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); // 转多少、种子、多老、多热
    g.setAttribute('aP', this.p);
    g.setAttribute('aC', this.c);
    g.setAttribute('aI', this.i);
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, ink({ uSun: AIR.sunDir, uTone: AIR.dust }, /* glsl */ `
      varying vec2 vQ; flat varying vec4 vC; flat varying vec4 vI; flat varying vec3 vSun; uniform vec3 uTone;
      void main() {
        float r = length(vQ);
        if (r > 1.0) discard;
        float cs = cos(vI.x), sn = sin(vI.x);
        vec2 q = vec2(vQ.x * cs - vQ.y * sn, vQ.x * sn + vQ.y * cs) * 1.9 + vI.y * 31.0;
        float f = fbm(q), fx = fbm(q + vec2(0.18, 0.0)), fy = fbm(q + vec2(0.0, 0.18));
        float d = 1.0 - r + (f - 0.5) * 1.35 - vI.z * 0.5;
        float a = smoothstep(0.06, 0.15, d) * vC.a;
        if (a < 0.004) discard;
        vec2 bump = vec2(f - fx, f - fy) * 4.0;
        bump = vec2(bump.x * cs + bump.y * sn, -bump.x * sn + bump.y * cs);
        vec3 N = normalize(vec3(vQ * 0.9 + bump, sqrt(max(0.05, 1.0 - r * r))));
        float lit = clamp(dot(N, vSun) * 0.6 + 0.45, 0.0, 1.0);
        lit = mix(lit, floor(lit * 3.0 + 0.5) / 3.0, 0.75);
        vec3 c = vC.rgb * mix(vec3(0.5, 0.47, 0.58), vec3(1.2, 1.14, 1.04), lit) * uTone;
        // 火：外红、中橙、芯黄，一层层分得清
        float hot = d + (vI.w - 1.0) * 0.85;
        vec3 fire = mix(vec3(0.95, 0.13, 0.02), vec3(1.0, 0.42, 0.05), smoothstep(0.2, 0.26, hot));
        fire = mix(fire, vec3(1.0, 0.8, 0.32), smoothstep(0.46, 0.54, hot));
        c = mix(c, fire * 2.5, smoothstep(0.0, 0.08, hot) * step(0.001, vI.w));
        gl_FragColor = vec4(c * a, a);
      }`, /* glsl */ `attribute vec4 aP; attribute vec4 aC; attribute vec4 aI; uniform vec3 uSun; varying vec2 vQ; flat varying vec4 vC; flat varying vec4 vI; flat varying vec3 vSun;
      void main() {
        vQ = position.xy; vC = aC; vI = aI; vSun = normalize((viewMatrix * vec4(uSun, 0.0)).xyz);
        vec4 m = modelViewMatrix * vec4(aP.xyz, 1.0);
        m.xy += position.xy * aP.w;
        m.z += aP.w * 0.4; // 往镜头这边挪一点，少跟地面切出直线
        gl_Position = projectionMatrix * m;
      }`));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
  }
  put(i, x, y, z, size, r, g, b, a, rot, seed, old, heat) {
    this.p.setXYZW(i, x, y, z, size);
    this.c.setXYZW(i, r, g, b, a);
    this.i.setXYZW(i, rot, seed, old, heat);
  }
  done(n) {
    this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n) for (const a of [this.p, this.c, this.i]) a.needsUpdate = true;
  }
}

/** 谁会打到这一格：一条往这边流的红线（配 2×1 的方片，从 x=-1 流向 x=1）。 */
export const aimInk = () => ink({ uTime: TIME }, /* glsl */ `varying vec2 vUv; uniform float uTime;
  void main() {
    float x = vUv.x, y = abs(vUv.y * 2.0 - 1.0);
    float w = 0.34 * smoothstep(0.0, 0.12, x) * smoothstep(1.0, 0.82, x);
    float line = smoothstep(w + 0.12, w - 0.05, y);
    float run = fract(x * 3.0 + y * 0.16 - uTime * 1.6), dash = smoothstep(0.0, 0.12, run) * smoothstep(0.62, 0.45, run);
    float head = smoothstep(0.1, -0.05, y - (1.0 - x) * 5.5) * smoothstep(0.8, 0.83, x);
    float a = max(line * (0.35 + 0.65 * dash), head);
    gl_FragColor = vec4(vec3(1.0, 0.2, 0.08) * a * 1.5, a * 0.75);
  }`);

/** 残影：只剩边上一圈光，中间是透的。 */
export function ghostMaterial() {
  const m = new THREE.MeshBasicMaterial({ color: 0x9fe9e2, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGp;').replace('#include <project_vertex>', '#include <project_vertex>\nvGp = -mvPosition.xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGp;')
      .replace('#include <opaque_fragment>', `vec3 gn = normalize(cross(dFdx(vGp), dFdy(vGp)));
        float ge = pow(1.0 - abs(dot(gn, normalize(vGp))), 1.4);
        gl_FragColor = vec4(outgoingLight * (0.25 + 1.9 * ge) * opacity, opacity * (0.12 + 0.35 * ge));`);
  };
  m.customProgramCacheKey = () => 'lj-ghost';
  return m;
}
