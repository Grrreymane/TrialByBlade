// 战斗的画面：把一场战斗的快照摆成场景和人物，画出玩家的预览和对手的活动范围，把一回合的事件演出来。
// 只读规则层给的快照和事件，不做任何规则判断。
import * as THREE from 'three';
import { toWorld, yawOf } from './stage.js';
import { disposeTree } from './toon.js';
import { makeFigure } from './cast.js';
import { Animator } from './animator.js';
import { CLIPS, TECHNIQUE_CLIP, BASIC_CLIP, clipStart } from './poses.js';
import { buildScene } from './scenery.js';
import { Fx } from './fx.js';
import { CLIP, TONE, MARK_TIME, markMaterial, sectorFill, sectorOutline, ringGeo, discGeo, pathGeo, arrowGeo, mark, clearGroup } from './markers.js';
import { Content } from '../core/content.js';
import { DEFEND, TECHNIQUE } from '../core/rules.js';
import { Geom } from '../core/geom.js';

const BODY_HEIGHT = 2.3;
const easeIO = (u) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
const easeOut = (u) => 1 - (1 - u) ** 3;

function lerpAngle(a, b, u) {
  let d = ((b - a + 540) % 360) - 180;
  return a + d * u;
}

export class CombatView {
  constructor(stage) {
    this.stage = stage;
    this.root = new THREE.Group();
    stage.world.add(this.root);
    this.fx = new Fx(stage);
    this.reachRoot = new THREE.Group();
    this.previewRoot = new THREE.Group();
    this.figs = new Map();
    this.scene = null;
    this.clock = 0;
    this.timeline = [];
    this.tweens = [];
    this.timeScale = 1;
    this._hold = 0;
    this._slow = 0; // 看破的慢镜头：还剩多少（真实时间，秒）
    this._fast = 1;
    this.playing = false;
    /** 界面挂的回调：血量变化、飘字。 */
    this.onHp = null;
    this.onFloat = null;
    this.onCrit = null;
    this.onSound = null;
    this._off = stage.onUpdate((dt, t) => this.update(dt, t));
  }

  dispose() {
    this._off();
    this.fx.clear();
    disposeTree(this.root);
  }

  /** 按快照搭好场景和人物。 */
  build(snapshot) {
    clearGroup(this.root);
    this.figs.clear();
    this.fx = new Fx(this.stage);
    const radius = snapshot.arena.radius;
    this.radius = radius;
    this.scene = buildScene(snapshot.arena.theme, radius, this.stage);
    this.root.add(this.scene.group, this.reachRoot, this.previewRoot, this.fx.group);
    CLIP.value = radius + 0.4;
    this.dustColor = { bamboo: 0xcdbf9a, court: 0xd9d2c0, bridge: 0xc9b48c, summit: 0xe6e8e8 }[snapshot.arena.theme] ?? 0xcdbf9a;
    // 障碍（调试场地才有）：一堵矮墙
    for (const o of snapshot.arena.obstacles ?? []) {
      const b = Geom.rectBounds(o);
      const w = new THREE.Mesh(new THREE.BoxGeometry(b[2] - b[0], 1.1, b[3] - b[1]), new THREE.MeshLambertMaterial({ color: 0x8f897b }));
      w.position.set((b[0] + b[2]) / 2, 0.55, -(b[1] + b[3]) / 2);
      w.castShadow = true;
      this.root.add(w);
    }
    for (const a of snapshot.actors) {
      const figure = makeFigure(a.template, a.weapon);
      const anim = new Animator(figure);
      figure.root.position.copy(toWorld(a.pos));
      figure.root.rotation.y = yawOf(a.facing);
      this.root.add(figure.root);
      const f = { id: a.id, team: a.team, figure, anim, pos: [a.pos[0], a.pos[1]], facing: a.facing, alive: a.alive, trailOn: false, trailColor: a.team === 0 ? 0xe4f2ff : 0xffe9dc };
      if (!a.alive) figure.setOpacity(0);
      this.figs.set(a.id, f);
    }
    this.stage.setShadowRange(radius + 9);
    this.frameRound(snapshot, true);
  }

  /**
   * 镜头取景：场地大了以后不再总是拍全场，而是拍下所有还站着的人，加上玩家这一回合走得到的范围。
   * 人都挤在一块时推近，散开了就拉远，最远拍到全场。reach：玩家手里这张牌能走多远（轻功比平时远，要拉开一点）。
   */
  frameRound(snapshot, now = false, reach = 0) {
    const R = snapshot.arena.radius + 0.35;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const cover = (p, r) => {
      x0 = Math.min(x0, p[0] - r); x1 = Math.max(x1, p[0] + r);
      y0 = Math.min(y0, p[1] - r); y1 = Math.max(y1, p[1] + r);
    };
    for (const a of snapshot.actors) {
      if (!a.alive) continue;
      cover(a.pos, a.team === 0 ? Math.max(a.move, reach) + 0.6 : 1.4);
    }
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    let r = Math.max(4.8, Math.hypot(x1 - x0, y1 - y0) / 2 * 0.86);
    if (r >= R - 0.8) this.stage.frameTo(0, 0, R, now);
    else {
      // 取景的圆不要探出场地太多
      const d = Math.hypot(cx, cy);
      const lim = Math.max(0, R + 1.5 - r);
      const k = d > lim ? lim / d : 1;
      this.stage.frameTo(cx * k, -cy * k, r, now);
    }
  }

  /** 把人物直接摆到快照里的位置（读档、回合结束对齐）。 */
  sync(snapshot) {
    for (const a of snapshot.actors) {
      const f = this.figs.get(a.id);
      if (!f) continue;
      f.pos = [a.pos[0], a.pos[1]];
      f.facing = a.facing;
      f.figure.root.position.copy(toWorld(a.pos));
      f.figure.root.rotation.y = yawOf(a.facing);
      if (a.alive && !f.alive) {
        f.alive = true;
        f.figure.setOpacity(1);
      }
      if (!a.alive && f.alive) {
        f.alive = false;
        f.figure.setOpacity(0);
      }
    }
  }

  screenToRule(x, y) {
    return this.stage.screenToRule(x, y);
  }

  ruleToScreen(p, h = 0) {
    return this.stage.ruleToScreen(p, h);
  }

  /** 光标离这个人的身体（屏幕上从脚到头的一段）有多远，像素。 */
  bodyDistance(id, mx, my) {
    const f = this.figs.get(id);
    if (!f) return 1e9;
    const a = this.ruleToScreen(f.pos, 0);
    const b = this.ruleToScreen(f.pos, BODY_HEIGHT);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const u = Math.max(0, Math.min(1, ((mx - a.x) * dx + (my - a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(mx - (a.x + dx * u), my - (a.y + dy * u));
  }

  /**
   * 光标是不是指在这个人身上：离身体那一段的距离，除以“算点中”的半径。小于 1 算指在身上。
   * 半径跟着人物在屏幕上的大小走（约身高的五分之一，最多 30 像素，最少 minPx）：镜头拉远、屏幕小的时候人物小，
   * 能点中的范围也跟着小——不然它身边一大片空地都瞄不了。
   */
  bodyPick(id, mx, my, minPx = 12) {
    const f = this.figs.get(id);
    if (!f) return 1e9;
    const a = this.ruleToScreen(f.pos, 0);
    const b = this.ruleToScreen(f.pos, BODY_HEIGHT);
    const radius = Math.min(30, Math.max(minPx, 0.22 * Math.hypot(b.x - a.x, b.y - a.y)));
    return this.bodyDistance(id, mx, my) / radius;
  }

  headScreen(id, lift = BODY_HEIGHT + 0.25) {
    const f = this.figs.get(id);
    return f ? this.stage.worldToScreen(f.figure.root.position.clone().setY(lift)) : { x: 0, y: 0 };
  }

  feetScreen(id) {
    const f = this.figs.get(id);
    return f ? this.stage.worldToScreen(f.figure.root.position.clone().setY(0)) : { x: 0, y: 0 };
  }

  // ---------- 对手的活动范围（玩家要看的时候才画）----------

  /**
   * list: [{pos, move, reach, strong}]。
   * 实线圈：它这一回合最多走得到哪；虚线圈：走到头再出手，最远够得着哪（自己的圆心站进这个圈，它就有办法打到）。
   * strong：正在细看的那一个画得重一些。
   * 这些都是从局面上算得出来的；它这一回合到底打算干什么，画面上哪里都没有。
   */
  showReach(list) {
    clearGroup(this.reachRoot);
    for (const it of list ?? []) {
      const c = toWorld(it.pos);
      if (it.move > Geom.eps) {
        if (it.strong) {
          const disc = mark(discGeo(it.move), markMaterial(TONE.foe, 0.08, { order: 1 }), 0.016);
          disc.position.set(c.x, 0.016, c.z);
          this.reachRoot.add(disc);
        }
        const ring = mark(ringGeo(it.move, 0.055), markMaterial(TONE.foe, it.strong ? 0.72 : 0.46, { order: 2 }), 0.021);
        ring.position.set(c.x, 0.021, c.z);
        this.reachRoot.add(ring);
      }
      if (it.reach > Geom.eps) {
        // 危险圈是选落点时最要紧的一条线，没在细看的时候也要看得清
        const ring = mark(ringGeo(it.reach, 0.06, 96), markMaterial(TONE.foe, it.strong ? 0.9 : 0.76, { dash: 1.6, order: 2 }), 0.021);
        ring.position.set(c.x, 0.021, c.z);
        this.reachRoot.add(ring);
      }
    }
  }

  // ---------- 玩家的预览 ----------

  /**
   * p: {start, moveLimit, dest, facing, profile, legal, hits: [[x,y]], step: 'DEST'|'FACING'|'NONE'}；空对象 = 清掉。
   * hits：按对手现在站的位置，这一手够得着的人。画成虚线圈——对手一动就不一定了，不是“会打中”。
   */
  showPreview(p) {
    clearGroup(this.previewRoot);
    if (!p || !p.start) return;
    const r = Content.actorRadius();
    const start = toWorld(p.start);
    const dest = toWorld(p.dest);
    const tone = p.legal ? TONE.me : TONE.mute;
    if (p.moveLimit > Geom.eps) {
      // 能走到的范围
      const disc = mark(discGeo(p.moveLimit), markMaterial(TONE.me, p.step === 'DEST' ? 0.1 : 0.05, { order: 1 }), 0.018);
      disc.position.set(start.x, 0.018, start.z);
      const ring = mark(ringGeo(p.moveLimit, 0.06), markMaterial(TONE.me, p.step === 'DEST' ? 0.7 : 0.3, { dash: 2.4, order: 2 }), 0.022);
      ring.position.set(start.x, 0.022, start.z);
      this.previewRoot.add(disc, ring);
      if (start.distanceTo(dest) > 0.03) this.previewRoot.add(mark(pathGeo(start, dest, 0.08), markMaterial(tone, 0.85, { order: 4 }), 0.034));
    }
    // 落点
    const spot = mark(ringGeo(r + 0.08, 0.07), markMaterial(p.legal ? TONE.me : TONE.foe, 0.95, { order: 5 }), 0.036);
    spot.position.set(dest.x, 0.036, dest.z);
    this.previewRoot.add(spot);
    if (p.profile && p.profile.max_range) {
      const holder = new THREE.Group();
      holder.position.set(dest.x, 0, dest.z);
      holder.rotation.y = yawOf(p.facing);
      const strong = p.step === 'FACING';
      holder.add(mark(sectorFill(p.profile.min_range, p.profile.max_range, p.profile.angle), markMaterial(tone, strong ? 0.3 : 0.18, { grad: 0.6, order: 3 }), 0.028));
      holder.add(mark(sectorOutline(p.profile.min_range, p.profile.max_range, p.profile.angle, 0.07), markMaterial(tone, strong ? 0.95 : 0.6, { order: 4 }), 0.034));
      holder.add(mark(arrowGeo(Math.min(p.profile.max_range, p.profile.min_range + 0.9), 0.36, 0.32), markMaterial(tone, 0.9, { order: 4 }), 0.034));
      this.previewRoot.add(holder);
    }
    for (const h of p.hits ?? []) {
      const w = toWorld(h);
      const ring = mark(ringGeo(r + 0.3, 0.09), markMaterial(TONE.gold, 0.95, { dash: 1.8, order: 6 }), 0.04);
      ring.position.set(w.x, 0.04, w.z);
      this.previewRoot.add(ring);
    }
  }

  // ---------- 演出 ----------

  at(t, fn) {
    this.timeline.push({ t, fn });
    this.timeline.sort((a, b) => a.t - b.t);
  }

  tween(t0, dur, fn) {
    this.tweens.push({ t0, dur: Math.max(1e-4, dur), fn });
  }

  skip() {
    if (this.playing) {
      this._fast = 5;
      this._slow = 0;
    }
  }

  update(dt) {
    MARK_TIME.value += dt * 0.8;
    if (this._hold > 0) {
      this._hold -= dt;
      dt *= 0.06;
    } else if (this._slow > 0 && this._fast === 1) {
      this._slow -= dt;
      dt *= 0.3;
    }
    const sdt = dt * this.timeScale * this._fast;
    this.clock += sdt;
    while (this.timeline.length && this.timeline[0].t <= this.clock) this.timeline.shift().fn();
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      if (this.clock < tw.t0) continue;
      const u = Math.min(1, (this.clock - tw.t0) / tw.dur);
      tw.fn(u);
      if (u >= 1) this.tweens.splice(i, 1);
    }
    const tip = new THREE.Vector3();
    const base = new THREE.Vector3();
    for (const f of this.figs.values()) {
      f.anim.update(sdt);
      if (f.trailOn) {
        f.figure.weaponPoints(tip, base);
        this.fx.trail(f.id, base, tip, f.trailColor);
      }
    }
    this.fx.update(sdt);
    if (this.scene) this.scene.update(dt, performance.now() / 1000);
  }

  /**
   * 把一回合的事件演出来。speed: 1 或 2。返回演完时兑现的 Promise。
   * 所有人同时动：先各就各位（用秘技的人原地蓄势），再同时出手，最后收势。
   */
  playRound(events, endState, speed = 1) {
    const pc = Content.config().presentation;
    const S = 1 / speed;
    const tMove = pc.move_time * S;
    const tImp = tMove + pc.attack_time * 0.58 * S;
    let tEnd = tImp + (pc.impact_time + pc.settle_time) * S + 0.1 * S;
    this.clock = 0;
    this.timeline.length = 0;
    this.tweens.length = 0;
    this._fast = 1;
    this._slow = 0;
    this.playing = true;
    clearGroup(this.reachRoot);
    clearGroup(this.previewRoot);
    const sound = (name, t = 0) => this.at(t, () => this.onSound && this.onSound(name));

    const actions = new Map();
    const attacks = new Map();
    const damages = [];
    const downs = [];
    for (const e of events) {
      if (e.t === 'ACTION') actions.set(e.actor, e);
      else if (e.t === 'ATTACK') attacks.set(e.actor, e);
      else if (e.t === 'DAMAGE') damages.push(e);
      else if (e.t === 'DOWN') downs.push(e.actor);
    }
    const hpAfter = {};
    for (const e of events) if (e.t === 'HP') hpAfter[e.actor] = e.to;
    // 玩家的秘技先手：他先出手、先打中，别人这之后才动
    const firsts = new Set(events.find((e) => e.t === 'FIRST')?.actors ?? []);
    const lead = firsts.size ? (pc.attack_time * 0.58 + pc.impact_time * 0.7) * S : 0;
    const offOf = (id) => (firsts.size && !firsts.has(id) ? lead : 0);
    const moveEndOf = (id) => (firsts.has(id) ? 0.02 : lead + tMove);
    const impOf = (id) => (firsts.has(id) ? pc.attack_time * 0.58 * S : lead + tImp);

    // 1. 就位
    let stagger = 0;
    for (const [id, e] of actions) {
      const f = this.figs.get(id);
      if (!f) continue;
      const from = toWorld(e.from);
      const to = toWorld(e.to);
      const dist = from.distanceTo(to);
      const startFacing = f.facing;
      f.pos = [e.to[0], e.to[1]];
      f.facing = e.facing;
      if (e.struck) continue; // 被先手打倒的：站在原地挨这一下
      const off = offOf(id);
      if (e.kind === DEFEND) {
        f.anim.guard(0.14 * S);
        this.fx.guardFlash(from, yawOf(startFacing));
        sound('guard', 0.02);
        continue;
      }
      const atk = attacks.get(id);
      const hasAttack = atk && !atk.held;
      if (dist > 0.05) {
        // 跑过去：先转向去的方向，快到了再转成出手的朝向
        const moveFacing = Geom.facingTo(e.from, e.to, startFacing);
        const far = dist > 0.7;
        if (far) f.anim.run(0.07 * S);
        let last = 0;
        const qing = e.kind === TECHNIQUE;
        if (qing) {
          this.fx.wind(from, to);
          sound('wind', 0);
        } else sound('step', 0.02 + stagger);
        this.fx.dust(from, far ? 1 : 0.4, this.dustColor);
        this.tween(off, tMove, (u) => {
          const k = easeIO(u);
          f.figure.root.position.lerpVectors(from, to, k);
          if (qing) f.figure.root.position.y = Math.sin(u * Math.PI) * 0.5;
          if (far) {
            f.anim.advance((k - last) * dist);
            last = k;
            const turnIn = Math.min(1, u / 0.22);
            const turnOut = Math.max(0, (u - 0.72) / 0.28);
            const face = lerpAngle(lerpAngle(startFacing, moveFacing, easeOut(turnIn)), e.facing, easeIO(turnOut));
            f.figure.root.rotation.y = yawOf(face);
          } else f.figure.root.rotation.y = yawOf(lerpAngle(startFacing, e.facing, easeIO(u)));
        });
        this.at(off + tMove, () => {
          this.fx.dust(to, far ? 0.8 : 0.3, this.dustColor);
          if (!hasAttack) f.anim.idle(0.16 * S);
        });
      } else {
        // 原地：转到出手的朝向
        this.tween(0, Math.min(0.2 * S, tMove), (u) => {
          f.figure.root.rotation.y = yawOf(lerpAngle(startFacing, e.facing, easeIO(u)));
        });
      }
      // 原地用秘技：别人跑位的时候在蓄势
      if (e.kind === TECHNIQUE && dist <= 0.05) {
        this.fx.charge(from, tImp * 0.9, f.team === 0 ? 0xb07c1e : 0xb5382c);
        sound('charge', 0.02);
      }
      stagger += 0.03;
    }

    // 2. 出手
    for (const [id, e] of attacks) {
      const f = this.figs.get(id);
      if (!f || e.held) continue;
      // 普通出招走到了却够不着人：不对着空气挥，站定就行（秘技放空了还是照放）
      if (!e.technique && e.targets.length === 0) {
        this.at(offOf(id) + tMove, () => f.alive && f.anim.idle(0.16 * S));
        continue;
      }
      const act = actions.get(id);
      const style = f.figure.style;
      const name = e.technique ? TECHNIQUE_CLIP[Content.baseOf(e.technique)] ?? BASIC_CLIP[style] : BASIC_CLIP[style];
      const clip = CLIPS[style][name] ?? CLIPS[style][BASIC_CLIP[style]];
      const moved = act && Geom.dist(act.from, act.to) > 0.05;
      const pre = -clipStart(clip) * S;
      // 跑位的人到位后才起手；原地的人可以早早起势
      const tI = impOf(id);
      const earliest = moved ? moveEndOf(id) - 0.04 * S : 0.02;
      const start = Math.max(earliest, tI - pre);
      const startAt = -(tI - start) * speed;
      this.at(start, () => f.anim.play(name in CLIPS[style] ? name : BASIC_CLIP[style], { speed, startAt, fade: 0.07 * S }));
      if (clip.trail) {
        this.at(tI + clip.trail[0] * S, () => (f.trailOn = true));
        this.at(tI + clip.trail[1] * S, () => (f.trailOn = false));
      }
      const origin = toWorld(e.origin);
      const yaw = yawOf(e.facing);
      const dir = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const color = f.team === 0 ? 0x9cc4ee : 0xe98a78;
      this.at(tI, () => {
        this.fx.sectorFlash(origin, yaw, e.profile, color, 0.34 * S + 0.1);
        if (style === 'bow') {
          if (!e.shot_fired) return;
          // 箭：有目标就飞向目标，没有就射到最远
          const fromP = new THREE.Vector3();
          const tmp = new THREE.Vector3();
          f.figure.weaponPoints(fromP, tmp);
          const targets = e.targets.length ? e.targets : [null];
          for (const tid of targets) {
            const tf = tid ? this.figs.get(tid) : null;
            const to = tf ? tf.figure.chestWorld(new THREE.Vector3()) : origin.clone().addScaledVector(dir, e.profile.max_range).setY(1.2);
            this.fx.arrow(fromP.clone(), to, 42 * speed);
          }
          if (this.onSound) this.onSound('bow');
        } else {
          if (clip.streak) this.fx.streak(origin.clone().addScaledVector(dir, 0.5), dir, e.profile.max_range - 0.3, 0xffffff, style === 'spear' ? 0.14 : 0.1, 1.4);
          if (this.onSound) this.onSound(e.targets.length ? (style === 'spear' ? 'thrust' : 'slash') : 'whiff');
        }
      });
    }

    tEnd += lead;
    // 3. 命中
    const worst = damages.reduce((m, d) => Math.max(m, d.amount), 0);
    const shown = {};
    for (const d of damages) {
      const tf = this.figs.get(d.target);
      const sf = this.figs.get(d.source);
      if (!tf || !sf) continue;
      const isArrow = sf.figure.style === 'bow';
      // 连击的第二下、第三下跟在后面
      const delay = (isArrow ? Math.min(0.14, Geom.dist(sf.pos, tf.pos) / 42) * S : 0) + (d.hit_index ?? 0) * 0.13 * S;
      this.at(impOf(d.source) + delay, () => {
        const at = tf.figure.chestWorld(new THREE.Vector3());
        const from = toWorld(sf.pos);
        const to = toWorld(tf.pos);
        const push = new THREE.Vector3().subVectors(to, from).setY(0);
        if (push.lengthSq() < 1e-6) push.set(1, 0, 0);
        push.normalize();
        const blocked = d.def_mult < 0.99;
        const strong = Math.min(1.4, d.amount / 22);
        this.fx.hit(at, push, { strong, blocked, color: tf.team === 0 ? 0xb5382c : 0x26221e });
        // 力道来的方向换到被打的人自己的坐标里
        const yaw = tf.figure.root.rotation.y;
        const lx = push.x * Math.cos(yaw) - push.z * Math.sin(yaw);
        const lz = push.x * Math.sin(yaw) + push.z * Math.cos(yaw);
        tf.anim.flinch(blocked ? 0.45 : 0.7 + strong * 0.4, [lx, lz]);
        if (this.fx.flash) {
          tf.figure.setFlash(blocked ? 0.35 : 0.6, blocked ? 0xffe2a0 : 0xffffff);
          this.tween(this.clock, 0.18, (u) => tf.figure.setFlash((blocked ? 0.35 : 0.6) * (1 - u), blocked ? 0xffe2a0 : 0xffffff));
        }
        if (d.amount === worst && d.amount >= 14) this._hold = 0.07;
        if (d.crit) {
          // 看破：顿一下，再慢放一小段
          this._hold = Math.max(this._hold, 0.09);
          this._slow = 0.42;
          if (this.onCrit) this.onCrit(d.target, d.crit, d.source);
          if (this.onSound) this.onSound('crit');
        }
        if (this.onFloat) this.onFloat(d.target, d.amount, blocked, !!d.crit);
        if (this.onSound) this.onSound(blocked ? 'block' : tf.team === 0 ? 'hurt' : 'hit');
        if (!shown[d.target] && this.onHp && d.target in hpAfter) {
          shown[d.target] = true;
          this.onHp(d.target, hpAfter[d.target]);
        }
      });
    }

    // 4. 认输退场
    for (const id of downs) {
      const f = this.figs.get(id);
      if (!f) continue;
      const tDown = Math.max(0, ...damages.filter((d) => d.target === id).map((d) => impOf(d.source)));
      this.at(tDown + 0.16 * S, () => {
        f.trailOn = false;
        f.anim.play('yield', { speed: Math.max(1, speed * 0.9), fade: 0.1 });
        f.alive = false;
        if (this.onSound) this.onSound('down');
      });
      this.tween(tDown + 0.75 * S, 0.5 * S, (u) => f.figure.setOpacity(1 - u));
    }

    // 5. 收势
    return new Promise((resolve) => {
      this.at(tEnd - 0.22 * S, () => {
        for (const f of this.figs.values()) if (f.alive && (f.anim.state === 'guard' || f.anim.state === 'run')) f.anim.idle(0.2 * S);
      });
      this.at(tEnd + (downs.length ? 0.55 * S : 0), () => {
        for (const f of this.figs.values()) f.trailOn = false;
        this.sync(endState);
        for (const f of this.figs.values()) if (f.alive && f.anim.state !== 'clip') f.anim.idle(0.15);
        this.playing = false;
        this._fast = 1;
        resolve();
      });
    });
  }
}
