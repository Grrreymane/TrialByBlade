// 演出的时钟：跟着台子的时间走（顿帧、慢动作对它都有效）。wait / run 都返回 Promise。
export const ease = {
  lin: (u) => u,
  out: (u) => 1 - (1 - u) ** 3,
  in: (u) => u * u * u,
  io: (u) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2),
  back: (u) => 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2,
  quad: (u) => 1 - (1 - u) ** 2,
  bounce(u) {
    const n = 7.5625, d = 2.75;
    if (u < 1 / d) return n * u * u;
    if (u < 2 / d) return n * (u -= 1.5 / d) * u + 0.75;
    if (u < 2.5 / d) return n * (u -= 2.25 / d) * u + 0.9375;
    return n * (u -= 2.625 / d) * u + 0.984375;
  },
};

/** 画面上出的错：照样报出去，但不打断正在演的。 */
export const report = (e) => { setTimeout(() => { throw e; }); };

export class Clock {
  constructor() {
    this.jobs = [];
    this.rate = 1; // 玩家点一下屏幕，演出加速
  }
  run(sec, fn, e = ease.lin) {
    return new Promise((done) => {
      if (sec <= 0) { fn?.(1); done(); return; }
      this.jobs.push({ t: 0, sec, fn, e, done });
      fn?.(e(0));
    });
  }
  wait(sec) { return this.run(sec, null); }
  update(dt) {
    dt *= this.rate;
    const jobs = this.jobs;
    this.jobs = [];
    for (const j of jobs) {
      j.t += dt;
      let u = Math.min(1, j.t / j.sec);
      try { j.fn?.(j.e(u)); } catch (e) { report(e); u = 1; } // 这一件算演完了，后面的接着来
      if (u >= 1) j.done();
      else this.jobs.push(j);
    }
  }
  clear() { this.jobs = []; }
}
