// 一场战斗的画面：棋盘、人、标记，和把规则给的事件一件件演出来。规则怎么算它不管。
import { THREE, mulberry, solid, matte, free } from './mat.js';
import { Clock, ease } from './clock.js';
import { Fx } from './fx.js';
import { Actor, lootMesh, flagMesh } from './actor.js';
import { Trail, heat } from './trail.js';
import { ghostMaterial, aimInk } from './brush.js';
import { buildGround, Marks } from './ground.js';
import { buildScene } from './scenes.js';
import { waterMaterial } from './props.js';
import { grass } from './trees.js';
import { make } from './cast.js';
import { FINISH, SHEATH, RIPOSTE, CAST } from './poses.js';
import { board } from '../game/hex.js';
import { ROCK, PIT, begin, power, fells, dangerMap, incoming, threatens, foeById, huntersOf, unsure } from '../game/battle.js';
import { FOES } from '../game/foes.js';
import { short } from '../game/num.js';

const _t = new THREE.Vector3(), _b = new THREE.Vector3();
const RED = 0xb23a28, CYAN = 0x8fe6de; // 红：停在这会挨打。青：你
const GOLD = 0xf0b93a; // 金：这一笔震得到
const AMBER = 0xe8922e, VIOLET = 0x8a5cd0; // 虚实两招：一招橙、一招紫，斜纹也朝两边，只有一招是真的
const CLOSE = 8; // 一笔斩这么多个，收势时镜头压到人身边，画面褪成水墨
const lerp = (a, b, u) => a + (b - a) * u;

const STRAND = {
  aim() { const m = new THREE.Mesh(STRAND.sheet, aimInk()); m.renderOrder = 6; m.rotation.order = 'YXZ'; return m; },
  thread() { const m = new THREE.Mesh(STRAND.sheet, aimInk()); m.renderOrder = 7; m.rotation.order = 'YXZ'; return m; },
  sheet: new THREE.PlaneGeometry(2, 1),
};
/** 地上的东西上面写一句它给什么。 */
const GIFT = { dan: ['×2', '#fff0c0', '#8c2412'], qi: ['气+2', '#e6fffb', '#1f5a58'] }; // 字、字色、边色

export class BattleView {
  /** hooks: count(连几个, 功力, 起手) / shout(连几个, 功力) / hurt(剩几点) / broke(头目种类, 还要破几次) … */
  constructor(stage, sound, hooks = {}) {
    this.stage = stage;
    this.sound = sound;
    this.hooks = hooks;
    this.clock = new Clock();
    this.fx = new Fx(stage, this.clock);
    this.trail = new Trail();
    stage.board.add(this.trail.group);
    this.actors = new Map();
    this.items = new Map();
    this.hero = null;
    this.env = null;
    this.busy = false;
    this.pools = { aim: [], thread: [] };
    this.flags = new Map();
    stage.updates.add((dt, real) => this.update(dt, real));
    stage.onLayout = () => {
      this.env?.layout(stage.half);
      if (this.env?.cliff && this.s && this.wasPort !== stage.portrait && !this.busy) this.load(this.s, this.scene, this.seed);
    };
  }

  // ---------- 摆开 ----------

  setScene(name) {
    if (this.scene === name && this.dust === this.stage.q.dust) return;
    this.stage.unlight();
    if (this.env) free(this.env.group);
    this.scene = name;
    this.dust = this.stage.q.dust;
    this.env = buildScene(name, this.stage);
    this.stage.scene.add(this.env.group);
    this.env.layout(this.stage.half);
  }

  load(s, scene, seed = 7) {
    this.seed = seed;
    this.setScene(scene);
    this.clear();
    const B = (this.B = board(s.w, s.h));
    if (!this.stage.cells) { this.stage.cells = Array.from({ length: B.n }, (_, i) => [B.x[i], B.z[i]]); this.stage.frameBoard(); }
    // 崖：离棋盘后沿多远就没有地了（跟着镜头的“后”，所以横竖屏不一样）
    const edge = this.env.cliff ? this.stage.half[1] + this.env.cliff : 0;
    const port = this.stage.portrait;
    this.wasPort = port;
    this.over = edge ? (x, z) => (port ? -x : z) < -edge : null;
    this.floor(s.terr);
    this.hero = new Actor(this, s.hero.kind);
    this.hero.hero = true;
    this.hero.place(s.hero.at).faceDir(0, true);
    this.hero.ring(CYAN);
    this.stage.board.add(this.hero.root);
    if (this.hero.fig.style !== 'bow') this.hero.ribbon = this.fx.ribbon(heat(0));
    this.ghosts = [0, 1, 2, 3].map(() => {
      const f = make(s.hero.kind);
      const m = ghostMaterial();
      f.root.traverse((o) => { if (o.isMesh) { o.material = m; o.castShadow = false; o.renderOrder = 4; } else if (o.isLine) o.visible = false; });
      f.root.visible = false;
      this.stage.board.add(f.root);
      return { f, m, t: 0 };
    });
    for (const f of s.foes) this.spawn(f, false);
    for (const it of s.items) this.item(it);
    this.plant(s.flags);
    this.s = s;
    this.terr = s.terr;
    this.hero.level(power(s), power(s));
    this.idle(s);
  }
  /** 铺地：石板、石头、水池，和标格子的那一层。塌了几格以后重铺一次。 */
  floor(terr) {
    for (const o of [this.ground, this.marks?.mesh]) if (o) free(o);
    const B = this.B, seed = this.seed;
    const G = buildGround(B, terr, this.env.pal, seed, this.over);
    this.ground = G.group;
    const rng = mulberry(seed + 5);
    if (G.tufts.length) G.group.add(grass(rng, G.tufts, this.env.pal.grass));
    terr.forEach((t, c) => {
      const at = [B.x[c], 0, B.z[c]];
      if (t === ROCK) {
        const o = this.env.block(rng, c);
        o.position.set(at[0], -0.02, at[2]);
        G.group.add(o);
      } else if (t === PIT) {
        const hole = new THREE.Mesh(new THREE.CircleGeometry(1.05, 12).rotateX(-Math.PI / 2), waterMaterial(this.env.pal.pit ?? 0x2f4f54, this.env.pal.pitLight));
        hole.position.set(at[0], -0.17, at[2]);
        hole.receiveShadow = true;
        G.group.add(hole);
        if (this.env.pal.lily) G.group.add(this.lily(rng, at));
      }
    });
    this.stage.board.add(G.group);
    this.marks = new Marks(G.polys);
    this.stage.board.add(this.marks.mesh);
  }
  /** 插旗：旧的收掉，新的插上。 */
  plant(cells, drop = false) {
    for (const o of this.flags.values()) o.g.removeFromParent();
    this.flags.clear();
    for (const c of cells) {
      const g = flagMesh(), p = this.pt(c), side = this.stage.portrait;
      g.position.set(p.x + (side ? 0.5 : -0.46), 0, p.z + (side ? -0.46 : -0.5));
      g.rotation.y = side ? Math.PI / 2 : 0;
      this.stage.board.add(g);
      const o = { g, t: Math.random() * 6, lit: false };
      this.flags.set(c, o);
      if (drop) this.clock.run(0.3, (u) => { g.position.y = (1 - u) * 2.6; }, ease.bounce);
    }
  }
  /** 开打前的那一眼：贴着地从主角身边掠过去，再升到棋盘上方。 */
  arrive(sec = 1.6) {
    const port = this.stage.portrait;
    this.stage.fly({ target: new THREE.Vector3(port ? 0 : -0.4, port ? 2.3 : 1.9, 0), dist: port ? 18 : 12.5, pitch: port ? 6 : 4, yaw: port ? 9 : 14, fov: 36 }, sec);
  }
  lily(rng, at) {
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const a = rng() * 6.28, d = 0.25 + rng() * 0.4;
      const m = solid(new THREE.CylinderGeometry(0.2 + rng() * 0.1, 0.2, 0.02, 8, 1, false, 0.3, 5.7), matte(i % 2 ? 0x6f8a56 : 0x7f9a5c), { cast: false, at: [at[0] + Math.cos(a) * d, -0.145, at[2] + Math.sin(a) * d], rot: [0, a, 0] });
      g.add(m);
    }
    return g;
  }
  clear() {
    this.clock.clear();
    this.clock.rate = 1;
    this.busy = false;
    this.plant([]);
    for (const m of this.jars?.values() ?? []) m.removeFromParent();
    this.jars?.clear();
    this.fx.clear();
    this.stage.hold = 0;
    for (const a of this.actors.values()) a.dispose();
    this.actors.clear();
    for (const k of [...this.items.keys()]) this.unitem(k);
    this.hero?.dispose();
    this.hero = null;
    for (const g of this.ghosts ?? []) { g.f.dispose(); g.m.dispose(); }
    this.ghosts = [];
    for (const o of [this.ground, this.marks?.mesh]) if (o) free(o);
    this.ground = this.marks = null;
    this.trail.clear();
    this.strands();
    this.stage.pull();
    this.stage.scale = 1;
    this.stage.act(null);
    this.stage.settle();
    this.stage.rush(0);
    this.stage.post.u.uDrain.value = 0;
    this.stage.renderer.domElement.style.filter = '';
  }

  /** 地上的一样东西：摆在格子靠镜头的那一角，人站在上面也看得见。 */
  item(it, drop = false) {
    const g = new THREE.Group();
    const m = lootMesh(it.kind);
    g.add(m);
    const ring = new THREE.Mesh(this.fx.geo.ring, new THREE.MeshBasicMaterial({ color: { qian: 0xf0c95c, dan: 0xff7a5a, qi: 0x9ff2ea, yao: 0xb7e07a }[it.kind], transparent: true, depthWrite: false, fog: false }));
    ring.scale.setScalar(0.34);
    ring.position.y = 0.04;
    ring.renderOrder = 4;
    g.add(ring);
    let tag = null;
    if (GIFT[it.kind]) {
      const G = this.fx.glyph(GIFT[it.kind][0], { size: 60, color: GIFT[it.kind][1], edge: GIFT[it.kind][2], font: 'LjBody' });
      tag = this.fx.numSprite(G);
      tag.scale.set((0.5 * G.w) / G.h, 0.5, 1);
      tag.renderOrder = 11;
      g.add(tag);
    }
    const p = this.pt(it.at);
    g.position.set(p.x, 0, p.z);
    this.stage.board.add(g);
    const o = { g, m, ring, tag, kind: it.kind, at: it.at, t: Math.random() * 6 };
    this.items.set(it.at, o);
    if (drop) this.clock.run(0.35, (u) => { m.scale.setScalar(u); g.userData.up = (1 - u) * 2.4; }, ease.bounce);
  }
  unitem(at) {
    const o = this.items.get(at);
    if (!o) return null;
    this.items.delete(at);
    o.g.removeFromParent();
    o.ring.material.dispose();
    o.tag?.material.dispose();
    return o;
  }
  /** 捡起来：东西往上一蹦，化成一个数。 */
  take(e) {
    const o = this.unitem(e.at);
    if (!o) return;
    const p = this.pt(e.at);
    this.fx.sparks(p, { n: 9, color: o.ring.material.color.getHex(), speed: 4, y: 0.4 });
    this.fx.ring(p, { color: o.ring.material.color.getHex(), r: 0.9, sec: 0.35 });
    if (e.kind === 'dan') { this.pow = e.pow; this.hero.level(e.pow, this.from); this.hooks.count?.(this.n, e.pow, this.from); this.stage.freeze(0.05); this.fx.ring(this.hero.pos, { color: 0xff7a3a, r: 2, sec: 0.4 }); }
    this.fx.pop(e.kind === 'dan' ? this.hero.pos : p, { qian: `+${e.n}`, dan: '×2', qi: `气 +${e.n}`, yao: `体力 +${e.n}` }[e.kind], { k: e.kind === 'dan' ? 1.7 : 0.85, y: e.kind === 'dan' ? 2.6 : 1.2, color: { qian: '#ffd86a', dan: '#ff9a5a', qi: '#b8fff8', yao: '#c8f09a' }[e.kind], sec: 1 });
    if (e.kind === 'qian') this.sound.coin();
    else this.sound.pick();
    if (e.kind === 'yao') this.hooks.heal?.();
  }

  spawn(f, drop = true, delay = 0) {
    const a = new Actor(this, f.type, f.id);
    a.place(f.at);
    a.faceDir(f.dir, true);
    if (drop && a.anim) a.anim.calm(true, 0);
    a.sync(drop ? { ...f, mad: FOES[f.type].chief } : f);
    if (a.anim) a.anim.idle(0);
    this.actors.set(f.id, a);
    this.stage.board.add(a.root);
    if (drop) a.enter(delay);
    return a;
  }

  pt(c) { return { x: this.B.x[c], z: this.B.z[c] }; }
  yawOf(d) { return (d * Math.PI) / 3; }

  update(dt, real) {
    this.clock.update(dt * (this.speed ?? 1));
    this.fx.update(dt);
    this.hero?.update(dt, real);
    for (const a of this.actors.values()) a.update(dt, real);
    for (const g of this.ghosts ?? []) if (g.f.root.visible) {
      g.t -= dt;
      g.m.opacity = Math.max(0, g.t / 0.3) ** 1.5 * 0.85;
      if (g.t <= 0) g.f.root.visible = false;
    }
    const side = this.stage.portrait;
    for (const o of this.items.values()) {
      o.t += dt;
      o.m.position.set(side ? -0.42 : 0.44, 0.14 + Math.sin(o.t * 2.4) * 0.05 + (o.g.userData.up ?? 0), side ? 0.44 : 0.42);
      o.m.rotation.y = o.t * 1.2;
      o.ring.position.set(o.m.position.x, 0.04, o.m.position.z);
      if (o.tag) { o.tag.position.set(o.m.position.x + (side ? 0.3 : 0), 0.2 + (o.g.userData.up ?? 0), o.m.position.z + (side ? 0 : 0.3)); o.tag.material.opacity = 1 - (this.quiet ?? 0); }
      const k = o.lit ? 1.35 : 1;
      o.g.userData.up = o.g.userData.up > 0.01 ? o.g.userData.up : 0;
      o.m.scale.setScalar(o.m.scale.x + (k - o.m.scale.x) * Math.min(1, dt * 12));
    }
    for (const o of this.flags.values()) {
      o.t += dt;
      o.g.userData.cloth.rotation.y = Math.sin(o.t * 2.1) * 0.22 + Math.sin(o.t * 5.3) * 0.07;
      const k = o.lit ? 1.25 : 1;
      o.g.scale.setScalar(o.g.scale.x + (k - o.g.scale.x) * Math.min(1, dt * 12));
    }
    // 演镜头的时候，头上的牌子、格子上的标记都让开
    this.quiet = (this.quiet ?? 0) + (this.stage.cinema - (this.quiet ?? 0)) * (1 - Math.exp(-real * 14));
    for (const a of this.actors.values()) if (a.badge) a.badge.s.material.opacity = (1 - this.quiet) * (a.dim ? 0.62 : 1);
    if (this.marks) { this.marks.u.uAll.value = 1 - this.quiet; this.marks.update(real, this.stage.time); }
    this.blades(dt);
  }

  /** 兵器划过去的光：越快越亮。谁身上带着拖尾就喂谁。 */
  blades(dt) {
    if (dt < 1e-4) return;
    for (const a of [this.hero, ...this.actors.values()]) {
      const r = a?.ribbon;
      if (!r || !a.fig || !a.root.visible) continue;
      a.fig.weaponPoints(_t, _b);
      this.stage.board.worldToLocal(_t);
      this.stage.board.worldToLocal(_b);
      _b.lerp(_t, a.fig.style === 'spear' ? 0.62 : 0.22);
      const v = a.lastTip ? a.lastTip.distanceTo(_t) / dt : 0;
      (a.lastTip ??= new THREE.Vector3()).copy(_t);
      r.feed(_b, _t, Math.min(1, Math.max(0, (v - 5) / 11)));
    }
  }
  /** 给他的兵器带上拖尾，sec 秒以后收掉。 */
  trace(a, color, sec) {
    if (!a.fig || a.fig.style === 'bow' || a.ribbon) return;
    a.ribbon = this.fx.ribbon(color);
    a.lastTip = null;
    this.clock.wait(sec).then(() => { this.fx.unribbon(a.ribbon); a.ribbon = null; });
  }

  // ---------- 标记 ----------

  /** 等你画的时候：哪些格子危险、（狐）能挪到哪、谁斩得倒。 */
  idle(s, hops = []) {
    this.s = s;
    this.trail.clear();
    for (const o of this.items.values()) o.lit = false;
    for (const o of this.flags.values()) o.lit = false;
    this.paint(s, [], hops);
    this.strands({ thread: huntersOf(s).map((f) => [f.at, s.hero.at]) });
    const c = begin(s);
    for (const f of s.foes) this.actors.get(f.id)?.show(f.hp, this.mode(c, f));
    for (const a of this.actors.values()) a.dim = false;
    this.hero?.level(c.pow, power({ ...s, hero: { ...s.hero, gift: 1, carry: 0 } }));
  }
  /** 照这一笔眼下的功力，斩得倒他吗：挨着笔尖的按那个方向算（破绽、盾、背后），远的只比两个数。 */
  mode(c, f) {
    const d = this.B.dirTo(c.at, f.at);
    const can = d >= 0 ? fells(c, f, d) : f.ward < 1 && !f.safe && f.hp <= c.pow;
    return can ? (f.mad ? 'readymad' : 'ready') : f.mad ? 'mad' : 'calm';
  }

  /** 地上的格子。红：停在这会挨打，越疼越红。金：这一笔会震到这里。end 你会停下的那一格，hits 停在那会掉几点。 */
  paint(s, path, hops = [], end = -1, hits = 0, shock = null) {
    const M = this.marks, n = this.B.n;
    const { sure, maybe } = dangerMap(s);
    const by = new Map(), two = new Map();
    for (const m of s.marks) {
      if (!unsure(s, m)) by.set(m.cell, m);
      else if (two.has(m.cell) && two.get(m.cell).o !== m.o) by.set(m.cell, m); // 两招都罩着
      else two.set(m.cell, m);
    }
    const on = new Set(path);
    const hopSet = new Set(hops);
    for (let c = 0; c < n; c++) {
      if (s.terr[c] !== 0) { M.set(c); continue; }
      const d = sure[c], mk = by.get(c), q = maybe[c] ? two.get(c) : null;
      if (c === end) M.set(c, hits ? { fill: RED, fa: 0.5, line: 0xff6a4a, la: 1, width: 0.09, beat: 1 } : q ? { fill: q.o ? VIOLET : AMBER, fa: 0.5, line: 0xfff0d0, la: 1, width: 0.09, beat: 1 } : { fill: CYAN, fa: 0.4, line: 0xd8fffa, la: 1, width: 0.09 });
      else if (on.has(c)) M.set(c, { fill: CYAN, fa: 0.2, line: CYAN, la: 0.55, width: 0.045 });
      else if (shock?.has(c)) M.set(c, { fill: GOLD, fa: 0.3, line: 0xffe08a, la: 0.95, width: 0.06, inset: 0.06, beat: 0.6 });
      else if (mk?.kind === 'crack') M.set(c, { fill: 0x1c1512, fa: 0.6, line: 0xff7a4a, la: 0.95, width: 0.08, inset: 0.1, beat: 1 });
      else if (d || mk) M.set(c, { fill: RED, fa: Math.min(0.58, 0.27 + Math.max(1, d) * 0.09), hatch: 1, line: 0xd23a22, la: 0.78, width: 0.05, beat: mk ? 0.8 : 0 });
      else if (q) M.set(c, { fill: q.o ? VIOLET : AMBER, fa: 0.34, hatch: q.o ? -1 : 1, line: q.o ? 0xb79af0 : 0xffb84a, la: 0.6, width: 0.045, inset: 0.1 });
      else if (hopSet.has(c)) M.set(c, { fill: CYAN, fa: 0.07, line: CYAN, la: 0.5, width: 0.035, inset: 0.16 });
      else M.set(c);
    }
  }

  /**
   * 地上的几种线，每次给全：aim 谁会打到这一格（从他身上拉一条红线过来），thread 刺客盯着你的那根线。
   * 每一条是 [从哪格, 到哪格]。
   */
  strands(o = {}) {
    for (const key of ['aim', 'thread']) {
      const list = o[key] ?? [], have = this.pools[key];
      while (have.length > list.length) this.fx.give(key, have.pop());
      while (have.length < list.length) have.push(this.fx.take(key, STRAND[key]));
      list.forEach(([a, b], i) => {
        const A = this.pt(a), Z = this.pt(b), m = have[i], x = Z.x - A.x, z = Z.z - A.z, l = Math.hypot(x, z);
        m.position.set((A.x + Z.x) / 2, 0.09, (A.z + Z.z) / 2);
        m.rotation.set(-Math.PI / 2, 0, Math.atan2(-z, x));
        m.scale.set(l * (key === 'aim' ? 0.4 : 0.44), key === 'aim' ? 0.34 : 0.2, 1);
      });
    }
  }

  /**
   * 正在画：c 是这一笔，after 是照这一笔收下来以后的局面。
   * 只管把路线、每个人头上的数、停下来会不会挨打画出来。返回停下来会掉几点。
   */
  plan(c, after, before) {
    const s = c.s;
    const fox = s.hero.kind === 'fox';
    const pts = c.path.map((p) => [this.B.x[p], this.B.z[p]]);
    // 每个点上连了几个
    const cuts = [0];
    let k = 0;
    const shock = new Set();
    for (const e of c.ev) {
      if (e.t === 'step' || e.t === 'fly' || e.t === 'follow') cuts.push(k);
      else if (e.t === 'cut' && e.kill) { k++; cuts[cuts.length - 1] = k; } else if (e.t === 'quake') for (let i = 0; i < this.B.n; i++) if (this.B.dist(i, e.at) <= e.r) shock.add(i);
    }
    while (cuts.length < pts.length) cuts.push(k);
    this.trail.set(pts, cuts, { curve: fox, width: fox ? 0.16 : 0.27 });
    const end = after.hero.at;
    const inc = after.over ? { hits: 0, dmg: 0, maybe: 0 } : incoming(after, end);
    const dmg = Math.max(0, inc.hits - after.hero.guard) > 0 ? this.lossAt(after, end) : 0;
    this.paint(after, fox ? c.path.slice(1) : c.path, [], end, dmg, shock);
    this.strands(after.over ? {} : {
      aim: after.foes.filter((f) => !FOES[f.type].hunt && threatens(after, f, end)).map((f) => [f.at, end]),
      thread: huntersOf(after).map((f) => [f.at, end]),
    });
    for (const o of this.items.values()) o.lit = !after.items.some((i) => i.at === o.at);
    for (const [cell, o] of this.flags) o.lit = c.flags.includes(cell);
    for (const f of before.foes) {
      const a = this.actors.get(f.id);
      if (!a || a.gone) continue;
      const g = foeById(after, f.id), now = foeById(s, f.id);
      let mode;
      if (!g || (g.lives ?? 0) < (f.lives ?? 0)) { mode = 'dead'; a.show(f.hp, mode); } else if (g.hp < f.hp || g.ward < f.ward) { mode = 'hurt'; a.show(g.hp, mode); } else a.show(f.hp, (mode = this.mode(c, now ?? f)));
      a.dim = mode === 'calm' || mode === 'mad';
    }
    this.hero.level(c.pow, c.start);
    return { dmg, maybe: inc.hits < after.hero.guard ? 0 : inc.maybe };
  }
  /** 停在这一格真会掉几点（格挡先顶掉几下，先出手的先顶）。 */
  lossAt(s, cell) {
    let g = s.hero.guard, n = 0;
    const hits = s.foes.filter((f) => threatens(s, f, cell)).map((f) => FOES[f.type].atk);
    const m = incoming(s, cell).dmg - hits.reduce((a, x) => a + x, 0);
    if (m) hits.unshift(m);
    for (const x of hits) { if (g > 0) g--; else n += x; }
    return n;
  }

  // ---------- 演 ----------

  ghost() {
    const H = this.hero;
    const g = this.ghosts.reduce((a, b) => (a.t <= b.t ? a : b));
    g.t = 0.3;
    g.f.root.visible = true;
    g.f.root.position.copy(H.pos);
    g.f.root.rotation.y = H.yaw;
    g.f.setPose(H.anim._shown, 0);
    heat(this.n ?? 0, g.m.color);
  }
  drain(to, sec = 0.1) {
    const u = this.stage.post.u.uDrain;
    const from = u.value;
    const el = this.stage.renderer.domElement;
    return this.clock.run(sec, (t) => {
      u.value = lerp(from, to, t);
      // 低画质没有后期，用浏览器自己的滤镜褪色
      el.style.filter = !this.stage.q.post && u.value > 0.02 ? `grayscale(${u.value.toFixed(2)})` : '';
    });
  }
  world(p, y = 0.9) { return this.stage.board.localToWorld(new THREE.Vector3(p.x, y, p.z)); }

  /** 演完一笔。before 这一笔之前的局面，next 之后的。斩得倒的当场僵住、功力飞过来，收势以后一起倒。 */
  async stroke(ev, before, next) {
    const H = this.hero, C = this.clock, fx = this.fx, S = this.stage;
    this.busy = true;
    this.strands();
    this.idleMarks();
    for (const a of this.actors.values()) { a.dim = false; if (!a.gone) a.show(a.hp, a.mad ? 'mad' : 'calm'); } // 预告的记号收起来，还没打呢
    this.n = 0;
    this.shown = this.from = this.pow = power(before);
    H.level(this.pow, this.pow);
    const i0 = ev.findIndex((e) => e.t === 'rest');
    const run = ev.slice(0, i0), after = ev.slice(i0 + 1), rest = ev[i0];
    const pend = [], fox = before.hero.kind === 'fox', moved = !rest.stood;
    if (!moved) {
      H.anim.guard(0.1);
      this.sound.guard();
      fx.ring(H.pos, { color: 0xffe2a0, r: 1.3 });
      await C.wait(0.26);
    } else if (fox) await this.runArrow(run, pend);
    else await this.runBody(run, pend, before.hero.kind);
    const n = this.n;
    // 最后一格上还站着刚被斩的人：你停在他身后半步
    const under = moved && !fox ? [...this.actors.values()].find((a) => !a.gone && a.fig && a.cell === H.cell) : null;
    if (under) this.part(under);
    if (moved) {
      if (rest.cuts && H.anim) {
        // 收势：停住，静半拍，兵器一振——身后的人才倒
        H.anim.hold(FINISH[H.fig.style], 0.07);
        if (!fox) fx.puff(H.pos, { n: 6, s: 0.1, speed: 3.4, a: 0.36, life: 0.45 });
        const big = n >= 4;
        if (big) {
          // 狐狸人在远处：镜头往中箭的那群人那边让
          const mid = { x: H.pos.x, z: H.pos.z };
          if (fox) { const hit = [...this.actors.values()].filter((a) => a.badge && !a.badge.s.visible); if (hit.length) { mid.x = lerp(mid.x, hit.reduce((q, a) => q + a.pos.x, 0) / hit.length, 0.7); mid.z = lerp(mid.z, hit.reduce((q, a) => q + a.pos.z, 0) / hit.length, 0.7); } }
          // 定格要干净：飘着的数都收掉，头上直接是最后那个数
          fx.sweep();
          this.shown = this.pow;
          H.level(this.pow, this.from);
          if (n >= CLOSE && H.badge) H.badge.s.visible = false; // 特写里右上角已经写着，头上这块先摘下来
          this.still(mid, n, fox);
          this.drain(n >= CLOSE ? 1 : 0.75, 0.1);
          this.sound.hush();
        }
        await C.wait(big ? 0.3 + Math.min(0.26, n * 0.022) : 0.08);
        H.anim.hold(SHEATH[H.fig.style], big ? 0.12 : 0.1);
        await C.wait(big ? 0.12 : 0.05);
        this.sound.sheath(n);
        if (big) { S.wave(H.pos, 0.5 + Math.min(0.6, n * 0.05)); S.shake(0.16 + Math.min(0.24, n * 0.02)); this.drain(0, 0.16); S.act(null, n >= CLOSE ? 3.4 : 5); if (H.badge) H.badge.s.visible = true; }
      }
      if (n >= 4) this.hooks.shout?.(n, this.pow);
      await this.burst(pend, n);
    }
    if (after.length) await this.burst(after, n, true);
    if (moved) { S.pull(); H.anim.idle(0.25); if (under) this.gather(); }
    // 收笔就散：吸来的功力化成一阵风，头上又是起手的数
    if (!next.over) {
      const base = power(next);
      if (this.pow > base * 1.5) { fx.ring(H.pos, { color: 0x8fe6de, r: 1.5, sec: 0.4 }); fx.puff(H.pos, { n: 5, s: 0.12, y: 1.4, a: 0.35, up: 1.6 }); }
      H.level(base, power({ ...next, hero: { ...next.hero, gift: 1, carry: 0 } }));
    }
    this.hooks.count?.(0, next.over ? 0 : power(next));
    this.busy = false;
  }
  /** 收势那半拍的机位：连得多就压低下来，绕着人慢慢转，身后是山门和天。 */
  still(at, n, far) {
    const S = this.stage, p = this.world(at, 0);
    if (n < CLOSE) { S.push(this.world(at), far ? 1.25 : 1.3); return; }
    S.pull();
    // 让主角在前、倒霉的那群在后：镜头落在“从那群人指向主角”的方向上，但不绕到场子背面去（那边没有景）
    const hit = [...this.actors.values()].filter((a) => a.unbrand && !a.gone), mid = p.clone();
    if (hit.length) { mid.set(0, 0, 0); for (const a of hit) mid.add(this.world(a.pos, 0)); mid.divideScalar(hit.length); }
    const ang = Math.atan2(p.x - mid.x, p.z - mid.z), back = Math.cos(ang) < 0, side = ang < 0 ? -1 : 1;
    const yaw = Math.max(-42, Math.min(42, ang * 40)), pitch = far ? 26 : back ? 30 : 16;
    const shot = { target: p.lerp(mid, far ? 0.3 : S.portrait ? 0.1 : 0.24).setY(far ? 0.7 : 0.95), dist: (far ? 17 : 11.5) * (S.portrait ? 1.45 : 1), pitch, yaw: yaw + side * 7, fov: 30, rate: 11 };
    S.act(shot);
    this.clock.run(0.9, (u) => { shot.yaw = yaw + side * (7 - 13 * u); shot.pitch = pitch - 3 * u; });
  }
  part(foe) {
    const H = this.hero, c = this.pt(H.cell), k = H.wantYaw;
    const d = { x: Math.cos(k), z: -Math.sin(k) };
    const fx0 = foe.pos.x, fz0 = foe.pos.z;
    this.clock.run(0.1, (u) => {
      H.at(c.x + d.x * 0.52 * u, c.z + d.z * 0.52 * u);
      foe.at(lerp(fx0, c.x - d.x * 0.62, u), lerp(fz0, c.z - d.z * 0.62, u));
    }, ease.out);
  }
  gather() {
    const H = this.hero, c = this.pt(H.cell), x = H.pos.x, z = H.pos.z;
    this.clock.run(0.2, (u) => H.at(lerp(x, c.x, u), lerp(z, c.z, u)), ease.io);
  }
  idleMarks() { for (let c = 0; c < this.B.n; c++) this.marks.set(c); }

  async runBody(run, pend, kind) {
    const H = this.hero, C = this.clock, fx = this.fx, S = this.stage;
    const steps = run.filter((e) => e.t === 'step' || e.t === 'thrust').length;
    H.turning = 40;
    let done = 0;
    const burn = () => { done++; const from = (done - 1) / steps, to = done / steps; return (u) => this.trail.burn(lerp(from, to, u) * 0.98); };
    if (steps > 2) { S.push(this.world(this.pt(run[0].to ?? H.cell)), 1.16); S.rush(Math.min(1, 0.3 + steps * 0.07), this.world(H.pos)); }
    fx.puff(H.pos, { n: 7, s: 0.17, speed: 2.6, a: 0.6 });
    H.anim.run(0.05);
    this.sound.dash();
    // 最后那一下斩不倒：冲到他跟前就劈，人不进去
    const end = run.findLastIndex((e) => e.t === 'step'), back = run.some((e) => e.t === 'recoil');
    for (let i = 0; i < run.length; i++) {
      const e = run[i];
      if (e.t === 'step') {
        const a = this.pt(e.from), b = this.pt(e.to), foe = e.foe ? this.actors.get(e.foe) : null, stop = back && i === end;
        H.face(this.yawOf(e.dir));
        if (foe) H.anim.play(stop ? 'heavy' : 'slash', { startAt: stop ? -0.12 : -0.06, speed: stop ? 1.7 : 2.4, fade: 0.03 });
        const x0 = H.pos.x, z0 = H.pos.z, far = stop ? 0.4 : 1;
        const sec = stop ? 0.12 : Math.max(0.045, (foe ? 0.082 : 0.07) - this.n * 0.003);
        const b2 = burn();
        this.ghost();
        S.focus.to.lerp(this.world(b), 0.5);
        await C.run(sec, (u) => { H.at(lerp(x0, lerp(a.x, b.x, far), u), lerp(z0, lerp(a.z, b.z, far), u)); H.anim.advance(0.3); b2(u); S.dash.at.copy(this.world(H.pos)); });
        H.cell = e.to;
      } else if (e.t === 'thrust') {
        const a = this.pt(e.from), b = this.pt(e.to), yaw = this.yawOf(e.dir);
        H.face(yaw);
        H.anim.play(e.sweep ? 'sweep' : 'thrust', { startAt: -0.1, speed: 2, fade: 0.03 });
        this.ghost();
        this.sound.thrust();
        fx.cut({ x: a.x + Math.cos(yaw) * (e.long ? 3.4 : 2), z: a.z - Math.sin(yaw) * (e.long ? 3.4 : 2) }, yaw, { len: e.long ? 3.6 : 1.7, w: e.long ? 0.2 : 0.1, y: 1.0, color: heat(this.n).getHex(), tilt: 0, sec: 0.16 });
        if (e.sweep) fx.slash(a, yaw, { r: 2.0, power: 2, sec: 0.24, color: 0xffd9a0 });
        S.focus.to.lerp(this.world(b), 0.5);
        const x0 = H.pos.x, z0 = H.pos.z;
        await C.run(0.055, (u) => H.at(lerp(x0, lerp(a.x, b.x, 0.4), u), lerp(z0, lerp(a.z, b.z, 0.4), u)));
      } else if (e.t === 'follow') {
        const b = this.pt(e.to), x0 = H.pos.x, z0 = H.pos.z, b2 = burn();
        await C.run(0.05, (u) => { H.at(lerp(x0, b.x, u), lerp(z0, b.z, u)); b2(u); S.dash.at.copy(this.world(H.pos)); });
        H.cell = e.to;
      } else await this.during(e, pend);
    }
    const p = { ...H.pos }, q = this.pt(H.cell); // 枪顶不动、剑劈不倒：回到自己那一格的正中
    if (Math.hypot(p.x - q.x, p.z - q.z) > 0.01) await C.run(0.1, (u) => H.at(lerp(p.x, q.x, u), lerp(p.z, q.z, u)));
    this.trail.clear();
    S.rush(0);
    H.turning = 14;
  }

  /** 冲的路上发生的事，当场就演。倒下的先记进 pend，收势以后一起倒。 */
  async during(e, pend) {
    const H = this.hero, C = this.clock, fx = this.fx, S = this.stage;
    const a = e.foe ? this.actors.get(e.foe) : null, yaw = e.dir >= 0 ? this.yawOf(e.dir) : H.wantYaw;
    switch (e.t) {
      case 'cut':
        if (!a) return;
        if (!e.kill) { await this.dent(a, e, yaw); return; }
        this.touch(a, yaw, e);
        if (e.gain) this.drink(a, e);
        e.felt = true;
        pend.push(e);
        if (e.src) await C.wait(0.022);
        return;
      case 'quake': await this.quake(e); return;
      case 'thunder': this.sound.thunder(); fx.bolt(this.pt(e.at)); await C.wait(0.06); return;
      case 'wave': this.sound.wave(); fx.wave(this.pt(e.from), this.pt(e.to)); await C.wait(0.03); return;
      case 'broke': {
        const i = pend.findLastIndex((x) => x.foe === e.foe);
        if (i >= 0) pend.splice(i, 1);
        if (a) await this.broke(a, e);
        return;
      }
      case 'retreat': if (a) await this.retreat(a, e); return;
      case 'leave': if (a) { fx.pop(a.pos, '走！', { k: 1.3, color: '#fff1dc', y: a.tall, sec: 0.9 }); this.hooks.left?.(a.type); this.flee(a); await C.wait(0.12); } return;
      case 'recoil': {
        const x0 = H.pos.x, z0 = H.pos.z, q = this.pt(e.to);
        H.cell = e.to;
        await C.run(0.13, (u) => H.at(lerp(x0, q.x, u), lerp(z0, q.z, u)), ease.out);
        return;
      }
      case 'take': this.take(e); return;
      case 'flag': {
        const o = this.flags.get(e.at), p = this.pt(e.at);
        if (o) o.lit = true;
        fx.ring(p, { color: 0xffcf5c, r: 1.1, sec: 0.35 });
        fx.pop(p, ['一', '二', '三'][e.n - 1] ?? String(e.n), { k: 0.9, color: '#ffd86a', y: 1.9, sec: 0.7 });
        this.sound.pick();
        return;
      }
      case 'banner':
        this.sound.ult(true);
        this.pow = this.shown = e.pow;
        H.level(e.pow, this.from);
        this.hooks.count?.(this.n, e.pow, this.from);
        for (const o of this.flags.values()) fx.ring(o.g.position, { color: 0xffcf5c, r: 1.6, sec: 0.5 });
        fx.ring(H.pos, { color: 0xffb84a, r: 2.6, sec: 0.6 });
        fx.pop(H.pos, '×3', { k: 2, color: '#ffd257', y: H.tall + 0.4, sec: 1 });
        S.freeze(0.08);
        await C.wait(0.16);
        return;
      case 'clang': this.clang(e); return;
      case 'ward': if (a) { fx.ring(a.pos, { color: 0x9fe3f0, r: 1.1 }); a.ward = false; this.sound.clang(); } return;
      case 'shove':
        if (!a) return;
        if (e.pit) { await a.go(e.to, { style: 'slide', sec: 0.14 }); this.sound.splash(); fx.puff(this.pt(e.to), { n: 8, color: 0x9fd0cc, up: 3, speed: 1.6 }); } else a.go(e.to, { style: 'slide', sec: 0.14 });
        return;
      case 'bump': if (a) { fx.puff(a.pos, { n: 4 }); S.shake(0.14); this.sound.thud(); } return;
      case 'refund': case 'unmark': return;
      default: pend.push(e);
    }
  }

  /** 斩得倒的：刀枪从他身上过去（或者被震到），他僵住，等着一起倒。 */
  touch(foe, yaw, e) {
    if (!FOES[foe.type]?.thing) this.n++;
    foe.struck();
    if (foe.badge) foe.badge.s.visible = false;
    const color = heat(this.n).getHex(), tilt = this.n % 2 ? 0.42 : -0.38;
    this.fx.glint(foe.pos, { color, s: 1.1 + Math.min(0.8, this.n * 0.1) });
    this.fx.sparks(foe.pos, { n: 6 + Math.min(8, this.n), color, dir: { x: Math.cos(yaw), z: -Math.sin(yaw) }, speed: 7 });
    this.sound.cut(this.n);
    this.hooks.count?.(this.n, this.pow, this.from);
    foe.unbrand?.();
    foe.unbrand = foe.fig ? this.fx.brand(foe.pos, yaw, -tilt, foe.tall * 0.55) : null;
    if (e.src) return;
    this.fx.cut(foe.pos, yaw, { len: 1.5 + Math.min(0.7, this.n * 0.07), w: 0.12 + Math.min(0.12, this.n * 0.012), color, tilt });
    this.fx.scars.add(0, foe.pos.x, foe.pos.z, { yaw: yaw + tilt * 0.5, len: 1.9, wid: 0.2 + Math.min(0.14, this.n * 0.014), sec: 7, color });
    this.hero.ribbon?.color.set(color);
    this.stage.freeze(0.022 + Math.min(0.02, this.n * 0.002));
    this.stage.shake(0.07);
  }
  /** 他的功力飞过来，归你：头上的数跟着涨。 */
  drink(a, e) {
    const H = this.hero, from = this.from;
    this.pow = e.pow;
    this.hooks.count?.(this.n, e.pow, from);
    this.fx.fly(a.pos, `+${short(e.gain)}`, () => ({ x: H.pos.x, y: H.tall + 0.5, z: H.pos.z }), { k: 0.62 + Math.min(0.7, Math.log2(1 + e.gain / from) * 0.13), y: a.tall, color: '#ffe39a', font: 'LjBody' })
      .then(() => { if (this.hero === H && this.busy && e.pow > this.shown) { this.shown = e.pow; H.level(e.pow, from); } });
  }
  /** 斩不倒的：当场掉一截。砍得越重，数越大。 */
  async dent(a, e, yaw) {
    const fx = this.fx, S = this.stage, chief = a.def?.chief, heavy = e.weak || e.back;
    const k = chief ? 1.15 + Math.min(1.1, Math.log2(1 + e.dmg / (this.from || 1)) * 0.16) : 0.72; // 剩多少写在他头上，砍掉的数小一点就够
    a.hit(yaw);
    if (a.badge) a.badge.s.visible = true;
    a.hp = e.left;
    a.show(e.left, a.mad ? 'mad' : 'calm');
    if (e.dmg > 0) fx.pop(a.pos, `−${short(e.dmg)}`, { k: k * (heavy ? 1.25 : 1), color: heavy ? '#ffd257' : e.src === 'poison' ? '#b7e07a' : e.src === 'thunder' ? '#bfe4ff' : '#fff6e2', y: a.tall * 0.86, sec: e.main ? 1 : 0.75 });
    if (e.weak) fx.pop(a.pos, '破绽', { k: 0.9, color: '#ffd257', y: a.tall + 0.6, rise: 0.4 });
    this.sound.hit();
    if (!e.main) { await this.clock.wait(0.02); return; }
    fx.cut(a.pos, yaw, { len: 2, w: 0.2, color: heavy ? 0xffd257 : 0xfff0d0, tilt: this.n % 2 ? 0.5 : -0.5 });
    fx.sparks(a.pos, { n: 14, color: 0xffe2a0, dir: { x: Math.cos(yaw), z: -Math.sin(yaw) }, speed: 9 });
    if (chief) S.freeze(0.07);
    S.shake(chief ? 0.42 : 0.18);
    await this.clock.wait(chief ? 0.12 : 0.05);
  }
  /** 震：从刚倒下的那一格荡开，金色的一圈。连着震，一圈比一圈大。 */
  async quake(e) {
    const p = this.pt(e.at), fx = this.fx, S = this.stage;
    this.sound.quake(e.r);
    S.freeze(0.05 + 0.03 * e.r);
    S.shake(0.3 + 0.14 * e.r);
    S.wave(p, 0.7 + 0.3 * e.r);
    fx.ring(p, { color: 0xffc94a, r: 1.9 * e.r + 0.6, sec: 0.36 });
    fx.ring(p, { color: 0xfff3c0, r: 1.9 * e.r, sec: 0.24 });
    fx.puff(p, { n: 12, s: 0.2, speed: 4 + e.r });
    fx.scars.add(3, p.x, p.z, { yaw: Math.random() * 6.283, len: 2.4 + e.r, sec: 9 });
    fx.pop(p, e.r > 1 ? '连震' : '震', { k: 1.4 + e.r * 0.25, y: 1.5, color: '#ffd257', sec: 0.85 });
    await this.clock.wait(0.06);
  }
  /** 头目被破了一次。 */
  async broke(a, e) {
    const fx = this.fx, S = this.stage;
    a.unbrand?.();
    a.unbrand = null;
    a.lives = e.lives;
    this.sound.broke();
    S.freeze(0.1);
    S.shake(0.7);
    S.wave(a.pos, 1.1);
    fx.ring(a.pos, { color: 0xff7a4a, r: 3, sec: 0.5 });
    fx.sparks(a.pos, { n: 26, color: 0xffd257, speed: 11, life: 0.45 });
    fx.pop(a.pos, '破', { k: 2.5, color: '#ffd257', y: a.tall, sec: 1.1 });
    this.hooks.broke?.(a.type, e.lives);
    await this.clock.wait(0.2);
  }
  /** 他退到远处，换更高的一重。 */
  async retreat(a, e) {
    a.hp = e.hp;
    a.gap(-1);
    a.faceCell(this.hero.cell);
    this.sound.hop();
    this.fx.puff(a.pos, { n: 8, s: 0.18 });
    // 他自己跳他的，这一笔不等他
    a.go(e.to, { style: 'hop', sec: 0.36 }).then(() => {
      if (a.gone) return;
      a.squash(0.18);
      this.fx.puff(a.pos, { n: 7, s: 0.16, speed: 2.4 });
      if (a.badge) a.badge.s.visible = true;
      a.show(e.hp, 'calm');
    });
    await this.clock.wait(0.12);
  }
  clang(e) {
    const a = this.actors.get(e.foe);
    if (!a) return;
    this.sound.clang();
    this.fx.sparks(a.pos, { n: 10, color: 0xffe2a0 });
    this.fx.pop(a.pos, '挡', { k: 0.8, color: '#e6e0d4', y: a.tall });
  }

  async runArrow(run, pend) {
    const H = this.hero, C = this.clock, fx = this.fx;
    const fly = run.filter((e) => e.t === 'fly');
    if (!fly.length) { pend.push(...run); return; }
    H.turning = 26;
    H.face(this.yawOf(fly[0].dir));
    H.anim.play('power', { startAt: -0.34, speed: 1.5, fade: 0.08 });
    this.sound.draw();
    await C.wait(0.24);
    this.sound.loose();
    const { o, done } = fx.arrow();
    // 箭沿着画的弧线飞
    const pts = [fly[0].from, ...fly.map((e) => e.to)].map((c) => this.pt(c));
    const P = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
    if (fly.length > 2) this.stage.push(this.world(P(1)), 1.14);
    let px = H.pos.x, pz = H.pos.z;
    let k = -1;
    for (const e of run) {
      if (e.t !== 'fly') { await this.during(e, pend); continue; }
      k++;
      const [p0, p1, p2, p3] = [P(k - 1), P(k), P(k + 1), P(k + 2)];
      this.stage.focus.to.lerp(this.world(p2), 0.5);
      await C.run(0.05, (t) => {
        const t2 = t * t, t3 = t2 * t;
        const h1 = 2 * t3 - 3 * t2 + 1, h2 = -2 * t3 + 3 * t2, h3 = t3 - 2 * t2 + t, h4 = t3 - t2;
        const x = h1 * p1.x + h2 * p2.x + (h3 * (p2.x - p0.x) + h4 * (p3.x - p1.x)) * 0.5, z = h1 * p1.z + h2 * p2.z + (h3 * (p2.z - p0.z) + h4 * (p3.z - p1.z)) * 0.5;
        if (Math.hypot(x - px, z - pz) > 0.002) o.rotation.set(0, Math.atan2(-(z - pz), x - px), 0);
        o.position.set(x, 1.0, z);
        fx.bits.add({ k: 2, x, y: 1.0, z, g: 0, s: 0.05 + this.n * 0.006, grow: 0.3, a: 0.7, life: 0.3, c: heat(this.n).getHex() });
        px = x; pz = z;
        this.trail.burn(((k + t) / fly.length) * 0.98);
      });
    }
    this.trail.clear();
    // 箭钉在地上，过一会儿再收
    const yaw = o.rotation.y;
    C.run(0.12, (u) => { o.position.set(px + Math.cos(yaw) * 0.35 * u, 1.0 - 0.62 * u, pz - Math.sin(yaw) * 0.35 * u); o.rotation.set(0, yaw, -0.7 * u); }).then(() => C.wait(0.9)).then(done);
    H.turning = 14;
  }

  /** 攒着的伤害和后面的连锁，一个接一个发作。 */
  async burst(list, n, tail = false) {
    const C = this.clock, fx = this.fx, S = this.stage;
    const main = list.filter((e) => e.t === 'cut' && e.felt).length;
    const gap = main > 1 ? Math.max(0.04, Math.min(0.11, 0.6 / main)) : 0.05;
    let k = 0;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      const a = e.foe ? this.actors.get(e.foe) : null;
      switch (e.t) {
        case 'cut': {
          if (!a) break;
          const yaw = e.dir >= 0 ? this.yawOf(e.dir) : Math.random() * 6.28;
          a.unbrand?.();
          a.unbrand = null;
          if (!e.kill) { await this.dent(a, e, yaw); break; }
          k++;
          if (e.felt) this.sound.fall(k, main);
          else { this.sound.hit(); fx.pop(a.pos, short(e.dmg), { k: 0.8, color: e.src === 'poison' ? '#b7e07a' : e.src === 'thunder' ? '#bfe4ff' : '#fff6e2', y: a.tall * 0.86 }); }
          break;
        }
        case 'fall': {
          if (!a) break;
          const yaw = e.dir >= 0 ? this.yawOf(e.dir) : Math.random() * 6.28;
          const last = i >= list.length - 2 || !list.slice(i + 1).some((x) => x.t === 'fall');
          a.fall(yaw, 1 + Math.min(0.9, k * 0.08)).then(() => this.drop(a));
          S.shake(0.07 + Math.min(0.12, k * 0.01));
          if (last && k >= 4) { S.scale = 0.3; C.wait(0.07).then(() => { S.scale = 1; }); }
          await C.wait(gap);
          break;
        }
        case 'boom': this.sound.boom(); fx.boom(this.pt(e.at)); await C.wait(0.12); break;
        case 'shove':
          if (!a) break;
          if (e.pit) { await a.go(e.to, { style: 'slide', sec: 0.14 }); this.sound.splash(); fx.puff(this.pt(e.to), { n: 8, color: 0x9fd0cc, up: 3, speed: 1.6 }); }
          else a.go(e.to, { style: 'slide', sec: 0.16 });
          await C.wait(0.03);
          break;
        case 'split': {
          const all = [e];
          while (list[i + 1]?.t === 'split' || (list[i + 1]?.t === 'cut' && list[i + 1].src === 'split') || list[i + 1]?.t === 'fall') { all.push(list[++i]); }
          this.sound.loose();
          await Promise.all(all.filter((x) => x.t === 'split').map((x, q) => C.wait(q * 0.03).then(() => fx.shoot(this.pt(x.from), this.pt(x.to), { sec: 0.2, high: 0.7, y0: 0.6 }))));
          await this.burst(all.filter((x) => x.t !== 'split'), n, true);
          break;
        }
        case 'shadow': {
          // 残影再走一遍
          this.sound.dash();
          for (let q = 1; q < e.path.length; q++) {
            const p0 = this.pt(e.path[q - 1]), p1 = this.pt(e.path[q]);
            const g = this.ghosts[q % 4];
            g.t = 0.3; g.f.root.visible = true; g.f.root.position.set(p1.x, 0, p1.z); g.f.root.rotation.y = Math.atan2(-(p1.z - p0.z), p1.x - p0.x);
            g.f.setPose(this.hero.anim._shown, 0); g.m.color.set(0xb79af0);
            fx.cut(p1, g.f.root.rotation.y, { color: 0xc9b0ff, w: 0.08 });
            await C.wait(0.035);
          }
          break;
        }
        case 'myriad': {
          this.sound.myriad();
          const foes = [...this.actors.values()].filter((x) => !x.gone);
          await Promise.all(foes.map((x, q) => C.wait(q * 0.025).then(() => fx.drop(x.pos, 0.22))));
          S.shake(0.4);
          break;
        }
        case 'hurt': await this.heroHurt(e); break;
        case 'block': await this.heroBlock(e); break;
        case 'guard': fx.ring(this.hero.pos, { color: 0xffe2a0, r: 1.2 }); this.sound.guard(); this.hooks.guard?.(); break;
        case 'heal': this.heal(); await C.wait(0.12); break;
        case 'quell': await this.quell(e); break;
        case 'purse': fx.chips(this.pt(e.at), { n: 22, color: [0xf0c95c, 0xffe9a0, 0xc79a45], speed: 4, up: 6, s: 0.08 }); fx.pop(this.pt(e.at), `+${e.n}`, { k: 1.3, y: 1.4, color: '#ffd86a', sec: 1.2 }); this.sound.coin(); break;
        case 'plant': this.plant(e.at, true); break;
        case 'fallen': S.shake(0.5); this.hooks.slain?.(a?.type); await C.wait(0.5); break;
        case 'ward': case 'thunder': case 'wave': case 'bump': case 'clang': case 'broke': case 'retreat': case 'leave': case 'take': case 'quake': await this.during(e, []); break;
        default: break;
      }
    }
    if (tail && list.length) await C.wait(0.06);
  }
  /** 鼓手倒了：发怒的人一个个泄了气。 */
  async quell(e) {
    const C = this.clock, fx = this.fx, p = this.pt(e.at);
    this.sound.hush();
    fx.ring(p, { color: 0x9fe3f0, r: 9, sec: 0.7 });
    fx.pop(p, '鼓停', { k: 1.3, color: '#cfeaff', y: 1.8, sec: 1.1 });
    e.foes.forEach((id, i) => {
      const x = this.actors.get(id);
      if (!x || x.gone) return;
      C.wait(0.08 + i * 0.05).then(() => {
        x.mad = false;
        x.ring(null);
        x.anim?.calm(true);
        x.show(x.hp, 'calm');
        fx.pop(x.pos, '泄气', { k: 0.6, color: '#cfeaff', y: x.tall });
      });
    });
    await C.wait(0.3 + e.foes.length * 0.05);
  }
  drop(a) { a.dispose(); if (this.actors.get(a.id) === a) this.actors.delete(a.id); }
  heal() {
    this.fx.chips(this.hero.pos, { n: 10, color: [0x9fe07a, 0xd8ffb0], speed: 1.2, up: 3, s: 0.05 });
    this.fx.ring(this.hero.pos, { color: 0xa8e88a, r: 1.2 });
    this.sound.heal();
    this.hooks.heal?.();
  }

  async heroHurt(e) {
    const H = this.hero, a = e.foe ? this.actors.get(e.foe) : null;
    const yaw = a ? Math.atan2(-(H.pos.z - a.pos.z), H.pos.x - a.pos.x) : Math.random() * 6.28;
    H.hit(yaw);
    this.sound.hurt(e.dmg);
    this.stage.shake(0.5);
    this.stage.freeze(0.07);
    this.fx.chips(H.pos, { n: 8, color: [0xc23a28, 0x8c1f18], speed: 3 });
    this.fx.pop(H.pos, `−${e.dmg}`, { k: 1.35, color: '#ff6a4a', edge: '#3a0f0a', y: H.tall });
    this.hooks.hurt?.(e.left, e.dmg);
    if (e.left <= 0) {
      this.stage.push(this.world(H.pos), 1.7);
      this.stage.scale = 0.3;
      this.sound.lose();
      H.anim.play('yield');
      await this.clock.wait(0.5);
      this.stage.scale = 1;
      await this.clock.wait(0.5);
    } else await this.clock.wait(0.1);
  }
  async heroBlock(e) {
    const H = this.hero, a = e.foe ? this.actors.get(e.foe) : null;
    if (a) H.face(Math.atan2(-(a.pos.z - H.pos.z), a.pos.x - H.pos.x));
    H.anim.guard(0.04);
    this.sound.clang();
    this.stage.freeze(0.05);
    this.stage.shake(0.2);
    this.fx.sparks(H.pos, { n: 14, color: 0xffe2a0, speed: 8 });
    this.fx.ring(H.pos, { color: 0xffe2a0, r: 1.3, sec: 0.3 });
    this.fx.pop(H.pos, '挡', { k: 1.05, color: '#ffe2a0', y: H.tall });
    this.hooks.guard?.();
    await this.clock.wait(0.14);
    if (H.anim.state === 'guard') H.anim.idle(0.3);
  }

  /** 敌人这一回合。next 是演完以后的局面。 */
  async enemy(ev, next) {
    const C = this.clock, fx = this.fx, S = this.stage, H = this.hero;
    this.busy = true;
    const wait = [];
    let spawns = 0, i = 0;
    const group = async () => { await Promise.all(wait.splice(0)); };
    for (; i < ev.length; i++) {
      const e = ev[i];
      const a = e.foe ? this.actors.get(e.foe) : null;
      switch (e.t) {
        case 'awe':
          this.sound.wave();
          for (const x of this.actors.values()) if (x.anim) { x.anim.flinch(1, [-1, 0]); fx.pop(x.pos, '惧', { k: 0.6, color: '#cfd8ff', y: x.tall }); }
          await C.wait(0.4);
          break;
        case 'cut': case 'fall': case 'ward': case 'boom': case 'shove': case 'bump': case 'clang': case 'purse': case 'quell': case 'fallen': case 'broke': case 'retreat': {
          const list = [e];
          while (['cut', 'fall', 'ward', 'boom', 'shove', 'bump', 'clang', 'purse', 'quell', 'fallen', 'broke', 'retreat'].includes(ev[i + 1]?.t)) list.push(ev[++i]);
          await this.burst(list, 0);
          break;
        }
        case 'land': await this.land(e.marks, e.fake); break;
        case 'outwit':
          this.sound.pick();
          fx.pop(H.pos, '识破', { k: 1.6, color: '#ffd257', y: H.tall + 0.2, sec: 1.2 });
          fx.ring(H.pos, { color: 0xffcf4a, r: 1.8, sec: 0.5 });
          if (a) { a.anim?.flinch(1, [-1, 0]); fx.pop(a.pos, '破绽大开', { k: 0.9, color: '#ffd257', y: a.tall, sec: 1.2 }); }
          this.hooks.tell?.('识破了，下一笔功力 ×2');
          await C.wait(0.45);
          break;
        case 'enter': await group(); await this.entrance(foeById(next, e.foe) ?? e); break;
        case 'leave': case 'gone':
          if (!a) break;
          await group();
          if (e.t === 'leave') { fx.pop(a.pos, '走！', { k: 1.3, color: '#fff1dc', y: a.tall, sec: 0.9 }); this.hooks.left?.(a.type); await C.wait(0.3); } else this.sound.blink();
          await this.flee(a);
          break;
        case 'aim': this.sound.draw(); for (const c of [e.cells[0], e.cells[e.cells.length - 1]]) fx.ring(this.pt(c), { color: 0xffb84a, r: 1.1, sec: 0.4 }); await C.wait(0.12); break;
        case 'crack': this.sound.thud(); for (const c of e.cells) { fx.puff(this.pt(c), { n: 5, s: 0.12 }); fx.chips(this.pt(c), { n: 4, color: [0x8b7d74, 0xa3928b], y: 0.1, up: 2 }); } S.shake(0.15); await C.wait(0.12); break;
        case 'crumble': {
          // 连着塌的几格一起掉，地面重铺一次
          const cells = [e.at], later = [];
          while (ev[i + 1] && ['crumble', 'fall', 'move', 'leap', 'quell', 'purse', 'unmark'].includes(ev[i + 1].t)) { const x = ev[++i]; if (x.t === 'crumble') cells.push(x.at); else later.push(x); }
          this.sound.smash();
          S.shake(0.4);
          for (const c of cells) { const p = this.pt(c); fx.puff(p, { n: 12, s: 0.22, speed: 2.4 }); fx.chips(p, { n: 10, color: [0x8b7d74, 0xa3928b, 0x6f635c], y: 0.1, up: 3 }); }
          this.floor(cells.reduce((t, c) => { t[c] = PIT; return t; }, (this.terr ?? this.s.terr).slice()));
          for (const x of later) {
            const who = x.foe ? this.actors.get(x.foe) : null;
            if (x.t === 'fall' && who) { who.gone = true; if (who.badge) who.badge.s.visible = false; who.ring(null); wait.push(C.run(0.4, (u) => { who.root.position.y = -2.2 * u * u; }).then(() => this.drop(who))); } else if (x.t === 'move' && who) wait.push(who.go(x.to, { style: 'hop', sec: 0.3 }));
            else if (x.t === 'leap') { H.faceCell(x.to); wait.push(H.go(x.to, { style: 'hop', sec: 0.32 })); }
          }
          await C.wait(0.3);
          break;
        }
        case 'plant': this.plant(e.at, true); break;
        case 'hurt': await this.heroHurt(e); break;
        case 'block': await this.heroBlock(e); break;
        case 'riposte': {
          if (!a) break;
          H.faceCell(a.cell);
          H.anim.play(RIPOSTE[H.fig.style], { startAt: -0.05, speed: 1.6 });
          if (H.fig.style === 'bow') { this.sound.loose(); fx.shoot(H.pos, a.pos, { sec: 0.08 }); } else fx.slash(H.pos, H.wantYaw, { r: 1.7, color: 0xffe2a0 });
          await C.wait(0.08);
          break;
        }
        case 'atk': if (a) await this.attack(a, e); break;
        case 'move': if (a) { const far = this.B.dist(a.cell, e.to) > 1; a.faceCell(e.to); wait.push(a.go(e.to, { style: a.type === 'ye' ? 'blink' : 'run', sec: far ? 0.36 : 0.26 }).then(() => a.faceDir(e.dir))); if (a.type === 'ye') this.sound.blink(); else this.sound.step(); } break;
        case 'face': a?.faceDir(e.dir); break;
        case 'wind': if (a) { a.sync(foeById(next, a.id) ?? { hp: a.hp, mad: true, stun: 0, poison: 0, ward: 0, wind: 1 }); this.sound.windup(); fx.pop(a.pos, '蓄', { k: 0.9, color: '#ffb84a', y: a.tall }); } break;
        case 'lob': if (a) { a.faceCell(e.to); a.anim.play('slash', { speed: 1.2 }); this.sound.lob(); const to = this.pt(e.to); this.hot = this.hot ?? []; wait.push(fx.lob(a.pos, to, 0.42).then(() => this.jar(e))); } break;
        case 'bless': if (a) { const b = this.actors.get(e.to); a.anim.play('snap', {}); if (b) { fx.ring(b.pos, { color: 0x9fe3f0, r: 1.1 }); b.ward = true; b.show(b.hp, b.mad ? 'mad' : 'calm'); } this.sound.bless(); } break;
        case 'cast': if (a) { await group(); await this.cast(a, e); } break;
        case 'dash': if (a) { await this.bossDash(a, e); } break;
        case 'rage': if (a) { await group(); S.push(this.world(a.pos), 1.45); this.sound.rage(); fx.ring(a.pos, { color: 0xff5a38, r: 2.4, sec: 0.6 }); fx.pop(a.pos, '怒', { k: 1.7, color: '#ff6a4a', y: a.tall }); S.shake(0.5); await C.wait(0.55); S.pull(); } break;
        case 'spawn': {
          const f = foeById(next, e.foe) ?? { id: e.foe, type: e.type, at: e.at, hp: e.hp, dir: 3, mad: false, stun: 0, poison: 0, ward: 0, wind: 0 };
          await group();
          this.spawn(f, true, spawns++ * 0.05);
          break;
        }
        case 'item': this.item(e, true); break;
        case 'mad':
          if (spawns) { await C.wait(0.3 + spawns * 0.05); spawns = 0; }
          if (this.actors.get(e.foe)) {
            const x = this.actors.get(e.foe);
            x.mad = true;
            x.anim?.calm(false);
            x.ring(0xd8452c);
            x.show(x.hp, 'mad');
            x.squash(0.2);
            x.faceCell(H.cell);
            fx.pop(x.pos, '！', { k: 1.0, color: '#ff6a4a', y: x.tall + 0.1, sec: 0.6 });
            this.sound.mad();
            await C.wait(0.09);
          }
          break;
        case 'guard': fx.ring(H.pos, { color: 0xffe2a0, r: 1.2 }); this.hooks.guard?.(); break;
        case 'tired': if (a) { fx.pop(a.pos, '力竭', { k: 1.1, color: '#ffd257', y: a.tall, sec: 1.3 }); fx.puff(a.pos, { n: 6, y: 1.4 }); await C.wait(0.5); } break;
        default: break;
      }
    }
    await group();
    if (spawns) await C.wait(0.3 + spawns * 0.05);
    // 对一遍账：画面上的人和局面必须一样
    this.settle(next);
    this.busy = false;
  }
  settle(s) {
    for (const f of s.foes) {
      let a = this.actors.get(f.id);
      if (!a || a.gone) a = this.spawn(f, false);
      if (a.cell !== f.at) a.place(f.at);
      a.faceDir(f.dir);
      if (a.badge) a.badge.s.visible = true;
      a.sync(f);
    }
    for (const [id, a] of this.actors) if (!foeById(s, id) && !a.gone) this.drop(a);
    this.terr = s.terr;
    if ([...this.flags.keys()].some((c) => !s.flags.includes(c)) || s.flags.length !== this.flags.size) this.plant(s.flags);
    for (const at of [...this.items.keys()]) if (!s.items.some((i) => i.at === at)) this.unitem(at);
    for (const it of s.items) if (!this.items.has(it.at)) this.item(it);
    const H = this.hero;
    if (H.cell !== s.hero.at) H.place(s.hero.at);
  }

  /** 对头进场：从墙头上砸下来，全场一震，名字打在屏幕上。 */
  async entrance(f) {
    const C = this.clock, fx = this.fx, S = this.stage;
    const a = this.spawn(f, false);
    const p = this.pt(f.at);
    a.badge.s.visible = false;
    a.ring(null);
    if (a.slit) a.slit.visible = false;
    a.at(p.x, p.z, 7);
    this.sound.rage();
    S.push(this.world(p), 1.5);
    await C.run(0.42, (u) => a.at(p.x, p.z, 7 * (1 - u * u)));
    a.at(p.x, p.z);
    this.sound.smash();
    S.shake(0.9);
    S.wave(a.pos, 1.1);
    S.freeze(0.08);
    fx.ring(p, { color: 0xffd9b0, r: 3.2, sec: 0.5 });
    fx.puff(p, { n: 18, s: 0.28, speed: 4.6 });
    fx.scars.add(3, p.x, p.z, { yaw: Math.random() * 6.283, len: 3.8, sec: 14 });
    a.squash(0.24);
    for (const x of this.actors.values()) if (x !== a && x.anim && !x.gone) x.anim.flinch(0.7, [-1, 0]);
    a.anim.play(a.fig.style === 'spear' ? 'sweep' : 'heavy', { startAt: -0.3, speed: 0.9 });
    this.hooks.enter?.(f.type);
    await C.wait(1.15);
    a.badge.s.visible = true;
    a.sync(f);
    S.pull();
  }
  /** 一纵身出了场子。 */
  async flee(a) {
    const C = this.clock, x0 = a.pos.x, z0 = a.pos.z, port = this.stage.portrait;
    const dx = port ? (x0 < 0 ? -1 : 1) : x0 < 0 ? -0.6 : 0.6, dz = port ? 0 : -1;
    a.gone = true;
    a.ring(null);
    if (a.badge) a.badge.s.visible = false;
    if (a.slit) a.slit.visible = false;
    a.face(Math.atan2(-dz, dx));
    a.anim?.run(0.06);
    this.sound.hop();
    this.fx.puff(a.pos, { n: 8, s: 0.18 });
    await C.run(0.55, (u) => { a.at(x0 + dx * 8 * u, z0 + dz * 8 * u, Math.sin(u * Math.PI * 0.6) * 4.2); a.fig?.setOpacity(1 - Math.max(0, u - 0.7) / 0.3); });
    this.drop(a);
  }
  /** 看破：虚的那一招散掉，真的亮起来。 */
  async read(id, s) {
    const a = this.actors.get(id);
    this.busy = true;
    this.sound.pick();
    if (a) { this.fx.ring(a.pos, { color: 0x9ff2ea, r: 2.2, sec: 0.5 }); this.fx.pop(a.pos, '看破', { k: 1.1, color: '#b8fff8', y: a.tall, sec: 0.9 }); a.anim?.flinch(0.6, [-1, 0]); }
    this.idle(s);
    this.busy = false;
  }

  async attack(a, e) {
    const C = this.clock, fx = this.fx;
    const st = a.fig.style;
    const from = a.pos, to = this.pt(e.to);
    a.turning = 30;
    a.faceCell(e.to);
    const yaw = a.wantYaw;
    if (e.kind === 'shot') {
      a.anim.play('snap', { startAt: -0.16, speed: 1.3, fade: 0.06 });
      await C.wait(0.13);
      this.sound.loose();
      await fx.shoot(from, to, { sec: 0.12 });
    } else {
      const clip = st === 'spear' ? 'thrust' : a.type === 'jia' ? 'heavy' : 'slash';
      this.trace(a, 0xffb48a, 0.5);
      const t = a.anim.play(clip, { startAt: -0.2, speed: 1.35, fade: 0.06 });
      const x0 = from.x, z0 = from.z, dx = to.x - x0, dz = to.z - z0, l = Math.hypot(dx, dz) || 1;
      const lunge = st === 'spear' ? 0.35 : 0.55;
      C.run(0.3, (u) => { const k = Math.sin(u * Math.PI) * lunge; a.at(x0 + (dx / l) * k, z0 + (dz / l) * k); });
      await C.wait(Math.max(0.05, t - 0.02));
      this.sound.swing();
      if (st === 'spear') fx.cut({ x: x0 + dx * 0.55, z: z0 + dz * 0.55 }, yaw, { len: l * 0.6, w: 0.09, color: 0xffd0b0, tilt: 0 });
      else fx.slash(a.pos, yaw, { r: 1.55, color: 0xffd9c0, power: 1.4, sec: 0.2 });
      await C.wait(0.03);
    }
    if (e.decoy) fx.pop(to, '空', { k: 0.8, color: '#c9b0ff', y: 1.6 });
    a.turning = 14;
  }

  /** 上一回合标好的地方落下来。fake：虚的那一招，散掉。 */
  async land(marks, fake = []) {
    const C = this.clock, fx = this.fx, S = this.stage;
    for (const c of new Set(fake.map((m) => m.cell))) if (!marks.some((m) => m.cell === c)) fx.puff(this.pt(c), { n: 2, s: 0.14, color: 0xb79af0, a: 0.4 });
    const by = new Map();
    for (const m of marks) { const k = `${m.by}|${m.kind}`; if (!by.has(k)) by.set(k, []); by.get(k).push(m); }
    for (const list of by.values()) {
      const kind = list[0].kind, a = this.actors.get(list[0].by);
      const cells = [...new Set(list.map((m) => m.cell))];
      if (kind === 'chop' || kind === 'ram') {
        // 屠三刀的劈和扫、铁山的冲和砸：人先动，地跟着裂
        const mid = cells.reduce((o, c) => ({ x: o.x + this.B.x[c] / cells.length, z: o.z + this.B.z[c] / cells.length }), { x: 0, z: 0 });
        if (a) {
          a.turning = 30;
          a.face(Math.atan2(-(mid.z - a.pos.z), mid.x - a.pos.x + 1e-4));
          this.trace(a, 0xffb48a, 0.5);
          a.anim.play('heavy', { startAt: -0.2, speed: 1.3, fade: 0.05 });
        }
        await C.wait(0.15);
        this.sound.smash();
        S.shake(0.6);
        if (a) { S.wave(a.pos, 0.7); fx.slash(a.pos, a.wantYaw, { r: 2.5, color: 0xffc89a, power: 2, sec: 0.28, wide: cells.length > 5 }); }
        for (const c of cells) { fx.chips(this.pt(c), { n: 4, color: [0x8b7d74, 0xa3928b], y: 0.1, up: 4 }); fx.puff(this.pt(c), { n: 2, s: 0.14 }); }
        fx.scars.add(3, mid.x, mid.z, { yaw: Math.random() * 6.283, len: 3, sec: 9 });
        await C.wait(0.12);
        if (a) a.turning = 14;
      } else if (kind === 'knife') {
        if (a) a.anim.play('slash', { startAt: -0.1, speed: 1.6, fade: 0.05 });
        await C.wait(0.08);
        this.sound.loose();
        if (a) await Promise.all(cells.map((c) => { const p = this.pt(c), d = this.B.dist(a.cell, c); return C.wait(d * 0.035).then(() => { fx.cut(p, Math.atan2(-(p.z - a.pos.z), p.x - a.pos.x), { len: 0.9, w: 0.08, color: 0xdfe8ff, y: 0.9, tilt: 0, sec: 0.2 }); fx.sparks(p, { n: 3, color: 0xdfe8ff, y: 0.5 }); }); }));
        await C.wait(0.08);
      } else if (kind === 'crack') {
        await C.wait(0.02);
      } else if (kind === 'smash') {
        if (a?.anim) a.anim.play('heavy', { startAt: -0.16, speed: 1.3, fade: 0.05 });
        await C.wait(0.12);
        this.sound.smash();
        S.shake(0.6);
        if (a) { fx.ring(a.pos, { r: 2.6, color: 0xffd9b0, sec: 0.4 }); fx.puff(a.pos, { n: 14, s: 0.24, speed: 4 }); fx.scars.add(3, a.pos.x, a.pos.z, { yaw: Math.random() * 6.283, len: 3.6, sec: 11 }); S.wave(a.pos, 0.8); }
        for (const c of cells) fx.chips(this.pt(c), { n: 4, color: [0x8b7d74, 0xa3928b], y: 0.1, up: 4 });
        await C.wait(0.08);
      } else if (kind === 'bomb') {
        this.unjar(list[0].by);
        this.sound.boom();
        const mid = cells.reduce((o, c) => ({ x: o.x + this.B.x[c] / cells.length, z: o.z + this.B.z[c] / cells.length }), { x: 0, z: 0 });
        fx.boom(mid, 1.25);
        await C.wait(0.12);
      } else if (kind === 'spear') {
        if (a) { a.anim.play('sweep', { startAt: -0.16, speed: 1.2, fade: 0.05 }); S.push(this.world(a.pos), 1.15); }
        await C.wait(0.14);
        this.sound.smash();
        S.shake(0.5);
        if (a) for (const c of cells) {
          const d = this.B.dist(a.cell, c);
          C.wait(d * 0.022).then(() => { const p = this.pt(c); fx.cut(p, Math.atan2(-(p.z - a.pos.z), p.x - a.pos.x), { len: 1.1, w: 0.2, color: 0xffc070, y: 0.6, tilt: 0, sec: 0.28 }); fx.chips(p, { n: 3, color: [0x8b7d74, 0xa3928b], y: 0.1, up: 3 }); });
        }
        await C.wait(0.22);
        S.pull();
      } else if (kind === 'arrow') {
        this.sound.rain();
        await Promise.all(cells.map((c, i) => C.wait(i * 0.018).then(() => { const p = this.pt(c); fx.drop({ x: p.x + 0.25, z: p.z - 0.15 }, 0.2); return fx.drop({ x: p.x - 0.25, z: p.z + 0.2 }, 0.24); })));
        S.shake(0.3);
      } else if (kind === 'blade') {
        // 柳疏风的那一笔：人在 dash 里动，这里先落刀光
        this.sound.wave();
        for (let i = 0; i < cells.length; i++) {
          const p = this.pt(cells[i]);
          C.wait(i * 0.028).then(() => fx.cut(p, i * 1.1, { len: 1.6, w: 0.16, color: 0xe6f4ff, sec: 0.26 }));
        }
        await C.wait(cells.length * 0.028 + 0.06);
      }
    }
  }
  async cast(a, e) {
    const C = this.clock, fx = this.fx;
    this.sound.cast();
    a.faceCell(this.hero.cell);
    fx.ring(a.pos, { color: 0xffb84a, r: 1.8, sec: 0.5 });
    if (e.kind === 'rain') { a.anim.play('power', { startAt: -0.4, speed: 1.1 }); await C.wait(0.34); this.sound.loose(); for (let k = 0; k < 6; k++) fx.bits.add({ k: 1, x: a.pos.x, y: 1.6, z: a.pos.z, vx: (Math.random() - 0.5) * 3, vy: 14, vz: (Math.random() - 0.5) * 2, g: 2, s: 0.07, life: 0.5, c: 0xffe2a0 }); }
    else a.anim.play(CAST[a.fig.style], { speed: 1 });
    await C.wait(0.2);
  }
  async bossDash(a, e) {
    const C = this.clock, fx = this.fx;
    a.turning = 40;
    a.anim.run(0.04);
    this.sound.dash();
    if (e.path.length === 2 && this.B.dist(e.path[0], e.path[1]) > 1) {
      // 铁山跳起来砸
      a.faceCell(e.path[1]);
      await a.go(e.path[1], { style: 'hop', sec: 0.4 });
      this.sound.smash();
      this.stage.shake(0.6);
      fx.puff(a.pos, { n: 14, s: 0.24, speed: 4 });
      a.turning = 14;
      a.anim.idle(0.3);
      return;
    }
    for (let i = 1; i < e.path.length; i++) {
      const p = this.pt(e.path[i - 1]), q = this.pt(e.path[i]);
      a.face(Math.atan2(-(q.z - p.z), q.x - p.x));
      fx.bits.add({ k: 2, x: p.x, y: 0.8, z: p.z, g: 0, s: 0.4, grow: 0.6, a: 0.5, life: 0.3, c: 0xdfeaf0 });
      await C.run(0.05, (u) => { a.at(lerp(p.x, q.x, u), lerp(p.z, q.z, u)); a.anim.advance(0.3); });
    }
    a.cell = e.path[e.path.length - 1];
    a.anim.hold(FINISH.sword, 0.08);
    fx.puff(a.pos, { n: 6 });
    a.turning = 14;
    await C.wait(0.1);
    a.anim.idle(0.3);
  }
  /** 火药罐落地以后留在那，下一回合才炸。 */
  jar(e) {
    const p = this.pt(e.to);
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), new THREE.MeshStandardMaterial({ color: 0x33313a, flatShading: true, roughness: 0.45, emissive: 0xff5a20, emissiveIntensity: 0.4 }));
    m.position.set(p.x + 0.5, 0.17, p.z + 0.32);
    m.castShadow = true;
    this.fx.root.add(m);
    this.jars = this.jars ?? new Map();
    this.jars.set(e.foe, m);
  }
  unjar(id) { const m = this.jars?.get(id); if (m) { m.removeFromParent(); this.jars.delete(id); } }

  /** 狐狸先挪一步。 */
  async hop(ev) {
    this.busy = true;
    this.sound.hop();
    this.hero.faceCell(ev[0].to);
    await this.hero.go(ev[0].to, { style: 'hop', sec: 0.28 });
    this.hero.squash(0.14);
    this.fx.puff(this.hero.pos, { n: 4, s: 0.12 });
    this.busy = false;
  }

  /** 赢了：剩下的一哄而散。 */
  async rout() {
    const C = this.clock;
    this.idleMarks();
    for (const a of this.actors.values()) {
      if (a.gone) continue;
      a.gone = true;
      a.ring(null);
      if (a.badge) a.badge.s.visible = false;
      if (!a.fig) continue;
      const dx = a.pos.x - this.hero.pos.x, dz = a.pos.z - this.hero.pos.z, l = Math.hypot(dx, dz) || 1;
      const x0 = a.pos.x, z0 = a.pos.z;
      a.face(Math.atan2(-dz, dx));
      a.anim.calm(false, 0);
      a.anim.run(0.08);
      C.wait(Math.random() * 0.25).then(() => C.run(0.7, (u) => { a.at(x0 + (dx / l) * u * 6, z0 + (dz / l) * u * 6); a.anim.advance(0.12); if (u > 0.55) a.fig.setOpacity(1 - (u - 0.55) / 0.45); })).then(() => this.drop(a));
    }
    // 收刀：镜头落下来，主角站在自己打完的场子里
    const S = this.stage, p = this.world(this.hero.pos, 0), port = S.portrait;
    const shot = { target: p.setY(port ? 1.6 : 1.5), dist: port ? 16 : 11, pitch: 7, yaw: p.x > 0 ? -16 : 16, fov: 34, rate: 2.6, sway: 1.2 };
    S.pull();
    S.act(shot);
    this.hero.face(-Math.PI / 2 + (port ? -Math.PI / 2 : 0) + (p.x > 0 ? 0.35 : -0.35));
    this.hero.anim.hold(SHEATH[this.hero.fig.style], 0.3);
    await C.wait(1.5);
  }
}
