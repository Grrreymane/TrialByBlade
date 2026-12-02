// 人物：袍子、宽袖、发髻、脸、手脚和兵器，全部用代码搭，卡通着色加墨线。
//
// 人物自己的坐标（下面叫“身架坐标”）：面朝 +X，头顶 +Y，右手边 +Z，脚底在 y=0，身高约 1.75 米。
// 姿势不是一根根骨头去拧，而是说“手在哪、脚在哪、兵器指哪、身子怎么倾”，手臂和腿由两段骨头的反解算出来。
// 这样写一个招式只要摆几个关键的架势，身子一拧手也还握在原处。
import * as THREE from 'three';
import { part, toon, outlineMaterial, COLORS, INK } from './toon.js';
import { RIG } from './poses.js';
import { buildBeast } from './beast.js';

export { RIG };

const LINE = 1.7;
const ONE = new THREE.Vector3(1, 1, 1);
/** 照设计稿做的角色：空着的手有几成留在设计稿里的位置。 */
const OFF_HAND_REST = 0.7;
const DEG = Math.PI / 180;

/** 各种角色的装束。 */
export const LOOKS = {
  PLAYER: { robe: 0x2f4d75, robe2: 0x22344f, trim: 0xf2e8d2, sash: 0xb5382c, hair: 'bun', ribbon: 0xb5382c, scale: 1.0 },
  E_SWORD: { robe: 0x4f7377, robe2: 0x2f4649, trim: 0xe9dec6, sash: 0x2c3b3d, hair: 'bun', band: 0xe9dec6, scale: 0.97 },
  E_SPEAR: { robe: 0x66794f, robe2: 0x3d4930, trim: 0xe4dcc4, sash: 0x39402f, hair: 'bun', band: 0x39402f, scale: 1.0 },
  E_SWORD_V: { robe: 0x6a4458, robe2: 0x3f2835, trim: 0xe9dec6, sash: 0x2c2a2e, hair: 'tail', band: 0xe9dec6, scale: 1.0 },
  E_SPEAR_V: { robe: 0x4a5a70, robe2: 0x2c3644, trim: 0xe4dcc4, sash: 0x8c6c2f, hair: 'bun', band: 0x8c6c2f, scale: 1.02, pads: 0x2c3644 },
  E_GUARD: { robe: 0x414657, robe2: 0x2a2d38, trim: 0xcdb78d, sash: 0x8c6c2f, hair: 'hat', scale: 1.04, pads: 0x34363f },
  E_BOW: { robe: 0x8f6a3a, robe2: 0x543d22, trim: 0xe6dbc0, sash: 0x3f372a, hair: 'tail', band: 0x7a2f26, scale: 0.96, quiver: true },
  M_SWORD: { robe: 0xecebe4, robe2: 0xa9b3b5, trim: 0x7ea1b6, sash: 0x7ea1b6, hair: 'long', ribbon: 0x7ea1b6, scale: 1.1, cloak: 0xdde2e1 },
  M_SPEAR: { robe: 0x76302a, robe2: 0x3a1c19, trim: 0x231e1b, sash: 0xb07c1e, hair: 'bun', ribbon: 0xb07c1e, scale: 1.14, pads: 0x231e1b, beard: true },
  M_BOW: { robe: 0x5d5876, robe2: 0x35324a, trim: 0xd9d0ba, sash: 0x2f2b3b, hair: 'hat', scale: 1.08, cloak: 0x4b4763, quiver: true },
};

function lathe(points, segments = 20) {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments);
}

/** 从原点沿 -Y 伸出去的锥台（手臂、袖子、腿都用它）。 */
function limb(rTop, rBottom, length, segments = 12, open = false) {
  const g = new THREE.CylinderGeometry(rTop, rBottom, length, segments, 1, open);
  g.translate(0, -length / 2, 0);
  return g;
}

/** 一支箭，箭头朝本地 +X，原点在箭尾，长约 0.8。 */
export function buildArrow(P = part, tone = null) {
  const c = tone ?? { shaft: 0xcdb58a, head: 0xdfe5e6, fletch: 0xf4eedd };
  const g = new THREE.Group();
  const shaft = new THREE.CylinderGeometry(0.008, 0.008, 0.8, 6);
  shaft.rotateZ(-Math.PI / 2);
  shaft.translate(0.4, 0, 0);
  g.add(P(shaft, c.shaft, { outline: 1.0, cast: false }));
  const head = new THREE.ConeGeometry(0.022, 0.07, 6);
  head.rotateZ(-Math.PI / 2);
  head.translate(0.83, 0, 0);
  g.add(P(head, c.head, { outline: 1.0, cast: false }));
  for (const s of [0, 1]) {
    const f = new THREE.BoxGeometry(0.12, s ? 0.05 : 0.004, s ? 0.004 : 0.05);
    f.translate(0.07, 0, 0);
    g.add(P(f, c.fletch, { outline: 0, cast: false }));
  }
  return g;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _tailE = new THREE.Euler();
const _v = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);

/** 兵器的朝向：本地 +X 对准 dir，本地 +Y 尽量朝上，再绕 dir 滚 roll 度。 */
function aimQuat(dir, rollDeg, out) {
  const x = _v.copy(dir).normalize();
  const ref = Math.abs(x.y) > 0.97 ? new THREE.Vector3(1, 0, 0) : UP;
  const z = new THREE.Vector3().crossVectors(x, ref).normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  _m.makeBasis(x, y, z);
  out.setFromRotationMatrix(_m);
  if (rollDeg) out.multiply(_q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), rollDeg * DEG));
  return out;
}

/**
 * 两段骨头的反解。都在父节点的坐标里：origin 关节位置，target 末端要到的位置，pole 关节（肘、膝）偏向哪边。
 * 写入 q1（上段）和 q2（下段，相对上段），返回实际够到的位置。骨头静止时沿 -Y。
 */
function solveTwoBone(origin, target, a, b, pole, q1, q2) {
  const d = new THREE.Vector3().subVectors(target, origin);
  const raw = d.length() || 1e-6;
  const L = Math.min(Math.max(raw, Math.abs(a - b) + 1e-3), a + b - 1e-3);
  const dir = d.multiplyScalar(1 / raw);
  const cosA = Math.min(1, Math.max(-1, (a * a + L * L - b * b) / (2 * a * L)));
  const sinA = Math.sqrt(1 - cosA * cosA);
  const p = new THREE.Vector3().copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (p.lengthSq() < 1e-8) p.set(0, 0, 1).addScaledVector(dir, -dir.z);
  p.normalize();
  const upper = new THREE.Vector3().copy(dir).multiplyScalar(cosA).addScaledVector(p, sinA);
  const elbow = new THREE.Vector3().copy(origin).addScaledVector(upper, a);
  const end = new THREE.Vector3().copy(origin).addScaledVector(dir, L);
  const lower = new THREE.Vector3().subVectors(end, elbow).normalize();
  q1.setFromUnitVectors(DOWN, upper);
  lower.applyQuaternion(_q.copy(q1).invert());
  q2.setFromUnitVectors(DOWN, lower);
  return end;
}

// 蒙皮的角色：手腕最多往兵器那边弯多少（弧度）。人的手腕往小指那边能偏三十多度；这里放到五十度——手大（手腕到手心 14 厘米，小臂才 22 厘米），
// 手每转 1° 手腕要弯 1.6°（手一转，手腕的位置跟着挪，小臂往反方向转），三十五度只够手转二十来度，站架里剑柄还斜出手心三十多度。
const WRIST_BEND = (50 * Math.PI) / 180;
// 手绕小臂拧的角度怎么分给小臂上的三圈（fore1–3；手肘那一圈不拧，手腕那一圈全拧）：按各圈离手肘多远来分，每一段拧得一样急。
// 老虎的小臂这几圈在手肘下 38、50、71 像素（specs_views.py 的 forearmR），手腕在 92。
const FORE_TWIST = [0.36, 0.5, 0.75];
const _v2 = new THREE.Vector3();

/** 角度收到 (-π, π] 里。 */
function wrapPi(a) {
  return a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
}

export class Figure {
  /** template: 'PLAYER' 或敌人模板 id；weapon: 'W_SWORD' | 'W_SPEAR' | 'W_BOW'。 */
  constructor(template, weapon, look = null) {
    this.template = template;
    this.weaponId = weapon;
    this.style = weapon === 'W_SPEAR' ? 'spear' : weapon === 'W_BOW' ? 'bow' : 'sword';
    this.look = look ?? LOOKS[template] ?? LOOKS.E_SWORD;
    this.isMaster = template.startsWith('M_');
    this.size = 1.4 * this.look.scale;
    this.root = new THREE.Group();
    this.root.scale.setScalar(this.size);
    this.rig = new THREE.Group();
    this.root.add(this.rig);
    this.joints = {};
    /** 骨头的长度：兽人造型的手臂比古装人物长一点，各用各的。 */
    this.dims = RIG;
    this._mats = new Map();
    this._lines = new Map();
    this._P = (geometry, color, opts = {}) => {
      const t = this.look.beast ? 0 : opts.outline ?? LINE;
      return part(geometry, this._mat(color, opts.side), { ...opts, outline: t, lineMat: t > 0 ? this._line(t) : undefined });
    };
    // 飘动的东西（发带、腰带、下摆、袖摆）跟着身子的动向晃
    this._sway = new THREE.Vector3();
    this._swayVel = new THREE.Vector3();
    this._lastPos = null;
    if (this.look.beast) buildBeast(this);
    else this._build();
    this.tipLocal = new THREE.Vector3(this.weapon.userData.tip, 0, 0);
    this.baseLocal = new THREE.Vector3(this.weapon.userData.base ?? 0.05, 0, 0);
  }

  _mat(color, side) {
    const key = `${color}|${side ?? 0}`;
    if (!this._mats.has(key)) this._mats.set(key, toon(color, { own: true, side }));
    return this._mats.get(key);
  }

  _line(t) {
    if (!this._lines.has(t)) this._lines.set(t, outlineMaterial(t, 0, INK, true));
    return this._lines.get(t);
  }

  /** 挨打时闪一下：0 没有，1 最亮。 */
  setFlash(amount, color = 0xffffff) {
    for (const m of this._mats.values()) {
      const art = m.userData.art;
      if (art) {
        art.uWmFlash.value.set(color);
        art.uWmFlashAmt.value = amount;
        continue;
      }
      m.emissive.set(color);
      m.emissiveIntensity = amount;
    }
  }

  /** 整个人的不透明度（认输退场时淡出）。 */
  setOpacity(a) {
    const solid = a >= 0.999;
    for (const m of this._mats.values()) {
      m.transparent = !solid;
      m.opacity = a;
      m.depthWrite = solid;
    }
    for (const m of this._lines.values()) {
      m.transparent = !solid;
      m.uniforms.uOpacity.value = a * a;
      m.depthWrite = solid;
    }
    this.root.traverse((o) => {
      if (o.isMesh) o.castShadow = o.userData.cast !== false && a > 0.5;
    });
    this.root.visible = a > 0.01;
  }

  _build() {
    const L = this.look;
    const j = this.joints;
    const P = this._P;
    const body = (j.body = new THREE.Group());
    this.rig.add(body);

    // —— 下摆：前后两片，两侧开衩。迈步时前片搭在前腿上，后片拖在后面 ——
    const skirt = (j.skirt = new THREE.Group());
    skirt.position.y = 0.04;
    body.add(skirt);
    const profile = [[0.15, 0.1], [0.185, 0.0], [0.225, -0.22], [0.27, -0.46], [0.295, -0.6], [0.28, -0.61]].map(([r, y]) => new THREE.Vector2(r, y - 0.1));
    for (const [name, mid] of [['skirtF', Math.PI / 2], ['skirtB', Math.PI * 1.5]]) {
      const holder = (j[name] = new THREE.Group());
      holder.position.y = 0.1;
      const span = Math.PI * 0.9;
      const geo = new THREE.LatheGeometry(profile, 12, mid - span / 2, span);
      holder.add(P(geo, L.robe, { side: THREE.DoubleSide }));
      skirt.add(holder);
    }
    const placket = new THREE.BoxGeometry(0.02, 0.6, 0.07);
    const pl = P(placket, L.trim, { outline: 1.0, cast: false });
    pl.position.set(0.238, -0.41, 0.0);
    pl.rotation.z = -0.17;
    j.skirtF.add(pl);
    // 腰下一圈深色的衬裙，开衩处不至于露出空的
    const under = lathe([[0.15, 0.08], [0.17, 0.0], [0.19, -0.2], [0.2, -0.3]], 14);
    skirt.add(P(under, L.robe2, { outline: 0, side: THREE.DoubleSide }));

    // —— 腿：裤子和靴子 ——
    for (const side of ['R', 'L']) {
      const hip = (j['hip' + side] = new THREE.Group());
      hip.position.set(0, 0, side === 'R' ? RIG.hipHalf : -RIG.hipHalf);
      body.add(hip);
      hip.add(P(limb(0.085, 0.07, RIG.thigh, 8), L.robe2, { outline: 1.5 }));
      const knee = (j['knee' + side] = new THREE.Group());
      knee.position.y = -RIG.thigh;
      hip.add(knee);
      knee.add(P(new THREE.SphereGeometry(0.07, 8, 6), L.robe2, { outline: 1.5 }));
      knee.add(P(limb(0.07, 0.058, RIG.shin * 0.7, 8), L.robe2, { outline: 1.5 }));
      const foot = (j['foot' + side] = new THREE.Group());
      foot.position.y = -RIG.shin;
      knee.add(foot);
      // 靴筒和靴面
      const cuff = P(limb(0.064, 0.058, 0.2, 8), 0x231e1b, { outline: 1.5 });
      cuff.position.y = 0.16;
      foot.add(cuff);
      const boot = new THREE.CapsuleGeometry(0.056, 0.12, 3, 8);
      boot.rotateZ(Math.PI / 2);
      const b = P(boot, 0x231e1b, { outline: 1.5 });
      b.position.set(0.05, -0.012, 0);
      foot.add(b);
    }

    // —— 上身 ——
    const torso = (j.torso = new THREE.Group());
    torso.position.y = RIG.waist - RIG.hip;
    body.add(torso);
    const chest = lathe([[0.17, -0.02], [0.195, 0.1], [0.225, 0.3], [0.205, 0.39], [0.12, 0.445], [0.075, 0.46]], 20);
    chest.scale(0.76, 1, 1);
    torso.add(P(chest, L.robe));
    // 交领：两条斜搭的浅色边
    for (const s of [-1, 1]) {
      const band = new THREE.BoxGeometry(0.024, 0.36, 0.05);
      const b = P(band, L.trim, { outline: 1.0, cast: false });
      b.position.set(0.152, 0.26, s * 0.045);
      b.rotation.x = s * 0.42;
      b.rotation.z = -0.1;
      torso.add(b);
    }
    // 腰带、带结和垂下来的带子
    const sash = P(new THREE.TorusGeometry(0.176, 0.038, 8, 22), L.sash, { outline: 1.5 });
    sash.rotation.x = Math.PI / 2;
    sash.scale.set(0.8, 1, 1);
    sash.position.y = 0.02;
    torso.add(sash);
    const knot = P(new THREE.SphereGeometry(0.042, 8, 6), L.sash, { outline: 1.2 });
    knot.position.set(0.145, 0.02, 0.06);
    torso.add(knot);
    const tails = (j.sashTails = new THREE.Group());
    tails.position.set(0.155, 0.0, 0.06);
    torso.add(tails);
    for (const s of [0, 1]) {
      const len = 0.34 - s * 0.07;
      const tail = new THREE.BoxGeometry(0.012, len, 0.05);
      tail.translate(0, -len / 2, 0);
      const t = P(tail, L.sash, { outline: 1.0, cast: false });
      t.position.z = s * 0.05 - 0.02;
      t.rotation.x = s ? 0.12 : -0.08;
      tails.add(t);
    }
    if (L.pads) {
      for (const s of [-1, 1]) {
        const pad = P(new THREE.SphereGeometry(0.11, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), L.pads, { outline: 1.5 });
        pad.position.set(0, 0.365, s * 0.215);
        pad.scale.set(1, 0.7, 1.05);
        torso.add(pad);
      }
    }
    if (L.cloak) {
      // 披风：背后一片，从肩垂到小腿
      const c = new THREE.LatheGeometry(
        [[0.19, 0.42], [0.25, 0.2], [0.3, -0.25], [0.36, -0.66]].map(([r, y]) => new THREE.Vector2(r, y)), 12, Math.PI * 1.04, Math.PI * 0.92);
      const cm = P(c, L.cloak, { outline: 1.5, side: THREE.DoubleSide });
      cm.scale.set(0.8, 1, 1);
      const holder = (j.cloak = new THREE.Group());
      holder.position.y = 0.42;
      cm.position.y = -0.42;
      holder.add(cm);
      torso.add(holder);
    }
    if (L.quiver) {
      const qv = new THREE.Group();
      qv.position.set(-0.16, 0.22, 0.05);
      qv.rotation.set(0.55, 0, 0.3);
      qv.add(P(new THREE.CylinderGeometry(0.055, 0.045, 0.42, 8), 0x4a3324, { outline: 1.5 }));
      for (let i = 0; i < 4; i++) {
        const f = P(new THREE.BoxGeometry(0.035, 0.12, 0.008), i % 2 ? 0xf4eedd : COLORS.cinnabar, { outline: 0, cast: false });
        f.position.set((i % 2 - 0.5) * 0.04, 0.27, (i > 1 ? 1 : -1) * 0.02);
        f.rotation.y = i * 0.8;
        qv.add(f);
      }
      torso.add(qv);
    }

    // —— 头（比真人略大一点，远看才认得出人） ——
    const head = (j.head = new THREE.Group());
    head.position.y = RIG.neck;
    head.scale.setScalar(1.16);
    torso.add(head);
    const neck = P(new THREE.CylinderGeometry(0.046, 0.054, 0.09, 8), COLORS.skin, { outline: 0, cast: false });
    neck.position.y = 0.0;
    head.add(neck);
    const skull = P(new THREE.SphereGeometry(0.128, 18, 14), COLORS.skin);
    skull.scale.set(0.96, 1.06, 0.94);
    skull.position.y = 0.15;
    head.add(skull);
    const inkMat = new THREE.MeshBasicMaterial({ color: INK });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 6), inkMat);
      eye.scale.set(0.5, 1.3, 1);
      eye.position.set(0.12, 0.138, s * 0.05);
      head.add(eye);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.009, 0.05), inkMat);
      brow.position.set(0.122, 0.176, s * 0.052);
      brow.rotation.x = s * (L.beard || this.isMaster ? -0.38 : -0.14);
      head.add(brow);
    }
    this._hair(head, L);
    if (L.beard) {
      const beard = P(new THREE.ConeGeometry(0.07, 0.17, 8), COLORS.hair, { outline: 1.2, cast: false });
      beard.position.set(0.085, 0.035, 0);
      beard.rotation.z = Math.PI + 0.25;
      beard.scale.set(0.6, 1, 1);
      head.add(beard);
    }

    // —— 手臂：上臂的袖子、越到手腕越宽的小臂袖、垂下来的袖摆、手 ——
    for (const side of ['R', 'L']) {
      const z = side === 'R' ? RIG.shoulderHalf : -RIG.shoulderHalf;
      const shoulder = (j['shoulder' + side] = new THREE.Group());
      shoulder.position.set(0, RIG.shoulderY, z);
      torso.add(shoulder);
      shoulder.add(P(new THREE.SphereGeometry(0.08, 10, 8), L.robe, { outline: 1.5 }));
      shoulder.add(P(limb(0.076, 0.085, RIG.upper, 10), L.robe, { outline: 1.5 }));
      const elbow = (j['elbow' + side] = new THREE.Group());
      elbow.position.y = -RIG.upper;
      shoulder.add(elbow);
      elbow.add(P(new THREE.SphereGeometry(0.084, 10, 8), L.robe, { outline: 1.5 }));
      const sleeve = new THREE.CylinderGeometry(0.084, 0.118, RIG.fore - 0.03, 12, 1, true);
      sleeve.translate(0, -(RIG.fore - 0.03) / 2, 0);
      elbow.add(P(sleeve, L.robe, { outline: 1.5, side: THREE.DoubleSide }));
      const cuffGeo = new THREE.CylinderGeometry(0.114, 0.121, 0.04, 12, 1, true);
      cuffGeo.translate(0, -(RIG.fore - 0.045), 0);
      elbow.add(P(cuffGeo, L.trim, { outline: 0, cast: false, side: THREE.DoubleSide }));
      elbow.add(P(limb(0.04, 0.034, RIG.fore, 8), COLORS.skin, { outline: 0, cast: false }));
      // 袖摆：挂在袖口下面的一片，总是往下垂，身子一动往后飘
      const drape = (j['drape' + side] = new THREE.Group());
      drape.position.y = -(RIG.fore - 0.06);
      elbow.add(drape);
      const cloth = new THREE.CylinderGeometry(0.1, 0.035, 0.3, 10, 1, false);
      cloth.translate(0, -0.15, 0);
      cloth.scale(0.42, 1, 1);
      drape.add(P(cloth, L.robe, { outline: 1.5 }));
      const hand = (j['hand' + side] = new THREE.Group());
      hand.position.y = -RIG.fore;
      elbow.add(hand);
      hand.add(P(new THREE.SphereGeometry(0.046, 10, 8), COLORS.skin, { outline: 1.5 }));
    }

    // —— 兵器 ——
    if (this.style === 'sword') {
      this.weapon = this._sword(this.isMaster ? 0.98 : 0.88);
      j.handR.add(this.weapon);
    } else if (this.style === 'spear') {
      this.weapon = this._spear(this.isMaster ? 2.45 : 2.25);
      j.handR.add(this.weapon);
    } else {
      this.weapon = this._bow();
      j.handL.add(this.weapon);
    }
    this.root.traverse((o) => {
      if (o.isMesh) o.userData.cast = o.castShadow;
    });
  }

  _hair(head, L) {
    const P = this._P;
    const hairColor = COLORS.hair;
    const top = 0.15;
    const cap = P(new THREE.SphereGeometry(0.143, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), hairColor, { outline: 1.5 });
    cap.scale.set(0.99, 1.06, 0.97);
    cap.position.set(-0.008, top + 0.004, 0);
    cap.rotation.z = 0.56;
    head.add(cap);
    if (L.hair === 'bun' || L.hair === 'long' || L.hair === 'tail') {
      const bun = P(new THREE.SphereGeometry(0.06, 10, 8), hairColor, { outline: 1.5 });
      bun.position.set(-0.035, top + 0.16, 0);
      head.add(bun);
      const tie = P(new THREE.CylinderGeometry(0.042, 0.042, 0.03, 8), L.ribbon ?? L.band ?? COLORS.cinnabar, { outline: 1.0, cast: false });
      tie.position.set(-0.03, top + 0.118, 0);
      head.add(tie);
      if (L.ribbon) {
        const tails = (this.joints.ribbon = new THREE.Group());
        tails.position.set(-0.06, top + 0.12, 0);
        head.add(tails);
        for (const s of [-1, 1]) {
          const r = new THREE.BoxGeometry(0.34, 0.008, 0.034);
          r.translate(-0.17, 0, 0);
          const m = P(r, L.ribbon, { outline: 1.0, cast: false });
          m.rotation.set(0, s * 0.22, 0.5);
          tails.add(m);
        }
      }
    }
    if (L.hair === 'long' || L.hair === 'tail') {
      const len = L.hair === 'long' ? 0.52 : 0.36;
      const back = new THREE.CylinderGeometry(0.075, 0.03, len, 8);
      back.translate(0, -len / 2, 0);
      const holder = (this.joints.hairBack = new THREE.Group());
      holder.position.set(-0.1, top + 0.03, 0);
      const m = P(back, hairColor, { outline: 1.5 });
      m.rotation.z = -0.2;
      m.scale.set(0.6, 1, 1.25);
      holder.add(m);
      head.add(holder);
    }
    if (L.band) {
      const band = P(new THREE.TorusGeometry(0.126, 0.015, 6, 18), L.band, { outline: 0, cast: false });
      band.rotation.x = Math.PI / 2;
      band.rotation.y = 0.18;
      band.position.set(0, top + 0.045, 0);
      band.scale.set(0.97, 0.95, 1);
      head.add(band);
    }
    if (L.hair === 'hat') {
      const hat = P(new THREE.ConeGeometry(0.33, 0.15, 20), 0xc9b178, { outline: 1.7 });
      hat.position.set(0, top + 0.155, 0);
      head.add(hat);
      const rim = P(new THREE.TorusGeometry(0.325, 0.012, 6, 24), 0x8f7a4a, { outline: 0, cast: false });
      rim.rotation.x = Math.PI / 2;
      rim.position.set(0, top + 0.082, 0);
      head.add(rim);
      const tip = P(new THREE.SphereGeometry(0.03, 8, 6), 0x8f7a4a, { outline: 1.0, cast: false });
      tip.position.set(0, top + 0.235, 0);
      head.add(tip);
    }
  }

  _sword(long) {
    const P = this._P;
    const g = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.03);
    shape.lineTo(long * 0.86, -0.023);
    shape.lineTo(long, 0);
    shape.lineTo(long * 0.86, 0.023);
    shape.lineTo(0, 0.03);
    shape.closePath();
    const blade = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 });
    blade.translate(0.02, 0, -0.006);
    blade.rotateX(Math.PI / 2);
    g.add(P(blade, 0xe6ecec, { outline: 1.2 }));
    g.add(P(new THREE.BoxGeometry(0.035, 0.032, 0.14), COLORS.gold, { outline: 1.2 }));
    const grip = new THREE.CylinderGeometry(0.018, 0.018, 0.17, 8);
    grip.rotateZ(Math.PI / 2);
    grip.translate(-0.09, 0, 0);
    g.add(P(grip, 0x3a2a22, { outline: 1.2 }));
    const pommel = P(new THREE.SphereGeometry(0.026, 8, 6), COLORS.gold, { outline: 1.2 });
    pommel.position.x = -0.185;
    g.add(pommel);
    const tassel = (this.joints.tassel = new THREE.Group());
    tassel.position.set(-0.2, 0, 0);
    tassel.add(P(limb(0.008, 0.024, 0.22, 6), this.look.sash === 0xb5382c ? COLORS.cinnabar : this.look.sash, { outline: 1.0, cast: false }));
    g.add(tassel);
    g.userData.tip = long + 0.02;
    g.userData.base = 0.1;
    return g;
  }

  _spear(length) {
    const P = this._P;
    const g = new THREE.Group();
    const back = length * 0.36; // 后手握在杆的后三分之一处
    const shaft = new THREE.CylinderGeometry(0.019, 0.021, length, 8);
    shaft.rotateZ(Math.PI / 2);
    shaft.translate(length / 2 - back, 0, 0);
    g.add(P(shaft, 0x6b4a2f, { outline: 1.2 }));
    const head = new THREE.ConeGeometry(0.048, 0.32, 4);
    head.rotateZ(-Math.PI / 2);
    head.scale(1, 0.45, 1);
    head.translate(length - back + 0.15, 0, 0);
    g.add(P(head, 0xe6ecec, { outline: 1.2 }));
    const collar = P(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 8), COLORS.gold, { outline: 1.2 });
    collar.rotation.z = Math.PI / 2;
    collar.position.x = length - back - 0.02;
    g.add(collar);
    const tassel = new THREE.ConeGeometry(0.08, 0.2, 9, 1, true);
    tassel.rotateZ(-Math.PI / 2);
    tassel.translate(length - back - 0.13, 0, 0);
    g.add(P(tassel, COLORS.cinnabar, { outline: 1.2, side: THREE.DoubleSide }));
    const butt = P(new THREE.SphereGeometry(0.03, 8, 6), 0x3a2a22, { outline: 1.2 });
    butt.position.x = -back;
    g.add(butt);
    g.userData.tip = length - back + 0.31;
    g.userData.base = length - back - 0.5;
    g.userData.back = back;
    return g;
  }

  /** 搭在弦上的那支箭（颜色可以换）。 */
  _arrow(tone = null) {
    return buildArrow(this._P, tone);
  }

  /** 弓握在左手：箭飞出去的方向是本地 +X，弓臂沿 ±Y，弦在 -X 一侧。 */
  _bow() {
    const P = this._P;
    const g = new THREE.Group();
    const half = 0.68;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.12, -half, 0), new THREE.Vector3(-0.02, -half * 0.82, 0), new THREE.Vector3(0.08, -half * 0.45, 0),
      new THREE.Vector3(0.12, 0, 0),
      new THREE.Vector3(0.08, half * 0.45, 0), new THREE.Vector3(-0.02, half * 0.82, 0), new THREE.Vector3(-0.12, half, 0),
    ]);
    g.add(P(new THREE.TubeGeometry(curve, 24, 0.021, 7), 0x5b3d27, { outline: 1.2 }));
    const grip = P(new THREE.CylinderGeometry(0.03, 0.03, 0.17, 8), COLORS.cinnabar, { outline: 1.2 });
    grip.position.x = 0.12;
    g.add(grip);
    const stringGeo = new THREE.BufferGeometry();
    stringGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    const string = new THREE.Line(stringGeo, new THREE.LineBasicMaterial({ color: 0xfaf5e6 }));
    string.frustumCulled = false;
    g.add(string);
    const arrow = buildArrow(P);
    arrow.visible = false;
    g.add(arrow);
    g.position.x = -0.12; // 手握在弓把上
    g.userData.setPull = (pull, nocked) => {
      const p = stringGeo.attributes.position;
      p.setXYZ(0, -0.12, -half, 0);
      p.setXYZ(1, -0.12 - pull, 0, 0);
      p.setXYZ(2, -0.12, half, 0);
      p.needsUpdate = true;
      arrow.visible = !!nocked;
      arrow.position.set(-0.12 - pull, 0, 0);
    };
    g.userData.setPull(0, false);
    g.userData.tip = 0.75;
    g.userData.base = 0.12;
    return g;
  }

  /**
   * 摆姿势。pose 的各项见 poses.js 的 BASE。dt>0 时顺带更新飘动的部分。
   */
  setPose(p, dt = 0) {
    const j = this.joints;
    this._tailSwing = p.tail ?? null;
    // 整个人：转身、腾空、倒伏
    this.rig.rotation.set(0, 0, 0);
    this.rig.position.set(0, p.rise, 0);
    this.rig.rotation.y = p.spin * DEG;
    if (p.fall) {
      this.rig.rotation.z = p.fall * DEG;
    }
    // 身子（胯）：位置和倾斜
    // 这个角色自己的骨架尺寸。动作是按人的比例写的：腿上的量按腿长比例缩放，手的位置按“相对肩膀”换算（见下）。
    // p.raw：设计稿里的站姿，坐标已经是这个角色自己的，不再换算。
    const D = this.dims;
    const own = D !== RIG;
    const raw = !!p.raw;
    const kLeg = own ? (D.thigh + D.shin) / (RIG.thigh + RIG.shin) : 1;
    const kArm = own ? (D.upper + D.fore) / (RIG.upper + RIG.fore) : 1;
    if (raw) j.body.position.set(p.hips[0], p.hips[1], p.hips[2]);
    else j.body.position.set(p.hips[0] * kLeg, D.hip + p.hips[1] * kLeg, p.hips[2] * kLeg);
    j.body.rotation.set(p.roll * DEG, p.turn * DEG, -p.lean * DEG, 'YXZ');
    j.torso.rotation.set(0, p.twist * DEG, -p.bend * DEG, 'YXZ');
    j.head.rotation.set(0, p.head[0] * DEG, -p.head[1] * DEG, 'YXZ');
    j.body.updateMatrix();
    j.torso.updateMatrix();
    const bodyM = j.body.matrix;
    const torsoM = new THREE.Matrix4().multiplyMatrices(bodyM, j.torso.matrix);
    const bodyInv = new THREE.Matrix4().copy(bodyM).invert();
    const torsoInv = new THREE.Matrix4().copy(torsoM).invert();
    const bodyQ = j.body.quaternion;
    const torsoQ = new THREE.Quaternion().multiplyQuaternions(bodyQ, j.torso.quaternion);
    const torsoQInv = torsoQ.clone().invert();

    // 兵器的朝向（身架坐标）。设计稿的站姿直接给兵器的三根轴（wframe），其余动作给指向和绕轴转多少。
    const wdir = new THREE.Vector3();
    const wq = new THREE.Quaternion();
    if (p.wframe) {
      _m.makeBasis(new THREE.Vector3().fromArray(p.wframe[0]), new THREE.Vector3().fromArray(p.wframe[1]), new THREE.Vector3().fromArray(p.wframe[2]));
      wq.setFromRotationMatrix(_m);
      wdir.fromArray(p.wframe[0]).normalize();
    } else {
      wdir.set(p.wdir[0], p.wdir[1], p.wdir[2]).normalize();
      aimQuat(wdir, p.wroll, wq);
    }
    // 照设计稿做的兵器：握的地方在手心，不在手腕。动作里写的“手的位置”当手心用，手腕的位置倒推回去。
    const held = this.weapon ? this.weapon.userData.hold : null;
    if (held && held.slide) this.weapon.position.x = held.at.x + (raw ? 0 : held.slide);

    // 两只手要到的位置
    const rh = new THREE.Vector3(p.rh[0], p.rh[1], p.rh[2]);
    const lh = new THREE.Vector3(p.lh[0], p.lh[1], p.lh[2]);
    if (own && !raw) {
      // 同一个动作里“人的躯干”在哪：手相对人的肩的位置，按臂长比例搬到这个角色的肩上（方向不变，关节角度就和原动作一样）
      const hb = new THREE.Matrix4().compose(new THREE.Vector3(p.hips[0], RIG.hip + p.hips[1], p.hips[2]), j.body.quaternion, ONE);
      const ht = hb.multiply(new THREE.Matrix4().compose(new THREE.Vector3(0, RIG.waist - RIG.hip, 0), j.torso.quaternion, ONE)).invert();
      for (const [hand, s] of [[rh, 1], [lh, -1]]) {
        hand.applyMatrix4(ht).sub(_v.set(0, RIG.shoulderY, s * RIG.shoulderHalf)).multiplyScalar(kArm);
        hand.add(j[s > 0 ? 'shoulderR' : 'shoulderL'].position).applyMatrix4(torsoM);
      }
    }
    // 蒙皮的角色：握着东西的手，手心要到的位置留着，胳膊直接够到手心（见 arm）。gripR / gripL：右手、左手的；
    // holdR / holdL：这只手是不是握着一根东西（剑柄、枪杆、弓把、弦）——握着的话手要照着那根东西的方向摆
    let gripR = null;
    let gripL = null;
    let holdR = this.style !== 'bow';
    let holdL = this.style !== 'sword';
    let spearGrip = 0;
    if (raw) {
      if (this.style === 'bow') {
        this.weapon.userData.setPull(0, false);
        holdR = false;
      }
      // 蒙皮的角色拿枪、拿弓：设计稿的站姿里手心也要握在兵器上。握点取设计稿里的——手腕的位置加上兵器的握点相对手腕在哪
      //（骨架的尺寸是照另外两张图量的，手腕不一定正好还在画里的位置；让手心对上，手腕跟着挪一点）。
      // 剑（老虎）不走这里：它验收时就是“手腕定在画里的位置、只掰手”，留着不动。
      if (this.palm && held && !p.keepHands && this.style !== 'sword') {
        if (this.style === 'spear') {
          gripR = rh.clone().add(_v.copy(held.at).applyQuaternion(wq));
          spearGrip = lh.clone().add(_v.copy(held.at2).applyQuaternion(wq)).sub(gripR).dot(wdir);
          gripL = gripR.clone().addScaledVector(wdir, spearGrip);
        } else {
          gripL = lh.clone().add(_v.copy(held.at).applyQuaternion(wq));
        }
      }
    } else if (this.style === 'spear') {
      // 前手搭在杆上
      spearGrip = p.grip * Math.min(1.25, kArm);
      lh.copy(rh).addScaledVector(wdir, spearGrip);
      if (this.palm) {
        gripR = rh.clone();
        gripL = lh.clone();
      }
      if (held) {
        rh.sub(_v.copy(held.at).applyQuaternion(wq));
        lh.sub(_v.copy(held.at2).applyQuaternion(wq));
      }
    } else if (this.style === 'bow') {
      // 右手勾弦：弓把后面，拉开多少退多少
      const pull = p.draw * 0.52;
      const brace = held ? held.brace : 0.24;
      holdR = p.draw > 0.02 || !!p.nock;
      if (this.palm) gripL = lh.clone();
      // 蒙皮的角色：右手的手心就握在搭箭的那一点上（弦从手心的空当里过）
      if (holdR && this.palm) gripR = lh.clone().addScaledVector(wdir, -(brace + pull));
      if (holdR) rh.copy(lh).addScaledVector(wdir, -(brace + pull + (held ? 0.07 : 0)));
      if (held) lh.sub(_v.copy(held.at).applyQuaternion(wq));
      this.weapon.userData.setPull(pull, p.nock);
      this._pullAt = holdR ? -(brace + pull) : null;      // 搭箭的那一点在弓的坐标里的 x（没在拉弦是 null）；tools/skin_check.mjs 要看
    } else if (held) {
      if (this.palm) gripR = rh.clone();
      rh.sub(_v.copy(held.at).applyQuaternion(wq));
      // 剑：空着的左手大半留在设计稿里的位置（身侧握拳），只带一点原动作的摆动。
      // 原动作是给人写的（左手捏剑指收到身后），照搬到这种宽肩大袖的身板上，袖子会横着支出去。
      if (this.armRest) lh.lerp(_v.copy(this.armRest.L).applyMatrix4(torsoM), OFF_HAND_REST);
    }

    const arm = (side, target, weaponHere, elbowAt, poleDir = null, grip = null, holds = weaponHere) => {
      const s = side === 'R' ? 1 : -1;
      const origin = j['shoulder' + side].position;
      const P = this.palm ? this.palm[side] : null;       // 这只手握东西时怎么握（空着的手没有）
      // 蒙皮的角色握兵器的那只手（grip：手心要到的位置）。胳膊是三段：上臂、小臂、手（手腕到手心 reach 那么长）。
      // 手握着兵器，所以手的长轴最好垂直于兵器（横握）；手腕能弯的角度有限（WRIST_BEND）。于是：先让小臂直指手心，
      // 再把手从“顺着小臂”往“垂直于兵器”那边掰，掰到手腕的弯度到头为止（手一掰，手腕的位置跟着挪，小臂也跟着转，所以要试几次）。
      // 原来的做法是手跟着兵器转、手腕的位置倒推，小臂和手之间可以成任何角度（一百七十多度都有），对一个连着小臂的手来说那就是手腕折断了。
      if (!P) grip = null;
      const reach = grip ? P.reach : 0;
      const t = (grip ?? target).clone().applyMatrix4(torsoInv);
      // 手肘往哪边拐：设计稿的站姿直接给手肘的位置；空着的手（照设计稿做的角色）用设计稿里的拐法；其余一律朝下偏外
      const pole = elbowAt
        ? new THREE.Vector3(elbowAt[0], elbowAt[1], elbowAt[2]).applyMatrix4(torsoInv).sub(origin)
        : poleDir
          ? poleDir.clone()
          : new THREE.Vector3(-0.35, -1, s * 0.75).applyQuaternion(torsoQInv);
      const q1 = j['shoulder' + side].quaternion;
      const q2 = j['elbow' + side].quaternion;
      solveTwoBone(origin, t, this.dims.upper, this.dims.fore + reach, pole, q1, q2);
      // 手的长轴（上半身的坐标里）。先是顺着小臂；握兵器的手再往“垂直于兵器”那边掰
      const handAxis = new THREE.Vector3(0, -1, 0).applyQuaternion(_q.copy(q1).multiply(q2));
      // 穿过手心的那根东西朝哪（上半身的坐标里）：剑柄、枪杆是兵器的长轴；弓把、弦是弓臂的方向（兵器的 Y 轴）
      const wT = holds && held && P && !p.keepHands ? new THREE.Vector3(this.palm.rodY ? 0 : 1, this.palm.rodY ? 1 : 0, 0).applyQuaternion(_q.copy(torsoQInv).multiply(wq)) : null;
      // 手怎么摆（握兵器的手）：正握（兵器从虎口那头出去）和反握（从小指那头出去）各解一遍，哪个“别扭得少”用哪个。
      const hold = wT ? { q: new THREE.Quaternion(), th: 0, off: 0, cost: 0, hl: null } : null;
      if (wT) {
        const f0 = handAxis.clone();          // 小臂直指手心时的方向
        const q10 = q1.clone();
        const q20 = q2.clone();
        const diag = this.palm.diag;
        // 手一掰、手腕挪了位置再解胳膊的时候，手肘要留在原来那一侧：拿“小臂直指手心”时手肘的方向当参照
        //（还用原来的参照方向的话，手收在肩膀跟前时手肘会跳到另一个平面上去，一点没掰手腕也弯了几十度）
        const pole2 = new THREE.Vector3(0, -this.dims.upper, 0).applyQuaternion(q10);
        const solve = (sign, out) => {
          q1.copy(q10);
          q2.copy(q20);
          handAxis.copy(f0);
          // 手的长轴想去的方向：和兵器成“90° 减手心空当斜的那个角”的方向里，离小臂最近的那个
          const want = f0.clone().addScaledVector(wT, -f0.dot(wT));
          if (want.lengthSq() > 1e-6) {
            want.normalize().multiplyScalar(Math.cos(diag)).addScaledVector(wT, sign * Math.sin(diag));
            const full = f0.angleTo(want);
            const axis = new THREE.Vector3().crossVectors(f0, want);
            if (full > 1e-4 && axis.lengthSq() > 1e-10) {
              axis.normalize();
              const at = (k) => handAxis.copy(f0).applyAxisAngle(axis, full * k);
              if (grip) {
                // 掰多少（0–1）：手腕实际弯了多少 = 手的长轴和（重新解出来的）小臂的夹角，不许超过 WRIST_BEND
                const bend = (k) => {
                  at(k);
                  // 手腕要到的位置胳膊够不着（收得太近或伸得太远）也算“弯过头了”——手往回收在肩膀跟前的时候，手一掰手腕就没处放了
                  const far = _v.copy(t).addScaledVector(handAxis, -reach).distanceTo(origin);
                  if (k > 0 && (far < Math.abs(this.dims.upper - this.dims.fore) + 0.004 || far > this.dims.upper + this.dims.fore - 0.004)) return Infinity;
                  solveTwoBone(origin, _v, this.dims.upper, this.dims.fore, pole2, q1, q2);
                  return _v2.set(0, -1, 0).applyQuaternion(_q.copy(q1).multiply(q2)).angleTo(handAxis);
                };
                let k = 1;
                if (bend(1) > WRIST_BEND) {
                  let lo = 0;
                  let hi = 1;
                  for (let i = 0; i < 7; i++) {
                    k = (lo + hi) / 2;
                    if (bend(k) > WRIST_BEND) hi = k;
                    else lo = k;
                  }
                  k = lo;
                }
                bend(k);                                                    // 最后按定下来的 k 再解一遍，肩和肘就停在这个解上
              } else {
                at(Math.min(1, WRIST_BEND / full));                        // 手腕的位置是定死的（设计稿的站姿）：只掰手
              }
            }
          }
          // 手相对绑定时（长轴顺着小臂、握向是 palm.tip）转了多少；其中绕小臂拧了多少；握向和兵器还差多少
          const toElbow = new THREE.Quaternion().copy(q1).multiply(q2).invert();
          const hl = handAxis.clone().applyQuaternion(toElbow);
          const wl = wT.clone().applyQuaternion(toElbow);
          const g = wl.clone().multiplyScalar(sign).addScaledVector(hl, -sign * wl.dot(hl));
          out.q.identity();
          if (g.lengthSq() > 1e-4) {
            g.normalize();
            out.q.setFromRotationMatrix(_m.makeBasis(hl, g, new THREE.Vector3().crossVectors(hl, g))).multiply(P.bindInv);
          }
          out.th = wrapPi(2 * Math.atan2(out.q.y, out.q.w));
          out.off = Math.abs(Math.asin(Math.max(-1, Math.min(1, sign * wl.dot(hl)))) - diag);
          out.hl = hl;
          // 别扭的程度：小臂拧 90° 算 1，剑柄斜出手心 20° 算 1（有了手指，剑柄斜着穿过去比胳膊多拧一点显眼得多）
          out.cost = Math.abs(out.th) / (Math.PI / 2) + out.off / ((20 * Math.PI) / 180);
        };
        let sign = this._palmFlip[side] ? -1 : 1;
        solve(sign, hold);
        if (hold.cost > 1) {
          const alt = { q: new THREE.Quaternion() };
          solve(-sign, alt);
          if (alt.cost < hold.cost - 0.3) {            // 换一种握法明显好才换（免得两种握法之间来回跳）
            this._palmFlip[side] = !this._palmFlip[side];
            Object.assign(hold, alt);
          } else {
            solve(sign, hold);
          }
        }
      }
      const elbowQ = new THREE.Quaternion().copy(torsoQ).multiply(q1).multiply(q2);
      const inv = elbowQ.clone().invert();
      let palmAt = null;
      // 手的朝向：握兵器的手跟着兵器；照设计稿做的角色，枪的前手也跟着枪杆，空着的手保持它在设计稿里相对小臂的样子
      // p.keepHands（蒙皮角色站直的那个站法）：两只手相对小臂的样子是定好的（handBind），兵器跟着手
      if (p.keepHands && this.handRest) j['hand' + side].quaternion.copy((this.handBind ?? this.handRest)[side]);
      else if (weaponHere || (this.bothHands && this.style === 'spear')) j['hand' + side].quaternion.copy(inv).multiply(wq);
      else if (this.handRest && (!raw || this.handKeep?.includes(side))) j['hand' + side].quaternion.copy(this.handRest[side]);
      else j['hand' + side].quaternion.copy(inv);
      if (this.palm) {
        const hand = j['hand' + side];
        const hl = hold ? hold.hl : _v2.set(0, -1, 0);                             // 手的长轴（小臂的坐标里）
        // hand 这个节点只管带着兵器：兵器的握点要正好落在手心上，朝向还是动作给的那个，所以它自己的位置跟着倒推
        hand.position.set(0, -this.dims.fore, 0);
        if (grip && weaponHere) hand.position.addScaledVector(hl, reach).sub(_v.copy(held.at).applyQuaternion(hand.quaternion));
        else if (p.keepHands && weaponHere && held && this.palm.exact) hand.position.addScaledVector(hl, P.reach).sub(_v.copy(held.at).applyQuaternion(hand.quaternion));
        // 手（palm）相对绑定时转了多少（上面解出来的）；其中绕小臂拧的那部分一段一段分摊在小臂上（fore1–3）
        const qPalm = j['palm' + side].quaternion;
        if (hold) qPalm.copy(hold.q);
        else qPalm.identity();
        const th = hold ? hold.th : 0;
        this._gripOff[side] = hold ? hold.off : 0;                                   // 握向和兵器还差多少（tools/skin_check.mjs 要看）
        this._palmTwist[side] = th;
        const share = this.foreTwist ?? FORE_TWIST;
        for (let k = 1; k <= 3; k++) j['fore' + k + side].quaternion.setFromAxisAngle(UP, th * share[k - 1]);
        // 手腕那一圈：拧到头，弯只弯一半
        j['halfPalm' + side].quaternion.setFromAxisAngle(UP, th).slerp(qPalm, 0.5);
        // 手心实际到了哪（身架坐标）：够不着的时候和要到的位置不一样；枪的前手要照后手实际握住的地方去搭
        if (grip) {
          palmAt = new THREE.Vector3(0, -this.dims.fore, 0).addScaledVector(hl, reach).applyQuaternion(q2).add(_v.set(0, -this.dims.upper, 0)).applyQuaternion(q1).add(origin).applyMatrix4(torsoM);
        }
      }
      // 袖摆往下垂，再被动向带偏
      const hang = new THREE.Vector3(-this._sway.x * 0.9, -1, -this._sway.z * 0.9).normalize();
      const dq = new THREE.Quaternion().setFromUnitVectors(DOWN, hang);
      j['drape' + side].quaternion.copy(inv).multiply(dq);
      return palmAt;
    };
    const lPole = !raw && this.armPole && this.style === 'sword' ? this.armPole.L : null;
    if (this.style === 'bow') {
      // 弓挂在左手上：先摆左手；右手勾弦的那一点跟着左手实际握住的地方走
      const at = arm('L', lh, true, p.lElbow, lPole, gripL, holdL);
      if (at && gripR) gripR.add(at).sub(gripL);
      arm('R', rh, false, p.rElbow, null, gripR, holdR);
    } else {
      const at = arm('R', rh, true, p.rElbow, null, gripR, holdR);
      if (at && gripL) {
        // 枪的前手：搭在后手实际握住的地方往前 spearGrip 处。够不着的时候（人往后仰、枪还往前送着）顺着杆往后手这边挪，
        // 挪到够得着为止——两只拳头不能叠在一起，最近挪到离后手 15 厘米。
        let g = spearGrip;
        const rel = at.clone().sub(_v.copy(j.shoulderL.position).applyMatrix4(torsoM));
        const far = D.upper + D.fore + this.palm.L.reach - 0.012;
        const b = rel.dot(wdir);
        const disc = b * b - (rel.lengthSq() - far * far);
        g = Math.max(Math.min(g, disc > 0 ? -b + Math.sqrt(disc) : -b), Math.min(g, 0.15));
        gripL.copy(at).addScaledVector(wdir, g);
      }
      arm('L', lh, false, p.lElbow, lPole, gripL, holdL);
    }

    // 腿
    const leg = (side, footPos, yaw, kneeAt) => {
      const s = side === 'R' ? 1 : -1;
      const origin = j['hip' + side].position;
      const ankle = raw
        ? new THREE.Vector3(footPos[0], footPos[1], footPos[2])
        : new THREE.Vector3(footPos[0] * kLeg, footPos[1] * kLeg + D.ankle, footPos[2] * kLeg);
      ankle.applyMatrix4(bodyInv);
      const pole = kneeAt
        ? new THREE.Vector3(kneeAt[0], kneeAt[1], kneeAt[2]).applyMatrix4(bodyInv).sub(origin)
        : new THREE.Vector3(1, 0.1, s * 0.3).applyQuaternion(_q.copy(bodyQ).invert());
      const q1 = j['hip' + side].quaternion;
      const q2 = j['knee' + side].quaternion;
      solveTwoBone(origin, ankle, D.thigh, D.shin, pole, q1, q2);
      const kneeQ = new THREE.Quaternion().copy(bodyQ).multiply(q1).multiply(q2);
      const flat = new THREE.Quaternion().setFromAxisAngle(UP, yaw * DEG);
      if (!raw && footPos[1] > 0.02) flat.multiply(_q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.min(0.7, footPos[1] * 2.2)));
      j['foot' + side].quaternion.copy(kneeQ.invert()).multiply(flat);
    };
    leg('R', p.rf, p.rfYaw, p.rKnee);
    leg('L', p.lf, p.lfYaw, p.lKnee);
    // 蒙皮的角色：关节上“转一半”的那些节点，转到绑定时的朝向和现在的朝向正中间
    if (this.halfBind) this.halfJoints.forEach((h, i) => h.node.quaternion.slerpQuaternions(this.halfBind[i], h.of.quaternion, 0.5));

    // 下摆：前片搭在迈出去的那条腿上，后片跟着后腿，步子横着拉开时整个撑宽
    const fwd = (q) => {
      _v.set(0, -1, 0).applyQuaternion(q);
      return Math.atan2(_v.x, -_v.y);
    };
    const aR = fwd(j.hipR.quaternion);
    const aL = fwd(j.hipL.quaternion);
    const sx = this._sway.x;
    j.skirtF.rotation.z = THREE.MathUtils.clamp(Math.max(aR, aL, 0) * 0.92 - Math.max(0, sx) * 0.25, -0.2, 1.25);
    j.skirtB.rotation.z = THREE.MathUtils.clamp(Math.min(aR, aL, 0) * 0.92 - Math.max(0, sx) * 0.5, -1.25, 0.2);
    const dz = Math.abs(p.rf[2] - p.lf[2]);
    j.skirt.scale.set(1, 1, 1 + Math.max(0, dz - 0.3) * 0.8);
    j.skirt.rotation.x = -this._sway.z * 0.25;

    this._dangle(dt);
  }

  /** 发带、腰带、披风、长发、剑穗：跟着身子的动向往后飘，平时有一点风。 */
  _dangle(dt) {
    const j = this.joints;
    const t = performance.now() / 1000 + this.root.id;
    if (dt > 0) {
      const pos = this.root.position;
      if (this._lastPos) {
        // 世界速度换到身架坐标（只取水平）
        const vx = (pos.x - this._lastPos.x) / dt;
        const vz = (pos.z - this._lastPos.z) / dt;
        const yaw = this.root.rotation.y + this.rig.rotation.y;
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        const local = new THREE.Vector3(vx * c - vz * s, 0, vx * s + vz * c).multiplyScalar(0.11);
        local.clampLength(0, 1.1);
        // 弹簧：往目标晃过去，带一点回弹
        const k = 60;
        const d = 9;
        this._swayVel.addScaledVector(_v.copy(local).sub(this._sway), k * dt).multiplyScalar(Math.max(0, 1 - d * dt));
        this._sway.addScaledVector(this._swayVel, dt);
      } else this._lastPos = new THREE.Vector3();
      this._lastPos.copy(pos);
    }
    const sx = this._sway.x;
    const sz = this._sway.z;
    const wind = Math.sin(t * 1.7) * 0.06;
    if (j.ribbon) j.ribbon.rotation.set(sz * 0.6, sz * 0.5, wind * 1.5 - sx * 0.55 + Math.sin(t * 5.3) * Math.abs(sx) * 0.15);
    if (j.sashTails) j.sashTails.rotation.set(-sz * 0.8 + wind * 0.4, 0, -sx * 1.0 + wind);
    if (j.cloak) j.cloak.rotation.set(-sz * 0.4, 0, -Math.max(0, sx) * 0.75 - 0.03 + wind * 0.5);
    if (j.hairBack) j.hairBack.rotation.set(-sz * 0.6, 0, -Math.max(-0.2, sx) * 0.8 + wind * 0.5);
    if (j.tail) {
      j.tail.rotation.set(-sz * 0.5, Math.sin(t * 1.3) * 0.2 + sz * 0.5, -Math.max(-0.4, sx) * 0.55 + wind * 1.5);
      // 这个姿势里尾巴整个甩向哪边（设计稿的站姿：尾巴甩在身侧）：在平时的摆动外面再转一次。[往外翘, 绕竖轴甩, 0]，度；先甩过去再翘
      if (this._tailSwing) j.tail.quaternion.premultiply(_q.setFromEuler(_tailE.set(this._tailSwing[0] * DEG, this._tailSwing[1] * DEG, this._tailSwing[2] * DEG, 'XYZ')));
    }
    if (j.tassel) {
      // 剑穗总往下垂
      this.weapon.getWorldQuaternion(_q).invert();
      const inRoot = new THREE.Quaternion();
      this.root.getWorldQuaternion(inRoot);
      const hang = new THREE.Vector3(-sx * 0.6, -1, -sz * 0.6).normalize().applyQuaternion(inRoot).applyQuaternion(_q);
      j.tassel.quaternion.setFromUnitVectors(DOWN, hang);
    }
  }

  /** 兵器尖端和根部在世界里的位置（画剑光用）。 */
  weaponPoints(tip, base) {
    this.weapon.updateWorldMatrix(true, false);
    tip.copy(this.tipLocal).applyMatrix4(this.weapon.matrixWorld);
    base.copy(this.baseLocal).applyMatrix4(this.weapon.matrixWorld);
  }

  /** 身上某个高度的点在世界里的位置（挨打的火花、伤害数字的落点）。 */
  chestWorld(out) {
    this.joints.torso.updateWorldMatrix(true, false);
    return out.set(0, 0.25, 0).applyMatrix4(this.joints.torso.matrixWorld);
  }
}
