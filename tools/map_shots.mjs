// 只看“路上”那张路线图：几种屏幕各截几张（刚开局、点了一个节点、走到半路、点了走不到的节点）。
// 用法：node tools/map_shots.mjs [--seed=7] [--weapon=W_SWORD] [--out=/tmp/mapshots] [--sizes=1280x720,390x844t,844x390t]
//   尺寸后面带 t 的按触屏手机来开。半路的局面是直接用规则把这一局往前推出来的（不在浏览器里真打），只为了看图。
import { mkdirSync } from 'node:fs';
import { serve, launch } from './shot.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? '1']));
const out = args.out ?? '/tmp/mapshots';
const sizes = (args.sizes ?? '1280x720,390x844t,844x390t').split(',');
mkdirSync(out, { recursive: true });
const server = await serve();
const browser = await launch();
const problems = [];
for (const size of sizes) {
  const touch = size.endsWith('t');
  const [W, H] = size.replace('t', '').split('x').map(Number);
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: touch ? 2 : 1, hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' || (m.type() === 'warning' && !/GL Driver|GPU stall|WebGL/.test(m.text()))) problems.push(`[${size}] [${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`[${size}] [pageerror] ` + e.message));
  const tap = async (sel) => {
    const el = page.locator(sel).first();
    await el.scrollIntoViewIfNeeded();
    const box = await el.boundingBox();
    if (touch) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    else await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(450);
  };
  const shot = async (name) => {
    await page.screenshot({ path: `${out}/${size}-${name}.png` });
    console.log('  图', `${out}/${size}-${name}.png`);
  };
  await page.goto(`http://127.0.0.1:${server.address().port}/dev.html?fresh=1`);
  await page.waitForFunction(() => globalThis.__app && globalThis.__app.stage, null, { timeout: 20000 });
  await page.waitForTimeout(900);
  await page.evaluate(([w, seed]) => globalThis.__app.startRun(w, seed), [args.weapon ?? 'W_SWORD', Number(args.seed ?? 7)]);
  await page.waitForTimeout(700);
  await shot('1-start');
  await tap('.map-node.open');
  await shot('2-picked');
  // 用规则把这一局推到半路（过了问艺掌门），再回到图上
  await page.evaluate(() => globalThis.__dev.advance(globalThis.__app, 5));
  await page.waitForTimeout(700);
  await shot('3-midway');
  await tap('.map-node.open');
  await shot('4-midway-picked');
  const off = await page.locator('.map-node.off').count();
  if (off) {
    await tap('.map-node.off');
    await shot('5-off-picked');
  }
  await tap('.map-node.k-final');
  await shot('6-final-picked');
  // 版面：节点有没有互相压着、有没有跑出图外
  const layoutIssues = await page.evaluate(() => {
    const out = [];
    const board = document.querySelector('.map').getBoundingClientRect();
    const nodes = [...document.querySelectorAll('.map .map-node')].map((el) => ({ id: el.dataset.node, r: el.getBoundingClientRect() }));
    for (const n of nodes) {
      if (n.r.left < board.left - 1 || n.r.right > board.right + 1 || n.r.top < board.top - 1 || n.r.bottom > board.bottom + 1) out.push(`${n.id} 跑出图外`);
    }
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i].r, b = nodes[j].r;
      const d = Math.hypot(a.left + a.width / 2 - b.left - b.width / 2, a.top + a.height / 2 - b.top - b.height / 2);
      if (d < (a.width + b.width) / 2 + 4) out.push(`${nodes[i].id} 和 ${nodes[j].id} 挨得太近（圆心距 ${d.toFixed(0)}）`);
    }
    const bad = [...document.querySelectorAll('.page *')].filter((el) => el.children.length === 0 && /null|undefined|NaN/.test(el.textContent)).map((el) => el.textContent.slice(0, 40));
    if (bad.length) out.push('页面上有 ' + bad.join(' / '));
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push('页面横向溢出');
    return out;
  });
  for (const x of layoutIssues) problems.push(`[${size}] ${x}`);
  await ctx.close();
}
await browser.close();
server.close();
console.log(problems.length ? `有 ${problems.length} 个问题：\n` + problems.join('\n') : '没有报错，版面检查通过');
process.exit(problems.length ? 1 : 0);
