// 特效：刀光、碎片、烟尘、火、雷、墨痕、飞出来的数字。都是池子里拿、用完放回去。
import { THREE, clamp01 } from './mat.js';
import { buildArrow } from './figure.js';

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

/** 一批小碎片：一次画完，位置在 CPU 上算。kind 0 薄片（受重力、打转），1 烟（变大变淡），2 火星（朝着速度拉长）。 */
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
    this.chip.castShadow = false;
    this.spark = mk(new THREE.PlaneGeometry(1, 0.12), basic(0xffffff, { blending: THREE.AdditiveBlending }));
    const puff = new THREE.IcosahedronGeometry(1, 0);
    this.puff = mk(puff, basic(0xffffff, { opacity: 1 }));
    // 烟的浓淡放在颜色之外：每个实例一个 alpha
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
    puff.setAttribute('aA', this.alpha);
    this.puff.material.side = THREE.FrontSide;
    this.puff.material.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aA; varying float vA; varying float vUpY;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vA = aA; vUpY = normalize(position).y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vA; varying float vUpY;').replace('#include <opaque_fragment>', 'outgoingLight *= 0.86 + 0.16 * vUpY;\n#include <opaque_fragment>\n gl_FragColor.a *= vA;');
    };
    this.meshes = [this.chip, this.spark, this.puff];
  }
  add(o) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({ k: 0, t: 0, life: 0.6, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 9, s: 0.08, grow: 0, a: 1, drag: 0, c: 0xffffff, spin: Math.random() * 12 - 6, rot: Math.random() * 6, ...o });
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
      p.set(b.x, b.y, b.z);
      const mesh = this.meshes[b.k];
      const i = n[b.k]++;
      if (b.k === 0) {
        b.rot += b.spin * dt;
        q.setFromEuler(_e.set(b.rot, b.rot * 0.7, b.rot * 1.3));
        const z = b.s * (u > 0.7 ? (1 - u) / 0.3 : 1);
        s.set(z, z, z);
        C.set(b.c);
      } else if (b.k === 1) {
        // 火星：长边顺着速度，面朝镜头
        const sp = Math.hypot(b.vx, b.vy, b.vz);
        _x.set(b.vx, b.vy, b.vz).normalize();
        _z.copy(cam).sub(p).normalize();
        _y.crossVectors(_z, _x).normalize();
        _z.crossVectors(_x, _y);
        m.makeBasis(_x, _y, _z);
        q.setFromRotationMatrix(m);
        const w = b.s * (1 - u);
        s.set(Math.max(w, sp * 0.045 * (1 - u * 0.6)), w, w);
        C.set(b.c).multiplyScalar(1.6 * (1 - u * u));
      } else {
        b.rot += b.spin * 0.12 * dt;
        q.setFromEuler(_e.set(b.rot, b.rot * 1.7, b.rot * 0.6));
        const z = b.s * (1 + b.grow * (1 - (1 - u) ** 2));
        s.set(z, z * 0.8, z);
        C.set(b.c);
        this.alpha.array[i] = b.a * (u < 0.12 ? u / 0.12 : (1 - (u - 0.12) / 0.88) ** 1.4);
      }
      mesh.setMatrixAt(i, m.compose(p, q, s));
      mesh.instanceColor.setXYZ(i, C.r, C.g, C.b);
    }
    this.list = keep;
    this.meshes.forEach((mesh, k) => {
      mesh.count = n[k];
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    });
    this.alpha.needsUpdate = true;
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
const slashMat = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  uniforms: { uT: { value: 0 }, uColor: { value: new THREE.Color(1, 1, 1) }, uPower: { value: 1.6 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `varying vec2 vUv; uniform float uT; uniform vec3 uColor; uniform float uPower;
    void main() {
      float head = smoothstep(0.0, 0.42, uT) * 1.25, tail = smoothstep(0.25, 1.0, uT) * 1.2;
      float a = (1.0 - smoothstep(head - 0.08, head, vUv.x)) * smoothstep(tail - 0.25, tail + 0.1, vUv.x);
      float y = clamp(vUv.y, 0.0, 1.0);
      a *= y * sqrt(y) * (0.65 + 0.35 * step(0.82, y)) * (1.0 - uT * 0.5);
      gl_FragColor = vec4(uColor * uPower, clamp(a, 0.0, 1.0));
      #include <colorspace_fragment>
    }`,
});

/** 一刀划过：两头尖、中间鼓的一道光。 */
function cutGeo() {
  const g = new THREE.BufferGeometry();
  const n = 12, pos = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n * 2 - 1, w = (1 - Math.abs(u) ** 1.6) * 0.5;
    pos.push(u, w, 0, u, -w, 0);
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export class Fx {
  constructor(stage, clock) {
    this.stage = stage;
    this.clock = clock;
    this.root = new THREE.Group();
    stage.board.add(this.root);
    this.bits = new Bits();
    for (const m of this.bits.meshes) this.root.add(m);
    this.soft = dot();
    this.pools = new Map();
    this.live = new Set(); // 正在场上的
    this.geo = { arc: arcGeo(), wide: arcGeo(1, 0.42, -2.6, 2.6, 40), cut: cutGeo(), ring: new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2), disc: new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), ball: new THREE.IcosahedronGeometry(1, 1), plane: new THREE.PlaneGeometry(1, 1) };
    this.nums = new Map();
    this.light = new THREE.PointLight(0xffa050, 0, 9, 1.6);
    this.light.position.y = 1.4;
    this.root.add(this.light);
  }
  update(dt) {
    _cam.copy(this.stage.camera.position);
    this.stage.board.worldToLocal(_cam);
    this.bits.update(dt, _cam);
    if (this.light.intensity > 0.01) this.light.intensity *= Math.exp(-dt * 9);
    else this.light.intensity = 0;
  }
  /** 开场前把各种特效真画一帧（draw），着色器先编译好，第一次放的时候不卡。画完当场收走，玩家看不见。 */
  warm(draw) {
    const clock = this.clock;
    const still = () => new Promise(() => {}); // 停在半路，等着被收走
    this.clock = { run: (sec, fn) => { fn?.(0.4); return still(); }, wait: still };
    const at = V(), to = V(1, 0, 0);
    this.slash(at, 0);
    this.slash(at, 0, { wide: true });
    this.cut(at, 0);
    this.boom(at);
    this.bolt(at);
    this.shoot(at, to);
    this.lob(at, to);
    this.pop(at, '一');
    this.clock = clock;
    this.update(0);
    draw();
    this.clear();
    this.stage.trauma = 0;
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
    this.light.intensity = 0;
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
    const m = this.take(key, () => { const o = new THREE.Mesh(this.geo[key], slashMat()); o.renderOrder = 8; o.rotation.order = 'YXZ'; return o; });
    m.position.set(at.x, y, at.z);
    m.rotation.set(tilt, yaw, 0);
    m.scale.set(r, 1, flip ? -r : r);
    const u = m.material.uniforms;
    u.uColor.value.set(color);
    u.uPower.value = power;
    await this.clock.run(sec, (t) => { u.uT.value = t; });
    this.give(key, m);
  }

  /** 穿身而过的一刀：贴着敌人身上一条细亮线，先亮后收。 */
  async cut(at, yaw, { len = 1.5, color = 0xffffff, w = 0.13, sec = 0.2, y = 1.05, tilt = 0.25 } = {}) {
    const m = this.take('cut', () => { const o = new THREE.Mesh(this.geo.cut, basic(0xffffff, { toneMapped: false })); o.renderOrder = 9; o.rotation.order = 'YXZ'; return o; });
    m.position.set(at.x, y, at.z);
    m.rotation.set(-0.7, yaw, tilt);
    m.material.color.set(color).multiplyScalar(2.2);
    await this.clock.run(sec, (t) => {
      const k = t < 0.25 ? t / 0.25 : 1;
      m.scale.set(len * (0.35 + 0.65 * k), w * (1 - t) ** 0.8 + 0.002, 1);
      m.material.opacity = 1 - t * t;
    });
    this.give('cut', m);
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

  /** 倒下：衣料的碎片加一口墨。 */
  burst(at, colors, dir, k = 1) {
    this.chips(at, { n: Math.round(9 * k), color: colors, dir, speed: 3.6 + k, up: 3.2 });
    this.puff(at, { n: 5, color: 0x3a3433, s: 0.13 * k, speed: 1.9, y: 0.9, a: 0.6, life: 0.5, grow: 1.5, up: 0.6 });
  }

  async boom(at, k = 1) {
    this.flash(at, 0xff9a3c, 60 * k);
    this.stage.shake(0.42 * k);
    this.sparks(at, { n: 22, color: 0xffb04a, speed: 9, life: 0.5, s: 0.07, y: 0.6, up: 4 });
    this.puff(at, { n: 13, color: 0x574c47, s: 0.3 * k, speed: 3.2, a: 0.75, life: 1.0, grow: 1.8, y: 0.4, up: 2 });
    this.chips(at, { n: 9, color: [0x3b3431, 0x7a5a44], speed: 5, up: 5, y: 0.4 });
    this.ring(at, { r: 2.5 * k, color: 0xffd08a, sec: 0.42, a: 0.8 });
    const m = this.take('ball', () => { const o = new THREE.Mesh(this.geo.ball, basic(0xffffff, { side: THREE.FrontSide, toneMapped: false })); o.renderOrder = 8; return o; });
    m.position.set(at.x, 0.5, at.z);
    await this.clock.run(0.24, (t) => {
      m.scale.setScalar((0.35 + 1.15 * (1 - (1 - t) ** 3)) * k);
      m.material.color.setRGB(3.2 - t * 1.6, 2.0 - t * 1.5, 0.9 - t * 0.8);
      m.material.opacity = 1 - t ** 1.6;
    });
    this.give('ball', m);
  }

  /** 一道雷劈下来。 */
  async bolt(at, color = 0xbfe4ff) {
    this.flash(at, color, 80);
    this.stage.shake(0.3);
    this.sparks(at, { n: 14, color, speed: 7, y: 0.5, life: 0.35 });
    this.ring(at, { r: 1.5, color, sec: 0.35 });
    const g = new THREE.BufferGeometry();
    const pos = [];
    let x = (Math.random() - 0.5) * 1.6, z = (Math.random() - 0.5) * 0.8;
    const N = 9;
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      pts.push(V(at.x + x * (1 - u), 7.5 * (1 - u) + 0.2, at.z + z * (1 - u)));
      x += (Math.random() - 0.5) * 1.7;
      z += (Math.random() - 0.5) * 0.7;
    }
    const w = 0.09;
    for (let i = 0; i < N; i++) {
      const a = pts[i], b = pts[i + 1], k0 = w * (1.3 - i / N), k1 = w * (1.3 - (i + 1) / N);
      pos.push(a.x - k0, a.y, a.z, a.x + k0, a.y, a.z, b.x + k1, b.y, b.z, a.x - k0, a.y, a.z, b.x + k1, b.y, b.z, b.x - k1, b.y, b.z);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.Mesh(g, basic(0xffffff, { toneMapped: false }));
    m.material.color.set(color).multiplyScalar(3);
    m.renderOrder = 9;
    this.root.add(m);
    this.live.add(m);
    await this.clock.run(0.26, (t) => { m.material.opacity = (t < 0.35 ? 1 : 1 - (t - 0.35) / 0.65) * (Math.floor(t * 9) % 3 === 1 ? 0.35 : 1); });
    this.root.remove(m);
    this.live.delete(m);
    g.dispose();
    m.material.dispose();
  }

  /** 剑气：一弯月牙贴地飞过去。 */
  async wave(from, to, color = 0xdff6f4) {
    const d = V(to.x - from.x, 0, to.z - from.z);
    const len = d.length();
    const yaw = Math.atan2(-d.z, d.x);
    const m = this.take('arc', () => { const o = new THREE.Mesh(this.geo.arc, slashMat()); o.renderOrder = 8; o.rotation.order = 'YXZ'; return o; });
    m.rotation.set(0, yaw, 0);
    m.scale.setScalar(0.75);
    m.material.uniforms.uColor.value.set(color);
    m.material.uniforms.uPower.value = 1.8;
    m.material.uniforms.uT.value = 0.42;
    await this.clock.run(Math.max(0.1, len / 17), (t) => m.position.set(from.x + d.x * t - (d.x / len) * 0.5, 0.75, from.z + d.z * t - (d.z / len) * 0.5));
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
  /** 蹦出来的数字：先砸大再弹回，往上飘着淡掉。k 大小。 */
  async pop(at, text, { k = 1, y = 1.9, rise = 0.55, sec = 0.75, ...style } = {}) {
    const g = this.glyph(text, style);
    const s = this.take('num', () => { const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: g.t, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false })); o.renderOrder = 20; return o; });
    s.material.map = g.t;
    const h = 0.66 * k, w = (h * g.w) / g.h;
    const dx = (Math.random() - 0.5) * 0.24;
    await this.clock.run(sec, (t) => {
      const p = t < 0.16 ? 0.4 + (t / 0.16) * 1.0 : t < 0.32 ? 1.4 - ((t - 0.16) / 0.16) * 0.4 : 1;
      s.scale.set(w * p, h * p, 1);
      s.position.set(at.x + dx * t, y + rise * (1 - (1 - t) ** 3), at.z);
      s.material.opacity = clamp01((1 - t) / 0.35);
    });
    this.give('num', s);
  }
}
