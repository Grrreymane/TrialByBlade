// 可存档的确定性随机流（Park–Miller）：状态是一个整数，跟着存档走。
const M = 2147483647;
const A = 48271;

export const Rng = {
  seed(runSeed, stream = 0) {
    const m1 = BigInt(M - 1);
    let v = (BigInt(Math.trunc(runSeed)) * 2654435761n + BigInt(stream) * 104729n + 12345n) % m1;
    if (v < 0n) v += m1;
    let s = Number(v) + 1;
    for (let i = 0; i < 4; i++) s = (s * A) % M;
    return s;
  },
};

/** 挂在某个对象字段上的随机流：每抽一次就把新状态写回去（obj[key]）。 */
export function stream(obj, key = 'rng') {
  const f = () => {
    obj[key] = (obj[key] * A) % M;
    return (obj[key] - 1) / (M - 1);
  };
  return {
    f,
    int: (n) => Math.floor(f() * n) % n,
    chance: (p) => f() < p,
    pick: (arr) => arr[Math.floor(f() * arr.length) % arr.length],
    shuffle(arr) {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(f() * (i + 1)) % (i + 1);
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    },
    /** 按权重抽一个：items 是 [值, 权重]。 */
    weighted(items) {
      let sum = 0;
      for (const [, w] of items) sum += w;
      let t = f() * sum;
      for (const [v, w] of items) {
        t -= w;
        if (t < 0) return v;
      }
      return items[items.length - 1][0];
    },
  };
}
