// 开发用入口：在正式入口之外，把测试用的自动玩家挂到页面上，给 tools/drive.mjs 用。不进正式版本。
import './main.js';
import { Bot } from '../tests/bot.js';
import { Rules } from './core/rules.js';
import { RunLogic } from './run/run_logic.js';

globalThis.__bot = Bot;
globalThis.__rules = Rules;
globalThis.__runLogic = RunLogic;
