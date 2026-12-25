// 配乐：现场排出来的。平时一把古琴、一支笛子；开打加鼓和琵琶；掌门战更快更密。换段落只在小节头上换。
const SCALE = [0, 3, 5, 7, 10];
const hz = (n, base) => base * 2 ** ((SCALE[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5)) / 12);

// 数字是五声音阶的级数，null 是空拍。一行一小节，十六个十六分音符。
const _ = null;
const CALM = {
  bpm: 66,
  pluck: [
    [0, _, _, _, 5, _, _, 7, _, _, _, _, 4, _, _, _], [2, _, _, _, 6, _, _, 4, _, _, _, _, 5, _, _, _],
    [-1, _, _, _, 4, _, _, 6, _, _, 7, _, _, _, _, _], [0, _, _, _, 5, _, 4, _, 2, _, _, _, _, _, _, _],
    [0, _, _, _, 7, _, _, 9, _, _, _, _, 7, _, _, _], [3, _, _, _, 6, _, _, 8, _, _, _, _, 7, _, 6, _],
    [2, _, _, _, 5, _, _, 7, _, _, 6, _, 4, _, _, _], [0, _, _, _, 4, _, _, _, 5, _, _, _, _, _, _, _],
  ],
  flute: [[8, 6], [7, 4], [6, 4], [5, 8], [9, 5], [10, 3], [8, 4], [7, 4], [5, 9], _, _, _],
};
const FIGHT = {
  bpm: 102,
  pluck: [
    [0, _, 3, _, 5, _, 4, 3, _, 2, _, 3, _, 1, 2, _], [0, _, 3, _, 5, _, 4, 3, _, 2, 3, _, 5, _, 4, _],
    [-1, _, 2, _, 4, _, 3, 2, _, 1, _, 2, _, 0, 1, _], [0, _, 3, _, 5, _, 7, 5, _, 4, 3, _, 2, _, 3, _],
    [2, _, 5, _, 7, _, 6, 5, _, 4, _, 5, _, 3, 4, _], [1, _, 4, _, 6, _, 5, 4, _, 3, _, 4, _, 2, 3, _],
    [-1, _, 2, _, 4, _, 6, 4, _, 3, 2, _, 1, _, 2, _], [0, 0, 3, _, 5, 5, 3, _, 7, _, 5, _, 4, 3, 2, 1],
  ],
  drum: ['X..x..x.X..x.xx.', 'X..x..x.X.x.X.xx'],
  flute: [_, _, [10, 4], [9, 2], [8, 2], [7, 8], _, _, [8, 3], [9, 1], [10, 4], [12, 4], [11, 4], [10, 8], _],
};
const BOSS = {
  bpm: 124,
  pluck: [
    [0, 0, _, 5, 0, _, 4, _, 0, 0, _, 3, _, 5, 4, 3], [0, 0, _, 5, 0, _, 7, _, 6, 5, _, 4, _, 3, 2, 1],
    [-1, -1, _, 4, -1, _, 3, _, -1, -1, _, 2, _, 4, 3, 2], [0, 0, _, 5, 0, _, 8, _, 7, _, 5, _, 4, 5, 4, 3],
  ],
  drum: ['X.xxX.x.X.xxX.xX', 'X.xxX.x.XxX.XxXx'],
  flute: [_, [12, 6], [11, 2], [10, 4], [9, 4], [10, 8], _, _, [13, 3], [12, 1], [11, 4], [10, 2], [9, 2], [7, 4], [10, 8]],
};
const SONGS = { calm: CALM, fight: FIGHT, boss: BOSS };

export class Music {
  constructor(desk) {
    this.d = desk;
    this.want = 'calm';
    this.song = null;
  }
  play(name) { this.want = name; }
  begin() {
    this.step = 0;
    this.next = this.d.now + 0.1;
    this.fl = 0;
    this.flWait = 0;
    this.song = this.want;
    clearInterval(this.timer);
    this.timer = setInterval(() => this.pump(), 60);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.d.ctx.suspend();
      else { this.d.ctx.resume(); this.next = Math.max(this.next, this.d.now + 0.05); }
    });
  }
  pump() {
    if (this.d.ctx.state !== 'running') return;
    if (this.next < this.d.now - 0.5) this.next = this.d.now + 0.05;
    while (this.next < this.d.now + 0.22) {
      if (this.step % 16 === 0 && this.song !== this.want) { this.song = this.want; this.step = 0; this.fl = 0; this.flWait = 0; }
      const S = SONGS[this.song];
      this.tick(S, this.next);
      this.next += 60 / S.bpm / 4;
      this.step++;
    }
  }
  tick(S, t) {
    const d = this.d, dest = d.music;
    const bar = Math.floor(this.step / 16), i = this.step % 16;
    const n = S.pluck[bar % S.pluck.length][i];
    const calm = S === CALM;
    if (n !== null) {
      d.pluck(hz(n, calm ? 146.83 : 220), { t: t + Math.random() * 0.008, v: (calm ? 0.3 : 0.17) * (i % 4 === 0 ? 1.15 : 0.85), sec: calm ? 3 : 0.9, bright: calm ? 0.28 : 0.62, wet: calm ? 0.5 : 0.16, dest, pan: ((i % 5) - 2) * 0.12 });
      if (calm && i === 0) d.pluck(hz(n, 73.42), { t, v: 0.3, sec: 3.4, bright: 0.16, wet: 0.4, dest });
      if (!calm && i === 0) d.pluck(hz(n, 110), { t, v: 0.26, sec: 1.6, bright: 0.3, wet: 0.2, dest });
    }
    if (S.drum) {
      const c = S.drum[bar % 4 === 3 ? 1 : 0][i];
      if (c === 'X') d.drum(i === 0 ? 50 : 62, { t, v: i === 0 ? 0.5 : 0.36, sec: 0.42, wet: 0.18, dest, skin: 0.25 });
      else if (c === 'x') d.drum(150, { t, v: 0.1, sec: 0.09, dest, skin: 0.9 });
      if (i % 4 === 2) d.hiss({ t, v: 0.025, sec: 0.03, f: 7200, q: 1.5, dest });
    }
    // 笛子：一句一句，隔一遍休息
    if (S.flute && i % 4 === 0) {
      if (this.flWait > 0) this.flWait--;
      else {
        const k = S.flute[this.fl++ % S.flute.length];
        if (k) { this.flute(hz(k[0], calm ? 146.83 : 220), t, (k[1] * 60) / S.bpm, calm ? 0.075 : 0.06); this.flWait = k[1] - 1; } else this.flWait = calm ? 5 : 3;
      }
    }
  }
  flute(f, t, sec, v) {
    const c = this.d.ctx;
    const o = c.createOscillator(), o2 = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(), g = this.d.chain(this.d.music, 0.7), g2 = c.createGain();
    o.type = 'sine';
    o2.type = 'triangle';
    o.frequency.setValueAtTime(f * 0.97, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.09);
    o2.frequency.setValueAtTime(f * 2, t);
    g2.gain.value = 0.16;
    lfo.frequency.value = 5.2;
    lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(f * 0.009, t + Math.min(0.7, sec * 0.6));
    lfo.connect(lg).connect(o.frequency);
    o.connect(g);
    o2.connect(g2).connect(g);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + 0.12);
    g.gain.setValueAtTime(v * 0.9, t + Math.max(0.13, sec * 0.7));
    g.gain.linearRampToValueAtTime(0.0001, t + sec * 1.02);
    for (const x of [o, o2, lfo]) { x.start(t); x.stop(t + sec * 1.05); }
    this.d.hiss({ t, v: v * 0.3, sec: sec * 0.8, f: f * 2, q: 3, dest: this.d.music, attack: 0.08 });
  }
}
