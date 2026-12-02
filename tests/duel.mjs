// 单挑台：不偷看的自动玩家对上某个对手、某一档打法，各打若干场，看胜率和剩多少体力。
// 用法：node tests/duel.mjs [场数=40] [对手=M_SWORD,M_SPEAR,M_BOW] [玩家兵器=W_SWORD,W_SPEAR,W_BOW]
import { DATA } from '../src/data.js';
import { Content } from '../src/core/content.js';
import { Rules, CONTINUE, VICTORY } from '../src/core/rules.js';
import { Rng } from '../src/core/rng.js';
import { CombatSetup } from '../src/core/combat_setup.js';
import { EnemyAI } from '../src/ai/enemy_ai.js';
import { FairBot } from './fair_bot.js';

if (!Content.load(DATA)) throw new Error(Content.errors.join('\n'));

/** 打一场。返回 {win, hp（玩家剩的）, foeHp, rounds, ms（对手想一回合平均多少毫秒）}。 */
/**
 * 可选：hp 玩家带多少体力上场（默认 100）；techs 除起手秘技外再带哪几张；passives 带哪几门心法；
 *   level 不写就用数据里这位对手在这个场合（hpKey）的档；写了就是纯的那一档——
 *   sharp（抢位的成数）只有明着给才算，不然第 2 档就是回回抢位。
 */
export function duel({ weapon, foeId, level, style, seed, hpKey = 'hp_trial', radius = 10, maxRounds = 60, atk, def, sharp, hp = 100, techs = [], passives = [] }) {
  const loadout = { techniques: [Content.weapon(weapon).start_technique, ...techs], qinggong: Content.config().player.default_qinggong, passives };
  const me = CombatSetup.playerActor(weapon, hp, 100, loadout);
  const foe = CombatSetup.enemyActor(foeId, 1, hpKey);
  if (level !== undefined) {
    foe.behavior.level = level;
    delete foe.behavior.sharp;
  }
  if (sharp !== undefined) foe.behavior.sharp = sharp;
  if (level === 1) foe.behavior = { ...Content.enemy(foeId).behavior, ...(LEGACY[foeId] ?? {}), level: 1 };
  if (atk !== undefined) foe.atk = atk;
  if (def !== undefined) foe.def = def;
  // 开局站位：隔着 5～6 米，角度跟着种子变
  const rs = { ai: Rng.seedState(seed, 2) };
  const rp = { ai: Rng.seedState(seed, 3) };
  const ang = (seed * 47) % 360;
  const d = Geom2(ang);
  me.pos = [Math.round(-d[0] * 280) / 100, Math.round(-d[1] * 280) / 100];
  foe.pos = [Math.round(d[0] * 280) / 100, Math.round(d[1] * 280) / 100];
  let snap = CombatSetup.custom(radius, [me, foe]);
  let ms = 0;
  let rounds = 0;
  for (; rounds < maxRounds; rounds++) {
    const t0 = performance.now();
    const locked = EnemyAI.planAll(snap, rs);
    ms += performance.now() - t0;
    const cmd = FairBot.choose(snap, style, rp);
    const res = Rules.resolveRound(snap, cmd, locked, {});
    if (!res.ok) throw new Error('玩家指令被拒：' + res.error);
    if (res.outcome !== CONTINUE) {
      const p = Rules.playerOf(res.state);
      return { win: res.outcome === VICTORY, hp: p.hp, foeHp: res.state.actors.find((a) => a.team === 1).hp, rounds: rounds + 1, ms: ms / (rounds + 1) };
    }
    snap = Rules.nextRound(res.state);
  }
  const p = Rules.playerOf(snap);
  return { win: false, draw: true, hp: p.hp, foeHp: snap.actors.find((a) => a.team === 1).hp, rounds, ms: ms / rounds };
}
const Geom2 = (deg) => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
/** 第 1 档时掌门照 0.2.0 的老打法（四拍一轮）。 */
const LEGACY = {
  M_SWORD: { type: 'CYCLE', cycle: ['MOVE_ATTACK', 'T_SW_DASH', 'DEFEND', 'T_SW_SWEEP'] },
  M_SPEAR: { type: 'CYCLE', cycle: ['MOVE_ATTACK', 'T_SP_THRUST', 'DEFEND', 'T_SP_SWEEP'] },
  M_BOW: { type: 'CYCLE', cycle: ['MOVE_ATTACK', 'T_BOW_FOCUS', 'T_BOW_POWER', 'DEFEND'] },
};

if (/(^|[\\/])duel\.mjs$/.test(process.argv[1])) { // 只在直接运行这个文件时跑整张表（别的脚本名字里带 duel 不算）
  const n = Number(process.argv[2] ?? 40);
  const foes = (process.argv[3] ?? 'M_SWORD,M_SPEAR,M_BOW').split(',');
  const weapons = (process.argv[4] ?? 'W_SWORD,W_SPEAR,W_BOW').split(',');
  for (const foeId of foes) {
    console.log(`\n对手 ${Content.enemy(foeId).name}（${foeId}）　每格：玩家胜率 / 玩家平均剩余体力 / 对手平均剩余体力 / 平均回合`);
    for (const style of ['direct', 'counter', 'read']) {
      const cells = [];
      let think = 0;
      for (const level of [1, 2, 3]) {
        let win = 0, hp = 0, fhp = 0, rounds = 0, draws = 0;
        for (let i = 0; i < n; i++) {
          const r = duel({ weapon: weapons[i % weapons.length], foeId, level, style, seed: i + 1 });
          win += r.win ? 1 : 0; hp += r.hp; fhp += r.foeHp; rounds += r.rounds; draws += r.draw ? 1 : 0;
          if (level === 3) think += r.ms / n;
        }
        cells.push(`档${level}: ${String(Math.round((100 * win) / n)).padStart(3)}% ${String(Math.round(hp / n)).padStart(3)} ${String(Math.round(fhp / n)).padStart(3)} ${(rounds / n).toFixed(1).padStart(5)}${draws ? ` 平${draws}` : ''}`);
      }
      console.log(`  玩家 ${style.padEnd(8)} ${cells.join('   ')}   （第 3 档想一回合 ${think.toFixed(1)} 毫秒）`);
    }
  }
}
