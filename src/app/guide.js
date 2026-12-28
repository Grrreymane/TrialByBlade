// 第一场就是教学：先拖过三个草人（一个要靠上一个的功力才斩得倒），再来真的。提示一共五句，照着做完就没了。
import { board } from '../game/hex.js';
import { newBattle, addFoe } from '../game/battle.js';
import { best, strokes } from '../game/search.js';
import { W, H, START, LADDER } from '../game/plans.js';
import { HEROES } from '../game/heroes.js';
import { EDGE } from '../game/run.js';
import { h } from '../ui/dom.js';

const DUMMY = [[0, 2], [1, 5], [0, 9]]; // 三个草人：[从上一个往哪边, 功力]
/** 教学用的那一局面。 */
export function guideBattle(hero, seed) {
  const B = board(W, H), hp = HEROES[hero].hp;
  const s = newBattle({ w: W, h: H, seed, act: 0, mods: {}, hero: { kind: hero, at: START, hp, max: hp, edge: EDGE, qiMax: HEROES[hero].qi },
    plan: { goal: 'count', target: 18, crowd: 0, flow: 0, base: EDGE, tiers: LADDER[0], table: [['lou', 1]], mad: [0], open: true } });
  let c = START;
  for (const [d, n] of DUMMY) { c = B.next(c, d); addFoe(s, 'cao', c, n); }
  return s;
}

/** 示范用的一笔：斩满五个，震得开，停得还安全；挑最长的。 */
const climb = (s) => strokes(s, 1500).filter((m) => m.kills >= 5 && !m.inc && !m.lost).sort((a, b) => b.kills - a.kills || a.path.length - b.path.length)[0];

const FINGER = '<svg viewBox="0 0 64 64" width="64" height="64"><circle cx="24" cy="14" r="12" fill="none" stroke="#fff3d8" stroke-width="3" opacity=".8"/><path d="M20 14c0-5 8-5 8 0v18l14 3c5 1 7 4 6 9l-3 14H24L10 42c-3-4 2-8 5-5l5 4z" fill="#fff3d8" stroke="#2a2321" stroke-width="3" stroke-linejoin="round"/></svg>';

export class Guide {
  constructor(app) {
    this.app = app;
    this.n = 0;
    this.finger = h('div.finger', { html: FINGER });
    this.words = h('div.words');
    app.ui.append(this.finger, this.words);
  }
  say(text) {
    this.app.hud.hush(); // 上一笔的大字还没散，先让开
    this.words.textContent = text;
    this.words.classList.toggle('on', !!text);
  }
  /** 正在画（c）：提示让开，别挡着台子；头一步是拖过三个草人，都连上了就说一声松手。没在画（null）：提示再摆出来。 */
  draw(c) {
    this.words.classList.toggle('dim', !!c && !this.first);
    if (this.first) this.words.textContent = c?.cuts >= DUMMY.length ? '松手！' : this.first;
  }
  /** 轮到你画。 */
  turn(fight) {
    const s = fight.s;
    this.n++;
    cancelAnimationFrame(this.raf);
    this.finger.classList.remove('on');
    const straw = s.foes.filter((f) => f.type === 'cao');
    this.first = '';
    if (straw.length) {
      this.n = 1;
      this.say((this.first = '按住自己，拖过这三个数'));
      this.show(fight, [s.hero.at, ...straw.sort((a, b) => a.hp - b.hp).map((f) => f.at)]);
      return;
    }
    this.say(['', '', '斩倒金色的，把他的功力吸过来', '斩满五个，震开一圈', '别停在红格子里，会挨打', '灰色的斩不倒：砍一截，花一点气'][this.n] ?? '');
    if (this.n === 2 || this.n === 3) { const m = climb(s) ?? best(s, 1200); if (m && m.path.length > 1 && !m.hop) this.show(fight, m.path); }
  }
  /** 草人都倒了：真人上场。 */
  after(r) {
    const s = r.s;
    if (this.real || s.foes.some((f) => f.type === 'cao')) return;
    this.real = true;
    Object.assign(s.plan, { crowd: 11, flow: 11, mad: [0, 1, 2, 2, 2] });
  }
  /** 一根手指沿着路线来回划，直到玩家自己动手。 */
  show(fight, path) {
    const t0 = performance.now();
    this.finger.classList.add('on');
    const step = () => {
      if (fight.mode !== 'plan' || fight.cmd.length || fight.stage.flying) { this.finger.classList.remove('on'); if (fight.mode === 'plan') this.raf = requestAnimationFrame(step); return; }
      this.finger.classList.add('on');
      const sec = 0.5 + path.length * 0.32;
      const u = (((performance.now() - t0) / 1000) % (sec + 0.7)) / sec;
      const k = Math.min(1, u) * (path.length - 1), i = Math.min(path.length - 2, Math.floor(k));
      const V = fight.view, A = V.pt(path[i]), Z = V.pt(path[i + 1]);
      const f = k - i;
      const p = fight.stage.toScreen(V.world({ x: A.x + (Z.x - A.x) * f, z: A.z + (Z.z - A.z) * f }, 0.3));
      this.finger.style.transform = `translate(${p.x - 24}px, ${p.y - 14}px)`;
      this.finger.style.opacity = u > 1 ? Math.max(0, 1 - (u - 1) * 6) : 1;
      this.raf = requestAnimationFrame(step);
    };
    step();
  }
  end() {
    cancelAnimationFrame(this.raf);
    this.finger.remove();
    this.words.remove();
  }
}
