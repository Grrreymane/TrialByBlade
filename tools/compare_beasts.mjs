// 把三个角色一个一个摆成设计稿的站姿、用设计稿的角度拍下来（正面和背面，二倍大小），
// 并记下角色在截图里的位置，好和设计稿对齐着裁（拼图见 tools/beast/compare_sheet.py）。
// 一个一个拍、而且换成长焦（fov=3，镜头退到六十米外）：游戏里的镜头有透视，离镜头近的东西（伸在身前的手、兵器）会显得大一圈、往外偏，
// 和设计稿那种接近正视的画法对不上；三个站一排的话两边的还会被看到一点侧面。
// 用法：node tools/build.mjs --dev && node tools/compare_beasts.mjs [输出目录=/tmp/wm-compare]
import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { serve, launch } from './shot.mjs';

const out = process.argv[2] ?? '/tmp/wm-compare';
await mkdir(out, { recursive: true });
const server = await serve();
const browser = await launch();
const SCALE = 2;
const ctx = await browser.newContext({ viewport: { width: 1100, height: 1100 }, deviceScaleFactor: SCALE });
const errors = [];
const info = { scale: SCALE, shots: {} };
for (const who of ['B_TIGER', 'B_WOLF', 'B_FOX']) {
  for (const [name, face] of [['front', 270], ['back', 90]]) {
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${who} ${name}] ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`[${who} ${name}] ${e.message}`));
    await page.goto(`http://127.0.0.1:${server.address().port}/lab.html?view=beasts&pose=art&who=${who}&pitch=8&r=1.9&cz=1.1&fov=3&face=${face}`);
    await page.waitForTimeout(2200);
    const [a] = await page.evaluate(() => window.__labAnchors());
    const file = `${name}_${a.species}.png`;
    info.shots[`${name}_${a.species}`] = { file, foot: a.foot, up: a.up };
    await page.screenshot({ path: join(out, file) });
    await page.close();
  }
}
await writeFile(join(out, 'anchors.json'), JSON.stringify(info, null, 1));
console.log(errors.length ? errors.join('\n') : '页面没有报错。');
console.log('saved', out);
await browser.close();
server.close();
