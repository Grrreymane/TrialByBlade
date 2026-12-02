// 开发用入口：在正式入口之外，把测试用的自动玩家挂到页面上，给 tools/drive.mjs 用。不进正式版本。
import './main.js';
import { Bot } from '../tests/bot.js';
import { Rules } from './core/rules.js';
import { RunLogic } from './run/run_logic.js';

globalThis.__bot = Bot;
globalThis.__rules = Rules;
globalThis.__runLogic = RunLogic;

// 只为了看页面：用规则把这一局往前推（不在浏览器里真打），走完 nodes 个节点后回到“路上”那一页。
globalThis.__dev = {
  advance(app, nodes) {
    const run = app.run;
    const target = run.stage + nodes;
    let guard = 0;
    while (run.phase !== RunLogic.END && run.stage < target && guard++ < 4000) {
      if (run.phase === RunLogic.PLANNING) RunLogic.submit(run, Bot.choose(run.combat.snapshot, run.combat.locked));
      else Bot.handleNonCombat(run, { policy: 'left' });
    }
    app.save();
    app.go();
  },
};
