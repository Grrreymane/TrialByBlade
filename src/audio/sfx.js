// 音效：全部现场合成（噪声加几个振荡器），不带任何音频文件。
export class Sfx {
  constructor() {
    this.volume = 0.8;
    this.muted = false;
    this.ctx = null;
    this._noise = null;
  }

  /** 浏览器要等用户点过一下才让出声。 */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate;
    this._noise = this.ctx.createBuffer(1, len, len);
    const d = this._noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  _env(gain, t0, a, peak, d) {
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + a);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  }

  /** 一段滤过的噪声：type 滤波类型，f0→f1 扫频。 */
  noise(t0, dur, peak, type, f0, f1, q = 1) {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this._noise;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
    const g = c.createGain();
    this._env(g, t0, Math.min(0.02, dur * 0.2), peak, dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.05);
  }

  tone(t0, dur, peak, wave, f0, f1 = f0) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = wave;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = c.createGain();
    this._env(g, t0, 0.008, peak, dur);
    o.connect(g).connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  play(name) {
    if (!this.ctx || this.muted || this.volume <= 0.001) return;
    if (this.ctx.state === 'suspended') return;
    this.master.gain.value = this.volume * 0.9;
    const t = this.ctx.currentTime + 0.005;
    switch (name) {
      case 'click': this.tone(t, 0.05, 0.12, 'triangle', 620, 500); break;
      case 'select': this.tone(t, 0.09, 0.14, 'triangle', 520, 780); break;
      case 'confirm': this.tone(t, 0.08, 0.14, 'triangle', 392); this.tone(t + 0.07, 0.16, 0.14, 'triangle', 587); break;
      case 'deny': this.tone(t, 0.14, 0.12, 'square', 150, 110); break;
      case 'step': this.noise(t, 0.12, 0.18, 'lowpass', 900, 300); break;
      case 'wind': this.noise(t, 0.4, 0.22, 'bandpass', 500, 2200, 1.2); break;
      case 'charge': this.tone(t, 0.45, 0.07, 'sine', 180, 520); this.noise(t, 0.45, 0.06, 'bandpass', 800, 2400, 3); break;
      case 'guard': this.tone(t, 0.12, 0.12, 'triangle', 240, 180); break;
      case 'slash': this.noise(t, 0.16, 0.34, 'bandpass', 5200, 900, 1.4); break;
      case 'thrust': this.noise(t, 0.11, 0.32, 'bandpass', 2600, 5600, 2); break;
      case 'whiff': this.noise(t, 0.18, 0.16, 'bandpass', 2800, 700, 1); break;
      case 'bow': this.tone(t, 0.22, 0.22, 'triangle', 330, 150); this.noise(t + 0.02, 0.14, 0.2, 'highpass', 3000, 6000); break;
      case 'hit': this.tone(t, 0.16, 0.42, 'sine', 170, 55); this.noise(t, 0.09, 0.3, 'lowpass', 2400, 400); break;
      case 'hurt': this.tone(t, 0.22, 0.46, 'sine', 130, 42); this.noise(t, 0.12, 0.3, 'lowpass', 1600, 300); break;
      case 'block': this.tone(t, 0.3, 0.16, 'triangle', 1480, 1320); this.tone(t, 0.24, 0.1, 'sine', 2217); this.noise(t, 0.05, 0.2, 'highpass', 4000, 6000); break;
      case 'crit': this.tone(t, 0.6, 0.16, 'triangle', 1568, 1500); this.tone(t, 0.4, 0.1, 'sine', 2349); this.tone(t, 0.3, 0.42, 'sine', 140, 45); this.noise(t, 0.07, 0.3, 'highpass', 5000, 7000); break;
      case 'down': this.tone(t, 0.3, 0.3, 'sine', 110, 40); this.noise(t + 0.05, 0.2, 0.16, 'lowpass', 700, 200); break;
      case 'win': [392, 494, 587, 784].forEach((f, i) => this.tone(t + i * 0.11, 0.42, 0.13, 'triangle', f)); break;
      case 'lose': [330, 294, 220].forEach((f, i) => this.tone(t + i * 0.2, 0.5, 0.12, 'triangle', f)); break;
      default: break;
    }
  }
}
