// 浏览器实测：起一个本地静态服务器，用无头 Chrome 打开网页版，记录控制台、截图、音频与存档。
// 用法：node tools/web_check.mjs <构建目录> <输出目录> [--drive=脚本名] [--opt=k:v ...] [--reload-drive=脚本名]
// 自测构建（含 tests/）才认 --drive；正式构建只做启动、点击、音频检查。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || '/opt/npm-tools/node_modules/playwright');

const [dir, out, ...rest] = process.argv.slice(2);
const drive = (rest.find(a => a.startsWith('--drive=')) || '').slice(8);
const reloadDrive = (rest.find(a => a.startsWith('--reload-drive=')) || '').slice(15);
const opts = rest.filter(a => a.startsWith('--opt='));
const strictCsp = rest.includes('--csp');
const size = (rest.find(a => a.startsWith('--size=')) || '--size=1280x720').slice(7).split('x').map(Number);
fs.mkdirSync(out, { recursive: true });

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.pck': 'application/octet-stream', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon' };
let userArgs = [];
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.join(dir, p);
  if (!file.startsWith(path.resolve(dir)) && !file.startsWith(dir)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    if (p === '/index.html' && userArgs.length) {
      // 把启动参数写进页面配置（相当于命令行的 -- 之后的部分）
      data = Buffer.from(data.toString().replace('"args":[]', '"args":' + JSON.stringify(['--', ...userArgs])));
    }
    const headers = { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' };
    // --csp：模拟较严格的托管环境（不允许 eval，只允许编译 WebAssembly 和读取自己的文件）
    if (strictCsp) headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:";
    res.writeHead(200, headers);
    res.end(data);
  });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=user-gesture-required'],
});
const context = await browser.newContext({ viewport: { width: size[0], height: size[1] } });
const page = await context.newPage();
const logs = [];
page.on('console', m => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', e => logs.push(`[pageerror] ${e.message}`));
await page.addInitScript(() => {
  // 记录音频上下文和实际开始播放的声音数量
  window.__audio = { contexts: [], starts: 0 };
  const AC = window.AudioContext;
  window.AudioContext = class extends AC { constructor(...a) { super(...a); window.__audio.contexts.push(this); } };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) { window.__audio.starts++; return start.apply(this, a); };
});

const report = { url, size, files: {}, steps: [] };
for (const f of fs.readdirSync(dir)) report.files[f] = fs.statSync(path.join(dir, f)).size;

async function boot(label, args) {
  userArgs = args;
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load' });
  // 引擎起来的标志：画布出现且状态层消失
  await page.waitForFunction(() => {
    const c = document.querySelector('canvas');
    const s = document.getElementById('status');
    return c && c.width > 0 && (!s || s.style.display === 'none' || s.style.visibility === 'hidden' || s.childElementCount === 0 || getComputedStyle(s).display === 'none');
  }, null, { timeout: 180000 });
  const ms = Date.now() - t0;
  report.steps.push({ step: label + ':boot', ms });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, `${label}_boot.png`) });
  return ms;
}

async function waitDriver(label, minutes) {
  const deadline = Date.now() + minutes * 60000;
  let n = 0;
  while (Date.now() < deadline) {
    const line = logs.find(l => l.includes('DRIVER_RESULT'));
    if (line) { report.steps.push({ step: label + ':driver', result: line }); return line; }
    await page.waitForTimeout(5000);
    if (++n % 6 === 0) await page.screenshot({ path: path.join(out, `${label}_t${String(n / 6).padStart(2, '0')}.png`) });
  }
  report.steps.push({ step: label + ':driver', result: 'TIMEOUT' });
  return 'TIMEOUT';
}

try {
  if (drive) {
    await boot(drive, ['--drive=' + drive, ...opts]);
    const r = await waitDriver(drive, 14);
    await page.screenshot({ path: path.join(out, `${drive}_end.png`) });
    if (reloadDrive && r.includes('OK')) {
      logs.push('--- reload ---');
      const before = logs.length;
      await boot(reloadDrive, ['--drive=' + reloadDrive, '--opt=keep:1']);
      const deadline = Date.now() + 5 * 60000;
      let line;
      while (Date.now() < deadline && !(line = logs.slice(before).find(l => l.includes('DRIVER_RESULT')))) await page.waitForTimeout(3000);
      report.steps.push({ step: reloadDrive + ':driver', result: line || 'TIMEOUT' });
      await page.screenshot({ path: path.join(out, `${reloadDrive}_end.png`) });
    }
  } else {
    await boot('play', []);
    const audioBefore = await page.evaluate(() => ({ n: window.__audio.contexts.length, states: window.__audio.contexts.map(c => c.state), starts: window.__audio.starts }));
    // 真实的鼠标操作：新的一局 → 选剑 → 出发
    const sx = size[0] / 1280, sy = size[1] / 720;
    await page.mouse.click(226 * sx, 338 * sy); await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(out, 'play_weapons.png') });
    await page.mouse.click(245 * sx, 664 * sy); await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(out, 'play_hub.png') });
    await page.mouse.click(367 * sx, 662 * sy); await page.waitForTimeout(2500);
    await page.mouse.move(600 * sx, 380 * sy); await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(out, 'play_combat.png') });
    const audioAfter = await page.evaluate(() => ({ n: window.__audio.contexts.length, states: window.__audio.contexts.map(c => c.state), starts: window.__audio.starts }));
    report.audio = { before: audioBefore, after: audioAfter };
    // 帧率：数 3 秒内的 requestAnimationFrame（软件渲染下只作参考）
    report.fps = await page.evaluate(() => new Promise(r => { let n = 0; const t = performance.now(); (function f() { n++; if (performance.now() - t < 3000) requestAnimationFrame(f); else r(n / 3); })(); }));
    // 存档：等浏览器存储里出现“战斗中”的存档，再刷新页面
    const tSave = Date.now();
    report.saved_phase = null;
    while (Date.now() - tSave < 60000) {
      report.saved_phase = await page.evaluate(() => new Promise(done => {
        const rq = indexedDB.open('/userfs');
        rq.onerror = () => done('open-error');
        rq.onsuccess = () => {
          const db = rq.result;
          const store = db.transaction(['FILE_DATA'], 'readonly').objectStore('FILE_DATA');
          const all = store.getAllKeys();
          all.onsuccess = () => {
            const key = all.result.find(k => String(k).endsWith('/run_save.json'));
            if (!key) { db.close(); return done(null); }
            const g = store.get(key);
            g.onsuccess = () => { const m = new TextDecoder().decode(g.result.contents).match(/"phase":"([A-Z_]+)"/); db.close(); done(m && m[1]); };
          };
        };
      }));
      if (report.saved_phase === 'PLANNING') break;
      await page.waitForTimeout(2000);
    }
    report.save_wait_ms = Date.now() - tSave;
    await boot('reload', []);
    // 点“继续这一局”：应回到刚才那场战斗
    await page.mouse.click(226 * sx, 340 * sy); await page.waitForTimeout(2500);
    await page.screenshot({ path: path.join(out, 'reload_continue.png') });
    report.idb = await page.evaluate(() => indexedDB.databases ? indexedDB.databases().then(d => d.map(x => x.name)) : []);
  }
} catch (e) {
  report.error = String(e);
  try { await page.screenshot({ path: path.join(out, 'error.png') }); } catch (_) {}
}
report.errors = logs.filter(l => l.startsWith('[error]') || l.startsWith('[pageerror]')).slice(0, 30);
fs.writeFileSync(path.join(out, 'console.log'), logs.join('\n'));
fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
server.close();
process.exit(report.error || report.steps.some(s => (s.result || '').includes('FAIL') || s.result === 'TIMEOUT') ? 1 : 0);
