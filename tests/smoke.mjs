// 最快的一遍：三种兵器 × 路线图上四种走法，各用看得见对手指令的自动玩家走一局（种子 1）。细的看 tests/routes.mjs。
import { DATA } from '../src/data.js';
import { Content } from '../src/core/content.js';
import { Bot } from './bot.js';
if (!Content.load(DATA)) { console.log('内容错误', Content.errors); process.exit(1); }
let wins = 0;
for (const w of Content.weaponIds()) {
  for (const policy of ['left', 'right', 'fights', 'calm']) {
    const r = Bot.playRun(1, w, { policy });
    const res = r.run.result;
    if (res.outcome === 'VICTORY') wins++;
    console.log(Content.nameOf(w), policy, r.guard_hit ? 'GUARD ' + r.error : (res.outcome === 'VICTORY' ? '通关' : `止于第 ${res.stage} 站`), `胜 ${res.battles_won}，体力 ${res.hp}，回合 ${res.rounds}`);
  }
}
console.log(`通关 ${wins} / 12`);
