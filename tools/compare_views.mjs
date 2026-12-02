// 三张设计稿（正面、侧面、背面）各拍一张同角度的游戏截图，好并排对比（拼图见 tools/beast/compare_views.py）。
//   正面：摆成正面设计稿的站姿，俯 8°；侧面、背面：站直（那两张图的站法），平视。侧面图上没画兵器，拍侧面时把兵器藏起来；
//   侧面图上那只手是空着握拳的，所以拍“空着的手”那一侧：老虎空着的是左手，从左边拍、再左右翻过来（拼图时翻），狐狸从右边拍。
// 和 compare_beasts.mjs 一样：一个一个拍、长焦（fov=3），并记下角色脚下那一点和正上方一米处在截图里的位置。
// 用法：node tools/build.mjs --dev && node tools/compare_views.mjs [输出目录=/tmp/wm-views] [B_TIGER,B_WOLF,B_FOX]
import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { serve, launch } from './shot.mjs';

const out = process.argv[2] ?? '/tmp/wm-views';
const who = (process.argv[3] ?? 'B_TIGER,B_WOLF,B_FOX').split(',');
await mkdir(out, { recursive: true });
const server = await serve();
const browser = await launch();
const SCALE = 2;
const ctx = await browser.newContext({ viewport: { width: 1100, height: 1100 }, deviceScaleFactor: SCALE });
const errors = [];
const info = { scale: SCALE, shots: {} };
const VIEWS = [
  ['front', 'pose=art&face=270&pitch=8', 8],
  ['side', 'pose=rest&arms=0&face=0&pitch=1', 1],
  ['back', 'pose=rest&face=90&pitch=1', 1],
];
const LEFT_SIDE = { B_TIGER: true };   // 空着的手在左边的角色
for (const w of who) {
  for (const [name, query, pitch] of VIEWS) {
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${w} ${name}] ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`[${w} ${name}] ${e.message}`));
    const flip = name === 'side' && LEFT_SIDE[w];
    await page.goto(`http://127.0.0.1:${server.address().port}/lab.html?view=beasts&who=${w}&${flip ? query.replace('face=0', 'face=180') : query}&r=1.9&cz=1.1&fov=3`);
    await page.waitForTimeout(2200);
    const [a] = await page.evaluate(() => window.__labAnchors());
    const file = `${name}_${a.species}.png`;
    info.shots[`${name}_${a.species}`] = { file, foot: a.foot, up: a.up, pitch, flip: !!flip };
    await page.screenshot({ path: join(out, file) });
    await page.close();
  }
}
await writeFile(join(out, 'anchors.json'), JSON.stringify(info, null, 1));
console.log(errors.length ? errors.join('\n') : '页面没有报错。');
console.log('saved', out);
await browser.close();
server.close();
