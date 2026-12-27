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
export const THIEF = 4; // 飞贼几回合以后溜走
export const DRUM = 2; // 鼓手在，每回合多几个人发怒
export const OUTWIT = 3; // 识破一次虚招，多几点势
export const STAY = 4; // 对头头一回来，最多待几回合

export function clone(s) {
  return { ...s, hero: { ...s.hero }, foes: s.foes.map((f) => ({ ...f })), marks: s.marks.slice(), items: s.items.slice(), flags: s.flags.slice() };
}

export const boardOf = (s) => board(s.w, s.h);
export const cost = (f) => f.hp + (FOES[f.type].armor ?? 0); // 要多重的一下才斩得倒
export const foeAt = (s, cell) => {
  for (const f of s.foes) if (f.at === cell) return f;
  return null;
};
export const foeById = (s, id) => s.foes.find((f) => f.id === id) ?? null;
/** 头目、掌门、对头。场上有两个的话，先算斩了就赢的那个。 */
export const chiefOf = (s) => s.foes.find((f) => f.main) ?? s.foes.find((f) => FOES[f.type].chief) ?? null;
const walkable = (s, cell) => cell >= 0 && s.terr[cell] === FLOOR;
export const free = (s, cell) => walkable(s, cell) && s.hero.at !== cell && !foeAt(s, cell);

// ---------- 开场 ----------

/**
 * setup: {w, h, terr, hero: {kind, at, hp, max, edge, qiMax, ult}, act, seed, mods, plan}
 * plan: {goal 'count'|'chief', target 斩够几个赢, crowd 场上保持几个, flow 一回合最多补几个, table [[种类, 权重]…],
 *        hp [[体力, 权重]…], mad [第一回合起每回合新发怒几个…], chief {type, hp}, fixed [[种类, 格子, 体力]…],
 *        scene 场面（见 plans.js 的 SCENES）, rival {type, hp, max, turn 第几回合来, part 掉多少就走}, open 招式全亮出来（入门） }
 */
export function newBattle(setup) {
  const B = board(setup.w, setup.h);
  const s = {
    w: setup.w, h: setup.h, terr: setup.terr ?? new Array(B.n).fill(FLOOR),
    act: setup.act ?? 0, rng: setup.seed, turn: 1, over: '', plan: setup.plan, mods: setup.mods ?? {},
    hero: { kind: 'tiger', hp: 5, max: 5, edge: 1, qiMax: 3, shi: 0, guard: 0, dir: 0, hopped: false, ult: 0, ultLv: 1, ...setup.hero },
    foes: [], nextId: 1, marks: [], items: [], flags: [], kills: 0, best: 0, hurt: 0, loot: 0, thunder: 0, drunk: 0,
  };
  s.hero.qi = s.hero.qiMax + (s.mods.qi ?? 0) + (s.mods.opening ?? 0);
  s.hero.guard += s.mods.guard ?? 0;
  const ev = [];
  for (const [type, cell, hp] of s.plan.fixed ?? []) addFoe(s, type, cell, hp, ev);
  if (s.plan.chief) {
    const R = stream(s);
    const far = [];
    for (let c = 0; c < B.n; c++) if (free(s, c) && B.dist(c, s.hero.at) >= 3) far.push(c);
    const f = addFoe(s, s.plan.chief.type, R.pick(far), s.plan.chief.hp, ev);
    f.main = true;
    f.max = s.plan.chief.max ?? f.max;
  }
  const sc = s.plan.scene;
  if (sc === 'gu') bring(s, 'gu', ev);
  if (sc === 'zei') bring(s, 'zei', ev);
  if (sc === 'qi') plant(s, ev);
  if (s.plan.crowd) refill(s, ev, s.plan.crowd);
  enrage(s, ev);
  const boss = chiefOf(s);
  if (boss) openUp(s, boss);
  if (s.plan.items) for (let k = 0; k < 2; k++) litter(s, ev, 1);
  return s;
}

/** 场面里的那个人进场：鼓手站得远远的，飞贼也是。体力比场上的小兵高一截。 */
function bring(s, type, ev) {
  const B = boardOf(s), R = stream(s);
  const far = [];
  for (let c = 0; c < B.n; c++) if (free(s, c)) far.push([B.dist(c, s.hero.at) + R.f(), c]);
  far.sort((a, b) => b[0] - a[0]);
  if (!far.length) return;
  const hp = s.hero.edge + (s.mods.edge ?? 0) + Math.round((3 + s.act * 2) * (type === 'gu' ? 1 : 1.4));
  const f = addFoe(s, type, far[Math.min(far.length - 1, R.int(4))][1], hp, ev);
  f.left = type === 'zei' ? THIEF : 0;
}
/** 插三面旗：彼此隔开，也别插在你脚边。 */
function plant(s, ev) {
  const B = boardOf(s), R = stream(s);
  s.flags = [];
  for (let k = 0; k < 3; k++) {
    const ok = [];
    for (let c = 0; c < B.n; c++) if (walkable(s, c) && B.dist(c, s.hero.at) >= 2 && s.flags.every((x) => B.dist(x, c) >= 2 && B.dist(x, c) <= 4)) ok.push(c);
    if (!ok.length) break;
    s.flags.push(R.pick(ok));
  }
  ev.push({ t: 'plant', at: s.flags.slice() });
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
  if (enough(s)) return; // 斩够了数还没完，只会是在等对头：剩下的人不敢再上
  const n = Math.min(flow, p.crowd - s.foes.filter((f) => !FOES[f.type].chief && !FOES[f.type].thing && !FOES[f.type].guest).length);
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
    if (FOES[type].hunt) hp = Math.min(hp, s.hero.edge + (s.mods.edge ?? 0) + 2 + s.act); // 刺客身子薄：盯上你的人，得有办法先斩掉
    // 场上总要有几个砍得动的：从你的剑锋起，一个比一个多一点，好让这一笔起得了头
    const base = s.hero.edge + (s.mods.edge ?? 0);
    const soft = (n) => s.foes.filter((f) => !FOES[f.type].thing && !FOES[f.type].guest && cost(f) <= base + n).length;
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
  const f = { id: s.nextId++, type, at: cell, dir: boardOf(s).face(cell, s.hero.at), hp, max: hp, mad: !!FOES[type].chief, stun: 0, poison: 0, ward: 0, wind: 0, cd: 0, open: -1, bare: false, real: -1, seen: true };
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
  if (s.turn > 1 && s.foes.some((f) => FOES[f.type].drum && f.stun <= 0)) n += DRUM;
  const cool = s.foes.filter((f) => !f.mad && !FOES[f.type].calm && f.stun <= 0);
  cool.sort((a, b) => B.dist(a.at, s.hero.at) - B.dist(b.at, s.hero.at) || a.id - b.id);
  while (n-- > 0 && cool.length) {
    const f = cool.splice(R.int(Math.min(5, cool.length)), 1)[0];
    if (FOES[f.type].hunt && s.foes.some((g) => g.mad && FOES[g.type].hunt)) { n++; continue; } // 盯着你的刺客一次只有一个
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
    case 'hunt': return true; // 刺客：你在哪都到得了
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

/** 怒枪手横在身前的枪：面朝的那条线两格。从枪尖前面穿过去要挨一下（先斩了他，或者绕开）。 */
export function spearLine(s, f) {
  if (!FOES[f.type].bar || !f.mad || f.stun > 0) return [];
  const B = boardOf(s), out = [];
  for (let k = 0, c = B.next(f.at, f.dir); k < 2 && c >= 0 && s.terr[c] !== ROCK; k++, c = B.next(c, f.dir)) out.push(c);
  return out;
}
/** 盯上你的刺客：停在哪都躲不掉，只能这一笔先斩了他。 */
export const huntersOf = (s) => s.foes.filter((f) => FOES[f.type].hunt && f.mad && f.stun <= 0);

/** 标在地上的这一格是不是说不准的：头目、掌门亮出两招，只有一招是真的，还没看破。 */
export const unsure = (s, m) => m.o !== undefined && !foeById(s, m.by)?.seen;
/** 这一格下一回合真的会落下来吗（规则自己用；玩家看不到）。 */
const lands = (s, m) => m.o === undefined || m.o === foeById(s, m.by)?.real;

/**
 * 这一刻停在 cell，敌人行动时一共会打来几下、几点（不算格挡）。maybe：两招里只有一招是真的，说不准会不会挨的几点。
 * hunt：不把盯着你的刺客算进来（地上标红格子用——他哪都到得了，全标红就看不清了）。
 */
export function incoming(s, cell, hunt = true) {
  let hits = 0, dmg = 0, maybe = 0;
  for (const f of s.foes) if ((hunt || !FOES[f.type].hunt) && threatens(s, f, cell)) { hits++; dmg += FOES[f.type].atk; }
  let mark = 0;
  const two = new Map(); // 虚实两招都罩着这一格：那就躲不掉
  for (const m of s.marks) {
    if (m.cell !== cell) continue;
    if (!unsure(s, m)) mark = Math.max(mark, m.dmg);
    else if (two.has(m.by) && two.get(m.by) !== m.o) mark = Math.max(mark, m.dmg);
    else { two.set(m.by, m.o); maybe = Math.max(maybe, m.dmg); }
  }
  if (mark) { hits++; dmg += mark; }
  return { hits, dmg, maybe: Math.max(0, maybe - mark) };
}

/** 每一格停下来会挨几点：sure 一定的，maybe 说不准的。 */
export function dangerMap(s) {
  const sure = [], maybe = [];
  for (let c = 0; c < s.terr.length; c++) {
    const r = walkable(s, c) ? incoming(s, c, false) : { dmg: 0, maybe: 0 };
    sure.push(r.dmg);
    maybe.push(r.maybe);
  }
  return { sure, maybe };
}

// ---------- 画一笔 ----------

/** ult：这一笔用绝学。 */
export function begin(s0, ult = false) {
  const s = clone(s0);
  const m = s.mods;
  const c = {
    s, start: s.hero.at, at: s.hero.at, path: [s.hero.at], qi: s.hero.qi, shi: s.hero.shi, dir: -1, run: 0,
    cuts: 0, kills: 0, last: 0, loops: 0, glide: m.glide ?? 0, ev: [], booms: [], stood: true, done: false, ult, log: [], grazed: [], flags: [],
  };
  if (ult) {
    s.hero.ult = 0;
    c.qi += s.hero.kind === 'tiger' ? 4 + s.hero.ultLv : 1 + s.hero.ultLv;
  }
  return c;
}

export const cloneStroke = (c) => ({ ...c, s: clone(c.s), path: c.path.slice(), ev: c.ev.slice(), booms: c.booms.slice(), log: c.log.slice(), grazed: c.grazed.slice(), flags: c.flags.slice() });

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

/** 身子从怒枪手的枪尖前面穿过去：挨一下。一笔里同一杆枪只管一次。 */
function graze(c, cell) {
  const { s } = c;
  for (const f of s.foes) {
    if (c.grazed.includes(f.id) || !spearLine(s, f).includes(cell)) continue;
    c.grazed.push(f.id);
    c.ev.push({ t: 'graze', foe: f.id, at: f.at, to: cell });
    hitHero(s, 1, c.ev, { foe: f.id, src: 'graze' });
    if (s.over) c.done = true;
  }
}
/** 一笔经过旗子。 */
function pass(c, cell) {
  if (!c.s.flags.includes(cell) || c.flags.includes(cell)) return;
  c.flags.push(cell);
  c.ev.push({ t: 'flag', at: cell, n: c.flags.length });
}

/** 剑：穿身而过。 */
function stepBlade(c, cell, d) {
  const { s } = c;
  const foe = foeAt(s, cell);
  if (foe && blocked(c, foe, d)) return 'shield';
  if (!pay(c, d)) return 'qi';
  c.ev.push({ t: 'step', from: c.at, to: cell, dir: d, qi: c.qi, foe: foe?.id ?? 0 });
  c.at = cell;
  c.path.push(cell);
  graze(c, cell);
  if (c.done) return '';
  take(c, cell);
  pass(c, cell);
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
  const shi = c.shi, last = c.last;
  let any = false, top = last, back = false;
  for (const f of hits) {
    if (!s.foes.includes(f)) continue;
    if (f.at === cell && blocked(c, f, d)) {
      c.ev.push({ t: 'clang', foe: f.id });
      continue;
    }
    // 同一枪扎到的几个：伤害一样，都和这一枪之前斩的比大小，气最多回一点
    c.shi = shi;
    c.last = last;
    const had = c.qi;
    cut(c, f, d);
    if (c.qi > had && back) { c.qi--; c.ev.splice(c.ev.findLastIndex((e) => e.t === 'refund'), 1); }
    back = back || c.qi > had;
    top = Math.max(top, c.last);
    any = true;
  }
  c.last = top;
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
  graze(c, cell);
  if (c.done) return '';
  take(c, cell);
  pass(c, cell);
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
  pass(c, cell);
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
  const back = turn(f.dir, d) === 0;
  const weak = f.bare || (f.open >= 0 && f.open === opposite(d));
  if (back && m.back) dmg *= 1 + m.back;
  if (weak) dmg *= 2;
  if (def.chief && s.turn > TIRED) dmg *= 1 + Math.ceil((s.turn - TIRED) / 6);
  if (m.last && s.hero.hp <= m.last) dmg *= 2;
  if (f.stun > 0 && m.press) dmg *= 1 + m.press;
  if (def.chief && weak) { f.open = -1; f.bare = false; } // 破绽一笔里只管一下，他立刻护住
  c.cuts++;
  c.shi += 1 + (m.snow ?? 0);
  if (m.sting && c.cuts % 3 === 0) c.shi += m.sting;
  c.log.push({ at: f.at, d, dmg });
  const was = f.hp;
  if (strike(c, f, dmg, { d, n: c.cuts, back: back && !!m.back, weak, main: true })) {
    // 斩倒一个比上一个大的，这一步的气就回来了：从小斩到大，一路不停
    const round = c.bent && c.loops < (m.loop ?? 0) && was <= c.last; // 回旋步：拐着弯斩倒的，小的也算
    if (round) c.loops++;
    if (def.thing || was > c.last || round) { c.qi++; c.ev.push({ t: 'refund', at: f.at, qi: c.qi }); }
    if (!def.thing) c.last = was;
  } else {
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
  if (def.boom) c.booms.push({ at: f.at, dmg: def.boom + s.act * 3 });
  if (!def.thing) {
    s.kills++;
    s.hero.ult = Math.min(ULT_COST, s.hero.ult + 1);
  }
  if (f.main) s.chiefDown = true;
  if (f.rival) { s.rival = { hp: 0 }; c.ev.push({ t: 'fallen', foe: f.id }); }
  // 人倒了，他举起来的招也就散了（扔出去的火药照样落）
  if (s.marks.some((k) => k.by === f.id && k.kind !== 'bomb')) {
    s.marks = s.marks.filter((k) => k.by !== f.id || k.kind === 'bomb');
    c.ev.push({ t: 'unmark', foe: f.id });
  }
  if (def.flee) {
    const n = 16 + s.act * 9;
    s.loot += n;
    c.ev.push({ t: 'purse', at: f.at, n });
  }
  if (def.drum) {
    // 鼓声一停，全场泄气
    const calm = s.foes.filter((g) => g.mad && !FOES[g.type].chief);
    for (const g of calm) { g.mad = false; if (g.wind > 0) { g.wind = 0; s.marks = s.marks.filter((k) => k.by !== g.id); } }
    s.hush = true;
    s.drumAt = s.turn + 3; // 过几回合又抬上来一面
    c.ev.push({ t: 'quell', at: f.at, foes: calm.map((g) => g.id) });
  }
  if (m.miasma && f.poison > 0) for (const g of s.foes) if (B.dist(g.at, f.at) === 1) g.poison += f.poison + m.miasma - 1;
  if (c.kills !== undefined) {
    if (!def.thing) c.kills++;
    if (m.borrow && c.kills > 0 && c.kills % (4 - m.borrow) === 0) c.qi += 1;
    if (m.burst && c.kills === 5 - m.burst && !def.thing) c.booms.push({ at: f.at, dmg: 3 + m.burst * 2 + s.act * 2 });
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
    // 随影：残影跟着这一笔再走一遍，每一刀斩左右两旁，伤害一半
    if (m.shadow && c.log.length) {
      c.ev.push({ t: 'shadow', path: c.path.slice() });
      for (const L of c.log) for (const q of [1, 5]) {
        const g = foeAt(s, B.next(L.at, (L.d + q) % 6));
        if (g) strike(c, g, Math.ceil(L.dmg / 2), { d: (L.d + q) % 6, src: 'shadow' });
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
  if (c.flags.length && c.flags.length === s.flags.length) {
    // 一笔连过所有的旗：绝学立刻攒满，旗子换个地方再插
    h.ult = ULT_COST;
    c.ev.push({ t: 'banner' });
    if (!s.over) plant(s, c.ev);
  }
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
  if (s.plan.goal === 'chief' ? s.chiefDown : enough(s) && !waiting(s)) s.over = 'win';
}
/** 斩够数了。 */
const enough = (s) => s.plan.goal === 'count' && s.kills >= s.plan.target;
/** 对头这一场还没了结：没来就等他来，来了就得把他打跑（或者斩了）。 */
const waiting = (s) => !!s.plan.rival && (!s.rival || s.foes.some((f) => f.rival));

/** 敌人这一回合要不要猜你会停在哪（要的话 enemyPhase 得带上 search.js 的 plot）。 */
export const guesses = (s) => s.plan.scene === 'leng' || s.foes.some((f) => FOES[f.type].boss);

/** 花 1 点气，看破头目（掌门）这两招哪一招是真的。 */
export const canRead = (s, f) => !!f && !f.seen && f.real >= 0 && s.hero.qi >= 2;
export function read(s0, id) {
  const f0 = foeById(s0, id);
  if (!canRead(s0, f0)) return null;
  const s = clone(s0);
  const f = foeById(s, id);
  s.hero.qi--;
  f.seen = true;
  s.marks = s.marks.filter((k) => k.by !== id || k.o === undefined || k.o === f.real);
  return { s, ev: [{ t: 'read', foe: id }] };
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
    const marks = s.marks.filter((k) => lands(s, k));
    const fake = s.marks.filter((k) => !lands(s, k));
    s.marks = [];
    const byCell = new Map();
    for (const k of marks) if (!byCell.has(k.cell) || byCell.get(k.cell).dmg < k.dmg) byCell.set(k.cell, k);
    ev.push({ t: 'land', marks, fake });
    // 站在虚招里、真招没落到你头上：识破了，他一身都是破绽
    const tricked = foeById(s, fake.find((k) => k.cell === at)?.by ?? 0);
    if (tricked && !tricked.seen && !marks.some((k) => k.cell === at)) {
      tricked.bare = true;
      s.hero.shi += OUTWIT;
      ev.push({ t: 'outwit', foe: tricked.id, n: OUTWIT });
    }
    if (byCell.has(at)) {
      const k = byCell.get(at);
      hitHero(s, k.dmg, ev, { src: k.kind, foe: k.by });
    }
    for (const f of s.foes.slice()) {
      const k = byCell.get(f.at);
      if (k && f.id !== k.by && f.hp > 0 && !FOES[f.type].chief) strike(c, f, k.dmg * 2 + s.act * 2, { src: k.kind, pure: true });
    }
    for (const k of marks) if (k.kind === 'crack') crumble(s, k.cell, ev);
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

  // 对头挨够了就走，下回再来
  const rv = s.foes.find((f) => f.rival);
  if (rv && (rv.max0 - rv.hp >= s.plan.rival.part || (s.plan.goal === 'count' && s.turn >= s.plan.rival.turn + STAY))) {
    s.rival = { hp: rv.hp };
    s.foes.splice(s.foes.indexOf(rv), 1);
    ev.push({ t: 'leave', foe: rv.id, at: rv.at });
    checkOver(s);
    if (s.over) return { s, ev };
  }

  // 其余的走位：怒的逼上来，围观的有时挪一挪
  const R = stream(s);
  const order = s.foes.filter((f) => !f.acted).sort((a, b) => B.dist(a.at, at) - B.dist(b.at, at) || a.id - b.id);
  if (!awed) for (const f of order) if (f.mad || FOES[f.type].ward || FOES[f.type].flee || R.chance(0.35)) act(s, f, ev, plot);
  for (const f of s.foes.slice()) {
    if (!FOES[f.type].flee || --f.left > 0) continue;
    s.foes.splice(s.foes.indexOf(f), 1);
    ev.push({ t: 'gone', foe: f.id, at: f.at });
  }
  for (const f of s.foes) {
    delete f.acted;
    if (f.stun > 0) f.stun--;
  }
  s.turn++;
  if (s.plan.rival && s.turn === s.plan.rival.turn && !s.rival) enterRival(s, ev);
  if (s.plan.scene === 'gu' && s.turn === s.drumAt) bring(s, 'gu', ev);
  refill(s, ev, s.plan.flow ?? 0);
  if (s.plan.items) litter(s, ev, 0.45);
  if (!awed && !s.hush) enrage(s, ev);
  s.hush = false;
  if (s.plan.scene === 'leng') volley(s, ev, plot);
  if (s.plan.scene === 'ta') crack(s, ev);
  for (const f of s.foes) if (FOES[f.type].chief) openUp(s, f);
  const boss = chiefOf(s);
  if (boss && s.turn === TIRED + 1) ev.push({ t: 'tired', foe: boss.id });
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

/** 对头跳进场子：离你远远地落下来。 */
function enterRival(s, ev) {
  const B = boardOf(s), R = stream(s), p = s.plan.rival;
  const far = [];
  for (let c = 0; c < B.n; c++) if (free(s, c) && B.dist(c, s.hero.at) >= 3) far.push(c);
  if (!far.length) return;
  const f = addFoe(s, p.type, R.pick(far), p.hp, []);
  f.max = p.max;
  f.max0 = p.hp;
  f.rival = true;
  s.rival = { hp: p.hp };
  ev.push({ t: 'enter', foe: f.id, type: f.type, at: f.at, hp: f.hp });
}

/** 冷箭：场外的人挑一条线，下一回合射过来，挡在线上的谁都躲不过。挑你最想停的那条。 */
function volley(s, ev, plot) {
  const B = boardOf(s), R = stream(s);
  const w = plot ? plot(s) : null;
  const lines = [];
  for (let c = 0; c < B.n; c++) for (let d = 0; d < 3; d++) {
    if (B.next(c, (d + 3) % 6) >= 0) continue; // 从边上射进来
    const cells = [];
    for (let k = c; k >= 0; k = B.next(k, d)) cells.push(k);
    if (cells.length >= 4) lines.push({ cells, d, v: cells.reduce((n, k) => n + (w ? w[k] : B.dist(k, s.hero.at) <= 1 ? 0.3 : 0), 0) + R.f() * 0.12 });
  }
  lines.sort((a, b) => b.v - a.v);
  for (const L of lines.slice(0, s.act > 1 ? 2 : 1)) {
    for (const cell of L.cells) if (s.terr[cell] !== ROCK) s.marks.push({ cell, dmg: 1, by: 0, kind: 'arrow' });
    ev.push({ t: 'aim', cells: L.cells, dir: L.d });
  }
}

/** 塌：先裂两格，下一回合掉下去。留下的地方总还连成一片。 */
function crack(s, ev) {
  const B = boardOf(s), R = stream(s);
  const solid = [];
  for (let c = 0; c < B.n; c++) if (s.terr[c] === FLOOR) solid.push(c);
  if (solid.length <= 20) return;
  const cells = [];
  const rim = (c) => { for (let d = 0; d < 6; d++) { const k = B.next(c, d); if (k < 0 || s.terr[k] === PIT) return true; } return false; };
  for (let k = 0; k < 2; k++) {
    // 从边上往里塌：多挑离你近的
    const ok = solid.filter((c) => !cells.includes(c) && rim(c) && whole(s, [...cells, c]));
    if (!ok.length) break;
    cells.push(R.weighted(ok.map((c) => [c, 1 + Math.max(0, 4 - B.dist(c, s.hero.at))])));
  }
  for (const cell of cells) s.marks.push({ cell, dmg: 1, by: 0, kind: 'crack' });
  if (cells.length) ev.push({ t: 'crack', cells });
}
/** 去掉这几格，剩下的还连成一片吗。 */
function whole(s, gone) {
  const B = boardOf(s);
  const ok = (c) => c >= 0 && s.terr[c] === FLOOR && !gone.includes(c);
  let from = -1, n = 0;
  for (let c = 0; c < B.n; c++) if (ok(c)) { n++; from = c; }
  const seen = new Set([from]), q = [from];
  while (q.length) {
    const c = q.pop();
    for (let d = 0; d < 6; d++) { const k = B.next(c, d); if (ok(k) && !seen.has(k)) { seen.add(k); q.push(k); } }
  }
  return seen.size === n;
}
/** 这一格掉下去了：站在上面的敌人跟着掉，你跳到旁边（那一下在 land 里已经挨过了）。 */
function crumble(s, cell, ev) {
  const B = boardOf(s);
  s.terr = s.terr.slice();
  s.terr[cell] = PIT;
  ev.push({ t: 'crumble', at: cell });
  const f = foeAt(s, cell);
  if (f && !FOES[f.type].chief) fell({ s, ev, booms: [] }, f, {}, 0);
  s.items = s.items.filter((i) => i.at !== cell);
  s.flags = s.flags.filter((c) => c !== cell);
  const jump = (from) => {
    for (let r = 1; r < 9; r++) for (let c = 0; c < B.n; c++) if (B.dist(c, from) === r && free(s, c)) return c;
    return from;
  };
  if (f && FOES[f.type].chief) { const to = jump(cell); ev.push({ t: 'move', foe: f.id, from: cell, to, dir: f.dir }); f.at = to; }
  if (s.hero.at === cell) { const to = jump(cell); ev.push({ t: 'leap', from: cell, to }); s.hero.at = to; }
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
  if (def.hunt && f.mad) { ev.push({ t: 'face', foe: f.id, dir: f.dir }); return; } // 盯死了，不用走
  const cells = reach(s, f.at, def.flee ? 2 : 1);
  let best = was, bv = -1e9;
  for (const cell of cells) {
    f.at = cell;
    f.dir = B.face(cell, hero);
    const dd = B.dist(cell, hero);
    let v = R.f() * 0.6;
    if (threatens(s, f, hero)) v += 6;
    if (def.flee) v += dd * 1.5 + reach(s, cell, 1).length * 0.35; // 飞贼：离你越远越好，别把自己逼进死角
    else if (!f.mad) v += R.f() * 3 - Math.abs(dd - 3) * 0.3;
    else if (def.keep) v += Math.min(dd, 4) * 0.9;
    else v -= dd * 1.2;
    if (s.marks.some((k) => k.cell === cell)) v -= 2.5;
    if (cell === was) v -= 0.3;
    if (v > bv) { bv = v; best = cell; }
  }
  f.at = best;
  f.dir = B.face(best, hero);
  if (best !== was) ev.push({ t: 'move', foe: f.id, from: was, to: best, dir: f.dir });
  else ev.push({ t: 'face', foe: f.id, dir: f.dir });
}

/**
 * 对头和掌门：先想你下一步最想停在哪（plot(s) 给每一格一个分量，见 search.js），再摆出两招，一招是真的、一招是虚的，
 * 哪招罩得住你最想去的地方，哪招就更可能是真的。你可以躲开两招，可以赌，也可以花 1 点气看破。
 *   chop 屠三刀：直劈（身前六格）或者横扫（四周一圈）   knife 夜无声：三道飞刀，或者另外三道
 *   ram 铁山：直冲到底，或者跳起来砸在你头上   lines 周定岳：三道枪线，或者另外三道
 *   rain 陆听弦：两片箭雨   dash 柳疏风：两条剑路
 * 体力过半以后更狠。
 */
function bossAct(s, f, ev, plot) {
  const B = boardOf(s);
  const R = stream(s);
  const def = FOES[f.type];
  const rage = f.hp * 2 <= f.max;
  if (rage && !f.raged) {
    f.raged = true;
    ev.push({ t: 'rage', foe: f.id });
  }
  if (f.routes) {
    // 上一回合画好的那一笔：冲到终点（路上的伤害在“落下来”那一步已经算过）
    const route = f.routes[f.real];
    f.routes = null;
    const to = [...route].reverse().find((c) => c === f.at || free(s, c)) ?? f.at;
    if (to !== f.at) ev.push({ t: 'dash', foe: f.id, path: route.slice(0, route.indexOf(to) + 1) });
    f.at = to;
  }
  const w = plot ? plot(s) : null;
  const near = (c) => (w ? w[c] : B.dist(c, s.hero.at) <= 2 ? 0.1 : 0);
  const score = (cells) => cells.reduce((n, c) => n + near(c), 0);
  const ray = (from, d, far = 99) => { const out = []; for (let c = B.next(from, d), k = 0; c >= 0 && s.terr[c] !== ROCK && k < far; c = B.next(c, d), k++) out.push(c); return out; };
  const dirs = [0, 1, 2, 3, 4, 5];
  let two = [[], []], kind = def.boss, extra = [], routes = null;
  if (def.boss === 'chop') {
    stepTo(s, f, ev, (c) => -Math.abs(B.dist(c, s.hero.at) - 1), 2);
    const wedge = (d) => { const o = [B.next(f.at, d), B.next(f.at, (d + 1) % 6), B.next(f.at, (d + 5) % 6)]; for (const q of o.slice()) if (q >= 0) o.push(B.next(q, d)); return o; };
    const d = dirs.map((x) => [score(wedge(x).filter((c) => c >= 0)) + R.f() * 0.02, x]).sort((a, b) => b[0] - a[0])[0][1];
    two = [wedge(d), B.ring(f.at, 1)];
    if (rage) two[1] = two[1].concat(B.ring(f.at, 2).filter((c) => B.lineDir(f.at, c) >= 0));
    f.aim = d;
  } else if (def.boss === 'knife' || def.boss === 'lines') {
    const far = def.boss === 'knife' ? 4 : 99;
    stepTo(s, f, ev, (c) => -Math.abs(B.dist(c, s.hero.at) - 2), def.boss === 'knife' ? 4 : 1);
    two = [[0, 2, 4], [1, 3, 5]].map((ds) => ds.flatMap((d) => ray(f.at, d, far)));
    if (rage) extra = dirs.map((d) => ray(f.at, d, far)).sort((a, b) => score(b) - score(a))[0]; // 过半：最要紧的那一道是实的，跑不掉
  } else if (def.boss === 'ram') {
    stepTo(s, f, ev, (c) => (B.lineDir(c, s.hero.at) >= 0 ? 1 : 0) - Math.abs(B.dist(c, s.hero.at) - 3) * 0.3);
    const lanes = dirs.map((d) => { const mid = ray(f.at, d); return mid.length ? { d, cells: rage ? [...mid, B.next(f.at, (d + 1) % 6), B.next(f.at, (d + 5) % 6), ...mid.slice(0, 2).flatMap((c) => [B.next(c, (d + 1) % 6), B.next(c, (d + 5) % 6)])] : mid, mid } : null; }).filter(Boolean);
    const L = lanes.sort((a, b) => score(b.mid) - score(a.mid))[0];
    const hit = dirs.length ? spot(s, near, L.mid) : s.hero.at;
    two = [L.cells, [hit, ...B.ring(hit, 1)]];
    routes = [[f.at, ...L.mid], [f.at, hit]];
  } else if (def.boss === 'rain') {
    stepTo(s, f, ev, (c) => Math.min(4, B.dist(c, s.hero.at)), 2);
    const a = spot(s, near, []), b = spot(s, near, [], (c) => B.dist(c, a) >= 3);
    const more = (c, not) => { const o = []; for (let k = 0; k < B.n; k++) if (s.terr[k] === FLOOR && B.dist(k, c) === 2 && !not.includes(k)) o.push(k); return o.sort((x, y) => near(y) - near(x) || x - y).slice(0, rage ? 6 : 3); };
    const A = [a, ...B.ring(a, 1)], C = [b, ...B.ring(b, 1)];
    two = [A.concat(more(a, A)), C.concat(more(b, C))];
  } else if (def.boss === 'dash') {
    const first = walk(s, f, near, R, rage ? 8 : 6, []);
    const second = walk(s, f, near, R, rage ? 8 : 6, first.slice(1));
    routes = [first, second];
    two = routes.map((p) => (rage ? p.slice(1).concat(B.ring(p[p.length - 1], 1)) : p.slice(1)));
  }
  two = two.map((cells) => [...new Set(cells)].filter((c) => c >= 0 && s.terr[c] !== ROCK && c !== f.at));
  const [a, b] = two.map(score);
  f.real = R.chance(0.25 + 0.5 * (a + b > 0 ? a / (a + b) : 0.5)) ? 0 : 1;
  f.seen = !!s.plan.open;
  f.routes = routes;
  const dmg = f.rival && s.plan.goal === 'count' ? 1 : def.atk; // 对头头一回来只是试探
  for (const o of [0, 1]) if (!f.seen || o === f.real) for (const cell of two[o]) s.marks.push({ cell, dmg, by: f.id, kind, o });
  for (const cell of new Set(extra)) if (cell !== f.at) s.marks.push({ cell, dmg, by: f.id, kind });
  ev.push({ t: 'cast', foe: f.id, kind });
  f.dir = B.face(f.at, s.hero.at);
}
/** 你最想停的那一格（不算 not 里的）。 */
function spot(s, near, not, ok = () => true) {
  let best = s.hero.at, bv = -1;
  for (let c = 0; c < s.terr.length; c++) if (s.terr[c] === FLOOR && !not.includes(c) && ok(c) && near(c) > bv) { bv = near(c); best = c; }
  return best;
}
/** 掌门画的一笔：贪心地串起你最想停的格子，尽量不重复 not 里的。 */
function walk(s, f, near, R, len, not) {
  const B = boardOf(s);
  const path = [f.at];
  const seen = new Set(path);
  while (path.length <= len) {
    const cur = path[path.length - 1];
    let best = -1, bv = -1e9;
    for (let d = 0; d < 6; d++) {
      const n = B.next(cur, d);
      if (n < 0 || seen.has(n) || s.terr[n] !== FLOOR) continue;
      let v = near(n) * 3 + R.f() * 0.05 - (not.includes(n) ? 0.6 : 0);
      for (let e = 0; e < 6; e++) { const q = B.next(n, e); if (q >= 0 && !seen.has(q)) v += near(q); }
      if (v > bv) { bv = v; best = n; }
    }
    if (best < 0) break;
    path.push(best);
    seen.add(best);
  }
  return path;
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
