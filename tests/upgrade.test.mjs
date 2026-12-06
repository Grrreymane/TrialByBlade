// 秘技的重数（二重、三重分支）和「看破」：派生出来的数值、校验、一回合里怎么结算。
import { test } from './kit.mjs';
import { DATA } from '../src/data.js';
import { Content } from '../src/core/content.js';
import { Rules, MOVE_ATTACK, DEFEND, TECHNIQUE } from '../src/core/rules.js';
import { CombatSetup } from '../src/core/combat_setup.js';
import { RunLogic, ROUTE, REWARD, SHOP } from '../src/run/run_logic.js';
import { Mind } from '../src/ai/mind.js';
import { Geom } from '../src/core/geom.js';
import { Rng } from '../src/core/rng.js';

function scene({ techs = [], foe = 'E_SWORD', foePos = [0, 2], foeFacing = 270, foeHp = 0, qi = 8, hp = 100 } = {}) {
  const me = CombatSetup.playerActor('W_SWORD', hp, 100, { techniques: techs, qinggong: 'Q_WINDSTEP', passives: [] });
  const f = CombatSetup.enemyActor(foe, 1, 'hp_trial');
  me.pos = [0, 0];
  me.facing = 90;
  me.qi = qi;
  f.pos = foePos;
  f.facing = foeFacing;
  f.qi = 2;
  if (foeHp) f.hp = f.max_hp = foeHp;
  return CombatSetup.custom(10, [me, f]);
}
const me = (s) => Rules.playerOf(s);
const foe = (s) => s.actors.find((a) => a.team === 1);
const swing = (s, id, dest, facing) => Rules.command(s.round, id, MOVE_ATTACK, dest, facing);
const cast = (s, tid, facing = 90) => Rules.command(s.round, 'player', TECHNIQUE, me(s).pos, facing, tid);
const stay = (s, a) => Rules.defendCommand(s, a);
const step = (s, pc, ec) => {
  const r = Rules.resolveRound(s, pc, { e1: ec }, {});
  if (!r.ok) throw new Error('指令被拒：' + r.error);
  return r;
};
const hits = (r, target) => r.events.filter((e) => e.t === 'DAMAGE' && e.target === target);
const dmg = (r, target) => hits(r, target).reduce((n, e) => n + e.amount, 0);
const after = (r, id) => r.state.actors.find((a) => a.id === id);

test('重数：二重、三重从一重派生，id 和名字都认得', (t) => {
  const withUp = Object.keys(Content.techniques()).filter((id) => Content.technique(id).upgrades);
  t.ok(withUp.length >= 20, `有重数的秘技 ${withUp.length} 张`);
  for (const id of withUp) {
    const [two] = Content.nextLevels(id);
    t.eq(two, `${id}+2`, `${id} 的下一重是二重`);
    t.ok(Content.isTechnique(two), `${two} 是秘技`);
    t.eq(Content.baseOf(two), id, '二重的一重是它自己');
    t.eq(Content.levelOf(two), 2, '二重');
    t.eq(Content.nameOf(two), Content.technique(id).name, '二重不改名');
    const three = Content.nextLevels(two);
    t.same(three, [`${id}+3A`, `${id}+3B`], `${id} 二重之后是三重两条路`);
    for (const b of three) {
      t.ok(Content.isTechnique(b), `${b} 是秘技`);
      t.eq(Content.levelOf(b), 3, '三重');
      t.eq(Content.baseOf(b), id, '三重的一重');
      t.ok(Content.nameOf(b) !== Content.technique(id).name, `${b} 有自己的名字：${Content.nameOf(b)}`);
      t.same(Content.nextLevels(b), [], '三重到顶');
      t.ok(!('upgrades' in Content.technique(b)), '派生出来的不再带 upgrades');
      t.eq(Content.technique(b).weapon, Content.technique(id).weapon, '兵器不变');
    }
  }
  // 认不得的写法
  for (const bad of ['T_SW_POINT+3', 'T_SW_POINT+4', 'T_SW_POINT+3C', 'T_SW_POINT+', 'NOPE+2', 'C_SALVE+2', 'Q_WINDSTEP+2']) {
    t.ok(!Content.isTechnique(bad), `${bad} 不是秘技`);
  }
  t.same(Content.nextLevels('C_SALVE'), [], '金创药没有重数');
  t.same(Content.nextLevels('Q_WINDSTEP'), [], '轻功没有重数');
  // 派生是在一重上改：数值类相加，状态按键相加
  t.eq(Content.technique('T_SW_POINT+2').attack.damage, Content.technique('T_SW_POINT').attack.damage + 4, '点雪刺二重伤害 +4');
  t.eq(Content.technique('T_SW_POINT+3A').hits, 2, '梅花刺刺两下');
  t.eq(Content.technique('T_SW_POINT+3B').pierce, true, '透骨刺破防');
  t.eq(Content.technique('C_TAUNT+2').inflict.silence, Content.technique('C_TAUNT').inflict.silence + 1, '锁脉手二重多封一回合');
  t.eq(Content.technique('C_SHADOW+2').cost, Content.technique('C_SHADOW').cost - 1, '封穴指二重少一点气');
  t.ok(!('hits' in Content.technique('T_SW_POINT')), '一重没被改动（派生用的是拷贝）');
});

test('重数：数据写错了，校验会拦下', (t) => {
  const broken = (fn) => {
    const d = structuredClone(DATA);
    fn(d.techniques);
    const ok = Content.load(d);
    const errs = Content.errors.slice();
    return { ok, errs };
  };
  try {
    let r = broken((T) => { T.T_SW_POINT.upgrades['2'].speed = 3; });
    t.ok(!r.ok && r.errs.some((e) => e.includes('speed')), '认不得的改动');
    r = broken((T) => { delete T.T_SW_POINT.upgrades['3'].B; });
    t.ok(!r.ok && r.errs.some((e) => e.includes('3.B')), '缺一条三重');
    r = broken((T) => { delete T.T_SW_POINT.upgrades['3'].A.name; });
    t.ok(!r.ok && r.errs.some((e) => e.includes('名字')), '三重没名字');
    r = broken((T) => { T.T_SW_POINT.upgrades['3'].A.name = T.T_SW_POINT.name; });
    t.ok(!r.ok && r.errs.some((e) => e.includes('重名')), '三重和一重重名');
    r = broken((T) => { T.T_SW_POINT.upgrades['2'].cost = -5; });
    t.ok(!r.ok && r.errs.some((e) => e.includes('气耗')), '气耗减到 0 以下');
    r = broken((T) => { T.C_POWER.upgrades['2'].damage = 5; });
    t.ok(!r.ok && r.errs.some((e) => e.includes('不出手')), '不出手的招改不了伤害');
    r = broken((T) => { T.T_SW_POINT.upgrades['3'].A.hits = 9; });
    t.ok(!r.ok && r.errs.some((e) => e.includes('hits')), 'hits 太多');
    r = broken((T) => { T.C_POWER.upgrades['2'].buff = { fly: 1 }; });
    t.ok(!r.ok && r.errs.some((e) => e.includes('buff')), '认不得的强化');
  } finally {
    t.ok(Content.load(DATA), '换回正常数据');
  }
});

test('看破：平砍打中在躲的、背对你的、正在运功的，伤害加成', (t) => {
  const k = Content.config().combat.crit;
  const base = Content.weapon('W_SWORD').damage;
  const up = (v) => Math.ceil(v - 1e-9);
  // 冲着你来的，走进你的扇面挨了打：不算看破
  let s = scene({ foePos: [0, 3] });
  let r = step(s, swing(s, 'player', [0, 0], 90), swing(s, 'e1', [0, 1.6], 270));
  let ev = hits(r, 'e1');
  t.eq(ev.length, 1, '打中一下');
  t.ok(!ev[0].crit, '冲着你来的不算');
  t.ok(hits(r, 'player').every((e) => !e.crit), '站着不动、正面对着的人挨打也不算');
  // 截击：他往后退，你算准了落点
  s = scene({ foePos: [0, 1] });
  r = step(s, swing(s, 'player', [0, 0], 90), swing(s, 'e1', [0, 1.9], 270));
  ev = hits(r, 'e1');
  t.eq(ev[0]?.crit, 'intercept', '后退被打中记成截击');
  t.eq(ev[0]?.amount, up(base * k.mult), '伤害 ×' + k.mult);
  // 截击：他往旁边闪（偏开 60° 以上）
  s = scene({ foePos: [-1, 1.6] });
  r = step(s, swing(s, 'player', [0, 0], 90), swing(s, 'e1', [0.2, 1.9], 270));
  t.eq(hits(r, 'e1')[0]?.crit, 'intercept', '往旁边闪被打中记成截击');
  // 挪得不够远，不算
  s = scene({ foePos: [0, 1.4] });
  r = step(s, swing(s, 'player', [0, 0], 90), swing(s, 'e1', [0, 1.4 + k.min_move - 0.1], 270));
  t.ok(hits(r, 'e1').length === 1 && !hits(r, 'e1')[0].crit, `挪了不到 ${k.min_move} 米不算`);
  // 背击：他原地防御，但背对着你
  s = scene({ foePos: [0, 1.5], foeFacing: 90 });
  r = step(s, swing(s, 'player', [0, 0], 90), stay(s, foe(s)));
  ev = hits(r, 'e1');
  t.eq(ev[0]?.crit, 'behind', '背对着你的记成背击');
  t.eq(ev[0]?.amount, up(base * k.mult * Content.config().combat.defend_damage_mult), '背击也照样吃防御减半');
  // 侧身（90°）不算背后
  s = scene({ foePos: [0, 1.5], foeFacing: 0 });
  r = step(s, swing(s, 'player', [0, 0], 90), stay(s, foe(s)));
  t.ok(!hits(r, 'e1')[0]?.crit, '侧身对着你不算背击');
  // 打断：你在运功（开山劲），他走过来平砍
  s = scene({ techs: ['C_POWER'], foePos: [0, 1.5] });
  r = step(s, cast(s, 'C_POWER'), swing(s, 'e1', [0, 1.5], 270));
  ev = hits(r, 'player');
  t.eq(ev[0]?.crit, 'interrupt', '运功时挨打记成打断（对手也一样）');
  t.eq(ev[0]?.amount, up(Content.enemy('E_SWORD').damage * k.mult), '打断 ×' + k.mult);
  // 秘技打人从不算看破（秘技本来就有先手）
  s = scene({ techs: ['T_SW_POINT'], foePos: [0, 2.2] });
  r = step(s, cast(s, 'T_SW_POINT'), swing(s, 'e1', [0.8, 2.2], 270));
  t.ok(hits(r, 'e1').length === 1 && !hits(r, 'e1')[0].crit, '秘技先手打在他原来站的地方，不算看破');
  // 你往后退，对手的平砍追上了你：一样算截击
  s = scene({ foePos: [0, 2.5] });
  r = step(s, swing(s, 'player', [0, -0.8], 90), swing(s, 'e1', [0, 1.2], 270));
  t.ok(hits(r, 'player').some((e) => e.crit === 'intercept'), '对手对你也一样');
});

test('重数：连击、破防、打中回气、放了回气、带状态的伤人招', (t) => {
  const cfg = Content.config().combat;
  // 梅花刺：两下，每一下单独算
  let s = scene({ techs: ['T_SW_POINT+3A'] });
  let r = step(s, cast(s, 'T_SW_POINT+3A'), stay(s, foe(s)));
  let ev = hits(r, 'e1');
  t.eq(ev.length, 2, '梅花刺打两下');
  t.same(ev.map((e) => e.hit_index), [0, 1], '记了是第几下');
  const one = Content.technique('T_SW_POINT+3A').attack.damage;
  t.eq(ev[0].amount, Math.ceil(one * cfg.defend_damage_mult - 1e-9), '每一下都吃防御减半');
  // 透骨刺：对手防御也不减半
  s = scene({ techs: ['T_SW_POINT+3B', 'T_SW_POINT+2'] });
  r = step(s, cast(s, 'T_SW_POINT+3B'), stay(s, foe(s)));
  t.eq(dmg(r, 'e1'), Content.technique('T_SW_POINT+3B').attack.damage, '破防：打满');
  t.ok(hits(r, 'e1')[0].pierce, '记成破防');
  s = scene({ techs: ['T_SW_POINT+2'] });
  r = step(s, cast(s, 'T_SW_POINT+2'), stay(s, foe(s)));
  t.eq(dmg(r, 'e1'), Math.ceil(Content.technique('T_SW_POINT+2').attack.damage * cfg.defend_damage_mult - 1e-9), '不破防的照样减半');
  t.ok(!hits(r, 'e1')[0].pierce, '不记破防');
  // 断水斩：打中回 2 点气；打空不回
  const dash = Content.technique('T_SW_DASH+3B');
  s = scene({ techs: ['T_SW_DASH+3B'], foePos: [0, 1.5] });
  r = step(s, cast(s, 'T_SW_DASH+3B'), stay(s, foe(s)));
  t.eq(after(r, 'player').qi, 8 - dash.cost + cfg.qi_gain_technique + dash.qi_on_hit, '打中：回气');
  s = scene({ techs: ['T_SW_DASH+3B'], foePos: [0, 5] });
  r = step(s, cast(s, 'T_SW_DASH+3B'), stay(s, foe(s)));
  t.eq(after(r, 'player').qi, 8 - dash.cost + cfg.qi_gain_technique, '打空：不回');
  // 蝉蜕归元：放了就回气
  const ev2 = Content.technique('C_EVADE+3B');
  s = scene({ techs: ['C_EVADE+3B'], qi: 4 });
  r = step(s, cast(s, 'C_EVADE+3B'), stay(s, foe(s)));
  t.eq(after(r, 'player').qi, 4 - ev2.cost + cfg.qi_gain_technique + ev2.qi_gain, '放了就回气');
  // 惊鸿斩：伤人的同时定身
  s = scene({ techs: ['T_SW_DASH+3A'], foePos: [0, 1.5] });
  r = step(s, cast(s, 'T_SW_DASH+3A'), stay(s, foe(s)));
  t.ok(dmg(r, 'e1') > 0, '惊鸿斩伤人');
  t.eq(Rules.statusOf(after(r, 'e1'), 'root'), 1, '也定身');
  // 先手：连击两下加起来能打倒，对手就出不了手
  s = scene({ techs: ['T_SW_POINT+3A'], foeHp: 20 });
  r = step(s, cast(s, 'T_SW_POINT+3A'), swing(s, 'e1', [0, 1], 270));
  t.ok(r.events.some((e) => e.t === 'DOWN' && e.actor === 'e1'), '两下打倒');
  t.eq(dmg(r, 'player'), 0, '被先手打倒的出不了手');
  // 反手剑：出剑的同时少挨，够得着的打过来就还一剑
  s = scene({ techs: ['T_SW_GUARD+3B'], foePos: [0, 1.5] });
  r = step(s, cast(s, 'T_SW_GUARD+3B'), swing(s, 'e1', [0, 1.5], 270));
  t.ok(r.events.some((e) => e.t === 'DAMAGE' && e.target === 'e1' && e.counter), '还了一剑');
  t.eq(dmg(r, 'player'), Math.ceil(Content.enemy('E_SWORD').damage * Content.technique('T_SW_GUARD+3B').damage_taken_mult - 1e-9), '少挨四成');
});

test('重数：一局里三选一出升重，挑中就换上；三重先二选一', (t) => {
  const fresh = () => {
    const run = RunLogic.newRun(5, 'W_SWORD');
    run.learned.techniques = ['T_SW_POINT', 'C_SALVE', 'T_SW_DASH'];
    run.loadout.techniques = ['T_SW_POINT', 'C_SALVE', ''];
    return run;
  };
  let run = fresh();
  // 三选一：保证有一张升重，先从带在身上的里挑；金创药没有重数；学过的一重不会再出
  for (let i = 0; i < 40; i++) {
    const st = RunLogic.makeStep(run, { type: 'pick', pool: 'technique', count: 3 });
    t.eq(st.options.length, 3, '三选一');
    t.ok(st.options.includes('T_SW_POINT+2'), `第 ${i} 次：带在身上的点雪刺出了二重（${st.options}）`);
    t.ok(!st.options.some((id) => id.startsWith('C_SALVE')), '金创药不会出');
    t.ok(!st.options.some((id) => ['T_SW_POINT', 'T_SW_DASH'].includes(id)), '学过的一重不会再出');
    t.eq(new Set(st.options).size, 3, '不重复');
    const firstUp = st.options.findIndex((id) => id.includes('+'));
    t.ok(st.options.slice(firstUp).every((id) => id.includes('+')), '新学的在前、升重的在后');
  }
  // 挑二重：学会的和栏位里的一起换掉
  run.steps = [{ type: 'pick', pool: 'technique', options: ['T_SW_POINT+2', 'C_PIN', 'T_SW_DASH+2'] }, { type: 'rest', heal: 0, name: 'x' }];
  run.phase = REWARD;
  t.eq(RunLogic.act(run, { type: 'pick', id: 'T_SW_POINT+2' }), '', '挑二重');
  t.same(run.learned.techniques, ['T_SW_POINT+2', 'C_SALVE', 'T_SW_DASH'], '学会的换成二重');
  t.same(run.loadout.techniques, ['T_SW_POINT+2', 'C_SALVE', ''], '栏位里也换了');
  t.same(RunLogic.unlearned(run, 'technique').filter((id) => id.startsWith('T_SW_POINT')), [], '升了重的不算没学过');
  // 没带在身上的那招升重：只换学会的
  run.steps = [{ type: 'pick', pool: 'technique', options: ['T_SW_DASH+2'] }, { type: 'rest', heal: 0, name: 'x' }];
  t.eq(RunLogic.act(run, { type: 'pick', id: 'T_SW_DASH+2' }), '', '升没带的那招');
  t.ok(run.learned.techniques.includes('T_SW_DASH+2') && !run.loadout.techniques.includes('T_SW_DASH+2'), '没带的不会自己装上');
  // 下一次就出三重的候选
  const st = RunLogic.makeStep(run, { type: 'pick', pool: 'technique', count: 3 });
  t.ok(st.options.includes('T_SW_POINT+3'), '二重之后出“升三重”');
  t.ok(RunLogic.isBranchOffer('T_SW_POINT+3') && !RunLogic.isBranchOffer('T_SW_POINT+2'), '认得出哪个是三重的候选');
  // 挑三重：先插一步二选一
  run.steps = [{ type: 'pick', pool: 'technique', options: ['T_SW_POINT+3', 'C_PIN', 'C_WALL'] }];
  run.phase = REWARD;
  t.eq(RunLogic.act(run, { type: 'pick', id: 'T_SW_POINT+3' }), '', '挑三重');
  t.eq(run.phase, REWARD, '还在领东西');
  t.eq(RunLogic.currentStep(run).type, 'branch', '下一步是二选一');
  t.same(RunLogic.currentStep(run).options, ['T_SW_POINT+3A', 'T_SW_POINT+3B'], '两条路');
  t.ok(run.learned.techniques.includes('T_SW_POINT+2'), '选之前还是二重');
  t.same(JSON.parse(JSON.stringify(run)), run, '停在二选一时能原样存档');
  const before = structuredClone(run);
  t.ok(RunLogic.act(run, { type: 'branch', id: 'T_SW_DASH+3A' }) !== '', '不是这一招的路，不行');
  t.ok(RunLogic.act(run, { type: 'pick', id: 'T_SW_POINT+3A' }) !== '', '二选一不收 pick');
  t.same(run, before, '被拒之后什么都没变');
  t.eq(RunLogic.act(run, { type: 'branch', id: 'T_SW_POINT+3B' }), '', '选透骨刺');
  t.same(run.learned.techniques, ['T_SW_POINT+3B', 'C_SALVE', 'T_SW_DASH+2'], '学会的换成三重');
  t.same(run.loadout.techniques, ['T_SW_POINT+3B', 'C_SALVE', ''], '栏位里也换了');
  t.eq(run.phase, ROUTE, '选完回到图上');
  for (let i = 0; i < 20; i++) {
    const s2 = RunLogic.makeStep(run, { type: 'pick', pool: 'technique', count: 3 });
    t.ok(!s2.options.some((id) => id.startsWith('T_SW_POINT')), '三重到顶，不会再出');
  }
  // 商铺里买到“升三重”：先二选一，选完回到店里
  run = fresh();
  run.learned.techniques[0] = 'T_SW_POINT+2';
  run.loadout.techniques[0] = 'T_SW_POINT+2';
  run.silver = 500;
  run.steps = [{ type: 'shop', items: [{ kind: 'technique', id: 'T_SW_POINT+3', price: 50, bought: false }, { kind: 'potion', id: '', heal: 10, price: 10, bought: false }] }];
  run.phase = SHOP;
  t.eq(RunLogic.act(run, { type: 'buy', index: 0 }), '', '买');
  t.eq(run.phase, REWARD, '先去二选一');
  t.eq(RunLogic.act(run, { type: 'branch', id: 'T_SW_POINT+3A' }), '', '选梅花刺');
  t.eq(run.phase, SHOP, '回到店里');
  t.ok(run.steps[0].items[0].bought, '那件记成买过了');
  t.eq(run.silver, 450, '扣了钱');
  // 什么都学满了：没得挑就养伤
  run = fresh();
  const all = Content.learnableTechniqueIds('W_SWORD');
  run.learned.techniques = all.map((id) => (Content.nextLevels(id).length ? `${id}+3A` : id));
  t.same(RunLogic.upgradeOffers(run), [], '没有能升的');
  t.eq(RunLogic.makeStep(run, { type: 'pick', pool: 'technique', count: 3 }).type, 'fallback', '没得挑就养伤');
});

test('看破：对手估分时的判断和规则里的一样', (t) => {
  let s = Rng.seedState(77, 9);
  const rnd = () => {
    const r = Rng.next(s);
    s = r[1];
    return r[0] / 2147483646;
  };
  const kinds = [MOVE_ATTACK, DEFEND, TECHNIQUE];
  const techs = ['', 'C_POWER', 'C_SALVE', 'T_BOW_FOCUS', 'T_SW_POINT', 'C_COUNTER', 'C_PIN'];
  let n = 0;
  let crits = 0;
  for (let i = 0; i < 3000; i++) {
    const pt = () => Geom.quantizePos([rnd() * 8 - 4, rnd() * 8 - 4]);
    const aFrom = pt();
    const aDest = rnd() < 0.5 ? aFrom : pt();
    const bFrom = pt();
    const bDest = rnd() < 0.4 ? bFrom : Geom.quantizePos([bFrom[0] + rnd() * 1.6 - 0.8, bFrom[1] + rnd() * 1.6 - 0.8]);
    const bFacing = Math.floor(rnd() * 24) * 15;
    const aKind = kinds[Math.floor(rnd() * kinds.length)];
    const bTid = techs[Math.floor(rnd() * techs.length)];
    const bKind = bTid ? TECHNIQUE : rnd() < 0.5 ? MOVE_ATTACK : DEFEND;
    const tech = bTid ? Content.technique(bTid) : {};
    const want = Rules.critOf(aKind, aFrom, aDest, bFrom, bDest, bFacing, tech) !== '';
    const got = Mind.critOnForTest(
      { kind: aKind, dest: aDest, disp: Geom.dist(aFrom, aDest), facing: 0, x: {} }, aFrom,
      { kind: bKind, dest: bDest, disp: Geom.dist(bFrom, bDest), facing: bFacing, x: { channel: ['BUFF', 'HEAL', 'FOCUS'].includes(tech.effect ?? '') } }, bFrom,
    );
    if (want) crits++;
    if (want !== got) n++;
  }
  t.eq(n, 0, '3000 个随机局面里，对手估的和规则算的不一样的个数');
  t.ok(crits > 300 && crits < 2700, `随机局面里看破的有 ${crits} 个（两种都覆盖到了）`);
});
