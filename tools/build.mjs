// 打包：src/app/main.js → dist/。
// 用法：node tools/build.mjs [--dev]   （--dev 不压缩，另外出两页：dev.html 直接开一场，lab.html 看人物）
import { build } from 'esbuild';
import { writeFileSync, mkdirSync, copyFileSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dev = process.argv.includes('--dev');
const out = join(root, 'dist');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const entries = { index: join(root, 'src/app/main.js') };
if (dev) Object.assign(entries, { dev: join(root, 'src/app/dev.js'), lab: join(root, 'src/app/lab.js') });

await build({
  entryPoints: entries,
  outdir: out,
  bundle: true,
  format: 'esm',
  target: ['es2022'],
  minify: !dev,
  sourcemap: dev ? 'inline' : false,
  loader: { '.json': 'json', '.css': 'text', '.webp': 'dataurl', '.bin': 'binary' },
  logLevel: 'warning',
});

const page = (title, script) => `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">
<meta name="theme-color" content="#2a2321">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="description" content="论剑：画一笔，斩一路。">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cpath d='M6 0h20l6 6v20l-6 6H6l-6-6V6z' fill='%23b5382c'/%3E%3Cpath d='M25 5l2 2-2 6-11 11-5-5L20 8zM8 19l5 5-2 2-1.500-1.500L7 27l-2-2 2.500-2.500L6 21z' fill='%23fff1dc'/%3E%3C/svg%3E">
<link rel="preload" href="./title.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="./body.woff2" as="font" type="font/woff2" crossorigin>
<title>${title}</title>
<style>
html, body { margin: 0; height: 100%; background: #2a2321; overflow: hidden; overscroll-behavior: none; }
#app { position: fixed; inset: 0; }
</style>
</head>
<body>
<div id="app"></div>
<script type="module" src="./${script}"></script>
</body>
</html>
`;
writeFileSync(join(out, 'index.html'), page('论剑', 'index.js'));
if (dev) {
  writeFileSync(join(out, 'dev.html'), page('论剑 · 开一场', 'dev.js'));
  writeFileSync(join(out, 'lab.html'), page('论剑 · 人物', 'lab.js'));
}
const fonts = join(root, 'assets/fonts');
for (const f of readdirSync(fonts)) if (f.endsWith('.woff2')) copyFileSync(join(fonts, f), join(out, f));
console.log('built:', Object.keys(entries).join(', '), dev ? '(dev)' : '');
