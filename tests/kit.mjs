// 很小的测试工具：登记、断言、深比较（数值允许 1e-9 的误差，-0 等于 0）。
export const tests = [];
export function test(name, fn) {
  tests.push({ name, fn });
}

export class T {
  constructor(name) {
    this.name = name;
    this.count = 0;
    this.failures = [];
  }
  ok(cond, what) {
    this.count++;
    if (!cond && this.failures.length < 12) this.failures.push(what);
    else if (!cond) this.failures.overflow = (this.failures.overflow ?? 0) + 1;
    return !!cond;
  }
  eq(got, want, what) {
    return this.ok(Object.is(got, want) || got === want, `${what}：得到 ${JSON.stringify(got)}，应为 ${JSON.stringify(want)}`);
  }
  near(got, want, what, tol = 1e-9) {
    return this.ok(Math.abs(got - want) <= tol, `${what}：得到 ${got}，应为 ${want}`);
  }
  /** 深比较。返回第一处不同的位置（没有不同返回 ''）。 */
  same(got, want, what) {
    const where = diff(got, want, '');
    return this.ok(where === '', `${what}：${where}`);
  }
}

export function diff(a, b, path) {
  if (typeof a === 'number' && typeof b === 'number') {
    if (a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))) return '';
    return `${path || '值'} 得到 ${a}，应为 ${b}`;
  }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return a === b ? '' : `${path || '值'} 得到 ${JSON.stringify(a)}，应为 ${JSON.stringify(b)}`;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return `${path} 一边是数组一边不是`;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return `${path} 长度 ${a.length}，应为 ${b.length}`;
    for (let i = 0; i < a.length; i++) {
      const d = diff(a[i], b[i], `${path}[${i}]`);
      if (d) return d;
    }
    return '';
  }
  const ka = Object.keys(a).filter((k) => a[k] !== undefined);
  const kb = Object.keys(b).filter((k) => b[k] !== undefined);
  for (const k of kb) if (!ka.includes(k)) return `${path}.${k} 缺失`;
  for (const k of ka) if (!kb.includes(k)) return `${path}.${k} 多出来`;
  for (const k of ka) {
    const d = diff(a[k], b[k], `${path}.${k}`);
    if (d) return d;
  }
  return '';
}
