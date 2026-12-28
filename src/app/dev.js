// 开发页：直接开一场。dev.html?hero=tiger&ch=0&depth=2&kind=battle&seed=1&manual=1（manual：时间由脚本一帧帧推）
import css from '../ui/style.css';
import { h } from '../ui/dom.js';
import { Stage } from '../view/stage.js';
import { BattleView } from '../view/battle_view.js';
import { Hud } from '../ui/hud.js';
import { Fight } from './fight.js';
import { planFor, START, BOSS, RIVAL, SCENES } from '../game/plans.js';
import { newBattle, begin, finish, enemyPhase, hop, guesses } from '../game/battle.js';
import { best, draw, plot } from '../game/search.js';
import { HEROES } from '../game/heroes.js';
import { ARTS, compile } from '../game/arts.js';

const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? Number(q.get(k)) : d);
document.head.append(h('style', css));
const app = document.getElementById('app');
const stage = new Stage(app, q.get('q') ?? 'mid');
const touch = h('div.touch');
const ui = h('div.ui');
app.append(touch, ui);
await Promise.all([document.fonts.load('40px LjTitle', '武侠'), document.fonts.load('20px LjBody', '武侠')]);
const sound = new Proxy({}, { get: () => () => {} });
let fight = null;
const hud = new Hud(ui, { ult: () => fight.ult(), guard: () => fight.guard(), undo: () => fight.undo(), read: () => fight.read(), menu() {}, art() {} });
const view = new BattleView(stage, sound, { count: (n, pow, from) => hud.count(n, pow, from), shout: (n, pow) => hud.shout(n, pow), broke: (t, left) => hud.tell(`还要破 ${left} 次`), hurt: () => hud.kick(hud.hearts), tell: (t) => hud.tell(t), enter: (t) => { const v = RIVAL.find((x) => x.type === t); if (v) hud.card(v.name, v.title); }, left: () => hud.tell('他跑了，下回还会来') });
fight = new Fight({ view, hud, stage, sound, el: touch });
const hero = q.get('hero') ?? 'tiger';
const ch = num('ch', 0), kind = q.get('kind') ?? 'battle';
const rival = q.has('rival') ? num('rival', 2) || 2 : 0;
const p = planFor(kind, ch, num('depth', 2), num('heat', 0), { rng: num('seed', 1) }, { scene: q.get('sc') ?? '', rival });
const arts = Object.fromEntries((q.get('arts') ?? '').split(',').filter(Boolean).map((x) => [x.split(':')[0], Number(x.split(':')[1] ?? 1)]));
const s = newBattle({ ...p, act: ch, seed: num('seed', 1) * 7 + 3, mods: compile(arts).mods, hero: { kind: hero, at: p.start, hp: num('hp', HEROES[hero].hp), max: HEROES[hero].hp, edge: num('edge', Math.round(p.plan.base)), qiMax: HEROES[hero].qi, ult: num('ult', 0), skill: num('skill', 0) } });
fight.start(s, { scene: q.get('scene') ?? 'yard', seed: num('seed', 1), arts, boss: kind === 'boss' ? BOSS[ch] : kind === 'elite' ? RIVAL[ch] : null, undo: 3, onEnd: (r) => { window.__over = r.over; } });
window.__lj = { stage, view, hud, fight, best, rules: { ARTS, HEROES, START, SCENES, planFor, compile, newBattle, begin, finish, enemyPhase, hop, guesses, draw, plot } };
await stage.prepare();
const manual = q.has('manual');
let last = performance.now();
const frame = (t) => {
  const dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  stage.tick(dt);
  stage.render();
  requestAnimationFrame(frame);
};
/** 一帧帧推：每步 1/60 秒，推 n 步，最后画一张。 */
window.__step = async (sec, draw = true) => {
  const n = Math.round(sec * 60);
  for (let i = 0; i < n; i++) { stage.tick(1 / 60); await new Promise((r) => { const m = new MessageChannel(); m.port1.onmessage = () => r(); m.port2.postMessage(0); }); }
  if (draw) stage.render();
};
if (manual) { await window.__step(0.6); } else requestAnimationFrame(frame);
window.addEventListener('resize', () => stage.resize());
window.__ready = true;
