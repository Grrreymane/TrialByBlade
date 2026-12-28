// 打一场：接手指，管规则和画面之间的来回。画一笔 → 演出来 → 敌人动 → 又到你。
import { begin, step, finish, cloneStroke, enemyPhase, hop, hopCells, foeAt, guesses, canRead, read, unsure, ultCost } from '../game/battle.js';
import { FOES } from '../game/foes.js';
import { ultOf } from '../game/heroes.js';
import { plot, strokes } from '../game/search.js';
import { short } from '../game/num.js';
import { report } from '../view/clock.js';

export class Fight {
  /** o: {view, hud, stage, sound, el 接手指的那一层} */
  constructor(o) {
    Object.assign(this, o);
    this.mode = 'off';
    this.cmd = [];
    this.c = null;
    this.down = null;
    const el = this.el;
    el.addEventListener('pointerdown', (e) => this.press(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    for (const k of ['pointerup', 'pointercancel']) el.addEventListener(k, (e) => this.release(e, k === 'pointercancel'));
    el.addEventListener('pointerleave', () => this.hud.foe(null));
    window.addEventListener('keydown', (e) => this.key(e));
  }

  /** 开打。opts: {scene, seed, arts, boss, undo 能悔几次, guide 教学步骤, onEnd(s, 剩几次悔棋), onUndo} */
  start(s, opts) {
    this.opts = opts;
    this.s = s;
    this.past = [];
    this.undoLeft = opts.undo ?? 0;
    this.view.load(s, opts.scene, opts.seed);
    this.view.arrive(opts.boss?.title ? 2.1 : 1.6);
    this.hud.setup(s, opts.arts ?? {}, opts.boss);
    this.hud.show(true);
    this.hud.el.classList.toggle('away', this.stage.flying > 0);
    this.stage.onLand = () => { this.hud.el.classList.remove('away'); if (s.turn === 1) this.hud.banner(s.plan.scene); };
    this.ready();
  }
  stop() {
    this.mode = 'off';
    this.token = null;
    this.s = null;
    this.drop();
    this.hud.show(false);
  }

  ready() {
    this.mode = 'plan';
    this.ultOn = false;
    this.view.clock.rate = 1;
    this.drop();
    this.opts.guide?.turn(this);
    if (!this.opts.guide) this.introduce();
    // 头一回碰上虚实：说一声
    if (this.opts.isNew?.('feint') && this.s.marks.some((m) => unsure(this.s, m))) { this.opts.met('feint'); this.hud.tell('一橙一紫，只有一招是真的', 3.4); }
  }
  /** 头一回碰到的敌人：在他头上写一句他会干什么，过一会儿自己收掉。 */
  introduce() {
    clearTimeout(this.introT);
    const f = this.s.foes.find((x) => this.opts.isNew?.(x.type));
    if (!f) return;
    this.opts.met(f.type);
    const late = this.s.turn === 1 && this.s.plan.scene ? 2600 : 0; // 先让报场面的那块牌子说完
    this.introT = setTimeout(() => {
      if (this.mode !== 'plan' || this.cmd.length) return;
      this.peek(f.at);
      this.introT = setTimeout(() => this.hud.foe(null), 3600);
    }, 500 + late + this.stage.flying * 1000);
  }
  hint() { return { c: this.c, after: this.c && this.cmd.length ? this.after : null, undo: this.undoLeft && this.past.length ? this.undoLeft : 0, ult: this.ultOn, play: this.mode !== 'plan' }; }
  sync() { if (this.s) { this.hud.sync(this.s, this.hint()); this.reading(); } }
  /** 谁的招还没看破：键挂在他身边。 */
  target() { return this.mode === 'plan' && !this.cmd.length ? this.s.foes.find((f) => canRead(this.s, f)) ?? null : null; }
  reading() {
    const f = this.target(), a = f && this.view.actors.get(f.id);
    if (!a) { this.hud.reading(null); return; }
    const p = this.stage.toScreen(this.view.world(a.pos, 0));
    this.hud.reading({ x: p.x, y: p.y + 14 });
  }
  async read() {
    const f = this.target(), r = f && read(this.s, f.id);
    if (!r) return;
    this.past.push(this.s);
    this.s = r.s;
    this.hud.reading(null);
    await this.view.read(f.id, r.s);
    this.drop();
  }

  /** 这一笔不要了。 */
  drop() {
    this.c = null;
    this.cmd = [];
    this.hud.point(null);
    this.opts?.guide?.draw(null);
    if (this.mode === 'plan') this.view.idle(this.s, this.s.hero.hopped ? [] : hopCells(this.s));
    this.sync();
  }

  /** 演一段。画面万一出错，不能把这一局卡死：直接摆成演完的样子（s），接着打。 */
  async show(play, s) {
    try { await play(); } catch (e) {
      report(e);
      this.view.load(s, this.opts.scene, this.opts.seed);
    }
  }

  // ---------- 手指 ----------

  cellAt(e, tight = 0) {
    const r = this.el.getBoundingClientRect();
    // 人是立着的：按半人高的那个平面算，点脚下、点身上都落在同一格
    const p = this.stage.ground(e.clientX - r.left, e.clientY - r.top, 0.5);
    const B = this.view.B;
    let best = -1, bd = tight || 1.15;
    for (let i = 0; i < B.n; i++) {
      const d = Math.hypot(B.x[i] - p.x, B.z[i] - p.z);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  press(e) {
    if (this.stage.flying) { this.stage.land(); return; } // 镜头还没落定：点一下就落
    if (this.mode === 'play') { this.view.clock.rate = 3.2; this.hud.el.classList.add('hurry'); return; }
    if (this.mode !== 'plan' || (e.button ?? 0) > 0) return;
    this.sound.wake();
    clearTimeout(this.introT);
    this.hud.foe(null);
    this.hud.scene.classList.remove('on');
    this.el.setPointerCapture?.(e.pointerId);
    const cell = this.cellAt(e);
    this.down = { cell, x: e.clientX, y: e.clientY, moved: false, id: e.pointerId, t: performance.now(), had: this.cmd.length };
    if (cell < 0) return;
    if (cell === this.s.hero.at && this.cmd.length) { this.drop(); }
    else if (this.cmd.length && cell !== this.c.at) this.down.other = true;
    // 按住一个敌人不动：看他是谁
    clearTimeout(this.holdT);
    this.holdT = setTimeout(() => { if (this.down && !this.down.moved) { this.down.peek = this.peek(cell); } }, 380);
  }

  move(e) {
    if (this.mode !== 'plan') return;
    if (!this.down) { if (e.pointerType === 'mouse') this.peek(this.cellAt(e), true); return; }
    if (e.pointerId !== this.down.id) return;
    if (Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 9) this.down.moved = true;
    if (!this.down.moved) return;
    this.hud.foe(null);
    const cell = this.cellAt(e, 0.76);
    if (cell < 0 || cell === this.down.last) return;
    this.down.last = cell;
    if (!this.cmd.length || this.down.other) {
      // 从自己身上（或者紧挨着的地方）拖出来
      const from = this.down.cell, me = this.s.hero.at;
      if (this.down.other) { this.drop(); this.down.other = false; }
      if (from !== me && this.view.B.dist(from, me) !== 1) return;
      this.open();
      if (from !== me) this.extend(from);
    }
    this.extend(cell);
  }

  release(e, cancel) {
    clearTimeout(this.holdT);
    const d = this.down;
    this.down = null;
    if (this.mode !== 'plan' || !d) return;
    if (cancel) { this.drop(); return; }
    if (d.peek) { this.hud.foe(null); return; }
    if (!d.moved) { this.tap(d.cell, d); return; }
    if (this.cmd.length) this.tryGo();
  }

  /** 点一下：狐狸先挪；别的替你连一条到那格的路，再点一下就走。 */
  tap(cell, d) {
    if (cell < 0) { this.drop(); return; }
    if (this.cmd.length) {
      if (cell === this.c.at || cell === this.cmd[this.cmd.length - 1]) { this.tryGo(); return; }
    }
    if (cell === this.s.hero.at) { this.drop(); if (!d.had) this.hud.tell('从自己身上拖出一条线'); return; }
    if (hopCells(this.s).includes(cell) && !this.cmd.length) { this.doHop(cell); return; }
    this.auto(cell);
  }
  auto(cell) {
    const all = strokes({ ...this.s, hero: { ...this.s.hero, hopped: true } }, 2600, this.ultOn).filter((m) => (this.s.hero.kind === 'fox' ? m.path[m.path.length - 1] : m.end) === cell && m.path.length > 1);
    this.drop();
    if (!all.length) { this.sound.no(); this.hud.tell(foeAt(this.s, cell) ? '一笔过不去' : '走不到'); return; }
    const m = all.reduce((a, b) => (b.v > a.v ? b : a));
    this.open();
    for (const k of m.path.slice(1)) this.extend(k, true);
    this.update();
  }

  open() {
    this.c = begin(this.s, this.ultOn);
    this.cmd = [];
    this.sound.touch();
  }
  /** 照 cmd 从头再画一遍。 */
  redo() {
    const list = this.cmd;
    this.c = begin(this.s, this.ultOn);
    this.cmd = [];
    for (const k of list) if (step(this.c, k) === '') this.cmd.push(k);
  }
  extend(cell, quiet = false) {
    if (!this.c) return;
    const prev = this.cmd.length > 1 ? this.cmd[this.cmd.length - 2] : this.c.from;
    if (this.cmd.length && cell === prev) {
      // 往回拖：收一步
      this.cmd.pop();
      this.redo();
      this.sound.back(this.c.cuts);
      this.update();
      return;
    }
    const last = this.cmd[this.cmd.length - 1];
    if (cell === last || cell === this.c.at) return;
    const B = this.view.B;
    let why = '';
    for (let k = 0; k < 7 && this.c.at !== cell; k++) {
      // 手指划得快，中间跳过去的格子补上：每次挑离目标最近的邻格
      let n = -1, bd = 1e9;
      if (B.dist(this.c.at, cell) === 1) n = cell;
      else for (let d = 0; d < 6; d++) {
        const m = B.next(this.c.at, d);
        if (m < 0) continue;
        const v = B.dist(m, cell) * 10 + Math.hypot(B.x[m] - B.x[cell], B.z[m] - B.z[cell]);
        if (v < bd) { bd = v; n = m; }
      }
      if (n < 0) break;
      const cuts = this.c.cuts;
      why = step(this.c, n);
      if (why) break;
      this.cmd.push(n);
      if (!quiet) this.sound.add(this.c.cuts, this.c.cuts > cuts);
      if (this.c.done) break;
    }
    if (why && !quiet) this.bad(why);
    if (!quiet) this.update();
  }
  bad(why) {
    if (this.badWhy === why && performance.now() - (this.badT ?? 0) < 700) return;
    this.badWhy = why;
    this.badT = performance.now();
    if (why === 'qi') { this.hud.kick(this.hud.qi); this.sound.no(); }
    else if (why === 'bend') { this.sound.no(); this.hud.tell(this.s.hero.kind === 'fox' ? '箭拐不了这么急' : '冲起来拐不了这么急'); }
  }

  /** 画了一段：路线、头上的数、停下来会怎样，全部刷新。 */
  update() {
    if (!this.c) return;
    const c = this.c;
    if (!this.cmd.length) {
      this.view.idle(this.s, this.s.hero.hopped ? [] : hopCells(this.s));
      this.hud.point(null);
      this.sync();
      return;
    }
    const r = finish(cloneStroke(c));
    this.after = r.s;
    this.opts.guide?.draw(c);
    const after = this.view.plan(c, r.s, this.s);
    const loss = after.dmg + (this.s.hero.hp - r.s.hero.hp);
    const B = this.view.B;
    const w = this.view.world({ x: B.x[c.at], z: B.z[c.at] }, 0);
    const p = this.stage.toScreen(w);
    this.hud.point({ x: p.x, y: p.y - (this.stage.portrait ? 96 : 108) }, { pow: c.pow, from: c.start, n: c.kills, every: c.every, left: c.next - c.kills, loss, maybe: after.maybe });
    this.sync();
  }

  tryGo() { this.go(); }

  // ---------- 键 ----------

  key(e) {
    if (this.mode !== 'plan' || e.repeat) return;
    if (e.key === 'Escape') this.drop();
    else if (e.key === ' ') { e.preventDefault(); if (this.cmd.length) this.tryGo(); else this.guard(); }
    else if (e.key === 'z') this.undo();
    else if (e.key === 'q') this.ult();
  }
  ult() {
    if (this.mode !== 'plan' || this.s.hero.ult < ultCost(this.s)) return;
    this.ultOn = !this.ultOn;
    this.sound.ult(this.ultOn);
    this.drop();
    if (this.ultOn) {
      const u = ultOf(this.s.hero.kind, this.s.hero.skill);
      this.view.fx.ring(this.view.hero.pos, { color: 0xffb84a, r: 1.8, sec: 0.5 });
      this.hud.tell(`${u.name}：${u.text(this.s.hero.ultLv)}`, 2.6);
    }
  }
  guard() {
    if (this.mode !== 'plan') return;
    this.drop();
    this.c = begin(this.s, false);
    this.go();
  }
  async undo() {
    if (this.mode !== 'plan' || !this.past.length || this.undoLeft <= 0) return;
    this.undoLeft--;
    this.opts.onUndo?.(this.undoLeft);
    this.back();
  }
  back() {
    this.s = this.past.pop();
    this.view.load(this.s, this.opts.scene, this.opts.seed);
    this.sound.undo();
    this.hud.last = {};
    this.opts.onTurn?.(this.s);
    this.ready();
  }

  async doHop(cell) {
    const r = hop(this.s, cell);
    if (!r) return;
    this.past.push(this.s);
    this.mode = 'play';
    this.view.idleMarks();
    await this.show(() => this.view.hop(r.ev), r.s);
    this.s = r.s;
    this.mode = 'plan';
    this.drop();
  }

  async go() {
    const before = this.s;
    const c = this.c;
    this.past.push(before);
    if (this.past.length > 40) this.past.shift();
    this.mode = 'play';
    this.hud.point(null);
    this.hud.reading(null);
    this.hud.scene.classList.remove('on');
    this.hud.el.classList.remove('hurry');
    const r = finish(c);
    this.hud.sync(before, { play: true, c });
    this.c = null;
    this.cmd = [];
    const token = (this.token = {});
    await this.show(() => this.view.stroke(r.ev, before, r.s), r.s);
    if (this.token !== token) return;
    this.s = r.s;
    this.hud.sync(r.s, { play: true });
    this.opts.guide?.after?.(r);
    if (r.s.over) { this.end(); return; }
    const n = enemyPhase(r.s, guesses(r.s) ? plot : null);
    await this.show(() => this.view.enemy(n.ev, n.s), n.s);
    if (this.token !== token) return;
    this.s = n.s;
    if (n.s.over) { this.end(); return; }
    this.opts.onTurn?.(n.s);
    this.ready();
  }

  async end() {
    this.mode = 'over';
    this.sync();
    this.view.clock.rate = 1;
    if (this.s.over === 'win') { this.sound.win(); this.hud.show(false); await this.show(() => this.view.rout(), this.s); }
    this.opts.onEnd(this.s, this.undoLeft);
  }
  /** 输了还能悔一步：回到上一手。 */
  rescue() {
    if (!this.past.length || this.undoLeft <= 0) return false;
    this.undoLeft--;
    this.opts.onUndo?.(this.undoLeft);
    this.back();
    return true;
  }

  /** 看一眼这个敌人。 */
  peek(cell, hover = false) {
    const f = cell >= 0 ? foeAt(this.s, cell) : null;
    if (!f) { this.hud.foe(null); return false; }
    if (hover && this.peeked === f.id && this.hud.tip.classList.contains('on')) return true;
    this.peeked = f.id;
    const a = this.view.actors.get(f.id);
    if (!a) return false;
    const extra = [];
    if (f.stun > 0) extra.push('定住了');
    if (f.poison > 0) extra.push(`中毒，每回合掉 ${short(f.poison)}`);
    if (f.ward > 0) extra.push('有护体，挡一下');
    if (!f.mad && FOES[f.type].atk) extra.push('还没发怒，不会打你');
    if (f.left > 0) extra.push(`再过 ${f.left} 回合就溜`);
    if (f.bare) extra.push('破绽大开，下一下翻倍');
    if (f.lives) extra.push(`还要破 ${f.lives} 次`);
    const spot = (o, high) => { const top = this.stage.toScreen(this.view.world(o.pos, high)), foot = this.stage.toScreen(this.view.world(o.pos, 0)); return { x: top.x, top: top.y, foot: foot.y }; };
    this.hud.foe(f, extra, spot(a, a.tall + 0.5), spot(this.view.hero, 1.9));
    return true;
  }
}
