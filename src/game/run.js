// 一局：三章，每章一张小路线图，走到头是掌门。这里只管流程和数，不碰画面。
import { Rng, stream } from './rng.js';
import { ARTS, SIGN, compile } from './arts.js';
import { HEROES } from './heroes.js';
import { newBattle } from './battle.js';
import { planFor, heatSum, scenesOf, BOUNTY, RIVAL } from './plans.js';

export const SAVE_VERSION = 2;
const LAYERS = 6; // 每章五层，加一层掌门
const UNDO = 1; // 一章能悔几次棋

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

export function newRun(hero, seed, heat = 0, daily = '') {
  const h = HEROES[hero];
  const hot = heatSum(heat);
  const run = {
    v: SAVE_VERSION, seed, hero, heat, daily,
    hp: h.hp + hot.max, max: h.hp + hot.max, edge: 1, ultLv: 1, silver: 0, arts: {}, undo: Math.max(0, UNDO + hot.undo),
    ch: 0, map: makeMap(seed, 0), at: '', trail: [], phase: 'start', battle: null, offer: null, rival: null, fought: 0,
    rng: { reward: Rng.seed(seed, 1), event: Rng.seed(seed, 2) },
    stats: { kills: 0, best: 0, turns: 0, battles: 0, clean: 0 },
    result: '',
  };
  meet(run);
  run.offer = { kind: 'start', picks: signs(run) };
  return run;
}

/** 新的一章：对头换一位，满体力等着你。 */
function meet(run) {
  const hp = Math.round(RIVAL[run.ch].hp * (1 + heatSum(run.heat).chief));
  run.rival = { hp, max: hp, met: false };
  run.fought = 0;
}
/** 出师三式：三个不同门派的招牌心法里挑一个，头一笔就用得上。 */
function signs(run) {
  const R = stream(run.rng, 'reward');
  const pool = SIGN.slice(), out = [];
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
    run.offer = { heal: 2 + heatSum(run.heat).heal };
  } else {
    run.phase = 'event';
    run.offer = makeEvent(run);
  }
  return true;
}

/** 对头什么时候来：一章里的头一场遭遇，打到一半跳进来；强敌那一站是他守着；到了掌门跟前他还活着，就一起上。 */
export function startBattle(run, n) {
  const v = run.rival, alive = v.hp > 0;
  const p = planFor(n.kind, run.ch, n.layer, run.heat, { rng: Rng.seed(n.seed, 5) }, {
    scene: n.scene, chief: alive ? { hp: v.hp, max: v.max } : null,
    rival: alive && ((n.kind === 'battle' && run.fought === 0 && !v.met) || n.kind === 'boss') ? { hp: v.hp, max: v.max } : null,
  });
  const { mods } = compile(run.arts);
  return newBattle({
    ...p, act: run.ch, seed: Rng.seed(n.seed, 9), mods,
    hero: { kind: run.hero, at: p.start, hp: run.hp, max: run.max, edge: run.edge, qiMax: HEROES[run.hero].qi, ult: run.ult ?? 0, ultLv: run.ultLv },
  });
}

export const BREATH = 1; // 打赢一场，歇口气回几点体力
/** 打完一场：带回体力和银子，发奖励。 */
export function settle(run, s) {
  const n = node(run, run.at);
  const st = run.stats;
  st.kills += s.kills;
  st.turns += s.turn;
  st.battles++;
  st.best = Math.max(st.best, s.best);
  if (s.over !== 'win') {
    run.hp = 0;
    run.battle = null;
    run.phase = 'end';
    run.result = 'lose';
    return null;
  }
  run.hp = Math.min(run.max, s.hero.hp + BREATH);
  run.ult = s.hero.ult;
  if (s.hurt === 0) st.clean++;
  // 对头：这一场他掉了多少，下回见面还是少着
  const slain = n.kind === 'elite' || s.rival?.hp === 0;
  if (n.kind === 'elite') run.rival.hp = 0;
  else if (s.rival) { run.rival.hp = s.rival.hp > 0 ? Math.min(s.rival.hp, s.foes.find((f) => f.rival)?.hp ?? s.rival.hp) : 0; run.rival.met = true; }
  if (n.kind === 'battle') run.fought++;
  const won = (s.plan.bounty ?? []).filter(([k, v]) => BOUNTY[k].ok(s, v)).map(([k]) => k);
  const pay = { kill: s.kills, loot: s.loot, bounty: won.filter((k) => k !== 'lian').length * (10 + run.ch * 4), won, kind: n.kind === 'boss' ? 30 : slain ? 15 : 0 };
  const silver = pay.kill + pay.loot + pay.bounty + pay.kind;
  run.silver += silver;
  run.battle = null;
  if (n.kind === 'boss') {
    run.edge += 1;
    run.ultLv += 1;
    run.hp = Math.min(run.max, run.hp + 3);
    if (run.ch === 2) {
      run.phase = 'end';
      run.result = 'win';
      return { pay, silver };
    }
  }
  run.phase = 'reward';
  // 一笔斩够了数：多看一张牌；斩了对头：牌也更好
  run.offer = { kind: n.kind, slain, picks: drawArts(run, won.includes('lian') ? 4 : 3, n.kind === 'battle' && slain ? 'elite' : n.kind), reroll: 5, pay, silver };
  return { pay, silver };
}

/** 抽几个心法：学过的、同门的更容易出；强敌、掌门给得更好。 */
export function drawArts(run, n, kind = 'battle', not = []) {
  const R = stream(run.rng, 'reward');
  const { count } = compile(run.arts);
  const tiers = { battle: [0, 10, 5, 0.8 + run.ch * 0.5], elite: [0, 3, 9, 3], boss: [0, 0.5, 5, 10], shop: [0, 8, 7, 2] }[kind] ?? [0, 10, 5, 1];
  const pool = Object.keys(ARTS).filter((id) => (run.arts[id] ?? 0) < ARTS[id].lv.length && !not.includes(id));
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
  if (id === 'jingang') {
    run.max += 1;
    run.hp += 1;
  }
}

/** 三选一：挑一个 / 换一批 / 不要（拿 8 两）。 */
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
  run.silver += 8;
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
export function makeShop(run) {
  const picks = drawArts(run, 3, 'shop');
  return {
    arts: picks.map((id) => ({ id, price: PRICE[ARTS[id].tier], sold: false })),
    wine: { price: 18, sold: false }, stone: { price: 45 + run.ch * 15, sold: false },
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
  if (what === 'wine') run.hp = Math.min(run.max, run.hp + 2);
  else if (what === 'stone') run.edge += 1;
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

/** 每个奇遇两个选项：text 是选项，ok(run) 能不能选，go(run, R) 做完返回一句结果。 */
export const EVENTS = {
  qian: {
    name: '求签', line: '庙祝摇着签筒看你。',
    opts: [
      { text: '捐 12 两，求一支', ok: (r) => r.silver >= 12, go(r, R) {
        r.silver -= 12;
        const k = R.weighted([['up', 4], ['mid', 4], ['low', 2]]);
        if (k === 'up') return gain(r, drawArts(r, 1, 'elite')[0], '上上签');
        if (k === 'mid') { r.silver += 26; return { line: '中签。签筒底下压着 26 两银子。' }; }
        r.hp = Math.max(1, r.hp - 1);
        return { line: '下下签。出门绊了一跤，掉 1 点体力。' };
      } },
      { text: '不信这个', ok: () => true, go: () => ({ line: '你走了。' }) },
    ],
  },
  bei: {
    name: '石壁剑痕', line: '石壁上留着一道极深的剑痕。',
    opts: [
      { text: '以身试剑，掉 1 点体力', ok: (r) => r.hp > 1, go(r) { r.hp -= 1; return gain(r, drawArts(r, 1, 'boss')[0], '你看懂了'); } },
      { text: '只看看', ok: () => true, go: () => ({ line: '你站了一会儿，走了。' }) },
    ],
  },
  gai: {
    name: '老乞丐', line: '他盯着你的酒葫芦。',
    opts: [
      { text: '请他喝酒，花 10 两', ok: (r) => r.silver >= 10, go(r) { r.silver -= 10; r.edge += 1; return { line: '他拿过你的兵器磨了磨。剑锋 +1。' }; } },
      { text: '跟他要口饭', ok: () => true, go(r) { r.hp = Math.min(r.max, r.hp + 1); return { line: '半个冷馒头。回 1 点体力。' }; } },
    ],
  },
  du: {
    name: '赌坊', line: '骰子在碗里转。',
    opts: [
      { text: '押 20 两', ok: (r) => r.silver >= 20, go(r, R) {
        if (R.chance(0.5)) { r.silver += 30; return { line: '大！赢了 30 两。' }; }
        r.silver -= 20;
        return { line: '小。输了 20 两。' };
      } },
      { text: '掀了桌子，抢 15 两，挨一下', ok: (r) => r.hp > 1, go(r) { r.silver += 15; r.hp -= 1; return { line: '你抱着银子跑了，背上挨了一棍。' }; } },
    ],
  },
  zhong: {
    name: '无名冢', line: '坟前插着一把锈剑，刻着半句口诀。',
    opts: [
      { text: '忘掉一个心法，换一个更好的', ok: (r) => Object.keys(r.arts).some((id) => ARTS[id].tier < 3), go(r, R) {
        const id = R.pick(Object.keys(r.arts).filter((x) => ARTS[x].tier < 3).sort());
        const lost = ARTS[id];
        if (id === 'jingang') { r.max -= r.arts[id]; r.hp = Math.max(1, Math.min(r.hp, r.max)); }
        delete r.arts[id];
        const g = gain(r, drawArts(r, 1, 'boss', [id])[0], '');
        return { ...g, line: `「${lost.char}」忘了。${g.line}` };
      } },
      { text: '磕个头', ok: () => true, go(r) { r.hp = Math.min(r.max, r.hp + 1); return { line: '心里静了些。回 1 点体力。' }; } },
    ],
  },
  yao: {
    name: '采药人', line: '背篓里两株草，一株红，一株青。',
    opts: [
      { text: '吃红的', ok: () => true, go(r) { r.hp = Math.min(r.max, r.hp + 2); return { line: '回 2 点体力。' }; } },
      { text: '吃青的', ok: () => true, go(r) { r.max += 1; return { line: '体力上限 +1。' }; } },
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
