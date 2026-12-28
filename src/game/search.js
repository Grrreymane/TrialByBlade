// 把能画的画法试一遍。三处用它：掌门猜你最想停在哪、点一下替你连线、自动玩家量难度。
import { begin, cloneStroke, step, finish, incoming, boardOf, foeAt, foeById, fells, stock, hop, hopCells, ultCost, FLOOR } from './battle.js';
import { FOES } from './foes.js';

/** 头目掉了几成家底，比斩几个小的要紧。 */
function hold(before, s) {
  let v = 0;
  for (const f of before.foes) if (FOES[f.type].chief) { const g = foeById(s, f.id); v += (stock(f) - (g ? stock(g) : 0)) * (f.main ? 90 : 40); }
  return v;
}
/** 一笔画完以后值多少。 */
export function worth(r, before) {
  const s = r.s;
  if (s.over === 'win') return 1000 + s.hero.hp * 5;
  if (s.over === 'lose') return -1000;
  const inc = incoming(s, s.hero.at);
  const dmg = s.awe ? 0 : (inc.hits <= s.hero.guard ? 0 : Math.max(1, inc.dmg - s.hero.guard)) + (inc.hits < s.hero.guard ? 0 : inc.maybe * 0.5);
  let v = r.kills * 10;
  v += hold(before, s);
  v -= dmg * (s.hero.hp <= dmg ? 1000 : 9 + (6 - Math.min(6, s.hero.hp)) * 4);
  v -= (before.hero.hp - s.hero.hp) * 14;
  v += (s.hero.carry / s.hero.edge) * 6 + (s.hero.guard - Math.min(inc.hits, s.hero.guard)) * 4 + (s.loot - before.loot) * 0.9;
  v += (before.foes.filter((f) => FOES[f.type].drum).length - s.foes.filter((f) => FOES[f.type].drum).length) * 14;
  return v;
}

/** 这半笔往下还有多大奔头：斩了几个、功力涨了多少、还剩几点气、旁边还有没有斩得倒的。 */
function promise(c) {
  const B = boardOf(c.s);
  let next = 0;
  for (let d = 0; d < 6; d++) {
    const f = foeAt(c.s, B.next(c.at, d));
    if (f && fells(c, f, d)) next++;
  }
  return c.kills * 3 + Math.log2(c.pow / c.start) * 5 + c.qi * 1.6 + Math.min(3, next) * 2;
}

/** 一处起手，一圈一圈往外找：每走一步只留最有奔头的几十种，同一格上不留太多。 */
function spread(s0, cell, limit, ult, out) {
  const s = cell === null ? s0 : hop(s0, cell).s;
  const B = boardOf(s);
  const width = Math.max(3, Math.round(limit / 45)), each = Math.max(1, Math.ceil(width / 7));
  const save = (c) => {
    const r = finish(cloneStroke(c));
    out.push({ path: c.path.slice(), hop: cell, ult, kills: r.kills, pow: c.pow, v: worth(r, s0), end: r.s.hero.at, inc: r.s.over ? 0 : incoming(r.s, r.s.hero.at).dmg, lost: s0.hero.hp - r.s.hero.hp, qi: c.qi });
  };
  const c0 = begin(s, ult);
  save(c0);
  let ring = [c0], nodes = 0;
  while (ring.length && nodes < limit) {
    const next = [];
    for (const c of ring) {
      const prev = c.path[c.path.length - 2];
      for (let d = 0; d < 6; d++) {
        const n = B.next(c.at, d);
        if (n < 0 || (n === prev && !foeAt(c.s, n))) continue;
        const k = cloneStroke(c);
        if (step(k, n) !== '') continue;
        nodes++;
        save(k);
        if (!k.done) next.push([promise(k), k]);
      }
    }
    next.sort((a, b) => b[0] - a[0]);
    ring = [];
    const used = new Map();
    for (const [, k] of next) {
      const u = used.get(k.at) ?? 0;
      if (u >= each) continue;
      used.set(k.at, u + 1);
      ring.push(k);
      if (ring.length >= width) break;
    }
  }
}

/** 列出画法（一共大约试 limit 步），每个是 {path, hop, kills, pow, v, end, inc}。 */
export function strokes(s0, limit = 3000, ult = false) {
  const out = [];
  const cells = s0.hero.kind === 'fox' ? hopCells(s0) : [];
  if (!cells.length) { spread(s0, null, limit, ult, out); return out; }
  // 狐狸先挪一步：每个落脚点先粗看一眼，再细看最好的几处
  for (const cell of [null, ...cells]) spread(s0, cell, (limit * 0.4) / (cells.length + 1), ult, out);
  const top = new Map();
  for (const a of out) if (!top.has(a.hop) || top.get(a.hop) < a.v) top.set(a.hop, a.v);
  for (const [cell] of [...top].sort((a, b) => b[1] - a[1]).slice(0, 4)) spread(s0, cell, limit * 0.15, ult, out);
  return out;
}

export function best(s, limit) {
  let b = null;
  for (const a of strokes(s, limit)) if (!b || a.v > b.v) b = a;
  if (s.hero.ult >= ultCost(s)) for (const a of strokes(s, limit, true)) if (a.v > b.v + 12) b = a;
  return b;
}

/** 掌门的算盘：你最想停的那些格子，按画法的好坏给分量（加起来是 1）。 */
export function plot(s, limit = 900) {
  const all = strokes({ ...s, hero: { ...s.hero, qi: Math.max(1, s.hero.qiMax + (s.mods.qi ?? 0)), hopped: false } }, limit);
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

/** 随手划的人：斩得倒的（头上发亮的）顺手就斩，只想得到一部分画法，有时忘了看停在哪。 */
export function casual(s0, rnd, tries = 40, care = 0.72) {
  let b = null;
  const careful = rnd() < care;
  const ult = s0.hero.ult >= ultCost(s0) && rnd() < 0.5;
  const hops = s0.hero.kind === 'fox' ? [null, ...hopCells(s0)] : [null];
  for (let t = 0; t < tries; t++) {
    const cell = hops[Math.floor(rnd() * hops.length)];
    const s = cell === null ? s0 : hop(s0, cell).s;
    const B = boardOf(s);
    const c = begin(s, ult);
    for (let k = 0; k < 30 && !c.done; k++) {
      const prev = c.path[c.path.length - 2];
      const opts = [];
      for (let d = 0; d < 6; d++) {
        const n = B.next(c.at, d);
        if (n < 0 || c.s.terr[n] !== FLOOR) continue;
        const f = foeAt(c.s, n);
        if (n === prev && !f) continue;
        const w = f ? (fells(c, f, d) ? 6 : FOES[f.type].chief ? 1.2 : 0.25) : c.s.items.some((i) => i.at === n) ? 3 : 1;
        opts.push([w, n]);
      }
      if (!opts.length || (k > 2 && rnd() < 0.05)) break;
      let x = rnd() * opts.reduce((q, o) => q + o[0], 0), n = opts[0][1];
      for (const o of opts) { x -= o[0]; if (x <= 0) { n = o[1]; break; } }
      if (step(c, n) === 'qi' && !opts.some((o) => o[0] >= 6)) break;
    }
    const path = c.path.slice();
    const r = finish(c);
    let v = r.s.over === 'win' ? 1000 : r.kills * 10;
    v += hold(s0, r.s);
    if (r.s.over === 'lose') v = -1000;
    else if (careful && !r.s.over) { const i = incoming(r.s, r.s.hero.at); v -= (Math.max(0, i.dmg - r.s.hero.guard) + i.maybe * 0.5) * 8 + (r.s.awe ? 0 : Math.min(i.hits, r.s.hero.guard) * 4); if (r.s.awe) v += (i.dmg + 2) * 8; }
    v -= (s0.hero.hp - r.s.hero.hp) * 8;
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
