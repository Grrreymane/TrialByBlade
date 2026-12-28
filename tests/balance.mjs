// 量难度：node tests/balance.mjs [几局] [主角,主角] [玩家,玩家] [重天] [门派,门派]
// 每一行：通关率、一局几笔、死在哪一章；再按章按种类列平均几笔、每笔斩几个、掉几点血。
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Rng, stream } from '../src/game/rng.js';
import { play } from './bots.mjs';

const [, me, nArg = '24', heroes = 'tiger,wolf,fox', whos = 'casual,fair,best', heatArg = '0', schoolArg = 'huo,feng,shan,lei,yin'] = process.argv;
if (process.env.JOB) {
  const { hero, who, from, to, heat, schools } = JSON.parse(process.env.JOB);
  const out = [];
  for (let i = from; i < to; i++) {
    const R = stream({ rng: Rng.seed(i * 7 + 1, 77) });
    const rows = [];
    const run = play(hero, i * 1009 + 5, who, () => R.f(), { heat, kit: { schools }, log: (kind, ch, r, hp0) => rows.push([ch, kind, r.turns, hp0 - Math.max(0, r.s.hero.hp), r.s.kills, r.s.over]) });
    out.push({ result: run.result, ch: run.ch, turns: run.stats.turns, battles: run.stats.battles, best: run.stats.best, rows });
  }
  process.send(out, () => process.exit(0));
} else {
  const N = Number(nArg);
  const jobs = [];
  for (const hero of heroes.split(',')) for (const who of whos.split(',')) for (let k = 0; k < 2; k++) jobs.push({ hero, who, from: Math.floor((N * k) / 2), to: Math.floor((N * (k + 1)) / 2), heat: Number(heatArg), schools: schoolArg.split(',') });
  const res = new Map();
  let live = 0;
  await new Promise((done) => {
    const next = () => {
      if (!jobs.length) { if (!live) done(); return; }
      const j = jobs.shift();
      live++;
      const c = fork(fileURLToPath(import.meta.url), [], { env: { ...process.env, JOB: JSON.stringify(j) } });
      c.on('message', (m) => { const key = `${j.hero} ${j.who}`; res.set(key, [...(res.get(key) ?? []), ...m]); });
      c.on('exit', () => { live--; next(); });
    };
    next();
    next();
  });
  for (const [key, runs] of res) {
    const win = runs.filter((r) => r.result === 'win').length, stuck = runs.filter((r) => r.result === 'stuck').length;
    const dead = [0, 1, 2].map((c) => runs.filter((r) => r.result === 'lose' && r.ch === c).length);
    const avg = (f) => (runs.reduce((n, r) => n + f(r), 0) / runs.length).toFixed(1);
    console.log(`${key.padEnd(14)} 通关 ${win}/${runs.length}${stuck ? ` 卡住 ${stuck}` : ''}  一局 ${avg((r) => r.turns)} 笔 ${avg((r) => r.battles)} 场  最长 ${avg((r) => r.best)}  死在各章 ${dead.join('/')}`);
    const cells = [];
    for (let c = 0; c < 3; c++) for (const kind of ['battle', 'elite', 'boss']) {
      const rows = runs.flatMap((r) => r.rows).filter((x) => x[0] === c && x[1] === kind);
      if (rows.length) cells.push(`${c + 1}${{ battle: '战', elite: '强', boss: '掌' }[kind]} ${(rows.reduce((n, x) => n + x[2], 0) / rows.length).toFixed(1)}笔 每笔${(rows.reduce((n, x) => n + x[4], 0) / rows.reduce((n, x) => n + x[2], 0)).toFixed(1)} −${(rows.reduce((n, x) => n + x[3], 0) / rows.length).toFixed(1)}`);
    }
    console.log('    ' + cells.join('  '));
  }
}
void me;
