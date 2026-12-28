// 不打架的时候：首页三个人站成一排，客栈生着火，掌柜、郎中、乞丐站在你对面。用的是同一个台子、同一批人。
import { THREE, mulberry, solid, matte, weld, block, boulder, jitter, free } from './mat.js';
import { buildGround } from './ground.js';
import { grass } from './trees.js';
import { flame, halo } from './vista.js';
import { nightOf } from './scenes.js';
import { Actor, flagMesh } from './actor.js';
import { board } from '../game/hex.js';
import { SHEATH } from './poses.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

const VC = () => matte(0xffffff, { vc: true });
const cyl = (r0, r1, h, n = 8) => new THREE.CylinderGeometry(r1, r0, h, n);

/** 小物件。返回一个每帧调的函数（要动的才有）。 */
const PROPS = {
  fire(g, { fx, stage }) {
    const rng = mulberry(5), p = [];
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283 + rng() * 0.2; p.push([boulder(rng, 1, 0.8, 1), 0x7f746d, { at: [Math.cos(a) * 0.46, -0.02, Math.sin(a) * 0.46], scale: 0.13 + rng() * 0.06, rot: [0, rng() * 6, 0], kind: 'rock' }]); }
    // 柴搭成一个尖锥
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + 0.3; p.push([cyl(0.055, 0.04, 0.78, 6).rotateX(0.95).rotateY(-a + Math.PI / 2), 0x4a3428, { at: [Math.cos(a) * 0.17, 0.2, Math.sin(a) * 0.17], kind: 'bark' }]); }
    p.push([cyl(0.3, 0.3, 0.05, 10), 0x1c1614, { at: [0, 0.01, 0], kind: 'soil' }]);
    g.add(solid(weld(p), VC()));
    const coals = [];
    for (let i = 0; i < 9; i++) coals.push([boulder(rng, 1, 0.7, 1), 0xff5a1c, { at: [(rng() - 0.5) * 0.36, 0.03, (rng() - 0.5) * 0.36], scale: 0.055 }]);
    g.add(solid(weld(coals, { kind: 'plain' }), matte(0xffffff, { vc: true, glow: 0xffffff, power: 2.6 }), { cast: false }));
    const f = flame({ w: 0.86, h: 1.25 });
    f.position.y = 0.06;
    const a = halo(0xff8a3a, 5.2, 0.42);
    a.position.y = 0.6;
    g.add(f, a);
    const l = stage.light(0, g, [0, 0.95, 0.1], { color: 0xff8c3c, power: 20, far: 11 });
    return (dt, t) => {
      const k = 1 + Math.sin(t * 13) * 0.07 + Math.sin(t * 7.3 + 1) * 0.1 + Math.sin(t * 23) * 0.04;
      l.intensity = 20 * k;
      l.position.x = Math.sin(t * 9) * 0.05;
      a.material.opacity = 0.42 * k;
      if (Math.random() < dt * 9) fx.bits.add({ k: 1, x: g.position.x + (Math.random() - 0.5) * 0.3, y: 0.5, z: g.position.z + (Math.random() - 0.5) * 0.3, vx: (Math.random() - 0.5) * 0.7, vy: 1.6 + Math.random() * 1.6, vz: (Math.random() - 0.5) * 0.7, g: -0.5, drag: 0.6, s: 0.022, life: 1.5, c: 0xffa850 });
    };
  },
  stall(g, { stage }) {
    const w = 0x7a5341, r = 0x9c3a2e, c = 0xe3d3b0, W = { kind: 'wood' };
    const p = [[block(2.6, 0.12, 1.0, 0.02), w, { at: [0, 0.92, 0], ...W }], [block(2.5, 0.8, 0.08, 0.02), 0x5f3f32, { at: [0, 0.48, 0.44], ...W }]];
    for (let i = 0; i < 6; i++) p.push([block(0.03, 0.8, 0.1, 0.01), 0x4a3026, { at: [-1.05 + i * 0.42, 0.48, 0.45], ...W }]);
    for (const x of [-1.2, 1.2]) for (const z of [-0.42, 0.42]) p.push([block(0.1, 2.5, 0.1, 0.02), w, { at: [x, 1.25, z], ...W }]);
    p.push([block(2.7, 0.09, 0.09, 0.02), w, { at: [0, 2.42, 0.42], ...W }]);
    for (let i = 0; i < 7; i++) { p.push([block(0.42, 0.05, 1.5, 0.01), i % 2 ? c : r, { at: [-1.26 + i * 0.42, 2.58, 0.1], rot: [0.28, 0, 0], kind: 'cloth' }], [block(0.4, 0.22, 0.03, 0.01), i % 2 ? c : r, { at: [-1.26 + i * 0.42, 2.27, 0.83], kind: 'cloth' }]); }
    // 酒坛、书、刀、灯笼
    for (const [x, z, k, q] of [[-0.95, 0.05, 1, 0x9a5b3a], [-0.6, -0.12, 0.8, 0x7d4630]]) p.push([cyl(0.13 * k, 0.19 * k, 0.2 * k), q, { at: [x, 0.98 + 0.1 * k, z], kind: 'glaze' }], [cyl(0.19 * k, 0.12 * k, 0.16 * k), q, { at: [x, 0.98 + 0.28 * k, z], kind: 'glaze' }], [cyl(0.14 * k, 0.13 * k, 0.07 * k), r, { at: [x, 0.98 + 0.39 * k, z], kind: 'cloth' }]);
    p.push([block(0.46, 0.09, 0.34, 0.015), 0x3f5f6a, { at: [-0.05, 1.025, 0.1], kind: 'cloth' }], [block(0.42, 0.08, 0.3, 0.015), 0xb08a4a, { at: [-0.04, 1.11, 0.1], rot: [0, 0.22, 0], kind: 'cloth' }]);
    p.push([block(0.86, 0.035, 0.07, 0.01), 0xd8dce2, { at: [0.72, 1.0, 0.16], rot: [0, 0.14, 0], kind: 'steel' }], [block(0.24, 0.05, 0.06, 0.012), 0x3a2a24, { at: [0.2, 1.0, 0.24], rot: [0, 0.14, 0], kind: 'leather' }], [block(0.05, 0.07, 0.15, 0.012), 0xd8ae5c, { at: [0.32, 1.0, 0.22], rot: [0, 0.14, 0], kind: 'gold' }]);
    p.push([new THREE.IcosahedronGeometry(0.13, 1), 0x5f8a6a, { at: [0.95, 1.1, -0.18], kind: 'glaze' }], [cyl(0.05, 0.08, 0.05), 0x3a2a24, { at: [0.95, 0.99, -0.18], ...W }]);
    g.add(solid(weld(p, { sink: 0.7 }), VC()));
    for (const x of [-1.0, 1.0]) {
      g.add(solid(weld([[new THREE.IcosahedronGeometry(0.15, 1).scale(1, 0.9, 1), 0xd8280f, { at: [x, 1.98, 0.72] }]], { kind: 'plain' }), matte(0xffffff, { vc: true, glow: 0xffffff, power: 1.5 }), { cast: false }));
      const a = halo(0xff7a3a, 1.5, 0.3);
      a.position.set(x, 1.98, 0.74);
      g.add(a);
    }
    stage.light(0, g, [0, 1.8, 0.5], { power: 7, far: 5 });
  },
  altar(g, { stage }) {
    const p = [[block(1.5, 0.9, 0.7, 0.03), 0x7a3528, { at: [0, 0.45, 0], kind: 'lacquer' }], [block(1.7, 0.1, 0.85, 0.02), 0xc79a45, { at: [0, 0.94, 0], kind: 'gold' }], [block(1.2, 0.5, 0.04, 0.01), 0xb8862f, { at: [0, 0.5, 0.35], kind: 'cloth' }], [cyl(0.11, 0.13, 0.42, 9), 0x8a6a3a, { at: [-0.38, 1.2, 0], kind: 'wood' }]];
    // 香炉
    p.push([cyl(0.14, 0.21, 0.16, 9), 0x8a7a5a, { at: [0.3, 1.13, 0], kind: 'gold' }], [cyl(0.22, 0.22, 0.03, 9), 0x8a7a5a, { at: [0.3, 1.22, 0], kind: 'gold' }], [cyl(0.19, 0.19, 0.02, 9), 0x5a5048, { at: [0.3, 1.235, 0], kind: 'soil' }]);
    for (let i = 0; i < 7; i++) p.push([block(0.028, 0.42, 0.03, 0.005), 0xd9c08a, { at: [-0.44 + (i % 3) * 0.055, 1.44, -0.05 + Math.floor(i / 3) * 0.05], rot: [(i - 3) * 0.05, 0, (i - 3) * 0.08], kind: 'wood' }]);
    for (let i = 0; i < 3; i++) p.push([cyl(0.01, 0.01, 0.4, 4), 0x9c3a2e, { at: [0.24 + i * 0.06, 1.4, 0], kind: 'plain' }]);
    for (const s of [-1, 1]) p.push([cyl(0.06, 0.05, 0.05), 0xc79a45, { at: [s * 0.68, 1.01, 0], kind: 'gold' }], [cyl(0.03, 0.03, 0.2, 7), 0xc23a2c, { at: [s * 0.68, 1.12, 0], kind: 'plain' }]);
    g.add(solid(weld(p, { sink: 0.7 }), VC()));
    for (const s of [-1, 1]) { const f = flame({ w: 0.09, h: 0.2, power: 3 }), a = halo(0xffa850, 1.1, 0.4); f.position.set(s * 0.68, 1.21, 0); a.position.set(s * 0.68, 1.28, 0); g.add(f, a); }
    stage.light(0, g, [0, 1.5, 0.5], { power: 6, far: 4 });
  },
  cliffwall(g) {
    const rng = mulberry(4), p = [];
    for (let i = 0; i < 11; i++) p.push([boulder(rng, 1, 1.5 + rng() * 0.9, 0.75), jitter(rng, 0x8a7f78, 0.03), { at: [-2.7 + i * 0.54, -0.1, (rng() - 0.5) * 0.35 - Math.abs(i - 5) * 0.05], scale: 1.05, rot: [0, (rng() - 0.5) * 0.7, 0], kind: 'rock' }]);
    g.add(solid(weld(p, { sink: 0.6 }), VC()));
    // 剑痕：几道斜着劈进去的亮口子
    const cut = [], deep = [];
    for (const [x, y, l, a] of [[0.1, 1.45, 2.3, 0.72], [0.62, 1.15, 1.35, 0.6], [-0.55, 1.25, 1.1, -0.5]]) {
      deep.push([new THREE.OctahedronGeometry(1, 0), 0x2a2422, { at: [x, y, 0.84], rot: [0.06, 0, a], scale: [0.075, l / 2, 0.06] }]);
      cut.push([new THREE.OctahedronGeometry(1, 0), 0xbfeaff, { at: [x, y, 0.88], rot: [0.06, 0, a], scale: [0.02, l * 0.46, 0.05] }]);
    }
    g.add(solid(weld(deep, { kind: 'plain' }), VC()));
    g.add(solid(weld(cut, { kind: 'plain' }), matte(0xffffff, { vc: true, glow: 0xffffff, power: 1.1 }), { cast: false }));
    const a = halo(0x9fe0ff, 3.2, 0.16);
    a.position.set(0.1, 1.4, 1.0);
    g.add(a);
  },
  grave(g) {
    const rng = mulberry(9);
    const p = [[boulder(rng, 1.25, 0.9, 1.0), 0x6b5b45, { at: [0, 0, -0.5], kind: 'soil' }], [block(0.8, 1.15, 0.2, 0.05), 0x8f8781, { at: [0, 0.57, 0.35], rot: [-0.05, 0, 0.03] }], [block(1.0, 0.14, 0.4, 0.04), 0x837a74, { at: [0, 0.05, 0.36] }]];
    // 插在土里的一把旧剑，系着红布
    p.push([block(0.07, 1.0, 0.02, 0.008), 0xc8ccd2, { at: [0.72, 0.5, 0.5], rot: [0.1, 0, -0.2], kind: 'iron' }], [block(0.32, 0.06, 0.08, 0.01), 0xb8924a, { at: [0.82, 1.0, 0.55], rot: [0.1, 0, -0.2], kind: 'gold' }], [block(0.05, 0.27, 0.05, 0.01), 0x4a3326, { at: [0.853, 1.16, 0.566], rot: [0.1, 0, -0.2], kind: 'leather' }], [block(0.13, 0.36, 0.015, 0.005), 0xa8322a, { at: [0.95, 0.94, 0.58], rot: [0.1, 0.2, 0.25], kind: 'cloth' }]);
    g.add(solid(weld(p, { sink: 0.65 }), VC()));
    g.add(grass(rng, Array.from({ length: 12 }, () => { const a = rng() * 6.283; return [Math.cos(a) * (1.1 + rng() * 0.3), -0.04, -0.4 + Math.sin(a) * (0.9 + rng() * 0.3), 1.3 + rng()]; }), 0x7f8a48));
  },
  table(g) {
    const p = [[cyl(0.75, 0.75, 0.09, 12), 0x7a5341, { at: [0, 0.78, 0], kind: 'wood' }], [cyl(0.24, 0.1, 0.76, 8), 0x5f3f32, { at: [0, 0.38, 0], kind: 'wood' }], [cyl(0.4, 0.36, 0.06, 8), 0x5f3f32, { at: [0, 0.03, 0], kind: 'wood' }], [cyl(0.12, 0.2, 0.13, 10), 0xe9dcc4, { at: [0, 0.89, 0], kind: 'glaze' }]];
    for (const [x, z, a] of [[0.05, 0.03, 0.4], [-0.06, -0.02, 1.1]]) p.push([block(0.08, 0.08, 0.08, 0.012), 0xf4efe2, { at: [x, 0.98, z], rot: [0.3, a, 0.2], kind: 'bone' }]);
    for (let i = 0; i < 9; i++) p.push([cyl(0.05, 0.05, 0.02, 9), 0xd2a84c, { at: [0.42 + (i % 3) * 0.085 - 0.04, 0.835 + Math.floor(i / 3) * 0.021, 0.2 - (i % 2) * 0.05], kind: 'gold' }]);
    p.push([cyl(0.045, 0.06, 0.14, 8), 0x3f6a70, { at: [-0.45, 0.89, 0.15], kind: 'glaze' }]);
    g.add(solid(weld(p, { sink: 0.7 }), VC()));
  },
  cart(g) {
    const w = 0x7a5341, d = 0x5f3f32, p = [[block(1.6, 0.1, 0.92, 0.02), w, { at: [0, 0.6, 0], kind: 'wood' }]];
    for (const s of [-1, 1]) {
      p.push([cyl(0.4, 0.4, 0.09, 16).rotateX(Math.PI / 2), d, { at: [0.12, 0.42, s * 0.54], kind: 'wood' }], [cyl(0.3, 0.3, 0.1, 16).rotateX(Math.PI / 2), 0x8a6248, { at: [0.12, 0.42, s * 0.545], kind: 'wood' }], [cyl(0.09, 0.09, 0.16, 8).rotateX(Math.PI / 2), 0x3a2a24, { at: [0.12, 0.42, s * 0.55], kind: 'iron' }]);
      p.push([block(1.0, 0.07, 0.07, 0.015), d, { at: [-1.2, 0.52, s * 0.32], rot: [0, 0, 0.1], kind: 'wood' }]);
    }
    for (const [x, y, k] of [[0.3, 0.9, 1], [-0.42, 0.83, 0.78], [0.2, 1.27, 0.66]]) {
      p.push([block(0.7 * k, 0.5 * k, 0.62 * k, 0.03), 0x7a3528, { at: [x, y, 0], kind: 'lacquer' }], [block(0.72 * k, 0.09 * k, 0.64 * k, 0.02), 0x63281e, { at: [x, y + 0.2 * k, 0], kind: 'lacquer' }]);
      for (const q of [-0.2, 0.2]) p.push([block(0.06 * k, 0.52 * k, 0.65 * k, 0.01), 0xc79a45, { at: [x + q * k, y, 0], kind: 'gold' }]);
      p.push([block(0.12 * k, 0.12 * k, 0.03, 0.01), 0xe6b54c, { at: [x, y + 0.08 * k, 0.33 * k], kind: 'gold' }]);
    }
    g.add(solid(weld(p, { sink: 0.7 }), VC()));
    const f = flagMesh();
    f.position.set(0.72, 0.55, -0.3);
    g.add(f);
    return (dt, t) => { f.userData.cloth.rotation.y = Math.sin(t * 2.1) * 0.22 + Math.sin(t * 5.3) * 0.07; };
  },
};

export class Vignette {
  constructor(view) {
    this.view = view;
    this.stage = view.stage;
    this.actors = [];
    this.ticks = [];
    this.stage.updates.add((dt, real) => { for (const a of this.actors) a.update(dt, real); for (const f of this.ticks) f(dt, this.stage.time); });
  }
  clear() {
    for (const a of this.actors) a.dispose();
    this.actors = [];
    this.ticks = [];
    if (this.set) { this.view.env?.relight(); free(this.set); }
    this.set = null;
    this.stage.cine = null;
    if (this.dark) this.stage.setMood(this.view.env.mood, this.view.scene);
    this.dark = false;
  }
  /** 铺一块地，人和东西往上放。 */
  floor(scene) {
    this.view.clear();
    this.clear();
    this.view.s = null;
    this.view.setScene(scene);
    const B = board(8, 5);
    const g = (this.set = new THREE.Group());
    const G = buildGround(B, new Array(B.n).fill(0), this.view.env.pal, 21, this.view.env.cliff ? (x, z) => (this.stage.portrait ? -x : z) < -(this.stage.half[1] + this.view.env.cliff) : null);
    if (G.tufts.length) G.group.add(grass(mulberry(5), G.tufts, this.view.env.pal.grass));
    g.add(G.group);
    this.stage.board.add(g);
    this.view.B = B;
    return g;
  }
  put(type, x, z, yaw = 0) {
    const a = new Actor(this.view, type);
    if (a.badge) { a.badge.s.visible = false; a.badge = null; }
    a.at(x, z).face(yaw, true);
    a.anim?.calm(true, 0);
    this.stage.board.add(a.root);
    this.actors.push(a);
    return a;
  }
  prop(name, x, z, yaw = 0, k = 1) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = yaw;
    g.scale.setScalar(k);
    this.set.add(g);
    const f = PROPS[name](g, this.view);
    if (f) this.ticks.push(f);
    return g;
  }
  /** 棋盘横竖会转 90°：这里给的 x、z、yaw 都是“镜头看过去”的，换算回棋盘自己的坐标。 */
  to(x, z, yaw) { return this.stage.portrait ? [-z, x, yaw - Math.PI / 2] : [x, z, yaw]; }

  /** 首页：三个人。shut：还没请出山的，只看得见一个影子。 */
  title(pick, shut = []) {
    this.floor('yard');
    this.kind = 'title';
    const spots = this.stage.portrait ? [[-1.75, 0.1], [0, 1.0], [1.75, 0.1]] : [[-2.3, 0.2], [0, 0.9], [2.3, 0.2]];
    this.heroes = {};
    ['wolf', 'tiger', 'fox'].forEach((k, i) => {
      const a = this.put(k, ...this.to(spots[i][0], spots[i][1], -Math.PI / 2 + (1 - i) * 0.42));
      a.hero = true;
      a.id = k;
      if (shut.includes(k)) a.fig.setFlash(0.86, 0x1d1719);
      this.heroes[k] = a;
    });
    this.frameTitle();
    if (pick) this.choose(pick, true);
  }
  /** 三个人都要露出来：横屏时右下角那张牌占掉的地方不站人，竖屏时脚要在牌子上面。 */
  frameTitle() {
    const S = this.stage, fov = 34, T = Math.tan((fov * Math.PI) / 360), wide = S.w / S.h;
    if (S.portrait) {
      const dist = Math.min(20.5, Math.max(14, 2.85 / (T * wide)));
      S.cine = { target: V(0, Math.min(2.6, 2 * T * dist * (0.48 - 205 / S.h)), 0.2), dist, pitch: 4, yaw: 0, fov, sway: 1.6 };
      return;
    }
    const free = 0.95 - (2 * (S.h < 480 ? 262 : 300 + S.w * 0.06)) / S.w; // 牌子左边沿在画面上的横坐标（-1～1）
    const dist = Math.max(11.6, 5.7 / (free + 0.84) / (T * wide));
    S.cine = { target: V(Math.max(1.35, 2.75 - free * dist * T * wide), 2.1, 0.2), dist, pitch: 2.5, yaw: 4, fov, sway: 1.8 };
  }
  choose(k, quiet = false) {
    for (const [id, a] of Object.entries(this.heroes)) {
      const on = id === k;
      a.ring(on ? 0x8fe6de : null);
      a.anim.calm(!on);
      if (on && !quiet) { a.anim.play({ tiger: 'slash', wolf: 'sweep', fox: 'snap' }[k], { fade: 0.1, speed: 0.9 }); const s = { tiger: 1.7, wolf: 2.3, fox: 1.4 }[k]; if (k !== 'fox') this.view.fx.slash(a.pos, a.wantYaw, { r: s, sec: 0.34 }); }
    }
  }

  /** 客栈、商铺、奇遇。side：界面占哪边，镜头往另一边让。 */
  scene(kind, scene, hero) {
    this.floor(scene);
    this.kind = kind;
    const S = {
      rest: { npc: null, props: [['fire', 0.6, 0.35, 0]], me: [-1.0, 0.2, 0.2], sit: true },
      shop: { npc: ['shopman', 1.7, -1.1, -Math.PI / 2 - 0.2], props: [['stall', 1.7, -0.2, 0]], me: [-0.9, 0.9, 0.5] },
      qian: { npc: ['monk', 1.9, -0.5, Math.PI + 0.5], props: [['altar', 0.7, -1.0, 0]], me: [-0.7, 0.7, 0.4] },
      bei: { npc: null, props: [['cliffwall', 0.9, -1.8, 0]], me: [-0.2, 0.7, 1.2] },
      gai: { npc: ['beggar', 1.3, 0.1, Math.PI + 0.3], props: [], me: [-0.9, 0.5, 0.2] },
      du: { npc: ['dealer', 1.7, -0.3, Math.PI + 0.2], props: [['table', 0.45, 0.1, 0]], me: [-0.95, 0.5, 0.2] },
      zhong: { npc: null, props: [['grave', 1.1, -0.5, -0.3]], me: [-0.6, 0.7, 0.5] },
      yao: { npc: ['yi', 1.2, 0.0, Math.PI + 0.3], props: [], me: [-0.9, 0.5, 0.2] },
      biao: { npc: ['qiang', 0.75, 0.7, Math.PI + 0.35], props: [['cart', 1.55, -0.75, 0.35]], me: [-1.05, 0.6, 0.2] },
    }[kind];
    if ((this.dark = kind === 'rest')) this.stage.setMood(nightOf(this.view.env.mood), scene + '夜');
    const me = this.put(hero, ...this.to(...S.me));
    me.hero = true;
    this.me = me;
    if (S.sit) me.anim.hold({ hips: [0, -0.46, 0], lean: 4, bend: 6, head: [0, 14], turn: 0, rf: [0.42, 0, 0.18], lf: [0.4, 0, -0.18], rh: [0.3, 0.62, 0.3], wdir: [0.2, -0.9, 0.35], lh: [0.3, 0.62, -0.3], grip: 0.3 }, 0);
    if (S.npc) this.npc = this.put(S.npc[0], ...this.to(S.npc[1], S.npc[2], S.npc[3]));
    for (const [n, x, z, y] of S.props) { const [a, b, c] = this.to(x, z, y); this.prop(n, a, b, c); }
    this.frameScene();
  }
  frameScene() {
    const p = this.stage.portrait;
    const low = { shop: -1.15, rest: -1.75 }[this.kind] ?? 0.4; // 这两页的面板高，人往上挪
    this.stage.cine = p ? { target: V(this.kind === 'shop' ? 0.75 : 0.35, low, 0.1), dist: 15.5, pitch: 10, yaw: -5, fov: 36, sway: 1.4 } : { target: V(2.45, 1.5, 0), dist: 10.8, pitch: 8, yaw: -7, fov: 34, sway: 1.6 };
  }
  relayout() {
    if (!this.set) return;
    if (this.kind === 'title') this.frameTitle();
    else if (this.kind) this.frameScene();
  }
  /** 输赢：主角站在正中。 */
  finale(scene, hero, win) {
    this.floor(scene);
    this.kind = 'end';
    const a = this.put(hero, ...this.to(0, 0.3, -Math.PI / 2 + 0.35));
    a.hero = true;
    this.me = a;
    if (win) a.anim.hold(SHEATH[a.fig.style], 0);
    else a.anim.play('yield', { startAt: 0.6 });
    this.frameScene();
  }
}
