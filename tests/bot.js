// 测试用的自动玩家：在完整意图下枚举候选指令，用规则层试算挑一个。
// 只用于流程测试和界面自动操作，不进游戏逻辑。
import { Geom } from '../src/core/geom.js';
import { Content } from '../src/core/content.js';
import { Rules, MOVE_ATTACK, DEFEND, TECHNIQUE, VICTORY, DEFEAT } from '../src/core/rules.js';
import { RunLogic, ROUTE, PLANNING, REWARD, SHOP, END } from '../src/run/run_logic.js';

const isEmpty = (o) => !o || Object.keys(o).length === 0;

function score(snapshot, cmd, locked) {
  const res = Rules.resolveRound(snapshot, cmd, locked, {});
  if (!res.ok) return -Infinity;
  if (res.outcome === DEFEAT) return -100000.0;
  let dealt = 0.0;
  let taken = 0.0;
  let kills = 0;
  for (const e of res.events) {
    if (e.t === 'DAMAGE') {
      if (e.target === 'player') taken += e.amount;
      else if (e.source === 'player') dealt += e.amount;
    } else if (e.t === 'DOWN' && e.actor !== 'player') {
      kills += 1;
    }
  }
  const me = Rules.playerOf(res.state);
  let s = dealt - taken * 1.6 + kills * 12.0 + me.qi * 0.4;
  if (res.outcome === VICTORY) s += 1000.0;
  if ((me.bow_recovery ?? 0) === 1) s -= 4.0; // 整弦的下一回合动不了：放箭要值得
  return s;
}

export const Bot = {
  /** 返回本回合要提交的玩家指令。 */
  choose(snapshot, locked) {
    const me = Rules.playerOf(snapshot);
    const roundIndex = snapshot.round;
    const arenaR = snapshot.arena.radius ?? 0.0;
    const radius = Content.actorRadius();
    const foes = Rules.living(snapshot, 1);
    const foeFinal = foes.map((f) => {
      const c = locked[f.id] ?? {};
      return (c.kind ?? '') !== DEFEND && c.destination ? c.destination : f.pos;
    });

    const kinds = [[MOVE_ATTACK, ''], [DEFEND, '']];
    for (const tid of me.techniques) kinds.push([TECHNIQUE, tid]);
    if ((me.qinggong ?? '') !== '') kinds.push([TECHNIQUE, me.qinggong]);

    let best = Rules.defendCommand(snapshot, me);
    let bestScore = -Infinity;
    for (const [kind, tid] of kinds) {
      const probe = Rules.command(roundIndex, 'player', kind, me.pos, me.facing, tid);
      if (kind === DEFEND) {
        const s0 = score(snapshot, Rules.defendCommand(snapshot, me), locked);
        if (s0 > bestScore) {
          bestScore = s0;
          best = Rules.defendCommand(snapshot, me);
        }
        continue;
      }
      if (Rules.checkCommand(snapshot, me, probe) !== '') continue;
      const limit = Rules.moveLimit(me, kind, tid);
      const profile = Rules.attackProfile(me, kind, tid);
      const dests = [me.pos];
      if (limit > Geom.eps) {
        for (let i = 0; i < 12; i++) {
          const d = Geom.dirOf(30.0 * i);
          for (const frac of [0.5, 1.0]) {
            dests.push(Geom.clampMove(me.pos, [me.pos[0] + d[0] * limit * frac, me.pos[1] + d[1] * limit * frac], limit, arenaR, radius));
          }
        }
        if (!isEmpty(profile)) {
          const reach = (profile.min_range + profile.max_range) * 0.5;
          for (const fp of foeFinal) {
            for (let i = 0; i < 10; i++) {
              const d2 = Geom.dirOf(36.0 * i);
              for (const rr of [reach, profile.max_range - 0.05]) {
                dests.push(Geom.clampMove(me.pos, [fp[0] + d2[0] * rr, fp[1] + d2[1] * rr], limit, arenaR, radius));
              }
            }
          }
        }
      }
      const seen = new Set();
      for (const p of dests) {
        const key = `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const facings = isEmpty(profile) ? [me.facing] : foeFinal.map((fp) => Geom.facingTo(p, fp, me.facing));
        for (const facing of facings) {
          const cmd = Rules.command(roundIndex, 'player', kind, p, facing, tid);
          if (Rules.checkCommand(snapshot, me, cmd) !== '') continue;
          const s = score(snapshot, cmd, locked);
          if (s > bestScore + 1e-9) {
            bestScore = s;
            best = cmd;
          }
        }
      }
    }
    return best;
  },

  /** 战斗之外这一步要做什么：返回 {op:'enter', node} 或 {op:'act', action}。不改动 run。 */
  decide(run, opts) {
    if (run.phase === ROUTE) {
      const options = RunLogic.routeOptions(run);
      return { op: 'enter', node: Bot.pickNode(run, options, opts?.policy ?? 'left') };
    }
    if (run.phase === REWARD || run.phase === SHOP) {
      const step = RunLogic.currentStep(run);
      switch (step.type) {
        case 'pick':
          return { op: 'act', action: { type: 'pick', id: Bot.prefer(run, step.options) } };
        case 'upgrade':
          return { op: 'act', action: { type: 'upgrade', id: Bot.prefer(run, step.options) } };
        case 'branch':
          return { op: 'act', action: { type: 'branch', id: step.options[run.seed % step.options.length] } };
        case 'fallback':
        case 'rest':
          return { op: 'act', action: { type: 'take' } };
        case 'either':
          if (run.hp <= 70 || step.options.length === 0) return { op: 'act', action: { type: 'either_heal' } };
          return { op: 'act', action: { type: 'either_pick', id: step.options[0] } };
        case 'shop':
          for (let i = 0; i < step.items.length; i++) {
            const item = step.items[i];
            if (item.bought || run.silver < item.price) continue;
            if (item.kind === 'potion' && run.hp > 80) continue;
            if (item.kind !== 'potion' && item.id === '') continue;
            return { op: 'act', action: { type: 'buy', index: i } };
          }
          return { op: 'act', action: { type: 'leave' } };
        case 'study':
          if (!step.done && step.options.length > 0 && run.silver >= step.price) {
            return { op: 'act', action: { type: 'study', id: Bot.prefer(run, step.options) } };
          }
          return { op: 'act', action: { type: 'leave' } };
      }
    }
    return null;
  },

  /** 三选一挑哪个：秘技栏还空着就先学新的；栏位满了，带在身上的那几招能升重就升；否则挑第一个。 */
  prefer(run, options) {
    if (run.loadout.techniques.includes('')) {
      const fresh = options.find((id) => Content.isTechnique(id) && Content.levelOf(id) === 1);
      if (fresh) return fresh;
    }
    const worn = run.loadout.techniques.filter((x) => x !== '').map(Content.baseOf);
    return options.find((id) => Content.levelOf(id) > 1 && worn.includes(Content.baseOf(id))) ?? options[0];
  },

  /**
   * 路线图上走哪边。policy：left 总走最左 / right 总走最右 / fights 能打就打（强敌优先）/
   * calm 能不打就不打（体力低先歇脚）。
   */
  pickNode(run, options, policy) {
    if (policy === 'right') return options[options.length - 1];
    if (policy === 'fights' || policy === 'calm') {
      const rank = policy === 'fights'
        ? { elite: 0, battle: 1, start: 1, trial: 1, final: 1, study: 2, shop: 3, rest: 4, rest_final: 4 }
        : run.hp <= 70
          ? { rest: 0, rest_final: 0, study: 1, shop: 2, battle: 3, start: 3, trial: 3, final: 3, elite: 4 }
          : { study: 0, shop: 1, rest: 2, rest_final: 2, battle: 3, start: 3, trial: 3, final: 3, elite: 4 };
      let best = options[0];
      for (const o of options) if (rank[run.map.nodes[o].kind] < rank[run.map.nodes[best].kind]) best = o;
      return best;
    }
    return options[0];
  },

  handleNonCombat(run, opts) {
    const d = Bot.decide(run, opts);
    if (!d) return '无事可做';
    return d.op === 'enter' ? RunLogic.enterNode(run, d.node) : RunLogic.act(run, d.action);
  },

  /** 把一局打到结束。返回 {run, guard_hit, error}。 */
  playRun(runSeed, weapon, opts, maxRounds = 400) {
    const run = RunLogic.newRun(runSeed, weapon);
    let rounds = 0;
    while (run.phase !== END) {
      if (run.phase === PLANNING) {
        const res = RunLogic.submit(run, Bot.choose(run.combat.snapshot, run.combat.locked));
        if (!res.ok) return { run, guard_hit: true, error: res.error };
        if (++rounds > maxRounds) return { run, guard_hit: true, error: '回合数超过保险上限' };
      } else {
        const err = Bot.handleNonCombat(run, opts);
        if (err !== '') return { run, guard_hit: true, error: err };
      }
    }
    return { run, guard_hit: false, error: '' };
  },
};
