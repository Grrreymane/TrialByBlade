// 每件事是什么声音。连斩的音照五声音阶一级一级往上走。
import { Desk } from './synth.js';
import { Music } from './music.js';

const SCALE = [0, 3, 5, 7, 10]; // 羽调：A C D E G
/** 五声音阶第 n 级的频率（0 是 A3）。 */
export const note = (n, base = 220) => base * 2 ** ((SCALE[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5)) / 12);

export class Sound {
  constructor() {
    this.d = new Desk();
    this.m = new Music(this.d);
    this.on = false;
    this.lastAt = new Map();
  }
  wake() {
    const first = !this.d.ctx;
    this.on = this.d.wake();
    if (first && this.on) this.m.begin();
  }
  /** 同一种声音隔太近就不重复出（一群人同时动的时候）。 */
  skip(key, gap = 0.04) {
    if (!this.on || this.mute) return true;
    const t = this.d.now;
    if (t - (this.lastAt.get(key) ?? -9) < gap) return true;
    this.lastAt.set(key, t);
    return false;
  }
  duck(v, sec = 0.05) { if (this.on) this.d.duck.gain.setTargetAtTime(v, this.d.now, sec); }

  // ---------- 画 ----------
  touch() { if (this.skip('touch')) return; this.d.pluck(note(0), { v: 0.22, sec: 1, bright: 0.3 }); }
  add(n, hit) {
    if (this.skip('add', 0.015)) return;
    if (hit) { this.d.pluck(note(n + 1), { v: 0.55, sec: 1.3, bright: 0.62, wet: 0.2 }); this.d.tone(note(n + 1) * 2, { v: 0.07, sec: 0.16 }); } else this.d.hiss({ v: 0.07, sec: 0.06, f: 1800, to: 900, q: 1.5 });
  }
  back(n) { if (this.skip('back', 0.02)) return; this.d.pluck(note(Math.max(0, n)), { v: 0.16, sec: 0.7, bright: 0.25 }); }
  no() { if (this.skip('no', 0.12)) return; this.d.tone(150, { v: 0.2, sec: 0.11, to: 110, type: 'triangle' }); this.d.tone(118, { t: this.d.now + 0.08, v: 0.16, sec: 0.14, to: 90, type: 'triangle' }); }

  // ---------- 冲 ----------
  dash() { if (this.skip('dash')) return; this.d.hiss({ v: 0.3, sec: 0.34, f: 500, to: 2600, q: 0.9, wet: 0.2, attack: 0.03 }); this.d.drum(70, { v: 0.35, sec: 0.25 }); }
  cut(n) {
    if (this.skip('cut', 0.02)) return;
    this.d.hiss({ v: 0.4, sec: 0.085, f: 6400, to: 1900, q: 0.8 });
    this.d.metal(1500 + n * 130, { v: 0.075, sec: 0.28, wet: 0.35, parts: [1, 1.48, 2.6, 3.9] });
    this.d.tone(180, { v: 0.2, sec: 0.07, to: 80 });
  }
  thrust() { if (this.skip('thrust', 0.03)) return; this.d.hiss({ v: 0.26, sec: 0.1, f: 900, to: 4200, q: 1.1 }); }
  draw() { if (this.skip('draw')) return; for (let i = 0; i < 4; i++) this.d.hiss({ t: this.d.now + i * 0.045, v: 0.06 + i * 0.015, sec: 0.03, f: 700 + i * 160, q: 6 }); }
  loose() { if (this.skip('loose', 0.03)) return; this.d.pluck(130, { v: 0.4, sec: 0.4, bright: 0.8, wet: 0.05 }); this.d.hiss({ v: 0.3, sec: 0.22, f: 3800, to: 900, q: 1.2, wet: 0.15 }); }
  /** 收势那半拍：别的声音全退下去。 */
  hush() { if (!this.on) return; this.duck(0.08, 0.03); this.d.hiss({ v: 0.08, sec: 0.5, f: 420, to: 260, q: 0.6, wet: 0.4, attack: 0.12 }); }
  sheath(n) {
    if (this.skip('sheath')) return;
    this.duck(1, 0.25);
    this.d.hiss({ v: 0.22, sec: 0.05, f: 5200, to: 2600, q: 2.5 });
    this.d.metal(2300, { v: 0.11, sec: 0.5, wet: 0.6, parts: [1, 1.41, 2.76] });
    if (n >= 3) this.d.drum(52, { v: 0.95, sec: 0.8, wet: 0.45 });
    if (n >= 7) { this.d.metal(160, { v: 0.3, sec: 2.2, wet: 0.7, parts: [1, 1.47, 2.09, 2.56, 3.4, 4.3, 5.2] }); }
  }
  /** 第 k 个倒下，一共 main 个。 */
  fall(k, main) {
    if (this.skip('fall', 0.012)) return;
    const top = k === main && main >= 3;
    this.d.pluck(note(k + 1), { v: 0.4, sec: 1.8, bright: 0.66, wet: 0.35 });
    if (top) { this.d.pluck(note(k + 3), { v: 0.34, sec: 2, bright: 0.66, wet: 0.45 }); this.d.pluck(note(k + 1) / 2, { v: 0.36, sec: 2, bright: 0.4, wet: 0.45 }); }
    this.d.drum(95, { v: 0.4, sec: 0.16, wet: 0.05, skin: 0.6 });
  }
  hit() { if (this.skip('hit', 0.03)) return; this.d.drum(120, { v: 0.35, sec: 0.12, skin: 0.7 }); this.d.hiss({ v: 0.18, sec: 0.06, f: 2600, to: 900 }); }

  // ---------- 你 ----------
  hurt(d = 1) { if (!this.on) return; this.d.drum(62, { v: 0.9, sec: 0.4, skin: 0.8 }); this.d.tone(330, { v: 0.16, sec: 0.35, to: 120, type: 'sawtooth' }); this.d.hiss({ v: 0.3 + d * 0.06, sec: 0.14, f: 1500, to: 400, q: 0.6 }); }
  guard() { if (this.skip('guard')) return; this.d.tone(260, { v: 0.2, sec: 0.12, to: 190, type: 'triangle' }); this.d.metal(720, { v: 0.09, sec: 0.6, wet: 0.4 }); }
  clang() { if (this.skip('clang', 0.03)) return; this.d.metal(980, { v: 0.32, sec: 0.55, wet: 0.35 }); this.d.hiss({ v: 0.28, sec: 0.04, f: 5200, q: 0.8 }); }
  pick() { if (!this.on) return; [6, 8].forEach((n, i) => this.d.pluck(note(n), { t: this.d.now + i * 0.05, v: 0.3, sec: 1, bright: 0.7, wet: 0.4 })); }
  heal() { if (!this.on) return; [4, 6, 9].forEach((n, i) => this.d.pluck(note(n), { t: this.d.now + i * 0.07, v: 0.22, bright: 0.45, wet: 0.5 })); }
  ult(on) { if (!this.on) return; if (on) { this.d.drum(48, { v: 0.8, sec: 0.9, wet: 0.5 }); [0, 2, 5].forEach((n, i) => this.d.pluck(note(n), { t: this.d.now + i * 0.035, v: 0.3, bright: 0.75, wet: 0.5 })); } else this.back(0); }
  undo() { if (!this.on) return; [7, 5, 3, 1].forEach((n, i) => this.d.pluck(note(n), { t: this.d.now + i * 0.05, v: 0.17, sec: 0.8, bright: 0.35, wet: 0.3 })); }

  // ---------- 他们 ----------
  step() { if (this.skip('step', 0.07)) return; this.d.hiss({ v: 0.08, sec: 0.05, f: 700, to: 300, q: 0.8 }); }
  swing() { if (this.skip('swing', 0.03)) return; this.d.hiss({ v: 0.24, sec: 0.14, f: 900, to: 3000, q: 0.9 }); }
  mad() { if (this.skip('mad', 0.05)) return; this.d.tone(196, { v: 0.12, sec: 0.12, to: 247, type: 'square' }); this.d.drum(110, { v: 0.35, sec: 0.12 }); }
  windup() { if (this.skip('wind')) return; this.d.tone(90, { v: 0.3, sec: 0.5, to: 170, type: 'triangle', curve: 0.9, attack: 0.06 }); }
  lob() { if (this.skip('lob')) return; this.d.tone(300, { v: 0.12, sec: 0.42, to: 620, curve: 0.5 }); for (let i = 0; i < 8; i++) this.d.hiss({ t: this.d.now + i * 0.05, v: 0.04, sec: 0.03, f: 5000 + Math.random() * 2000, q: 3 }); }
  blink() { if (this.skip('blink')) return; this.d.hiss({ v: 0.22, sec: 0.2, f: 3000, to: 500, q: 1.4, wet: 0.3 }); }
  bless() { if (this.skip('bless')) return; [7, 9].forEach((n, i) => this.d.tone(note(n), { t: this.d.now + i * 0.08, v: 0.08, sec: 0.5, wet: 0.6 })); }
  cast() { if (!this.on) return; this.d.drum(58, { v: 0.6, sec: 0.6, wet: 0.4 }); this.d.metal(330, { v: 0.12, sec: 1.1, wet: 0.6 }); }
  rage() { if (!this.on) return; this.d.drum(44, { v: 1, sec: 1.1, wet: 0.5 }); this.d.tone(110, { v: 0.3, sec: 0.9, to: 58, type: 'sawtooth', wet: 0.3 }); this.d.metal(140, { v: 0.32, sec: 2.4, wet: 0.7, parts: [1, 1.47, 2.09, 2.56, 3.4, 4.3] }); }
  /** 震开一圈：一记闷雷似的低鼓，上面一声锣，圈越大越沉。 */
  quake(r = 1) {
    if (!this.on) return;
    const t = this.d.now, k = Math.min(3, r);
    this.d.drum(52 - k * 5, { v: 1, sec: 0.7 + k * 0.2, wet: 0.4, skin: 0.6 });
    this.d.metal(210 - k * 18, { v: 0.2 + k * 0.05, sec: 1.5 + k * 0.3, wet: 0.6, parts: [1, 1.47, 2.09, 2.56, 3.4] });
    this.d.hiss({ v: 0.42, sec: 0.45, f: 900, to: 90, q: 0.5, type: 'lowpass', wet: 0.3 });
    [0, 2, 4].forEach((n, i) => this.d.pluck(note(n + 5 + k), { t: t + 0.03 + i * 0.03, v: 0.24, sec: 1.1, bright: 0.8, wet: 0.5 }));
  }
  /** 破了头目一次：大锣。 */
  broke() {
    if (!this.on) return;
    this.d.drum(40, { v: 1, sec: 1.2, wet: 0.5, skin: 0.9 });
    this.d.metal(118, { v: 0.42, sec: 3, wet: 0.75, parts: [1, 1.47, 2.09, 2.56, 3.4, 4.3] });
    this.d.metal(1240, { v: 0.2, sec: 0.5, wet: 0.4 });
    this.d.hiss({ v: 0.4, sec: 0.3, f: 5200, to: 700, q: 0.5 });
  }
  smash() { if (!this.on) return; this.d.drum(46, { v: 1, sec: 0.7, wet: 0.35, skin: 0.9 }); this.d.hiss({ v: 0.4, sec: 0.35, f: 700, to: 140, q: 0.5 }); }
  rain() { if (!this.on) return; for (let i = 0; i < 14; i++) { const t = this.d.now + i * 0.028; this.d.hiss({ t, v: 0.15, sec: 0.09, f: 4200, to: 1100, q: 1.3 }); this.d.drum(170, { t: t + 0.19, v: 0.14, sec: 0.05, skin: 0.9 }); } }

  // ---------- 连锁 ----------
  thunder() { if (!this.on) return; this.d.hiss({ v: 0.32, sec: 0.12, f: 6000, to: 800, q: 0.4 }); this.d.hiss({ t: this.d.now + 0.05, v: 0.4, sec: 0.9, f: 260, to: 70, q: 0.5, wet: 0.5 }); }
  wave() { if (this.skip('wave', 0.04)) return; this.d.hiss({ v: 0.24, sec: 0.26, f: 1400, to: 3600, q: 1.6, wet: 0.3 }); }
  boom() { if (this.skip('boom', 0.05)) return; this.d.drum(40, { v: 1, sec: 0.9, wet: 0.4, skin: 0 }); this.d.hiss({ v: 0.75, sec: 0.6, f: 1500, to: 90, q: 0.4, type: 'lowpass', wet: 0.3 }); }
  myriad() { if (!this.on) return; for (let i = 0; i < 10; i++) this.d.metal(1100 + i * 90, { t: this.d.now + i * 0.03, v: 0.09, sec: 0.5, wet: 0.5, parts: [1, 1.5, 2.6] }); }
  splash() { if (!this.on) return; this.d.hiss({ v: 0.35, sec: 0.4, f: 900, to: 2400, q: 0.7, wet: 0.2 }); this.d.tone(420, { v: 0.1, sec: 0.2, to: 900 }); }
  thud() { if (this.skip('thud', 0.03)) return; this.d.drum(80, { v: 0.5, sec: 0.18, skin: 0.8 }); }
  hop() { if (!this.on) return; this.d.tone(260, { v: 0.12, sec: 0.16, to: 520 }); this.d.hiss({ v: 0.1, sec: 0.12, f: 900, to: 1800 }); }

  // ---------- 输赢、界面 ----------
  win() { if (!this.on) return; this.d.drum(55, { v: 0.9, sec: 0.8, wet: 0.4 }); [0, 2, 4, 5, 7, 9].forEach((n, i) => this.d.pluck(note(n), { t: this.d.now + 0.12 + i * 0.085, v: 0.36, bright: 0.65, wet: 0.45 })); this.d.metal(220, { t: this.d.now + 0.64, v: 0.24, sec: 2.4, wet: 0.7 }); }
  lose() { if (!this.on) return; this.duck(0.15, 0.2); [5, 4, 2, 0, -3].forEach((n, i) => this.d.pluck(note(n), { t: this.d.now + 0.2 + i * 0.24, v: 0.26, bright: 0.3, wet: 0.4 })); this.d.drum(42, { t: this.d.now + 1.2, v: 0.6, sec: 1.2, wet: 0.35 }); }
  tap() { if (this.skip('tap', 0.03)) return; this.d.tone(620, { v: 0.08, sec: 0.05, to: 480, type: 'triangle' }); this.d.hiss({ v: 0.07, sec: 0.03, f: 2400, q: 2 }); }
  page() { if (this.skip('page')) return; this.d.hiss({ v: 0.16, sec: 0.22, f: 1100, to: 3400, q: 0.7, attack: 0.05 }); }
  coin() { if (this.skip('coin', 0.05)) return; this.d.metal(2100, { v: 0.12, sec: 0.35, wet: 0.2, parts: [1, 1.34, 2.1] }); this.d.metal(2600, { t: this.d.now + 0.06, v: 0.1, sec: 0.35, wet: 0.2, parts: [1, 1.34, 2.1] }); }
  learn() { if (!this.on) return; this.d.drum(66, { v: 0.6, sec: 0.5, wet: 0.4 }); [2, 4, 7].forEach((n, i) => this.d.pluck(note(n), { t: this.d.now + i * 0.06, v: 0.32, bright: 0.6, wet: 0.5 })); }
  walk() { if (!this.on) return; for (let i = 0; i < 4; i++) this.d.hiss({ t: this.d.now + i * 0.12, v: 0.09, sec: 0.05, f: 600, to: 260, q: 0.9 }); }
}
