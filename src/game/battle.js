// 一场战斗的全部规则。纯数据进、纯数据出，不碰画面：
//   begin(s) → step(c, 格子)… → finish(c)   画一笔。预览和真打用的是同一套，所以预览一定准
//   enemyPhase(s)                            敌人行动
// ev 是给画面播放用的事件流。
import { board, opposite, turn } from './hex.js';
import { stream } from './rng.js';
import { FOES } from './foes.js';

export const FLOOR = 0, ROCK = 1, PIT = 2;
export const SHI_CAP = 3; // 收笔时剩下的气，最多存成几点势
/** 地上捡得到的：一笔经过那一格就归你。 */
export const ITEMS = {
  qian: { name: '钱袋', w: 4 }, // 银子，越往后越多
  sui: { name: '剑穗', w: 3, shi: 2 }, // 势立刻涨
  qi: { name: '真气', w: 3, qi: 2 }, // 气立刻回
  yao: { name: '药葫芦', w: 1.2, hp: 1 }, // 掉了血才会出
};
export const LADDER = 3; // 场上至少留几个能从小砍到大的
export const BREAK = 3; // 势到几点能正面劈开盾
export const TIRED = 12; // 头目、掌门打到第几回合力竭：往后伤害翻倍，每再过六回合又多一倍（拖不死人）
export const ULT_COST = 12; // 斩倒几个攒满绝学

export function clone(s) {
  return { ...s, hero: { ...s.hero }, foes: s.foes.map((f) => ({ ...f })), marks: s.marks.slice(), items: s.items.slice() };
}

export const boardOf = (s) => board(s.w, s.h);
export const foeAt = (s, cell) => {
  for (const f of s.foes) if (f.at === cell) return f;
  return null;
};
export const foeById = (s, id) => s.foes.find((f) => f.id === id) ?? null;
export const chiefOf = (s) => s.foes.find((f) => FOES[f.type].chief) ?? null;
const walkable = (s, cell) => cell >= 0 && s.terr[cell] === FLOOR;
export const free = (s, cell) => walkable(s, cell) && s.hero.at !== cell && !foeAt(s, cell);

// ---------- 开场 ----------

/**
 * setup: {w, h, terr, hero: {kind, at, hp, max, edge, qiMax, ult}, act, seed, mods, plan}
 * plan: {goal 'count'|'chief', target 斩够几个赢, crowd 场上保持几个, flow 一回合最多补几个, table [[种类, 权重]…],
 *        hp [[体力, 权重]…], mad [第一回合起每回合新发怒几个…], chief {type, hp}, fixed [[种类, 格子, 体力]…]}
 */
export function newBattle(setup) {
  const B = board(setup.w, setup.h);
  const s = {
    w: setup.w, h: setup.h, terr: setup.terr ?? new Array(B.n).fill(FLOOR),
    act: setup.act ?? 0, rng: setup.seed, turn: 1, over: '', plan: setup.plan, mods: setup.mods ?? {},
    hero: { kind: 'tiger', hp: 5, max: 5, edge: 1, qiMax: 3, shi: 0, guard: 0, dir: 0, hopped: false, ult: 0, ultLv: 1, ...setup.hero },
    foes: [], nextId: 1, marks: [], items: [], kills: 0, best: 0, hurt: 0, loot: 0, thunder: 0, drunk: 0, phase: 1,
  };
  s.hero.qi = s.hero.qiMax + (s.mods.qi ?? 0) + (s.mods.opening ?? 0);
  s.hero.guard += s.mods.guard ?? 0;
  const ev = [];
  for (const [type, cell, hp] of s.plan.fixed ?? []) addFoe(s, type, cell, hp, ev);
  if (s.plan.chief) {
    const R = stream(s);
    const far = [];
    for (let c = 0; c < B.n; c++) if (free(s, c) && B.dist(c, s.hero.at) >= 3) far.push(c);
    addFoe(s, s.plan.chief.type, R.pick(far), s.plan.chief.hp, ev);
  }
  if (s.plan.crowd) refill(s, ev, s.plan.crowd);
  enrage(s, ev);
  const boss = chiefOf(s);
  if (boss) openUp(s, boss);
  if (s.plan.items) for (let k = 0; k < 2; k++) litter(s, ev, 1);
  return s;
}

/** 地上又冒出一样东西（场上最多两样）：离你远一点，得绕一绕才拿得到。 */
export function litter(s, ev, chance) {
  const R = stream(s);
  if (s.items.length >= 2 || !R.chance(chance)) return;
  const B = boardOf(s);
  const cells = [];
  for (let c = 0; c < B.n; c++) if (walkable(s, c) && c !== s.hero.at && B.dist(c, s.hero.at) >= 3 && !s.items.some((i) => B.dist(i.at, c) < 3)) cells.push(c);
  if (!cells.length) return;
  const kinds = Object.keys(ITEMS).filter((k) => k !== 'yao' || s.hero.hp < s.hero.max);
  const it = { kind: R.weighted(kinds.map((k) => [k, ITEMS[k].w])), at: R.pick(cells) };
  s.items.push(it);
  ev.push({ t: 'item', ...it });
}
/** 这一笔经过 cell：地上有东西就捡起来。 */
function take(c, cell) {
  const { s } = c;
  const i = s.items.findIndex((x) => x.at === cell);
  if (i < 0) return;
  const it = s.items[i], d = ITEMS[it.kind];
  s.items.splice(i, 1);
  let n = d.shi ?? d.qi ?? d.hp ?? 5 + s.act * 3;
  if (d.shi) c.shi += d.shi;
  if (d.qi) c.qi += d.qi;
  if (d.hp) { n = Math.min(d.hp, s.hero.max - s.hero.hp); s.hero.hp += n; }
  if (it.kind === 'qian') s.loot += n;
  c.ev.push({ t: 'take', kind: it.kind, at: cell, n });
}

/** 补人：补到 crowd 个，一回合最多来 flow 个。挑离你两三格、挨着别人的空格（好让人能一笔串起来）。 */
export function refill(s, ev, flow) {
  const B = boardOf(s);
  const R = stream(s);
  const p = s.plan;
  const n = Math.min(flow, p.crowd - s.foes.filter((f) => !FOES[f.type].chief && !FOES[f.type].thing).length);
  for (let k = 0; k < n; k++) {
    let type = R.weighted(p.table);
    if (type !== 'lou' && s.foes.filter((f) => f.type === type).length >= (type === 'yi' ? 1 : 2)) type = 'lou';
    let best = -1, bv = -1e9;
    for (let c = 0; c < B.n; c++) {
      if (!free(s, c)) continue;
      const dd = B.dist(s.hero.at, c);
      let near = 0;
      for (let d = 0; d < 6; d++) if (foeAt(s, B.next(c, d))) near++;
      const v = (dd < 2 ? -4 : 0) - Math.abs(dd - 3) * 0.4 + Math.min(near, 3) * 0.5 + R.f() * 3;
      if (v > bv) { bv = v; best = c; }
    }
    if (best < 0) return;
    let hp = R.weighted(p.hp) * (FOES[type].big ?? 1);
    // 场上总要有几个砍得动的：从你的剑锋起，一个比一个多一点，好让这一笔起得了头
    const base = s.hero.edge + (s.mods.edge ?? 0);
    const soft = (n) => s.foes.filter((f) => !FOES[f.type].thing && f.hp + (FOES[f.type].armor ?? 0) <= base + n).length;
    for (let q = 0; q < LADDER; q++) {
      if (hp <= base + q || soft(q) > q) continue;
      hp = base + q;
      if (FOES[type].armor || FOES[type].big) type = 'lou';
      break;
    }
    addFoe(s, type, best, hp, ev);
  }
}

export function addFoe(s, type, cell, hp, ev = []) {
  const f = { id: s.nextId++, type, at: cell, dir: boardOf(s).face(cell, s.hero.at), hp, max: hp, mad: !!FOES[type].chief, stun: 0, poison: 0, ward: 0, wind: 0, cd: 0, open: -1 };
  s.foes.push(f);
  ev.push({ t: 'spawn', foe: f.id, type, at: cell, hp });
  return f;
}

/** 又有几个发怒，先挑离你近的。 */
export function enrage(s, ev) {
  const B = boardOf(s);
  const R = stream(s);
  const list = s.plan.mad ?? [0];
  let n = list[Math.min(s.turn - 1, list.length - 1)] - (s.mods.calm ?? 0);
  const cool = s.foes.filter((f) => !f.mad && !FOES[f.type].calm && f.stun <= 0);
  cool.sort((a, b) => B.dist(a.at, s.hero.at) - B.dist(b.at, s.hero.at) || a.id - b.id);
  while (n-- > 0 && cool.length) {
    const f = cool.splice(R.int(Math.min(5, cool.length)), 1)[0];
    f.mad = true;
    ev.push({ t: 'mad', foe: f.id });
  }
}

/** 头目和掌门露出一处破绽：六条边里挑一条（背着你的那几条里挑，外面得站得了人）。 */
export function openUp(s, f) {
  const B = boardOf(s);
  const R = stream(s);
  const opts = [];
  for (let d = 0; d < 6; d++) {
    const n = B.next(f.at, d);
    if (n < 0 || s.terr[n] !== FLOOR) continue;
    opts.push([d, 1 + turn(d, B.face(f.at, s.hero.at))]);
  }
  f.open = opts.length ? R.weighted(opts) : -1;
}

// ---------- 谁够得着哪里 ----------

/** 敌人 f 在现在的位置上，打不打得到停在 cell 的你。 */
export function threatens(s, f, cell) {
  const def = FOES[f.type];
  if (!f.mad || !def.threat || f.stun > 0 || f.wind > 0) return false;
  const B = boardOf(s);
  const dd = B.dist(f.at, cell);
  switch (def.threat) {
    case 'ring': return dd === 1;
    case 'front': return dd === 1 && turn(f.dir, B.dirTo(f.at, cell)) <= 1;
    case 'star2': {
      if (dd === 1) return true;
      if (dd !== 2) return false;
      const d = B.lineDir(f.at, cell);
      return d >= 0 && s.terr[B.next(f.at, d)] !== ROCK;
    }
    case 'shot': {
      if (dd < 2) return false;
      const d = B.lineDir(f.at, cell);
      if (d < 0) return false;
      for (let c = B.next(f.at, d); c !== cell; c = B.next(c, d)) if (s.terr[c] === ROCK || foeAt(s, c)) return false;
      return true;
    }
    default: return false;
  }
}

/** 这一刻停在 cell，敌人行动时一共会打来几下、几点（不算格挡）。 */
export function incoming(s, cell) {
  let hits = 0, dmg = 0;
  for (const f of s.foes) if (threatens(s, f, cell)) { hits++; dmg += FOES[f.type].atk; }
  let mark = 0;
  for (const m of s.marks) if (m.cell === cell) mark = Math.max(mark, m.dmg);
  if (mark) { hits++; dmg += mark; }
  return { hits, dmg };
}

/** 每一格停下来会挨几点。 */
export function dangerMap(s) {
  const out = [];
  for (let c = 0; c < s.terr.length; c++) out.push(walkable(s, c) ? incoming(s, c).dmg : 0);
  return out;
}

// ---------- 画一笔 ----------

/** ult：这一笔用绝学。 */
export function begin(s0, ult = false) {
  const s = clone(s0);
  const m = s.mods;
  const c = {
    s, start: s.hero.at, at: s.hero.at, path: [s.hero.at], qi: s.hero.qi, shi: s.hero.shi, dir: -1, run: 0,
    cuts: 0, kills: 0, glide: m.glide ?? 0, ev: [], booms: [], stood: true, done: false, ult, log: [],
  };
  if (ult) {
    s.hero.ult = 0;
    c.qi += s.hero.kind === 'tiger' ? 4 + s.hero.ultLv : 1 + s.hero.ultLv;
  }
  return c;
}

export const cloneStroke = (c) => ({ ...c, s: clone(c.s), path: c.path.slice(), ev: c.ev.slice(), booms: c.booms.slice(), log: c.log.slice() });

/** 往下一格画。行得通返回 ''；行不通返回原因：far 不挨着 / wall 过不去 / qi 没气了 / shield 正面是盾 / bend 弯太急 / done 这一笔到头了。 */
export function step(c, cell) {
  if (c.done) return 'done';
  const B = boardOf(c.s);
  const d = B.dirTo(c.at, cell);
  if (d < 0) return 'far';
  const kind = c.s.hero.kind;
  if (kind === 'fox') return stepArrow(c, cell, d);
  if (!walkable(c.s, cell)) return 'wall';
  return kind === 'wolf' ? stepSpear(c, cell, d) : stepBlade(c, cell, d);
}

/** 走一步的气：直行时“顺势”能省。气不够返回 false。 */
function pay(c, d) {
  const straight = d === c.dir;
  c.bent = c.dir >= 0 && !straight;
  if (straight && c.glide > 0) c.glide--;
  else if (c.qi < 1) return false;
  else c.qi--;
  c.run = straight ? c.run + 1 : 0;
  c.dir = d;
  c.stood = false;
  return true;
}

/** 正面砍在盾上：势不到 BREAK 就进不去，到了一刀劈开。（不然被盾堵在墙角就动不了了） */
const blocked = (c, f, d) => FOES[f.type].shield && f.stun <= 0 && c.shi < BREAK && turn(f.dir, opposite(d)) <= 1;

/** 剑：穿身而过。 */
function stepBlade(c, cell, d) {
  const { s } = c;
  const foe = foeAt(s, cell);
  if (foe && blocked(c, foe, d)) return 'shield';
  if (!pay(c, d)) return 'qi';
  c.ev.push({ t: 'step', from: c.at, to: cell, dir: d, qi: c.qi, foe: foe?.id ?? 0 });
  c.at = cell;
  c.path.push(cell);
  take(c, cell);
  if (foe) cut(c, foe, d);
  return '';
}

/** 枪：枪尖先扎到前面两格；扎不倒的顶退一格，前面空了就跟上去，空不出来这一笔就到这里。 */
function stepSpear(c, cell, d) {
  const { s } = c;
  const B = boardOf(s);
  if (!pay(c, d)) return 'qi';
  const from = c.at;
  const far = B.next(cell, d);
  const cells = [cell, far];
  if (c.ult) cells.push(B.next(from, (d + 1) % 6), B.next(from, (d + 5) % 6));
  const hits = cells.map((x) => (x >= 0 ? foeAt(s, x) : null)).filter(Boolean);
  c.ev.push({ t: 'thrust', from, to: cell, dir: d, qi: c.qi, hit: hits.length, sweep: c.ult });
  const shi = c.shi;
  let any = false;
  for (const f of hits) {
    if (!s.foes.includes(f)) continue;
    if (f.at === cell && blocked(c, f, d)) {
      c.ev.push({ t: 'clang', foe: f.id });
      continue;
    }
    c.shi = shi; // 同一枪扎到的几个，伤害一样
    cut(c, f, d);
    any = true;
  }
  c.shi = shi + (any ? 1 + (s.mods.snow ?? 0) : 0);
  const near = foeAt(s, cell);
  if (near) shove(c, near, d);
  if (foeAt(s, cell)) {
    c.done = true;
    return '';
  }
  c.ev.push({ t: 'follow', from, to: cell, dir: d });
  c.at = cell;
  c.path.push(cell);
  take(c, cell);
  return '';
}

/** 弓：画的是箭的路。飞过谁就伤谁，一步最多偏 60°；人不动。 */
function stepArrow(c, cell, d) {
  const { s } = c;
  if (s.terr[cell] === ROCK) return 'wall';
  if (cell === s.hero.at) return 'wall';
  if (c.dir >= 0 && turn(c.dir, d) > 1) return 'bend';
  if (!pay(c, d)) return 'qi';
  const foe = foeAt(s, cell);
  c.ev.push({ t: 'fly', from: c.at, to: cell, dir: d, qi: c.qi });
  c.at = cell;
  c.path.push(cell);
  take(c, cell);
  if (foe) {
    if (blocked(c, foe, d)) {
      c.ev.push({ t: 'clang', foe: foe.id });
      c.done = true;
    } else cut(c, foe, d);
  }
  return '';
}

/** 一剑（一枪、一箭）打在一个敌人身上。 */
function cut(c, f, d) {
  const { s } = c;
  const m = s.mods;
  const def = FOES[f.type];
  let dmg = s.hero.edge + c.shi + (m.edge ?? 0) + (m.straight ?? 0) * c.run;
  if (c.cuts === 0) dmg += m.first ?? 0;
  if (c.bent) dmg += m.swerve ?? 0;
  const back = turn(f.dir, d) === 0;
  const weak = f.open >= 0 && f.open === opposite(d);
  if (back && m.back) dmg *= 1 + m.back;
  if (weak) dmg *= 2;
  if (def.chief && s.turn > TIRED) dmg *= 1 + Math.ceil((s.turn - TIRED) / 6);
  if (m.last && s.hero.hp <= m.last) dmg *= 2;
  if (f.stun > 0 && m.press) dmg *= 1 + m.press;
  if (def.chief && weak) f.open = -1; // 破绽一笔里只管一下，他立刻护住
  c.cuts++;
  c.shi += 1 + (m.snow ?? 0);
  if (m.sting && c.cuts % 3 === 0) c.shi += m.sting;
  c.log.push({ at: f.at, d });
  strike(c, f, dmg, { d, n: c.cuts, back: back && !!m.back, weak, main: true });
  if (f.hp > 0) {
    if (m.poison) f.poison = Math.max(f.poison, 0) + m.poison;
    if (m.numb && c.cuts <= m.numb && !def.chief) f.stun = Math.max(f.stun, 1);
  }
}

/** 掉血、护甲、护体、倒下：所有伤人的事都走这里。c 是一笔，或者笔外的 {s, ev, booms}。 */
export function strike(c, f, raw, info = {}) {
  const { s } = c;
  const def = FOES[f.type];
  const m = s.mods;
  let dmg = Math.round(raw);
  if (info.src && info.src !== 'poison') dmg += m.quake ?? 0;
  if (!info.pure) dmg = Math.max(0, dmg - (def.armor ?? 0));
  if (f.ward > 0 && dmg > 0) {
    f.ward--;
    dmg = 0;
    c.ev.push({ t: 'ward', foe: f.id });
  }
  const over = Math.max(0, dmg - f.hp);
  f.hp -= dmg;
  c.ev.push({
    t: 'cut', foe: f.id, at: f.at, dmg, dir: info.d ?? -1, n: info.n ?? 0, src: info.src ?? '', back: !!info.back, weak: !!info.weak,
    kill: f.hp <= 0, main: !!info.main, left: Math.max(0, f.hp),
  });
  if (f.hp > 0) return false;
  fell(c, f, info, over);
  return true;
}

function fell(c, f, info, over) {
  const { s } = c;
  const m = s.mods;
  const B = boardOf(s);
  const def = FOES[f.type];
  s.foes.splice(s.foes.indexOf(f), 1);
  c.ev.push({ t: 'fall', foe: f.id, at: f.at, dir: info.d ?? -1, type: f.type });
  if (def.boom) c.booms.push({ at: f.at, dmg: def.boom + s.act * 2 });
  if (!def.thing) {
    s.kills++;
    s.hero.ult = Math.min(ULT_COST, s.hero.ult + 1);
  }
  if (def.chief) s.chiefDown = true;
  if (m.miasma && f.poison > 0) for (const g of s.foes) if (B.dist(g.at, f.at) === 1) g.poison += f.poison + m.miasma - 1;
  if (c.kills !== undefined) {
    if (!def.thing) c.kills++;
    c.qi += 1;
    if (m.borrow && c.kills > 0 && c.kills % (4 - m.borrow) === 0) c.qi += 1;
    if (m.burst && c.kills === 7 - m.burst * 1) c.booms.push({ at: f.at, dmg: 2 + m.burst * 2 });
  }
  // 惊雷：每斩倒第五个，劈体力最高的
  if (m.thunder && !def.thing) {
    s.thunder++;
    if (s.thunder % 5 === 0 && s.foes.length) {
      const t = s.foes.reduce((a, b) => (b.hp > a.hp ? b : a));
      c.ev.push({ t: 'thunder', foe: t.id, at: t.at });
      strike(c, t, 2 + m.thunder * 3, { src: 'thunder', pure: true });
    }
  }
  // 剑气：斩倒时沿原方向飞出去，打第一个碰到的
  if (m.wave && info.main && info.d >= 0) {
    let at = f.at;
    for (let k = 0; k < 4; k++) {
      at = B.next(at, info.d);
      if (at < 0 || s.terr[at] === ROCK) break;
      const g = foeAt(s, at);
      if (!g) continue;
      c.ev.push({ t: 'wave', from: f.at, to: at, dir: info.d });
      strike(c, g, m.wave, { d: info.d, src: 'wave' });
      break;
    }
  }
  // 余劲：多出来的伤害溅给旁边
  if (m.spill && over > 0 && info.main) {
    const near = s.foes.filter((g) => B.dist(g.at, f.at) === 1).sort((a, b) => b.hp - a.hp || a.id - b.id);
    for (const g of m.spill >= 2 ? near : near.slice(0, 1)) if (g.hp > 0) strike(c, g, Math.ceil(over / 2), { src: 'spill' });
  }
}

/** 顶退一格：后面空就退，后面是坑就掉下去，后面有东西就撞一下（都受伤）。头目不动。 */
export function shove(c, f, d) {
  const { s } = c;
  const B = boardOf(s);
  if (FOES[f.type].chief) return;
  const to = B.next(f.at, d);
  if (to >= 0 && s.terr[to] === PIT) {
    c.ev.push({ t: 'shove', foe: f.id, from: f.at, to, pit: true });
    f.hp = 0;
    f.at = to;
    fell(c, f, { d }, 0);
    return;
  }
  if (walkable(s, to) && !foeAt(s, to) && to !== c.at) {
    c.ev.push({ t: 'shove', foe: f.id, from: f.at, to });
    f.at = to;
    return;
  }
  const other = to >= 0 ? foeAt(s, to) : null;
  const dmg = 1 + s.act + (s.mods.bump ?? 0);
  c.ev.push({ t: 'bump', foe: f.id, at: f.at, dir: d });
  strike(c, f, dmg, { d, src: 'bump', pure: true });
  if (other && other.hp > 0) strike(c, other, dmg, { d, src: 'bump', pure: true });
}

/** 现在能不能收笔：不能停在还站着的敌人身上（箭可以）。 */
export const canEnd = (c) => c.s.hero.kind === 'fox' || !foeAt(c.s, c.at);

/** 收笔：停下时的那些招、爆炸、存势。敌人还没动。 */
export function finish(c) {
  const { s } = c;
  const m = s.mods;
  const B = boardOf(s);
  const h = s.hero;
  if (h.kind !== 'fox') h.at = c.at;
  if (c.dir >= 0) h.dir = c.dir;
  const inStroke = c.kills;
  c.ev.push({ t: 'rest', at: h.at, stood: c.stood, cuts: c.cuts, kills: inStroke, shi: c.shi });
  if (c.stood) {
    h.guard = Math.max(h.guard, 1);
    if (m.still) c.shi += m.still;
  } else {
    if (h.kind === 'fox' && c.ult) {
      // 万箭：箭收尾时分成几支，各找一个最近的
      const near = s.foes.slice().sort((a, b) => B.dist(a.at, c.at) - B.dist(b.at, c.at) || a.id - b.id).slice(0, 4 + h.ultLv);
      for (const g of near) {
        c.ev.push({ t: 'split', from: c.at, to: g.at, foe: g.id });
        if (g.hp > 0) strike(c, g, Math.max(2, Math.ceil(c.shi / 2)), { src: 'split' });
      }
    }
    // 随影：残影把这一笔再走一遍，伤害一半
    if (m.shadow && c.log.length) {
      c.ev.push({ t: 'shadow', path: c.path.slice() });
      let k = 0;
      for (const L of c.log) {
        k++;
        const g = foeAt(s, L.at);
        if (g) strike(c, g, Math.ceil((h.edge + k) / 2), { d: L.d, src: 'shadow' });
      }
    }
    for (let d = 0; d < 6 && m.sheath; d++) {
      const g = foeAt(s, B.next(h.at, d));
      if (g) strike(c, g, m.sheath, { d, src: 'sheath' });
    }
    for (let d = 0; d < 6 && m.push; d++) {
      const g = foeAt(s, B.next(h.at, d));
      if (g) shove(c, g, d);
    }
    if (m.myriad && c.shi >= 10) {
      c.ev.push({ t: 'myriad' });
      for (const g of s.foes.slice()) if (g.hp > 0) strike(c, g, Math.floor(c.shi / 3), { src: 'myriad' });
    }
  }
  blowUp(c);
  if (m.scabbard && inStroke >= 6 - m.scabbard && h.guard < 1) {
    h.guard = 1;
    c.ev.push({ t: 'guard' });
  }
  if (m.drink && inStroke >= 8 - m.drink && h.hp < h.max && s.drunk < 1) {
    s.drunk++;
    h.hp++;
    c.ev.push({ t: 'heal', n: 1 });
  }
  if (m.coin) s.loot += Math.floor(inStroke / 5) * m.coin * 2;
  if (m.thousand && inStroke >= 8) s.awe = true;
  s.best = Math.max(s.best, inStroke);
  const left = Math.min(SHI_CAP, Math.max(0, c.stood ? h.qi : c.qi));
  h.shi = left * (1 + (m.store ?? 0)) + (c.stood ? m.still ?? 0 : 0);
  s.decoy = m.decoy && !c.stood && h.kind !== 'fox' ? c.start : -1;
  checkOver(s);
  return { s, ev: c.ev, kills: inStroke, cuts: c.cuts };
}

/** 火药：收笔以后一起炸，会引着旁边的。炸得到你（1 点），也炸得到他们。 */
export function blowUp(c) {
  const { s } = c;
  const B = boardOf(s);
  for (let guard = 0; c.booms.length && guard < 60; guard++) {
    const b = c.booms.shift();
    c.ev.push({ t: 'boom', at: b.at });
    for (const g of s.foes.slice()) if (g.hp > 0 && B.dist(g.at, b.at) === 1) strike(c, g, b.dmg, { d: B.dirTo(b.at, g.at), src: 'boom', pure: true });
    if (B.dist(s.hero.at, b.at) === 1) hitHero(s, 1, c.ev, { src: 'boom' });
  }
}

/** 你挨打：先用格挡顶（一层挡一下）。返回是不是真伤到了。 */
export function hitHero(s, dmg, ev, info = {}) {
  const h = s.hero;
  if (h.guard > 0) {
    h.guard--;
    ev.push({ t: 'block', foe: info.foe ?? 0, src: info.src ?? '' });
    return false;
  }
  h.hp -= dmg;
  s.hurt += dmg;
  ev.push({ t: 'hurt', dmg, foe: info.foe ?? 0, src: info.src ?? '', left: Math.max(0, h.hp) });
  if (h.hp <= 0) s.over = 'lose';
  return true;
}

function checkOver(s) {
  if (s.over) return;
  if (s.plan.goal === 'chief' ? s.chiefDown : s.kills >= s.plan.target) s.over = 'win';
}

/** 狐：放箭之前先挪一步（最多两格，要走得过去），一回合一次。 */
export function hopCells(s) {
  if (s.hero.kind !== 'fox' || s.hero.hopped) return [];
  return reach(s, s.hero.at, 2 + (s.mods.hop ?? 0)).filter((c) => c !== s.hero.at);
}
export function hop(s0, cell) {
  if (!hopCells(s0).includes(cell)) return null;
  const s = clone(s0);
  const from = s.hero.at;
  s.hero.at = cell;
  s.hero.hopped = true;
  return { s, ev: [{ t: 'hop', from, to: cell }] };
}

// ---------- 敌人行动 ----------

/** 返回新局面和事件：上回合标好的先落下来 → 怒的、够得着你的一起出手 → 其余的走位 → 补人、又有几个发怒。 */
export function enemyPhase(s0, plot = null) {
  const s = clone(s0);
  const ev = [];
  const B = boardOf(s);
  const m = s.mods;
  if (s.over) return { s, ev };
  const c = { s, ev, booms: [] };
  const at = s.hero.at;
  const awed = !!s.awe; // 千里不留行：吓住了，这一回合谁都不动
  s.awe = false;
  if (awed) ev.push({ t: 'awe' });

  for (const f of s.foes.slice()) {
    if (f.poison > 0 && f.hp > 0) strike(c, f, f.poison, { src: 'poison', pure: true });
  }

  if (s.marks.length && !awed) {
    const marks = s.marks;
    s.marks = [];
    const byCell = new Map();
    for (const k of marks) if (!byCell.has(k.cell) || byCell.get(k.cell).dmg < k.dmg) byCell.set(k.cell, k);
    ev.push({ t: 'land', marks });
    if (byCell.has(at)) {
      const k = byCell.get(at);
      hitHero(s, k.dmg, ev, { src: k.kind, foe: k.by });
    }
    for (const f of s.foes.slice()) {
      const k = byCell.get(f.at);
      if (k && f.id !== k.by && f.hp > 0 && !FOES[f.type].chief) strike(c, f, k.dmg * 2 + s.act * 2, { src: k.kind, pure: true });
    }
    for (const f of s.foes) if (f.wind > 0) { f.wind = 0; f.cd = 1; f.acted = true; }
  }
  blowUp(c);
  checkOver(s);
  if (s.over) return { s, ev };

  // 够得着的先出手（按你停下那一刻的局面算，和地上标的一样）
  if (!awed) {
    const hitters = s.foes.filter((f) => !f.acted && threatens(s, f, at));
    for (const f of hitters) {
      if (f.hp <= 0) continue;
      f.acted = true;
      f.dir = B.face(f.at, at);
      const def = FOES[f.type];
      if (s.decoy >= 0 && threatens(s, f, s.decoy)) {
        ev.push({ t: 'atk', foe: f.id, at: f.at, to: s.decoy, kind: def.threat, decoy: true });
        continue;
      }
      ev.push({ t: 'atk', foe: f.id, at: f.at, to: at, kind: def.threat });
      const hurt = hitHero(s, def.atk, ev, { foe: f.id });
      if (!hurt && m.riposte) {
        ev.push({ t: 'riposte', foe: f.id });
        strike(c, f, m.riposte * 2 + s.hero.edge, { src: 'riposte', d: B.face(at, f.at) });
      }
      if (s.over) return { s, ev };
    }
    blowUp(c);
  }
  checkOver(s);
  if (s.over) return { s, ev };

  // 其余的走位：怒的逼上来，围观的有时挪一挪
  const R = stream(s);
  const order = s.foes.filter((f) => !f.acted).sort((a, b) => B.dist(a.at, at) - B.dist(b.at, at) || a.id - b.id);
  if (!awed) for (const f of order) if (f.mad || FOES[f.type].ward || R.chance(0.35)) act(s, f, ev, plot);
  for (const f of s.foes) {
    delete f.acted;
    if (f.stun > 0) f.stun--;
  }
  s.turn++;
  refill(s, ev, s.plan.flow ?? 0);
  if (s.plan.items) litter(s, ev, 0.45);
  if (!awed) enrage(s, ev);
  const boss = chiefOf(s);
  if (boss) {
    openUp(s, boss);
    if (s.turn === TIRED + 1) ev.push({ t: 'tired', foe: boss.id });
  }
  s.hero.qi = s.hero.qiMax + (m.qi ?? 0);
  s.hero.hopped = false;
  if (m.wall && s.hero.guard < 1) {
    s.hero.guard = 1;
    ev.push({ t: 'guard' });
  }
  s.decoy = -1;
  ev.push({ t: 'turn', n: s.turn });
  return { s, ev };
}

/** 走得到的空格（speed 步以内，含原地）。 */
export function reach(s, from, speed) {
  const B = boardOf(s);
  const seen = new Map([[from, 0]]);
  const q = [from];
  while (q.length) {
    const c = q.shift();
    const k = seen.get(c);
    if (k >= speed) continue;
    for (let d = 0; d < 6; d++) {
      const n = B.next(c, d);
      if (n < 0 || seen.has(n) || !free(s, n)) continue;
      seen.set(n, k + 1);
      q.push(n);
    }
  }
  return [...seen.keys()];
}

function act(s, f, ev, plot) {
  const B = boardOf(s);
  const def = FOES[f.type];
  const R = stream(s);
  const hero = s.hero.at;
  if (f.stun > 0 || def.still) return;
  f.dir = B.face(f.at, hero);
  if (def.boss) {
    bossAct(s, f, ev, plot);
    return;
  }
  if (f.cd > 0) {
    f.cd--;
    if (def.wind) return; // 砸完要缓一回合
  }
  // 力士：你在两格以内就举锤，下一回合砸四周一圈（连自己人一起砸）
  if (f.mad && def.wind && B.dist(f.at, hero) <= 2) {
    f.wind = 1;
    for (const cell of B.ring(f.at, 1)) if (s.terr[cell] !== ROCK) s.marks.push({ cell, dmg: def.atk, by: f.id, kind: 'smash' });
    ev.push({ t: 'wind', foe: f.id, at: f.at });
    return;
  }
  // 火药郎：隔一回合扔一颗，落在你现在站的地方和四周
  if (f.mad && def.lob && f.cd === 0) {
    f.cd = 2;
    for (const cell of [hero, ...B.ring(hero, 1)]) if (s.terr[cell] !== ROCK) s.marks.push({ cell, dmg: def.atk, by: f.id, kind: 'bomb' });
    ev.push({ t: 'lob', foe: f.id, at: f.at, to: hero });
    return;
  }
  // 郎中：给一个同伴套一层护体
  // （一个郎中只顾得上一个：上一个的护体还在，就不再套）
  if (def.ward && !s.foes.some((g) => g.ward > 0 && g.by === f.id)) {
    const mates = s.foes.filter((g) => g !== f && !FOES[g.type].ward && !FOES[g.type].thing && g.ward < 1);
    if (mates.length) {
      mates.sort((a, b) => Number(b.mad) - Number(a.mad) || B.dist(a.at, f.at) - B.dist(b.at, f.at) || a.id - b.id);
      mates[0].ward = 1;
      mates[0].by = f.id;
      ev.push({ t: 'bless', foe: f.id, to: mates[0].id });
    }
  }
  const was = f.at;
  const cells = def.blink && f.mad ? near(s, f) : reach(s, f.at, 1);
  let best = was, bv = -1e9;
  for (const cell of cells) {
    f.at = cell;
    f.dir = B.face(cell, hero);
    const dd = B.dist(cell, hero);
    let v = R.f() * 0.6;
    if (threatens(s, f, hero)) v += 6;
    if (!f.mad) v += R.f() * 3 - Math.abs(dd - 3) * 0.3;
    else if (def.keep) v += Math.min(dd, 4) * 0.9;
    else v -= dd * 1.2;
    if (s.marks.some((k) => k.cell === cell)) v -= 2.5;
    if (cell === was) v -= 0.3;
    if (v > bv) { bv = v; best = cell; }
  }
  f.at = best;
  f.dir = B.face(best, hero);
  if (best !== was) ev.push({ t: def.blink && f.mad ? 'blink' : 'move', foe: f.id, from: was, to: best, dir: f.dir });
  else ev.push({ t: 'face', foe: f.id, dir: f.dir });
}

function near(s, f) {
  const B = boardOf(s);
  const out = [];
  for (let c = 0; c < B.n; c++) if ((free(s, c) || c === f.at) && B.dist(c, s.hero.at) === 1) out.push(c);
  return out.length ? out : [f.at];
}

/**
 * 掌门：先想你下一步最想停在哪（plot(s) 给每一格一个分量，见 search.js），再把招落在那里。
 *   lines 划过全场的直线；rain 一片箭雨；dash 他自己画一笔，沿路冲过来。体力过半以后更狠。
 */
function bossAct(s, f, ev, plot) {
  const B = boardOf(s);
  const R = stream(s);
  const def = FOES[f.type];
  const rage = f.hp * 2 <= f.max;
  if (rage && s.phase === 1) {
    s.phase = 2;
    ev.push({ t: 'rage', foe: f.id });
  }
  const w = plot ? plot(s) : null;
  const score = (cells) => cells.reduce((n, c) => n + (w ? w[c] : B.dist(c, s.hero.at) <= 2 ? 1 : 0), 0);
  const mark = (cells, kind, dmg) => {
    for (const cell of new Set(cells)) if (cell >= 0 && s.terr[cell] !== ROCK && cell !== f.at) s.marks.push({ cell, dmg, by: f.id, kind });
  };
  if (def.boss === 'lines') {
    // 先往你那边走一步，再划线
    stepTo(s, f, ev, (c) => -Math.abs(B.dist(c, s.hero.at) - 2));
    const rays = [];
    for (let d = 0; d < 6; d++) {
      const cells = [];
      for (let c = B.next(f.at, d); c >= 0 && s.terr[c] !== ROCK; c = B.next(c, d)) cells.push(c);
      if (cells.length) rays.push({ d, cells, v: score(cells) + R.f() * 0.05 });
    }
    rays.sort((a, b) => b.v - a.v);
    const pick = rays.slice(0, rage ? 4 : 3);
    mark(pick.flatMap((r) => r.cells), 'spear', def.atk);
    ev.push({ t: 'cast', foe: f.id, kind: 'lines', dirs: pick.map((r) => r.d) });
  } else if (def.boss === 'rain') {
    stepTo(s, f, ev, (c) => Math.min(4, B.dist(c, s.hero.at)), 2);
    const cells = [];
    for (let c = 0; c < B.n; c++) if (s.terr[c] === FLOOR) cells.push([c, (w ? w[c] : 0) + R.f() * 0.02]);
    cells.sort((a, b) => b[1] - a[1]);
    mark(cells.slice(0, rage ? 14 : 10).map((x) => x[0]), 'arrow', def.atk);
    ev.push({ t: 'cast', foe: f.id, kind: 'rain' });
  } else if (def.boss === 'dash') {
    if (f.route) {
      // 上一回合画好的那一笔：冲到终点（路上的伤害在“落下来”那一步已经算过）
      const to = [...f.route].reverse().find((c) => c === f.at || free(s, c)) ?? f.at;
      ev.push({ t: 'dash', foe: f.id, path: f.route.slice(0, f.route.indexOf(to) + 1) });
      f.at = to;
      f.route = null;
    }
    // 画下一笔：贪心地串起你最想停的格子
    const path = [f.at];
    const seen = new Set(path);
    const len = rage ? 8 : 6;
    while (path.length <= len) {
      const cur = path[path.length - 1];
      let best = -1, bv = -1e9;
      for (let d = 0; d < 6; d++) {
        const n = B.next(cur, d);
        if (n < 0 || seen.has(n) || s.terr[n] !== FLOOR) continue;
        let v = (w ? w[n] : 0) * 3 + R.f() * 0.05;
        for (let e = 0; e < 6; e++) {
          const q = B.next(n, e);
          if (q >= 0 && !seen.has(q) && w) v += w[q];
        }
        if (v > bv) { bv = v; best = n; }
      }
      if (best < 0) break;
      path.push(best);
      seen.add(best);
    }
    f.route = path;
    mark(rage ? path.slice(1).flatMap((c, i) => [c, i === path.length - 2 ? c : -1]).concat(B.ring(path[path.length - 1], 1)) : path.slice(1), 'blade', def.atk);
    ev.push({ t: 'cast', foe: f.id, kind: 'dash', path });
  }
  f.dir = B.face(f.at, s.hero.at);
}

function stepTo(s, f, ev, value, speed = 1) {
  const was = f.at;
  let best = was, bv = -1e9;
  for (const c of reach(s, was, speed)) {
    const v = value(c) - (c === was ? 0.1 : 0);
    if (v > bv) { bv = v; best = c; }
  }
  if (best === was) return;
  f.at = best;
  ev.push({ t: 'move', foe: f.id, from: was, to: best, dir: boardOf(s).face(best, s.hero.at) });
}

/** 整个回合：收笔 + 敌人行动。 */
export function play(c, plot = null) {
  const a = finish(c);
  const b = enemyPhase(a.s, plot);
  return { s: b.s, mid: a.s, ev: a.ev, ev2: b.ev, kills: a.kills, cuts: a.cuts };
}
