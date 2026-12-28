// 真的开一个浏览器，用手指（鼠标）把主要的操作走一遍：node tools/build.mjs --dev && node tools/smoke.mjs [种子]
import assert from 'node:assert/strict';
import { serve, launch } from './shot.mjs';

const seed = Number(process.argv[2] ?? 1); // 换个数就换一批棋盘
const server = await serve();
const browser = await launch();
const url = `http://127.0.0.1:${server.address().port}/index.html?manual=1`;
const errors = [];
const results = [];
async function open(size, touch = false, state = null) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: touch, isMobile: touch, storageState: state ?? undefined });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${e.message}\n${String(e.stack).split('\n').slice(1, 4).join('\n')}`));
  await p.goto(url);
  await p.waitForFunction(() => window.__ready, null, { timeout: 60000 });
  await p.evaluate((n) => {
    const a = window.__app;
    a.stage.setQuality('low');
    a.stage.render = () => {};
    let x = n * 7919 + 13; // 随机数定死，出了问题能重来
    Math.random = () => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return x / 4294967296; };
  }, seed);
  await p.waitForTimeout(800);
  return { ctx, p };
}
const check = async (name, fn) => {
  try { await fn(); results.push(true); console.log('✓ ' + name); } catch (e) { results.push(false); console.log(`✗ ${name}\n    ${String(e.message).split('\n').slice(0, 6).join('\n    ')}`); }
};
const step = (p, sec) => p.evaluate((s) => window.__step(s, false), sec);
/** 等场景切完（墨色一盖一掀）。 */
const calm = async (p) => { await p.waitForTimeout(80); await p.waitForFunction(() => !window.__app.veiling, null, { timeout: 30000 }); await p.waitForTimeout(60); };
/** 开场镜头落定。 */
const landed = async (p) => { for (let i = 0; i < 30 && (await p.evaluate(() => window.__app.stage.flying)) > 0; i++) await step(p, 0.2); };
const mode = (p) => p.evaluate(() => window.__app.fight.mode);
const settle = async (p) => { for (let i = 0; i < 90 && (await mode(p)) === 'play'; i++) await step(p, 0.15); await step(p, 0.3); };
const at = (p, c, y = 0.5) => p.evaluate(([cell, h]) => { const a = window.__app, V = a.view, q = a.stage.toScreen(V.world(V.pt(cell), h)); return [q.x, q.y]; }, [c, y]);
const drag = async (p, cells, up = true) => {
  const pts = [];
  for (const c of cells) pts.push(await at(p, c));
  await p.mouse.move(...pts[0]);
  await p.mouse.down();
  for (const q of pts.slice(1)) await p.mouse.move(...q, { steps: 5 });
  if (up) await p.mouse.up();
};
/** 让一个敌人站遍每一格、自己也换几处站，看他的说明牌：不压住自己，不跑出画面。返回有毛病的。 */
const tips = (p) => p.evaluate(() => {
  const { fight, view, stage, hud } = window.__app, s = fight.s, B = view.B, H = view.hero, bad = [];
  const f = s.foes[0], a = view.actors.get(f.id), home = s.hero.at, was = f.at, rest = s.foes;
  s.foes = [f];
  hud.tip.style.transition = 'none';
  let n = 0;
  for (const me of [home, 0, B.n - 1, Math.floor(B.n / 2), 7]) {
    H.at(B.x[me], B.z[me]);
    const at = (y) => stage.toScreen(view.world(H.pos, y)), x = at(1).x, top = at(1.7).y, foot = at(0).y, w = (foot - top) * 0.22;
    for (let c = 0; c < B.n; c++) {
      if (c === me) continue;
      f.at = c;
      a.at(B.x[c], B.z[c]);
      fight.peek(c);
      const r = hud.tip.getBoundingClientRect();
      n++;
      if (r.left < x + w && r.right > x - w && r.top < foot && r.bottom > top) bad.push(`我在 ${me} 他在 ${c}：压住自己`);
      if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) bad.push(`我在 ${me} 他在 ${c}：出了画面`);
    }
  }
  s.foes = rest;
  f.at = was;
  a.at(B.x[was], B.z[was]);
  H.at(B.x[home], B.z[home]);
  hud.foe(null);
  hud.tip.style.transition = '';
  return { n, bad: bad.length, first: bad.slice(0, 5) };
});
const state = (p, f = '') => p.evaluate((k) => { const s = window.__app.fight.s; return JSON.parse(JSON.stringify(k ? s[k] : s)); }, f);
const plan = (p) => p.evaluate(() => window.__best(window.__app.fight.s, 1200));

let { ctx, p } = await open([1280, 720]);
await check('打开那一刻：纹理画好了，台上没有特效，镜头不晃，时间不倒流', async () => {
  const r = await p.evaluate(() => {
    const { stage, view } = window.__app;
    const out = { live: view.fx.live.size, bits: view.fx.bits.list.length, shake: stage.trauma, jobs: view.clock.jobs.length, bake: !!stage.bake, back: 0 };
    const t = stage.time;
    stage.tick(-0.8); // 浏览器报的第一帧时刻可能比现在还早
    out.back = Math.min(0, stage.time - t);
    return out;
  });
  assert.deepEqual(r, { live: 0, bits: 0, shake: 0, jobs: 0, bake: false, back: 0 });
});
await check('首页：点出发，第一次玩先进教学', async () => {
  await p.click('.title .go');
  await calm(p);
  await landed(p);
  assert.equal(await p.evaluate(() => window.__app.page), 'battle');
  assert.match(await p.textContent('.words'), /拖过这三个数/);
});
await check('教学：照着手指拖过三个草人，一笔全倒', async () => {
  const m = await plan(p);
  await drag(p, m.path, false);
  assert.equal(await p.textContent('.words'), '松手！');
  assert.equal(await p.textContent('.kills .num'), '3/18', '还没松手，上面就写着这一笔打完是几个');
  await p.mouse.up();
  await settle(p);
  assert.equal((await state(p)).kills, 3);
  assert.equal((await state(p)).foes.filter((f) => f.type === 'cao').length, 0);
  assert.match(await p.textContent('.words'), /功力吸过来/);
});
await check('教学打完，三招里带走一招，再到路线图', async () => {
  for (let i = 0; i < 12 && (await mode(p)) === 'plan'; i++) { const m = await plan(p); if (m.path.length > 1) await drag(p, m.path); else await p.click('.keys .key:nth-child(2)'); await settle(p); }
  await step(p, 1.5);
  await calm(p);
  assert.equal(await p.locator('.card').count(), 3);
  assert.deepEqual([await p.locator('.card p.gain').count(), await p.locator('.card p.cost').count()], [3, 3], '每一张都写着得什么、失什么');
  await p.click('.card >> nth=1');
  await calm(p);
  assert.equal(await p.evaluate(() => window.__app.page), 'map');
  assert.equal(await p.locator('.bag .seal').count(), 1);
});
await check('路线图：点一个能走的节点，开打', async () => {
  await p.click('.node.can', { force: true }); // 它一直在一鼓一鼓地动
  await calm(p);
  assert.equal(await mode(p), 'plan');
  assert.equal(await p.evaluate(() => window.__app.view.fx.live.size), 0, '上一场的特效还留在场上');
  // 镜头还在飞的时候随便碰一下（底下那条操作栏的位置也算）：马上落定，不当成画线
  assert.ok((await p.evaluate(() => window.__app.stage.flying)) > 0);
  await p.mouse.move(700, 690);
  await p.mouse.down();
  await p.mouse.move(420, 380, { steps: 4 });
  await p.mouse.up();
  assert.equal(await p.evaluate(() => window.__app.fight.cmd.length), 0);
  await step(p, 0.3);
  assert.equal(await p.evaluate(() => window.__app.stage.flying), 0);
  await step(p, 0.3);
  // 落定以后报一声这是什么场面；赏格挂在左上角
  assert.equal(await p.locator('.banner.on b').count(), 1);
  assert.equal(await p.locator('.bounty span').count(), 1, '头一场只挂一样赏格');
});
await check('敌人的说明牌：不压住自己，不跑出画面', async () => {
  const r = await tips(p);
  assert.ok(r.n > 150);
  assert.equal(r.bad, 0, JSON.stringify(r));
});
await check('往回拖会收短；拖回自己身上、松手，什么也不发生', async () => {
  const before = JSON.stringify(await state(p)), goal = await p.textContent('.kills .num');
  const m = await plan(p);
  await drag(p, [...m.path.slice(0, 3), ...m.path.slice(0, 2).reverse()]);
  assert.equal(await mode(p), 'plan');
  assert.equal(JSON.stringify(await state(p)), before);
  assert.equal(await p.textContent('.kills .num'), goal, '不画了，上面的数也退回去');
});
await check('画的时候：牌子上写着功力，斩得倒的发亮；斩不倒的，松手劈他一刀，人停在他跟前', async () => {
  const r = await p.evaluate(() => {
    // 紧挨着摆一个斩不倒的
    const a = window.__app, F = a.fight, s = F.s, B = a.view.B;
    const c = [0, 1, 2, 3, 4, 5].map((d) => B.next(s.hero.at, d)).find((x) => x >= 0 && s.terr[x] === 0);
    let f = s.foes.find((x) => x.at === c);
    if (!f || f.type === 'tan') { s.foes = s.foes.filter((x) => x.at !== c); f = s.foes.find((x) => x.type === 'lou') ?? s.foes[0]; f.at = c; }
    Object.assign(f, { type: 'lou', hp: 400, max: 400 });
    a.view.load(s, F.opts.scene, F.opts.seed);
    F.drop();
    return { cells: [s.hero.at, c], id: f.id, edge: s.hero.edge, gold: s.foes.filter((x) => x.hp <= s.hero.edge).map((x) => a.view.actors.get(x.id).badge?.key.split('|')[1]) };
  });
  assert.ok(r.gold.length && r.gold.every((m) => !m || m.startsWith('ready')), JSON.stringify(r.gold));
  await drag(p, r.cells, false);
  assert.equal(await p.evaluate(() => window.__app.fight.cmd.length), 1);
  assert.equal(await p.textContent('.tag .n'), String(r.edge));
  assert.match(await p.evaluate((id) => window.__app.view.actors.get(id).badge.key, r.id), /^\d+\|hurt/, '砍得掉一截的，牌子写着剩多少');
  await p.mouse.up();
  assert.equal(await mode(p), 'play');
  const mid = await p.evaluate(() => window.__app.fight.past.at(-1).hero.at);
  await settle(p);
  const s = await state(p);
  assert.equal(s.hero.at, mid, '停在他跟前，没换地方');
  assert.equal(s.foes.find((f) => f.id === r.id).hp, 400 - r.edge);
});
await check('点一个空格：替你连好路，再点一下就走', async () => {
  const cell = await p.evaluate(() => { const a = window.__app, s = a.fight.s, B = a.view.B; return B.ring(s.hero.at, 1).concat(B.ring(s.hero.at, 2)).find((c) => s.terr[c] === 0 && !s.foes.some((f) => f.at === c)); });
  await p.mouse.click(...(await at(p, cell)));
  assert.ok((await p.evaluate(() => window.__app.fight.cmd.length)) > 0);
  await p.mouse.click(...(await at(p, cell)));
  assert.equal(await mode(p), 'play');
  await settle(p);
});
await check('悔棋：回到上一手，次数用掉', async () => {
  const past = await p.evaluate(() => JSON.stringify(window.__app.fight.past.at(-1)));
  await p.click('.keys .key:nth-child(3)');
  await step(p, 0.3);
  assert.equal(JSON.stringify(await state(p)), past);
  assert.equal(await p.evaluate(() => window.__app.run.undo), 0);
  assert.equal(await p.isDisabled('.keys .key:nth-child(3)'), true);
});
await check('守：原地得一层格挡', async () => {
  await p.click('.keys .key:nth-child(2)');
  await step(p, 0.2);
  assert.equal(await mode(p), 'play');
  await settle(p);
});
await check('演到一半画面出错：不卡死，摆成演完的样子接着打', async () => {
  const from = errors.length, was = await state(p, 'turn');
  await p.evaluate(() => {
    const V = window.__app.view;
    V.enemy = () => { delete V.enemy; return Promise.reject(new Error('故意的')); };
    V.clock.run(0.2, () => { throw new Error('故意的'); });
  });
  await p.keyboard.press(' ');
  await settle(p);
  const r = await p.evaluate(() => {
    const { fight, view } = window.__app, s = fight.s;
    return { mode: fight.mode, turn: s.turn, wrong: s.foes.filter((f) => view.actors.get(f.id)?.cell !== f.at).length, extra: view.actors.size - s.foes.length };
  });
  assert.deepEqual(r, { mode: 'plan', turn: was + 1, wrong: 0, extra: 0 });
  await p.waitForTimeout(100);
  assert.ok(errors.length > from && errors.splice(from).every((e) => e.includes('故意的'))); // 错照样报出来
});
await check('对头：跳进来报上名字，亮出两招；花一点气看破，虚的那招就没了', async () => {
  await p.evaluate(() => {
    const F = window.__app.fight, s = F.s;
    s.hero.hp = s.hero.max = 60; // 这一项只看他，别半路倒了
    s.plan.target = 999;
    s.foes = s.foes.filter((f) => !f.rival);
    s.rival = null;
    s.plan.rival = { type: 'tu', might: 900, total: 2, lives: 2, turn: s.turn + 1 };
    s.plan.open = false; // 头一章的招式全是亮的，这里要看虚实
    window.__app.view.load(s, F.opts.scene, F.opts.seed);
    F.drop();
  });
  await p.click('.keys .key:nth-child(2)');
  await settle(p);
  assert.match(await p.textContent('.namecard'), /屠三刀/);
  assert.equal(await p.locator('.rival.on').count(), 1);
  assert.equal(await p.locator('.rival .pips .on').count(), 2);
  for (let i = 0; i < 3 && !(await p.locator('.read.on').count()); i++) { await p.click('.keys .key:nth-child(2)'); await settle(p); }
  const before = await state(p);
  assert.ok(new Set(before.marks.filter((m) => m.o !== undefined).map((m) => m.o)).size === 2);
  await p.click('.read.on');
  await step(p, 0.4);
  const after = await state(p);
  assert.equal(after.hero.qi, before.hero.qi - 1);
  assert.equal(new Set(after.marks.filter((m) => m.o !== undefined).map((m) => m.o)).size, 1);
  assert.equal(await p.locator('.read.on').count(), 0);
  // 自动存档里的局面还是上一回合的，后面要比对：补存一次
  await p.keyboard.press(' ');
  await settle(p);
});
await check('绝学：攒满亮起来，按下去这一笔气变多', async () => {
  await p.evaluate(() => { const F = window.__app.fight; F.s.hero.ult = 20; F.s.hero.hp = 5; F.drop(); });
  const before = await p.locator('.qi .ic').count();
  await p.click('.key.ult');
  assert.equal(await p.evaluate(() => window.__app.fight.ultOn), true);
  const m = await plan(p);
  await drag(p, m.path.slice(0, 2), false);
  assert.ok((await p.locator('.qi .ic').count()) > before);
  await p.keyboard.press('Escape');
  await p.mouse.up();
});
await check('转屏、改窗口大小：棋盘重新摆正，局面不变', async () => {
  await p.evaluate(() => window.__app.fight.drop());
  const s = JSON.stringify(await state(p));
  await p.setViewportSize({ width: 420, height: 860 });
  await p.waitForTimeout(200);
  await step(p, 0.4);
  const [x, y] = await at(p, 16);
  assert.ok(x > 0 && x < 420 && y > 0 && y < 860);
  await p.setViewportSize({ width: 1280, height: 720 });
  await p.waitForTimeout(200);
  await step(p, 0.4);
  assert.equal(JSON.stringify(await state(p)), s);
});
await check('关掉再打开：接着打，还是那一局那一手', async () => {
  const saved = await p.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('trial-by-blade.2')).run.battle)); // 只认真正存下来的
  const st = await ctx.storageState();
  await ctx.close();
  ({ ctx, p } = await open([1280, 720], false, st));
  assert.match(await p.textContent('.title .side'), /接着打/);
  await p.click('.title .go');
  await calm(p);
  await landed(p);
  assert.equal(JSON.stringify(await state(p)), saved);
});
await check('心法印点开：每一重、代价、凑三凑五都写着', async () => {
  await p.click('.arts button >> nth=0');
  assert.match(await p.textContent('.sheet'), /每一重.*凑三.*凑五/s);
  assert.ok(await p.locator('.sheet .mates b').count(), '和谁相配也写着');
  await p.click('.modal', { position: { x: 5, y: 5 } });
  assert.equal(await p.locator('.sheet').count(), 0);
});
await check('倒下：还有悔棋就能悔这一步，接着打', async () => {
  await p.evaluate(() => { const a = window.__app; a.run.undo = 1; a.fight.undoLeft = 1; const s = a.fight.s; s.hero.hp = 1; s.hero.guard = 0; s.foes.forEach((f) => { f.stun = 0; }); s.marks = [{ cell: s.hero.at, dmg: 9, by: 0, kind: 'arrow' }]; a.fight.drop(); a.view.fight = null; });
  // 站着不动会有一层格挡，得让两处都打到：再标一下
  await p.evaluate(() => { const s = window.__app.fight.s; s.mods = {}; const B = window.__app.view.B; const c = B.ring(s.hero.at, 1).find((x) => s.terr[x] === 0); const f = s.foes.find((x) => x.type === 'lou') ?? s.foes[0]; if (!s.foes.some((x) => x !== f && x.at === c)) f.at = c; f.type = 'lou'; f.mad = true; f.hp = 30; window.__app.view.settle(s); });
  await p.click('.keys .key:nth-child(2)');
  await settle(p);
  await step(p, 1.2);
  await p.waitForTimeout(500);
  assert.equal(await p.evaluate(() => window.__app.page), 'end');
  await p.click('.end .go');
  await step(p, 0.4);
  assert.equal(await mode(p), 'plan');
  assert.equal(await p.evaluate(() => window.__app.fight.s.hero.hp), 1);
  // 只剩一点体力时，那一排心还得在左上角
  const box = await p.locator('.hearts').boundingBox();
  assert.ok(box.x < 40 && box.y < 60, JSON.stringify(box));
});
await check('菜单：暂停、设置、图鉴都打得开关得上，认输回到结局', async () => {
  await p.click('.hud .top .key');
  await p.click('.pause .go.ghost >> nth=0');
  await p.click('.settings .seg button >> text=低');
  await p.click('.settings header .nav');
  await p.click('.hud .top .key');
  await p.click('.pause .go.ghost >> nth=1');
  await p.click('.codex .tab >> nth=1');
  assert.equal(await p.locator('.foe').count(), 17);
  await p.click('.codex header .nav');
  await p.click('.hud .top .key');
  await p.click('.pause .danger');
  await p.click('.pause .danger');
  await calm(p);
  assert.equal(await p.evaluate(() => window.__app.page), 'end');
  assert.equal(await p.locator('.earn').count(), 1);
  await p.click('.end .sub >> text=回首页');
  await calm(p);
  assert.equal(await p.evaluate(() => window.__app.page), 'title');
});
await check('江湖谱：没请来的人出不了发；名望够了请出来，信物换来就带上，再点一下放下', async () => {
  await p.evaluate(() => { const a = window.__app; a.store.meta = { fame: 7, got: [] }; a.store.guide = true; a.home(); });
  await calm(p);
  await p.evaluate(() => window.__app.pickHero('wolf'));
  assert.equal(await p.locator('.title .who.shut').count(), 1);
  assert.equal(await p.locator('.title .heat').count(), 0);
  await p.click('.title .go');
  assert.deepEqual(await p.evaluate(() => window.__app.store.meta), { fame: 4, got: ['wolf'] });
  assert.match(await p.textContent('.title .go'), /出发/);
  await p.click('.title nav .nav >> nth=0');
  assert.equal(await p.locator('.deed').count(), 11);
  await p.click('.deed >> text=断剑');
  assert.equal(await p.evaluate(() => window.__app.store.kit.relic), 'jian');
  assert.equal(await p.locator('.deed.on').count(), 1);
  assert.equal(await p.evaluate(() => window.__app.store.meta.fame), 1);
  assert.ok(await p.locator('.deed >> text=酒葫芦 >> visible=true').count());
  await p.click('.ledger header .nav');
  assert.match(await p.textContent('.title .kit'), /断剑/);
  await p.click('.title .go');
  await calm(p);
  const r = await p.evaluate(() => { const { run } = window.__app; return [run.hero, run.kit.relic, run.kit.schools.length]; });
  assert.deepEqual(r, ['wolf', 'jian', 3]);
});
await check('以前玩过、没见过现在这套规则的人：三个主角都还在，头一回出发先教一遍，教完就不再教', async () => {
  const old = { v: 1, run: { v: 1, phase: 'map' }, guide: true, seen: { lie: 1 }, met: { lou: 1 }, wins: { wolf: 1 }, heat: 2, daily: {}, last: 'wolf', set: { music: 0, sfx: 0, quality: 'low', speed: 1 } };
  const st = { cookies: [], origins: [{ origin: new URL(url).origin, localStorage: [{ name: 'trial-by-blade.2', value: JSON.stringify(old) }] }] };
  const o = await open([1280, 720], false, st);
  try {
    assert.equal(await o.p.locator('.title .who.shut').count(), 0);
    assert.match(await o.p.textContent('.title .go'), /出发/);
    await o.p.click('.title .go');
    await calm(o.p);
    await landed(o.p);
    assert.deepEqual(await o.p.evaluate(() => [window.__app.run.hero, window.__app.store.heat]), ['wolf', 2]);
    assert.match(await o.p.textContent('.words'), /拖过这三个数/);
    await o.p.reload();
    await o.p.waitForFunction(() => window.__ready, null, { timeout: 60000 });
    assert.equal(await o.p.evaluate(() => window.__app.store.guide), true);
  } finally { await o.ctx.close(); }
});
await check('奇遇：每个选项都写着得什么、失什么', async () => {
  await p.evaluate(() => { const a = window.__app, r = a.run; a.setOut(r.offer.picks[0]); r.phase = 'event'; r.silver = 50; r.offer = { id: 'biao', result: null }; a.place('event'); });
  await calm(p);
  assert.deepEqual([await p.locator('.ware p.gain').count(), await p.locator('.ware p.cost').count()], [2, 2]);
  await p.click('.ware >> nth=0');
  assert.equal(await p.evaluate(() => window.__app.run.omen.mad), 2);
  assert.equal(await p.locator('.panel .line').count(), 1);
});
await ctx.close();

({ ctx, p } = await open([390, 844], true));
await check('手机竖屏、狐狸：先点一格挪过去，再从身上拖出一箭', async () => {
  await p.evaluate(() => { const a = window.__app; a.store.guide = true; a.store.meta.got = ['wolf', 'fox']; a.pickHero('fox'); });
  await p.click('.title .go');
  await calm(p);
  await p.click('.card >> nth=0');
  await calm(p);
  assert.equal(await p.textContent('.purse .num'), '0'); // 没钱也要写着 0
  await p.click('.node.can', { force: true }); // 它一直在一鼓一鼓地动
  await calm(p);
  await landed(p);
  const t = await tips(p);
  assert.equal(t.bad, 0, JSON.stringify(t));
  const cell = await p.evaluate(() => { const a = window.__app, s = a.fight.s, B = a.view.B; return B.ring(s.hero.at, 1).find((c) => s.terr[c] === 0 && !s.foes.some((f) => f.at === c)); });
  await p.touchscreen.tap(...(await at(p, cell)));
  await settle(p);
  assert.equal((await state(p, 'hero')).at, cell);
  const m = await p.evaluate(() => window.__best({ ...window.__app.fight.s }, 1500));
  await drag(p, m.path);
  assert.equal(await mode(p), 'play');
  await settle(p);
  assert.equal((await state(p, 'hero')).at, cell);
});
await ctx.close();
await check('三个主角：规则里有的每一种事，画面都演得完，不会卡在半路', async () => {
  const c = await browser.newContext({ viewport: { width: 1000, height: 600 } });
  const q = await c.newPage();
  q.on('pageerror', (e) => errors.push(e.message));
  await q.goto(url.replace('index.html', 'dev.html') + '&q=low');
  await q.waitForFunction(() => window.__ready, null, { timeout: 60000 });
  const r = await q.evaluate(async (first) => {
    const { stage: S, view: V, fight, best, rules: R } = window.__lj, bad = [], kinds = {};
    S.render = () => {};
    S.settle();
    fight.stop();
    /** 演一段，看它是不是有始有终。 */
    const watch = async (show) => {
      let done = false, why = '';
      show().then(() => { done = true; }, (e) => { why = e.message; });
      for (let i = 0; i < 300 && !done && !why; i++) await window.__step(0.1, false);
      return why || (done ? '' : '演不完');
    };
    for (const hero of Object.keys(R.HEROES)) {
      const seen = new Set();
      const fresh = (ev) => { const all = [...new Set(ev.map((e) => [e.t, e.src, e.kind].filter(Boolean).join('/')))].filter((k) => !seen.has(k)); all.forEach((k) => seen.add(k)); return all; };
      for (let n = 0; n < 36; n++) {
        const seed = first * 100 + n, ch = n % 3, kind = ['battle', 'elite', 'boss'][Math.floor(n / 3) % 3];
        // 每场换一小把心法：全带上反而互相盖住
        const arts = Object.fromEntries(Object.keys(R.ARTS).filter((_, i) => (i * 7 + n * 5) % 6 === 0).map((k) => [k, 1 + (n % 3)]));
        const scenes = Object.keys(R.SCENES); // 场面轮着来，对头每场都来
        const p = R.planFor(kind, ch, 3, 0, { rng: seed }, { scene: scenes[n % scenes.length], rival: kind === 'elite' ? 0 : 2 });
        p.plan.target = 60;
        let s = R.newBattle({ ...p, act: ch, seed: seed * 7 + 3, mods: R.compile(arts).mods, hero: { kind: hero, at: p.start, hp: 60, max: 60, edge: Math.round(p.plan.base * (n % 4 ? 1 : 3)), qiMax: R.HEROES[hero].qi, ult: 99, skill: n % 2 } });
        for (let t = 0; t < 9 && !s.over; t++) {
          const mine = t % 3 ? R.finish(R.draw(s, best(s, 160))) : R.finish(R.begin(s, false)); // 隔两手守一下，让人打着
          const from = s, a = fresh(mine.ev);
          if (a.length) { V.load(from, 'yard', 7); const why = await watch(() => V.stroke(mine.ev, from, mine.s)); if (why) bad.push(`${hero} ${a.join('、')}：${why}`); }
          s = mine.s;
          if (s.over) break;
          const theirs = R.enemyPhase(s, R.guesses(s) ? R.plot : null), b = fresh(theirs.ev);
          if (b.length) { V.load(s, 'yard', 7); const why = await watch(() => V.enemy(theirs.ev, theirs.s)); if (why) bad.push(`${hero} ${b.join('、')}：${why}`); }
          s = theirs.s;
        }
      }
      kinds[hero] = seen.size;
    }
    return { bad, kinds };
  }, seed);
  await c.close();
  assert.deepEqual(r.bad, []);
  assert.ok(Math.min(...Object.values(r.kinds)) > 60, JSON.stringify(r.kinds)); // 见过的花样够多，才算查过
});
await check('掌门战：谁站在哪一格，体力牌都看得见，不被顶栏盖住', async () => {
  for (const size of [[1280, 720], [390, 844], [844, 390]]) {
    const c = await browser.newContext({ viewport: { width: size[0], height: size[1] } });
    const q = await c.newPage();
    q.on('pageerror', (e) => errors.push(e.message));
    await q.goto(url.replace('index.html', 'dev.html') + `&kind=boss&ch=1&seed=${seed}&hero=wolf&q=low`);
    await q.waitForFunction(() => window.__ready, null, { timeout: 60000 });
    const bad = await q.evaluate(() => {
      const { stage: S, view: V } = window.__lj, B = V.B, out = [];
      S.settle();
      S.tick(0.05);
      document.querySelector('.hud .top').style.transition = 'none';
      const bars = ['.hearts', '.goal', '.hud .top > .key'].map((k) => document.querySelector(k).getBoundingClientRect());
      const all = [...V.actors.values()].filter((a) => a.badge);
      for (const a of new Map(all.map((x) => [x.type, x])).values()) for (let i = 0; i < B.n; i++) {
        a.at(B.x[i], B.z[i]);
        a.update(0, 0);
        a.root.updateWorldMatrix(true, true);
        const w = a.badge.s.getWorldPosition(a.pos.clone()), at = S.toScreen(w), px = S.toScreen(w.clone().setX(w.x + 1)).x - at.x; // 画面上一米有多宽
        const k = a.badge.s.scale, pad = (8 / a.badge.p.h) * k.y, x = (k.x / 2 - pad) * px, y = (k.y / 2 - pad) * px, r = { left: at.x - x, right: at.x + x, top: at.y - y, bottom: at.y + y }; // 牌子四边有一圈透明的
        if (r.left < 0 || r.right > innerWidth || r.top < 0) out.push(`${a.type} 在 ${i}：出了画面`);
        if (bars.some((b) => r.left < b.right && r.right > b.left && r.top < b.bottom - 1)) out.push(`${a.type} 在 ${i}：被顶栏盖住`);
      }
      return out;
    });
    await c.close();
    assert.deepEqual(bad, [], size.join('×'));
  }
});
await browser.close();
server.close();
if (errors.length) console.log('页面报错：\n' + [...new Set(errors)].join('\n'));
const ok = results.filter(Boolean).length;
console.log(`${ok}/${results.length} 通过${errors.length ? `，${errors.length} 个报错` : ''}`);
process.exit(ok === results.length && !errors.length ? 0 : 1);
