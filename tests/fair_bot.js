// 不偷看的自动玩家：只读回合开始的局面，不拿对手这一回合定下的指令。用来量对手的三档打法各有多难、调数值。
// 三种打法：
//   direct   直来直去：走到合适的距离，朝对手现在站的地方出手（不动脑子的玩家）
//   counter  认定对手会“直追”，专门针对那一手（看穿了第 1 档对手的玩家；遇上会抢位的对手就会吃亏）
//   read     和第 3 档对手用同一套推演（mind.js 的 read）
import { Rules } from '../src/core/rules.js';
import { Geom } from '../src/core/geom.js';
import { EnemyAI } from '../src/ai/enemy_ai.js';
import { Mind } from '../src/ai/mind.js';

export const FairBot = {
  choose(snapshot, style, rng = null) {
    const me = Rules.playerOf(snapshot);
    const foes = Rules.living(snapshot, 1);
    if (foes.length === 0) return Rules.defendCommand(snapshot, me);
    // 盯离得最近的那个
    let foe = foes[0];
    for (const f of foes) if (Geom.dist(f.pos, me.pos) < Geom.dist(foe.pos, me.pos)) foe = f;
    const base = Mind.direct(snapshot, me, foe);
    let cmd = base;
    if (style === 'counter') cmd = Mind.answer(snapshot, me, foe, base, EnemyAI.plan(snapshot, foe));
    else if (style === 'read') cmd = Mind.plan(snapshot, me, foe, 3, base, rng);
    return Rules.checkCommand(snapshot, me, cmd) === '' ? cmd : Rules.defendCommand(snapshot, me);
  },
};
