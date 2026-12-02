// 对手“走得到哪、够得着多远”的算法：界面上画的圈必须和规则说的是同一回事。
import { readFileSync, readdirSync } from 'node:fs';
import { test } from './kit.mjs';
import { Content } from '../src/core/content.js';
import { Geom } from '../src/core/geom.js';
import { Rules, MOVE_ATTACK } from '../src/core/rules.js';
import { CombatSetup } from '../src/core/combat_setup.js';
import { Insight } from '../src/ui/insight.js';

function duel(enemyId, playerWeapon = 'W_SWORD', loadout = {}) {
  const me = CombatSetup.playerActor(playerWeapon, 100, 100, loadout);
  const foe = CombatSetup.enemyActor(enemyId, 1, 'hp_trial');
  me.pos = [0, -3];
  foe.pos = [0, 0];
  return { snap: CombatSetup.custom(12, [me, foe]), me, foe };
}

/** 这个对手用“走位出招”打不打得到站在 target 的人：把一圈方向、几种步长都试一遍。 */
function basicCanHit(snap, foe, target) {
  const r = Content.actorRadius();
  for (let deg = 0; deg < 360; deg += 0.5) {
    const d = Geom.dirOf(deg);
    for (const k of [1, 0.75, 0.5, 0.25, 0]) {
      const raw = [foe.pos[0] + d[0] * foe.move * k, foe.pos[1] + d[1] * foe.move * k];
      const p = Geom.clampMove(foe.pos, raw, foe.move, snap.arena.radius, r);
      const facing = Geom.facingTo(p, target, foe.facing);
      const cmd = Rules.command(snap.round, foe.id, MOVE_ATTACK, p, facing);
      if (Rules.checkCommand(snap, foe, cmd) !== '') continue;
      if (Geom.circleHitsSector(target, r, p, facing, foe.basic.min_range, foe.basic.max_range, foe.basic.angle)) return true;
    }
  }
  return false;
}

test('对手够得着多远：圈的大小', (t) => {
  const r = Content.actorRadius();
  const { snap, foe } = duel('E_SWORD');
  const got = Insight.reachOf(snap, foe);
  t.near(got.move, foe.move, '门徒走得到多远');
  t.near(got.reach, foe.move + foe.basic.max_range + r, '门徒够得着多远');

  // 整弦的弓手：这一回合放不了箭，也走不了
  const bow = duel('E_BOW');
  bow.foe.bow_recovery = 1;
  t.same(Insight.reachOf(bow.snap, bow.foe), { move: 0, reach: 0 }, '整弦的弓手');
  t.eq(Insight.options(bow.snap, bow.foe).length, 0, '整弦的弓手没有可选的行动');

  // 掌门：气够不够决定秘技在不在单子里；够得着多远取所有出手方式里最远的
  const m = duel('M_SPEAR');
  const afford = (qi) => ['', ...Content.enemy('M_SPEAR').techniques.filter((id) => Content.technique(id).cost <= qi)];
  m.foe.qi = 1;
  t.same(Insight.options(m.snap, m.foe).map((o) => o.tid), [''], '气力 1 的掌门只能出招');
  m.foe.qi = 2;
  t.same(Insight.options(m.snap, m.foe).map((o) => o.tid), afford(2), '气力 2 的掌门：两点气的招在单子里，三点的不在');
  t.ok(!afford(2).includes('T_SP_THRUST') && afford(2).length > 1, '（确实有两点气的招、破阵刺要三点）');
  m.foe.qi = 3;
  t.same(Insight.options(m.snap, m.foe).map((o) => o.tid), afford(3), '气力 3 的掌门都能用');
  const thrust = Content.technique('T_SP_THRUST').attack.max_range;
  t.near(Insight.reachOf(m.snap, m.foe).reach, Math.max(m.foe.move + m.foe.basic.max_range, thrust) + r, '掌门够得着多远');

  // 玩家自己带轻功：走得到的范围按轻功算，够得着还是按兵器
  const q = duel('E_SWORD', 'W_SWORD', { qinggong: 'Q_WINDSTEP' });
  const mine = Insight.reachOf(q.snap, q.me);
  t.near(mine.move, Content.technique('Q_WINDSTEP').move_max, '带轻功走得到多远');
  t.near(mine.reach, q.me.move + q.me.basic.max_range + r, '带轻功够得着多远');
});

test('对手够得着多远：圈里真打得到，圈外真打不到', (t) => {
  for (const id of ['E_SWORD', 'E_SPEAR', 'E_GUARD', 'E_BOW']) {
    const { snap, foe } = duel(id);
    const reach = Insight.reachOf(snap, foe).reach;
    for (const deg of [0, 37, 90, 201, 315]) {
      const d = Geom.dirOf(deg);
      const inside = [foe.pos[0] + d[0] * (reach - 0.05), foe.pos[1] + d[1] * (reach - 0.05)];
      const outside = [foe.pos[0] + d[0] * (reach + 0.05), foe.pos[1] + d[1] * (reach + 0.05)];
      t.ok(basicCanHit(snap, foe, inside), `${id} 方向 ${deg}：圈里 5 厘米处应该打得到`);
      t.ok(!basicCanHit(snap, foe, outside), `${id} 方向 ${deg}：圈外 5 厘米处应该打不到`);
    }
  }
});

test('自己这一手按现在的站位够得着谁', (t) => {
  const { snap, me, foe } = duel('E_SWORD');
  foe.pos = [0, -1.5];
  const toward = Geom.facingTo(me.pos, foe.pos, 0);
  t.same(Insight.coveredNow(snap, me, me.basic, me.pos, toward), ['e1'], '面朝对手，一米半');
  t.same(Insight.coveredNow(snap, me, me.basic, me.pos, (toward + 180) % 360), [], '背对对手');
  foe.pos = [0, 2];
  t.same(Insight.coveredNow(snap, me, me.basic, me.pos, toward), [], '太远');
  t.same(Insight.coveredNow(snap, me, null, me.pos, toward), [], '不出手的行动');
  foe.pos = [0, -1.5];
  foe.alive = false;
  t.same(Insight.coveredNow(snap, me, me.basic, me.pos, toward), [], '已经退场的不算');
});

test('战斗界面拿不到对手这一回合定下的指令', (t) => {
  // 打算是藏着的：战斗界面和画面层的源码里不该出现“锁定的指令”、敌方决策、整回合试算这些东西
  const root = new URL('../src/', import.meta.url);
  const files = ['ui/hud.js', 'ui/insight.js', ...readdirSync(new URL('view/', root)).filter((f) => f.endsWith('.js')).map((f) => 'view/' + f)];
  const banned = [/\blocked\b/, /EnemyAI/, /enemy_ai/, /planAll/, /resolveRound/, /run_logic/];
  for (const f of files) {
    const src = readFileSync(new URL(f, root), 'utf8');
    for (const re of banned) t.ok(!re.test(src), `${f} 里不该出现 ${re}`);
  }
  t.ok(files.length > 5, `查了 ${files.length} 个文件`);
  // 交给战斗界面的那个对象里只有：标题、当前局面、提交指令
  const main = readFileSync(new URL('main.js', root), 'utf8');
  const m = main.match(/const session = \{([\s\S]*?)\n    \};/);
  t.ok(!!m, '找得到交给战斗界面的 session');
  const keys = [...(m?.[1] ?? '').matchAll(/^\s{6}(\w+)\s*:/gm)].map((x) => x[1]);
  t.same(keys, ['title', 'subtitle', 'snapshot', 'submit'], 'session 里有什么');
});
