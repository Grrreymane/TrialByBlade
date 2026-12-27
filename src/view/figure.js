// 人物的骨架和姿势。
//
// 人物自己的坐标（下面叫“身架坐标”）：面朝 +X，头顶 +Y，右手边 +Z，脚底在 y=0，身高约 1.75 米。
// 姿势不是一根根骨头去拧，而是说“手在哪、脚在哪、兵器指哪、身子怎么倾”，手臂和腿由两段骨头的反解算出来。
// 这样写一个招式只要摆几个关键的架势，身子一拧手也还握在原处。
import * as THREE from 'three';
import { matte, solid, weld } from './mat.js';
import { RIG } from './poses.js';
import { buildBody, styleOf } from './body.js';

export { RIG };

const ONE = new THREE.Vector3(1, 1, 1);
const DEG = Math.PI / 180;

/** 一支箭，箭头朝本地 +X，原点在箭尾，长约 0.8。 */
export function buildArrow() {
  arrow ??= weld([
    [new THREE.CylinderGeometry(0.01, 0.01, 0.8, 5).rotateZ(-Math.PI / 2).translate(0.4, 0, 0), 0x956f5a, { kind: 'wood' }],
    [new THREE.ConeGeometry(0.026, 0.09, 5).rotateZ(-Math.PI / 2).translate(0.84, 0, 0), 0xd0bcb4, { kind: 'metal' }],
    ...[0, 1].map((s) => [new THREE.BoxGeometry(0.12, s ? 0.05 : 0.004, s ? 0.004 : 0.05).translate(0.07, 0, 0), 0xdbc1ac, { kind: 'cloth' }]),
  ]);
  const g = new THREE.Group();
  g.add(solid(arrow, matte(0xffffff, { vc: true }), { cast: false }));
  return g;
}
let arrow = null; // 形状只有一份，谁用都是它

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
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

// 手腕最多往兵器那边弯多少（弧度）。人的手腕往小指那边能偏三十多度；这里放到五十度——手大（手腕到手心 14 厘米，小臂才 22 厘米），
// 手每转 1° 手腕要弯 1.6°（手一转，手腕的位置跟着挪，小臂往反方向转），三十五度只够手转二十来度，站架里剑柄还斜出手心三十多度。
const WRIST_BEND = (50 * Math.PI) / 180;
const _v2 = new THREE.Vector3();

/** 角度收到 (-π, π] 里。 */
function wrapPi(a) {
  return a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
}

export class Figure {
  /** look: {body: 哪副身子, scale, pal: 换哪些颜色, arms: 换什么兵器, style: 换什么架势}，见 cast.js。 */
  constructor(look) {
    this.look = look;
    this.style = look.style ?? styleOf(look.body);
    this.size = look.scale ?? 1;
    this.root = new THREE.Group();
    this.root.scale.setScalar(this.size);
    this.rig = new THREE.Group();
    this.root.add(this.rig);
    this.joints = {};
    this._mats = new Map();
    this._solid = true;
    // 飘动的东西（下摆、尾巴、红缨）跟着身子的动向晃
    this._sway = new THREE.Vector3();
    this._swayVel = new THREE.Vector3();
    this._lastPos = null;
    buildBody(this);
    this.root.traverse((o) => { if (o.isMesh) o.userData.cast ??= o.castShadow; });
    this.tipLocal = new THREE.Vector3(this.weapon.userData.tip, 0, 0);
    this.baseLocal = new THREE.Vector3(this.weapon.userData.base ?? 0.05, 0, 0);
  }

  /** 挨打时闪一下：0 没有，1 最亮。 */
  setFlash(amount, color = 0xffffff) {
    for (const m of this._mats.values()) {
      const art = m.userData.art;
      if (!art) continue;
      art.uFlash.value.set(color);
      art.uFlashAmt.value = amount;
    }
  }

  /** 倒下以后一块块化掉：a 1 是整个人，0 没了。 */
  setOpacity(a) {
    for (const m of this._mats.values()) {
      const art = m.userData.art;
      if (!art) continue;
      art.uGone.value = 1 - a;
      if (art.thin) m.visible = a > 0.7; // 弓弦太细，到时候直接收掉
    }
    if (a > 0.5 !== this._solid) {
      this._solid = a > 0.5;
      this.root.traverse((o) => { if (o.isMesh) o.castShadow = o.userData.cast !== false && this._solid; });
    }
    this.root.visible = a > 0.01;
  }

  /** 不用了：自己那份骨架、材质、弓弦都放掉。身子的顶点是大家共用的，不动。 */
  dispose() {
    this.root.removeFromParent();
    this.root.traverse((o) => {
      if (o.isSkinnedMesh) o.skeleton.dispose();
      if (o.geometry?.userData.own) o.geometry.dispose();
    });
    for (const m of this._mats.values()) m.dispose();
  }

  _arrow() {
    return buildArrow();
  }

  /**
   * 摆姿势。pose 的各项见 poses.js 的 BASE。dt>0 时顺带更新飘动的部分。
   */
  setPose(p, dt = 0) {
    const j = this.joints;
    // 整个人：转身、腾空、倒伏
    this.rig.rotation.set(0, 0, 0);
    this.rig.position.set(0, p.rise, 0);
    this.rig.rotation.y = p.spin * DEG;
    if (p.fall) {
      this.rig.rotation.z = p.fall * DEG;
    }
    // 身子（胯）：位置和倾斜
    // 这个角色自己的骨架尺寸。动作是按人的比例写的：腿上的量按腿长比例缩放，手的位置按“相对肩膀”换算（见下）。
    // p.raw：站直的那个姿势，坐标已经是这个角色自己的，不再换算。
    const D = this.dims;
    const raw = !!p.raw;
    const kLeg = (D.thigh + D.shin) / (RIG.thigh + RIG.shin);
    const kArm = (D.upper + D.fore) / (RIG.upper + RIG.fore);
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

    // 兵器的朝向（身架坐标）
    const wdir = new THREE.Vector3(p.wdir[0], p.wdir[1], p.wdir[2]).normalize();
    const wq = new THREE.Quaternion();
    aimQuat(wdir, p.wroll, wq);

    // 两只手要到的位置
    const rh = new THREE.Vector3(p.rh[0], p.rh[1], p.rh[2]);
    const lh = new THREE.Vector3(p.lh[0], p.lh[1], p.lh[2]);
    if (!raw) {
      // 同一个动作里“人的躯干”在哪：手相对人的肩的位置，按臂长比例搬到这个角色的肩上（方向不变，关节角度就和原动作一样）
      const hb = new THREE.Matrix4().compose(new THREE.Vector3(p.hips[0], RIG.hip + p.hips[1], p.hips[2]), j.body.quaternion, ONE);
      const ht = hb.multiply(new THREE.Matrix4().compose(new THREE.Vector3(0, RIG.waist - RIG.hip, 0), j.torso.quaternion, ONE)).invert();
      for (const [hand, s] of [[rh, 1], [lh, -1]]) {
        hand.applyMatrix4(ht).sub(_v.set(0, RIG.shoulderY, s * RIG.shoulderHalf)).multiplyScalar(kArm);
        hand.add(j[s > 0 ? 'shoulderR' : 'shoulderL'].position).applyMatrix4(torsoM);
      }
    }
    // 握着东西的手：手心要到的位置（动作里写的“手的位置”当手心用），胳膊直接够到手心（见 arm）。gripR / gripL：右手、左手的；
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
    } else if (this.style === 'spear') {
      // 前手搭在杆上
      spearGrip = p.grip * Math.min(1.25, kArm);
      lh.copy(rh).addScaledVector(wdir, spearGrip);
      gripR = rh.clone();
      gripL = lh.clone();
    } else if (this.style === 'bow') {
      // 右手勾弦：弓把后面，拉开多少退多少；手心就握在搭箭的那一点上（弦从手心的空当里过）
      const pull = p.draw * 0.52;
      const back = this.weapon.userData.brace + pull;
      holdR = p.draw > 0.02 || !!p.nock;
      gripL = lh.clone();
      if (holdR) {
        gripR = lh.clone().addScaledVector(wdir, -back);
        rh.copy(lh).addScaledVector(wdir, -(back + 0.07));
      }
      this.weapon.userData.setPull(pull, p.nock);
    } else {
      gripR = rh.clone();
      // 空着的左手大半留在身侧握拳的地方，只带一点原动作的摆动：
      // 原动作是给人写的（左手捏剑指收到身后），照搬到这种宽肩大袖的身板上，袖子会横着支出去。
      lh.lerp(_v.copy(this.armRest.L).applyMatrix4(torsoM), this.armRest.keep);
    }

    const arm = (side, target, weaponHere, elbowAt, poleDir = null, grip = null, holds = weaponHere) => {
      const s = side === 'R' ? 1 : -1;
      const origin = j['shoulder' + side].position;
      const P = this.palm[side];       // 这只手握东西时怎么握（空着的手没有）
      // 握兵器的那只手（grip：手心要到的位置）。胳膊是三段：上臂、小臂、手（手腕到手心 reach 那么长）。
      // 手握着兵器，所以手的长轴最好垂直于兵器（横握）；手腕能弯的角度有限（WRIST_BEND）。于是：先让小臂直指手心，
      // 再把手从“顺着小臂”往“垂直于兵器”那边掰，掰到手腕的弯度到头为止（手一掰，手腕的位置跟着挪，小臂也跟着转，所以要试几次）。
      if (!P) grip = null;
      const reach = grip ? P.reach : 0;
      const t = (grip ?? target).clone().applyMatrix4(torsoInv);
      // 手肘往哪边拐：站直的姿势直接给手肘的位置；空着的手有自己的拐法；其余一律朝下偏外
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
      const wT = holds && P && !p.keepHands ? new THREE.Vector3(this.palm.rodY ? 0 : 1, this.palm.rodY ? 1 : 0, 0).applyQuaternion(_q.copy(torsoQInv).multiply(wq)) : null;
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
                at(Math.min(1, WRIST_BEND / full));                        // 手腕的位置是定死的：只掰手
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
      // hand 这个节点只管带着兵器：朝向跟着兵器（枪的前手也跟着枪杆），兵器的握点正好落在手心上，它自己的位置跟着倒推
      // p.keepHands（站直的那个姿势）：手相对小臂的样子是定好的（handBind），兵器跟着手
      const hand = j['hand' + side];
      if (p.keepHands) hand.quaternion.copy(this.handBind[side]);
      else if (weaponHere || (this.bothHands && this.style === 'spear')) hand.quaternion.copy(inv).multiply(wq);
      else hand.quaternion.identity();
      const hl = hold ? hold.hl : _v2.set(0, -1, 0);                             // 手的长轴（小臂的坐标里）
      hand.position.set(0, -this.dims.fore, 0);
      if (weaponHere && (grip || p.keepHands)) hand.position.addScaledVector(hl, P.reach);
      // 手（palm）相对绑定时转了多少（上面解出来的）；其中绕小臂拧的那部分一段一段分摊在小臂上（fore1–3）
      const qPalm = j['palm' + side].quaternion;
      if (hold) qPalm.copy(hold.q);
      else qPalm.identity();
      const th = hold ? hold.th : 0;
      this._palmTwist[side] = th;
      for (let k = 1; k <= 3; k++) j['fore' + k + side].quaternion.setFromAxisAngle(UP, th * this.foreTwist[k - 1]);
      // 手腕那一圈：拧到头，弯只弯一半
      j['halfPalm' + side].quaternion.setFromAxisAngle(UP, th).slerp(qPalm, 0.5);
      // 手心实际到了哪（身架坐标）：够不着的时候和要到的位置不一样；枪的前手要照后手实际握住的地方去搭
      return grip ? new THREE.Vector3(0, -this.dims.fore, 0).addScaledVector(hl, reach).applyQuaternion(q2).add(_v.set(0, -this.dims.upper, 0)).applyQuaternion(q1).add(origin).applyMatrix4(torsoM) : null;
    };
    const lPole = !raw && this.style === 'sword' ? this.armPole.L : null;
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
    // 关节上“转一半”的那些节点，转到绑定时的朝向和现在的朝向正中间
    if (this.halfBind) this.halfJoints.forEach((h, i) => h.node.quaternion.slerpQuaternions(this.halfBind[i], h.of.quaternion, 0.5));

    const sx = this._sway.x;
    // 衣摆：每一片跟着自己那条腿走，前片只往前掀、后片只往后掀，腿往外迈时一起往外撑
    if (j.skFR) for (const [side, s] of [['R', 1], ['L', -1]]) {
      _v.set(0, -1, 0).applyQuaternion(j['hip' + side].quaternion);
      const f = Math.atan2(_v.x, -_v.y), o = Math.atan2(_v.z, -_v.y) * s;
      const out = -s * Math.max(0, o - 0.12) * 0.75 - this._sway.z * 0.2;
      j['skF' + side].rotation.set(out, 0, THREE.MathUtils.clamp(Math.max(f, 0) * 0.9 - Math.max(0, sx) * 0.2, -0.1, 1.3));
      j['skB' + side].rotation.set(out, 0, THREE.MathUtils.clamp(Math.min(f, 0) * 0.9 - Math.max(0, sx) * 0.55, -1.3, 0.1));
    }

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
    if (j.cloak) j.cloak.rotation.set(-sz * 0.4, 0, -Math.max(0, sx) * 0.75 - 0.03 + wind * 0.5);
    j.tail.rotation.set(-sz * 0.5, Math.sin(t * 1.3) * 0.2 + sz * 0.5, -Math.max(-0.4, sx) * 0.55 + wind * 1.5);
    if (j.tail2) {
      // 尾巴的后两节：慢一拍，越往尖上摆得越大
      j.tail2.rotation.set(0, Math.sin(t * 1.3 - 0.8) * 0.16 + sz * 0.3, wind * 1.2 - Math.max(-0.4, sx) * 0.3);
      j.tail3.rotation.set(0, Math.sin(t * 1.3 - 1.7) * 0.22 + sz * 0.3, wind * 1.6 + Math.sin(t * 0.9) * 0.08 - Math.max(-0.4, sx) * 0.2);
    }
    if (j.sashEnds) j.sashEnds.rotation.set(-sz * 0.7 + wind * 0.3, 0, -sx * 0.7 + wind * 0.8 + Math.max(0, (j.skFL?.rotation.z ?? 0)) * 0.8);
    if (j.earR) {
      // 耳朵隔一阵抖一下
      const e = Math.max(0, Math.sin(t * 0.83) - 0.985) * 60 * Math.sin(t * 38);
      j.earR.rotation.set(e * 0.35, 0, 0);
      j.earL.rotation.set(Math.max(0, Math.sin(t * 0.71 + 2) - 0.985) * 21 * Math.sin(t * 38), 0, 0);
    }
    if (j.blink) j.blink.scale.y = Math.max(0.08, 1 - 14 * Math.max(0, Math.sin(t * 1.17 + Math.sin(t * 0.37) * 2) - 0.93));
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
