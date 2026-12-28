// 全部测试：node tests/run.mjs。规则、心法、整局流程；最后让自动玩家各打几局，确认打得完、不出怪事。
import assert from 'node:assert/strict';
import { board, opposite, turn } from '../src/game/hex.js';
import { Rng, stream } from '../src/game/rng.js';
import { FOES } from '../src/game/foes.js';
import { HEROES } from '../src/game/heroes.js';
import { ARTS, SCHOOLS, SIGN, FLIP, FREE, compile, turnOf, matesOf } from '../src/game/arts.js';
import { newBattle, addFoe, begin, step, finish, landing, power, breath, enemyPhase, incoming, dangerMap, threatens, foeAt, foeById, hop, hopCells, chiefOf, clone, cloneStroke, huntersOf, unsure, read, canRead, guesses, stock, ultCost, ULT_COST, QUAKE, FLAGS, RISE, TIRED, THIEF, OUTWIT, STAY, ROCK, PIT } from '../src/game/battle.js';
import { best, strokes, draw, plot } from '../src/game/search.js';
import { planFor, terrain, heatSum, scenesOf, HEAT, BOSS, RIVAL, TOUGH, LADDER, SCENES, SHAPES, BOUNTY, W, H, START, CENTER } from '../src/game/plans.js';
import * as Run from '../src/game/run.js';
import * as Meta from '../src/game/meta.js';
import { Pace } from '../src/app/pace.js';
import { CLIPS, RIPOSTE, CAST, FINISH, SHEATH, STRUCK, DOWN, GUARD, RUN, RELAX } from '../src/view/poses.js';
import { play, fight } from './bots.mjs';

let n = 0;
const bad = [];
const test = (name, fn) => {
  n++;
  try { fn(); } catch (e) { bad.push(name); console.log(`✗ ${name}\n    ${String(e.stack ?? e).split('\n').slice(0, 4).join('\n    ')}`); }
};
const B = board(W, H);
const TIERS = LADDER[0];
/** 空场子，自己摆人。foes: [种类, 格子, 功力, 其余…] */
function field({ hero = 'tiger', at = START, foes = [], terr = null, mods = {}, hp, ...h } = {}) {
  const s = newBattle({ w: W, h: H, terr: terr ?? undefined, seed: 5, mods, hero: { kind: hero, at, hp: hp ?? HEROES[hero].hp, max: HEROES[hero].hp, qiMax: HEROES[hero].qi, ...h }, plan: { goal: 'count', target: 99, crowd: 0, flow: 0, base: 3, tiers: TIERS, table: [['lou', 1]], mad: [0] } });
  for (const [type, cell, fhp, o] of foes) Object.assign(addFoe(s, type, cell, fhp), o);
  return s;
}
const go = (s, cells, ult) => {
  const c = begin(s, ult);
  for (const x of cells) assert.equal(step(c, x), '', `画到 ${x}`);
  return c;
};
const E = (c, k = 1, d = 0) => { for (let i = 0; i < k; i++) c = B.next(c, d); return c; };

/** 从 at 出发，空地都走得到。 */
const joined = (terr, at) => {
  const seen = new Set([at]), q = [at];
  while (q.length) { const c = q.pop(); for (let d = 0; d < 6; d++) { const k = B.next(c, d); if (k >= 0 && terr[k] === 0 && !seen.has(k)) { seen.add(k); q.push(k); } } }
  return seen.size === terr.filter((t) => t === 0).length;
};

// ---------- 棋盘 ----------
test('棋盘：38 格，邻居互相认得', () => {
  assert.equal(B.n, 38);
  for (let i = 0; i < B.n; i++) for (let d = 0; d < 6; d++) { const j = B.next(i, d); if (j >= 0) { assert.equal(B.next(j, opposite(d)), i); assert.equal(B.dist(i, j), 1); assert.equal(B.dirTo(i, j), d); } }
  assert.equal(turn(0, 5), 1);
  assert.equal(turn(1, 4), 3);
});
test('随机数：同一个种子每次一样', () => {
  const a = stream({ rng: Rng.seed(9, 1) }), b = stream({ rng: Rng.seed(9, 1) });
  for (let i = 0; i < 20; i++) assert.equal(a.f(), b.f());
});

// ---------- 画一笔 ----------
const cuts = (k) => k.ev.filter((e) => e.t === 'cut');
const R4 = (k) => E(START, k); // 起手往右第 k 格
test('比你低的一剑就倒，功力归你，不花气', () => {
  const s = field({ edge: 3, foes: [['lou', R4(1), 1], ['lou', R4(2), 4], ['lou', R4(3), 8]] });
  const k = go(s, [R4(1), R4(2), R4(3)]);
  assert.deepEqual([k.kills, k.pow, k.qi], [3, 3 + 1 + 4 + 8, HEROES.tiger.qi]);
  const r = finish(k);
  assert.equal(r.s.hero.at, R4(3));
  assert.equal(r.s.kills, 3);
  assert.equal(r.s.peak, 16);
  assert.equal(power(r.s), 3, '收笔就散，下一笔又从修为起手');
});
test('比你高的：砍掉他一截，花一点气，从他身边过去', () => {
  const s = field({ edge: 3, foes: [['lou', R4(1), 9]] });
  const k = go(s, [R4(1), R4(2)]);
  assert.equal(k.qi, HEROES.tiger.qi - 2);
  assert.equal(k.pow, 3, '没倒就不归你');
  const r = finish(k);
  assert.equal(r.s.foes[0].hp, 6);
  assert.equal(r.s.hero.at, R4(2));
});
test('收笔时他还站着：退回到他跟前；连着几个都站着，就一路退回去', () => {
  const s = field({ edge: 3, foes: [['lou', R4(2), 9], ['lou', R4(3), 9]] });
  const k = go(s, [R4(1), R4(2)]);
  assert.equal(landing(k), R4(1));
  const r = finish(k);
  assert.equal(r.s.hero.at, R4(1));
  assert.ok(r.ev.some((e) => e.t === 'recoil' && e.to === R4(1)));
  assert.equal(finish(go(field({ qi: 9, qiMax: 9, foes: [['lou', R4(2), 9], ['lou', R4(3), 9]] }), [R4(1), R4(2), R4(3)])).s.hero.at, R4(1));
});
test('没气了：空地走不了，斩得倒的照走，斩不倒的劈完最后一刀就停', () => {
  const s = field({ edge: 3, qiMax: 1, foes: [['lou', R4(2), 2], ['lou', R4(3), 50]] });
  const k = go(s, [R4(1), R4(2)]);
  assert.equal(k.qi, 0);
  assert.equal(step(cloneStroke(k), E(R4(2), 1, 1)), 'qi');
  assert.equal(step(k, R4(3)), '');
  assert.equal(k.done, true);
  assert.equal(step(k, R4(4)), 'done');
  const r = finish(k);
  assert.equal(foeAt(r.s, R4(3)).hp, 45);
  assert.equal(r.s.hero.at, R4(2));
});
test('石头和坑过不去；隔着的格子不能跳', () => {
  const terr = new Array(B.n).fill(0);
  terr[E(START, 1, 1)] = ROCK;
  terr[E(START, 1, 5)] = PIT;
  const s = field({ terr });
  assert.equal(step(begin(s), E(START, 1, 1)), 'wall');
  assert.equal(step(begin(s), E(START, 1, 5)), 'wall');
  assert.equal(step(begin(s), R4(2)), 'far');
});
test('预览和真打一样：画的时候不改动原来的局面', () => {
  const s = field({ foes: [['lou', R4(1), 1]] });
  const before = JSON.stringify(s);
  const k = go(s, [R4(1)]);
  finish(cloneStroke(k));
  finish(k);
  assert.equal(JSON.stringify(s), before);
});
test(`震：一笔里每斩倒 ${QUAKE} 个震开一圈，不高过你的都倒、照样归你，高过你的掉一截；震倒的也算数`, () => {
  const line = [1, 2, 3, 4, 5].map((k) => ['lou', R4(k), 1]);
  const s = field({ edge: 3, foes: [...line, ['lou', E(R4(5), 1, 1), 8], ['lou', E(R4(5), 1, 5), 20], ['lou', E(R4(5), 2, 1), 2]] });
  const k = go(s, [1, 2, 3, 4, 5].map(R4));
  assert.equal(k.ev.filter((e) => e.t === 'quake').length, 1);
  assert.equal(k.kills, 6);
  assert.equal(k.pow, 3 + 5 + 8);
  assert.equal(foeAt(k.s, E(R4(5), 1, 5)).hp, 12);
  assert.ok(foeAt(k.s, E(R4(5), 2, 1)), '第二圈的够不着');
  // 震倒四个，加上前面五个是九个；再斩一个满十，又震
  const ring = [1, 5, 0].map((d) => ['lou', E(R4(5), 1, d), 1]).filter(([, c]) => c >= 0);
  assert.equal(go(field({ edge: 3, foes: [...line, ...ring] }), [1, 2, 3, 4, 5].map(R4)).kills, 5 + ring.length);
});
test('连着震：震倒的又凑够了数，圈就再大一圈', () => {
  const at = R4(3), near = [0, 1, 2, 4, 5].map((d) => E(at, 1, d)), far = E(at, 2, 0);
  const s = field({ edge: 9, mods: { quick: 2 }, foes: [['lou', R4(1), 1], ['lou', R4(2), 1], ['lou', at, 1], ...near.map((c) => ['lou', c, 1]), ['lou', far, 1]] });
  const k = go(s, [R4(1), R4(2), at]);
  const q = k.ev.filter((e) => e.t === 'quake').map((e) => e.r);
  assert.ok(q[0] === 1 && q[1] === 2, JSON.stringify(q));
  assert.equal(foeAt(k.s, far), null);
});
test('收笔以后倒下的（火药、残影）也算进这一笔，但不再引震', () => {
  const s = field({ edge: 9, foes: [['tan', R4(1), 1], ...[1, 5].map((d) => ['lou', E(R4(1), 1, d), 2])] });
  const r = finish(go(s, [R4(1), R4(2), R4(3)]));
  assert.equal(r.kills, 2);
  assert.equal(r.s.best, 2);
  assert.equal(r.pow, 9, '收笔以后倒的，功力不归你');
});
test('盾：正面只算一半功力，背后照旧', () => {
  const mk = (dir) => field({ edge: 5, foes: [['dun', R4(1), 5, { dir }]] });
  assert.equal(go(mk(3), [R4(1)]).kills, 0);
  assert.equal(cuts(go(mk(3), [R4(1)]))[0].dmg, 2);
  assert.equal(go(mk(0), [R4(1)]).kills, 1);
  const s = mk(3);
  s.foes[0].stun = 1;
  assert.equal(go(s, [R4(1)]).kills, 1, '定住了就挡不了');
});
test('铁甲不吃余波：震不动、炸不动，亲手斩才行', () => {
  const s = field({ edge: 9, foes: [['tan', R4(1), 1], ['jia', E(R4(1), 1, 1), 4], ['lou', E(R4(1), 1, 5), 4]] });
  const r = finish(go(s, [R4(1), R4(2), R4(3)])).s;
  assert.deepEqual(r.foes.map((f) => f.type), ['jia']);
  assert.equal(go(field({ edge: 9, foes: [['jia', R4(1), 4]] }), [R4(1)]).kills, 1);
});
test('护体：先挨一下才破，那一下白砍', () => {
  const s = field({ edge: 9, foes: [['lou', R4(1), 1, { ward: 1 }]] });
  const k = go(s, [R4(1)]);
  assert.equal(k.kills, 0);
  assert.equal(k.s.foes[0].ward, 0);
  assert.equal(k.s.foes[0].hp, 1);
});
test('狼：一枪扎两格，都斩得倒就都归你；扎倒了人不花气', () => {
  const s = field({ hero: 'wolf', edge: 3, foes: [['lou', R4(1), 2], ['lou', R4(2), 5], ['lou', R4(3), 9]] });
  const k = go(s, [R4(1)]);
  assert.deepEqual([k.kills, k.pow, k.qi, k.at], [2, 10, HEROES.wolf.qi, R4(1)]);
  assert.equal(go(field({ hero: 'wolf' }), [R4(1)]).qi, HEROES.wolf.qi - 1);
});
test('狼：扎不倒的顶退一格，跟上去，花一点气；后面有人就顶不动，这一笔到此为止', () => {
  const k = go(field({ hero: 'wolf', edge: 3, foes: [['lou', R4(1), 9]] }), [R4(1)]);
  assert.deepEqual([k.at, k.s.foes[0].at, k.s.foes[0].hp, k.qi], [R4(1), R4(2), 6, HEROES.wolf.qi - 1]);
  const s = field({ hero: 'wolf', edge: 3, foes: [['lou', R4(1), 9], ['lou', R4(2), 9]] });
  const q = go(s, [R4(1)]);
  assert.equal(q.done, true);
  const r = finish(q);
  assert.equal(r.s.hero.at, START);
  assert.deepEqual(r.s.foes.map((f) => f.hp), [6, 6]);
});
test('狼：冲起来只能拐小弯', () => {
  const k = go(field({ hero: 'wolf' }), [R4(1)]);
  assert.equal(step(cloneStroke(k), E(R4(1), 1, 2)), 'bend');
  assert.equal(step(k, E(R4(1), 1, 1)), '');
});
test('狼：没气了，扎得倒人的那一枪照样出；扎不倒的，扎完就停', () => {
  const kill = field({ hero: 'wolf', edge: 3, qiMax: 1, foes: [['lou', R4(3), 2], ['lou', R4(4), 40]] });
  const k = go(kill, [R4(1), R4(2)]);
  assert.deepEqual([k.kills, k.qi], [1, 0]);
  assert.equal(step(k, R4(3)), '');
  assert.equal(k.done, true);
  assert.equal(finish(k).s.hero.at, R4(2));
});
test('狼：顶进坑里就没了', () => {
  const terr = new Array(B.n).fill(0);
  terr[R4(2)] = PIT;
  assert.equal(finish(go(field({ hero: 'wolf', terr, foes: [['lou', R4(1), 9]] }), [R4(1)])).kills, 1);
});
test('狐：人不动，箭走；一步最多偏 60°；射不倒的也穿得过去，花一点气', () => {
  const s = field({ hero: 'fox', edge: 3, foes: [['lou', R4(1), 9], ['lou', R4(2), 2]] });
  const k = go(s, [R4(1), R4(2)]);
  assert.deepEqual([k.kills, k.qi], [1, HEROES.fox.qi - 1]);
  assert.equal(finish(k).s.hero.at, START);
  const q = go(field({ hero: 'fox' }), [R4(1)]);
  assert.equal(step(q, E(R4(1), 1, 2)), 'bend');
  assert.equal(step(q, E(R4(1), 1, 1)), '');
});
test('狐：先挪两格以内，一回合一次', () => {
  const s = field({ hero: 'fox' });
  const cells = hopCells(s);
  assert.ok(cells.every((c) => B.dist(START, c) <= 2));
  const r = hop(s, cells[0]);
  assert.equal(r.s.hero.at, cells[0]);
  assert.equal(hop(r.s, START), null);
  assert.equal(hop(s, R4(4)), null);
});
test('绝学：攒满才有，用掉清零；第二式也管用', () => {
  const k = begin(field({ ult: ULT_COST }), true);
  assert.equal(k.qi, HEROES.tiger.qi + 5);
  assert.equal(k.s.hero.ult, 0);
  const two = go(field({ ult: ULT_COST, skill: 1, edge: 9, foes: [['lou', R4(1), 1], ['lou', R4(2), 1], ['lou', E(R4(2), 1, 1), 1]] }), [R4(1), R4(2)], true);
  assert.equal(two.kills, 3, '每斩两个就震');
  const side = [['lou', R4(1), 1], ['lou', E(START, 1, 1), 1]];
  assert.equal(go(field({ hero: 'wolf', ult: ULT_COST, foes: side }), [R4(1)], true).kills, 2, '横扫');
  const deep = [1, 2, 3, 4].map((q) => ['lou', R4(q), 1]);
  assert.equal(go(field({ hero: 'wolf', ult: ULT_COST, skill: 1, edge: 3, foes: deep }), [R4(1)], true).kills, 4, '一枪四格');
  const f = field({ hero: 'fox', ult: ULT_COST, foes: [['lou', R4(3), 1], ['lou', E(START, 2, 1), 1]] });
  assert.equal(finish(go(f, [R4(1)], true)).s.foes.length, 0, '万箭');
  assert.equal(step(go(field({ hero: 'fox', ult: ULT_COST, skill: 1 }), [R4(1)], true), E(R4(1), 1, 2)), '', '追魂箭急弯也拐');
});
test('火药和火药坛：倒下就炸四周，炸得到你，也会连着炸', () => {
  const s = field({ edge: 3, foes: [['tan', R4(1), 1], ['tan', R4(2), 1], ['lou', R4(3), 9], ['lou', E(R4(2), 1, 1), 40]] });
  const r = finish(go(s, [R4(1), R4(2)]));
  assert.equal(r.ev.filter((e) => e.t === 'boom').length, 2);
  assert.equal(foeAt(r.s, R4(3)), null, '三倍修为，正好炸倒');
  assert.ok(foeAt(r.s, E(R4(2), 1, 1)).hp < 40);
  assert.equal(r.s.hero.hp, s.hero.hp - 1);
});
test('头目：破绽那一边进去翻倍，一笔里只管一次；拖久了力竭，下下翻倍', () => {
  const s = field({ edge: 3, qiMax: 9, foes: [['tu', R4(1), 50, { open: 3, lives: 2, total: 2, might: 50 }]] });
  const list = cuts(go(s, [R4(1), R4(2), R4(1)]));
  assert.deepEqual(list.map((e) => [e.dmg, e.weak]), [[6, true], [3, false]]);
  const t = field({ edge: 3, foes: [['tu', R4(1), 50, { open: -1, lives: 1, total: 1, might: 50 }]] });
  t.turn = TIRED + 1;
  assert.equal(cuts(go(t, [R4(1)]))[0].dmg, 6);
});
test('头目要破几次才倒：破一次，招散了、退到远处、功力更高，这一笔再也砍不到他；他的功力归你', () => {
  const s = field({ edge: 60, foes: [['zhou', R4(1), 50, { main: true, open: -1 }]] });
  s.plan.goal = 'chief';
  Object.assign(s.foes[0], { might: 50, total: 3, lives: 3, max: 50 });
  s.marks = [{ cell: 0, dmg: 1, by: s.foes[0].id, kind: 'lines' }];
  assert.equal(stock(s.foes[0]), 3);
  const k = go(s, [R4(1)]);
  const f = k.s.foes[0];
  assert.deepEqual([f.lives, f.hp, f.max, f.safe], [2, Math.round(50 * RISE[1]), Math.round(50 * RISE[1]), true]);
  assert.ok(B.dist(f.at, R4(1)) >= 3 && k.s.marks.length === 0);
  assert.deepEqual([k.kills, k.pow], [1, 110]);
  const r = finish(k);
  assert.equal(r.s.over, '');
  assert.equal(r.s.hero.at, R4(1));
  let w = r.s;
  for (let i = 0; i < 2; i++) {
    w = enemyPhase(w).s;
    assert.ok(!chiefOf(w).safe, '下一回合又砍得到');
    const c = chiefOf(w);
    w.hero.at = [0, 1, 2, 3, 4, 5].map((d) => B.next(c.at, d)).find((x) => x >= 0);
    w.hero.edge = 999;
    w.hero.hp = 9;
    w = finish(go(w, [c.at])).s;
  }
  assert.equal(w.over, 'win');
});
test('站着不动：得一层格挡；识破虚招，下一笔翻倍', () => {
  assert.equal(finish(begin(field())).s.hero.guard, 1);
  const s = field({ edge: 3 });
  s.hero.gift = OUTWIT;
  assert.equal(power(s), 6);
  assert.equal(power(finish(go(s, [R4(1)])).s), 3, '用掉就没了');
});
test('地上的东西：一笔经过就捡走，大还丹当场翻倍，真气当场有用', () => {
  const put = (kind, o = {}) => { const s = field({ edge: 3, ...o }); s.items = [{ kind, at: R4(1) }]; return s; };
  assert.equal(go(put('dan'), [R4(1)]).pow, 6);
  assert.equal(go(put('qi'), [R4(1)]).qi, HEROES.tiger.qi - 1 + 2);
  const m = finish(go(put('qian'), [R4(1), R4(2)])).s;
  assert.equal(m.loot, 5);
  assert.equal(m.items.length, 0);
  assert.equal(finish(go(put('yao', { hp: 3 }), [R4(1)])).s.hero.hp, 4);
  const f = put('dan', { hero: 'fox' });
  assert.equal(go(f, [R4(1)]).pow, 6);
  assert.equal(f.items.length, 1);
});
test('地上的东西：最多两样，不重样，不落在石头里和你脚边', () => {
  for (let seed = 1; seed < 30; seed++) {
    let s = newBattle({ ...planFor('battle', 1, 2, 0, { rng: Rng.seed(seed, 3) }), act: 1, seed: Rng.seed(seed, 4), hero: { kind: 'tiger', at: START, hp: 40, max: 50 } });
    for (let t = 0; t < 8; t++) {
      assert.ok(s.items.length <= 2 && s.items.every((i) => s.terr[i.at] === 0) && new Set(s.items.map((i) => i.kind)).size === s.items.length, `种子 ${seed}`);
      s = enemyPhase(s).s;
    }
  }
});

// ---------- 敌人 ----------
test('谁够得着哪里：刀一圈，枪两格，箭两格以外的直线还会被挡住', () => {
  const at = R4(3);
  const s = field({ foes: [['lou', at, 1, { mad: true }]] });
  const [f] = s.foes;
  assert.equal(threatens(s, f, E(at, 1, 3)), true);
  assert.equal(threatens(s, f, E(at, 2, 3)), false);
  f.type = 'qiang';
  assert.equal(threatens(s, f, E(at, 2, 3)), true);
  f.type = 'gong';
  assert.equal(threatens(s, f, E(at, 1, 3)), false);
  assert.equal(threatens(s, f, START), true);
  addFoe(s, 'lou', E(at, 1, 3), 1);
  assert.equal(threatens(s, f, START), false);
  f.mad = false;
  assert.equal(threatens(s, f, E(at, 2, 3)), false);
});
test('地上标多少，停在那就挨多少', () => {
  for (let seed = 1; seed < 60; seed++) {
    const p = planFor('battle', seed % 3, seed % 5, 0, { rng: Rng.seed(seed, 3) });
    let s = newBattle({ ...p, act: seed % 3, seed: Rng.seed(seed, 4), hero: { kind: 'tiger', at: START, hp: 50, max: 50 } });
    for (let t = 0; t < 4 && !s.over; t++) {
      const inc = incoming(s, s.hero.at);
      const lost = enemyPhase(s);
      const real = lost.ev.filter((e) => e.t === 'hurt' && e.src !== 'boom').reduce((a, e) => a + e.dmg, 0);
      const blown = lost.ev.some((e) => e.t === 'cut' && e.kill);
      if (!blown) assert.equal(real, inc.dmg, `种子 ${seed} 第 ${t} 回合`);
      s = lost.s;
    }
  }
});
test('格挡：一层顶一下', () => {
  const s = field({ guard: 1, foes: [['lou', E(START), 9, { mad: true }], ['lou', E(START, 1, 3), 9, { mad: true }]] });
  const r = enemyPhase(s);
  assert.equal(r.s.hero.hp, s.hero.hp - 1);
  assert.equal(r.s.hero.guard, 0);
});
test('力士：靠近就举锤，下一回合砸四周，连自己人一起砸', () => {
  const at = R4(2);
  let s = field({ foes: [['chui', at, 20, { mad: true }], ['cao', E(at, 1, 0), 1]] });
  s = enemyPhase(s).s;
  assert.ok(s.marks.some((m) => m.cell === E(at, 1, 3)));
  assert.ok(incoming(s, E(at, 1, 3)).dmg >= 2);
  s = enemyPhase(s).s;
  assert.equal(s.foes.filter((f) => f.type === 'cao').length, 0);
});
test('郎中：同一时间只护得住一个', () => {
  let s = field({ foes: [['yi', R4(6), 9], ['lou', R4(5), 9], ['lou', R4(4), 9]] });
  for (let i = 0; i < 4; i++) s = enemyPhase(s).s;
  assert.equal(s.foes.filter((f) => f.ward > 0).length, 1);
});
test('补人：起手再低，场上也总有几个垫脚的；四档都有人，越往后大的越大', () => {
  for (let seed = 1; seed < 40; seed++) for (const edge of [1, 40]) {
    const p = planFor('battle', 2, 0, 0, { rng: Rng.seed(seed, 3) });
    let s = newBattle({ ...p, act: 2, seed: Rng.seed(seed, 4), hero: { kind: 'tiger', at: START, edge, hp: 99, max: 99 } });
    for (let t = 0; t < 3; t++) {
      assert.ok(s.foes.filter((f) => !FOES[f.type].thing && f.hp <= edge).length >= 3, `种子 ${seed} 起手 ${edge}`);
      s = enemyPhase(s).s;
    }
  }
  const top = (ch) => { let m = 0; for (let seed = 1; seed < 20; seed++) { const p = planFor('battle', ch, 0, 0, { rng: seed }); for (const f of newBattle({ ...p, act: ch, seed, hero: { kind: 'tiger', at: START, edge: p.plan.base } }).foes) m = Math.max(m, f.hp / p.plan.base); } return m; };
  assert.ok(top(0) < top(1) && top(1) < top(2));
});
test('掌门：标出来的格子下一回合才落', () => {
  for (let ch = 0; ch < 3; ch++) {
    const p = planFor('boss', ch, 5, 0, { rng: Rng.seed(ch, 3) });
    let s = newBattle({ ...p, act: ch, seed: 3, hero: { kind: 'tiger', at: START, hp: 60, max: 60 } });
    const r = enemyPhase(s, (x) => plot(x, 300));
    assert.ok(r.s.marks.length > 0, BOSS[ch].name);
    assert.equal(r.s.foes.filter((f) => f.type === BOSS[ch].type).length, 1);
    s = r.s;
    for (let i = 0; i < 6; i++) s = enemyPhase(s, (x) => plot(x, 200)).s;
    assert.ok(chiefOf(s));
  }
});
test('刺客：盯上你以后停在哪都躲不掉，斩了就没事；一次只盯一个；总有办法先斩掉', () => {
  const s = field({ foes: [['ci', R4(6), 1, { mad: true }]] });
  assert.equal(incoming(s, 0).dmg, 1);
  assert.equal(dangerMap(s).sure[0], 0, '地上不标红，免得一片红');
  assert.equal(huntersOf(s).length, 1);
  assert.equal(enemyPhase(s).s.hero.hp, s.hero.hp - 1);
  for (let seed = 1; seed < 30; seed++) {
    const p = planFor('battle', 1, 3, 0, { rng: Rng.seed(seed, 3) });
    p.plan.table = [['ci', 1]];
    let t = newBattle({ ...p, act: 1, seed, hero: { kind: 'tiger', at: START, hp: 90, max: 90, edge: 20 } });
    for (let i = 0; i < 6; i++) { assert.ok(huntersOf(t).length <= 1 && t.foes.every((f) => f.type !== 'ci' || f.hp <= 30)); t = enemyPhase(t).s; }
  }
});
test('鼓手：在一天就多几个人发怒；斩了，全场泄气，过几回合再抬一面上来', () => {
  const plan = (scene) => ({ goal: 'count', target: 99, crowd: 12, flow: 12, base: 9, tiers: TIERS, table: [['lou', 1]], mad: [0, 1], scene });
  const open = (scene) => newBattle({ w: W, h: H, seed: 7, plan: plan(scene), hero: { kind: 'tiger', at: START, hp: 60, max: 60 } });
  const mad = (s) => s.foes.filter((f) => f.mad).length;
  assert.ok(mad(enemyPhase(open('gu')).s) > mad(enemyPhase(open('')).s));
  const s = enemyPhase(open('gu')).s, drum = s.foes.find((f) => f.type === 'gu');
  assert.ok(mad(s) > 0 && drum);
  Object.assign(s.hero, { at: [0, 1, 2, 3, 4, 5].map((d) => B.next(drum.at, d)).find((c) => c >= 0 && s.terr[c] === 0), edge: 99 });
  s.foes = s.foes.filter((f) => f.at !== s.hero.at);
  const r = finish(go(s, [drum.at]));
  assert.equal(mad(r.s), 0);
  assert.ok(r.ev.some((e) => e.t === 'quell'));
  let t = enemyPhase(r.s).s;
  assert.equal(mad(t), 0, '刚泄了气，这一回合没人发怒');
  for (let i = 0; i < 4 && !t.foes.some((f) => f.type === 'gu'); i++) t = enemyPhase(t).s;
  assert.ok(t.foes.some((f) => f.type === 'gu'));
});
test('飞贼：躲着你，几回合后溜走；斩了就把银子留下', () => {
  let s = newBattle({ w: W, h: H, seed: 3, plan: { goal: 'count', target: 99, crowd: 0, flow: 0, base: 1, tiers: TIERS, table: [['lou', 1]], mad: [0], scene: 'zei' }, hero: { kind: 'tiger', at: START } });
  const t = s.foes[0];
  assert.equal(t.type, 'zei');
  const w = clone(s);
  Object.assign(w.hero, { at: [0, 1, 2, 3, 4, 5].map((d) => B.next(t.at, d)).find((c) => c >= 0), edge: 99 });
  assert.ok(finish(go(w, [t.at])).s.loot >= 16);
  for (let i = 0; i < THIEF; i++) { assert.equal(s.foes.length, 1); s = enemyPhase(s).s; }
  assert.equal(s.foes.length, 0);
});
test(`旗阵：一笔连过三面旗，功力当场 ×${FLAGS}，旗子换地方；少一面都不算`, () => {
  const s = field({ edge: 3, qiMax: 9 });
  s.flags = [R4(1), R4(2), R4(4)];
  assert.equal(go(s, [R4(1), R4(2)]).pow, 3);
  const k = go(s, [R4(1), R4(2), R4(3), R4(4)]);
  assert.equal(k.pow, 3 * FLAGS);
  const r = finish(k);
  assert.ok(r.s.flags.length === 3 && r.ev.some((e) => e.t === 'banner') && r.ev.some((e) => e.t === 'plant'));
  assert.ok(r.s.flags.every((c) => r.s.terr[c] === 0 && c !== r.s.hero.at));
});
test('冷箭：一条线，下一回合落下来，线上的敌人也挨', () => {
  let s = newBattle({ w: W, h: H, seed: 3, plan: { goal: 'count', target: 99, crowd: 0, flow: 0, base: 1, tiers: TIERS, table: [['lou', 1]], mad: [0], scene: 'leng' }, hero: { kind: 'tiger', at: START, hp: 9, max: 9 } });
  assert.ok(guesses(s));
  s = enemyPhase(s, plot).s;
  const cells = s.marks.map((m) => m.cell);
  assert.ok(cells.length >= 4);
  s.hero.at = [...Array(B.n).keys()].find((c) => !cells.includes(c));
  addFoe(s, 'lou', cells[0], 2);
  const r = enemyPhase(s, plot);
  assert.equal(r.s.hero.hp, 9);
  assert.equal(r.s.foes.length, 0);
});
test('塌崖：先裂再掉；人站在上面会挨一下、跳到旁边，敌人直接掉下去；剩下的地方总连着', () => {
  for (let seed = 1; seed < 12; seed++) {
    let s = newBattle({ ...planFor('battle', 2, 1, 0, { rng: Rng.seed(seed, 3) }, { scene: 'ta' }), act: 2, seed, hero: { kind: 'tiger', at: START, hp: 90, max: 90 } });
    for (let t = 0; t < 12; t++) {
      const crack = s.marks.filter((m) => m.kind === 'crack').map((m) => m.cell), on = crack.includes(s.hero.at), hp = s.hero.hp;
      const r = enemyPhase(s, (x) => plot(x, 120));
      for (const c of crack) assert.equal(r.s.terr[c], PIT);
      if (on) { assert.ok(r.s.hero.hp < hp); assert.ok(r.ev.some((e) => e.t === 'leap')); }
      s = r.s;
      assert.equal(s.terr[s.hero.at], 0);
      assert.ok(s.foes.every((f) => s.terr[f.at] === 0));
      assert.ok(joined(s.terr, s.hero.at), `种子 ${seed}`);
    }
    assert.ok(s.terr.filter((t) => t === 0).length >= 18);
  }
});
test('虚实：头目亮出两招，落下来的只有一招；说不准的和躲不掉的分得清；识破了下一笔翻倍', () => {
  for (const type of ['tu', 'ye', 'shan', 'zhou', 'lu', 'liu']) for (let seed = 1; seed < 8; seed++) {
    let s = newBattle({ w: W, h: H, seed, plan: { goal: 'chief', target: 0, crowd: 0, flow: 0, base: 1, tiers: TIERS, table: [['lou', 1]], mad: [0], chief: { type, might: 60 } }, hero: { kind: 'tiger', at: START, hp: 90, max: 90 } });
    for (let t = 0; t < 5; t++) {
      s = enemyPhase(s, (x) => plot(x, 200)).s;
      const f = chiefOf(s);
      const [a, b] = [0, 1].map((o) => s.marks.filter((m) => m.o === o).map((m) => m.cell));
      assert.ok(a.length && b.length && !f.seen, type);
      const real = [a, b][f.real], fake = [b, a][f.real];
      for (let c = 0; c < B.n; c++) {
        if (s.terr[c] !== 0 || c === f.at) continue;
        const i = incoming(s, c), hit = real.includes(c);
        if (!hit && !fake.includes(c) && !s.marks.some((m) => m.o === undefined && m.cell === c)) assert.ok(!i.dmg && !i.maybe, type);
        const x = clone(s);
        x.hero.at = c;
        x.hero.gift = 1;
        const lost = x.hero.hp - enemyPhase(x).s.hero.hp;
        if (i.dmg) assert.equal(lost, i.dmg, `${type} 说躲不掉就躲不掉`);
        else assert.ok(lost === 0 || lost === i.maybe, `${type} 说不准的才说不准`);
        if (!hit && fake.includes(c) && !lost) { const y = enemyPhase(x); assert.equal(y.s.hero.gift, OUTWIT); assert.ok(y.ev.some((e) => e.t === 'outwit') && y.s.foes[0].bare); }
      }
    }
  }
});
test('看破：花一点气，虚的那一招就没了；气不够、看破过了都不行', () => {
  let s = field({ foes: [['tu', R4(3), 60, { lives: 1, total: 1, might: 60 }]] });
  s.foes[0].main = true;
  s = enemyPhase(s, plot).s;
  const f = s.foes[0];
  assert.ok(canRead(s, f) && s.marks.some((m) => unsure(s, m)));
  const r = read(s, f.id).s;
  assert.equal(r.hero.qi, s.hero.qi - 1);
  assert.ok(r.marks.length && r.marks.every((m) => m.o === f.real && !unsure(r, m)));
  assert.equal(read(r, f.id), null);
  s.hero.qi = 1;
  assert.equal(read(s, f.id), null);
  assert.ok(s.marks.length > r.marks.length, '原来的局面没动');
});
test('头一章和入门：头目的招全亮出来，没有虚的', () => {
  for (const [ch, heat] of [[0, 0], [1, -1]]) {
    const p = planFor('elite', ch, 2, heat, { rng: 4 });
    const s = enemyPhase(newBattle({ ...p, act: ch, seed: 4, hero: { kind: 'tiger', at: START, hp: 9, max: 9 } }), plot).s;
    assert.ok(chiefOf(s).seen && s.marks.length && s.marks.every((m) => !unsure(s, m)));
  }
  assert.ok(!planFor('elite', 1, 2, 0, { rng: 4 }).plan.open);
});
test('举锤的人倒了，他的招就散了；扔出来的火药照样落', () => {
  const at = R4(2);
  let s = field({ edge: 99, foes: [['chui', at, 9, { mad: true }]] });
  s = enemyPhase(s).s;
  assert.ok(s.marks.length);
  assert.equal(finish(go(s, [R4(1), at, R4(3)])).s.marks.length, 0);
  let b = field({ edge: 99, foes: [['huo', at, 9, { mad: true }]] });
  b = enemyPhase(b).s;
  const f = b.foes[0];
  b.hero.at = [0, 1, 2, 3, 4, 5].map((d) => B.next(f.at, d)).find((c) => c >= 0);
  assert.ok(finish(go(b, [f.at])).s.marks.some((m) => m.kind === 'bomb'));
});
test('对头来串场子：头一章的第二场才来；破一次就走，剩几次带到下一回；斩够了数，不等他', () => {
  const run = Run.newRun('tiger', 21);
  Run.setOut(run, run.offer.picks[0]);
  const fights = run.map.filter((n) => n.kind === 'battle');
  assert.equal(Run.startBattle(run, fights[0]).plan.rival, undefined, '头一场先不来');
  run.fought = 1;
  let s = Run.startBattle(run, fights[1]);
  assert.equal(s.plan.rival.lives, TOUGH);
  s.hero.hp = s.hero.max = 90;
  const f0 = clone(s);
  s = enemyPhase(s, (x) => plot(x, 200)).s;
  const f = s.foes.find((x) => x.rival);
  assert.equal(f.type, RIVAL[0].type);
  f.open = -1;
  s.hero.at = [0, 1, 2, 3, 4, 5].map((d) => B.next(f.at, d)).find((c) => c >= 0 && s.terr[c] === 0);
  s.foes = s.foes.filter((x) => x.at !== s.hero.at);
  s.hero.edge = 9999;
  const r = finish(go(s, [f.at]));
  assert.ok(r.ev.some((e) => e.t === 'leave') && !r.s.foes.some((x) => x.rival));
  assert.deepEqual(r.s.rival, { lives: TOUGH - 1 });
  let z = r.s;
  for (let i = 0; i < 4 && !z.over; i++) { z = enemyPhase(z, (x) => plot(x, 100)).s; assert.ok(!z.foes.some((x) => x.rival), '走了就不再来'); }
  // 没人理他，待够了也走
  let w = clone(f0);
  for (let i = 0; i <= STAY + 1; i++) w = enemyPhase(w, (x) => plot(x, 60)).s;
  assert.ok(!w.foes.some((x) => x.rival) && w.rival.lives === TOUGH);
  // 斩够了数就赢，他在不在场都一样
  const q = clone(f0);
  q.kills = q.plan.target;
  assert.equal(finish(begin(q)).s.over, 'win');
  Object.assign(r.s, { over: 'win' });
  r.s.hero.hp = 3;
  run.phase = 'battle'; run.at = fights[1].id; run.battle = r.s;
  Run.settle(run, r.s);
  assert.equal(run.rival.lives, TOUGH - 1);
  assert.equal(run.hp, 3 + Run.BREATH, '打赢歇口气');
  // 强敌那一站：还是他，接着上回的，功力更高；斩了就再也不来
  const e = Run.startBattle(run, { ...run.map.find((n) => n.layer === 2), kind: 'elite' });
  assert.equal(chiefOf(e).lives, TOUGH - 1);
  assert.equal(chiefOf(e).hp, Math.round(chiefOf(e).might * RISE[1]));
  const boss = () => Run.startBattle(run, run.map.find((n) => n.kind === 'boss')).plan.rival;
  assert.equal(boss().lives, TOUGH - 1, '到掌门跟前还活着，就一起上');
  run.rival.lives = 0;
  assert.equal(boss(), undefined);
});
test('掌门战里对头也在：斩了掌门才算赢', () => {
  const s = field({ edge: 99, foes: [['tu', R4(1), 5, { rival: true, lives: 1, total: 1, might: 5, open: -1 }], ['zhou', R4(2), 5, { main: true, lives: 1, total: 1, might: 5, open: -1 }]] });
  s.plan.goal = 'chief';
  assert.equal(chiefOf(s).type, 'zhou');
  assert.equal(finish(go(s, [R4(1)])).s.over, '');
  assert.equal(finish(go(s, [R4(1), R4(2)])).s.over, 'win');
});

// ---------- 心法 ----------
test('心法：每一张都是一得一失，每一重都有说明，不重字', () => {
  const chars = new Set();
  for (const id in ARTS) {
    const a = ARTS[id], S = SCHOOLS[a.school];
    assert.ok(S && Object.keys(S.price).length === 1 && Object.keys(S.flip).length === 1, id);
    assert.ok(!chars.has(a.char), `重字 ${a.char}`);
    chars.add(a.char);
    for (let l = 1; l <= a.lv.length; l++) assert.ok(a.text(l).length > 3 && !/undefined|NaN/.test(a.text(l)), id);
    for (let n = 1; n < FREE; n++) assert.ok(!/undefined|NaN/.test(S.cost(n)), id);
  }
});
test('心法：相配的都是真有的字，每一张至少有一个伴，互相都认', () => {
  for (const id in ARTS) {
    const m = matesOf(id);
    assert.ok(m.length >= 1 && new Set(m).size === m.length && !m.includes(id), id);
    for (const x of m) assert.ok(ARTS[x] && matesOf(x).includes(id), `${id} ${x}`);
  }
});
test('心法：每学一重付一样的代价；凑三小成，凑五免代价', () => {
  assert.equal(compile({ lie: 1 }).hp, -1);
  assert.deepEqual([compile({ lie: 2, qi: 2 }).hp, compile({ lie: 2, qi: 2 }).lost], [-4, 4]);
  assert.equal(compile({ lie: 1, qi: 1 }).mods.scar, undefined);
  assert.ok(compile({ lie: 1, qi: 1, zhi: 1 }).mods.scar > 0);
  const free = compile({ lie: 3, qi: 2 });
  assert.ok(free.hp === 0 && free.lost === 0 && free.mods.scar > 0);
  assert.ok(compile({ ta: 1 }).mods.pow < 0 && compile({ ta: 2, jie: 2, shun: 1 }).mods.pow === undefined);
  assert.deepEqual([turnOf({}, 'lie'), turnOf({ lie: 2 }, 'qi'), turnOf({ lie: 3, qi: 1 }, 'zhi'), turnOf({ lie: 3, qi: 2 }, 'zhi')], ['', 'flip', 'free', 'open']);
});
/** 只看“得”的那一半：把代价拿掉。 */
const withArt = (id, l, o) => { const { hp, ...mods } = ARTS[id].lv[l - 1]; void hp; return field({ ...o, mods }); };
test('心法：各样效果真的有', () => {
  const [a, b, c, d] = [1, 2, 3, 4].map(R4);
  const up = E(a, 1, 1);
  const one = (id, l, o, path) => go(withArt(id, l, { edge: 10, ...o }), path);
  assert.equal(power(withArt('lie', 1, { edge: 10 })), 13, '烈');
  assert.equal(cuts(one('qi', 1, { foes: [['lou', a, 99], ['lou', b, 99]] }, [a, b])).map((e) => e.dmg).join(), '20,10', '破：只管头一刀');
  assert.equal(one('zhi', 1, {}, [a, b, c]).pow, 12, '直');
  assert.equal(one('die', 1, { foes: [['lou', a, 1], ['lou', b, 1], ['lou', c, 5]] }, [a, b, c]).pow, 22, '叠');
  assert.equal(one('bei', 1, { foes: [['lou', a, 20, { dir: 0 }]] }, [a]).kills, 1, '背');
  assert.equal(power(withArt('gu', 1, { edge: 10, hp: 2 })), 20, '孤');
  assert.equal(one('gun', 1, { foes: [['lou', a, 10]] }, [a]).pow, 24, '滚');
  assert.equal(begin(withArt('ta', 1, {})).qi, HEROES.tiger.qi + 1, '踏');
  assert.equal(one('jie', 2, { foes: [['lou', a, 1], ['lou', b, 1], ['lou', c, 1]] }, [a, b, c]).qi, HEROES.tiger.qi + 1, '借');
  assert.equal(one('shun', 1, {}, [a, b]).qi, HEROES.tiger.qi - 1, '顺');
  const fast = withArt('ji', 1, { edge: 10 });
  assert.deepEqual([power(fast), power(enemyPhase(fast).s)], [20, 10], '疾：只管每场头一笔');
  assert.equal(one('xuan', 3, { foes: [['lou', up, 5]] }, [a, up]).pow, 20, '旋');
  assert.equal(power(finish(one('mian', 1, {}, [a])).s), 10 + 5, '绵：剩了两点气');
  assert.equal(withArt('tie', 1, {}).hero.guard, 2, '铁');
  const calm = (o) => power(enemyPhase(withArt('ding', 1, { edge: 10, ...o })).s);
  assert.deepEqual([calm({}), calm({ foes: [['lou', a, 99, { mad: true }]] })], [14, 10], '定：没掉体力才算');
  const h = enemyPhase(withArt('huan', 2, { edge: 10, guard: 1, foes: [['lou', a, 99, { mad: true }]] })).s;
  assert.equal(h.foes[0].hp, 39, '还');
  const y = finish(go(withArt('ying', 1, { foes: [['lou', E(START, 1, 1), 99, { mad: true }]] }), [a])).s;
  assert.equal(enemyPhase(y).s.hero.hp, y.hero.hp, '影：先打残影');
  assert.equal(one('jilei', 2, { foes: [['lou', a, 1], ['lou', b, 1], ['lou', c, 1], ['lou', d, 1]] }, [a, b, c]).kills, 4, '急');
  assert.equal(finish(one('jianqi', 2, { foes: [['lou', a, 1], ['lou', c, 5]] }, [a])).s.foes.length, 0, '气');
  assert.equal(finish(one('shou', 1, { foes: [['lou', b, 3]] }, [a])).s.foes.length, 0, '收');
  assert.equal(finish(one('zhen', 1, { foes: [['lou', b, 99]] }, [a])).s.foes[0].at, c, '震');
  const five = [1, 2, 3, 4, 5].map((k) => ['lou', R4(k), 1]), side = ['lou', E(R4(5), 1, 1), 8];
  const walk = [1, 2, 3, 4, 5].map(R4);
  const outer = ['lou', E(R4(5), 2, 1), 8];
  assert.deepEqual([one('xiao', 1, { foes: [...five, side, outer] }, walk).kills, go(field({ edge: 10, foes: [...five, side, outer] }), walk).kills], [7, 6], '霄：圈大一圈');
  assert.ok(one('jinglei', 1, { foes: [...five, ['lou', 0, 99]] }, walk).ev.some((e) => e.t === 'thunder'), '雷');
  assert.equal(finish(one('sui', 1, { foes: [['lou', a, 1], ['lou', up, 5], ['lou', E(a, 1, 5), 5]] }, [a, b])).s.foes.length, 0, '随');
  assert.equal(finish(one('wan', 1, { foes: [['lou', 0, 2]] }, [a])).s.foes.length, 0, '万');
  const p = finish(one('du', 1, { foes: [['lou', a, 30]] }, [a, b])).s;
  assert.equal(enemyPhase(p).s.foes[0].hp, 18, '毒');
  const x = finish(one('xue', 1, { foes: [['lou', a, 99, { mad: true }]] }, [a, b])).s;
  assert.equal(incoming(x, b).dmg, 0, '穴：定住的打不了人');
  assert.ok(enemyPhase(x).s.foes[0].stun > 0, '到你下一笔他还动不了');
  assert.equal(one('xu', 1, { foes: [['lou', a, 20, { stun: 1 }]] }, [a]).kills, 1, '虚');
  const z = finish(one('hua', 2, { foes: [['lou', a, 99]] }, [a, b])).s;
  assert.equal(power(z), 16, '化');
  const two = one('xue', 1, { foes: [['lou', a, 99], ['lou', b, 99]] }, [a, b]).s;
  assert.deepEqual(two.foes.map((f) => f.stun > 0), [true, false], '穴：一笔只定头一个');
  const m = finish(one('zhang', 2, { foes: [['lou', a, 5, { poison: 4 }], ['lou', E(a, 1, 1), 99]] }, [a])).s;
  assert.equal(m.foes[0].poison, 4, '瘴');
});
test('心法：小成和代价进了战斗真的管用', () => {
  const s = (mods, o) => field({ edge: 10, ...o, mods });
  assert.equal(power(s({ scar: 0.2 }, { hp: 5, max: 7, full: 9 })), 18, '火：空了四格');
  assert.equal(go(s({ stride: 0.5 }), [R4(1), R4(2)]).pow, 20, '风：两步空地');
  assert.equal(power(s({ fort: 0.5 }, { guard: 2 })), 20, '山：两层格挡');
  assert.equal(power(s({ mob: 0.15 }, { foes: [['lou', 0, 1, { mad: true }], ['lou', 1, 1, { mad: true }]] })), 13, '雷：两个发怒的');
  const full = ultCost(s({ slow: 6 }));
  assert.equal(full, ULT_COST + 6, '阴：拖绝学');
  assert.equal(go(s({ brim: 0.5 }, { ult: ULT_COST, foes: [['lou', R4(1), 10]] }), [R4(1)]).pow, 25, '阴：绝学满着');
  assert.equal(go(s({ soak: -0.2 }, { foes: [['lou', R4(1), 10]] }), [R4(1)]).pow, 18, '山：吸得少');
  assert.equal(breath(s({ qi: -9 })), 1, '气再少也有一点');
});

// ---------- 地图和一局 ----------
test('路线图：每一章都走得到掌门，没有断头路，不交叉', () => {
  for (let seed = 1; seed < 150; seed++) for (let ch = 0; ch < 3; ch++) {
    const m = Run.makeMap(seed, ch);
    const by = (id) => m.find((x) => x.id === id);
    for (const x of m) {
      if (x.kind !== 'boss') assert.ok(x.to.length > 0);
      if (x.layer > 0) assert.ok(m.some((y) => y.to.includes(x.id)));
      for (const t of x.to) assert.equal(by(t).layer, x.layer + 1);
    }
    for (const a of m) for (const b of m) if (a.layer === b.layer && a.col < b.col) for (const x of a.to) for (const y of b.to) assert.ok(by(x).col <= by(y).col, `交叉 ${seed}`);
  }
});
test('地形：每一种剩下的格子都连成一片，脚边不堵，地方够大', () => {
  for (const shape of SHAPES) for (const at of [START, CENTER]) for (let i = 1; i < 60; i++) {
    const t = terrain(stream({ rng: Rng.seed(i, 2) }), shape, at);
    for (let d = 0; d < 6; d++) { const c = B.next(at, d); if (c >= 0) assert.equal(t[c], 0); }
    assert.ok(joined(t, at), shape);
    assert.ok(t.filter((x) => x === 0).length >= 28, `${shape} 只剩 ${t.filter((x) => x === 0).length} 格`);
  }
});
test('重天：一重一重叠上去，每一重都有说明', () => {
  assert.equal(heatSum(0).hp, 0);
  for (let i = 1; i < HEAT.length; i++) assert.ok(HEAT[i].text);
  assert.equal(Run.newRun('tiger', 1, 5).max, HEROES.tiger.hp - 1);
  assert.equal(Run.newRun('tiger', 1, -1).max, HEROES.tiger.hp + 3, '入门多三点');
  assert.equal(Run.newRun('tiger', 1, 8).undo, 0);
  const mad = (h) => planFor('battle', 1, 1, h, { rng: 5 }).plan.mad[0];
  assert.ok(mad(3) === mad(0) + 1 && mad(-1) < mad(0) && mad(-1) >= 1);
});
test('出师三式：三张，三个门派，都是一学会就换打法的', () => {
  for (let seed = 1; seed < 80; seed++) {
    const run = Run.newRun('fox', seed, 0, '', seed % 2 ? {} : { schools: Object.keys(SCHOOLS) });
    assert.equal(run.phase, 'start');
    const p = run.offer.picks;
    assert.equal(new Set(p.map((id) => ARTS[id].school)).size, 3);
    assert.ok(p.every((id) => SIGN.includes(id)));
    assert.equal(Run.setOut(run, 'none'), false);
    assert.ok(p.every((id) => run.kit.schools.includes(ARTS[id].school)), '没换来的门派不出');
    assert.ok(Run.setOut(run, p[1]) && run.arts[p[1]] === 1 && run.phase === 'map');
  }
});
test('场面：每一场遭遇都有，挨着的几场不重样；头一场是火药坛', () => {
  for (let seed = 1; seed < 60; seed++) for (let ch = 0; ch < 3; ch++) {
    const list = Run.makeMap(seed, ch).filter((n) => n.kind === 'battle').map((n) => n.scene);
    assert.ok(list.every((x) => SCENES[x]));
    const k = scenesOf(stream({ rng: seed }), ch).length;
    for (let i = 0; i + k <= list.length; i++) assert.equal(new Set(list.slice(i, i + k)).size, k);
    if (ch === 0) assert.equal(list[0], 'jiu');
  }
});
test('赏格：做到了才给；一笔斩够数，多看一张牌', () => {
  const s = { best: 5, turn: 4, hurt: 0, over: 'win' };
  assert.ok(BOUNTY.lian.ok(s, 5) && !BOUNTY.lian.ok(s, 6) && BOUNTY.kuai.ok(s, 4) && !BOUNTY.kuai.ok(s, 3) && BOUNTY.wu.ok(s) && !BOUNTY.wu.ok({ ...s, hurt: 1 }));
  assert.ok(BOUNTY.kuai.bad({ ...s, over: '', turn: 5 }, 4) && BOUNTY.wu.bad({ hurt: 1 }));
  for (const best of [2, 19]) {
    const run = Run.newRun('tiger', 5);
    Run.setOut(run, run.offer.picks[0]);
    Run.enter(run, Run.options(run)[0]);
    Run.settle(run, { ...run.battle, over: 'win', best, hurt: 3, turn: 40 });
    assert.equal(run.offer.picks.length, best > 5 ? 4 : 3);
  }
});
test('奖励：给三个不一样的；没练满的才给；换一批花银子', () => {
  const run = Run.newRun('tiger', 3);
  run.arts = { ta: 2, lie: 3 };
  assert.ok(Run.drawArts(run, 9).every((id) => ['huo', 'feng', 'shan'].includes(ARTS[id].school)));
  for (let i = 0; i < 60; i++) {
    const p = Run.drawArts(run, 3, 'battle');
    assert.equal(new Set(p).size, 3);
    assert.ok(!p.includes('ta') && !p.includes('lie'));
  }
  Object.assign(run, { phase: 'reward', offer: { kind: 'battle', picks: Run.drawArts(run, 3), reroll: 5 }, silver: 4 });
  assert.equal(Run.reroll(run), false);
  run.silver = 6;
  assert.equal(Run.reroll(run), true);
  assert.equal(run.silver, 1);
});
test('商铺：钱不够、卖过了都买不了；满血不卖药酒', () => {
  const run = Run.newRun('tiger', 3);
  Object.assign(run, { phase: 'shop', silver: 200 });
  run.offer = Run.makeShop(run);
  assert.equal(Run.buy(run, 'wine'), false);
  run.hp = 1;
  assert.equal(Run.buy(run, 'wine'), true);
  assert.equal(Run.buy(run, 'wine'), false);
  const edge = run.edge;
  assert.equal(Run.buy(run, 'stone'), true);
  assert.ok(run.edge > edge);
  run.silver = 0;
  assert.equal(Run.buy(run, 0), false);
});
test('奇遇：每个选项都说得清得什么、失什么，做得完，体力不会掉到 0', () => {
  for (const id in Run.EVENTS) for (const i of [0, 1]) for (let k = 0; k < 12; k++) {
    const run = Run.newRun('wolf', k + 1);
    Run.learn(run, 'lie');
    Run.learn(run, 'jingang');
    Object.assign(run, { phase: 'event', offer: { id, result: null }, hp: 2 + (k % 4), silver: 50 });
    const o = Run.EVENTS[id].opts[i];
    for (const t of [o.gain(run), o.cost(run)]) assert.ok(t && !/undefined|NaN/.test(t), id);
    if (o.ok(run)) assert.ok(Run.choose(run, i) && run.offer.result.line, id);
    assert.ok(run.hp >= 1 && run.hp <= run.max && run.silver >= 0 && run.edge >= 1, id);
  }
});
test('修为：打赢一场涨一截，体力上限跟着心法走', () => {
  const run = Run.newRun('tiger', 5);
  assert.equal(run.edge, Run.EDGE);
  const hp = HEROES.tiger.hp;
  Run.learn(run, 'lie');
  assert.deepEqual([run.max, run.hp, run.full], [hp - 1, hp - 1, hp], '火：伤身');
  Run.learn(run, 'jingang');
  assert.deepEqual([run.max, run.hp, run.full], [hp + 1, hp + 1, hp + 2], '骨：加两点，体力跟着补');
  for (const id of ['lie', 'lie', 'qi']) Run.learn(run, id);
  assert.equal(run.max, hp + 2 - 4);
  const was = run.hp;
  Run.learn(run, 'zhi');
  assert.deepEqual([run.max, run.hp], [hp + 2, was + 4], '凑五：伤的身子全养回来');
  run.phase = 'map';
  Run.enter(run, Run.options(run)[0]);
  const w = { ...run.battle, over: 'win' };
  Run.settle(run, w);
  assert.ok(run.edge > Run.EDGE && run.stats.won === 1);
});
test('押镖：下一场多两个人发怒，只管一场', () => {
  const run = Run.newRun('tiger', 5), n = run.map[0];
  Object.assign(run, { phase: 'event', offer: { id: 'biao', result: null } });
  const mad = (s) => s.foes.filter((f) => f.mad).length;
  const plain = mad(Run.startBattle(run, n));
  Run.choose(run, 0);
  assert.equal(mad(Run.startBattle(run, n)), plain + 2);
  assert.equal(mad(Run.startBattle(run, n)), plain);
});

// ---------- 局外 ----------
test('江湖谱：名望够才换得了，换过的不再卖；每一样都是机制', () => {
  const m = Meta.newMeta();
  assert.ok(Meta.heroOpen(m, 'tiger') && !Meta.heroOpen(m, 'wolf'));
  assert.deepEqual(Meta.schoolsOf(m), ['huo', 'feng', 'shan']);
  assert.equal(Meta.get(m, 'wolf'), false);
  m.fame = 100;
  assert.equal(Meta.get(m, 'fox2'), false, '人还没来，学不了他的绝学');
  for (const x of Meta.LEDGER) assert.ok(Meta.get(m, x.id) && !Meta.get(m, x.id), x.id);
  assert.equal(m.fame, 100 - Meta.LEDGER.reduce((n, x) => n + x.price, 0));
  assert.ok(Meta.schoolsOf(m).length === 5 && Meta.relicsOf(m).length === Object.keys(Meta.RELICS).length && Meta.skillOpen(m, 'tiger'));
  assert.equal(Meta.cheapest(m), Infinity);
});
test('名望：输了也有，走得越远越多', () => {
  const run = Run.newRun('tiger', 5);
  assert.equal(Meta.fameSum(run), 0);
  Object.assign(run.stats, { won: 6, elite: 1, boss: 1 });
  run.result = 'lose';
  assert.equal(Meta.fameSum(run), 4 + 2 + 3);
  run.result = 'win';
  assert.ok(Meta.fameSum(run) >= 9 + 5);
});
test('信物：带一件，这一局的规矩就变了', () => {
  const start = (relic) => { const run = Run.newRun('tiger', 5, 0, '', { relic }); return [run, Run.startBattle(run, run.map[0])]; };
  const [r0, s0] = start(''), [, jian] = start('jian'), [hu, s2] = start('hu'), [, yu] = start('yu'), [zhang] = start('zhang');
  assert.deepEqual([power(jian), jian.hero.qi], [power(s0) * 2, s0.hero.qi - 1]);
  assert.ok(hu.max === r0.max - 2 && s2.items.some((i) => i.kind === 'dan'));
  let t = s2;
  for (let i = 0; i < 4; i++) { t = enemyPhase(t).s; assert.ok(t.items.some((x) => x.kind === 'dan')); }
  assert.equal(begin(yu).every, QUAKE - 1);
  zhang.hp = 3;
  Object.assign(zhang, { phase: 'battle', at: zhang.map[0].id, battle: Run.startBattle(zhang, zhang.map[0]) });
  const done = { ...zhang.battle, over: 'win', kills: 10 };
  done.hero = { ...done.hero, hp: 3 };
  Run.settle(zhang, done);
  assert.deepEqual([zhang.hp, zhang.silver], [3, 20]);
});

test('存档：存下来再读回去，接着打的结果一样', () => {
  const run = Run.newRun('fox', 11);
  Run.setOut(run, run.offer.picks[0]);
  Run.enter(run, Run.options(run)[0]);
  const copy = JSON.parse(JSON.stringify(run));
  const f = (r) => { let s = r.battle; for (let i = 0; i < 3 && !s.over; i++) s = enemyPhase(finish(draw(s, best(s, 400))).s).s; return JSON.stringify(s); };
  assert.equal(f(run), f(copy));
});

// ---------- 动作 ----------
test('动作：剑、枪、弓三种身子，该有的都有', () => {
  for (const style of Object.keys(CLIPS)) {
    for (const [name, by] of Object.entries({ RIPOSTE, CAST })) assert.ok(CLIPS[style][by[style]], `${name} 缺 ${style}`);
    for (const [name, by] of Object.entries({ FINISH, SHEATH, STRUCK, DOWN, GUARD, RUN, RELAX })) assert.ok(by[style], `${name} 缺 ${style}`);
  }
});

// ---------- 画质自动降 ----------
/** 一台机器：fps 是各档跑得到的帧数（或者一个函数）。从 q 开始看 sec 秒，at：第几秒切出去多久。 */
function device(fps, { q = 'high', sec = 60, gaps = {}, pace = new Pace() } = {}) {
  const log = [];
  let t = 0;
  const wait = { ...gaps };
  while (t < sec) {
    let real = 1 / fps[q];
    for (const k of Object.keys(wait)) if (t >= Number(k)) { real = wait[k]; delete wait[k]; t -= real; }
    t += real;
    const to = pace.step(real, q);
    if (to) { log.push([to, Math.round(t * 10) / 10]); q = to; }
  }
  return { q, log, pace };
}
const same = (n) => ({ high: n, mid: n, low: n });
test('画质：跑得动就不动', () => {
  assert.equal(device(same(60)).q, 'high');
  assert.equal(device(same(45)).q, 'high');
});
test('画质：切出去再回来，不算卡', () => {
  const r = device(same(60), { gaps: { 5: 60, 20: 3, 40: 600 } });
  assert.deepEqual(r.log, []);
});
test('画质：真的慢，几秒内就降，降到跑得动为止', () => {
  const r = device({ high: 14, mid: 24, low: 55 });
  assert.equal(r.q, 'low');
  assert.ok(r.log[0][1] < 5 && r.log[1][1] < 12, JSON.stringify(r.log));
  assert.equal(device({ high: 20, mid: 50, low: 60 }).q, 'mid');
  const crawl = device({ high: 0.8, mid: 1.4, low: 4 }); // 没有显卡的机器：一秒才一帧
  assert.equal(crawl.q, 'low');
  assert.ok(crawl.log[1][1] < 25, JSON.stringify(crawl.log));
});
test('画质：偶尔卡一下，不降', () => {
  let i = 0;
  const jerky = { get high() { return i++ % 500 < 90 ? 32 : 60; } };
  assert.equal(device(jerky).q, 'high');
});
test('画质：省电模式锁在 30 帧，降了也没用，就升回来，以后不再折腾', () => {
  const r = device(same(30), { q: 'mid' });
  assert.equal(r.q, 'mid');
  const again = device(same(30), { q: 'mid', sec: 300, pace: new Pace(r.pace.cap) });
  assert.deepEqual(again.log, []);
  assert.equal(device(same(30)).q, 'high');
});

// ---------- 自动玩家 ----------
test('能画的每一笔都画得出来，收得了笔', () => {
  for (let seed = 1; seed < 9; seed++) for (const hero of Object.keys(HEROES)) {
    const p = planFor('battle', 1, 2, 0, { rng: Rng.seed(seed, 3) });
    const s = newBattle({ ...p, act: 1, seed: Rng.seed(seed, 4), hero: { kind: hero, at: START, qiMax: HEROES[hero].qi, edge: 12 } });
    for (const m of strokes(s, 250)) finish(draw(s, m));
    assert.equal(dangerMap(s).sure.length, B.n);
  }
});
test('每一步演完，局面都说得通（人不叠、不在石头里、体力是正的）', () => {
  for (let seed = 1; seed < 7; seed++) for (const hero of Object.keys(HEROES)) for (const kind of ['battle', 'elite', 'boss']) {
    const ch = seed % 3;
    const p = planFor(kind, ch, 3, 0, { rng: Rng.seed(seed, 3) });
    let s = newBattle({ ...p, act: ch, seed: Rng.seed(seed, 4), mods: compile({ zhen: 1, jianqi: 2, shou: 2, sui: 1, du: 2, xiao: 2, jinglei: 2, zhang: 1, ying: 1 }).mods, hero: { kind: hero, at: START, hp: 30, max: 30, edge: [4, 14, 60][ch], qiMax: HEROES[hero].qi } });
    for (let t = 0; t < 14 && !s.over; t++) {
      const r = finish(draw(s, best(s, 260)));
      for (const st of [r.s, r.s.over ? r.s : enemyPhase(r.s, (x) => plot(x, 120)).s]) {
        const at = st.foes.map((f) => f.at);
        assert.equal(new Set(at).size, at.length, `${hero} ${kind} ${seed} 叠在一起`);
        assert.ok(at.every((c) => st.terr[c] === 0 && c !== st.hero.at), `${hero} ${kind} ${seed} 站错地方`);
        assert.ok(st.foes.every((f) => f.hp > 0));
        s = st;
      }
    }
  }
});
test('整局打得完：每个主角几局，没有卡住的', () => {
  for (const hero of Object.keys(HEROES)) for (let i = 1; i <= 3; i++) {
    const R = stream({ rng: Rng.seed(i, 9) });
    const run = play(hero, i * 131, i % 2 ? 'fair' : 'casual', () => R.f(), { kit: { schools: Object.keys(SCHOOLS), relic: ['', 'jian', 'yu', 'hu'][i], skill: i % 2 } });
    assert.ok(['win', 'lose'].includes(run.result), `${hero} ${i} ${run.result}`);
  }
});
void clone; void foeById; void fight;

console.log(`${n - bad.length}/${n} 通过`);
process.exit(bad.length ? 1 : 0);
