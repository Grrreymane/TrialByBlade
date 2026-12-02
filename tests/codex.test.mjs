// 技能图鉴列的东西要和“一局里真能学到的”是同一份：不多不少。
import { test } from './kit.mjs';
import { Content } from '../src/core/content.js';
import { RunLogic } from '../src/run/run_logic.js';
import { codexGroups } from '../src/ui/codex.js';

test('图鉴：列的就是学得到的全部，不多不少', (t) => {
  const groups = codexGroups();
  const all = groups.flatMap((g) => g.ids);
  t.eq(new Set(all).size, all.length, '没有重复的条目');
  for (const id of all) t.ok(Content.isTechnique(id) || Content.isPassive(id), `${id} 是数据里有的东西`);
  // 数据里每一样秘技、轻功、心法都在图鉴里
  for (const id of Object.keys(Content.techniques())) t.ok(all.includes(id), `秘技 / 轻功 ${id} 在图鉴里`);
  for (const id of Content.passiveIds()) t.ok(all.includes(id), `心法 ${id} 在图鉴里`);
  t.eq(all.length, Object.keys(Content.techniques()).length + Content.passiveIds().length, '图鉴里没有多出来的');
  // 每把兵器：开局会的 + 这一局还能学的，正好是图鉴里“这把兵器的秘技 + 轻功 + 心法”
  for (const w of Content.weaponIds()) {
    const run = RunLogic.newRun(1, w);
    const reach = new Set([...run.learned.techniques, ...run.learned.qinggong, ...RunLogic.unlearned(run, 'technique'), ...RunLogic.unlearned(run, 'passive')]);
    const shown = new Set(groups.filter((g) => g.weapon === '' || g.weapon === w).flatMap((g) => g.ids));
    t.same([...shown].sort(), [...reach].sort(), `${w}：图鉴上学得到的和规则里学得到的一样`);
    const own = groups.find((g) => g.weapon === w);
    t.ok(own.ids.includes(Content.weapon(w).start_technique), `${w} 的起手秘技在它那一组里`);
    t.ok(own.ids.every((id) => Content.technique(id).weapon === w), `${w} 那一组里都是它的秘技`);
  }
  t.ok(groups.find((g) => g.key === 'qinggong').ids.includes(Content.config().player.default_qinggong), '默认轻功在轻功那一组');
});
