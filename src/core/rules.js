// 回合规则：行动验证与同步结算。照搬 Godot 版 scripts/core/rules.gd。
//
// 只读取二维位置、朝向、属性、指令与状态；不依赖渲染或动画。
// 快照与指令都是可直接写进 JSON 的对象，字段名和 Godot 版相同。
import { Geom } from './geom.js';
import { Content } from './content.js';

export const MOVE_ATTACK = 'MOVE_ATTACK';
export const DEFEND = 'DEFEND';
export const TECHNIQUE = 'TECHNIQUE';
export const CONTINUE = 'CONTINUE';
export const VICTORY = 'VICTORY';
export const DEFEAT = 'DEFEAT';

const REASON_TEXT = {
  E_DEAD: '角色已倒下',
  E_ROUND: '指令回合与当前回合不符',
  E_ACTOR: '指令不属于该角色',
  E_KIND: '未知的行动类型',
  E_UNKNOWN: '未知的秘技',
  E_NOT_EQUIPPED: '没有装备这个秘技',
  E_WEAPON: '当前兵器用不了这个秘技',
  E_RECOVERY: '整弦中：只能防御或凝弦',
  E_FOCUS_READY: '已有凝弦，不能叠加',
  E_QI: '气力不足',
  E_DEFEND_MOVE: '防御不能移动',
  E_ROOTED: '秘技要原地发动，不能移动',
  E_RANGE: '超出移动范围',
  E_QUANT: '落点没有对齐到 0.01 米',
  E_BOUNDS: '超出场地边界',
  E_BLOCKED: '路径被障碍挡住',
  E_FACING: '朝向无效',
};

const isEmpty = (o) => !o || Object.keys(o).length === 0;
const clone = (o) => structuredClone(o);

export const Rules = {
  MOVE_ATTACK, DEFEND, TECHNIQUE, CONTINUE, VICTORY, DEFEAT,

  reasonText: (code) => REASON_TEXT[code] || code,

  // ---------- 指令与查询 ----------

  command(roundIndex, actorId, kind, destination, facing, techniqueId = '', preferredTargetId = '') {
    return {
      round_index: roundIndex,
      actor_id: actorId,
      kind,
      destination: [destination[0], destination[1]],
      facing_degrees: facing,
      technique_id: techniqueId,
      preferred_target_id: preferredTargetId,
    };
  },

  defendCommand(snapshot, actor) {
    return Rules.command(snapshot.round, actor.id, DEFEND, actor.pos, actor.facing);
  },

  findActor(snapshot, id) {
    return snapshot.actors.find((a) => a.id === id) || {};
  },

  playerOf(snapshot) {
    return snapshot.actors.find((a) => a.team === 0) || {};
  },

  living(snapshot, team) {
    return snapshot.actors.filter((a) => a.alive && a.team === team);
  },

  isBow: (actor) => !!Content.weapon(actor.weapon).is_bow,
  isRecovering: (actor) => Rules.isBow(actor) && (actor.bow_recovery || 0) === 1,

  knows(actor, techniqueId) {
    return techniqueId !== '' && (actor.techniques.includes(techniqueId) || techniqueId === (actor.qinggong || ''));
  },

  hasPassive(actor, type) {
    for (const pid of actor.passives || []) {
      const p = Content.passive(pid);
      if ((p.type || '') === type) return p;
    }
    return {};
  },

  moveLimit(actor, kind, techniqueId = '') {
    if (kind === MOVE_ATTACK) return actor.move;
    if (kind === TECHNIQUE) return Content.technique(techniqueId).move_max || 0.0;
    return 0.0;
  },

  costOf(kind, techniqueId = '') {
    return kind === TECHNIQUE ? Content.technique(techniqueId).cost || 0 : 0;
  },

  /** 本次行动的主攻击参数；没有主攻击时返回空对象。 */
  attackProfile(actor, kind, techniqueId = '') {
    if (kind === MOVE_ATTACK) return actor.basic;
    if (kind === TECHNIQUE) {
      const atk = Content.technique(techniqueId).attack;
      if (atk && typeof atk === 'object') return atk;
    }
    return {};
  },

  /** 指令是否合法；合法返回 ''，否则返回原因代码。 */
  // ---------- 伤害的几个系数（结算用；对手的 AI 估算一手值不值也用同一套，免得两边算法走岔）----------

  /**
   * 这个人这一回合挨打时的系数：防御、护身剑这类秘技、护元诀；再乘上他自己的“守”档（actor.def，没配就不乘）。
   * start：回合开始时的他。
   */
  defenseMult(start, kind, tid) {
    const cfg = Content.config().combat;
    const tech = kind === TECHNIQUE && tid ? Content.technique(tid) : {};
    let m = 1.0;
    if (kind === DEFEND) m *= cfg.defend_damage_mult;
    else if ((tech.effect ?? '') === 'GUARD') m *= tech.damage_taken_mult;
    const guard = Rules.hasPassive(start, 'GUARD');
    if (!isEmpty(guard) && start.hp <= guard.hp_threshold) m *= guard.mult;
    if (start.def !== undefined) m *= start.def;
    return m;
  },

  /** 出手一方这一下加在基础伤害上的固定值：凝弦（放箭时）、游身、守拙、蓄锋。disp：这一回合走了多远；shot：这一下算不算放箭。 */
  flatBonus(start, kind, disp, shot) {
    let flat = 0;
    if (shot && start.bow_focus) flat += Content.config().combat.bow_focus_bonus;
    const roam = Rules.hasPassive(start, 'ROAM');
    if (!isEmpty(roam) && kind === MOVE_ATTACK && disp >= roam.min_move - Geom.eps) flat += roam.bonus;
    const still = Rules.hasPassive(start, 'STILL');
    if (!isEmpty(still) && disp <= still.max_move + Geom.eps) flat += still.bonus;
    const store = Rules.hasPassive(start, 'STORE');
    if (!isEmpty(store) && (start.last_action ?? '') === DEFEND) flat += store.bonus;
    return flat;
  },

  /** 出手一方的倍率：破守（对方在防御时）；再乘上他自己的“攻”档（actor.atk，没配就不乘）。 */
  attackMult(start, targetKind) {
    let m = 1.0;
    const brk = Rules.hasPassive(start, 'BREAK');
    if (!isEmpty(brk) && targetKind === DEFEND) m *= brk.mult;
    if (start.atk !== undefined) m *= start.atk;
    return m;
  },

  /** 一下打实了掉多少体力（和结算同一个取整办法）。 */
  damageAmount(base, flat, atkMult, defMult) {
    return Math.max(Content.config().combat.min_damage, Math.ceil((base + flat) * atkMult * defMult - 1e-9));
  },

  checkCommand(snapshot, actor, cmd) {
    if (isEmpty(actor) || !actor.alive) return 'E_DEAD';
    if ((cmd.round_index ?? -1) !== snapshot.round) return 'E_ROUND';
    if ((cmd.actor_id ?? '') !== actor.id) return 'E_ACTOR';
    const kind = cmd.kind ?? '';
    const start = actor.pos;
    const dest = cmd.destination ?? start;
    const recovering = Rules.isRecovering(actor);
    let limit = 0.0;
    if (kind === DEFEND) {
      return Geom.samePos(dest, start) ? '' : 'E_DEFEND_MOVE';
    } else if (kind === MOVE_ATTACK) {
      if (recovering) return 'E_RECOVERY';
      limit = actor.move;
    } else if (kind === TECHNIQUE) {
      const tid = cmd.technique_id ?? '';
      const t = Content.technique(tid);
      if (isEmpty(t)) return 'E_UNKNOWN';
      if (!Rules.knows(actor, tid)) return 'E_NOT_EQUIPPED';
      if (t.weapon !== '' && t.weapon !== actor.weapon) return 'E_WEAPON';
      if (recovering && !t.usable_in_recovery) return 'E_RECOVERY';
      if (t.effect === 'FOCUS') {
        if (!Rules.isBow(actor)) return 'E_WEAPON';
        if (actor.bow_focus) return 'E_FOCUS_READY';
      }
      if (actor.qi < t.cost) return 'E_QI';
      limit = t.move_max;
      if (limit <= Geom.eps && !Geom.samePos(dest, start)) return 'E_ROOTED';
    } else {
      return 'E_KIND';
    }
    const facing = cmd.facing_degrees ?? 0;
    if (facing !== Math.floor(facing) || facing < 0 || facing >= 360) return 'E_FACING';
    const q = Geom.quantizePos(dest);
    if (Math.abs(q[0] - dest[0]) > 1e-9 || Math.abs(q[1] - dest[1]) > 1e-9) return 'E_QUANT';
    const d = Geom.dist(start, dest);
    if (d > limit + Geom.eps) return 'E_RANGE';
    const arena = snapshot.arena;
    const radius = Content.actorRadius();
    if (!Geom.insideArena(dest, arena.radius ?? 0.0, radius)) return 'E_BOUNDS';
    if (d > Geom.eps && Geom.pathBlocked(start, dest, arena.obstacles ?? [], radius)) return 'E_BLOCKED';
    return '';
  },

  /**
   * 在给定站位下，这次攻击会选中谁。预览与结算共用。
   * candidates: [{id, team, pos, order}]，只放回合开始时存活的角色。
   */
  selectTargets(candidates, attackerId, attackerTeam, origin, facing, profile, preferred, obstacles) {
    const radius = Content.actorRadius();
    const legal = [];
    for (const c of candidates) {
      if (c.id === attackerId || c.team === attackerTeam) continue;
      if (!Geom.circleHitsSector(c.pos, radius, origin, facing, profile.min_range, profile.max_range, profile.angle)) continue;
      if (obstacles.length > 0 && Geom.sightBlocked(origin, c.pos, obstacles)) continue;
      legal.push({ id: c.id, d: Geom.dist(origin, c.pos), order: c.order });
    }
    const less = (a, b) => {
      if (a.id === preferred && b.id !== preferred) return true;
      if (b.id === preferred && a.id !== preferred) return false;
      if (Math.abs(a.d - b.d) > Geom.eps) return a.d < b.d;
      return a.order < b.order;
    };
    legal.sort((a, b) => (less(a, b) ? -1 : less(b, a) ? 1 : 0));
    const maxTargets = profile.max_targets;
    const out = [];
    for (const item of legal) {
      if (maxTargets >= 0 && out.length >= maxTargets) break;
      out.push(item.id);
    }
    return out;
  },

  // ---------- 回合结算 ----------

  /**
   * 同步结算一个回合。snapshot 不会被修改。
   * 返回 {ok, error, state, events, outcome, rng_state}。
   * state 是回合结束时的状态（round 不变）；下一回合由流程层准备。
   */
  resolveRound(snapshot, playerCommand, lockedEnemyCommands, rngState) {
    const cfg = Content.config().combat;
    const player = Rules.playerOf(snapshot);
    const reason = Rules.checkCommand(snapshot, player, playerCommand);
    if (reason !== '') {
      return { ok: false, error: reason, state: snapshot, events: [], outcome: CONTINUE, rng_state: rngState };
    }

    const state = clone(snapshot);
    const events = [{ t: 'ROUND', round: snapshot.round }];
    const obstacles = snapshot.arena.obstacles ?? [];

    // 1. 收齐指令：敌方指令非法时回退为防御
    const cmds = {};
    const starts = {};
    for (const a of snapshot.actors) {
      if (!a.alive) continue;
      starts[a.id] = a;
      if (a.team === 0) {
        cmds[a.id] = playerCommand;
        continue;
      }
      let c = lockedEnemyCommands[a.id] ?? {};
      const why = isEmpty(c) ? 'E_KIND' : Rules.checkCommand(snapshot, a, c);
      if (why !== '') {
        events.push({ t: 'FALLBACK', actor: a.id, reason: why });
        c = Rules.defendCommand(snapshot, a);
      }
      cmds[a.id] = c;
    }

    // 2. 支付气力、建立防御、同时就位
    const info = {};
    for (const a of state.actors) {
      if (!starts[a.id]) continue;
      const s = starts[a.id];
      const c = cmds[a.id];
      const kind = c.kind;
      const tid = kind === TECHNIQUE ? c.technique_id ?? '' : '';
      const tech = tid !== '' ? Content.technique(tid) : {};
      const cost = Rules.costOf(kind, tid);
      const defMult = Rules.defenseMult(s, kind, tid);
      const dest = kind === DEFEND ? s.pos : c.destination;
      const facing = kind === DEFEND ? s.facing : c.facing_degrees;
      a.qi = s.qi - cost;
      a.pos = [dest[0], dest[1]];
      a.facing = facing;
      info[a.id] = {
        kind, tid, tech, cost, def_mult: defMult,
        disp: Geom.dist(s.pos, dest), shot: false, focus_cast: (tech.effect ?? '') === 'FOCUS', hit: false,
      };
      events.push({ t: 'ACTION', actor: a.id, kind, technique: tid, cost, from: s.pos, to: a.pos, facing });
    }

    // 3. 以统一的最终站位生成全部伤害包（此时不扣体力、不移除角色）
    const candidates = [];
    for (const a of state.actors) {
      if (starts[a.id]) candidates.push({ id: a.id, team: a.team, pos: a.pos, order: a.order });
    }
    const packets = [];
    for (const a of state.actors) {
      if (!starts[a.id]) continue;
      const s = starts[a.id];
      const inf = info[a.id];
      const profile = Rules.attackProfile(s, inf.kind, inf.tid);
      if (isEmpty(profile)) continue;
      const targets = Rules.selectTargets(candidates, a.id, a.team, a.pos, a.facing, profile,
        cmds[a.id].preferred_target_id ?? '', obstacles);
      const bow = Rules.isBow(s);
      const shotTechnique = (inf.tech.tags ?? []).includes('BOW_SHOT');
      const bowBasic = bow && inf.kind === MOVE_ATTACK;
      if (bowBasic && targets.length === 0) {
        // 普通弓行动没有合法目标：不放箭，不整弦，不消耗凝弦
        events.push({ t: 'ATTACK', actor: a.id, technique: '', origin: a.pos, facing: a.facing,
          profile, targets: [], held: true, shot_fired: false });
        continue;
      }
      const shot = shotTechnique || bowBasic;
      inf.shot = shot;
      const flat = Rules.flatBonus(s, inf.kind, inf.disp, shot);
      events.push({ t: 'ATTACK', actor: a.id, technique: inf.tid, origin: a.pos, facing: a.facing,
        profile, targets, held: false, shot_fired: shot });
      for (const targetId of targets) {
        const tinf = info[targetId];
        const atkMult = Rules.attackMult(s, tinf.kind);
        packets.push({
          source: a.id, target: targetId, amount: Rules.damageAmount(profile.damage, flat, atkMult, tinf.def_mult),
          base: profile.damage, flat, atk_mult: atkMult, def_mult: tinf.def_mult,
        });
      }
    }

    // 4. 汇总并同时应用伤害
    const totals = {};
    for (const p of packets) {
      totals[p.target] = (totals[p.target] ?? 0) + p.amount;
      info[p.target].hit = true;
      events.push({ t: 'DAMAGE', source: p.source, target: p.target, amount: p.amount,
        base: p.base, flat: p.flat, atk_mult: p.atk_mult, def_mult: p.def_mult });
    }
    for (const a of state.actors) {
      if (!(a.id in totals)) continue;
      const before = a.hp;
      a.hp = Math.max(0, before - totals[a.id]);
      events.push({ t: 'HP', actor: a.id, from: before, to: a.hp });
      if (a.hp <= 0) {
        a.alive = false;
        events.push({ t: 'DOWN', actor: a.id });
      }
    }

    // 5. 弓状态、回气、上一回合行动
    for (const a of state.actors) {
      if (!starts[a.id]) continue;
      const s = starts[a.id];
      const inf = info[a.id];
      if (Rules.isBow(s)) {
        const startRecovery = s.bow_recovery ?? 0;
        const hadFocus = !!s.bow_focus;
        a.bow_recovery = inf.shot ? 1 : Math.max(0, startRecovery - 1);
        if (inf.shot) a.bow_focus = false;
        else if (inf.focus_cast) a.bow_focus = true;
        events.push({ t: 'BOW', actor: a.id, shot_fired: inf.shot, recovery: a.bow_recovery,
          focus: !!a.bow_focus, focus_used: inf.shot && hadFocus, focus_cast: inf.focus_cast });
      }
      a.last_action = inf.kind;
      if (!a.alive) continue;
      const baseGain = inf.kind === DEFEND ? cfg.qi_gain_defend
        : inf.kind === TECHNIQUE ? cfg.qi_gain_technique : cfg.qi_gain_move_attack;
      const hitGain = inf.hit ? cfg.qi_gain_hit : 0;
      let bonus = 0;
      const breath = Rules.hasPassive(s, 'BREATH');
      if (!isEmpty(breath) && s.qi === 0) bonus += breath.bonus;
      const after = Math.min(cfg.qi_max, a.qi + baseGain + hitGain + bonus);
      events.push({ t: 'QI', actor: a.id, from: s.qi, paid: inf.cost, base: baseGain, hit: hitGain, bonus, to: after });
      a.qi = after;
    }

    // 6. 胜负：玩家与最后一个敌人同时归零，按玩家失败处理
    let outcome = CONTINUE;
    if (!Rules.playerOf(state).alive) outcome = DEFEAT;
    else if (Rules.living(state, 1).length === 0) outcome = VICTORY;
    events.push({ t: 'END', round: snapshot.round, outcome });
    return { ok: true, error: '', state, events, outcome, rng_state: rngState };
  },

  /** 由回合结束状态得到下一回合的开始快照。只读取整弦，不递减。 */
  nextRound(state) {
    const nxt = clone(state);
    nxt.round = state.round + 1;
    return nxt;
  },
};
