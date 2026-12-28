// 特效：刀光、碎片、烟尘、火、雷、墨痕、飞出来的数字。都是池子里拿、用完放回去。
import { THREE, clamp01 } from './mat.js';
import { buildArrow } from './figure.js';
import { ink, arcInk, cutInk, Ribbon, Scars, Smoke } from './brush.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const C = new THREE.Color();

const basic = (color, o = {}) => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, ...o });

function dot(soft = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, `rgba(255,255,255,${0.75 * soft})`);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 一批小碎片：一次画完，位置在 CPU 上算。k 0 薄片（受重力、打转），1 火星（朝着速度拉长），2 烟和火（heat 1 是火，慢慢凉成烟）。 */
class Bits {
  constructor(max = 700) {
    this.max = max;
    this.list = [];
    const mk = (geo, mat) => {
      const m = new THREE.InstancedMesh(geo, mat, max);
      m.count = 0;
      m.frustumCulled = false;
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
      m.renderOrder = 7;
      return m;
    };
    this.chip = mk(new THREE.TetrahedronGeometry(1, 0).scale(1, 0.35, 0.7), new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.8 }));
    this.chip.castShadow = true;
    this.spark = mk(new THREE.PlaneGeometry(1, 0.12), basic(0xffffff, { blending: THREE.AdditiveBlending }));
    this.smoke = new Smoke(max);
    this.meshes = [this.chip, this.spark, this.smoke.mesh];
  }
  add(o) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({ k: 0, t: 0, life: 0.6, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 9, s: 0.08, grow: 0, a: 1, drag: 0, c: 0xffffff, heat: 0, spin: Math.random() * 12 - 6, rot: Math.random() * 6, seed: Math.random(), ...o });
  }
  update(dt, cam) {
    const n = [0, 0, 0];
    const m = _m, q = _q, p = _p, s = _s;
    const keep = [];
    for (const b of this.list) {
      b.t += dt;
      if (b.t >= b.life) continue;
      keep.push(b);
      const f = Math.exp(-b.drag * dt);
      b.vx *= f; b.vy = b.vy * f - b.g * dt; b.vz *= f;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.k === 0 && b.y < 0.03) { b.y = 0.03; b.vy *= -0.3; b.vx *= 0.6; b.vz *= 0.6; b.spin *= 0.5; }
      const u = b.t / b.life;
      const i = n[b.k]++;
      C.set(b.c);
      if (b.k === 2) {
        b.rot += b.spin * 0.08 * dt;
        this.smoke.put(i, b.x, b.y, b.z, b.s * (1 + b.grow * (1 - (1 - u) ** 2)) * 1.35, C.r, C.g, C.b, b.a * Math.min(1, u / 0.08) * (1 - u) ** 0.45, b.rot, b.seed, u, b.heat * Math.max(0, 1 - u * 1.7));
        continue;
      }
      p.set(b.x, b.y, b.z);
      const mesh = this.meshes[b.k];
      if (b.k === 0) {
        b.rot += b.spin * dt;
        q.setFromEuler(_e.set(b.rot, b.rot * 0.7, b.rot * 1.3));
        const z = b.s * (u > 0.7 ? (1 - u) / 0.3 : 1);
        s.set(z, z, z);
      } else {
        // 火星：长边顺着速度，面朝镜头
        const sp = Math.hypot(b.vx, b.vy, b.vz);
        _x.set(b.vx, b.vy, b.vz).normalize();
        _z.copy(cam).sub(p).normalize();
        _y.crossVectors(_z, _x).normalize();
        _z.crossVectors(_x, _y);
        m.makeBasis(_x, _y, _z);
        q.setFromRotationMatrix(m);
        const w = b.s * (1 - u);
        s.set(Math.max(w, sp * 0.05 * (1 - u * 0.6)), w, w);
        C.multiplyScalar(3.2 * (1 - u * u));
      }
      mesh.setMatrixAt(i, m.compose(p, q, s));
      mesh.instanceColor.setXYZ(i, C.r, C.g, C.b);
    }
    this.list = keep;
    for (const k of [0, 1]) {
      const mesh = this.meshes[k];
      mesh.visible = n[k] > 0;
      mesh.count = n[k];
      if (!n[k]) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
    this.smoke.done(n[2]);
  }
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = V(), _s = V(), _e = new THREE.Euler(), _x = V(), _y = V(), _z = V(), _cam = V();

/** 月牙：内外两条弧夹一片，uv.x 沿弧，uv.y 从里到外。 */
function arcGeo(r = 1, w = 0.34, from = -1.2, to = 1.2, n = 22) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, a = from + (to - from) * u;
    const k = Math.sin(u * Math.PI) ** 0.7;
    for (const [v, rr] of [[0, r - w * k], [1, r + 0.02]]) {
      pos.push(Math.cos(a) * rr, 0, -Math.sin(a) * rr);
      uv.push(u, v);
    }
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
/** 兵器碰上去的那一闪：十字的星芒，朝着镜头。 */
const glintInk = () => ink({ uT: { value: 0 }, uColor: { value: new THREE.Color(1, 1, 1) } }, /* glsl */ `varying vec2 vUv; uniform float uT; uniform vec3 uColor;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float k = 1.0 - uT, r = length(p);
    float star = max(0.0, 1.0 - abs(p.x)) * exp(-abs(p.y) * 34.0) + max(0.0, 1.0 - abs(p.y)) * exp(-abs(p.x) * 34.0) * 0.8;
    float a = (star * star * 1.5 + exp(-r * r * 26.0)) * k * smoothstep(1.0, 0.6, r);
    gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.5) * a * 3.0, a * 0.3);
  }`);

export class Fx {
  constructor(stage, clock) {
    this.stage = stage;
    this.clock = clock;
    this.root = new THREE.Group();
    stage.board.add(this.root);
    this.bits = new Bits();
    for (const m of this.bits.meshes) this.root.add(m);
    this.scars = new Scars();
    this.root.add(this.scars.mesh);
    this.ribbons = new Set();
    this.brands = new Set(); // 身上还没散的朱痕
    this.soft = dot();
    this.pools = new Map();
    this.live = new Set(); // 正在场上的
    this.geo = { arc: arcGeo(), wide: arcGeo(1, 0.42, -2.6, 2.6, 40), cut: new THREE.PlaneGeometry(2, 1), ring: new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2), plane: new THREE.PlaneGeometry(1, 1) };
    this.nums = new Map();
    this.light = new THREE.PointLight(0xffa050, 0, 9, 1.6);
    this.light.position.y = 1.4;
    this.root.add(this.light);
  }
  update(dt) {
    _cam.copy(this.stage.camera.position);
    this.stage.board.worldToLocal(_cam);
    this.bits.update(dt, _cam);
    for (const r of this.ribbons) r.update(dt);
    for (const b of this.brands) this.hug(b);
    if (this.light.intensity > 0.01) this.light.intensity *= Math.exp(-dt * 9);
    else this.light.intensity = 0;
  }
  /** 开场前把各种特效真画一帧（draw），着色器先编译好，第一次放的时候不卡。画完当场收走，玩家看不见。 */
  async warm(draw) {
    const clock = this.clock;
    const still = () => new Promise(() => {}); // 停在半路，等着被收走
    this.clock = { run: (sec, fn) => { fn?.(0.4); return still(); }, wait: still };
    const at = V(), to = V(1, 0, 0);
    this.slash(at, 0);
    this.slash(at, 0, { wide: true });
    this.cut(at, 0);
    this.glint(at);
    this.scars.add(0, 0, 0);
    this.boom(at);
    this.bolt(at);
    this.shoot(at, to);
    this.lob(at, to);
    this.pop(at, '一');
    const r = this.ribbon();
    r.feed(at, to, 1);
    r.feed(at, V(0, 1, 0), 1);
    this.clock = clock;
    this.update(0);
    await draw();
    this.clear();
    this.stage.trauma = 0;
    this.stage.ripple.k = 0;
  }
  take(key, make) {
    if (!this.pools.has(key)) this.pools.set(key, []);
    const o = this.pools.get(key).pop() ?? make();
    o.visible = true;
    o.userData.pool = key;
    this.live.add(o);
    this.root.add(o);
    return o;
  }
  /** 换场：演到一半的特效全收掉，不然会留在新的一场里。 */
  clear() {
    for (const o of [...this.live]) {
      if (o.userData.pool) this.give(o.userData.pool, o);
      else { o.removeFromParent(); o.geometry.dispose(); o.material.dispose(); this.live.delete(o); }
    }
    this.bits.list = [];
    this.brands.clear();
    this.scars.clear();
    for (const r of [...this.ribbons]) this.unribbon(r);
    this.light.intensity = 0;
  }
  /** 兵器的拖尾。用完 unribbon。 */
  ribbon(color = 0xffffff) {
    const r = this.spare?.pop() ?? new Ribbon();
    r.clear();
    r.color.set(color);
    this.root.add(r.mesh);
    this.ribbons.add(r);
    return r;
  }
  unribbon(r) {
    if (!this.ribbons.delete(r)) return;
    r.mesh.removeFromParent();
    (this.spare ??= []).push(r);
  }
  /** 长边顺着 yaw（再抬起 tilt），面朝镜头。 */
  aim(m, yaw, tilt) {
    _x.set(Math.cos(yaw) * Math.cos(tilt), Math.sin(tilt), -Math.sin(yaw) * Math.cos(tilt));
    _z.copy(_cam).sub(m.position).normalize();
    if (Math.abs(_z.dot(_x)) > 0.96) _x.set(-_z.z, 0, _z.x).normalize();
    _z.addScaledVector(_x, -_z.dot(_x)).normalize();
    _y.crossVectors(_z, _x);
    m.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  }
  give(key, o) {
    if (!this.live.delete(o)) return; // 换场时已经收过了
    o.visible = false;
    this.root.remove(o);
    this.pools.get(key).push(o);
  }
  flash(at, color, power = 40) {
    this.light.color.set(color);
    this.light.position.set(at.x, 1.3, at.z);
    this.light.intensity = power;
  }

  /** 横着的一道月牙刀光。yaw 朝向，tilt 倾斜。 */
  async slash(at, yaw, { r = 1.05, color = 0xffffff, power = 1.8, sec = 0.26, tilt = 0, y = 0.95, flip = false, wide = false } = {}) {
    const key = wide ? 'wide' : 'arc';
    const m = this.take(key, () => { const o = new THREE.Mesh(this.geo[key], arcInk()); o.renderOrder = 8; o.rotation.order = 'YXZ'; return o; });
    m.position.set(at.x, y, at.z);
    m.rotation.set(tilt, yaw, 0);
    m.scale.set(r, 1, flip ? -r : r);
    const u = m.material.uniforms;
    u.uColor.value.set(color);
    u.uPower.value = power;
    u.uSeed.value = Math.random() * 40;
    await this.clock.run(sec, (t) => { u.uT.value = t; });
    this.give(key, m);
  }

  /** 穿身而过的一刀：一笔快墨，先亮后收。 */
  async cut(at, yaw, { len = 1.5, color = 0xffffff, w = 0.13, sec = 0.24, y = 1.05, tilt = 0.25, power = 2.4 } = {}) {
    const m = this.take('cut', () => { const o = new THREE.Mesh(this.geo.cut, cutInk()); o.renderOrder = 9; return o; });
    m.position.set(at.x, y, at.z);
    this.aim(m, yaw, tilt);
    m.scale.set(len, w * 3.4, 1);
    const u = m.material.uniforms;
    u.uColor.value.set(color);
    u.uPower.value = power;
    u.uSeed.value = Math.random() * 40;
    u.uDark.value = 0.6;
    u.uWhite.value = 0.65;
    await this.clock.run(sec, (t) => { u.uT.value = t; });
    this.give('cut', m);
  }
  /** 斩过了、还没倒：身上留一道朱痕。返回 done()：发作的时候散掉。 */
  brand(at, yaw, tilt, y = 1.05) {
    const m = this.take('cut', () => { const o = new THREE.Mesh(this.geo.cut, cutInk()); o.renderOrder = 9; return o; });
    const b = { m, at, yaw, tilt, y };
    this.brands.add(b);
    this.hug(b);
    m.scale.set(0.8, 0.16, 1);
    const u = m.material.uniforms;
    u.uColor.value.set(0xe8200c);
    u.uPower.value = 1.0;
    u.uWhite.value = 0.12;
    u.uSeed.value = Math.random() * 40;
    u.uDark.value = 0.9;
    this.clock.run(0.09, (t) => { u.uT.value = t * 0.27; });
    let gone = false;
    return () => { if (gone) return; gone = true; this.brands.delete(b); this.clock.run(0.2, (t) => { u.uT.value = 0.27 + t * 0.73; m.scale.y = 0.16 * (1 + t * 1.4); }).then(() => this.give('cut', m)); };
  }
  /** 朱痕贴在人身上朝镜头的那一面，镜头转它也跟着转。 */
  hug({ m, at, yaw, tilt, y }) {
    m.position.set(at.x, y, at.z);
    _p.copy(_cam).sub(m.position).normalize();
    m.position.addScaledVector(_p, 0.5);
    this.aim(m, yaw, tilt);
  }
  async glint(at, { color = 0xffffff, s = 0.9, y = 1.1, sec = 0.13 } = {}) {
    const m = this.take('glint', () => { const o = new THREE.Mesh(this.geo.plane, glintInk()); o.renderOrder = 10; return o; });
    m.position.set(at.x, y, at.z);
    _x.copy(_cam).sub(m.position).normalize();
    m.position.addScaledVector(_x, 0.7);
    this.aim(m, Math.random() * 6.283, 0);
    const u = m.material.uniforms;
    u.uColor.value.set(color);
    await this.clock.run(sec, (t) => { u.uT.value = t; m.scale.setScalar(s * (1.1 + t * 0.9)); });
    this.give('glint', m);
  }

  /** 地上散开的一圈。 */
  async ring(at, { r = 1.4, color = 0xffffff, sec = 0.4, a = 0.7, y = 0.06 } = {}) {
    const m = this.take('ring', () => { const o = new THREE.Mesh(this.geo.ring, basic(0xffffff)); o.renderOrder = 4; return o; });
    m.position.set(at.x, y, at.z);
    m.material.color.set(color);
    await this.clock.run(sec, (t) => {
      const k = 1 - (1 - t) ** 3;
      m.scale.setScalar(0.2 + r * k);
      m.material.opacity = a * (1 - t);
    });
    this.give('ring', m);
  }

  chips(at, { n = 10, color = [0xffffff], dir = null, speed = 4, y = 0.95, s = 0.085, up = 3, life = 0.7 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, k = speed * (0.35 + Math.random() * 0.8);
      this.bits.add({
        k: 0, x: at.x, y: y + (Math.random() - 0.5) * 0.5, z: at.z, vx: Math.cos(a) * k * 0.6 + (dir ? dir.x * k : 0), vz: Math.sin(a) * k * 0.6 + (dir ? dir.z * k : 0), vy: up * (0.4 + Math.random()),
        s: s * (0.6 + Math.random() * 0.9), life: life * (0.7 + Math.random() * 0.6), c: color[Math.floor(Math.random() * color.length)],
      });
    }
  }
  sparks(at, { n = 8, color = 0xffe2a0, dir = null, speed = 7, y = 1, s = 0.05, life = 0.28, up = 2 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, k = speed * (0.4 + Math.random() * 0.8);
      this.bits.add({ k: 1, x: at.x, y, z: at.z, vx: Math.cos(a) * k * 0.7 + (dir ? dir.x * k * 0.8 : 0), vz: Math.sin(a) * k * 0.7 + (dir ? dir.z * k * 0.8 : 0), vy: (Math.random() - 0.3) * up * 2, g: 12, s, life: life * (0.6 + Math.random() * 0.7), c: color });
    }
  }
  puff(at, { n = 6, color = 0xcdbfb2, s = 0.16, speed = 1.6, y = 0.12, a = 0.55, life = 0.7, grow = 1.6, up = 0.7 } = {}) {
    for (let i = 0; i < n; i++) {
      const t = Math.random() * 6.283, k = speed * (0.4 + Math.random() * 0.8);
      this.bits.add({ k: 2, x: at.x + Math.cos(t) * 0.12, y: y + Math.random() * 0.1, z: at.z + Math.sin(t) * 0.12, vx: Math.cos(t) * k, vz: Math.sin(t) * k, vy: up * Math.random(), g: -0.3, drag: 3.5, s: s * (0.6 + Math.random() * 0.8), grow, a, life: life * (0.7 + Math.random() * 0.6), c: color });
    }
  }

  /** 倒下：衣料的碎片加一口墨，墨点溅在地上。 */
  burst(at, colors, dir, k = 1) {
    this.chips(at, { n: Math.round(9 * k), color: colors, dir, speed: 3.6 + k, up: 3.2 });
    this.puff(at, { n: 6, color: 0x2a2428, s: 0.17 * k, speed: 2.1, y: 0.9, a: 0.8, life: 0.46, grow: 1.5, up: 0.6 });
    this.scars.add(2, at.x + dir.x * 0.9 * k, at.z + dir.z * 0.9 * k, { yaw: Math.random() * 6.283, len: 0.9 + k * 0.4, sec: 8 });
  }

  async boom(at, k = 1) {
    this.flash(at, 0xff9a3c, 70 * k);
    this.stage.shake(0.42 * k);
    this.stage.wave(at, 0.9 * k);
    this.scars.add(1, at.x, at.z, { yaw: Math.random() * 6.283, len: 2.9 * k, sec: 11, color: 0xff6a1c });
    this.sparks(at, { n: 26, color: 0xffb04a, speed: 10, life: 0.55, s: 0.06, y: 0.6, up: 4 });
    // 火球一团团鼓出来，凉下来就是烟
    for (let i = 0; i < 15; i++) {
      const a = Math.random() * 6.283, q = (1.2 + Math.random() * 2.6) * k;
      this.bits.add({ k: 2, x: at.x, y: 0.4 + Math.random() * 0.3, z: at.z, vx: Math.cos(a) * q, vz: Math.sin(a) * q, vy: 1.2 + Math.random() * 2.6, g: -0.6, drag: 3.4, s: (0.34 + Math.random() * 0.26) * k, grow: 1.7, a: 1, life: 0.75 + Math.random() * 0.55, c: 0x5a4e4a, heat: 1.35 });
    }
    this.puff(at, { n: 9, color: 0x9a8a7c, s: 0.26 * k, speed: 5.2, a: 0.6, life: 0.8, grow: 1.6, y: 0.14, up: 0.3 });
    this.chips(at, { n: 11, color: [0x3b3431, 0x7a5a44], speed: 5, up: 5, y: 0.4 });
    this.ring(at, { r: 2.5 * k, color: 0xffd08a, sec: 0.36, a: 0.9 });
    await this.clock.wait(0.2);
  }

  /** 一道雷劈下来：抖三下，每下换个样子，带几根分叉。 */
  async bolt(at, color = 0xbfe4ff) {
    this.flash(at, color, 90);
    this.stage.shake(0.3);
    this.stage.wave(at, 0.45);
    this.sparks(at, { n: 16, color, speed: 8, y: 0.4, life: 0.35 });
    this.puff(at, { n: 5, color: 0x8a90a0, s: 0.18, speed: 2.4, a: 0.5, life: 0.5 });
    this.ring(at, { r: 1.5, color, sec: 0.35 });
    this.scars.add(1, at.x, at.z, { yaw: Math.random() * 6.283, len: 1.6, sec: 7, color: 0x6ab8ff });
    const g = new THREE.BufferGeometry();
    const m = new THREE.Mesh(g, ink({ uColor: { value: new THREE.Color(color) }, uA: { value: 1 } }, `varying vec2 vUv; uniform vec3 uColor; uniform float uA;
      void main() { float y = abs(vUv.y); float core = smoothstep(0.2, 0.05, y), glow = exp(-y * 4.2) * smoothstep(1.0, 0.7, y); gl_FragColor = vec4((uColor * glow * 1.1 + vec3(1.0) * core * 3.2) * uA, (core * 0.8 + glow * 0.25) * uA); }`));
    m.renderOrder = 9;
    m.frustumCulled = false;
    this.root.add(m);
    this.live.add(m);
    const shape = () => {
      const pos = [], uv = [];
      const line = (p, q, w0, w1, wild, N) => {
        const pts = [];
        for (let i = 0; i <= N; i++) { const u = i / N, k = Math.sin(u * Math.PI) ** 0.6 * wild; pts.push(V(p.x + (q.x - p.x) * u + (Math.random() - 0.5) * k, p.y + (q.y - p.y) * u, p.z + (q.z - p.z) * u + (Math.random() - 0.5) * k * 0.6)); }
        for (let i = 0; i < N; i++) {
          const a = pts[i], b = pts[i + 1], k0 = w0 + ((w1 - w0) * i) / N, k1 = w0 + ((w1 - w0) * (i + 1)) / N;
          _x.copy(b).sub(a);
          _y.crossVectors(_x, _z.copy(_cam).sub(a)).normalize();
          pos.push(a.x - _y.x * k0, a.y - _y.y * k0, a.z - _y.z * k0, a.x + _y.x * k0, a.y + _y.y * k0, a.z + _y.z * k0, b.x + _y.x * k1, b.y + _y.y * k1, b.z + _y.z * k1);
          pos.push(a.x - _y.x * k0, a.y - _y.y * k0, a.z - _y.z * k0, b.x + _y.x * k1, b.y + _y.y * k1, b.z + _y.z * k1, b.x - _y.x * k1, b.y - _y.y * k1, b.z - _y.z * k1);
          uv.push(0, -1, 0, 1, 1, 1, 0, -1, 1, 1, 1, -1);
        }
        return pts;
      };
      const top = V(at.x + (Math.random() - 0.5) * 2.4, 8.5, at.z - 1 + (Math.random() - 0.5)), main = line(top, V(at.x, 0.05, at.z), 0.34, 0.2, 1.5, 11);
      for (let i = 0; i < 3; i++) { const p = main[3 + i * 2 + Math.floor(Math.random() * 2)]; line(p, V(p.x + (Math.random() - 0.5) * 3.2, p.y - 1.2 - Math.random() * 1.4, p.z + (Math.random() - 0.5) * 1.4), 0.15, 0.03, 0.7, 5); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    };
    let step = -1;
    const A = m.material.uniforms.uA;
    await this.clock.run(0.3, (t) => { const k = Math.min(2, Math.floor(t * 3.6)); if (k !== step) { step = k; shape(); } A.value = (1 - ((t * 3.6) % 1) * 0.55) * (t > 0.7 ? (1 - t) / 0.3 : 1); });
    this.root.remove(m);
    this.live.delete(m);
    g.dispose();
    m.material.dispose();
  }

  /** 剑气：一弯月牙贴地飞过去，犁起一路灰。 */
  async wave(from, to, color = 0xdff6f4) {
    const d = V(to.x - from.x, 0, to.z - from.z);
    const len = d.length() || 0.001;
    const yaw = Math.atan2(-d.z, d.x);
    const m = this.take('arc', () => { const o = new THREE.Mesh(this.geo.arc, arcInk()); o.renderOrder = 8; o.rotation.order = 'YXZ'; return o; });
    m.rotation.set(0, yaw, 0);
    const u = m.material.uniforms;
    u.uColor.value.set(color);
    u.uPower.value = 2.0;
    u.uSeed.value = Math.random() * 40;
    let next = 0;
    this.scars.add(0, (from.x + to.x) / 2, (from.z + to.z) / 2, { yaw, len: len * 1.05, wid: 0.2, sec: 5, color });
    await this.clock.run(Math.max(0.1, len / 17), (t) => {
      u.uT.value = 0.36 + t * 0.14;
      m.scale.setScalar(0.7 + t * 0.2);
      m.position.set(from.x + d.x * t - (d.x / len) * 0.5, 0.7, from.z + d.z * t - (d.z / len) * 0.5);
      if (t >= next) { next += 0.24; this.puff({ x: from.x + d.x * t, z: from.z + d.z * t }, { n: 2, s: 0.12, speed: 0.8, a: 0.5, life: 0.45 }); }
    });
    this.give('arc', m);
  }

  /** 箭。返回一个可以自己挪的箭（带拖尾火星）。 */
  arrow() {
    const o = this.take('arrow', () => { const g = new THREE.Group(); const a = buildArrow(); a.position.x = -0.75; a.scale.setScalar(1.35); g.add(a); g.rotation.order = 'YZX'; return g; });
    return { o, done: () => this.give('arrow', o) };
  }
  async shoot(from, to, { sec = 0.16, high = 0, y0 = 1.25, y1 = 0.95, color = 0xfff0d0 } = {}) {
    const { o, done } = this.arrow();
    const d = V(to.x - from.x, y1 - y0, to.z - from.z);
    const yaw = Math.atan2(-d.z, d.x), len = Math.hypot(d.x, d.z);
    let py = y0, px = 0;
    await this.clock.run(sec, (t) => {
      const y = y0 + d.y * t + Math.sin(t * Math.PI) * high;
      o.position.set(from.x + d.x * t, y, from.z + d.z * t);
      const run = len * (t - px) || 0.001;
      o.rotation.set(0, yaw, Math.atan2(y - py, run));
      py = y; px = t;
      if (t > 0.05 && t < 1) this.bits.add({ k: 2, x: o.position.x, y, z: o.position.z, g: 0, s: 0.035, grow: 0.4, a: 0.5, life: 0.22, c: color });
    });
    done();
  }
  /** 从天上落下来的箭。 */
  async drop(to, sec = 0.2) {
    const { o, done } = this.arrow();
    const sx = 1.6;
    await this.clock.run(sec, (t) => {
      o.position.set(to.x - sx * (1 - t), 7 * (1 - t) + 0.45, to.z + 0.4 * (1 - t));
      o.rotation.set(0, Math.atan2(0.4, sx) * 1, -1.35);
    });
    this.puff(to, { n: 3, s: 0.1, speed: 1, a: 0.4, life: 0.4 });
    this.clock.wait(0.5).then(done);
  }
  /** 扔出去的火药罐。 */
  async lob(from, to, sec = 0.5) {
    const m = this.take('bomb', () => new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), new THREE.MeshStandardMaterial({ color: 0x33313a, flatShading: true, roughness: 0.45 })));
    m.castShadow = true;
    await this.clock.run(sec, (t) => {
      m.position.set(from.x + (to.x - from.x) * t, 1.1 + (0.18 - 1.1) * t + Math.sin(t * Math.PI) * 2.3, from.z + (to.z - from.z) * t);
      m.rotation.set(t * 9, t * 5, 0);
      if (Math.random() < 0.7) this.bits.add({ k: 1, x: m.position.x, y: m.position.y + 0.2, z: m.position.z, vx: Math.random() - 0.5, vy: 1.5, vz: Math.random() - 0.5, g: 3, s: 0.035, life: 0.25, c: 0xffb347 });
    });
    this.give('bomb', m);
  }

  // ---------- 数字 ----------

  /** 写着字的小牌子，同样的字只画一次。 */
  glyph(text, { size = 76, color = '#fff6e2', edge = '#2a201c', font = 'LjTitle' } = {}) {
    const key = `${text}|${size}|${color}|${edge}|${font}`;
    if (this.nums.has(key)) return this.nums.get(key);
    const c = document.createElement('canvas');
    const x = c.getContext('2d');
    x.font = `${size}px ${font}, "LjBody", serif`;
    const w = Math.ceil(x.measureText(text).width) + 28, h = Math.round(size * 1.32);
    c.width = w;
    c.height = h;
    x.font = `${size}px ${font}, "LjBody", serif`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.lineJoin = 'round';
    x.lineWidth = size * 0.17;
    x.strokeStyle = edge;
    x.strokeText(text, w / 2, h / 2 + size * 0.04);
    x.fillStyle = color;
    x.fillText(text, w / 2, h / 2 + size * 0.04);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const out = { t, w, h };
    this.nums.set(key, out);
    return out;
  }
  /** 一个数从 at 飞进 to()（他还在跑，所以每一帧都问一次），越飞越快。到了才算完。 */
  async fly(at, text, to, { k = 0.8, y = 1.7, sec = 0.26, lift = 0.9, ...style } = {}) {
    const g = this.glyph(text, style);
    const s = this.take('num', () => this.numSprite(g));
    s.material.map = g.t;
    const h = 0.66 * k, w = (h * g.w) / g.h, x0 = at.x, z0 = at.z, side = (Math.random() - 0.5) * 0.9, era = this.era;
    await this.clock.run(sec, (t) => {
      const q = to(), u = t * t * (3 - 2 * t) * (0.35 + 0.65 * t), p = t < 0.25 ? 0.5 + t * 3 : 1.25 - (t - 0.25) * 0.75;
      s.scale.set(w * p, h * p, 1);
      s.position.set(x0 + (q.x - x0) * u + Math.sin(t * Math.PI) * side, y + (q.y - y) * u + Math.sin(t * Math.PI) * lift, z0 + (q.z - z0) * u);
      s.material.opacity = this.era !== era ? 0 : t > 0.9 ? (1 - t) / 0.1 : 1;
    });
    this.give('num', s);
  }
  numSprite(g) {
    const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: g.t, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    o.renderOrder = 20;
    return o;
  }
  /** 半空中的数字一下子都收掉：要定格了，画面得干净。 */
  sweep() { this.era = (this.era ?? 0) + 1; }
  /** 蹦出来的数字：先砸大再弹回，往上飘着淡掉。k 大小。 */
  async pop(at, text, { k = 1, y = 1.9, rise = 0.55, sec = 0.75, ...style } = {}) {
    const era = this.era;
    let swept = 0;
    const g = this.glyph(text, style);
    const s = this.take('num', () => this.numSprite(g));
    s.material.map = g.t;
    const h = 0.66 * k, w = (h * g.w) / g.h;
    const dx = (Math.random() - 0.5) * 0.24;
    await this.clock.run(sec, (t) => {
      const p = t < 0.16 ? 0.4 + (t / 0.16) * 1.0 : t < 0.32 ? 1.4 - ((t - 0.16) / 0.16) * 0.4 : 1;
      s.scale.set(w * p, h * p, 1);
      s.position.set(at.x + dx * t, y + rise * (1 - (1 - t) ** 3), at.z);
      if (this.era !== era && !swept) swept = t;
      s.material.opacity = clamp01((1 - t) / 0.35) * (swept ? clamp01(1 - ((t - swept) * sec) / 0.09) : 1);
    });
    this.give('num', s);
  }
}
