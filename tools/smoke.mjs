// 正式包（dist/index.html）冒烟：打开 → 启程 → 选剑 → 开战 → 看一眼对手 → 出一招，看页面有没有报错，各拍一张。
// 正式包里没有自动玩家和规则的调试入口，所以这里只走一回合；整局的检查用开发包（tools/drive.mjs）。
// 用法：node tools/smoke.mjs [--out=/tmp/prod] [--size=1600x900]
import { mkdirSync } from 'node:fs';
import { serve, launch } from './shot.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? '1']));
const out = args.out ?? '/tmp/prod';
const [W, H] = (args.size ?? '1600x900').split('x').map(Number);
mkdirSync(out, { recursive: true });
const server = await serve();
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('[error] ' + m.text()); });
page.on('pageerror', (e) => problems.push('[pageerror] ' + e.message));
const wait = (ms) => page.waitForTimeout(ms);
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?fresh=1`);
await page.waitForFunction(() => globalThis.__app && globalThis.__app.stage, null, { timeout: 20000 });
await wait(1200);
await page.screenshot({ path: `${out}/1-title.png` });
await page.locator('text=启程').first().click();
await wait(800);
await page.screenshot({ path: `${out}/2-weapons.png` });
// 选兵器：点写着“剑”的那张牌（玩家的走法），点不着再用固定种子直接开
let how = 'card';
const sword = page.locator('.card', { hasText: '剑' }).first();
if (await sword.count()) await sword.click();
else { how = 'startRun'; await page.evaluate(() => globalThis.__app.startRun('W_SWORD', 7)); }
await wait(900);
if (!(await page.locator('.map-node').count())) { how = 'startRun'; await page.evaluate(() => globalThis.__app.startRun('W_SWORD', 7)); await wait(900); }
await page.screenshot({ path: `${out}/3-hub.png` });
// 路线图：点一个发亮的节点，预览牌出来，再点“出发”
const open = page.locator('.map-node.open');
const openCount = await open.count();
if (openCount < 2) problems.push(`开局应该有两三个能去的节点，页面上有 ${openCount} 个`);
await open.first().scrollIntoViewIfNeeded();
await open.first().click();
await wait(400);
await page.screenshot({ path: `${out}/3b-map-picked.png` });
const go = page.locator('.node-card .go');
await go.scrollIntoViewIfNeeded();
await go.click();
for (let i = 0; i < 60; i++) { if ((await page.evaluate(() => globalThis.__app.run?.phase ?? '')) === 'PLANNING') break; await wait(200); }
await wait(1500);
await page.screenshot({ path: `${out}/4-combat.png` });

// 看对手：光标停在第一个对手身上，情报卡要出来；对手的打算哪里都不该有
const foe = await page.evaluate(() => {
  const a = globalThis.__app;
  const r = a.canvas.getBoundingClientRect();
  const h = a.view.headScreen('e1');
  const f = a.view.feetScreen('e1');
  return { x: r.left + (h.x + f.x) / 2, y: r.top + h.y * 0.45 + f.y * 0.55 };
});
await page.mouse.move(foe.x, foe.y, { steps: 4 });
await wait(500);
const peek = await page.evaluate(() => {
  const a = globalThis.__app;
  const card = document.querySelector('.foe-card');
  return {
    card: !!card && card.style.display !== 'none',
    text: card ? card.innerText.replace(/\s+/g, ' ').slice(0, 80) : '',
    rings: a.view.reachRoot.children.length,
    intentLabels: document.querySelectorAll('.intent, .pre').length,
    uiSeesPlan: 'locked' in a.hud || 'locked' in a.hud.session || typeof a.view.showIntents === 'function',
    debugHooks: [typeof globalThis.__bot, typeof globalThis.__rules],
  };
});
await page.screenshot({ path: `${out}/5-look.png` });

// 出一招：往前走一步，朝前
const me = await page.evaluate(() => {
  const a = globalThis.__app;
  const u = a.run.combat.snapshot.actors.find((f) => f.team === 0);
  const r = a.canvas.getBoundingClientRect();
  const p = a.view.ruleToScreen(u.pos);
  const q = a.view.ruleToScreen([u.pos[0], u.pos[1] + 1.6]);
  const q2 = a.view.ruleToScreen([u.pos[0], u.pos[1] - 1.6]);
  return { x: r.left + p.x, y: r.top + p.y, ax: r.left + (q.y < q2.y ? q.x : q2.x), ay: r.top + Math.min(q.y, q2.y) };
});
await page.locator('.cmd').nth(0).click();
await wait(100);
await page.mouse.move(me.x, me.y, { steps: 3 });
await page.mouse.click(me.x, me.y);
await wait(100);
await page.mouse.move(me.ax, me.ay, { steps: 3 });
await wait(200);
await page.mouse.click(me.ax, me.ay);
await wait(900);
await page.screenshot({ path: `${out}/6-play.png` });
for (let i = 0; i < 100; i++) { if (!(await page.evaluate(() => globalThis.__app.hud?.busy ?? false))) break; await wait(150); }
await wait(600);
await page.screenshot({ path: `${out}/7-after.png` });
const end = await page.evaluate(() => ({ phase: globalThis.__app.run?.phase, round: globalThis.__app.run?.combat?.snapshot?.round }));
const ok = problems.length === 0 && end.round === 2 && peek.card && peek.rings > 0 && peek.intentLabels === 0 && !peek.uiSeesPlan;
console.log(JSON.stringify({ how, peek, end, problems }));
console.log(ok ? '正式包冒烟：通过（进了第 2 回合，看对手正常，页面没有报错）。' : '正式包冒烟：没通过。');
await browser.close();
server.close();
process.exit(ok ? 0 : 1);
