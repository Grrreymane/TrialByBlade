// 画质自动降：帧数够不上就降一档。只管数帧，不碰画面。
const NEXT = { high: 'mid', mid: 'low' };
const ENOUGH = 38; // 每秒这么多帧就算顺
const BAD = 24; // 低过这个，不用再看一轮，马上降
const LOOK = 2.4; // 看几秒算一轮
const WARM = 1.5; // 刚打开、刚换完画质，头几下不算
const GAP = 1; // 一下子隔了这么久：多半是切出去又回来
const GAIN = 1.2; // 降到底要快这么多才算有用

export class Pace {
  /** cap：这台机器最快也就这么多帧（省电模式常锁在 30），上一次试出来的。 */
  constructor(cap = 60) { this.cap = cap; this.slow = 0; this.from = null; this.rest(); }
  rest(lead = 0) { this.n = 0; this.t = 0; this.lead = lead; this.gaps = 0; }

  /** 这一帧隔了 real 秒，现在是 q 这一档。要换就返回换到哪一档。 */
  step(real, q) {
    if (real <= GAP) this.gaps = 0;
    else if (++this.gaps < 4) return null; // 连着几下都这样，才是真的慢
    if ((this.lead += real) < WARM) return null;
    this.n++;
    this.t += real;
    if (this.t < LOOK) return null;
    const fps = this.n / this.t;
    this.n = this.t = 0;
    if (fps >= Math.min(ENOUGH, this.cap * 0.8)) { this.slow = 0; this.from = null; return null; }
    if (q === 'low') {
      // 降到底也没快多少：卡的不是画面。升回去，记住它就这么快
      const f = this.from;
      this.from = null;
      if (!f || fps >= f.fps * GAIN) return null;
      this.cap = Math.round(fps);
      this.rest(-WARM);
      return f.q;
    }
    if (++this.slow < 2 && fps > BAD) return null;
    this.slow = 0;
    this.from ??= { q, fps };
    this.rest(-WARM);
    return NEXT[q];
  }
}
