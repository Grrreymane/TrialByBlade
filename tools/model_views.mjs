// 检查一个角色的模型本身：同一组角度各拍三张——着色、线框（面涂成纸色，只看布线）、破面检查（所有背面涂红）。
// 用法：node tools/model_views.mjs <B_TIGER|B_WOLF|B_FOX> [输出目录=/tmp/model_views] [pose=rest]
//   先 node tools/build.mjs --dev。拍完用 python3 tools/beast/model_sheet.py <目录> 拼成一张图，并数一数破面检查里有多少红色的像素
//   （封闭、面朝外的模型应该一个都没有）。
import { mkdirSync } from 'node:fs';
import { serve, launch } from './shot.mjs';

const [who = 'B_TIGER', out = '/tmp/model_views', pose = 'rest'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
// [名字, 人物朝向（270 是正对镜头）, 镜头俯角]
const VIEWS = [['front', 270, 6], ['front34', 315, 6], ['side', 0, 6], ['back34', 45, 6], ['back', 90, 6], ['back34b', 135, 6], ['side_b', 180, 6], ['front34b', 225, 6],
  ['top_front', 290, 50], ['top_back', 110, 50]];
// （从下往上看的角度这里拍不了——地面会挡住；下摆、袖口里面、下巴底下用离线的检查：python3 tools/beast/build_clean.py <物种>）
const MODES = [['shade', ''], ['wire', '&wire=2'], ['inside', '&inside=1']];
const server = await serve();
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 700, height: 1100 }, deviceScaleFactor: 1 });
for (const [name, face, pitch] of VIEWS) {
  for (const [mode, extra] of MODES) {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('ERR', e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/lab.html?view=beasts&who=${who}&pose=${pose}&face=${face}&pitch=${pitch}&r=1.25&cz=0.98&fov=10${extra}`);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/${mode}_${name}.png` });
    await page.close();
  }
}
await browser.close();
server.close();
console.log('saved to', out);
