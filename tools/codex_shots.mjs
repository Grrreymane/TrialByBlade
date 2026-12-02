// 看技能图鉴和“几成抢位”的小印：标题页开图鉴、局内开图鉴（学过几样以后）、路线图上点一场有老练对手的战斗。
// 用法：node tools/codex_shots.mjs [--out=/tmp/codex] [--sizes=1280x720,390x844t] [--seed=3] [--weapon=W_SWORD]
import { mkdirSync } from 'node:fs';
import { serve, launch } from './shot.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? '1']));
const out = args.out ?? '/tmp/codex';
const sizes = (args.sizes ?? '1280x720,390x844t').split(',');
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
  const tap = async (loc) => {
    await loc.scrollIntoViewIfNeeded();
    const box = await loc.boundingBox();
    if (touch) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    else await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(450);
  };
  const shot = async (name) => {
    await page.screenshot({ path: `${out}/${size}-${name}.png` });
    console.log('  图', `${out}/${size}-${name}.png`);
  };
  const check = async (where) => {
    const bad = await page.evaluate(() => {
      const out = [];
      const sheet = document.querySelector('.sheet');
      if (sheet) {
        const r = sheet.getBoundingClientRect();
        if (r.left < -1 || r.right > innerWidth + 1) out.push('图鉴的纸横向超出屏幕');
        if (sheet.scrollWidth > sheet.clientWidth + 1) out.push('图鉴里有横向溢出');
        for (const c of sheet.querySelectorAll('.codex-card')) if (c.scrollHeight > c.clientHeight + 1) out.push(`牌「${c.querySelector('.nm')?.textContent}」里的字装不下`);
      }
      const junk = [...document.querySelectorAll('.sheet *, .page *')].filter((el) => el.children.length === 0 && /null|undefined|NaN/.test(el.textContent)).map((el) => el.textContent.slice(0, 40));
      if (junk.length) out.push('页面上有 ' + junk.join(' / '));
      return out;
    });
    for (const b of bad) problems.push(`[${size}] ${where}：${b}`);
  };
  await page.goto(`http://127.0.0.1:${server.address().port}/dev.html?fresh=1`);
  await page.waitForFunction(() => globalThis.__app && globalThis.__app.stage, null, { timeout: 20000 });
  await page.waitForTimeout(900);
  // 1. 标题页 → 技能图鉴
  await tap(page.locator('text=技能图鉴').first());
  const n0 = await page.locator('.codex-card').count();
  await shot('1-codex-title');
  await check('标题页的图鉴');
  await page.evaluate(() => { const s = document.querySelector('.sheet'); s.scrollTop = s.scrollHeight; });
  await page.waitForTimeout(200);
  await shot('1b-codex-title-bottom');
  const tally = await page.evaluate(() => document.querySelector('.codex-tally .big')?.textContent);
  if (Number(tally) !== n0) problems.push(`[${size}] 图鉴写着 ${tally} 种，牌有 ${n0} 张`);
  await tap(page.locator('.sheet >> text=关闭').first());
  // 2. 开一局，走几站，再从行囊旁边的按钮开图鉴
  await page.evaluate(([w, seed]) => { globalThis.__app.startRun(w, seed); globalThis.__dev.advance(globalThis.__app, 3); }, [args.weapon ?? 'W_SWORD', Number(args.seed ?? 3)]);
  await page.waitForTimeout(700);
  await tap(page.locator('.codex-btn').first());
  await shot('2-codex-in-run');
  await check('局内的图鉴');
  const st = await page.evaluate(() => {
    const r = globalThis.__app.run;
    return { learned: r.learned.techniques.length + r.learned.passives.length + r.learned.qinggong.length, stamped: document.querySelectorAll('.codex-card.has').length, other: document.querySelectorAll('.codex-group.other').length };
  });
  if (st.learned !== st.stamped) problems.push(`[${size}] 学会了 ${st.learned} 样，图鉴上盖了章的有 ${st.stamped} 张`);
  if (st.other !== 2) problems.push(`[${size}] 另外两把兵器的秘技应该变淡，现在变淡的有 ${st.other} 组`);
  await tap(page.locator('.sheet >> text=关闭').first());
  // 3. 路线图上找一个有“几成抢位”的对手的节点，点开看小印
  const target = await page.evaluate(() => {
    const a = globalThis.__app;
    for (const id in a.run.map.nodes) {
      const pv = globalThis.__runLogic.nodePreview(a.run, id);
      if (pv.enemies.some((e) => e.tier.level >= 2 && e.tier.sharp < 1 && e.kind !== 'master') && !a.run.path.includes(id)) return id;
    }
    return '';
  });
  if (target) {
    await page.locator(`.map-node[data-node="${target}"]`).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await tap(page.locator(`.map-node[data-node="${target}"]`));
    await shot('3-map-veteran');
    const chips = await page.evaluate(() => [...document.querySelectorAll('.node-card .seal-chip')].map((c) => c.textContent));
    console.log('  预览牌上的小印：', chips.join('、'));
    if (!chips.some((c) => /偶尔|时常|多半/.test(c))) problems.push(`[${size}] 预览牌上没有“几成抢位”的小印`);
  } else problems.push(`[${size}] 这张图上没找到有老练对手的节点（换个种子）`);
  await tap(page.locator('.map-node.k-trial'));
  await shot('4-map-trial');
  console.log('  掌门的小印：', (await page.evaluate(() => [...document.querySelectorAll('.node-card .seal-chip')].map((c) => c.textContent))).join('、'));
  await ctx.close();
}
await browser.close();
server.close();
console.log(problems.length ? `有 ${problems.length} 个问题：\n` + problems.join('\n') : '没有报错，检查通过');
process.exit(problems.length ? 1 : 0);
