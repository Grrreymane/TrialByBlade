// 可存档的确定性随机流（Park–Miller）。状态是一个整数，随存档保存。照搬 rng.gd。

const M = 2147483647;
const A = 48271;

export const Rng = {
  seedState(runSeed, stream) {
    // GDScript 这里是 64 位整数运算，乘积会超过 2^53，所以用 BigInt
    const m1 = BigInt(M - 1);
    let v = (BigInt(runSeed) * 2654435761n + BigInt(stream) * 104729n + 12345n) % m1;
    if (v < 0n) v += m1;
    let s = Number(v) + 1;
    for (let i = 0; i < 4; i++) s = (s * A) % M; // 先空转几步，让相邻种子的首个输出拉开
    return s;
  },

  /** 返回 [value, newState]，value 在 [0, M-1)。 */
  next(state) {
    const s = (state * A) % M; // s < 2^31，A < 2^16，乘积在双精度的整数范围内
    return [s - 1, s];
  },

  /** 等权、无放回地从 ids 里抽 count 个。ids 先按内容 ID 排序。返回 {picked, state}。 */
  pick(ids, count, state) {
    const pool = ids.slice().sort();
    const picked = [];
    let s = state;
    while (picked.length < count && pool.length > 0) {
      const r = Rng.next(s);
      s = r[1];
      const i = r[0] % pool.length;
      picked.push(pool[i]);
      pool.splice(i, 1);
    }
    return { picked, state: s };
  },
};
