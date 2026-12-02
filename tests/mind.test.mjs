// 对手打法的第 2、3 档（mind.js）和攻防档位。
import { test } from './kit.mjs';
import { Content } from '../src/core/content.js';
import { Geom } from '../src/core/geom.js';
import { Rules, MOVE_ATTACK, DEFEND } from '../src/core/rules.js';
import { Rng } from '../src/core/rng.js';
import { CombatSetup } from '../src/core/combat_setup.js';
import { EnemyAI } from '../src/ai/enemy_ai.js';
import { Mind, roll } from '../src/ai/mind.js';
import { duel } from './duel.mjs';

/** 一个随机但可复现的局面：玩家对一两个对手，位置、气力、弓的状态都跟着种子变。 */
function scene(seed) {
  let s = Rng.seedState(seed, 9);
  const rnd = () => {
    const r = Rng.next(s);
    s = r[1];
    return r[0] / 2147483646;
  };
  const pickOf = (list) => list[Math.floor(rnd() * list.length)];
  const R = 9 + Math.floor(rnd() * 3);
  const spot = () => {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * (R - 1.5);
    return Geom.quantizePos([Math.cos(a) * d, Math.sin(a) * d]);
  };
  const w = pickOf(['W_SWORD', 'W_SPEAR', 'W_BOW']);
  const techs = Content.weaponTechniqueIds(w).slice(0, 1 + Math.floor(rnd() * 3));
  const me = CombatSetup.playerActor(w, 100, 100, { techniques: techs, qinggong: 'Q_WINDSTEP', passives: [] });
  me.pos = spot();
  me.qi = Math.floor(rnd() * 9);
  me.hp = 20 + Math.floor(rnd() * 81);
  const actors = [me];
  const n = rnd() < 0.35 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const id = pickOf(['M_SWORD', 'M_SPEAR', 'M_BOW', 'E_GUARD', 'E_SWORD', 'E_BOW']);
    const f = CombatSetup.enemyActor(id, i + 1, pickOf(['hp_trial', 'hp_final']));
    f.pos = spot();
    f.qi = Math.floor(rnd() * 9);
    if (Rules.isBow(f)) {
      f.bow_recovery = rnd() < 0.3 ? 1 : 0;
      f.bow_focus = rnd() < 0.3;
    }
    if (rnd() < 0.5) f.behavior.level = pickOf([2, 3]);
    actors.push(f);
  }
  if (Rules.isBow(me) && rnd() < 0.3) me.bow_recovery = 1;
  return CombatSetup.custom(R, actors);
}

test('三档打法：指令都合法、同样的输入同样的结果、不偷看', (t) => {
  let smart = 0;
  let differs = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const snap = scene(seed);
    const before = JSON.stringify(snap);
    const r1 = { ai: Rng.seedState(seed, 2) };
    const r2 = { ai: Rng.seedState(seed, 2) };
    const a = EnemyAI.planAll(snap, r1);
    const b = EnemyAI.planAll(snap, r2);
    t.same(a, b, `种子 ${seed}：同样的局面和随机状态，指令应当一样`);
    t.eq(r1.ai, r2.ai, `种子 ${seed}：随机状态往前推得一样多`);
    t.eq(JSON.stringify(snap), before, `种子 ${seed}：想的时候不改动局面`);
    for (const f of Rules.living(snap, 1)) {
      t.eq(Rules.checkCommand(snap, f, a[f.id]), '', `种子 ${seed} ${f.template}（档 ${f.behavior.level ?? 1}）的指令合法`);
      if ((f.behavior.level ?? 1) >= 2) smart++;
    }
    // 换一个随机状态，读招的对手有时会换一手
    const c = EnemyAI.planAll(snap, { ai: Rng.seedState(seed + 1000, 2) });
    if (JSON.stringify(c) !== JSON.stringify(a)) differs++;
  }
  t.ok(smart > 60, `用例里要有足够多的第 2、3 档对手（${smart}）`);
  t.ok(differs > 10, `换随机状态后至少有一些局面换了打法（${differs} / 120）`);
  // 决策函数的参数里没有玩家这一回合的指令
  t.eq(EnemyAI.planAll.length, 1, 'planAll 只收局面（和一个可选的随机状态）');
});

test('三档打法：第 1 档还是原来的直追，不动随机状态', (t) => {
  for (const id of ['E_SWORD', 'E_SPEAR', 'E_BOW']) {
    const me = CombatSetup.playerActor('W_SWORD', 100, 100, { techniques: ['T_SW_POINT'], qinggong: 'Q_WINDSTEP', passives: [] });
    const f = CombatSetup.enemyActor(id, 1);
    me.pos = [0, -3];
    f.pos = [1, 2];
    const snap = CombatSetup.custom(10, [me, f]);
    const rng = { ai: 12345 };
    t.eq(f.behavior.level, undefined, `${id} 没有配档位`);
    t.ok(!('atk' in f) && !('def' in f), `${id} 身上没有多出攻防档位的字段`);
    t.same(EnemyAI.planAll(snap, rng).e1, EnemyAI.plan(snap, f), `${id} 的指令就是直追那一手`);
    t.eq(rng.ai, 12345, `${id} 没有用随机数`);
  }
});

test('档位：数据怎么落到人身上', (t) => {
  const E = (id) => Content.enemy(id);
  const trial = CombatSetup.enemyActor('M_SWORD', 1, 'hp_trial');
  const fin = CombatSetup.enemyActor('M_SWORD', 1, 'hp_final');
  t.eq(trial.behavior.level, 2, '问艺的掌门：抢位');
  t.eq(trial.behavior.sharp, E('M_SWORD').sharp_trial, '问艺的掌门：抢位的成数');
  t.ok(trial.behavior.sharp > 0.5 && trial.behavior.sharp < 1, '问艺的掌门不是回回抢位');
  t.ok(!('atk' in trial) && !('def' in trial), '问艺的掌门没有攻防档位');
  t.eq(fin.behavior.level, 3, '决战的掌门：读招');
  t.eq(fin.atk, E('M_SWORD').atk_final, '决战的掌门出手的倍率');
  t.eq(fin.def, E('M_SWORD').def_final, '决战的掌门挨打的系数');
  t.ok(!('sharp' in fin.behavior), '柳疏风决战时回回读招（没配成数）');
  t.eq(CombatSetup.enemyActor('M_SPEAR', 1, 'hp_final').behavior.sharp, E('M_SPEAR').sharp_final, '周定岳决战时的成数');
  const guard = CombatSetup.enemyActor('E_GUARD', 1);
  t.eq(guard.behavior.level, 2, '护院剑客：抢位');
  t.eq(guard.def, 0.85, '护院剑客挨打 ×0.85');
  t.eq(guard.behavior.sharp, E('E_GUARD').sharp, '护院剑客：前半程的成数');
  t.eq(CombatSetup.enemyActor('E_GUARD', 1, 'hp', 'late').behavior.sharp, E('E_GUARD').sharp_late, '护院剑客：后半程的成数');
  const plain = CombatSetup.enemyActor('E_SWORD', 1, 'hp', 'late');
  t.ok(!('level' in plain.behavior) && !('sharp' in plain.behavior), '门徒什么档位都没有（后半程也一样）');
  t.same(Content.enemyTier('M_SWORD', 'final'), { level: 3, atk: E('M_SWORD').atk_final, def: E('M_SWORD').def_final, sharp: 1 }, 'enemyTier（决战）');
  t.same(Content.enemyTier('E_SWORD'), { level: 1, atk: 1, def: 1, sharp: 1 }, 'enemyTier（门徒）');
  t.same(Content.enemyTier('E_SWORD_V', 'late'), { level: 2, atk: 1, def: 1, sharp: E('E_SWORD_V').sharp_late }, 'enemyTier（后半程的游方剑客）');
  // 遭遇里写的 stage 会带到场上的人身上
  const lateEnc = Object.keys(Content.encounters()).find((id) => Content.encounter(id).stage === 'late' && Content.encounter(id).enemies.includes('E_SWORD_V'));
  const snap = CombatSetup.build(lateEnc, 'W_SWORD', 100, 100, { techniques: [], qinggong: '', passives: [] });
  t.eq(snap.actors.find((a) => a.template === 'E_SWORD_V').behavior.sharp, E('E_SWORD_V').sharp_late, `${lateEnc} 里的游方剑客用后半程的成数`);
});

test('成数：几成回合抢位，其余回合就是直追', (t) => {
  const mk = (sharp) => {
    const me = CombatSetup.playerActor('W_SWORD', 100, 100, { techniques: ['T_SW_POINT'], qinggong: 'Q_WINDSTEP', passives: [] });
    const foe = CombatSetup.enemyActor('E_GUARD', 1);
    if (sharp === undefined) delete foe.behavior.sharp;
    else foe.behavior.sharp = sharp;
    me.pos = [0, -2.4];
    foe.pos = [0.6, 1.1];
    return CombatSetup.custom(10, [me, foe]);
  };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // 没配成数、或者成数是 1：和以前一样回回抢位，不多掷那一下（随机流和直接按抢位想推得一样远）
  for (const sharp of [undefined, 1]) {
    const snap = mk(sharp);
    const rng = { ai: Rng.seedState(9, 2) };
    const mine = { ai: rng.ai };
    const want = Mind.plan(snap, snap.actors[1], snap.actors[0], 2, EnemyAI.plan(snap, snap.actors[1]), mine, []);
    const cmd = EnemyAI.planAll(snap, rng).e1;
    t.ok(same(cmd, want), `成数 ${sharp}：就是抢位那一手`);
    t.eq(rng.ai, mine.ai, `成数 ${sharp}：不多掷`);
  }
  // 配了成数：每回合先掷一次；掷中了才按抢位想（抢位自己在差不多好的几手里还会再掷），没掷中就和直追一模一样
  let sharpRounds = 0;
  const N = 400;
  const snap = mk(0.3);
  const direct = EnemyAI.plan(snap, snap.actors[1]);
  const smart = Mind.plan(snap, snap.actors[1], snap.actors[0], 2, direct, null, []);
  t.ok(!same(direct, smart), '这个局面里直追和抢位是两手不同的棋（不然下面数不出来）');
  for (let seed = 1; seed <= N; seed++) {
    const rng = { ai: Rng.seedState(seed, 2) };
    const mine = { ai: rng.ai };
    const hit = roll(mine) < 0.3;
    const want = hit ? Mind.plan(snap, snap.actors[1], snap.actors[0], 2, direct, mine, []) : direct;
    const cmd = EnemyAI.planAll(snap, rng).e1;
    t.ok(same(cmd, want), `种子 ${seed}：${hit ? '掷中了，该是抢位那一手' : '没掷中，该和直追一模一样'}`);
    t.eq(rng.ai, mine.ai, `种子 ${seed}：随机流往前推的步数`);
    if (hit) {
      sharpRounds++;
      t.ok(!same(cmd, direct), `种子 ${seed}：抢位的回合和直追不是同一手`);
    }
    t.eq(Rules.checkCommand(snap, snap.actors[1], cmd), '', `种子 ${seed}：指令合法`);
  }
  t.ok(Math.abs(sharpRounds / N - 0.3) < 0.07, `成数 0.3，${N} 回合里抢位了 ${sharpRounds} 回合`);
  // 不给随机流：回回抢位（规则对照和不带随机的测试都走这条）
  t.ok(same(EnemyAI.planAll(snap, null).e1, smart), '不给随机流时不掷，按抢位走');
  // 同样的随机状态，同样的结果
  t.ok(same(EnemyAI.planAll(snap, { ai: 12345 }).e1, EnemyAI.planAll(snap, { ai: 12345 }).e1), '同样的随机状态同样的指令');
});

test('档位：攻、守的倍率进了结算', (t) => {
  const mk = (atk, def) => {
    const me = CombatSetup.playerActor('W_SWORD', 100, 100, { techniques: [], qinggong: '', passives: [] });
    const f = CombatSetup.enemyActor('E_SWORD', 1);
    me.pos = [0, 0];
    f.pos = [0, 1.5];
    if (atk !== undefined) f.atk = atk;
    if (def !== undefined) f.def = def;
    const snap = CombatSetup.custom(10, [me, f]);
    const mine = Rules.command(1, 'player', MOVE_ATTACK, me.pos, 90);
    const his = Rules.command(1, 'e1', MOVE_ATTACK, f.pos, 270);
    const res = Rules.resolveRound(snap, mine, { e1: his }, {});
    const dmg = (src) => res.events.find((e) => e.t === 'DAMAGE' && e.source === src);
    return { toMe: dmg('e1'), toHim: dmg('player') };
  };
  const plain = mk();
  t.eq(plain.toMe.amount, 10, '没有档位：门徒打 10');
  t.eq(plain.toHim.amount, 14, '没有档位：剑打 14');
  const strong = mk(1.25, 0.8);
  t.eq(strong.toMe.amount, 13, '出手 ×1.25：10 → 12.5 → 进位成 13');
  t.eq(strong.toMe.atk_mult, 1.25, '事件里记着出手的倍率');
  t.eq(strong.toHim.amount, 12, '挨打 ×0.8：14 → 11.2 → 进位成 12');
  t.eq(strong.toHim.def_mult, 0.8, '事件里记着挨打的系数');
  // 防御叠在档位上
  const me = CombatSetup.playerActor('W_SWORD', 100, 100, { techniques: [], qinggong: '', passives: [] });
  const f = CombatSetup.enemyActor('E_SWORD', 1);
  me.pos = [0, 0];
  f.pos = [0, 1.5];
  f.def = 0.8;
  t.near(Rules.defenseMult(f, DEFEND, ''), 0.4, '防御 ×0.5 再乘守档 ×0.8');
  t.eq(Rules.damageAmount(14, 0, 1, 0.4), 6, '14 × 0.4 = 5.6 → 6');
});

test('读招：推演出来的是一组比例', (t) => {
  const me = CombatSetup.playerActor('W_SWORD', 100, 100, { techniques: ['T_SW_POINT'], qinggong: 'Q_WINDSTEP', passives: [] });
  const f = CombatSetup.enemyActor('M_SWORD', 1, 'hp_final');
  me.pos = [0, -2];
  f.pos = [0, 2];
  f.qi = 5;
  const snap = CombatSetup.custom(10, [me, f]);
  const table = Mind.table(snap, f, me, EnemyAI.plan(snap, f));
  t.ok(table.nA > 30 && table.nB > 30, `双方各有几十上百种走法（${table.nA} × ${table.nB}）`);
  t.ok(table.A.some((o) => o.kind === DEFEND) && table.A.some((o) => o.tid === 'T_SW_DASH'), '走法里有防御，也有气够得着的秘技');
  const mix = Mind.mix(table);
  let sum = 0;
  let used = 0;
  for (const p of mix) {
    t.ok(p >= 0, '比例不为负');
    sum += p;
    if (p >= 0.04) used++;
  }
  t.near(sum, 1, '比例加起来是 1', 1e-6);
  t.ok(used >= 2, `不是只出一手（占到 4% 以上的有 ${used} 手）`);
});

test('三档打法：一档比一档难对付（不偷看的自动玩家打掌门，各 4 场）', (t) => {
  const wins = (style, level) => {
    let n = 0;
    for (let seed = 1; seed <= 4; seed++) {
      if (duel({ weapon: ['W_SWORD', 'W_SPEAR', 'W_BOW'][seed % 3], foeId: 'M_SWORD', level, style, seed }).win) n++;
    }
    return n;
  };
  const c1 = wins('counter', 1);
  const c2 = wins('counter', 2);
  const d3 = wins('direct', 3);
  t.ok(c1 >= 3, `“专门针对直追”的玩家打第 1 档：该赢（${c1} / 4）`);
  t.ok(c2 <= 1, `同一个玩家打第 2 档：被反过来针对（${c2} / 4）`);
  t.ok(d3 <= 1, `直来直去的玩家打第 3 档：打不过（${d3} / 4）`);
});
