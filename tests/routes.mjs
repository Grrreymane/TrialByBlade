// 用测试用的自动玩家（看得到对手指令的那个）在路线图上各走几局：三种兵器 × 四种走法 × 若干种子，看数值改动前后的走势。
// 用法：node tests/routes.mjs [起始种子=1] [几个种子=2] [打法]
//   打法不写：用看得到对手指令的自动玩家（只看流程和大致走势，它几乎不挨打）
//   打法写 direct / counter / read / smart：战斗换成不偷看的自动玩家（tests/fair_bot.js），量难度用这个（smart 最像摸清了门道的人）
import { DATA } from '../src/data.js';
import { Content } from '../src/core/content.js';
import { Rng } from '../src/core/rng.js';
import { RunLogic, PLANNING, END } from '../src/run/run_logic.js';
import { Bot } from './bot.js';
import { FairBot } from './fair_bot.js';

if (!Content.load(DATA)) throw new Error(Content.errors.join('\n'));
const first = Number(process.argv[2] ?? 1);
const count = Number(process.argv[3] ?? 2);
const style = process.argv[4] ?? '';

/** 路上的选择还是 Bot 那一套，战斗换成不偷看的打法。 */
function playFair(seed, weapon, policy) {
  const run = RunLogic.newRun(seed, weapon);
  const own = { ai: Rng.seedState(seed, 4) }; // 自动玩家自己的随机流，不动这一局的
  let rounds = 0;
  while (run.phase !== END) {
    if (run.phase === PLANNING) {
      const res = RunLogic.submit(run, FairBot.choose(run.combat.snapshot, style, own));
      if (!res.ok) return { run, error: res.error };
      if (++rounds > 600) return { run, error: '回合数超过保险上限' };
    } else {
      const err = Bot.handleNonCombat(run, { policy });
      if (err !== '') return { run, error: err };
    }
  }
  return { run, error: '' };
}
const ICON = { start: '战', battle: '战', elite: '强', trial: '掌', final: '决', rest: '歇', rest_final: '歇', shop: '铺', study: '习' };
const sum = {};
for (const w of ['W_SWORD', 'W_SPEAR', 'W_BOW']) {
  for (const policy of ['left', 'right', 'fights', 'calm']) {
    for (let seed = first; seed < first + count; seed++) {
      const t0 = Date.now();
      const r = style ? playFair(seed, w, policy) : Bot.playRun(seed, w, { policy });
      const res = r.run.result;
      const trail = r.run.path.map((id) => ICON[r.run.map.nodes[id].kind]).join('');
      const key = `${w} ${policy}`;
      sum[key] ??= { n: 0, win: 0, hp: 0 };
      sum[key].n += 1;
      if (res.outcome === 'VICTORY') {
        sum[key].win += 1;
        sum[key].hp += res.hp;
      }
      console.log(w.padEnd(8), policy.padEnd(6), '种子', String(seed).padStart(3), (res.outcome ?? r.error ?? '?').padEnd(8), '体力', String(res.hp ?? '').padStart(3), '回合', String(res.rounds ?? '').padStart(3),
        '胜场', res.battles_won, '银两', String(res.silver ?? '').padStart(3), trail, `${((Date.now() - t0) / 1000).toFixed(1)}s`);
    }
  }
}
console.log('—— 汇总（胜 / 局，赢的那些局平均剩多少体力）');
for (const k in sum) console.log(k.padEnd(16), `${sum[k].win} / ${sum[k].n}`, sum[k].win ? `体力 ${Math.round(sum[k].hp / sum[k].win)}` : '');
