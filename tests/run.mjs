// 全部测试：node tests/run.mjs。规则、心法、整局流程；最后让自动玩家各打几局，确认打得完、不出怪事。
import assert from 'node:assert/strict';
import { board, opposite, turn } from '../src/game/hex.js';
import { Rng, stream } from '../src/game/rng.js';
import { FOES } from '../src/game/foes.js';
import { HEROES } from '../src/game/heroes.js';
import { ARTS, SCHOOLS, SIGN, compile } from '../src/game/arts.js';
import { newBattle, addFoe, begin, step, finish, canEnd, enemyPhase, incoming, dangerMap, threatens, foeAt, foeById, hop, hopCells, chiefOf, clone, cloneStroke, spearLine, huntersOf, unsure, read, canRead, guesses, ULT_COST, SHI_CAP, TIRED, THIEF, OUTWIT, ROCK, PIT } from '../src/game/battle.js';
import { best, strokes, draw, plot } from '../src/game/search.js';
import { planFor, terrain, heatSum, scenesOf, HEAT, BOSS, RIVAL, SCENES, SHAPES, BOUNTY, W, H, START, CENTER } from '../src/game/plans.js';
import * as Run from '../src/game/run.js';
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
/** 空场子，自己摆人。foes: [种类, 格子, 体力, 其余…] */
function field({ hero = 'tiger', at = START, foes = [], terr = null, mods = {}, hp, ...h } = {}) {
  const s = newBattle({ w: W, h: H, terr: terr ?? undefined, seed: 5, mods, hero: { kind: hero, at, hp: hp ?? HEROES[hero].hp, max: HEROES[hero].hp, qiMax: HEROES[hero].qi, ...h }, plan: { goal: 'count', target: 99, crowd: 0, flow: 0, table: [['lou', 1]], hp: [[1, 1]], mad: [0] } });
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
test('虎：走一格一点气；斩倒一个比上一个大的，气就回来；一刀比一刀重', () => {
  const a = E(START), b = E(START, 2), c = E(START, 3);
  const s = field({ foes: [['lou', a, 1], ['lou', b, 2], ['lou', c, 3]] });
  const k = go(s, [a, b, c]);
  assert.equal(k.kills, 3);
  assert.equal(k.qi, 3);
  const r = finish(k);
  assert.equal(r.s.hero.at, c);
  assert.equal(r.s.kills, 3);
  assert.deepEqual(r.ev.filter((e) => e.t === 'cut').map((e) => e.dmg), [1, 2, 3]);
  // 一样大的、更小的都不回气
  assert.equal(go(field({ foes: [['lou', a, 1], ['lou', b, 1], ['lou', c, 1]] }), [a, b, c]).qi, 1);
  assert.equal(go(field({ edge: 5, foes: [['lou', a, 4], ['lou', b, 2], ['lou', c, 5]] }), [a, b, c]).qi, 2);
});
test('狼：一枪扎倒两个，气最多回一点', () => {
  const a = E(START), b = E(START, 2);
  assert.equal(go(field({ hero: 'wolf', edge: 3, foes: [['lou', a, 1], ['lou', b, 2]] }), [a]).qi, HEROES.wolf.qi);
  const k = go(field({ hero: 'wolf', edge: 3, foes: [['lou', a, 1], ['lou', b, 2], ['lou', E(START, 3), 3]] }), [a, b]);
  assert.equal(k.qi, HEROES.wolf.qi, '第二枪的 3 比第一枪最大的 2 大，也回');
});
test('虎：不能停在还站着的人身上；从他身上穿过去可以', () => {
  const a = E(START), s = field({ foes: [['lou', a, 9]] });
  const k = go(s, [a]);
  assert.equal(canEnd(k), false);
  assert.equal(step(k, E(START, 2)), '');
  assert.equal(canEnd(k), true);
  assert.equal(finish(k).s.foes[0].hp, 8);
});
test('气用完就走不动；石头和坑过不去；隔着的格子不能跳', () => {
  const terr = new Array(B.n).fill(0);
  terr[E(START, 1, 1)] = ROCK;
  terr[E(START, 1, 5)] = PIT;
  const s = field({ terr });
  assert.equal(step(begin(s), E(START, 1, 1)), 'wall');
  assert.equal(step(begin(s), E(START, 1, 5)), 'wall');
  assert.equal(step(begin(s), E(START, 2)), 'far');
  const k = go(s, [E(START), E(START, 2), E(START, 3)]);
  assert.equal(step(k, E(START, 4)), 'qi');
});
test('预览和真打一样：画的时候不改动原来的局面', () => {
  const a = E(START), s = field({ foes: [['lou', a, 1]] });
  const before = JSON.stringify(s);
  const k = go(s, [a]);
  finish(cloneStroke(k));
  finish(k);
  assert.equal(JSON.stringify(s), before);
});
test('盾：被堵在墙角也有出路——站一回合攒够势，正面劈开', () => {
  const terr = new Array(B.n).fill(0);
  const corner = 30, only = B.next(corner, 1) >= 0 ? B.next(corner, 1) : B.next(corner, 2);
  for (let d = 0; d < 6; d++) { const c = B.next(corner, d); if (c >= 0 && c !== only) terr[c] = PIT; }
  const s = field({ at: corner, terr, foes: [['dun', only, 3, { dir: B.dirTo(only, corner) }]] });
  assert.equal(step(begin(s), only), 'shield');
  const r = finish(begin(s)).s;
  assert.equal(step(begin(r), only), '');
});
test('盾：正面砍不进去，背后可以', () => {
  const a = E(START), s = field({ foes: [['dun', a, 1, { dir: 3 }]] });
  assert.equal(step(begin(s), a), 'shield');
  s.foes[0].dir = 0;
  assert.equal(step(begin(s), a), '');
});
test('铁甲每一下少受两点', () => {
  const a = E(START), s = field({ foes: [['jia', a, 5]], edge: 4 });
  const k = go(s, [a, E(START, 2)]);
  assert.equal(finish(k).s.foes[0].hp, 3);
});
test('收笔：剩下的气存成势，最多三点；站着不动得一层格挡', () => {
  const s = field({ qi: 6, qiMax: 6 });
  const r = finish(go(s, [E(START)]));
  assert.equal(r.s.hero.shi, SHI_CAP);
  const g = finish(begin(field()));
  assert.equal(g.s.hero.guard, 1);
  assert.equal(g.s.hero.shi, 3);
});
test('狼：一枪扎两格，扎不倒的顶退一格', () => {
  const a = E(START), b = E(START, 2);
  const s = field({ hero: 'wolf', foes: [['lou', a, 5], ['lou', b, 1]] });
  const k = go(s, [a]);
  const r = finish(k);
  assert.equal(r.kills, 1);
  assert.equal(r.s.hero.at, a);
  assert.equal(foeAt(r.s, b)?.hp, 4);
});
test('狼：后面顶不动就撞一下，这一笔到此为止', () => {
  const a = E(START), b = E(START, 2);
  const s = field({ hero: 'wolf', foes: [['lou', a, 9], ['lou', b, 9]] });
  const k = go(s, [a]);
  assert.equal(k.done, true);
  assert.equal(step(k, b), 'done');
  const r = finish(k);
  assert.equal(r.s.hero.at, START);
  assert.deepEqual(r.s.foes.map((f) => f.hp), [7, 7]);
});
test('狼：顶进坑里就没了', () => {
  const terr = new Array(B.n).fill(0);
  terr[E(START, 2)] = PIT;
  const s = field({ hero: 'wolf', terr, foes: [['lou', E(START), 9]] });
  assert.equal(finish(go(s, [E(START)])).kills, 1);
});
test('狐：人不动，箭走；一步最多偏 60°；可以停在人身上', () => {
  const a = E(START), s = field({ hero: 'fox', foes: [['lou', a, 9]] });
  const k = go(s, [a]);
  assert.equal(canEnd(k), true);
  const back = E(a, 1, 3);
  assert.notEqual(step(k, back), '');
  const r = finish(k);
  assert.equal(r.s.hero.at, START);
  const q = go(field({ hero: 'fox' }), [a]);
  assert.equal(step(q, E(a, 1, 2)), 'bend');
  assert.equal(step(q, E(a, 1, 1)), '');
});
test('狐：先挪两格以内，一回合一次', () => {
  const s = field({ hero: 'fox' });
  const cells = hopCells(s);
  assert.ok(cells.every((c) => B.dist(START, c) <= 2));
  const r = hop(s, cells[0]);
  assert.equal(r.s.hero.at, cells[0]);
  assert.equal(hop(r.s, START), null);
  assert.equal(hop(s, E(START, 4)), null);
});
test('绝学：攒满才有，用掉清零', () => {
  const s = field({ ult: ULT_COST });
  const k = begin(s, true);
  assert.equal(k.qi, 3 + 5);
  assert.equal(k.s.hero.ult, 0);
  const a = E(START), b = E(START, 1, 1);
  const w = field({ hero: 'wolf', ult: ULT_COST, foes: [['lou', a, 1], ['lou', b, 1]] });
  assert.equal(go(w, [a], true).kills, 2);
  const f = field({ hero: 'fox', ult: ULT_COST, foes: [['lou', E(START, 3), 1], ['lou', E(START, 2, 1), 1]] });
  assert.ok(finish(go(f, [a], true)).s.foes.length < 2);
});
test('火药和酒坛：倒下就炸四周，炸得到你，也会连着炸', () => {
  const a = E(START), b = E(START, 2), c = E(START, 3);
  const s = field({ foes: [['tan', a, 1], ['tan', b, 1], ['lou', c, 2]] });
  const r = finish(go(s, [a, b, E(START, 2, 0) === b ? E(b, 1, 1) : b]));
  assert.equal(r.s.foes.length, 0);
  assert.ok(r.ev.filter((e) => e.t === 'boom').length === 2);
  assert.equal(r.s.hero.hp, s.hero.hp - 1);
});
test('破绽：从那一边进去翻倍，一笔里只管一次', () => {
  const a = E(START), s = field({ foes: [['tu', a, 50, { open: 3 }]] });
  const k = go(s, [a, E(START, 2), a]);
  const cuts = k.ev.filter((e) => e.t === 'cut');
  assert.equal(cuts[0].dmg, 2);
  assert.equal(cuts[0].weak, true);
  assert.equal(cuts[1].weak, false);
});
test('拖久了：头目力竭，每一下翻倍', () => {
  const a = E(START), s = field({ foes: [['tu', a, 50, { open: -1 }]] });
  s.turn = TIRED + 1;
  assert.equal(go(s, [a]).ev.find((e) => e.t === 'cut').dmg, 2);
});

test('地上的东西：一笔经过就捡走，剑穗和真气当场有用', () => {
  const a = E(START), b = E(START, 2);
  const put = (kind, o = {}) => { const s = field(o); s.items = [{ kind, at: a }]; return s; };
  assert.equal(go(put('sui'), [a]).shi, 2);
  assert.equal(go(put('qi'), [a]).qi, 4);
  const m = finish(go(put('qian'), [a, b])).s;
  assert.equal(m.loot, 5);
  assert.equal(m.items.length, 0);
  assert.equal(finish(go(put('yao', { hp: 3 }), [a])).s.hero.hp, 4);
  const f = put('sui', { hero: 'fox' });
  assert.equal(go(f, [a]).shi, 2);
  assert.equal(f.items.length, 1);
});
test('地上的东西：最多两样，不落在石头里和你脚边', () => {
  for (let seed = 1; seed < 30; seed++) {
    let s = newBattle({ ...planFor('battle', 1, 2, 0, { rng: Rng.seed(seed, 3) }), act: 1, seed: Rng.seed(seed, 4), hero: { kind: 'tiger', at: START, hp: 40, max: 50 } });
    for (let t = 0; t < 8; t++) {
      assert.ok(s.items.length <= 2 && s.items.every((i) => s.terr[i.at] === 0), `种子 ${seed}`);
      s = enemyPhase(s).s;
    }
  }
});

// ---------- 敌人 ----------
test('谁够得着哪里：刀一圈，枪两格，箭两格以外的直线还会被挡住', () => {
  const at = E(START, 3);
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
  const at = E(START, 2);
  let s = field({ foes: [['chui', at, 20, { mad: true }], ['cao', E(at, 1, 0), 1]] });
  s = enemyPhase(s).s;
  assert.ok(s.marks.some((m) => m.cell === E(at, 1, 3)));
  assert.ok(incoming(s, E(at, 1, 3)).dmg >= 2);
  s = enemyPhase(s).s;
  assert.equal(s.foes.filter((f) => f.type === 'cao').length, 0);
});
test('郎中：同一时间只护得住一个', () => {
  let s = field({ foes: [['yi', E(START, 6), 9], ['lou', E(START, 5), 9], ['lou', E(START, 4), 9]] });
  for (let i = 0; i < 4; i++) s = enemyPhase(s).s;
  assert.equal(s.foes.filter((f) => f.ward > 0).length, 1);
});
test('补人：场上总有几个从你的剑锋起、一个比一个多一点的', () => {
  for (let seed = 1; seed < 40; seed++) {
    const p = planFor('battle', 2, 4, 0, { rng: Rng.seed(seed, 3) });
    const s = newBattle({ ...p, act: 2, seed: Rng.seed(seed, 4), hero: { kind: 'tiger', at: START, edge: 2 } });
    const soft = (k) => s.foes.filter((f) => !FOES[f.type].thing && f.hp + (FOES[f.type].armor ?? 0) <= 2 + k).length;
    assert.ok(soft(0) >= 1 && soft(2) >= 3, `种子 ${seed}`);
  }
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

test('枪手：枪横在身前两格，穿过去挨一下，一笔只管一次；先斩了他、绕开、没发怒都没事', () => {
  const at = E(START, 3), mad = { mad: true, dir: 3 };
  const s = field({ foes: [['qiang', at, 9, mad]] });
  assert.deepEqual(spearLine(s, s.foes[0]), [E(START, 2), E(START)]);
  const through = E(START);
  assert.equal(go(s, [through]).s.hero.hp, s.hero.hp - 1);
  assert.equal(go(s, [through, E(START, 2)]).s.hero.hp, s.hero.hp - 1);
  assert.equal(go(s, [E(START, 1, 1)]).s.hero.hp, s.hero.hp, '绕开就没事');
  assert.equal(go(field({ guard: 1, foes: [['qiang', at, 9, mad]] }), [through]).s.hero.hp, s.hero.hp, '格挡顶得住');
  s.foes[0].mad = false;
  assert.equal(go(s, [through]).s.hero.hp, s.hero.hp);
  const f = field({ hero: 'fox', foes: [['qiang', at, 9, mad]] });
  assert.equal(go(f, [through]).s.hero.hp, f.hero.hp, '箭飞过去不算');
});
test('枪手：体力剩一点还从枪尖前面穿，当场倒下', () => {
  const s = field({ hp: 1, foes: [['qiang', E(START, 3), 9, { mad: true, dir: 3 }]] });
  const k = go(s, [E(START)]);
  assert.equal(k.done, true);
  assert.equal(finish(k).s.over, 'lose');
});
test('刺客：盯上你以后停在哪都躲不掉，斩了就没事；一次只盯一个', () => {
  const s = field({ foes: [['ci', E(START, 6), 1, { mad: true }]] });
  assert.equal(incoming(s, 0).dmg, 1);
  assert.equal(dangerMap(s).sure[0], 0, '地上不标红，免得一片红');
  assert.equal(huntersOf(s).length, 1);
  assert.equal(enemyPhase(s).s.hero.hp, s.hero.hp - 1);
  for (let seed = 1; seed < 30; seed++) {
    const p = planFor('battle', 1, 3, 0, { rng: Rng.seed(seed, 3) });
    p.plan.table = [['ci', 1]];
    let t = newBattle({ ...p, act: 1, seed, hero: { kind: 'tiger', at: START, hp: 90, max: 90 } });
    for (let i = 0; i < 6; i++) { assert.ok(huntersOf(t).length <= 1); t = enemyPhase(t).s; }
  }
});
test('鼓手：在一天就多几个人发怒；斩了，全场泄气，过几回合再抬一面上来', () => {
  const plan = (scene) => ({ goal: 'count', target: 99, crowd: 12, flow: 12, table: [['lou', 1]], hp: [[9, 1]], mad: [0, 1], scene });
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
  let s = newBattle({ w: W, h: H, seed: 3, plan: { goal: 'count', target: 99, crowd: 0, flow: 0, table: [['lou', 1]], hp: [[1, 1]], mad: [0], scene: 'zei' }, hero: { kind: 'tiger', at: START } });
  const t = s.foes[0];
  assert.equal(t.type, 'zei');
  const w = clone(s);
  Object.assign(w.hero, { at: [0, 1, 2, 3, 4, 5].map((d) => B.next(t.at, d)).find((c) => c >= 0), edge: 99 });
  assert.ok(finish(go(w, [t.at])).s.loot >= 16);
  for (let i = 0; i < THIEF; i++) { assert.equal(s.foes.length, 1); s = enemyPhase(s).s; }
  assert.equal(s.foes.length, 0);
});
test('旗阵：一笔连过三面旗，绝学攒满，旗子换地方；少一面都不算', () => {
  const s = field({ qi: 9, qiMax: 9 });
  s.flags = [E(START), E(START, 2), E(START, 4)];
  const two = finish(go(s, [E(START), E(START, 2)])).s;
  assert.equal(two.hero.ult, 0);
  assert.equal(two.flags.length, 3);
  const r = finish(go(s, [E(START), E(START, 2), E(START, 3), E(START, 4)]));
  assert.equal(r.s.hero.ult, ULT_COST);
  assert.ok(r.s.flags.length === 3 && r.ev.some((e) => e.t === 'banner'));
  assert.ok(r.s.flags.every((c) => r.s.terr[c] === 0 && c !== r.s.hero.at));
});
test('冷箭：一条线，下一回合落下来，线上的敌人也挨', () => {
  let s = newBattle({ w: W, h: H, seed: 3, plan: { goal: 'count', target: 99, crowd: 0, flow: 0, table: [['lou', 1]], hp: [[1, 1]], mad: [0], scene: 'leng' }, hero: { kind: 'tiger', at: START, hp: 9, max: 9 } });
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
test('虚实：头目亮出两招，落下来的只有一招；说不准的和躲不掉的分得清', () => {
  for (const type of ['tu', 'ye', 'shan', 'zhou', 'lu', 'liu']) for (let seed = 1; seed < 8; seed++) {
    let s = newBattle({ w: W, h: H, seed, plan: { goal: 'chief', target: 0, crowd: 0, flow: 0, table: [['lou', 1]], hp: [[1, 1]], mad: [0], chief: { type, hp: 60 } }, hero: { kind: 'tiger', at: START, hp: 90, max: 90 } });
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
        const lost = x.hero.hp - enemyPhase(x).s.hero.hp;
        if (i.dmg) assert.equal(lost, i.dmg, `${type} 说躲不掉就躲不掉`);
        else assert.ok(lost === 0 || lost === i.maybe, `${type} 说不准的才说不准`);
        if (!hit && fake.includes(c) && !lost) { const y = enemyPhase(x); assert.equal(y.s.hero.shi, x.hero.shi + OUTWIT); assert.ok(y.ev.some((e) => e.t === 'outwit') && y.s.foes[0].bare); }
      }
    }
  }
});
test('看破：花一点气，虚的那一招就没了；气不够、看破过了都不行', () => {
  let s = field({ foes: [['tu', E(START, 3), 60]] });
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
test('入门：虚招直接看破', () => {
  const p = planFor('elite', 0, 2, -1, { rng: 4 });
  const s = enemyPhase(newBattle({ ...p, seed: 4, hero: { kind: 'tiger', at: START, hp: 9, max: 9 } }), plot).s;
  assert.ok(chiefOf(s).seen && s.marks.every((m) => !unsure(s, m)));
});
test('举锤的人倒了，他的招就散了；扔出来的火药照样落', () => {
  const at = E(START, 2);
  let s = field({ edge: 99, foes: [['chui', at, 9, { mad: true }]] });
  s = enemyPhase(s).s;
  assert.ok(s.marks.length);
  assert.equal(finish(go(s, [E(START), at, E(START, 3)])).s.marks.length, 0);
  let b = field({ edge: 99, foes: [['huo', at, 9, { mad: true }]] });
  b = enemyPhase(b).s;
  const f = b.foes[0];
  b.hero.at = [0, 1, 2, 3, 4, 5].map((d) => B.next(f.at, d)).find((c) => c >= 0);
  assert.ok(finish(go(b, [f.at])).s.marks.some((m) => m.kind === 'bomb'));
});
test('对头：第二回合跳进来，挨够了就走，剩下的体力带到下一回', () => {
  const run = Run.newRun('tiger', 21);
  Run.setOut(run, run.offer.picks[0]);
  Run.enter(run, Run.options(run)[0]);
  let s = run.battle;
  assert.ok(s.plan.rival && !s.foes.some((f) => f.rival));
  s.hero.hp = s.hero.max = 90;
  const f0 = clone(s);
  s = enemyPhase(s, (x) => plot(x, 200)).s;
  const f = s.foes.find((x) => x.rival);
  assert.equal(f.type, RIVAL[0].type);
  f.hp -= s.plan.rival.part;
  const left = f.hp;
  const r = enemyPhase(s, (x) => plot(x, 200));
  assert.ok(r.ev.some((e) => e.t === 'leave') && !r.s.foes.some((x) => x.rival));
  s = r.s;
  for (let i = 0; i < 4; i++) { s = enemyPhase(s, (x) => plot(x, 100)).s; assert.ok(!s.foes.some((x) => x.rival), '走了就不再来'); }
  // 斩够了数，他还在场上就没完；场上不再补人；他一走就赢了
  const w = clone(f0);
  w.kills = w.plan.target;
  assert.equal(finish(begin(w)).s.over, '', '他还没来，等他');
  let z = enemyPhase(finish(begin(w)).s, (x) => plot(x, 100)).s;
  assert.ok(!z.over && z.foes.some((x) => x.rival));
  assert.ok(z.foes.length <= w.foes.length + 1);
  z.foes.find((x) => x.rival).hp = 1;
  assert.equal(enemyPhase(z, (x) => plot(x, 100)).s.over, 'win');
  s.over = 'win';
  s.hero.hp = 3;
  Run.settle(run, s);
  assert.equal(run.rival.hp, left);
  assert.equal(run.hp, 4, '打赢歇口气，回一点');
  // 强敌那一站：还是他，体力接着上回的；斩了就再也不来
  const at = run.map.find((n) => n.layer === 2);
  at.kind = 'elite';
  const e = Run.startBattle(run, at);
  assert.equal(chiefOf(e).hp, left);
  assert.equal(chiefOf(e).max, RIVAL[0].hp);
  const boss = Run.startBattle(run, run.map.find((n) => n.kind === 'boss'));
  assert.equal(boss.plan.rival.hp, left, '到掌门跟前还活着，就一起上');
  run.rival.hp = 0;
  assert.equal(Run.startBattle(run, run.map.find((n) => n.kind === 'boss')).plan.rival, undefined);
});
test('掌门战里对头也在：斩了掌门才算赢', () => {
  const s = field({ edge: 99, foes: [['tu', E(START), 5, { rival: true }], ['zhou', E(START, 2), 5, { main: true }]] });
  s.plan.goal = 'chief';
  assert.equal(chiefOf(s).type, 'zhou');
  assert.equal(finish(go(s, [E(START)])).s.over, '');
  assert.equal(finish(go(s, [E(START), E(START, 2)])).s.over, 'win');
});

// ---------- 心法 ----------
test('心法：每一个每一重都有说明，门派都认得', () => {
  const chars = new Set();
  for (const id in ARTS) {
    const a = ARTS[id];
    assert.ok(SCHOOLS[a.school], id);
    assert.ok(!chars.has(a.char), `重字 ${a.char}`);
    chars.add(a.char);
    for (let l = 1; l <= a.lv.length; l++) assert.ok(a.text(l).length > 3 && !/undefined|NaN/.test(a.text(l)), id);
  }
});
test('心法：凑够重数，门派再送一份', () => {
  assert.equal(compile({ lie: 3 }).mods.edge, 4 + 2);
  assert.equal(compile({ ta: 2, jie: 1 }).mods.qi, 2 + 1);
  assert.equal(compile({}).mods.edge, undefined);
});
const withArt = (id, l, o) => field({ ...o, mods: compile({ [id]: l }).mods });
test('心法：各样效果真的有', () => {
  const a = E(START), b = E(START, 2), c = E(START, 3), d = E(START, 4);
  const line = [['lou', a, 1], ['lou', b, 2], ['lou', c, 3], ['lou', d, 4]];
  assert.equal(go(withArt('shun', 1, {}), [a, b]).qi, 2, '顺：第二步直行不花气');
  assert.equal(go(withArt('qi', 1, { foes: [['lou', a, 9]] }), [a]).ev.find((e) => e.t === 'cut').dmg, 4, '起');
  assert.equal(go(withArt('zhi', 1, { foes: [['lou', b, 9]] }), [a, b]).ev.find((e) => e.t === 'cut').dmg, 3, '直');
  // 旋：1 斩完再斩三个 1，拐弯的头两个不花气
  const zig = [a, E(a, 1, 1), E(E(a, 1, 1), 1, 0), E(E(E(a, 1, 1), 1, 0), 1, 5)];
  const ones = zig.map((x) => ['lou', x, 1]);
  assert.deepEqual([go(field({ foes: ones }), zig).qi, go(withArt('xuan', 1, { foes: ones }), zig).qi], [0, 2], '旋');
  assert.equal(go(withArt('gun', 1, { foes: line }), [a, b]).shi, 4, '滚');
  assert.equal(go(withArt('jie', 2, { foes: line }), [a, b]).qi, 4, '借');
  assert.equal(finish(go(withArt('cang', 1, {}), [a])).s.hero.shi, 4, '藏：剩两点气存四点势');
  assert.equal(finish(begin(withArt('ding', 1, {}))).s.hero.shi, 6, '定');
  assert.ok(finish(go(withArt('jianqi', 2, { foes: [['lou', a, 1], ['lou', c, 3]] }), [a])).s.foes.length === 0, '气');
  assert.equal(finish(go(withArt('shou', 2, { foes: [['lou', b, 3]] }), [a])).s.foes.length, 0, '收');
  assert.equal(finish(go(withArt('zhen', 1, { foes: [['lou', b, 9]] }), [a])).s.foes[0].at, c, '震');
  assert.equal(finish(go(withArt('yujin', 1, { edge: 5, foes: [['lou', a, 1], ['lou', b, 2]] }), [a])).s.foes.length, 0, '溅');
  assert.equal(finish(go(withArt('sui', 1, { foes: [['lou', a, 1], ['lou', E(a, 1, 1), 1], ['lou', E(a, 1, 5), 1]] }), [a, b])).s.foes.length, 0, '随：左右两旁也带到');
  const p = finish(go(withArt('du', 1, { foes: [['lou', a, 3]] }), [a, b])).s;
  assert.equal(enemyPhase(p).s.foes[0].hp, 1, '毒');
  const x = finish(go(withArt('xue', 1, { foes: [['lou', a, 9, { mad: true }]] }), [a, b])).s;
  assert.equal(incoming(x, b).dmg, 0, '穴：定住的打不了人');
  const h = enemyPhase(withArt('huan', 1, { guard: 1, foes: [['lou', a, 9, { mad: true }]] })).s;
  assert.equal(h.foes[0].hp, 9 - 3, '还');
  const y = finish(go(withArt('ying', 1, { foes: [['lou', E(START, 1, 1), 9, { mad: true }]] }), [E(START, 1, 0)])).s;
  assert.equal(enemyPhase(y).s.hero.hp, y.hero.hp, '影：先打残影');
  assert.equal(go(withArt('bei', 1, { foes: [['lou', a, 9, { dir: 0 }]] }), [a]).ev.find((e) => e.t === 'cut').dmg, 2, '背');
  assert.equal(go(withArt('gu', 1, { hp: 1, foes: [['lou', a, 9]] }), [a]).ev.find((e) => e.t === 'cut').dmg, 2, '孤');
});
test('惊雷：每斩倒第五个劈体力最高的', () => {
  const cells = [0, 1, 2, 3, 4].map((k) => E(START, k + 1));
  const s = withArt('jinglei', 1, { foes: [...cells.map((c, i) => ['lou', c, i + 1]), ['lou', E(START, 1, 1), 5]] });
  assert.ok(go(s, cells).ev.some((e) => e.t === 'thunder'));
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
  assert.equal(Run.newRun('tiger', 1, -1).max, HEROES.tiger.hp + 2, '入门多两点');
  assert.equal(Run.newRun('tiger', 1, 8).undo, 0);
  const mad = (h) => planFor('battle', 0, 1, h, { rng: 5 }).plan.mad[0];
  assert.ok(mad(3) === mad(0) + 1 && mad(-1) < mad(0) && mad(-1) >= 1);
});
test('出师三式：三张，三个门派，都是一学会就换打法的', () => {
  for (let seed = 1; seed < 80; seed++) {
    const run = Run.newRun('fox', seed);
    assert.equal(run.phase, 'start');
    const p = run.offer.picks;
    assert.equal(new Set(p.map((id) => ARTS[id].school)).size, 3);
    assert.ok(p.every((id) => SIGN.includes(id)));
    assert.equal(Run.setOut(run, 'none'), false);
    assert.ok(Run.setOut(run, p[1]) && run.arts[p[1]] === 1 && run.phase === 'map');
  }
});
test('场面：每一场遭遇都有，挨着的几场不重样；头一场是酒坛', () => {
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
  for (const best of [2, 9]) {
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
  assert.equal(Run.buy(run, 'stone'), true);
  assert.equal(run.edge, 2);
  run.silver = 0;
  assert.equal(Run.buy(run, 0), false);
});
test('奇遇：每个选项都做得完，体力不会掉到 0', () => {
  for (const id in Run.EVENTS) for (const i of [0, 1]) for (let k = 0; k < 12; k++) {
    const run = Run.newRun('wolf', k + 1);
    Object.assign(run, { phase: 'event', offer: { id, result: null }, hp: 2, silver: 50, arts: { lie: 1, jingang: 1 }, max: 6 });
    if (Run.EVENTS[id].opts[i].ok(run)) assert.ok(Run.choose(run, i) && run.offer.result.line, id);
    assert.ok(run.hp >= 1 && run.hp <= run.max && run.silver >= 0, id);
  }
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
    const s = newBattle({ ...p, act: 1, seed: Rng.seed(seed, 4), hero: { kind: hero, at: START, qiMax: HEROES[hero].qi } });
    for (const m of strokes(s, 250)) finish(draw(s, m));
    assert.equal(dangerMap(s).sure.length, B.n);
  }
});
test('每一步演完，局面都说得通（人不叠、不在石头里、体力是正的）', () => {
  for (let seed = 1; seed < 7; seed++) for (const hero of Object.keys(HEROES)) for (const kind of ['battle', 'elite', 'boss']) {
    const ch = seed % 3;
    const p = planFor(kind, ch, 3, 0, { rng: Rng.seed(seed, 3) });
    let s = newBattle({ ...p, act: ch, seed: Rng.seed(seed, 4), mods: compile({ zhen: 2, jianqi: 2, bao: 2, sui: 1, du: 2, yujin: 2, jinglei: 2, zhang: 1 }).mods, hero: { kind: hero, at: START, hp: 30, max: 30, edge: 2 + ch * 2, qiMax: HEROES[hero].qi } });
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
    const run = play(hero, i * 131, i % 2 ? 'fair' : 'casual', () => R.f());
    assert.ok(['win', 'lose'].includes(run.result), `${hero} ${i} ${run.result}`);
  }
});
void clone; void foeById; void fight;

console.log(`${n - bad.length}/${n} 通过`);
process.exit(bad.length ? 1 : 0);
