// 不打架的时候：首页三个人站成一排，客栈生着火，掌柜、郎中、乞丐站在你对面。用的是同一个台子、同一批人。
import { THREE, mulberry, solid, matte, weld, block, boulder } from './mat.js';
import { buildGround } from './ground.js';
import { grass, leafGeo } from './props.js';
import { Actor } from './actor.js';
import { board } from '../game/hex.js';
import { SHEATH } from './poses.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** 小物件。 */
const PROPS = {
  fire(g, fx) {
    const p = [];
    for (let i = 0; i < 7; i++) p.push([boulder(mulberry(i + 1), 0.16, 0.14, 0.16), 0x7f746d, { at: [Math.cos((i / 7) * 6.28) * 0.42, 0, Math.sin((i / 7) * 6.28) * 0.42] }]);
    for (let i = 0; i < 4; i++) p.push([new THREE.CylinderGeometry(0.05, 0.05, 0.7, 5).rotateZ(1.2), 0x4a3428, { at: [0, 0.12, 0], rot: [0, (i / 4) * 3.14, 0] }]);
    g.add(solid(weld(p), matte(0xffffff, { vc: true })));
    const l = new THREE.PointLight(0xff9a4a, 26, 9, 1.6);
    l.position.set(0, 0.9, 0);
    g.add(l);
    return (dt, t) => {
      l.intensity = 24 + Math.sin(t * 13) * 3 + Math.sin(t * 7.3) * 4;
      if (Math.random() < dt * 26) fx.bits.add({ k: 2, x: g.position.x + (Math.random() - 0.5) * 0.3, y: 0.22, z: g.position.z + (Math.random() - 0.5) * 0.3, vy: 1.5 + Math.random(), g: -0.6, s: 0.17, grow: -0.75, a: 0.95, life: 0.6, c: Math.random() < 0.5 ? 0xffb347 : 0xff7a2a });
      if (Math.random() < dt * 5) fx.bits.add({ k: 1, x: g.position.x, y: 0.5, z: g.position.z, vx: (Math.random() - 0.5) * 1.2, vy: 2.4, vz: (Math.random() - 0.5) * 1.2, g: -0.5, s: 0.035, life: 1, c: 0xffc070 });
    };
  },
  stall(g) {
    const w = 0x7a5341, r = 0x9c3a2e, c = 0xe3d3b0;
    const p = [[block(2.6, 0.12, 1.0, 0.02), w, { at: [0, 0.92, 0] }], [block(2.5, 0.8, 0.08, 0.02), 0x5f3f32, { at: [0, 0.48, 0.44] }]];
    for (const x of [-1.2, 1.2]) for (const z of [-0.42, 0.42]) p.push([block(0.1, 2.5, 0.1, 0.02), w, { at: [x, 1.25, z] }]);
    for (let i = 0; i < 7; i++) p.push([block(0.42, 0.05, 1.5, 0.01), i % 2 ? c : r, { at: [-1.26 + i * 0.42, 2.52, 0.1], rot: [0.28, 0, 0] }]);
    p.push([new THREE.CylinderGeometry(0.16, 0.2, 0.34, 8), 0x9a5b3a, { at: [-0.8, 1.15, 0] }], [new THREE.CylinderGeometry(0.17, 0.17, 0.08, 8), r, { at: [-0.8, 1.34, 0] }]);
    p.push([new THREE.CylinderGeometry(0.14, 0.18, 0.28, 8), 0x7d4630, { at: [-0.42, 1.12, 0.1] }], [block(0.5, 0.1, 0.36, 0.02), 0x3f5f6a, { at: [0.3, 1.03, 0] }], [block(0.44, 0.09, 0.32, 0.02), 0xb08a4a, { at: [0.32, 1.13, 0.02], rot: [0, 0.2, 0] }], [new THREE.IcosahedronGeometry(0.17, 0), 0x8d95a0, { at: [0.88, 1.12, 0] }]);
    g.add(solid(weld(p), matte(0xffffff, { vc: true })));
  },
  altar(g) {
    const p = [[block(1.5, 0.9, 0.7, 0.03), 0x7a3528, { at: [0, 0.45, 0] }], [block(1.7, 0.1, 0.85, 0.02), 0xc79a45, { at: [0, 0.94, 0] }], [new THREE.CylinderGeometry(0.13, 0.11, 0.42, 7), 0xa9793f, { at: [-0.35, 1.2, 0] }], [new THREE.CylinderGeometry(0.2, 0.15, 0.2, 7), 0x5d5f68, { at: [0.3, 1.09, 0] }]];
    for (let i = 0; i < 6; i++) p.push([block(0.025, 0.4, 0.03, 0.005), 0xd9c08a, { at: [-0.4 + (i % 3) * 0.05, 1.42, -0.04 + Math.floor(i / 3) * 0.08], rot: [(i - 3) * 0.05, 0, (i - 2.5) * 0.09] }]);
    for (let i = 0; i < 3; i++) p.push([new THREE.CylinderGeometry(0.01, 0.01, 0.4, 4), 0x9c3a2e, { at: [0.24 + i * 0.06, 1.36, 0] }]);
    g.add(solid(weld(p), matte(0xffffff, { vc: true })));
  },
  cliffwall(g) {
    const rng = mulberry(4);
    const p = [];
    for (let i = 0; i < 9; i++) p.push([boulder(rng, 1.1, 1.7 + rng(), 0.7), 0x8a7f78, { at: [-2.4 + i * 0.6, 0, (rng() - 0.5) * 0.3] }]);
    p.push([block(0.07, 2.6, 0.12, 0.01), 0x2b2624, { at: [0.1, 1.5, 0.74], rot: [0, 0, 0.7] }], [block(0.05, 1.5, 0.12, 0.01), 0x2b2624, { at: [0.55, 1.2, 0.72], rot: [0, 0, 0.62] }]);
    g.add(solid(weld(p), matte(0xffffff, { vc: true })));
  },
  grave(g) {
    const rng = mulberry(9);
    const p = [[boulder(rng, 1.25, 0.9, 1.0), 0x7b6b55, { at: [0, 0, -0.5] }], [block(0.8, 1.15, 0.2, 0.05), 0x8f8781, { at: [0, 0.57, 0.35] }], [block(0.06, 1.1, 0.14, 0.01), 0x8a6a4f, { at: [0.72, 0.55, 0.5], rot: [0.1, 0, -0.2] }], [block(0.34, 0.07, 0.09, 0.01), 0x5f4a3a, { at: [0.79, 0.86, 0.45], rot: [0.1, 0, -0.2] }], [block(0.05, 0.3, 0.05, 0.01), 0x4a3326, { at: [0.83, 1.04, 0.43], rot: [0.1, 0, -0.2] }]];
    g.add(solid(weld(p), matte(0xffffff, { vc: true })));
  },
  table(g) {
    const p = [[new THREE.CylinderGeometry(0.75, 0.75, 0.09, 10), 0x7a5341, { at: [0, 0.78, 0] }], [new THREE.CylinderGeometry(0.1, 0.24, 0.76, 7), 0x5f3f32, { at: [0, 0.38, 0] }], [new THREE.CylinderGeometry(0.2, 0.13, 0.13, 8, 1, true), 0xe9dcc4, { at: [0, 0.89, 0] }]];
    for (const [x, z, a] of [[0.05, 0.03, 0.4], [-0.06, -0.02, 1.1]]) p.push([block(0.08, 0.08, 0.08, 0.012), 0xf4efe2, { at: [x, 0.88, z], rot: [0.3, a, 0.2] }]);
    for (let i = 0; i < 5; i++) p.push([new THREE.CylinderGeometry(0.05, 0.05, 0.025, 7), 0xd2a84c, { at: [0.4 + (i % 2) * 0.05, 0.84 + i * 0.025, 0.2 - (i % 3) * 0.03] }]);
    const w = matte(0xffffff, { vc: true, side: THREE.DoubleSide });
    g.add(solid(weld(p), w));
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
    this.set?.removeFromParent();
    this.set = null;
    this.stage.cine = null;
    this.stage.dim(1);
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
    const f = PROPS[name](g, this.view.fx);
    if (f) this.ticks.push(f);
    return g;
  }
  /** 棋盘横竖会转 90°：这里给的 x、z、yaw 都是“镜头看过去”的，换算回棋盘自己的坐标。 */
  to(x, z, yaw) { return this.stage.portrait ? [-z, x, yaw - Math.PI / 2] : [x, z, yaw]; }

  /** 首页：三个人。 */
  title(pick) {
    this.floor('yard');
    this.kind = 'title';
    const spots = this.stage.portrait ? [[-1.75, 0.1], [0, 1.0], [1.75, 0.1]] : [[-2.3, 0.2], [0, 0.9], [2.3, 0.2]];
    this.heroes = {};
    ['wolf', 'tiger', 'fox'].forEach((k, i) => {
      const a = this.put(k, ...this.to(spots[i][0], spots[i][1], -Math.PI / 2 + (1 - i) * 0.42));
      a.hero = true;
      a.id = k;
      this.heroes[k] = a;
    });
    this.frameTitle();
    if (pick) this.choose(pick, true);
  }
  frameTitle() {
    const p = this.stage.portrait;
    this.stage.cine = p ? { target: V(0, 0.75, 0.2), dist: 27, pitch: 17, yaw: 0 } : { target: V(1.75, 1.12, 0.2), dist: 15.2, pitch: 13.5, yaw: -7 };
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
    }[kind];
    if (kind === 'rest') this.stage.dim(0.42);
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
    const low = this.kind === 'shop' || this.kind === 'rest'; // 这两页的面板高，人往上挪
    this.stage.cine = p ? { target: V(0.35, low ? -1.75 : -0.75, 0.1), dist: 21, pitch: 23, yaw: -6 } : { target: V(2.5, 0.72, 0), dist: 14.5, pitch: 19, yaw: -9 };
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
void leafGeo;
