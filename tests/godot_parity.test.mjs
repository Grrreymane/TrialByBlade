// 和 Godot 版（v0.2.0）的对照。fixtures 里的两份文件是 Godot 版自己生成的“输入 + 输出”：
//   godot_traces.json  自动玩家打的 36 整局，逐回合、逐步记录（tests/dump_traces.gd）
//   godot_fuzz.json    随机的几何用例和 3000 个随机战斗场景（tests/dump_fuzz.gd）
// 网页版拿同样的输入算一遍，结果必须一致。
import { readFileSync } from 'node:fs';
import { test } from './kit.mjs';
import { Geom } from '../src/core/geom.js';
import { Rules } from '../src/core/rules.js';
import { EnemyAI } from '../src/ai/enemy_ai.js';
import { RunLogic, PLANNING, END } from '../src/run/run_logic.js';
import { Bot } from './bot.js';
import { Content } from '../src/core/content.js';
import { DATA } from '../src/data.js';

const load = (name) => JSON.parse(readFileSync(new URL('./fixtures/' + name, import.meta.url), 'utf8'));

// 对照用的是冻结在 fixtures/data_v020/ 里的那份数据（Godot v0.2.0 当时的数值和敌人）。
// 现在 data/ 里的敌人换了打法、分了档，和 Godot 版对不上了；规则本身“没配新东西时和 0.2.0 一模一样”，靠这份旧数据继续盯着。
const FROZEN = Object.fromEntries(['config', 'weapons', 'techniques', 'passives', 'enemies', 'encounters', 'route'].map((f) => [f, load(`data_v020/${f}.json`)]));
const withFrozen = (fn) => (t) => {
  if (!Content.load(FROZEN)) throw new Error('冻结的数据没通过校验：' + Content.errors.join('；'));
  try {
    fn(t);
  } finally {
    Content.load(DATA);
  }
};
const digest = (run) => {
  const d = structuredClone(run);
  delete d.replay;
  if (d.combat) delete d.combat.log;
  return d;
};

test('对照·整局逐回合重放（36 局）', withFrozen((t) => {
  const traces = load('godot_traces.json');
  let rounds = 0;
  for (const tr of traces.runs) {
    const tag = `种子 ${tr.seed} ${tr.weapon} ${tr.branches['2']}${tr.branches['4']}`;
    const run = RunLogic.newRun(tr.seed, tr.weapon);
    if (!t.same(digest(run), tr.start, `${tag} 开局`)) continue;
    let bad = false;
    for (let i = 0; i < tr.steps.length && !bad; i++) {
      const s = tr.steps[i];
      const at = `${tag} 第 ${i + 1} 步`;
      if (s.kind === 'round') {
        rounds++;
        bad ||= !t.eq(run.phase, PLANNING, `${at} 应在战斗中`);
        if (bad) break;
        bad ||= !t.same(run.combat.snapshot, s.snapshot, `${at} 回合开始的快照`);
        bad ||= !t.same(run.combat.locked, s.locked, `${at} 敌方锁定的指令`);
        bad ||= !t.same(Bot.choose(run.combat.snapshot, run.combat.locked), s.player, `${at} 自动玩家选的指令`);
        const res = RunLogic.submit(run, s.player);
        bad ||= !t.eq(res.ok, s.ok, `${at} 提交是否被接受`);
        bad ||= !t.same(res.events, s.events, `${at} 事件`);
        bad ||= !t.eq(res.outcome, s.outcome, `${at} 胜负`);
        bad ||= !t.same(res.state, s.state, `${at} 结算后的状态`);
      } else {
        bad ||= !t.eq(run.phase, s.phase, `${at} 阶段`);
        bad ||= !t.same(RunLogic.currentStep(run), s.step, `${at} 当前步骤`);
        const err = Bot.handleNonCombat(run, tr.branches);
        bad ||= !t.eq(err, s.error, `${at} 操作结果`);
      }
      bad ||= !t.same(digest(run), s.after, `${at} 之后的整局状态`);
    }
    if (!bad) {
      t.eq(run.phase, END, `${tag} 打到结算`);
      t.same(run.result, tr.result, `${tag} 结算数据`);
    }
  }
  t.ok(rounds > 1000, `重放的回合数应当上千（实际 ${rounds}）`);
}));

test('对照·几何（随机用例）', withFrozen((t) => {
  const g = load('godot_fuzz.json').geom;
  for (const c of g.sector) {
    t.near(Geom.distToSector(c.p, c.o, c.f, c.min, c.max, c.a), c.d, `点到扇形的距离 ${JSON.stringify(c)}`, 1e-9);
    t.eq(Geom.circleHitsSector(c.p, 0.25, c.o, c.f, c.min, c.max, c.a), c.hit, `是否命中 ${JSON.stringify(c)}`);
  }
  for (const c of g.clamp) {
    t.same(Geom.clampMove(c.s, c.t, c.m, c.r, 0.25), c.out, `收进移动范围 ${JSON.stringify(c)}`);
    t.eq(Geom.insideArena(c.t, c.r, 0.25), c.inside, `是否在场内 ${JSON.stringify(c)}`);
  }
  for (const c of g.segment) {
    t.eq(Geom.pathBlocked(c.a, c.b, [c.ob], 0.25), c.path, `路径是否被挡 ${JSON.stringify(c)}`);
    t.eq(Geom.sightBlocked(c.a, c.b, [c.ob]), c.sight, `视线是否被挡 ${JSON.stringify(c)}`);
  }
  for (const c of g.facing) {
    t.eq(Geom.facingTo(c.a, c.b, 77), c.to, `朝向 ${JSON.stringify(c)}`);
    t.eq(Geom.quantizeDeg(c.raw), c.qd, `角度取整 ${c.raw}`);
    t.near(Geom.quantize(c.x), c.qx, `位置取整 ${c.x}`, 1e-12);
  }
}));

test('对照·指令校验、敌方决策、回合结算（3000 个随机场景）', withFrozen((t) => {
  const cases = load('godot_fuzz.json').rules;
  cases.forEach((c, i) => {
    const at = `场景 ${i}`;
    const me = Rules.playerOf(c.snapshot);
    const before = JSON.stringify(c.snapshot);
    t.same(EnemyAI.planAll(c.snapshot), c.locked, `${at} 敌方决策`);
    t.eq(Rules.checkCommand(c.snapshot, me, c.player), c.reason, `${at} 指令校验`);
    t.eq(Rules.isRecovering(me), c.recovering, `${at} 是否整弦`);
    const res = Rules.resolveRound(c.snapshot, c.player, c.used, {});
    t.eq(res.ok, c.ok, `${at} 是否结算`);
    t.eq(res.error, c.error, `${at} 拒绝原因`);
    t.same(res.events, c.events, `${at} 事件`);
    t.same(res.state, c.state, `${at} 结算后的状态`);
    t.eq(res.outcome, c.outcome, `${at} 胜负`);
    t.eq(JSON.stringify(c.snapshot), before, `${at} 结算不改动传入的快照`);
    t.eq(Rules.nextRound(res.state).round, c.next_round, `${at} 下一回合的序号`);
    for (const f of Rules.living(c.snapshot, 1)) {
      for (const tid of f.techniques) t.eq(EnemyAI.covers(c.snapshot, f, tid, me), c.covers[`${f.id}:${tid}`], `${at} ${f.id} 的 ${tid} 够不够得着`);
      t.eq(EnemyAI.categoryOf(c.snapshot, f, c.locked[f.id]), c.category[f.id], `${at} ${f.id} 的意图类别`);
    }
  });
}));
