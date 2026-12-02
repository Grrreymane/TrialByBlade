import { DATA } from '../src/data.js';
import { Content } from '../src/core/content.js';
import { Bot } from './bot.js';
if (!Content.load(DATA)) { console.log('内容错误', Content.errors); process.exit(1); }
let wins = 0;
for (const w of Content.weaponIds()) {
  for (const br of [['A','A'],['A','B'],['B','A'],['B','B']]) {
    const r = Bot.playRun(1, w, { 2: br[0], 4: br[1] });
    const res = r.run.result;
    if (res.outcome === 'VICTORY') wins++;
    console.log(Content.nameOf(w), br.join(''), r.guard_hit ? 'GUARD ' + r.error : (res.outcome === 'VICTORY' ? '通关' : `止于第 ${res.stage} 战`), `胜 ${res.battles_won}，体力 ${res.hp}，回合 ${res.rounds}`);
  }
}
console.log(`通关 ${wins} / 12`);
