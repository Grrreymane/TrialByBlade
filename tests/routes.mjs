// 用测试用的自动玩家把 12 条标准路线各跑一遍（三种兵器 × 两处岔路各两种走法），看数值改动前后的走势。
// 用法：node tests/routes.mjs [种子]
import { DATA } from '../src/data.js';
import { Content } from '../src/core/content.js';
import { Bot } from './bot.js';

if (!Content.load(DATA)) throw new Error(Content.errors.join('\n'));
const seed = Number(process.argv[2] ?? 1);
let wins = 0;
for (const w of ['W_SWORD', 'W_SPEAR', 'W_BOW']) {
  for (const br of ['AA', 'AB', 'BA', 'BB']) {
    const r = Bot.playRun(seed, w, { 2: br[0], 4: br[1] });
    const res = r.run ? r.run.result : r.result ?? r;
    if (res.outcome === 'VICTORY') wins += 1;
    console.log(w, br, res.outcome, 'hp', res.hp, 'rounds', res.rounds, 'stage', res.stage);
  }
}
console.log('wins', wins, '/ 12');
