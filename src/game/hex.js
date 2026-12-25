// 六角格棋盘（尖角朝上，一排一排错开半格）。格子用编号，邻居查表。
// 方向 0～5：东、东北、西北、西、西南、东南（逆时针）。世界坐标：x 朝东，z 朝南，格子外接圆半径为 1。

export const SQ3 = Math.sqrt(3);
const STEP = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]]; // 轴坐标 (q, r)
export const opposite = (d) => (d + 3) % 6;
/** 两个方向差几个 60°（0～3）。 */
export const turn = (a, b) => {
  const k = (((b - a) % 6) + 6) % 6;
  return k > 3 ? 6 - k : k;
};

const cache = new Map();

/** 棋盘：h 排，单数排 w 格、双数排 w-1 格（左右对称）。同样大小共用一份。 */
export function board(w, h) {
  const key = w * 100 + h;
  if (cache.has(key)) return cache.get(key);
  const q = [], r = [], x = [], z = [];
  const at = new Map();
  for (let row = 0; row < h; row++) {
    const n = row % 2 ? w - 1 : w;
    for (let c = 0; c < n; c++) {
      const id = q.length;
      q.push(c - (row - (row & 1)) / 2);
      r.push(row);
      x.push(SQ3 * (c + (row % 2 ? 0.5 : 0) - (w - 1) / 2));
      z.push(1.5 * (row - (h - 1) / 2));
      at.set(q[id] * 1000 + r[id], id);
    }
  }
  const n = q.length;
  const nb = new Int16Array(n * 6).fill(-1);
  for (let i = 0; i < n; i++) for (let d = 0; d < 6; d++) nb[i * 6 + d] = at.get((q[i] + STEP[d][0]) * 1000 + r[i] + STEP[d][1]) ?? -1;
  const dist = new Uint8Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const dq = q[i] - q[j], dr = r[i] - r[j];
    dist[i * n + j] = (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
  }
  const B = {
    w, h, n, q, r, x, z, nb,
    next: (i, d) => nb[i * 6 + d],
    dist: (i, j) => dist[i * n + j],
    /** 相邻两格之间的方向；不相邻返回 -1。 */
    dirTo(i, j) {
      for (let d = 0; d < 6; d++) if (nb[i * 6 + d] === j) return d;
      return -1;
    },
    /** 从 i 看 j 大致在哪个方向（取最接近的一个）。 */
    face(i, j) {
      if (i === j) return 0;
      const a = Math.atan2(-(z[j] - z[i]), x[j] - x[i]);
      return ((Math.round(a / (Math.PI / 3)) % 6) + 6) % 6;
    },
    /** 正好在一条直线上时的方向，否则 -1。 */
    lineDir(i, j) {
      const dq = q[j] - q[i], dr = r[j] - r[i];
      if (i === j) return -1;
      if (dr === 0) return dq > 0 ? 0 : 3;
      if (dq === 0) return dr > 0 ? 5 : 2;
      if (dq === -dr) return dq > 0 ? 1 : 4;
      return -1;
    },
    ring(i, k = 1) {
      const out = [];
      for (let j = 0; j < n; j++) if (dist[i * n + j] === k) out.push(j);
      return out;
    },
  };
  cache.set(key, B);
  return B;
}
