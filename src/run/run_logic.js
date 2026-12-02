// 单局流程：路线、战斗推进、奖励、商店、研习、装备。照搬 run_logic.gd。
// 全部是作用在 run 对象上的纯逻辑；存档与界面由外层负责。
// 每个公开操作都是一次完整提交：要么整体生效，要么返回错误且不改动状态。
//
// 路线有两种：
//   路线图（data/route.json 里有 map）：开局按种子生成一张图存在 run.map，玩家沿着线一层层选节点；
//     节点可能是一场战斗，也可能是歇脚、商铺、研习。run.at 是眼下所在（或刚走完）的节点，run.path 记走过的节点。
//   固定六站（只有 stages）：Godot v0.2.0 的走法，现在只有对照测试用的那份旧数据这么走，逻辑一行没动。
import { Content } from '../core/content.js';
import { Rng } from '../core/rng.js';
import { Rules, CONTINUE, VICTORY, DEFEAT } from '../core/rules.js';
import { CombatSetup } from '../core/combat_setup.js';
import { EnemyAI } from '../ai/enemy_ai.js';
import { RouteMap } from './route_map.js';

export const ROUTE = 'ROUTE_CHOICE';
export const PLANNING = 'PLANNING';
export const REWARD = 'REWARD_PENDING';
export const SHOP = 'SHOP';
export const END = 'RUN_END';

const clampi = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** 这份数据走的是不是路线图。 */
const mapCfg = () => Content.route().map;

function heal(run, amount) {
  const actual = RunLogic.healPreview(run, amount);
  run.hp += actual;
  return actual;
}

function finish(run, outcome) {
  run.phase = END;
  run.steps = [];
  run.result = {
    outcome,
    weapon: run.weapon,
    stage: run.stage + 1,
    node: run.node,
    hp: run.hp,
    silver: run.silver,
    seed: run.seed,
    path: run.path.slice(),
    rounds: run.stats.rounds,
    dealt: run.stats.dealt,
    taken: run.stats.taken,
    battles_won: run.stats.battles_won,
    techniques: run.learned.techniques.slice(),
    passives: run.learned.passives.slice(),
  };
}

/** 步骤队列空了就进入下一站；否则按队首决定阶段。 */
function settlePhase(run) {
  if (run.steps.length === 0) {
    run.stage += 1;
    run.node = '';
    run.combat = {};
    run.phase = ROUTE;
    return;
  }
  run.phase = ['shop', 'study'].includes(run.steps[0].type) ? SHOP : REWARD;
}

function draw(run, pool, count) {
  const r = Rng.pick(RunLogic.unlearned(run, pool), count, run.rng.reward);
  run.rng.reward = r.state;
  return r.picked;
}

function makeStep(run, spec) {
  const fallback = Content.config().rewards.fallback_heal;
  switch (spec.type) {
    case 'pick': {
      const options = draw(run, spec.pool, spec.count);
      const step = options.length === 0 ? { type: 'fallback', pool: spec.pool, heal: fallback } : { type: 'pick', pool: spec.pool, options };
      if (spec.title) step.title = spec.title; // 路线图上的“研习”节点用的也是三选一，只是叫法不同
      return step;
    }
    case 'either':
      return { type: 'either', heal: spec.heal, pool: spec.pool, options: draw(run, spec.pool, spec.count), fallback_heal: fallback };
    case 'rest':
      return { type: 'rest', heal: spec.heal, name: spec.name ?? '歇脚点' };
    case 'study':
      return { type: 'study', pool: spec.pool, price: spec.price, options: draw(run, spec.pool, spec.count), done: false };
    case 'shop': {
      const sc = Content.config().shop;
      const tech = draw(run, 'technique', 1);
      const pas = draw(run, 'passive', 1);
      return { type: 'shop', items: [
        { kind: 'technique', id: tech[0] ?? '', price: sc.technique_price, bought: false },
        { kind: 'passive', id: pas[0] ?? '', price: sc.passive_price, bought: false },
        { kind: 'potion', id: '', heal: sc.potion_heal, price: sc.potion_price, bought: false },
      ] };
    }
  }
  return { type: 'rest', heal: 0, name: '路过' };
}

function learn(run, id) {
  const kind = Content.isTechnique(id) ? 'techniques' : 'passives';
  if (run.learned[kind].includes(id)) return;
  run.learned[kind].push(id);
  const slots = run.loadout[kind];
  const i = slots.indexOf('');
  if (i >= 0) slots[i] = id;
}

function popStep(run) {
  run.steps.shift();
  settlePhase(run);
}

function onVictory(run) {
  const enc = Content.encounter(run.node);
  run.stats.battles_won += 1;
  if (enc.final) {
    run.spoils = {};
    finish(run, 'VICTORY');
    return;
  }
  run.silver += enc.silver;
  const healed = heal(run, enc.heal);
  run.spoils = { node: run.node, silver: enc.silver, heal: enc.heal, healed };
  const steps = [];
  for (const spec of enc.steps) steps.push(makeStep(run, spec));
  for (const spec of Content.route().after_stage_steps?.[String(run.stage)] ?? []) steps.push(makeStep(run, spec));
  run.steps = steps;
  settlePhase(run);
}

export const RunLogic = {
  ROUTE, PLANNING, REWARD, SHOP, END,

  // ---------- 开局 ----------

  newRun(runSeed, weaponId) {
    const cfg = Content.config();
    const pc = cfg.player;
    const startTech = Content.weapon(weaponId).start_technique;
    const techs = new Array(pc.technique_slots).fill('');
    if (startTech) techs[0] = startTech; // 现在开局不带秘技（start_technique 是空的）；旧数据还带
    const run = {
      save_version: cfg.save_version,
      rules_version: cfg.rules_version,
      content_version: cfg.content_version,
      seed: runSeed,
      rng: { reward: Rng.seedState(runSeed, 1), ai: Rng.seedState(runSeed, 2) },
      weapon: weaponId,
      hp: pc.start_hp,
      max_hp: pc.max_hp,
      silver: pc.start_silver,
      learned: { techniques: startTech ? [startTech] : [], passives: [], qinggong: [pc.default_qinggong] },
      loadout: { techniques: techs, qinggong: pc.default_qinggong, passives: new Array(pc.passive_slots).fill('') },
      stage: 0,
      path: [],
      phase: ROUTE,
      node: '',
      combat: {},
      steps: [],
      spoils: {},
      result: {},
      stats: { rounds: 0, dealt: 0, taken: 0, battles_won: 0 },
      replay: [],
    };
    if (mapCfg()) {
      run.map = RouteMap.generate(runSeed);
      run.at = '';
    }
    return run;
  },

  // ---------- 路线 ----------

  /** 一局有几站（路线图：几层）。 */
  stageCount: () => (mapCfg() ? mapCfg().layers.length : Content.route().stages.length),

  /** 现在能去的节点。路线图里是图上的节点 id；固定六站里是遭遇 id。 */
  routeOptions(run) {
    if (run.phase !== ROUTE) return [];
    if (run.map) return (run.at === '' ? run.map.layers[0] : run.map.nodes[run.at].next).slice();
    const stages = Content.route().stages;
    if (run.stage >= stages.length) return [];
    return stages[run.stage].slice();
  },

  /**
   * 出发前给人看的：这一站是什么、有谁、打赢给什么。
   * 路线图里 nodeId 是图上的节点，返回里多 node、kind、desc；不打架的节点 enemies 是空的。
   */
  nodePreview(run, nodeId) {
    if (!run.map) return RunLogic.encounterPreview(run, nodeId);
    const node = run.map.nodes[nodeId];
    if (!node) return null;
    if (RouteMap.isFight(node.kind)) return { ...RunLogic.encounterPreview(run, node.enc), node: nodeId, kind: node.kind, layer: node.layer, desc: '' };
    const k = mapCfg().kinds[node.kind];
    let heal = 0;
    for (const spec of k.steps) if (spec.type === 'rest') heal += spec.heal;
    return { id: '', node: nodeId, kind: node.kind, layer: node.layer, name: k.name, label: '', desc: k.desc, heal,
      radius: 0, theme: '', enemies: [], reward_text: '', final: false };
  },

  /** 一场遭遇的预览：敌人类型与数量、确定的奖励类别。 */
  encounterPreview(run, nodeId) {
    const enc = Content.encounter(nodeId);
    const counts = {};
    const order = [];
    for (const eid of Content.encounterEnemyIds(nodeId, run.weapon)) {
      if (!(eid in counts)) {
        counts[eid] = 0;
        order.push(eid);
      }
      counts[eid] += 1;
    }
    const enemies = order.map((eid) => {
      const e = Content.enemy(eid);
      const stage = e.kind === 'master' && (enc.master_hp ?? '').startsWith('hp_') ? enc.master_hp.slice(3) : enc.stage ?? '';
      return { id: eid, name: e.name, count: counts[eid], weapon: e.weapon, kind: e.kind, school: e.school ?? '', blurb: e.blurb ?? '',
        tier: Content.enemyTier(eid, stage) };
    });
    return { id: nodeId, name: enc.name, label: enc.label ?? '', radius: enc.radius, theme: enc.theme,
      enemies, reward_text: enc.reward_text, final: !!enc.final };
  },

  enterNode(run, nodeId) {
    if (run.phase !== ROUTE) return '现在不能出发';
    if (!RunLogic.routeOptions(run).includes(nodeId)) return '这个节点不在当前路线上';
    let encId = nodeId;
    if (run.map) {
      const node = run.map.nodes[nodeId];
      run.at = nodeId;
      if (!RouteMap.isFight(node.kind)) {
        // 不打架的节点：直接把它给的东西排进步骤里（歇脚、商铺、研习），走完再回到图上
        run.path.push(nodeId);
        run.node = '';
        run.combat = {};
        run.spoils = {};
        run.steps = mapCfg().kinds[node.kind].steps.map((spec) => makeStep(run, spec));
        settlePhase(run);
        return '';
      }
      encId = node.enc;
    }
    const snapshot = CombatSetup.build(encId, run.weapon, run.hp, run.max_hp, run.loadout);
    run.node = encId;
    run.path.push(nodeId);
    run.combat = { snapshot, locked: EnemyAI.planAll(snapshot, run.rng), log: [] };
    run.replay.push({ node: encId, rounds: [] });
    run.phase = PLANNING;
    return '';
  },

  // ---------- 战斗推进 ----------

  /**
   * 提交玩家指令并结算一回合。返回 {ok, error, events, outcome}。
   * 结算完成后 run 已经是下一个稳定状态（下一回合 / 奖励 / 结算），由外层保存。
   */
  submit(run, playerCommand) {
    if (run.phase !== PLANNING) return { ok: false, error: '现在不在战斗中', events: [], outcome: CONTINUE };
    const combat = run.combat;
    const res = Rules.resolveRound(combat.snapshot, playerCommand, combat.locked, run.rng);
    if (!res.ok) return { ok: false, error: Rules.reasonText(res.error), events: [], outcome: CONTINUE };
    combat.log.push({ round: combat.snapshot.round, events: res.events });
    run.replay[run.replay.length - 1].rounds.push({ player: playerCommand, enemies: combat.locked });
    const stats = run.stats;
    stats.rounds += 1;
    for (const e of res.events) {
      if (e.t !== 'DAMAGE') continue;
      if (e.target === 'player') stats.taken += e.amount;
      else if (e.source === 'player') stats.dealt += e.amount;
    }
    const state = res.state;
    run.hp = Rules.playerOf(state).hp;
    if (res.outcome === CONTINUE) {
      const nxt = Rules.nextRound(state);
      combat.snapshot = nxt;
      combat.locked = EnemyAI.planAll(nxt, run.rng);
    } else if (res.outcome === VICTORY) {
      combat.snapshot = state;
      combat.locked = {};
      onVictory(run);
    } else if (res.outcome === DEFEAT) {
      combat.snapshot = state;
      combat.locked = {};
      finish(run, 'DEFEAT');
    }
    return { ok: true, error: '', events: res.events, outcome: res.outcome, state };
  },

  // ---------- 奖励 ----------

  unlearned(run, pool) {
    const all = pool === 'technique' ? Content.learnableTechniqueIds(run.weapon) : Content.passiveIds();
    const have = pool === 'technique' ? run.learned.techniques : run.learned.passives;
    return all.filter((id) => !have.includes(id));
  },

  currentStep: (run) => run.steps[0] ?? {},

  /** 实际能恢复多少（界面要明确显示，满体力时为 0）。 */
  healPreview(run, amount) {
    const cap = Math.min(run.max_hp, Content.config().player.heal_cap);
    return clampi(amount, 0, Math.max(0, cap - run.hp));
  },

  /**
   * 对当前步骤执行一个动作。成功返回 ''，失败返回原因且不改动状态。
   * action.type: pick{id} / take / either_heal / either_pick{id} / buy{index} / study{id} / leave
   */
  act(run, action) {
    if (![REWARD, SHOP].includes(run.phase) || run.steps.length === 0) return '现在没有可处理的奖励';
    const step = run.steps[0];
    const kind = action.type ?? '';
    const id = action.id ?? '';
    switch (step.type) {
      case 'pick':
        if (kind !== 'pick' || !step.options.includes(id)) return '请从候选里选一项';
        learn(run, id);
        popStep(run);
        break;
      case 'fallback':
        if (kind !== 'take') return '无效操作';
        step.healed = heal(run, step.heal);
        popStep(run);
        break;
      case 'rest':
        if (kind !== 'take') return '无效操作';
        heal(run, step.heal);
        popStep(run);
        break;
      case 'either':
        if (kind === 'either_heal') {
          heal(run, step.heal);
        } else if (kind === 'either_pick') {
          if (step.options.length === 0) heal(run, step.fallback_heal);
          else if (step.options.includes(id)) learn(run, id);
          else return '请从候选里选一项';
        } else {
          return '无效操作';
        }
        popStep(run);
        break;
      case 'shop':
        if (kind === 'leave') {
          popStep(run);
        } else if (kind === 'buy') {
          const i = action.index ?? -1;
          if (i < 0 || i >= step.items.length) return '没有这件商品';
          const item = step.items[i];
          if (item.bought) return '已经买过了';
          if (item.kind !== 'potion' && item.id === '') return '已研习完毕';
          if (run.silver < item.price) return '银两不够';
          // 扣款、获得物品、购买标记一次提交
          run.silver -= item.price;
          if (item.kind === 'potion') item.healed = heal(run, item.heal);
          else learn(run, item.id);
          item.bought = true;
        } else {
          return '无效操作';
        }
        break;
      case 'study':
        if (kind === 'leave') {
          popStep(run);
        } else if (kind === 'study') {
          if (step.done) return '已经研习过了';
          if (step.options.length === 0) return '已研习完毕';
          if (!step.options.includes(id)) return '请从候选里选一项';
          if (run.silver < step.price) return '银两不够';
          run.silver -= step.price;
          learn(run, id);
          step.done = true;
          step.chosen = id;
        } else {
          return '无效操作';
        }
        break;
      default:
        return '未知步骤';
    }
    return '';
  },

  // ---------- 装备（战斗外免费调整） ----------

  canEditLoadout: (run) => [ROUTE, REWARD, SHOP].includes(run.phase),

  /** kind: 'techniques' 或 'passives'。id 为 '' 表示卸下；目标已在别的栏位时两栏互换。 */
  setSlot(run, kind, index, id) {
    if (!RunLogic.canEditLoadout(run)) return '战斗中不能换装';
    if (!['techniques', 'passives'].includes(kind)) return '无效栏位';
    const slots = run.loadout[kind];
    if (index < 0 || index >= slots.length) return '无效栏位';
    if (id !== '' && !run.learned[kind].includes(id)) return '还没学会';
    if (id !== '') {
      const other = slots.indexOf(id);
      if (other >= 0 && other !== index) slots[other] = slots[index];
    }
    slots[index] = id;
    return '';
  },
};
