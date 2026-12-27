// 用无头浏览器打开 dist 里的页面截图。
// 用法：node tools/shot.mjs <page.html?query> <out.png> [宽x高] [等待毫秒] [--touch]
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Playwright：先找项目里装的，再找这台机器公用的。 */
function playwright() {
  for (const from of [import.meta.url, '/opt/npm-tools/node_modules/']) {
    try { return createRequire(from)('playwright'); } catch { /* 换下一处找 */ }
  }
  throw new Error('没有 Playwright：先 npm i -D playwright');
}
const { chromium } = playwright();
const CHROME = process.env.CHROME ?? ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((f) => existsSync(f)); // 都没有就用 Playwright 自带的
const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.css': 'text/css' };

export function serve() {
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      const path = decodeURIComponent(req.url.split('?')[0]);
      try {
        const body = await readFile(join(root, path === '/' ? 'index.html' : path));
        res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
        res.end(body);
      } catch {
        res.writeHead(404);
        res.end('not found');
      }
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

export async function launch() {
  return chromium.launch({
    executablePath: CHROME,
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--hide-scrollbars', '--disable-background-networking', '--disable-sync', '--no-first-run', '--disable-component-update', '--disable-features=IdentityConsistency,AccountConsistency,OptimizationHints'],
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [target, outFile, size = '1280x720', wait = '900'] = process.argv.slice(2);
  const touch = process.argv.includes('--touch');
  const [w, h] = size.split('x').map(Number);
  const server = await serve();
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: touch ? 2 : 1, hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message + '\n' + String(e.stack ?? '').split('\n').slice(0, 6).join('\n')));
  await page.goto(`http://127.0.0.1:${server.address().port}/${target}`);
  await page.waitForFunction(() => window.__ready, null, { timeout: 60000 }).catch(() => {}); // 页面说好了再拍
  await page.waitForTimeout(Number(wait));
  await page.screenshot({ path: outFile });
  if (errors.length) console.log(errors.slice(0, 12).join('\n'));
  console.log('saved', outFile);
  await browser.close();
  server.close();
}
