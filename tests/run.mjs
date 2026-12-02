// 测试入口：node tests/run.mjs [名字里要包含的字]
import { readdirSync } from 'node:fs';
import { tests, T } from './kit.mjs';
import { DATA } from '../src/data.js';
import { Content } from '../src/core/content.js';

if (!Content.load(DATA)) {
  console.log('内容校验没通过：', Content.errors);
  process.exit(1);
}
const filter = process.argv[2] ?? '';
for (const f of readdirSync(new URL('.', import.meta.url)).filter((n) => n.endsWith('.test.mjs')).sort()) {
  await import('./' + f);
}
let ran = 0;
let asserts = 0;
let failed = 0;
for (const { name, fn } of tests) {
  if (filter && !name.includes(filter)) continue;
  const t = new T(name);
  try {
    await fn(t);
  } catch (e) {
    t.ok(false, `运行中出错：${e.stack ?? e}`);
  }
  ran++;
  asserts += t.count;
  if (t.failures.length) {
    failed++;
    console.log(`✗ ${name}`);
    for (const f of t.failures) console.log(`    ${String(f).slice(0, 400)}`);
    if (t.failures.overflow) console.log(`    ……另有 ${t.failures.overflow} 处`);
  }
}
console.log(`测试 ${ran} 个，断言 ${asserts} 条，没通过的测试 ${failed} 个`);
process.exit(failed ? 1 : 0);
