// 自动玩家：量难度用，也拿来把整局跑通。
//   best  把画法都试一遍，挑最好的（高手）
//   human 随手划几十种，挑自己觉得好的那种；tries 越多看得越远，care 是记得看红格子的概率
import { best, casual, plot, draw } from '../src/game/search.js';
import { finish, enemyPhase, guesses } from '../src/game/battle.js';
import { ARTS, turnOf } from '../src/game/arts.js';
import * as Run from '../src/game/run.js';

export const PLAYERS = {
  best: { limit: 1200 },
  good: { tries: 220, care: 0.97 },
  fair: { tries: 90, care: 0.9 },
  casual: { tries: 36, care: 0.7 },
};

/** 打完一场。返回 {s, turns}；太久打不完算卡住（over 为空）。 */
export function fight(s, who, rnd, cap = 60) {
  const P = PLAYERS[who];
  let turns = 0, idle = 0;
  while (!s.over && turns < cap) {
    const mv = P.limit ? best(s, P.limit) : casual(s, rnd, P.tries, P.care);
    if (mv.path.length < 2) idle++;
    const r = finish(draw(s, mv));
    turns++;
    if (r.s.over) { s = r.s; break; }
    s = enemyPhase(r.s, guesses(r.s) ? (x) => plot(x, 500) : null).s;
  }
  return { s, turns, idle };
}

const score = (run, id) => {
  const a = ARTS[id];
  const same = Object.keys(run.arts).filter((x) => ARTS[x].school === a.school).reduce((n, x) => n + run.arts[x], 0);
  const t = turnOf(run.arts, id); // 凑三翻身、凑五免代价，值得追
  return a.tier * 1.2 + (run.arts[id] ? 1 : 0) + same * 0.4 + ({ flip: 1.6, free: 2.4, open: 1.2 }[t] ?? 0) - (a.school === 'huo' && run.max < 6 && t !== 'free' && t !== 'open' ? 2 : 0);
};

/** 打一整局。log(kind, ch, 打完的局面, 几笔)。 */
export function play(hero, seed, who, rnd, { heat = 0, log = () => {}, wise = true, kit = {} } = {}) {
  const run = Run.newRun(hero, seed, heat, '', kit);
  for (let guard = 0; guard < 200 && run.phase !== 'end'; guard++) {
    if (run.phase === 'start') {
      const picks = run.offer.picks;
      Run.setOut(run, wise ? picks.slice().sort((a, b) => score(run, b) - score(run, a))[0] : picks[Math.floor(rnd() * picks.length)]);
    } else if (run.phase === 'map') {
      const opts = Run.options(run);
      // 血少往客栈走，血多敢打强敌
      const v = (id) => { const k = Run.node(run, id).kind; const low = run.hp / run.max < 0.55; return { rest: low ? 5 : 1, elite: low ? -4 : 2.5, shop: run.silver > 40 ? 2.4 : 0.8, event: 1.6, battle: low ? 0 : 1.2, boss: 0 }[k] + rnd() * 1.5; };
      Run.enter(run, wise ? opts.map((id) => [v(id), id]).sort((a, b) => b[0] - a[0])[0][1] : opts[Math.floor(rnd() * opts.length)]);
    } else if (run.phase === 'battle') {
      const kind = Run.node(run, run.at).kind;
      const hp0 = run.hp;
      let r = fight(run.battle, who, rnd);
      if (r.s.over === 'lose' && run.undo > 0) { run.undo--; r = fight(run.battle, who, rnd); }
      log(kind, run.ch, r, hp0, run);
      if (!r.s.over) { run.phase = 'end'; run.result = 'stuck'; break; }
      Run.settle(run, r.s);
    } else if (run.phase === 'reward') {
      const picks = run.offer.picks.slice().sort((a, b) => score(run, b) - score(run, a));
      Run.pick(run, wise ? picks[0] : picks[Math.floor(rnd() * picks.length)]);
    } else if (run.phase === 'shop') {
      const o = run.offer;
      if (run.hp <= run.max - 3) Run.buy(run, 'wine');
      Run.buy(run, 'stone');
      o.arts.map((it, i) => [score(run, it.id), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => Run.buy(run, i));
      Run.forward(run);
    } else if (run.phase === 'rest') {
      const can = Run.canRaise(run);
      if (run.hp <= run.max - 3 || !can.length) Run.rest(run, 'heal');
      else Run.rest(run, can.sort((a, b) => score(run, b) - score(run, a))[0]);
    } else if (run.phase === 'event') {
      if (!run.offer.result && !Run.choose(run, run.hp > 3 ? 0 : 1)) Run.choose(run, run.hp > 3 ? 1 : 0);
      Run.forward(run);
    }
  }
  return run;
}
