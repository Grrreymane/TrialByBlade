// 把能画的每一笔都试一遍。三处用它：掌门猜你最想停在哪、教学里的示范、自动玩家量难度。
import { begin, cloneStroke, step, canEnd, finish, incoming, boardOf, foeAt, hop, hopCells, FLOOR } from './battle.js';
import { FOES } from './foes.js';

/** 一笔画完以后值多少。 */
export function worth(r, before) {
  const s = r.s;
  if (s.over === 'win') return 1000 + s.hero.hp * 5;
  if (s.over === 'lose') return -1000;
  const inc = incoming(s, s.hero.at);
  const dmg = s.awe ? 0 : (inc.hits <= s.hero.guard ? 0 : Math.max(1, inc.dmg - s.hero.guard)) + (inc.hits < s.hero.guard ? 0 : inc.maybe * 0.5);
  let v = r.kills * 10;
  let a = 0, b = 0;
  const w = (f) => (f.hp + (FOES[f.type].armor ?? 0)) * (FOES[f.type].chief ? 3 : 1);
  for (const f of before.foes) a += w(f);
  for (const f of s.foes) b += w(f);
  v += (a - b) * 1.6;
  v -= dmg * (s.hero.hp <= dmg ? 1000 : 14 + (5 - Math.min(5, s.hero.hp)) * 5);
  v -= (before.hero.hp - s.hero.hp) * 18;
  v += s.hero.shi * 1.6 + (s.loot - before.loot) * 0.9;
  v += before.foes.filter((f) => FOES[f.type].drum).length * 14 - s.foes.filter((f) => FOES[f.type].drum).length * 14;
  if (r.ev.some((e) => e.t === 'banner')) v += 16;
  return v;
}

/** 列出画法（最多试 limit 次分叉），每个是 {path, hop, kills, v, end, inc}。 */
export function strokes(s0, limit = 3000, ult = false) {
  const out = [];
  let nodes = 0;
  const from = [null];
  if (s0.hero.kind === 'fox') from.push(...hopCells(s0));
  const share = Math.ceil(limit / from.length);
  for (const cell of from) {
    const s = cell === null ? s0 : hop(s0, cell).s;
    const B = boardOf(s);
    const seen = new Map();
    nodes = 0;
    const rec = (c) => {
      if (nodes++ > share) return;
      if (canEnd(c)) {
        const r = finish(cloneStroke(c));
        out.push({ path: c.path.slice(), hop: cell, ult, kills: r.kills, v: worth(r, s0), end: r.s.hero.at, inc: r.s.over ? 0 : incoming(r.s, r.s.hero.at).dmg, lost: s0.hero.hp - r.s.hero.hp, qi: c.qi });
      }
      if (c.done) return;
      const key = c.at + '|' + c.dir + '|' + c.s.foes.map((f) => f.id + ':' + f.hp).join(',');
      const q = c.qi * 10 + c.shi;
      const old = seen.get(key);
      if (old !== undefined && old >= q) return;
      seen.set(key, q);
      const prev = c.path[c.path.length - 2];
      const next = [];
      for (let d = 0; d < 6; d++) {
        const n = B.next(c.at, d);
        if (n < 0 || n === prev) continue;
        next.push([foeAt(c.s, n) ? 0 : 1, n]);
      }
      next.sort((a, b) => a[0] - b[0]);
      for (const [, n] of next) {
        const k = cloneStroke(c);
        if (step(k, n) === '') rec(k);
      }
    };
    rec(begin(s, ult));
  }
  return out;
}

export function best(s, limit) {
  let b = null;
  for (const a of strokes(s, limit)) if (!b || a.v > b.v) b = a;
  if (s.hero.ult >= 12) for (const a of strokes(s, limit, true)) if (a.v > b.v + 12) b = a;
  return b;
}

/** 掌门的算盘：你最想停的那些格子，按画法的好坏给分量（加起来是 1）。 */
export function plot(s, limit = 900) {
  const all = strokes({ ...s, hero: { ...s.hero, qi: s.hero.qiMax + (s.mods.qi ?? 0), hopped: false } }, limit);
  const w = new Array(s.terr.length).fill(0);
  if (!all.length) return w;
  let top = -1e9;
  for (const a of all) if (a.v > top) top = a.v;
  let sum = 0;
  for (const a of all) {
    const k = Math.exp((a.v - top) / 9);
    w[a.end] += k;
    sum += k;
  }
  for (let i = 0; i < w.length; i++) w[i] /= sum;
  return w;
}

/** 随手划的人：只想得到一部分画法，有时忘了看停在哪。 */
export function casual(s0, rnd, tries = 40, care = 0.72) {
  let b = null;
  const careful = rnd() < care;
  const ult = s0.hero.ult >= 12 && rnd() < 0.5;
  const hops = s0.hero.kind === 'fox' ? [null, ...hopCells(s0)] : [null];
  for (let t = 0; t < tries; t++) {
    const cell = hops[Math.floor(rnd() * hops.length)];
    const s = cell === null ? s0 : hop(s0, cell).s;
    const B = boardOf(s);
    const c = begin(s, ult);
    for (let k = 0; k < 16; k++) {
      const prev = c.path[c.path.length - 2];
      const opts = [];
      for (let d = 0; d < 6; d++) {
        const n = B.next(c.at, d);
        if (n < 0 || n === prev || c.s.terr[n] !== FLOOR) continue;
        opts.push(n, ...(foeAt(c.s, n) ? [n, n, n] : []));
      }
      if (!opts.length || c.done || (canEnd(c) && rnd() < 0.18 && k > 0)) break;
      if (step(c, opts[Math.floor(rnd() * opts.length)]) !== '' && c.qi <= 0) break;
    }
    if (!canEnd(c)) continue;
    const path = c.path.slice();
    const r = finish(c);
    let v = r.s.over === 'win' ? 1000 : r.kills * 10 + r.cuts * 3;
    if (r.s.over === 'lose') v = -1000;
    else if (careful && !r.s.over) { const i = incoming(r.s, r.s.hero.at); v -= (Math.max(0, i.dmg - r.s.hero.guard) + i.maybe * 0.5) * 9; }
    v -= (s0.hero.hp - r.s.hero.hp) * 9;
    if (!b || v > b.v) b = { path, hop: cell, ult, kills: r.kills, v };
  }
  return b ?? { path: [s0.hero.at], hop: null, ult: false, kills: 0, v: 0 };
}

/** 照着画出来（自动玩家、示范用）。 */
export function draw(s0, mv) {
  const s = mv.hop === null || mv.hop === undefined ? s0 : hop(s0, mv.hop).s;
  const c = begin(s, mv.ult);
  for (let i = 1; i < mv.path.length; i++) {
    const why = step(c, mv.path[i]);
    if (why) throw new Error('画不过去：' + why);
  }
  return c;
}
