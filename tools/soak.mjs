// 在真页面里从首页一路打到结局，专找卡死和报错：node tools/build.mjs && node tools/soak.mjs [几局] [从第几个种子起]
import { serve, launch } from './shot.mjs';

const count = Number(process.argv[2] ?? 6), first = Number(process.argv[3] ?? 1);
const HEROES = ['tiger', 'wolf', 'fox'], SIZES = [[1280, 720], [390, 844], [844, 390]];
const server = await serve();
const browser = await launch();
let bad = 0;

/** 在页面里自己玩一整局。会想一想地画，选路、选心法随便点。 */
async function run([hero, seed]) {
  const app = window.__app, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  app.store.guide = true;
  app.store.meta.got = ['wolf', 'fox', 'lei', 'yin', 'jian', 'hu', 'yu', 'zhang', 'tiger2', 'wolf2', 'fox2']; // 全换齐，轮着带
  app.store.kit = { relic: ['', 'jian', 'hu', 'yu', 'zhang'][seed % 5], skill: { [hero]: seed % 2 } };
  app.hero = hero;
  app.stage.render = () => {};
  let x = seed * 7919;
  const pick = (list) => { x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff; return list[x % list.length]; };
  const press = async (css, ms) => { const all = [...document.querySelectorAll(css)]; if (!all.length) return false; pick(all).click(); await wait(ms); return true; };
  app.newGame();
  for (let step = 0; step < 900; step++) {
    await wait(60);
    if (app.veiling) continue;
    if (app.page === 'end') return { over: app.run.result, stats: app.run.stats };
    if (app.page === 'map') { if (!(await press('.node.can', 60))) return { stuck: '路线图上没有可走的' }; }
    else if (app.page === 'reward') await press('.card', 60);
    else if (app.page === 'side') { if (!(await press('.panel .card:not(:disabled), .panel .ware:not(:disabled), .panel .go', 60))) await window.__step(0.2, false); }
    else if (app.page === 'battle') {
      const F = app.fight;
      let idle = 0;
      while (F.mode !== 'over' && app.page === 'battle') {
        if (F.mode === 'plan') {
          idle = 0;
          const m = window.__best(F.s, 400);
          if (m.hop != null) { F.doHop(m.hop); await window.__step(0.6, false); }
          if (m.ult) F.ult();
          if (m.path.length > 1) { F.open(); for (const c of m.path.slice(1)) F.extend(c, true); F.update(); F.tryGo(); } else F.guard();
        }
        await window.__step(0.2, false);
        if (++idle > 400) return { stuck: `${app.run.ch + 1} 章，第 ${F.s.turn} 手演不完`, arts: app.run.arts };
      }
      for (let i = 0; i < 40 && app.page === 'battle' && !app.veiling; i++) await window.__step(0.1, false);
    }
  }
  return { stuck: '走了太久', page: app.page };
}

for (let i = 0; i < count; i++) {
  const hero = HEROES[i % 3], seed = first + i, [width, height] = SIZES[Math.floor(i / 3) % 3];
  const ctx = await browser.newContext({ viewport: { width, height } });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`http://127.0.0.1:${server.address().port}/index.html?manual=1`);
  await p.waitForFunction(() => window.__ready, null, { timeout: 60000 });
  const r = await p.evaluate(run, [hero, seed]);
  await ctx.close();
  const ok = r.over && !errors.length;
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${hero} ${seed} ${width}×${height} ${JSON.stringify(r)}${errors.length ? '\n    ' + [...new Set(errors)].join('\n    ') : ''}`);
}
await browser.close();
server.close();
console.log(`${count - bad}/${count} 局打到底`);
process.exit(bad ? 1 : 0);
