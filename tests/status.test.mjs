// 辅助秘技和“持续几回合的状态”：定身、封技、强化、化解、反击、恢复、削气；玩家的秘技先手。
import { test } from './kit.mjs';
import { Content } from '../src/core/content.js';
import { Rules, MOVE_ATTACK, DEFEND, TECHNIQUE, CONTINUE, VICTORY } from '../src/core/rules.js';
import { CombatSetup } from '../src/core/combat_setup.js';
import { EnemyAI } from '../src/ai/enemy_ai.js';

const ALL = ['C_PIN', 'C_SHADOW', 'C_TAUNT', 'C_DRAIN', 'C_EVADE', 'C_COUNTER', 'C_POWER', 'C_WALL', 'C_SWIFT', 'C_SALVE', 'T_SW_POINT'];
function scene({ foe = 'E_SWORD', foePos = [0, 2], techs = ALL, qi = 8, foeQi = 2, hp = 100 } = {}) {
  const me = CombatSetup.playerActor('W_SWORD', hp, 100, { techniques: techs, qinggong: 'Q_WINDSTEP', passives: [] });
  const f = CombatSetup.enemyActor(foe, 1, 'hp_trial');
  me.pos = [0, 0];
  me.facing = 90;
  me.qi = qi;
  f.pos = foePos;
  f.facing = 270;
  f.qi = foeQi;
  return CombatSetup.custom(10, [me, f]);
}
const me = (s) => Rules.playerOf(s);
const foe = (s) => s.actors.find((a) => a.team === 1);
const cast = (s, tid, facing = 90) => Rules.command(s.round, 'player', TECHNIQUE, me(s).pos, facing, tid);
const stay = (s, a) => Rules.defendCommand(s, a);
const hitMe = (s) => Rules.command(s.round, 'e1', MOVE_ATTACK, foe(s).pos, 270);
const step = (s, pc, ec) => {
  const r = Rules.resolveRound(s, pc, { e1: ec }, {});
  if (!r.ok) throw new Error('指令被拒：' + r.error);
  return { ...r, next: Rules.nextRound(r.state) };
};
const dmg = (r, target) => r.events.filter((e) => e.t === 'DAMAGE' && e.target === target).reduce((n, e) => n + e.amount, 0);

test('状态：定身——下一回合动不了，照样能出手；到时间就解', (t) => {
  let s = scene();
  let r = step(s, cast(s, 'C_PIN'), stay(s, foe(s)));
  s = r.next;
  t.eq(Rules.statusOf(foe(s), 'root'), 1, '狮子吼：定身 1 回合');
  t.eq(Rules.moveOf(foe(s)), 0, '定身时走不了');
  t.eq(Rules.checkCommand(s, foe(s), Rules.command(s.round, 'e1', MOVE_ATTACK, [0.5, 2], 270)), 'E_RANGE', '想走会被拒');
  t.eq(Rules.checkCommand(s, foe(s), hitMe(s)), '', '原地出手可以');
  const plan = EnemyAI.planAll(s, null).e1;
  t.eq(Rules.checkCommand(s, foe(s), plan), '', '对手的 AI 被定身时给的指令是合法的');
  t.ok(plan.kind !== DEFEND || true, '（不强求它出手）');
  r = step(s, stay(s, me(s)), plan);
  t.ok(!r.events.some((e) => e.t === 'FALLBACK'), '没有因为不合法被改成防御');
  s = r.next;
  t.eq(Rules.statusOf(foe(s), 'root'), 0, '一回合后解了');
  t.ok(!('status' in foe(s)), '状态清空后不留字段');
  // 封穴指两回合
  s = scene();
  s = step(s, cast(s, 'C_SHADOW'), stay(s, foe(s))).next;
  t.eq(Rules.statusOf(foe(s), 'root'), 2, '封穴指：定身 2 回合');
  s = step(s, stay(s, me(s)), stay(s, foe(s))).next;
  t.eq(Rules.statusOf(foe(s), 'root'), 1, '过一回合还剩 1');
  // 玩家被定身：轻功用不了
  s = scene();
  me(s).status = { root: 1 };
  t.eq(Rules.checkCommand(s, me(s), Rules.command(s.round, 'player', TECHNIQUE, [1, 0], 90, 'Q_WINDSTEP')), 'E_PINNED', '定身时轻功用不了');
  t.eq(Rules.checkCommand(s, me(s), cast(s, 'T_SW_POINT')), '', '定身时原地的秘技能用');
});

test('状态：封技、削气', (t) => {
  let s = scene({ foe: 'M_SWORD', foeQi: 5 });
  let r = step(s, cast(s, 'C_TAUNT'), stay(s, foe(s)));
  s = r.next;
  t.eq(Rules.statusOf(foe(s), 'silence'), 2, '锁脉手：封技 2 回合');
  const tid = foe(s).techniques[0];
  t.eq(Rules.checkCommand(s, foe(s), Rules.command(s.round, 'e1', TECHNIQUE, foe(s).pos, 270, tid)), 'E_SILENCED', '被封技时秘技用不了');
  t.eq(Rules.checkCommand(s, foe(s), hitMe(s)), '', '普通出招可以');
  for (let seed = 1; seed <= 20; seed++) {
    const plan = EnemyAI.planAll(s, { ai: seed * 7919 }).e1;
    t.eq(Rules.checkCommand(s, foe(s), plan), '', `种子 ${seed}：被封技的掌门给的指令合法`);
  }
  s = scene({ foe: 'M_SWORD', foeQi: 5 });
  r = step(s, cast(s, 'C_DRAIN'), stay(s, foe(s)));
  const gain = Content.config().combat.qi_gain_defend;
  t.eq(foe(r.state).qi, 5 + gain - 3, '散气掌：回完气再扣 3');
  s = scene({ foe: 'M_SWORD', foeQi: 0 });
  r = step(s, cast(s, 'C_DRAIN'), stay(s, foe(s)));
  t.eq(foe(r.state).qi, 0, '气不会扣成负的');
});

test('状态：攻、守、身法的强化从下一回合起算，足数三回合', (t) => {
  const cfg = Content.config().status;
  let s = scene();
  const plain = dmg(step(s, Rules.command(1, 'player', MOVE_ATTACK, [0, 0.6], 90), stay(s, foe(s))), 'e1');
  let r = step(s, cast(s, 'C_POWER'), stay(s, foe(s)));
  s = r.next;
  t.eq(Rules.statusOf(me(s), 'atk'), 3, '开山劲：3 回合');
  for (let k = 3; k >= 1; k--) {
    t.eq(Rules.statusOf(me(s), 'atk'), k, `还剩 ${k} 回合`);
    r = step(s, Rules.command(s.round, 'player', MOVE_ATTACK, me(s).pos, 90), stay(s, foe(s)));
    s = r.next;
  }
  t.eq(Rules.statusOf(me(s), 'atk'), 0, '三回合后没了');
  // 伤害
  s = scene();
  s = step(s, cast(s, 'C_POWER'), stay(s, foe(s))).next;
  const strong = dmg(step(s, Rules.command(s.round, 'player', MOVE_ATTACK, [0, 0.6], 90), stay(s, foe(s))), 'e1');
  const base = Content.weapon('W_SWORD').damage;
  const half = Content.config().combat.defend_damage_mult;
  t.eq(plain, Math.ceil(base * half - 1e-9), '没强化时（对手在防御）');
  t.eq(strong, Math.ceil(base * cfg.atk_mult * half - 1e-9), '开山劲之后');
  // 守
  s = scene();
  const raw = dmg(step(s, stay(s, me(s)), hitMe(s)), 'player');
  s = step(s, cast(s, 'C_WALL'), stay(s, foe(s))).next;
  const walled = dmg(step(s, stay(s, me(s)), hitMe(s)), 'player');
  const fd = Content.enemy('E_SWORD').damage;
  t.eq(raw, Math.ceil(fd * half - 1e-9), '防御时挨一下');
  t.eq(walled, Math.ceil(fd * half * cfg.def_mult - 1e-9), '铁布衫加防御');
  // 身法
  s = scene();
  s = step(s, cast(s, 'C_SWIFT'), stay(s, foe(s))).next;
  t.near(Rules.moveOf(me(s)), Content.weapon('W_SWORD').move + cfg.move_bonus, '草上飞：多走一截');
  const far = Content.weapon('W_SWORD').move + cfg.move_bonus - 0.01;
  t.eq(Rules.checkCommand(s, me(s), Rules.command(s.round, 'player', MOVE_ATTACK, [Math.round(-far * 100) / 100, 0], 90)), '', '走得到平时走不到的地方');
});

test('化解、反击、恢复', (t) => {
  // 金蝉脱壳：这一回合挨的打不算数
  let s = scene();
  let r = step(s, cast(s, 'C_EVADE'), hitMe(s));
  t.eq(dmg(r, 'player'), 0, '金蝉脱壳：没掉体力');
  t.ok(r.events.some((e) => e.t === 'EVADE' && e.actor === 'player'), '有化解的记录');
  t.eq(me(r.state).hp, 100, '体力没变');
  // 借力打力：少挨一半，够得着就打回去
  s = scene({ foePos: [0, 1.5] });
  r = step(s, cast(s, 'C_COUNTER'), hitMe(s));
  const fd = Content.enemy('E_SWORD').damage;
  t.eq(dmg(r, 'player'), Math.ceil(fd * 0.5 - 1e-9), '借力打力：少挨一半');
  t.eq(dmg(r, 'e1'), Content.weapon('W_SWORD').damage, '借力打力：照普通出招的伤害打回去');
  t.ok(r.events.some((e) => e.t === 'DAMAGE' && e.counter), '记成反击');
  // 够不着的（弓手隔着老远射）不反击
  s = scene({ foe: 'E_BOW', foePos: [0, 4.5] });
  r = step(s, cast(s, 'C_COUNTER'), hitMe(s));
  t.ok(dmg(r, 'player') > 0, '弓手射中了');
  t.eq(dmg(r, 'e1'), 0, '够不着，不反击');
  // 对手没打过来：白费气
  s = scene();
  r = step(s, cast(s, 'C_COUNTER'), stay(s, foe(s)));
  t.eq(dmg(r, 'e1'), 0, '对手没出手就没有反击');
  // 金创药：先挨打再回，不超过上限
  s = scene({ hp: 50 });
  r = step(s, cast(s, 'C_SALVE'), hitMe(s));
  const heal = Content.technique('C_SALVE').heal;
  // 运功时挨了普通出招，算“打断”，这一下加成
  const hit = Math.ceil(fd * Content.config().combat.crit.mult - 1e-9);
  t.ok(r.events.some((e) => e.t === 'DAMAGE' && e.target === 'player' && e.crit === 'interrupt'), '运功挨打记成打断');
  t.eq(me(r.state).hp, 50 - hit + heal, '金创药：挨完打再回');
  s = scene({ hp: 95 });
  r = step(s, cast(s, 'C_SALVE'), stay(s, foe(s)));
  t.eq(me(r.state).hp, 100, '不超过上限');
});

test('先手：玩家的秘技按对手回合开始时的位置算', (t) => {
  // 对手这一回合要走开：点雪刺照样打中
  let s = scene({ foePos: [0, 2.2] });
  const away = Rules.command(1, 'e1', MOVE_ATTACK, [2, 3.4], 270);
  t.eq(Rules.checkCommand(s, foe(s), away), '', '对手走开是合法的一手');
  let r = step(s, cast(s, 'T_SW_POINT'), away);
  t.eq(dmg(r, 'e1'), Content.technique('T_SW_POINT').attack.damage, '走开了也打中');
  t.same(foe(r.state).pos, [2, 3.4], '没被打倒的对手照样走到它要去的地方');
  // 普通出招没有先手：对手走开就落空
  r = step(s, Rules.command(1, 'player', MOVE_ATTACK, [0, 0.5], 90), away);
  t.eq(dmg(r, 'e1'), 0, '普通出招：对手走开就打不着');
  // 定身也是先手
  r = step(s, cast(s, 'C_PIN'), away);
  t.eq(Rules.statusOf(foe(r.state), 'root'), 1, '狮子吼：对手走开了也定得住');
  // 这一下就打倒的对手：来不及动、来不及出手
  s = scene({ foePos: [0, 1.5] });
  foe(s).hp = 10;
  r = step(s, cast(s, 'T_SW_POINT'), hitMe(s));
  t.eq(r.outcome, VICTORY, '打倒了');
  t.eq(dmg(r, 'player'), 0, '被先手打倒的对手没来得及出手');
  t.same(foe(r.state).pos, [0, 1.5], '也没来得及动');
  // 关掉这条规则（旧数据就是这样）：回到大家同时
  const cfg = Content.config().combat;
  cfg.technique_first = false;
  try {
    s = scene({ foePos: [0, 2.2] });
    r = step(s, cast(s, 'T_SW_POINT'), away);
    t.eq(dmg(r, 'e1'), 0, '没有先手时，对手走开就落空');
    t.ok(!r.events.some((e) => e.t === 'FIRST'), '没有先手的记录');
  } finally {
    cfg.technique_first = true;
  }
  // 对手的秘技也一样先手：玩家走开躲不掉，化解才躲得掉
  s = scene({ foe: 'M_SWORD', foePos: [0, 1.5], foeQi: 6 });
  const tid = 'T_SW_DASH';
  const out = Rules.command(1, 'player', MOVE_ATTACK, [-2.4, -1], 90);
  t.eq(Rules.checkCommand(s, me(s), out), '', '玩家走开合法');
  r = step(s, out, Rules.command(1, 'e1', TECHNIQUE, [0, 1.5], 270, tid));
  t.ok(dmg(r, 'player') > 0, '掌门的秘技先手：走开也挨打');
  r = step(s, cast(s, 'C_EVADE'), Rules.command(1, 'e1', TECHNIQUE, [0, 1.5], 270, tid));
  t.eq(dmg(r, 'player'), 0, '金蝉脱壳化解得掉');
  // 两边都放秘技：同时，谁也拦不住谁
  me(s).hp = 5;
  foe(s).hp = 5;
  r = step(s, cast(s, 'T_SW_POINT'), Rules.command(1, 'e1', TECHNIQUE, [0, 1.5], 270, tid));
  t.ok(dmg(r, 'player') > 0 && dmg(r, 'e1') > 0, '两边的秘技都放出来了');
  // 玩家普通出招、被掌门的秘技先手打倒：这一下出不来
  s = scene({ foe: 'M_SWORD', foePos: [0, 1.5], foeQi: 6, hp: 5 });
  r = step(s, Rules.command(1, 'player', MOVE_ATTACK, [0, 0.2], 90), Rules.command(1, 'e1', TECHNIQUE, [0, 1.5], 270, tid));
  t.eq(dmg(r, 'e1'), 0, '被先手打倒，普通出招没出来');
  t.same(me(r.state).pos, [0, 0], '也没走成');
});
