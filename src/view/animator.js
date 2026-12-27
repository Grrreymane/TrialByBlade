// 让一个人物动起来：站架的呼吸、奔跑的步态、招式动作、挨打时的一震、认输。
import { report } from './clock.js';
import { BASE, STANCE, RELAX, RUN, GUARD, CLIPS, yieldClip, mixPose, fullPose, sampleClip, clipStart, clipEnd } from './poses.js';

const smooth = (u) => u * u * (3 - 2 * u);

export class Animator {
  constructor(figure) {
    this.figure = figure;
    this.style = figure.style;
    this.stance = fullPose(this.style);
    this.ready = this.stance;
    this.relax = fullPose(this.style, RELAX[this.style]);
    this.poses = new Map();
    this.still = false; // 定住：不呼吸
    this.runPose = fullPose(this.style, RUN[this.style]);
    this.guardPose = fullPose(this.style, GUARD[this.style]);
    this.state = 'idle';
    this.time = Math.random() * 10;
    this.clip = null;
    this.clipT = 0;
    this.clipSpeed = 1;
    this.gait = 0; // 步态的相位（弧度）
    this.runAmount = 0;
    this._from = mixPose(this.stance, this.stance, 0);
    this._shown = mixPose(this.stance, this.stance, 0);
    this._target = {};
    this._fade = 1;
    this._fadeTime = 0.15;
    this._flinch = 0;
    this._flinchDir = [-1, 0];
    this.onDone = null;
    figure.setPose(this._shown, 0);
  }

  _switch(state, fade = 0.14) {
    this.state = state;
    mixPose(this._shown, this._shown, 0, this._from);
    // 旋身一圈之后角度归零，免得往回倒着转
    this._from.spin = ((this._from.spin % 360) + 540) % 360 - 180;
    this._fade = 0;
    this._fadeTime = Math.max(0.001, fade);
  }

  idle(fade = 0.18) {
    if (this.state === 'yield') return;
    this.clip = null;
    this._switch('idle', fade);
  }

  /** 松松站着（没发怒），还是拉开架势。 */
  calm(on, fade = 0.3) {
    const next = on ? this.relax : this.ready;
    if (next === this.stance) return;
    this.stance = next;
    if (this.state === 'idle') this._switch('idle', fade);
  }

  /** 摆一个姿势不动。partial 见 poses.js（同一个对象只算一次）。 */
  hold(partial, fade = 0.12) {
    if (this.state === 'yield') return;
    if (!this.poses.has(partial)) this.poses.set(partial, fullPose(this.style, partial));
    this.held = this.poses.get(partial);
    this.clip = null;
    this._switch('hold', fade);
  }

  /** 开始跑。之后每帧用 advance(走过的米数) 推步子。 */
  run(fade = 0.08) {
    if (this.state === 'yield') return;
    this.clip = null;
    this.gait = 0;
    this._switch('run', fade);
  }

  advance(meters) {
    this.gait += (meters / 1.25) * Math.PI;
  }

  guard(fade = 0.14) {
    if (this.state === 'yield') return;
    this.clip = null;
    this._switch('guard', fade);
  }

  /**
   * 播一个招式动作。startAt：从动作的哪个时刻开始（默认从头）。speed：倍速。
   * 返回动作“打中那一刻”距现在还有多少秒。
   */
  play(name, { speed = 1, fade = 0.08, startAt } = {}) {
    if (this.state === 'yield') return 0;
    let clip = name === 'yield' ? (this._yield ??= yieldClip(this.style)) : CLIPS[this.style][name];
    if (!clip) { report(new Error(`没有这个动作：${this.style}/${name}`)); clip = Object.values(CLIPS[this.style])[0]; }
    this.clip = clip;
    this.clipName = name;
    this.clipT = startAt ?? clipStart(clip);
    this.clipSpeed = speed;
    this._switch(name === 'yield' ? 'yield' : 'clip', fade);
    return -this.clipT / speed;
  }

  /** 挨打时身子一震。dirLocal: 力道来的方向在身架坐标里的 [前, 右]（单位向量），strength 0~1。 */
  flinch(strength = 1, dirLocal = [-1, 0]) {
    this._flinch = Math.max(this._flinch, strength);
    this._flinchDir = dirLocal;
  }

  get busy() {
    return this.state === 'clip';
  }

  update(dt) {
    this.time += dt;
    const t = this._target;
    if (this.state === 'clip' || this.state === 'yield') {
      this.clipT += dt * this.clipSpeed;
      sampleClip(this.style, this.clip, this.clipT, t);
      if (this.clipT >= clipEnd(this.clip) && this.state === 'clip') {
        const done = this.onDone;
        this.idle(0.16);
        mixPose(this.stance, this.stance, 0, t);
        if (done) done();
      }
    } else if (this.state === 'run') {
      this._gait(t);
    } else if (this.state === 'hold') {
      mixPose(this.held, this.held, 0, t);
    } else if (this.state === 'guard') {
      mixPose(this.guardPose, this.guardPose, 0, t);
      t.hips[1] += Math.sin(this.time * 2.2) * 0.006;
    } else {
      mixPose(this.stance, this.stance, 0, t);
      // 呼吸：胯微微起伏，手跟着浮动
      const b = this.still ? 0 : Math.sin(this.time * 1.9);
      t.hips[1] += b * 0.011;
      t.rh[1] += b * 0.012 + Math.sin(this.time * 1.1) * 0.006;
      t.lh[1] += b * 0.008;
      t.bend += b * 0.8;
      t.wdir[1] += Math.sin(this.time * 1.3 + 1) * 0.02;
    }
    if (this._fade < 1) {
      this._fade = Math.min(1, this._fade + dt / this._fadeTime);
      mixPose(this._from, t, smooth(this._fade), this._shown);
    } else mixPose(t, t, 0, this._shown);

    const p = this._shown;
    if (this._flinch > 0.002) {
      // 被打得往后一仰，很快弹回来
      const f = this._flinch;
      const out = mixPose(p, p, 0, (this._out ??= {}));
      out.hips[0] += this._flinchDir[0] * 0.2 * f;
      out.hips[2] += this._flinchDir[1] * 0.2 * f;
      out.hips[1] -= 0.05 * f;
      out.lean += this._flinchDir[0] * 16 * f;
      out.roll += this._flinchDir[1] * 12 * f;
      out.bend -= 10 * f;
      out.head[1] -= 14 * f;
      this._flinch *= Math.pow(0.0008, dt);
      this.figure.setPose(out, dt);
    } else this.figure.setPose(p, dt);
  }

  /** 奔跑：身子前压，两脚交替，兵器拖在身后。 */
  _gait(t) {
    mixPose(this.runPose, this.runPose, 0, t);
    const ph = this.gait;
    const s = Math.sin(ph);
    const c = Math.cos(ph);
    const stride = 0.44;
    t.rf[0] = s * stride;
    t.rf[1] = Math.max(0, c) * 0.2;
    t.lf[0] = -s * stride;
    t.lf[1] = Math.max(0, -c) * 0.2;
    t.rf[2] = 0.09;
    t.lf[2] = -0.09;
    t.rfYaw = 0;
    t.lfYaw = 0;
    t.hips[1] += Math.abs(c) * 0.035;
    t.twist += s * 9;
    t.roll = s * 3;
    if (this.style === 'sword') t.lh[0] += -s * 0.12;
  }
}

export { BASE, STANCE };
