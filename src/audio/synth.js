// 声音的底子：混音台、混响、拨弦（Karplus-Strong）、鼓、金属声、风声。全部现场合成，没有录音文件。
export class Desk {
  constructor() {
    this.ctx = null;
    this.vol = { sfx: 0.8, music: 0.55 };
    this.plucks = new Map();
  }
  /** 浏览器要等玩家碰一下才让出声。 */
  wake() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return true; }
    const AC = window.AudioContext ?? window.webkitAudioContext;
    if (!AC) return false;
    const c = (this.ctx = new AC({ latencyHint: 'interactive' }));
    this.out = c.createDynamicsCompressor();
    this.out.threshold.value = -14;
    this.out.ratio.value = 5;
    this.out.attack.value = 0.003;
    this.out.release.value = 0.18;
    this.out.connect(c.destination);
    this.sfx = c.createGain();
    this.sfx.gain.value = this.vol.sfx;
    this.sfx.connect(this.out);
    this.music = c.createGain();
    this.music.gain.value = this.vol.music;
    this.duck = c.createGain();
    this.music.connect(this.duck).connect(this.out);
    // 混响：一段慢慢衰减的噪声
    const n = Math.floor(c.sampleRate * 1.9);
    const ir = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const u = i / n;
        lp += (Math.random() * 2 - 1 - lp) * (0.75 - u * 0.6);
        d[i] = lp * (1 - u) ** 2.6 * (i < 400 ? i / 400 : 1);
      }
    }
    this.verb = c.createConvolver();
    this.verb.buffer = ir;
    this.wet = c.createGain();
    this.wet.gain.value = 0.9;
    this.verb.connect(this.wet).connect(this.out);
    const nb = (this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate));
    const d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }
  volume(k, v) {
    this.vol[k] = v;
    if (this.ctx) this[k].gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }
  get now() { return this.ctx.currentTime; }

  chain(dest, wet) {
    const g = this.ctx.createGain();
    g.connect(dest);
    if (wet) { const s = this.ctx.createGain(); s.gain.value = wet; g.connect(s).connect(this.verb); }
    return g;
  }

  /** 拨弦：先算好一根弦的声音，存起来反复用。bright 越大越亮（琵琶），小就闷（古琴）。 */
  string(f, sec = 1.7, bright = 0.5) {
    const key = `${f.toFixed(1)}|${sec}|${bright}`;
    if (this.plucks.has(key)) return this.plucks.get(key);
    const sr = this.ctx.sampleRate, n = Math.floor(sr * sec), N = sr / f;
    const L = Math.floor(N);
    const frac = N - L;
    const buf = this.ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    const line = new Float32Array(L + 1);
    let lp = 0;
    for (let i = 0; i <= L; i++) { lp += (Math.random() * 2 - 1 - lp) * (0.25 + bright * 0.7); line[i] = lp; }
    const pick = Math.max(1, Math.floor(L * 0.13));
    const src = line.slice();
    for (let i = 0; i <= L; i++) line[i] = src[i] - src[(i + pick) % (L + 1)] * 0.8;
    let p = 0, prev = 0;
    const damp = 0.5 + 0.46 * (0.55 + bright * 0.45), keep = 0.9985 ** (440 / Math.max(110, f) * 0.6);
    let max = 0.001;
    for (let i = 0; i < n; i++) {
      const a = line[p], b = line[(p + 1) % (L + 1)];
      const y = a + (b - a) * frac;
      const z = (y * damp + prev * (1 - damp)) * keep;
      prev = y;
      line[p] = z;
      p = (p + 1) % (L + 1);
      d[i] = z;
      if (Math.abs(z) > max) max = Math.abs(z);
    }
    const end = Math.floor(sr * 0.08);
    for (let i = 0; i < n; i++) d[i] = (d[i] / max) * (i > n - end ? (n - i) / end : 1);
    this.plucks.set(key, buf);
    return buf;
  }
  pluck(f, { t = this.now, v = 0.4, sec = 1.7, bright = 0.5, dest = this.sfx, wet = 0.25, bend = 0, pan = 0 } = {}) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.string(f, sec, bright);
    if (bend) { s.playbackRate.setValueAtTime(1 + bend, t); s.playbackRate.exponentialRampToValueAtTime(1, t + 0.09); }
    const g = this.chain(dest, wet);
    g.gain.value = v;
    if (pan && this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = pan; s.connect(p).connect(g); } else s.connect(g);
    s.start(t);
  }

  /** 一声正弦：可以滑音、可以带一点泛音。 */
  tone(f, { t = this.now, v = 0.3, sec = 0.3, to = f, type = 'sine', dest = this.sfx, wet = 0, attack = 0.002, curve = 0.35 } = {}) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + sec * curve);
    const g = this.chain(dest, wet);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
    o.connect(g);
    o.start(t);
    o.stop(t + sec + 0.02);
  }

  /** 一口气声：滤过的噪声，中心频率从 f 滑到 to。 */
  hiss({ t = this.now, v = 0.3, sec = 0.15, f = 2000, to = f, q = 1, type = 'bandpass', dest = this.sfx, wet = 0, attack = 0.004 } = {}) {
    v *= type === 'bandpass' ? 3.6 + q * 0.6 : 1.5; // 滤掉大半以后声音小，补回来
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const b = this.ctx.createBiquadFilter();
    b.type = type;
    b.Q.value = q;
    b.frequency.setValueAtTime(f, t);
    if (to !== f) b.frequency.exponentialRampToValueAtTime(to, t + sec);
    const g = this.chain(dest, wet);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
    s.connect(b).connect(g);
    s.start(t, Math.random() * 1.5, sec + 0.05);
  }

  /** 金属声：几个不成倍数的泛音。 */
  metal(f, { t = this.now, v = 0.25, sec = 0.7, wet = 0.3, dest = this.sfx, parts = [1, 1.51, 2.24, 2.92, 4.1, 5.43] } = {}) {
    parts.forEach((k, i) => this.tone(f * k * (1 + (Math.random() - 0.5) * 0.006), { t, v: (v / (i * 0.7 + 1)) * 0.6, sec: sec / (1 + i * 0.45), wet, dest }));
  }

  /** 鼓：音高往下掉的一声，带一点皮子的响。 */
  drum(f = 90, { t = this.now, v = 0.7, sec = 0.5, wet = 0.2, dest = this.sfx, skin = 0.35 } = {}) {
    this.tone(f * 1.9, { t, v, sec, to: f, wet, dest, curve: 0.16 });
    this.tone(f * 1.5, { t, v: v * 0.35, sec: sec * 0.5, to: f * 0.9, dest, curve: 0.3 });
    if (skin) this.hiss({ t, v: v * skin, sec: 0.05, f: 900, to: 300, q: 0.7, dest });
  }
}
