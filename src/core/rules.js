// 回合规则：行动验证与同步结算。
//
// 只读取二维位置、朝向、属性、指令与状态；不依赖渲染或动画。
// 快照与指令都是可直接写进 JSON 的对象。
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
  E_SILENCED: '被封技了，这一回合用不了秘技',
  E_PINNED: '被定身了，这一回合用不了轻功',
  E_RANGE: '超出移动范围',
  E_QUANT: '落点没有对齐到 0.01 米',
  E_BOUNDS: '超出场地边界',
  E_BLOCKED: '路径被障碍挡住',
  E_FACING: '朝向无效',
};

const isEmpty = (o) => !o || Object.keys(o).length === 0;
const clone = (o) => structuredClone(o);

// 运功：不出手、只顾自己的秘技。被普通出招打中算“打断”。
const CHANNEL = ['BUFF', 'HEAL', 'FOCUS'];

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

  /** 这个人身上某种状态还剩几回合（没有就是 0）。状态：atk 攻、def 守、move 身法、root 定身、silence 封技。 */
  statusOf: (actor, key) => actor.status?.[key] ?? 0,

  /** 这一回合走位出招能走多远：定身时是 0，身法强化时多一截。 */
  moveOf(actor) {
    if (Rules.statusOf(actor, 'root') > 0) return 0.0;
    return actor.move + (Rules.statusOf(actor, 'move') > 0 ? Content.config().status.move_bonus : 0);
  },

  moveLimit(actor, kind, techniqueId = '') {
    if (kind === MOVE_ATTACK) return Rules.moveOf(actor);
    if (kind === TECHNIQUE) return Rules.statusOf(actor, 'root') > 0 ? 0.0 : Content.technique(techniqueId).move_max || 0.0;
    return 0.0;
  },

  costOf(kind, techniqueId = '') {
    return kind === TECHNIQUE ? Content.technique(techniqueId).cost || 0 : 0;
  },

  /**
   * 看破（config.combat.crit）：普通出招打中对手时，下面任一条成立，这一下伤害加成——
   *   背击 'behind'：打在他背后（他最后的朝向和“指向你”差了 behind_angle 以上）；
   *   打断 'interrupt'：他这一回合在运功（强化、疗伤、凝弦这类不出手的秘技）；
   *   截击 'intercept'：他这一回合在躲——挪了至少 min_move，而且不是冲着你回合开始时站的地方去
   *                    （偏开 dodge_angle 以上：往旁边闪、往后退），你算准了他的落点。
   * 秘技本来就有先手、反击是被动的，都不算。都不成立返回 ''。
   * attackerFrom：出手的人回合开始时站的地方（看对手是不是冲着他来）；attackerPos：出手时站的地方。
   */
  critOf(attackerKind, attackerFrom, attackerPos, targetFrom, targetTo, targetFacing, targetTech) {
    const k = Content.config().combat.crit;
    if (!k || attackerKind !== MOVE_ATTACK) return '';
    const dx = attackerPos[0] - targetTo[0];
    const dy = attackerPos[1] - targetTo[1];
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len > Geom.eps) {
      const f = Geom.dirOf(targetFacing);
      if ((f[0] * dx + f[1] * dy) / len <= Math.cos(k.behind_angle * Math.PI / 180) + 1e-9) return 'behind';
    }
    if (CHANNEL.includes(targetTech?.effect ?? '')) return 'interrupt';
    return Rules.dodging(targetFrom, targetTo, attackerFrom) ? 'intercept' : '';
  },

  /** 从 from 走到 to，算不算在躲 foe（截击用）：挪够了距离，而且方向偏开“冲着 foe 去”dodge_angle 以上。 */
  dodging(from, to, foe) {
    const k = Content.config().combat.crit;
    const mx = to[0] - from[0];
    const my = to[1] - from[1];
    const m = Math.sqrt(mx * mx + my * my);
    if (!k || m < k.min_move - Geom.eps) return false;
    const fx = foe[0] - from[0];
    const fy = foe[1] - from[1];
    const f = Math.sqrt(fx * fx + fy * fy);
    if (f <= Geom.eps) return true;
    return (mx * fx + my * fy) / (m * f) <= Math.cos(k.dodge_angle * Math.PI / 180) + 1e-9;
  },

  /** 一招打在一个人身上，每一下的伤害（不算看破）。pierce：对方在防御也不减半。 */
  hitAmount(tech, profile, flat, atkMult, targetKind, targetDefMult) {
    const dm = tech.pierce && targetKind === DEFEND ? targetDefMult / Content.config().combat.defend_damage_mult : targetDefMult;
    return Rules.damageAmount(profile.damage, flat, atkMult, dm);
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
    else if (tech.damage_taken_mult !== undefined) m *= tech.damage_taken_mult; // 护身剑、借力打力这类“出手的同时少挨”
    if (Rules.statusOf(start, 'def') > 0) m *= Content.config().status.def_mult;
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
    if (Rules.statusOf(start, 'atk') > 0) m *= Content.config().status.atk_mult;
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
      limit = Rules.moveOf(actor);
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
      if (t.slot !== 'qinggong' && Rules.statusOf(actor, 'silence') > 0) return 'E_SILENCED';
      if (actor.qi < t.cost) return 'E_QI';
      limit = t.move_max;
      if (Rules.statusOf(actor, 'root') > 0) {
        if (limit > Geom.eps) return 'E_PINNED'; // 轻功就是为了走，定身时用不了
        limit = 0.0;
      }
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

    // 1b. 秘技先手（config.combat.technique_first；旧数据没有这一项，就还是大家同时）：
    //     原地放的、要打人或给人上状态的秘技，按对方回合开始时站的位置先结算——对方还没来得及走。玩家和对手一样。
    //     两边都放秘技就同时算。被先手打倒的人，如果这一回合做的不是秘技，就什么都来不及做。
    let first = null;
    if (cfg.technique_first) {
      const at = [];
      for (const a of snapshot.actors) if (starts[a.id]) at.push({ id: a.id, team: a.team, pos: a.pos, order: a.order });
      const taken = {};
      for (const a of snapshot.actors) {
        const c = cmds[a.id];
        if (!c || c.kind !== TECHNIQUE) continue;
        const profile = Rules.attackProfile(a, TECHNIQUE, c.technique_id ?? '');
        if (isEmpty(profile)) continue;
        first ??= { targets: {}, struck: {} };
        const targets = Rules.selectTargets(at, a.id, a.team, a.pos, c.facing_degrees, profile, c.preferred_target_id ?? '', obstacles);
        first.targets[a.id] = targets;
        if (!(profile.damage > 0)) continue;
        const tech = Content.technique(c.technique_id);
        const flat = Rules.flatBonus(a, TECHNIQUE, 0, (tech.tags ?? []).includes('BOW_SHOT'));
        for (const id of targets) {
          const tc = cmds[id];
          const ttid = tc.kind === TECHNIQUE ? tc.technique_id ?? '' : '';
          if (tc.kind === TECHNIQUE && (Content.technique(ttid).effect ?? '') === 'EVADE') continue;
          const one = Rules.hitAmount(tech, profile, flat, Rules.attackMult(a, tc.kind), tc.kind, Rules.defenseMult(starts[id], tc.kind, ttid));
          taken[id] = (taken[id] ?? 0) + one * (tech.hits ?? 1);
        }
      }
      if (first) {
        for (const id in taken) {
          const c = cmds[id];
          if (taken[id] < starts[id].hp || c.kind === TECHNIQUE) continue; // 自己也在放秘技的：同时出手，照样放出来
          first.struck[id] = { kind: c.kind, tid: '' };
          cmds[id] = Rules.defendCommand(snapshot, starts[id]); // 原地不动、不出手；挨打的系数下面照它原本要做的事算
        }
        events.push({ t: 'FIRST', actors: Object.keys(first.targets), struck: Object.keys(first.struck) });
      }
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
      const struck = first?.struck[a.id]; // 被玩家先手打倒的：不付气、不动，挨这一下时的系数照它原本要做的事算
      const cost = struck ? 0 : Rules.costOf(kind, tid);
      const defMult = struck ? Rules.defenseMult(s, struck.kind, struck.tid) : Rules.defenseMult(s, kind, tid);
      const dest = kind === DEFEND ? s.pos : c.destination;
      const facing = kind === DEFEND ? s.facing : c.facing_degrees;
      a.qi = s.qi - cost;
      a.pos = [dest[0], dest[1]];
      a.facing = facing;
      info[a.id] = {
        kind, tid, tech, cost, def_mult: defMult, evade: (tech.effect ?? '') === 'EVADE', inflicted: {},
        disp: Geom.dist(s.pos, dest), shot: false, focus_cast: (tech.effect ?? '') === 'FOCUS', hit: false,
      };
      const act = { t: 'ACTION', actor: a.id, kind, technique: tid, cost, from: s.pos, to: a.pos, facing };
      if (struck) act.struck = true;
      events.push(act);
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
      const targets = first?.targets[a.id] ? first.targets[a.id]
        : Rules.selectTargets(candidates, a.id, a.team, a.pos, a.facing, profile, cmds[a.id].preferred_target_id ?? '', obstacles);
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
        if (tinf.evade) {
          // 化解：这一回合挨的打、中的招都不算数
          events.push({ t: 'EVADE', actor: targetId, source: a.id });
          continue;
        }
        const touch = inf.tech.inflict; // 给对手上状态（定身、封技、削气、清强化）；伤不伤人都可以带
        if (touch) {
          tinf.inflicted[a.id] = touch;
          tinf.hit = tinf.hit || !!touch.counts_as_hit;
          inf.landed = true;
        }
        if (!(profile.damage > 0)) continue;
        inf.landed = true;
        const tgt = state.actors.find((x) => x.id === targetId);
        const crit = Rules.critOf(inf.kind, s.pos, a.pos, starts[targetId].pos, tgt.pos, tgt.facing, tinf.tech);
        const atkMult = Rules.attackMult(s, tinf.kind) * (crit ? cfg.crit.mult : 1);
        const amount = Rules.hitAmount(inf.tech, profile, flat, atkMult, tinf.kind, tinf.def_mult);
        const hits = inf.tech.hits ?? 1;
        for (let n = 0; n < hits; n++) {
          const p = { source: a.id, target: targetId, amount, base: profile.damage, flat, atk_mult: atkMult, def_mult: tinf.def_mult };
          if (crit) p.crit = crit;
          if (hits > 1) p.hit_index = n;
          if (inf.tech.pierce && tinf.kind === DEFEND) p.pierce = true;
          packets.push(p);
        }
        // 反击：对手在我兵器够得着的地方打过来，照普通出招的伤害打回去（反击不会再引出反击）
        if ((tinf.tech.effect ?? '') === 'COUNTER') {
          const me = starts[targetId];
          const mine = state.actors.find((x) => x.id === targetId);
          if (Geom.dist(mine.pos, a.pos) <= me.basic.max_range + Content.actorRadius() + Geom.eps) {
            const back = Rules.attackMult(me, inf.kind);
            const base = Math.round(me.basic.damage * (tinf.tech.counter_mult ?? 1));
            packets.push({ source: targetId, target: a.id, amount: Rules.damageAmount(base, 0, back, inf.def_mult),
              base, flat: 0, atk_mult: back, def_mult: inf.def_mult, counter: true });
          }
        }
      }
    }

    // 4. 汇总并同时应用伤害
    const totals = {};
    for (const p of packets) {
      totals[p.target] = (totals[p.target] ?? 0) + p.amount;
      info[p.target].hit = true;
      const ev = { t: 'DAMAGE', source: p.source, target: p.target, amount: p.amount,
        base: p.base, flat: p.flat, atk_mult: p.atk_mult, def_mult: p.def_mult };
      if (p.counter) ev.counter = true;
      if (p.crit) ev.crit = p.crit;
      if (p.hit_index !== undefined) ev.hit_index = p.hit_index;
      if (p.pierce) ev.pierce = true;
      events.push(ev);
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

    // 4b. 状态（只有用到了辅助秘技才会有 status 这个字段）：
    //     先把回合开始时身上的状态各减一回合，再记上这一回合新上的——新上的从下一回合起算，足数生效。
    for (const a of state.actors) {
      if (!starts[a.id]) continue;
      const inf = info[a.id];
      if (a.status) {
        for (const k of Object.keys(a.status)) {
          a.status[k] -= 1;
          if (a.status[k] <= 0) delete a.status[k];
        }
        if (Object.keys(a.status).length === 0) delete a.status;
      }
      if (!a.alive) continue;
      const put = (key, rounds, source) => {
        a.status ??= {};
        a.status[key] = Math.max(a.status[key] ?? 0, rounds);
        events.push({ t: 'STATUS', actor: a.id, key, rounds, source });
      };
      // 自己放的：强化、恢复
      for (const key in inf.tech.buff ?? {}) put(key, inf.tech.buff[key], a.id);
      if (inf.tech.heal > 0) {
        const before = a.hp;
        a.hp = Math.min(a.max_hp, a.hp + inf.tech.heal);
        events.push({ t: 'HEAL', actor: a.id, from: before, to: a.hp });
        events.push({ t: 'HP', actor: a.id, from: before, to: a.hp });
      }
      // 别人给上的：定身、封技、削气、清强化
      for (const source in inf.inflicted) {
        const touch = inf.inflicted[source];
        if (touch.dispel && a.status) {
          for (const k of ['atk', 'def', 'move']) delete a.status[k];
          if (Object.keys(a.status).length === 0) delete a.status;
          events.push({ t: 'DISPEL', actor: a.id, source });
        }
        if (touch.root) put('root', touch.root, source);
        if (touch.silence) put('silence', touch.silence, source);
        if (touch.drain) inf.drained = (inf.drained ?? 0) + touch.drain;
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
      // 秘技自带的回气：放了就回（qi_gain），打中了才回（qi_on_hit）
      bonus += inf.tech.qi_gain ?? 0;
      if (inf.landed) bonus += inf.tech.qi_on_hit ?? 0;
      let after = Math.min(cfg.qi_max, a.qi + baseGain + hitGain + bonus);
      const ev = { t: 'QI', actor: a.id, from: s.qi, paid: inf.cost, base: baseGain, hit: hitGain, bonus, to: after };
      if (inf.drained) {
        // 削气：回完气再扣
        after = Math.max(0, after - inf.drained);
        ev.drained = inf.drained;
        ev.to = after;
      }
      events.push(ev);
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
