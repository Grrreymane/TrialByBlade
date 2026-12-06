// 一局在路线图上怎么走：出发、打、领东西、回到图上，一直到决战；中途存档再读回来结果一样。
import { test } from './kit.mjs';
import { Content } from '../src/core/content.js';
import { Rng } from '../src/core/rng.js';
import { RunLogic, ROUTE, PLANNING, REWARD, SHOP, END } from '../src/run/run_logic.js';
import { RouteMap } from '../src/run/route_map.js';
import { Bot } from './bot.js';

const kindAt = (run) => run.map.nodes[run.at]?.kind ?? '';

/** 沿着图往前走，直到到了某种节点的门口（它在可选里）；路上的仗交给自动玩家。返回那个节点的 id，走不到返回 ''。 */
function walkTo(run, kind) {
  let guard = 0;
  while (run.phase !== END && guard++ < 2000) {
    if (run.phase === PLANNING) RunLogic.submit(run, Bot.choose(run.combat.snapshot, run.combat.locked));
    else if (run.phase === ROUTE) {
      const options = RunLogic.routeOptions(run);
      const hit = options.find((id) => run.map.nodes[id].kind === kind);
      if (hit) return hit;
      // 往“还走得到那种节点”的方向走
      const toward = options.find((id) => [...RouteMap.reachable(run.map, [id])].some((n) => run.map.nodes[n].kind === kind));
      RunLogic.enterNode(run, toward ?? options[0]);
    } else Bot.handleNonCombat(run, {});
  }
  return '';
}

/** 找一个种子，它的图上有这种节点，并且走到了它的门口。 */
function runAt(kind, weapon = 'W_SWORD') {
  for (let seed = 1; seed <= 60; seed++) {
    const run = RunLogic.newRun(seed, weapon);
    const id = walkTo(run, kind);
    if (id) return { run, id, seed };
  }
  throw new Error(`60 个种子里都没走到 ${kind}`);
}

test('路线图上的一局：开局', (t) => {
  for (const seed of [1, 7, 1796176610123]) {
    const run = RunLogic.newRun(seed, 'W_SPEAR');
    t.same(run.map, RouteMap.generate(seed), `种子 ${seed} 的图`);
    t.eq(run.at, '', '开局还没在任何节点上');
    t.eq(run.phase, ROUTE, '开局在选路');
    t.same(RunLogic.routeOptions(run), run.map.layers[0], '开局能去的是最下面一层');
    // 生成图用的是第 3 条随机流，奖励和对手那两条原样没动
    t.eq(run.rng.reward, Rng.seedState(seed, 1), '奖励的随机流');
    t.eq(run.rng.ai, Rng.seedState(seed, 2), '对手的随机流');
    t.eq(RunLogic.stageCount(), Content.route().map.layers.length, '一局的站数');
    t.same(JSON.parse(JSON.stringify(run)), run, '整局能原样存成 JSON');
  }
});

test('路线图上的一局：不该走的走不了，走不了时什么都不变', (t) => {
  const run = RunLogic.newRun(3, 'W_SWORD');
  const before = structuredClone(run);
  const far = run.map.layers[2][0];
  t.ok(RunLogic.enterNode(run, far) !== '', '隔着两层的节点不能直接去');
  t.ok(RunLogic.enterNode(run, 'N01') !== '', '遭遇的名字不是图上的节点');
  t.ok(RunLogic.enterNode(run, '') !== '', '空的节点');
  t.same(run, before, '被拒之后局面没变');
  const first = run.map.layers[0][0];
  t.eq(RunLogic.enterNode(run, first), '', '第一层的节点能去');
  t.eq(run.phase, PLANNING, '第一站是一场战斗');
  t.eq(run.at, first, '记下了所在的节点');
  t.eq(run.node, run.map.nodes[first].enc, '打的是这个节点配的遭遇');
  t.same(RunLogic.routeOptions(run), [], '战斗中没有可选的路');
  const mid = structuredClone(run);
  t.ok(RunLogic.enterNode(run, run.map.nodes[first].next[0]) !== '', '战斗中不能出发');
  t.same(run, mid, '被拒之后局面没变');
});

test('路线图上的一局：预览', (t) => {
  const run = RunLogic.newRun(5, 'W_BOW');
  for (const id in run.map.nodes) {
    const n = run.map.nodes[id];
    const pv = RunLogic.nodePreview(run, id);
    t.eq(pv.node, id, `${id} 的预览记着节点`);
    t.eq(pv.kind, n.kind, `${id} 的预览记着种类`);
    t.ok(typeof pv.name === 'string' && pv.name.length > 0, `${id} 有名字`);
    if (RouteMap.isFight(n.kind)) {
      t.ok(pv.enemies.length > 0, `${id} 是战斗，该有对手`);
      t.eq(pv.id, n.enc, `${id} 预览的是它配的遭遇`);
    } else {
      t.eq(pv.enemies.length, 0, `${id} 不打架，不该有对手`);
      t.ok(pv.desc.length > 0, `${id} 有一句说明`);
    }
  }
  const trial = Object.values(run.map.nodes).find((n) => n.kind === 'trial');
  t.eq(RunLogic.nodePreview(run, trial.id).enemies[0].id, Content.route().master_same.W_BOW, '问艺掌门是同门那位');
  const fin = Object.values(run.map.nodes).find((n) => n.kind === 'final');
  t.eq(RunLogic.nodePreview(run, fin.id).enemies[0].id, Content.route().master_final.W_BOW, '决战掌门是克制的那位');
  t.eq(RunLogic.nodePreview(run, '9-9'), null, '不存在的节点');
});

test('路线图上的一局：歇脚、商铺、研习各是怎么回事', (t) => {
  const kinds = Content.route().map.kinds;
  {
    const { run, id } = runAt('rest');
    run.hp = 40;
    const stage = run.stage;
    t.eq(RunLogic.enterNode(run, id), '', '进歇脚');
    t.eq(run.phase, REWARD, '歇脚是一步“领”的');
    t.eq(RunLogic.currentStep(run).type, 'rest', '歇脚的步骤');
    t.same(run.spoils, {}, '不打架的节点没有战利品那一行');
    t.eq(RunLogic.act(run, { type: 'take' }), '', '歇下');
    t.eq(run.hp, 40 + kinds.rest.steps[0].heal, '体力按配置回');
    t.eq(run.phase, ROUTE, '歇完回到图上');
    t.eq(run.stage, stage + 1, '往上走了一层');
    t.same(RunLogic.routeOptions(run), run.map.nodes[id].next, '接下来能去的是它连着的那些');
  }
  {
    const { run, id } = runAt('rest');
    run.hp = 95;
    RunLogic.enterNode(run, id);
    RunLogic.act(run, { type: 'take' });
    t.eq(run.hp, 100, '体力不会超过上限');
  }
  {
    const { run, id } = runAt('shop');
    run.silver = 100;
    RunLogic.enterNode(run, id);
    t.eq(run.phase, SHOP, '商铺');
    const step = RunLogic.currentStep(run);
    t.eq(step.items.length, 3, '三样东西');
    const i = step.items.findIndex((x) => x.kind !== 'potion' && x.id !== '');
    if (i >= 0) {
      const item = step.items[i];
      t.eq(RunLogic.act(run, { type: 'buy', index: i }), '', '买一样');
      t.eq(run.silver, 100 - item.price, '扣了银两');
      t.ok([...run.learned.techniques, ...run.learned.passives].includes(item.id), '学会了');
      t.ok(RunLogic.act(run, { type: 'buy', index: i }) !== '', '同一样不能买两次');
    }
    t.eq(RunLogic.act(run, { type: 'leave' }), '', '离开');
    t.eq(run.phase, ROUTE, '离开后回到图上');
  }
  {
    const { run, id } = runAt('shop');
    run.silver = 0;
    RunLogic.enterNode(run, id);
    const before = structuredClone(run);
    t.ok(RunLogic.act(run, { type: 'buy', index: 2 }) !== '', '没钱买不了');
    t.same(run, before, '买不了时什么都不变');
  }
  {
    // 研习：有学会的秘技能升，就挑一招升一重
    const { run, id } = runAt('study');
    run.learned.techniques = ['T_SW_POINT', 'C_SALVE', 'T_SW_DASH+2'];
    run.loadout.techniques = ['T_SW_POINT', 'C_SALVE', 'T_SW_DASH+2'];
    RunLogic.enterNode(run, id);
    const step = RunLogic.currentStep(run);
    t.eq(step.type, 'upgrade', '研习是升重');
    t.same(step.options, ['T_SW_POINT+2', 'T_SW_DASH+3'], '学会的、能升的都在（金创药没有重数）');
    t.ok(RunLogic.act(run, { type: 'upgrade', id: 'C_SALVE+2' }) !== '', '不在候选里的不行');
    t.eq(RunLogic.act(run, { type: 'upgrade', id: 'T_SW_POINT+2' }), '', '升点雪刺');
    t.ok(run.learned.techniques.includes('T_SW_POINT+2'), '升成二重');
    t.eq(run.phase, ROUTE, '升完回到图上');
  }
  {
    // 研习：还没有能升的秘技，改成心法三选一
    const { run, id } = runAt('study');
    run.learned.techniques = ['C_SALVE'];
    const had = run.learned.passives.length;
    RunLogic.enterNode(run, id);
    const step = RunLogic.currentStep(run);
    t.eq(step.type, 'pick', '没得升就挑心法');
    t.eq(step.title, '研习', '页面上叫研习');
    t.eq(step.pool, 'passive', '挑的是心法');
    t.ok(step.options.length >= 1 && step.options.every((o) => !run.learned.passives.includes(o)), '候选都是没学过的');
    t.eq(RunLogic.act(run, { type: 'pick', id: step.options[0] }), '', '挑一样');
    t.eq(run.learned.passives.length, had + 1, '多了一门心法');
    t.eq(run.phase, ROUTE, '学完回到图上');
  }
});

test('路线图上的一局：三种兵器、四种走法各走到底', (t) => {
  let n = 0;
  for (const weapon of ['W_SWORD', 'W_SPEAR', 'W_BOW']) {
    for (const policy of ['left', 'right', 'fights', 'calm']) {
      const seed = 20 + n++;
      const run = RunLogic.newRun(seed, weapon);
      let guard = 0;
      let fights = 0;
      while (run.phase !== END && guard++ < 3000) {
        if (run.phase !== ROUTE) t.eq(run.map.nodes[run.at].layer, run.stage, `种子 ${seed}：在节点里时，层数对得上`);
        if (run.phase === PLANNING) {
          const res = RunLogic.submit(run, Bot.choose(run.combat.snapshot, run.combat.locked));
          if (!t.ok(res.ok, `种子 ${seed}：指令被拒 ${res.error}`)) break;
        } else if (run.phase === ROUTE) {
          const options = RunLogic.routeOptions(run);
          t.ok(options.length >= 1, `种子 ${seed}：第 ${run.stage} 层没有路可走`);
          const pick = Bot.pickNode(run, options, policy);
          const hp = run.hp;
          t.eq(RunLogic.enterNode(run, pick), '', `种子 ${seed}：出发去 ${pick}`);
          if (RouteMap.isFight(kindAt(run))) {
            fights++;
            t.eq(run.phase, PLANNING, `种子 ${seed}：${pick} 该开打`);
            t.eq(run.combat.snapshot.actors.find((a) => a.id === 'player').hp, hp, `种子 ${seed}：带着现在的体力进场`);
          } else t.ok([REWARD, SHOP].includes(run.phase), `种子 ${seed}：${pick} 该是领东西`);
        } else {
          const err = Bot.handleNonCombat(run, { policy });
          if (!t.eq(err, '', `种子 ${seed}：路上的一步`)) break;
        }
        t.ok(run.hp <= run.max_hp && run.silver >= 0, `种子 ${seed}：体力 ${run.hp}、银两 ${run.silver}`);
      }
      t.eq(run.phase, END, `种子 ${seed}（${weapon} ${policy}）走到了结局`);
      // 走过的路是连着的
      for (let i = 1; i < run.path.length; i++) t.ok(run.map.nodes[run.path[i - 1]].next.includes(run.path[i]), `种子 ${seed}：${run.path[i - 1]} → ${run.path[i]} 没有线`);
      t.ok(run.map.layers[0].includes(run.path[0]), `种子 ${seed}：从最下面一层出发`);
      const fought = run.path.filter((id) => RouteMap.isFight(run.map.nodes[id].kind)).length;
      t.eq(fought, fights, `种子 ${seed}：进过的战斗数`);
      if (run.result.outcome === 'VICTORY') {
        t.eq(run.path.length, run.map.layers.length, `种子 ${seed}：通关走满了每一层`);
        t.eq(kindAt(run), 'final', `种子 ${seed}：最后一站是决战`);
        t.eq(run.result.battles_won, fought, `种子 ${seed}：胜场数`);
        const b = Content.route().map.battles_per_path;
        t.ok(fought >= b[0] && fought <= b[1], `种子 ${seed}：一共打了 ${fought} 场`);
      } else {
        t.eq(run.result.outcome, 'DEFEAT', `种子 ${seed}：没通关就是落败`);
        t.eq(run.result.battles_won, fought - 1, `种子 ${seed}：败在最后进的那一场`);
      }
    }
  }
});

test('路线图上的一局：中途存档再读回来，后面一模一样', (t) => {
  for (const [seed, weapon, policy] of [[31, 'W_SWORD', 'fights'], [32, 'W_SPEAR', 'calm'], [33, 'W_BOW', 'right']]) {
    const whole = Bot.playRun(seed, weapon, { policy }).run;
    // 另起一局，每走 7 步就存成 JSON 再读回来接着走
    let run = RunLogic.newRun(seed, weapon);
    let steps = 0;
    while (run.phase !== END && steps < 3000) {
      if (run.phase === PLANNING) RunLogic.submit(run, Bot.choose(run.combat.snapshot, run.combat.locked));
      else Bot.handleNonCombat(run, { policy });
      if (++steps % 7 === 0) run = JSON.parse(JSON.stringify(run));
    }
    t.same(run.result, whole.result, `种子 ${seed}：结局`);
    t.same(run.path, whole.path, `种子 ${seed}：走过的路`);
    t.same(run.rng, whole.rng, `种子 ${seed}：随机流`);
  }
});
