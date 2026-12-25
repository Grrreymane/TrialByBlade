// 第一场就是教学：先劈三个草人（1、2、3），再来真的。提示一共四句，照着做完就没了。
import { board } from '../game/hex.js';
import { newBattle, addFoe, refill, enrage, incoming } from '../game/battle.js';
import { best } from '../game/search.js';
import { W, H, START } from '../game/plans.js';
import { HEROES } from '../game/heroes.js';
import { h } from '../ui/dom.js';

/** 教学用的那一局面：三个草人排成一条线，先 1 再 2 再 3。 */
export function guideBattle(hero, seed) {
  const B = board(W, H);
  const s = newBattle({ w: W, h: H, seed, act: 0, mods: {}, hero: { kind: hero, at: START, hp: HEROES[hero].hp, max: HEROES[hero].hp, edge: 1, qiMax: HEROES[hero].qi },
    plan: { goal: 'count', target: 12, crowd: 0, flow: 0, table: [['lou', 1]], hp: [[1, 5], [2, 4], [3, 2]], mad: [0] } });
  let c = START;
  [[0, 1], [1, 2], [0, 3]].forEach(([d, hp]) => { c = B.next(c, d); addFoe(s, 'cao', c, hp); });
  return s;
}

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
    this.words.textContent = text;
    this.words.classList.toggle('on', !!text);
  }
  /** 轮到你画。 */
  turn(fight) {
    const s = fight.s;
    this.n++;
    cancelAnimationFrame(this.raf);
    this.finger.classList.remove('on');
    if (this.n === 1 || s.foes.some((f) => f.type === 'cao')) {
      this.say(s.hero.kind === 'fox' ? '按住自己，拖过 1、2、3，松手放箭' : '按住自己，拖过 1、2、3，松手');
      this.show(fight, [START, ...s.foes.filter((f) => f.type === 'cao').sort((a, b) => a.hp - b.hp).map((f) => f.at)]);
      return;
    }
    if (this.n === 2) this.say('红格子会挨打，别停在那');
    else if (this.n === 3) this.say('先斩小的：一刀比一刀重');
    else if (this.n === 4) this.say('走一格一点气，斩一个回一点');
    else this.say('');
    if (this.n === 2) { const m = best(s, 1200); if (m && m.path.length > 1) this.show(fight, m.path); }
  }
  /** 草人都倒了：真人上场。 */
  after(r) {
    const s = r.s;
    if (this.real || s.foes.some((f) => f.type === 'cao')) return;
    this.real = true;
    Object.assign(s.plan, { crowd: 7, flow: 7, mad: [0, 1, 1, 1, 2] });
  }
  /** 一根手指沿着路线来回划，直到玩家自己动手。 */
  show(fight, path) {
    const t0 = performance.now();
    this.finger.classList.add('on');
    const step = () => {
      if (fight.mode !== 'plan' || fight.cmd.length) { this.finger.classList.remove('on'); if (fight.mode === 'plan') this.raf = requestAnimationFrame(step); return; }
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
void refill; void enrage; void incoming;
