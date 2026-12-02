// 敌方决策：只读取回合开始快照。不读取玩家的任何输入过程；锁定后不再重算。
// 打法分三档（敌人数据里的 level，没配就是 1）：
//   1 直追   朝你现在站的地方来、朝你现在站的地方打——plan()，照搬 Godot 版的 enemy_ai.gd，和 0.2.0 一模一样；
//   2 抢位、3 读招   在“直追”那一手的基础上再想一层 / 想到底，见 mind.js。
// 第 2、3 档还分成数（数据里的 sharp，0～1，没配就是回回如此）：每回合掷一次，没掷中的那一回合只是直追。
// 小兵和掌门之间靠它垫台阶——老练的小兵三成、护院剑客一半、问艺的掌门七成上下；决战的掌门读招，也留几回合直来直去。
import { Geom } from '../core/geom.js';
import { Content } from '../core/content.js';
import { Rules, MOVE_ATTACK, DEFEND, TECHNIQUE } from '../core/rules.js';
import { Mind, roll } from './mind.js';

const isEmpty = (o) => !o || Object.keys(o).length === 0;

export const EnemyAI = {
  /**
   * 为所有存活敌人生成并验证指令，返回 {actor_id: command}。
   * rng：{ai: 状态}（一局的随机流，会被往前推）；只有第 2、3 档的敌人用得到，不给就不随机。
   */
  planAll(snapshot, rng = null) {
    const out = {};
    const target = Rules.playerOf(snapshot);
    const foes = Rules.living(snapshot, 1);
    const going = [];
    for (const a of foes) {
      let cmd = EnemyAI.plan(snapshot, a);
      let level = a.behavior?.level ?? 1;
      const sharp = a.behavior?.sharp;
      // 只有配了成数、又给了随机流时才掷（不给随机流就回回抢位；这一掷要往前推随机流，所以没配成数的敌人不掷）
      if (level >= 2 && sharp !== undefined && sharp < 1 && rng && roll(rng) >= sharp) level = 1;
      if (level >= 2 && !isEmpty(target) && target.alive) {
        // 别和同伴挤在一起：同伴现在站的地方、排在前面的同伴已经定下要去的地方
        const avoid = foes.filter((m) => m.id !== a.id).map((m) => m.pos).concat(going);
        const smart = Mind.plan(snapshot, a, target, level, cmd, rng, avoid);
        if (Rules.checkCommand(snapshot, a, smart) === '') cmd = smart;
      }
      out[a.id] = cmd;
      if (cmd.kind !== DEFEND) going.push(cmd.destination);
    }
    return out;
  },

  plan(snapshot, actor) {
    const target = Rules.playerOf(snapshot);
    const beh = actor.behavior ?? {};
    const roundIndex = snapshot.round;
    let kind = MOVE_ATTACK;
    let tid = '';

    const type = beh.type ?? 'APPROACH';
    if (type === 'GUARD_ALTERNATE') {
      // 第一轮防御，此后防御与进攻交替
      if (roundIndex % 2 === 1) return Rules.defendCommand(snapshot, actor);
    } else if (type === 'CYCLE') {
      const cycle = beh.cycle ?? [];
      const step = cycle.length > 0 ? cycle[(roundIndex - 1) % cycle.length] : MOVE_ATTACK;
      if (step === DEFEND) return Rules.defendCommand(snapshot, actor);
      if (step !== MOVE_ATTACK) {
        kind = TECHNIQUE;
        tid = step;
      }
    }
    if (isEmpty(target) || !target.alive) return Rules.defendCommand(snapshot, actor);

    // 秘技原地发动：轮到的那一招从现在站的地方够不着对手，就改成普通的走位出招，不对着空气放。
    if (kind === TECHNIQUE && !EnemyAI.covers(snapshot, actor, tid, target)) {
      kind = MOVE_ATTACK;
      tid = '';
    }

    // 预定行动不合法（气力不足、整弦等）时回退为防御，循环照常推进
    const probe = Rules.command(roundIndex, actor.id, kind, actor.pos, actor.facing, tid, target.id);
    if (Rules.checkCommand(snapshot, actor, probe) !== '') return Rules.defendCommand(snapshot, actor);

    const ai = Content.config().ai;
    const radius = Content.actorRadius();
    const arenaR = snapshot.arena.radius ?? 0.0;
    const start = actor.pos;
    const tpos = target.pos;
    const limit = Rules.moveLimit(actor, kind, tid);
    const desired = beh.desired ?? 1.3;
    const profile = Rules.attackProfile(actor, kind, tid);

    // 候选落点：原地、尝试达到期望距离的一点、十六个方向上的半程与全程
    const points = [start];
    if (limit > Geom.eps) {
      let dx = start[0] - tpos[0];
      let dy = start[1] - tpos[1];
      let d = Math.sqrt(dx * dx + dy * dy);
      if (d <= Geom.eps) {
        // 与目标重合：没有方向，沿自己朝向的反方向退开
        const back = Geom.dirOf(actor.facing + 180.0);
        dx = back[0];
        dy = back[1];
        d = 1.0;
      }
      const want = [tpos[0] + (dx / d) * desired, tpos[1] + (dy / d) * desired];
      points.push(Geom.clampMove(start, want, limit, arenaR, radius));
      const n = ai.ring_directions;
      for (let i = 0; i < n; i++) {
        const dir = Geom.dirOf((360.0 * i) / n);
        for (const frac of ai.ring_fractions) {
          const distM = limit * frac;
          const raw = [start[0] + dir[0] * distM, start[1] + dir[1] * distM];
          // 越界的候选直接剔除；界内的量化后可能略超移动上限，收回到合法为止
          if (Geom.insideArena(raw, arenaR, radius)) points.push(Geom.clampMove(start, raw, limit, arenaR, radius));
        }
      }
    }

    const mates = [];
    for (const m of Rules.living(snapshot, 1)) if (m.id !== actor.id) mates.push(m.pos);

    const seen = new Set();
    let best = null;
    let bestScore = -Infinity;
    for (const p of points) {
      const key = `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const facing = Geom.facingTo(p, tpos, actor.facing);
      const cmd = Rules.command(roundIndex, actor.id, kind, p, facing, tid, target.id);
      if (Rules.checkCommand(snapshot, actor, cmd) !== '') continue;
      let score = -ai.score_distance_per_m * Math.abs(Geom.dist(p, tpos) - desired);
      if (!isEmpty(profile) && Geom.circleHitsSector(tpos, radius, p, facing, profile.min_range, profile.max_range, profile.angle)) {
        score += ai.score_cover_bonus;
      }
      score -= ai.score_move_per_m * Geom.dist(start, p);
      for (const mp of mates) {
        if (Geom.dist(p, mp) < ai.crowd_distance) {
          score -= ai.score_crowd_penalty;
          break;
        }
      }
      if (score > bestScore + 1e-9) {
        bestScore = score;
        best = cmd;
      }
    }
    return best ?? Rules.defendCommand(snapshot, actor);
  },

  /** 站在原地、转向对手，这一招打不打得到它现在的位置。没有攻击的秘技算“打得到”。 */
  covers(snapshot, actor, techniqueId, target) {
    const profile = Rules.attackProfile(actor, TECHNIQUE, techniqueId);
    if (isEmpty(profile)) return true;
    const origin = actor.pos;
    const facing = Geom.facingTo(origin, target.pos, actor.facing);
    if (!Geom.circleHitsSector(target.pos, Content.actorRadius(), origin, facing, profile.min_range, profile.max_range, profile.angle)) {
      return false;
    }
    const obstacles = snapshot.arena.obstacles ?? [];
    return obstacles.length === 0 || !Geom.sightBlocked(origin, target.pos, obstacles);
  },

  /** 只看类别的显示用：把已锁定的指令归成“逼近 / 守距 / 拉开 / 防御 / 秘技名”。只影响显示。 */
  categoryOf(snapshot, actor, cmd) {
    if ((cmd.kind ?? '') === DEFEND) return '防御';
    if ((cmd.kind ?? '') === TECHNIQUE) return Content.nameOf(cmd.technique_id ?? '');
    const target = Rules.playerOf(snapshot);
    const before = Geom.dist(actor.pos, target.pos);
    const after = Geom.dist(cmd.destination, target.pos);
    if (after < before - 0.3) return '逼近';
    if (after > before + 0.3) return '拉开';
    return '守距';
  },
};
