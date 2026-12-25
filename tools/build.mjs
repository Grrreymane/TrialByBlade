// 打包：src/main.js → dist/index.js，另有一个只给开发看的美术实验页 lab。
// 用法：node tools/build.mjs [--dev]   （--dev 不压缩，带 lab 页）
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dev = process.argv.includes('--dev');
const out = join(root, 'dist');
mkdirSync(out, { recursive: true });

const entries = {};
if (existsSync(join(root, 'src/main.js'))) entries.index = join(root, 'src/main.js');
if (dev && existsSync(join(root, 'src/lab.js'))) entries.lab = join(root, 'src/lab.js');
if (dev && existsSync(join(root, 'src/lab2.js'))) entries.lab2 = join(root, 'src/lab2.js');
if (dev && existsSync(join(root, 'src/lab3.js'))) entries.lab3 = join(root, 'src/lab3.js');
if (dev && existsSync(join(root, 'src/dev.js'))) entries.dev = join(root, 'src/dev.js');

await build({
  entryPoints: entries,
  outdir: out,
  bundle: true,
  format: 'esm',
  target: ['es2022'],
  minify: !dev,
  sourcemap: dev ? 'inline' : false,
  loader: { '.json': 'json', '.css': 'text', '.svg': 'text', '.webp': 'dataurl' },
  logLevel: 'warning',
});

const page = (title, script, extra = '') => `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">
<meta name="theme-color" content="#ebe3cf">
<link rel="icon" href="data:,">
<title>${title}</title>
<style>
html, body { margin: 0; height: 100%; background: #ebe3cf; overflow: hidden; }
#app { position: fixed; inset: 0; }
${extra}
</style>
</head>
<body>
<div id="app"></div>
<script type="module" src="./${script}"></script>
</body>
</html>
`;

if (entries.index) writeFileSync(join(out, 'index.html'), page('论剑', 'index.js'));
if (entries.lab) writeFileSync(join(out, 'lab.html'), page('论剑 · 美术实验', 'lab.js'));
if (entries.lab2) writeFileSync(join(out, 'lab2.html'), page('论剑 · 试', 'lab2.js'));
if (entries.lab3) writeFileSync(join(out, 'lab3.html'), page('论剑 · 人物', 'lab3.js'));
if (entries.dev) writeFileSync(join(out, 'dev.html'), page('论剑 · 开发', 'dev.js'));

const fonts = join(root, 'assets/fonts');
if (existsSync(fonts)) {
  for (const f of readdirSync(fonts)) if (f.endsWith('.woff2')) copyFileSync(join(fonts, f), join(out, f));
}
console.log('built:', Object.keys(entries).join(', '), dev ? '(dev)' : '');
