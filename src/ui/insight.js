// 玩家凭规则就能算出来的事：一个对手这一回合最多走得到哪、够得着多远；自己这一手按大家现在站的位置够得着谁。
// 只读回合开始时的局面。对手这一回合已经定下的指令不经过这里——界面层拿不到它。
import { Content } from '../core/content.js';
import { Rules, MOVE_ATTACK, TECHNIQUE } from '../core/rules.js';

export const Insight = {
  /**
   * 这个人这一回合能选的每一种行动（防御不列）。只列现在合法的：气力不够的秘技、整弦时放不了的箭都不在里面。
   * 返回 [{kind, tid, name, cost, move, profile, reach}]。
   * move：这一手最多走多远；profile：出手的范围，不出手是 null；
   * reach：走到头再出手，最远够得着离它现在位置多远的人（量到对方的圆心：圆心在这个距离以内，就存在一种走法能打中）。不出手是 0。
   */
  options(snapshot, actor) {
    const out = [];
    const r = Content.actorRadius();
    const add = (kind, tid, name) => {
      const probe = Rules.command(snapshot.round, actor.id, kind, actor.pos, actor.facing, tid);
      if (Rules.checkCommand(snapshot, actor, probe) !== '') return;
      const move = Rules.moveLimit(actor, kind, tid);
      const p = Rules.attackProfile(actor, kind, tid);
      const hits = p.max_range !== undefined;
      out.push({ kind, tid, name, cost: Rules.costOf(kind, tid), move, profile: hits ? p : null, reach: hits ? move + p.max_range + r : 0 });
    };
    add(MOVE_ATTACK, '', '出招');
    for (const tid of [...(actor.techniques ?? []), actor.qinggong ?? '']) {
      if (tid) add(TECHNIQUE, tid, Content.nameOf(tid));
    }
    return out;
  },

  /** {move, reach}：这一回合最远走多远、最远够得着多远，都从它现在站的位置量。动不了是 0，出不了手是 0。 */
  reachOf(snapshot, actor) {
    let move = 0;
    let reach = 0;
    for (const o of Insight.options(snapshot, actor)) {
      move = Math.max(move, o.move);
      reach = Math.max(reach, o.reach);
    }
    return { move, reach };
  },

  /** 这一手按大家现在站的位置会选中谁（和结算用同一个选目标的办法）。对手一动就不一定了。 */
  coveredNow(snapshot, attacker, profile, origin, facing, preferred = '') {
    if (!profile || profile.max_range === undefined) return [];
    const candidates = snapshot.actors.filter((a) => a.alive).map((a) => ({ id: a.id, team: a.team, pos: a.pos, order: a.order }));
    return Rules.selectTargets(candidates, attacker.id, attacker.team, origin, facing, profile, preferred, snapshot.arena.obstacles ?? []);
  },
};
