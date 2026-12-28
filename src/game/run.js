// 一局：三章，每章一张小路线图，走到头是掌门。这里只管流程和数，不碰画面。
import { Rng, stream } from './rng.js';
import { ARTS, SIGN, compile } from './arts.js';
import { HEROES } from './heroes.js';
import { newBattle } from './battle.js';
import { planFor, heatSum, scenesOf, BOUNTY, TOUGH } from './plans.js';
import { RELICS, FREE_SCHOOLS } from './meta.js';

export const SAVE_VERSION = 3;
const LAYERS = 6; // 每章五层，加一层掌门
const UNDO = 1; // 一章能悔几次棋
export const EDGE = 3; // 一出山的修为
export const GROW = { battle: 0.18, elite: 0.3, boss: 0.5 }; // 打赢一场，修为涨几成
export const BREATH = 1; // 打赢一场，歇口气回几点体力

/** 每一层放哪些节点。 */
const ROWS = [
  [[['battle', 1]], [['battle', 1]]],
  [[['battle', 3], ['event', 2]], [['battle', 1]], [['battle', 1], ['event', 1]]],
  [[['elite', 1]], [['battle', 2], ['event', 1]], [['shop', 1]]],
  [[['battle', 2], ['rest', 1]], [['event', 1], ['battle', 1]], [['battle', 1], ['elite', 1]]],
  [[['rest', 1]], [['shop', 1], ['rest', 1]]],
  [[['boss', 1]]],
];

export function makeMap(seed, ch) {
  const R = stream({ rng: Rng.seed(seed, 100 + ch) });
  const layers = ROWS.map((row, layer) => row.map((opts, col) => ({ id: `${ch}-${layer}-${col}`, layer, col, n: row.length, kind: R.weighted(opts), to: [], seed: R.int(1e9) })));
  // 每一场遭遇是什么场面：写在图上，自己挑
  const scenes = scenesOf(stream({ rng: Rng.seed(seed, 200 + ch) }), ch);
  let k = 0;
  for (const n of layers.flat()) if (n.kind === 'battle') n.scene = scenes[k++ % scenes.length];
  // 连线：挨着的连过去，保证每个点都有来路和去路，不交叉
  for (let l = 0; l < layers.length - 1; l++) {
    const a = layers[l], b = layers[l + 1];
    const pos = (x, n) => (n === 1 ? 0.5 : x / (n - 1));
    for (const u of a) {
      const p = pos(u.col, a.length);
      const near = b.slice().sort((x, y) => Math.abs(pos(x.col, b.length) - p) - Math.abs(pos(y.col, b.length) - p) || x.col - y.col);
      u.to.push(near[0].id);
      if (near[1] && Math.abs(pos(near[1].col, b.length) - p) <= 0.51 && R.chance(0.7)) u.to.push(near[1].id);
    }
    for (const v of b) {
      if (a.some((u) => u.to.includes(v.id))) continue;
      const p = pos(v.col, b.length);
      a.slice().sort((x, y) => Math.abs(pos(x.col, a.length) - p) - Math.abs(pos(y.col, a.length) - p))[0].to.push(v.id);
    }
    // 去掉交叉
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
      const col = (id) => b.find((v) => v.id === id).col;
      for (const x of a[i].to.slice()) for (const y of a[j].to.slice()) {
        if (col(x) <= col(y)) continue;
        const spare = (u, id) => u.to.length > 1 && a.some((w) => w !== u && w.to.includes(id));
        if (spare(a[i], x)) a[i].to.splice(a[i].to.indexOf(x), 1);
        else if (spare(a[j], y)) a[j].to.splice(a[j].to.indexOf(y), 1);
      }
    }
    for (const u of a) u.to = [...new Set(u.to)].sort();
  }
  return layers.flat();
}

/** kit：从江湖谱带来的 {schools 学得到哪几门, skill 用第几式绝学, relic 带哪件信物}。 */
export function newRun(hero, seed, heat = 0, daily = '', kit = {}) {
  const h = HEROES[hero];
  const hot = heatSum(heat);
  const run = {
    v: SAVE_VERSION, seed, hero, heat, daily, kit: { schools: FREE_SCHOOLS, skill: 0, relic: '', ...kit },
    body: h.hp + hot.max, hp: 0, max: 0, full: 0, // body 不算心法的体力上限；max 眼下的上限；full 没被“伤身”扣过的上限
    edge: EDGE, ultLv: 1, silver: 0, arts: {}, undo: Math.max(0, UNDO + hot.undo),
    ch: 0, map: makeMap(seed, 0), at: '', trail: [], phase: 'start', battle: null, offer: null, rival: null, fought: 0, omen: null,
    rng: { reward: Rng.seed(seed, 1), event: Rng.seed(seed, 2) },
    stats: { kills: 0, best: 0, peak: 0, turns: 0, battles: 0, won: 0, elite: 0, boss: 0, clean: 0 },
    result: '',
  };
  refit(run);
  run.hp = run.max;
  meet(run);
  run.offer = { kind: 'start', picks: signs(run) };
  return run;
}
const relicOf = (run) => RELICS[run.kit.relic] ?? {};
/** 体力上限重算一遍：涨了多少，体力跟着补多少。 */
function refit(run) {
  const { hp, lost } = compile(run.arts);
  const was = run.max;
  run.max = Math.max(1, run.body + hp + (relicOf(run).hp ?? 0));
  run.full = run.max + lost;
  run.hp = Math.min(run.max, run.hp + Math.max(0, run.max - was));
}
/** 修为涨几成（至少一点）。返回涨了几点。 */
export const gainOf = (run, k) => Math.max(1, Math.round(run.edge * k));
function grow(run, k) {
  const n = gainOf(run, k);
  run.edge += n;
  return n;
}

/** 新的一章：对头换一位，精神十足地等着你。 */
function meet(run) {
  run.rival = { lives: TOUGH, met: false };
  run.fought = 0;
}
/** 出师三式：三个不同门派的招牌心法里挑一个，头一笔就用得上。 */
function signs(run) {
  const R = stream(run.rng, 'reward');
  const pool = SIGN.filter((id) => run.kit.schools.includes(ARTS[id].school)), out = [];
  while (out.length < 3 && pool.length) {
    const id = pool.splice(R.int(pool.length), 1)[0];
    if (!out.some((x) => ARTS[x].school === ARTS[id].school)) out.push(id);
  }
  return out;
}
export function setOut(run, id) {
  if (run.phase !== 'start' || !run.offer.picks.includes(id)) return false;
  learn(run, id);
  run.offer = null;
  run.phase = 'map';
  return true;
}

export const node = (run, id) => run.map.find((n) => n.id === id);
export function options(run) {
  if (run.phase !== 'map') return [];
  return run.at === '' ? run.map.filter((n) => n.layer === 0).map((n) => n.id) : node(run, run.at).to;
}

/** 走进一个节点。 */
export function enter(run, id) {
  if (!options(run).includes(id)) return false;
  const n = node(run, id);
  run.at = id;
  run.trail.push({ ch: run.ch, id: n.id, kind: n.kind });
  if (n.kind === 'battle' || n.kind === 'elite' || n.kind === 'boss') {
    run.phase = 'battle';
    run.battle = startBattle(run, n);
  } else if (n.kind === 'shop') {
    run.phase = 'shop';
    run.offer = makeShop(run);
  } else if (n.kind === 'rest') {
    run.phase = 'rest';
    run.offer = { heal: 4 + heatSum(run.heat).heal };
  } else {
    run.phase = 'event';
    run.offer = makeEvent(run);
  }
  return true;
}

/** 对头什么时候来：一章里打到一半跳进来（头一章让你先打一场）；强敌那一站是他守着；到了掌门跟前他还活着，就一起上。 */
export function startBattle(run, n) {
  const v = run.rival;
  const p = planFor(n.kind, run.ch, n.layer, run.heat, { rng: Rng.seed(n.seed, 5) }, {
    scene: n.scene, chief: v.lives,
    rival: (n.kind === 'battle' && run.fought === (run.ch ? 0 : 1) && !v.met) || n.kind === 'boss' ? v.lives : 0,
  });
  const mods = { ...compile(run.arts).mods };
  for (const o of [relicOf(run).mods, run.omen]) for (const k in o ?? {}) mods[k] = (mods[k] ?? 0) + o[k];
  run.omen = null; // 押镖惹来的麻烦只管一场
  return newBattle({
    ...p, act: run.ch, seed: Rng.seed(n.seed, 9), mods,
    hero: { kind: run.hero, at: p.start, hp: run.hp, max: run.max, full: run.full, edge: run.edge, qiMax: HEROES[run.hero].qi, ult: run.ult ?? 0, ultLv: run.ultLv, skill: run.kit.skill },
  });
}

/** 打完一场：带回体力和银子，修为涨一截，发奖励。 */
export function settle(run, s) {
  const n = node(run, run.at);
  const st = run.stats;
  st.kills += s.kills;
  st.turns += s.turn;
  st.battles++;
  st.best = Math.max(st.best, s.best);
  st.peak = Math.max(st.peak, s.peak);
  if (s.over !== 'win') {
    run.hp = 0;
    run.battle = null;
    run.phase = 'end';
    run.result = 'lose';
    return null;
  }
  st.won++;
  run.hp = Math.min(run.max, s.hero.hp + Math.max(0, BREATH + heatSum(run.heat).breath + (relicOf(run).breath ?? 0)));
  run.ult = s.hero.ult;
  if (s.hurt === 0) st.clean++;
  // 对头：这一场破了他几次，下回见面还是少着
  const slain = n.kind === 'elite' || s.rival?.lives === 0;
  if (n.kind === 'elite') run.rival.lives = 0;
  else if (s.rival) { run.rival.lives = s.foes.find((f) => f.rival)?.lives ?? s.rival.lives; run.rival.met = true; }
  if (slain) st.elite++;
  if (n.kind === 'boss') st.boss++;
  if (n.kind === 'battle') run.fought++;
  const won = (s.plan.bounty ?? []).filter(([k, v]) => BOUNTY[k].ok(s, v)).map(([k]) => k);
  const pay = { kill: s.kills, loot: s.loot, bounty: won.filter((k) => k !== 'lian').length * (10 + run.ch * 4), won, kind: n.kind === 'boss' ? 30 : slain ? 15 : 0 };
  const silver = (pay.kill + pay.loot + pay.bounty + pay.kind) * (relicOf(run).silver ?? 1);
  run.silver += silver;
  run.battle = null;
  const was = run.edge;
  grow(run, GROW[n.kind === 'battle' && slain ? 'elite' : n.kind]);
  if (n.kind === 'boss') {
    run.ultLv += 1;
    run.hp = Math.min(run.max, run.hp + 5);
    if (run.ch === 2) {
      run.phase = 'end';
      run.result = 'win';
      return { pay, silver, was };
    }
  }
  run.phase = 'reward';
  // 一笔斩够了数：多看一张牌；斩了对头：牌也更好
  run.offer = { kind: n.kind, slain, picks: drawArts(run, won.includes('lian') ? 4 : 3, n.kind === 'battle' && slain ? 'elite' : n.kind), reroll: 5, pay, silver, was };
  return { pay, silver, was };
}

/** 抽几个心法：学过的、同门的更容易出；强敌、掌门给得更好。 */
export function drawArts(run, n, kind = 'battle', not = []) {
  const R = stream(run.rng, 'reward');
  const { count } = compile(run.arts);
  const tiers = { battle: [0, 10, 5, 0.8 + run.ch * 0.5], elite: [0, 3, 9, 3], boss: [0, 0.5, 5, 10], shop: [0, 8, 7, 2] }[kind] ?? [0, 10, 5, 1];
  const pool = Object.keys(ARTS).filter((id) => run.kit.schools.includes(ARTS[id].school) && (run.arts[id] ?? 0) < ARTS[id].lv.length && !not.includes(id));
  const out = [];
  while (out.length < n && pool.length) {
    const id = R.weighted(pool.map((x) => {
      const a = ARTS[x];
      return [x, tiers[a.tier] * (run.arts[x] ? 2.4 : 1) * (1 + 0.22 * (count[a.school] ?? 0))];
    }));
    pool.splice(pool.indexOf(id), 1);
    out.push(id);
  }
  return out;
}

export function learn(run, id) {
  run.arts[id] = Math.min(ARTS[id].lv.length, (run.arts[id] ?? 0) + 1);
  refit(run);
}

export const REFUSE = 12; // 一张都不要，拿几两
/** 三选一：挑一个 / 换一批 / 不要（拿银子走）。 */
export function pick(run, id) {
  if (run.phase !== 'reward' || !run.offer.picks.includes(id)) return false;
  learn(run, id);
  forward(run);
  return true;
}
export function reroll(run) {
  const o = run.offer;
  if (!o?.picks || run.silver < o.reroll) return false;
  run.silver -= o.reroll;
  o.reroll += 5;
  o.picks = drawArts(run, o.picks.length, o.kind, o.picks);
  return true;
}
export function skip(run) {
  if (run.phase !== 'reward') return false;
  run.silver += REFUSE + run.ch * 6;
  forward(run);
  return true;
}

/** 离开当前节点，回到图上；打完掌门就进下一章。 */
export function forward(run) {
  const n = node(run, run.at);
  run.offer = null;
  run.phase = 'map';
  if (n.kind === 'boss') {
    run.ch++;
    run.undo = Math.max(run.undo, UNDO + heatSum(run.heat).undo); // 过一章，悔棋补回来
    run.map = makeMap(run.seed, run.ch);
    run.at = '';
    meet(run);
  }
}

// ---------- 商铺 ----------

const PRICE = [0, 24, 38, 64];
export const WINE = 3, STONE = 0.15; // 药酒回几点体力，磨刀石涨几成修为
export function makeShop(run) {
  const picks = drawArts(run, 3, 'shop');
  return {
    arts: picks.map((id) => ({ id, price: PRICE[ARTS[id].tier], sold: false })),
    wine: { price: 18 + run.ch * 6, sold: false }, stone: { price: 45 + run.ch * 15, sold: false },
  };
}
export function buy(run, what) {
  const o = run.offer;
  if (run.phase !== 'shop') return false;
  const it = what === 'wine' ? o.wine : what === 'stone' ? o.stone : o.arts[what];
  if (!it || it.sold || run.silver < it.price) return false;
  if (what === 'wine' && run.hp >= run.max) return false;
  run.silver -= it.price;
  it.sold = true;
  if (what === 'wine') run.hp = Math.min(run.max, run.hp + WINE);
  else if (what === 'stone') grow(run, STONE);
  else learn(run, it.id);
  return true;
}

// ---------- 客栈 ----------

/** heal 睡一觉；或者挑一个学会的心法升一重。 */
export function rest(run, what) {
  if (run.phase !== 'rest') return false;
  if (what === 'heal') run.hp = Math.min(run.max, run.hp + run.offer.heal);
  else {
    if (!canRaise(run).includes(what)) return false;
    learn(run, what);
  }
  forward(run);
  return true;
}
export const canRaise = (run) => Object.keys(run.arts).filter((id) => run.arts[id] < ARTS[id].lv.length);

// ---------- 奇遇 ----------

const heal = (r, n) => { r.hp = Math.min(r.max, r.hp + n); };
const bleed = (r, n) => { r.hp = Math.max(1, r.hp - n); };
const body = (r, n) => { r.body += n; refit(r); r.hp = Math.min(r.hp, r.max); };
/**
 * 每个奇遇两个选项，都是一得一失，先说清楚再选：text 做什么，gain(run) 得什么，cost(run) 失什么，
 * ok(run) 能不能选，go(run, R) 做完返回一句结果。
 */
export const EVENTS = {
  qian: {
    name: '求签', line: '庙祝摇着签筒看你。',
    opts: [
      { text: '捐了香油，求一支', gain: () => '多半有好事', cost: () => '12 两', ok: (r) => r.silver >= 12, go(r, R) {
        r.silver -= 12;
        const k = R.weighted([['up', 4], ['mid', 4], ['low', 2]]);
        if (k === 'up') return gain(r, drawArts(r, 1, 'elite')[0], '上上签');
        if (k === 'mid') { r.silver += 30; return { line: '中签。签筒底下压着 30 两银子。' }; }
        bleed(r, 1);
        return { line: '下下签。出门绊了一跤，掉 1 点体力。' };
      } },
      { text: '摸走香油钱', gain: () => '18 两', cost: () => '体力 −2', ok: (r) => r.hp > 2, go(r) { r.silver += 18; bleed(r, 2); return { line: '庙祝的扫帚比他人快。' }; } },
    ],
  },
  bei: {
    name: '石壁剑痕', line: '石壁上留着一道极深的剑痕。',
    opts: [
      { text: '以身试剑', gain: () => '一张好心法', cost: () => '体力 −2', ok: (r) => r.hp > 2, go(r) { bleed(r, 2); return gain(r, drawArts(r, 1, 'boss')[0], '你看懂了'); } },
      { text: '枯坐三日', gain: (r) => `修为 +${gainOf(r, 0.25)}`, cost: () => '体力上限 −1', ok: (r) => r.max > 2, go(r) { const n = grow(r, 0.25); body(r, -1); return { line: `石上的剑痕淡了，心里的深了。修为 +${n}。` }; } },
    ],
  },
  gai: {
    name: '老乞丐', line: '他盯着你的酒葫芦。',
    opts: [
      { text: '请他喝酒', gain: (r) => `修为 +${gainOf(r, 0.2)}`, cost: () => '15 两', ok: (r) => r.silver >= 15, go(r) { r.silver -= 15; const n = grow(r, 0.2); return { line: `他拿过你的兵器磨了磨。修为 +${n}。` }; } },
      { text: '抢他的馒头', gain: () => '体力 +3', cost: (r) => `修为 −${gainOf(r, 0.1)}`, ok: (r) => r.edge > 1, go(r) { const n = gainOf(r, 0.1); r.edge = Math.max(1, r.edge - n); heal(r, 3); return { line: `他在你手腕上点了一下。修为 −${n}，馒头倒是真的。` }; } },
    ],
  },
  du: {
    name: '赌坊', line: '骰子在碗里转。',
    opts: [
      { text: '押 20 两', gain: () => '一半机会赢 30 两', cost: () => '一半机会输光', ok: (r) => r.silver >= 20, go(r, R) {
        if (R.chance(0.5)) { r.silver += 30; return { line: '大！赢了 30 两。' }; }
        r.silver -= 20;
        return { line: '小。输了 20 两。' };
      } },
      { text: '掀了桌子就跑', gain: () => '20 两', cost: () => '体力 −2', ok: (r) => r.hp > 2, go(r) { r.silver += 20; bleed(r, 2); return { line: '你抱着银子跑了，背上挨了两棍。' }; } },
    ],
  },
  zhong: {
    name: '无名冢', line: '坟前插着一把锈剑，刻着半句口诀。',
    opts: [
      { text: '照着口诀重练', gain: () => '一张好心法', cost: () => '忘掉一张', ok: (r) => Object.keys(r.arts).some((id) => ARTS[id].tier < 3), go(r, R) {
        const id = R.pick(Object.keys(r.arts).filter((x) => ARTS[x].tier < 3).sort());
        const lost = ARTS[id];
        delete r.arts[id];
        refit(r);
        r.hp = Math.min(r.hp, r.max);
        const g = gain(r, drawArts(r, 1, 'boss', [id])[0], '');
        return { ...g, line: `「${lost.char}」忘了。${g.line}` };
      } },
      { text: '拔走锈剑', gain: (r) => `修为 +${gainOf(r, 0.2)}`, cost: () => '体力 −2', ok: (r) => r.hp > 2, go(r) { const n = grow(r, 0.2); bleed(r, 2); return { line: `剑是凉的，一直凉到骨头里。修为 +${n}。` }; } },
    ],
  },
  yao: {
    name: '采药人', line: '背篓里两株草，一株红，一株青。',
    opts: [
      { text: '吃红的', gain: () => '体力 +4', cost: () => '体力上限 −1', ok: (r) => r.max > 2, go(r) { body(r, -1); heal(r, 4); return { line: '一口下去，浑身滚烫。' }; } },
      { text: '吃青的', gain: () => '体力上限 +2', cost: () => '体力 −1', ok: (r) => r.hp > 1, go(r) { const hp = r.hp; body(r, 2); r.hp = Math.max(1, hp - 1); return { line: '苦得你扶着树吐了半天。' }; } },
    ],
  },
  biao: {
    name: '镖局', line: '一趟镖，没人敢接。',
    opts: [
      { text: '接了', gain: () => '35 两', cost: () => '下一场每回合多 2 人发怒', ok: () => true, go(r) { r.silver += 35; r.omen = { mad: 2 }; return { line: '镖旗插在你背上，十里外都看得见。' }; } },
      { text: '跟镖师过两招', gain: (r) => `修为 +${gainOf(r, 0.12)}`, cost: () => '体力 −1', ok: (r) => r.hp > 1, go(r) { const n = grow(r, 0.12); bleed(r, 1); return { line: `他请你喝了碗茶。修为 +${n}。` }; } },
    ],
  },
};
function gain(run, id, lead) {
  if (!id) { run.silver += 20; return { line: '什么也没有，倒捡了 20 两。' }; }
  learn(run, id);
  return { art: id, line: `${lead ? lead + '。' : ''}学会「${ARTS[id].char}」。` };
}
function makeEvent(run) {
  const R = stream(run.rng, 'event');
  const left = Object.keys(EVENTS).filter((k) => !(run.met ?? []).includes(k));
  const id = R.pick(left.length ? left : Object.keys(EVENTS));
  run.met = [...(run.met ?? []), id];
  return { id, result: null };
}
export function choose(run, i) {
  if (run.phase !== 'event' || run.offer.result) return false;
  const o = EVENTS[run.offer.id].opts[i];
  if (!o || !o.ok(run)) return false;
  run.offer.result = o.go(run, stream(run.rng, 'event'));
  return true;
}
export { LAYERS };
