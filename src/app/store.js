// 存在这台设备上的东西：打到一半的局、设置、见过的心法、开到几重天、每日的最好成绩。
const KEY = 'trial-by-blade.2';
const fresh = () => ({ v: 1, run: null, guide: false, seen: {}, met: {}, wins: {}, heat: 0, daily: {}, last: 'tiger', set: { music: 0.55, sfx: 0.8, quality: 'auto', speed: 1 } });

export function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s?.v === 1) return { ...fresh(), ...s, set: { ...fresh().set, ...s.set } };
  } catch { /* 存不了、读坏了都当第一次玩 */ }
  return fresh();
}
export function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 无痕模式之类：不存也能玩 */ }
}
export function wipe() {
  try { localStorage.removeItem(KEY); } catch { /* 同上 */ }
  return fresh();
}
