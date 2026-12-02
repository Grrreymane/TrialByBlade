// 兽人造型（按用户给的角色设计稿做）：白虎持剑、灰狼持枪、赤狐持弓。
//
// 第一版是拿圆柱、圆锥拼的，和设计稿差得远。这一版照设计稿的轮廓“放样”：
// 身体、四肢、头都是一圈一圈的截面连起来的面，每个物种有自己的体型表（SHAPES），
// 颜色按面涂（条纹、浅色的下颌、缠腿都是换一圈颜色），柔和的平涂着色，不勾墨线。
// 骨架和动作仍与古装人物共用（figure.js 的 setPose）。
import * as THREE from 'three';
import { RIG } from './poses.js';
import { paperFade } from './toon.js';
import { hasArt, buildArtBeast } from './beast_art.js';

/** 设计稿上的三个角色，以及给对手用的另一套毛色和衣服（同一种兵器的对手不能和玩家长得一样）。 */
export const BEASTS = {
  // 设计稿上的三个角色（第四版：整个人从设计稿立起来，三人按设计稿里的相对个头，不再各自缩放）
  B_TIGER: { beast: 'tiger', scale: 1.0, fur: 0xe9e2d4, fur2: 0xf6f1e6, stripe: 0x47434a, top: 0x393d68, lapel: 0xddd3bd, sash: 0xa23d38, pants: 0x2f4f4b, wrap: 0xddd3bd, eye: 0xd9a038 },
  B_WOLF: { beast: 'wolf', scale: 1.0, fur: 0x7b7b85, fur2: 0xd9d3c8, stripe: 0x55555f, top: 0xa64d3c, lapel: 0xddd3bd, under: 0xddd3bd, sash: 0x2e2c30, pants: 0x3a3638, wrap: 0xddd3bd, eye: 0xd9a038 },
  B_FOX: { beast: 'fox', scale: 1.0, fur: 0xd66b3a, fur2: 0xf5ebdc, stripe: 0x4a2d22, top: 0x70844f, lapel: 0xddd3bd, sash: 0x6d4832, pants: 0x4c3a31, wrap: 0x5c4236, bracer: 0x5c4236, eye: 0xd9a038 },
  // 对手：同一个造型换一套颜色（art：先去掉多少彩度，再整体乘上什么颜色）。这是我加的，设计稿里没有。
  B_TIGER_E: { beast: 'tiger', scale: 0.97, art: { tint: 0xf4bd78 }, fur: 0xdc9144, fur2: 0xf5ebdc, stripe: 0x3a2c27, top: 0x5e5e66, lapel: 0xcbc4b3, sash: 0x2e2c30, pants: 0x3f3b47, wrap: 0xcbc4b3, eye: 0xead480 },
  B_WOLF_E: { beast: 'wolf', scale: 0.97, art: { tint: 0xd9b48f }, fur: 0x5f4e43, fur2: 0xc0af97, stripe: 0x3c312a, top: 0x586c42, lapel: 0xcbc4b3, under: 0xcbc4b3, sash: 0x2e2c30, pants: 0x35322e, wrap: 0xcbc4b3, eye: 0xead480 },
  B_FOX_E: { beast: 'fox', scale: 0.97, art: { sat: 0.22, tint: [1.06, 1.08, 1.16] }, fur: 0x9fa0aa, fur2: 0xf2f2f2, stripe: 0x2e2e35, top: 0x605b7a, lapel: 0xcbc4b3, sash: 0x3b3440, pants: 0x35323d, wrap: 0x3b3440, bracer: 0x3b3440, eye: 0xead480 },
};

/** 谁穿哪一身：按兵器分物种；玩家用设计稿的原样，对手用另一套配色，掌门个头更大、系金腰带。 */
export function beastLookFor(template, weapon) {
  const sp = weapon === 'W_SPEAR' ? 'WOLF' : weapon === 'W_BOW' ? 'FOX' : 'TIGER';
  if (template === 'PLAYER') return BEASTS['B_' + sp];
  const base = BEASTS[`B_${sp}_E`];
  if (template.startsWith('M_')) return { ...base, scale: 1.1, art: { ...base.art, sat: (base.art.sat ?? 1) * 0.92 }, sash: 0xb07c1e, lapel: 0xe9d9a8, top: { TIGER: 0xe4e2da, WOLF: 0x7a2f2a, FOX: 0x4a4668 }[sp] };
  // 老练的小兵（偶尔会抢位）：和同兵器的门徒同一个造型，换一身深色，一眼分得出来
  if (template === 'E_SWORD_V') return { ...base, art: { sat: 0.75, tint: 0xd98f74 }, top: 0x6a4458, pants: 0x2f2a33, fur: 0xc77a4a, stripe: 0x33241f };
  if (template === 'E_SPEAR_V') return { ...base, art: { sat: 0.5, tint: 0xa9b6cc }, top: 0x4a5a70, pants: 0x2a2f38, fur: 0x6a6f7c, stripe: 0x30343c };
  if (template === 'E_GUARD') return { ...base, art: { sat: 0.45, tint: 0xd6d6e2 }, top: 0x3a3d4c, pants: 0x27272e, fur: 0xbdb7aa, stripe: 0x3a3a40 };
  return base;
}

/**
 * 三个物种的体型。躯干、袖子、裤腿都是 [高度, 前后半径, 左右半径, 前后偏移] 一圈圈的截面（四肢省略成 [高度, 半径]）。
 * 头是沿着“从后脑到鼻尖”方向的截面：[x, 中心高, 上半高, 下半高, 半宽]。
 */
const SHAPES = {
  tiger: {
    dims: { upper: 0.3, fore: 0.29 }, shoulder: [0.385, 0.33], hipZ: 0.145, headAt: [0.0, 0.5], headScale: 0.98,
    torso: [[-0.1, 0.19, 0.25, 0], [0.04, 0.2, 0.26, 0], [0.18, 0.24, 0.315, 0.01], [0.32, 0.265, 0.365, 0.02], [0.43, 0.24, 0.36, 0.01], [0.51, 0.17, 0.22, -0.01], [0.58, 0.13, 0.165, -0.01]],
    sash: [0.215, 0.275], hem: [0.36, 0.92, [0.2, 0.26], [0.26, 0.32]], lapelW: 0.095, sashTails: [0.56, 0.4],
    sleeveU: [[0.07, 0.11], [0.0, 0.16], [-0.14, 0.17], [-0.3, 0.18]], sleeveF: [[0.0, 0.18], [-0.11, 0.19]],
    armU: null, armF: [[-0.02, 0.112], [-0.1, 0.118], [-0.29, 0.092]], stripesF: [-0.13, -0.19, -0.245], hand: 0.105,
    thigh: [[0.05, 0.17], [-0.12, 0.2], [-0.3, 0.215], [-0.42, 0.205]], knee: [[0.0, 0.205], [-0.1, 0.2], [-0.2, 0.155], [-0.245, 0.105]], shin: [0.095, 0.082], shinStripe: true, paw: 1.0,
    head: [[-0.2, 0.2, 0.1, 0.1, 0.12], [-0.12, 0.22, 0.19, 0.17, 0.21], [0.0, 0.22, 0.22, 0.2, 0.265], [0.1, 0.21, 0.2, 0.19, 0.25], [0.17, 0.17, 0.125, 0.13, 0.155], [0.275, 0.15, 0.085, 0.09, 0.115]],
    muzzleFrom: 4,
  },
  wolf: {
    dims: { upper: 0.29, fore: 0.28 }, shoulder: [0.42, 0.275], hipZ: 0.12, headAt: [0.0, 0.6], headScale: 1.02,
    torso: [[-0.1, 0.165, 0.2, 0], [0.04, 0.17, 0.205, 0], [0.2, 0.2, 0.26, 0.01], [0.33, 0.215, 0.295, 0.015], [0.43, 0.2, 0.29, 0.005], [0.52, 0.14, 0.18, -0.01], [0.62, 0.115, 0.13, 0.0]],
    sash: [0.182, 0.218], hem: [0.52, 0.56, [0.165, 0.2], [0.2, 0.235]], lapelW: 0.052, sashTails: [0.24, 0.18],
    sleeveU: [[0.06, 0.09], [0.0, 0.128], [-0.13, 0.135]], sleeveF: null,
    armU: [[-0.1, 0.098], [-0.2, 0.1], [-0.29, 0.086]], armF: [[0.0, 0.088], [-0.08, 0.098], [-0.28, 0.072]], stripesF: [], hand: 0.086,
    thigh: [[0.05, 0.14], [-0.14, 0.17], [-0.42, 0.178]], knee: [[0.0, 0.178], [-0.12, 0.172], [-0.22, 0.125], [-0.265, 0.086]], shin: [0.078, 0.07], paw: 0.86,
    head: [[-0.17, 0.2, 0.09, 0.09, 0.1], [-0.08, 0.21, 0.16, 0.14, 0.16], [0.02, 0.2, 0.165, 0.14, 0.178], [0.1, 0.17, 0.12, 0.11, 0.122], [0.24, 0.145, 0.07, 0.066, 0.07], [0.37, 0.13, 0.046, 0.046, 0.046]],
    muzzleFrom: 9, lowerFrom: 2,
  },
  fox: {
    dims: {}, shoulder: [0.41, 0.228], hipZ: 0.105, headAt: [0.0, 0.565], headScale: 0.98,
    torso: [[-0.1, 0.145, 0.175, 0], [0.04, 0.15, 0.18, 0], [0.2, 0.172, 0.222, 0.01], [0.33, 0.182, 0.248, 0.012], [0.42, 0.17, 0.242, 0.004], [0.5, 0.12, 0.155, -0.01], [0.59, 0.095, 0.11, 0.0]],
    sash: [0.16, 0.193], hem: [0.28, 0.9, [0.148, 0.178], [0.185, 0.215]], lapelW: 0.06, sashTails: [],
    sleeveU: [[0.05, 0.078], [0.0, 0.107], [-0.17, 0.118]], sleeveF: null,
    armU: [[-0.14, 0.076], [-0.27, 0.068]], armF: [[0.0, 0.07], [-0.04, 0.074], [-0.27, 0.058]], bracer: [[-0.03, 0.084], [-0.2, 0.072]], stripesF: [], hand: 0.07,
    thigh: [[0.05, 0.125], [-0.14, 0.152], [-0.42, 0.152]], knee: [[0.0, 0.152], [-0.14, 0.142], [-0.22, 0.102], [-0.26, 0.076]], shin: [0.07, 0.062], paw: 0.74,
    head: [[-0.15, 0.19, 0.08, 0.08, 0.09], [-0.07, 0.2, 0.145, 0.125, 0.15], [0.02, 0.19, 0.15, 0.125, 0.172], [0.09, 0.16, 0.105, 0.095, 0.115], [0.22, 0.135, 0.056, 0.055, 0.056], [0.335, 0.124, 0.032, 0.035, 0.034]],
    muzzleFrom: 9, lowerFrom: 1,
  },
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** 攒三角面：位置加每个面的颜色，最后一次生成几何体（平涂：每个面自己的法线）。 */
class Mesher {
  constructor() {
    this.pos = [];
    this.col = [];
    this._c = new THREE.Color();
  }

  tri(a, b, c, color, inside = null) {
    if (inside) {
      // 让面朝外：法线要背离 inside 这个点
      const n = V(0, 0, 0).crossVectors(b.clone().sub(a), c.clone().sub(a));
      const m = a.clone().add(b).add(c).multiplyScalar(1 / 3).sub(inside);
      if (n.dot(m) < 0) [b, c] = [c, b];
    }
    this._c.set(color);
    for (const p of [a, b, c]) {
      this.pos.push(p.x, p.y, p.z);
      this.col.push(this._c.r, this._c.g, this._c.b);
    }
  }

  /** 把一串截面连成面。colors[i] 是第 i 圈和第 i+1 圈之间那一段的颜色，可以是函数 (k, n) => 颜色。 */
  bands(loops, colors, capA = false, capB = false) {
    const n = loops[0].length;
    const mid = (pts) => pts.reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / pts.length);
    const pick = (i, k) => {
      const c = Array.isArray(colors) ? colors[Math.min(i, colors.length - 1)] : colors;
      return typeof c === 'function' ? c(k, n) : c;
    };
    for (let i = 0; i < loops.length - 1; i++) {
      const A = loops[i];
      const B = loops[i + 1];
      const c = mid(A.concat(B));
      for (let k = 0; k < n; k++) {
        const k2 = (k + 1) % n;
        const col = pick(i, k);
        if ((i + k) % 2) {
          this.tri(A[k], B[k], B[k2], col, c);
          this.tri(A[k], B[k2], A[k2], col, c);
        } else {
          this.tri(A[k], B[k], A[k2], col, c);
          this.tri(A[k2], B[k], B[k2], col, c);
        }
      }
    }
    const cap = (loop, inner, i) => {
      const c = mid(loop);
      const inside = mid(inner);
      for (let k = 0; k < n; k++) this.tri(c, loop[k], loop[(k + 1) % n], pick(i, k), inside);
    };
    if (capA) cap(loops[0], loops[1], 0);
    if (capB) cap(loops[loops.length - 1], loops[loops.length - 2], loops.length - 2);
    return this;
  }

  /** 两点之间的一根方条（领子、条纹、背带）。n 是它贴着的那个面朝外的方向。 */
  beam(p0, p1, w, t, color, n) {
    const dir = p1.clone().sub(p0).normalize();
    const side = V(0, 0, 0).crossVectors(dir, n).normalize().multiplyScalar(w / 2);
    const up = V(0, 0, 0).crossVectors(side, dir).normalize().multiplyScalar(t / 2);
    const ring = (p) => [p.clone().add(side).add(up), p.clone().sub(side).add(up), p.clone().sub(side).sub(up), p.clone().add(side).sub(up)];
    return this.bands([ring(p0), ring(p1)], color, true, true);
  }

  /** 贴着曲面走的一条带子（领子、背带）：samples 是 [{p, n}]，p 在表面上，n 是那里朝外的方向。 */
  ribbon(samples, w, t, color) {
    const loops = samples.map((sm, i) => {
      const a = samples[Math.max(0, i - 1)].p;
      const b = samples[Math.min(samples.length - 1, i + 1)].p;
      const dir = b.clone().sub(a).normalize();
      const side = V(0, 0, 0).crossVectors(dir, sm.n).normalize().multiplyScalar(w / 2);
      const up = sm.n.clone().multiplyScalar(t);
      const down = sm.n.clone().multiplyScalar(-0.03);
      return [sm.p.clone().add(side).add(up), sm.p.clone().sub(side).add(up), sm.p.clone().sub(side).add(down), sm.p.clone().add(side).add(down)];
    });
    return this.bands(loops, color, true, true);
  }

  /** 画在表面上的一道（条纹、嘴线、眼线）：平的，只比表面高一点点。samples 是 [{p, n}]。 */
  decal(samples, w, color) {
    const edge = samples.map((sm, i) => {
      const a = samples[Math.max(0, i - 1)].p;
      const b = samples[Math.min(samples.length - 1, i + 1)].p;
      const side = V(0, 0, 0).crossVectors(b.clone().sub(a).normalize(), sm.n).normalize().multiplyScalar((w / 2) * (i === 0 || i === samples.length - 1 ? 0.55 : 1));
      return [sm.p.clone().add(side), sm.p.clone().sub(side)];
    });
    for (let i = 0; i < edge.length - 1; i++) {
      this.tri(edge[i][0], edge[i][1], edge[i + 1][1], color);
      this.tri(edge[i][0], edge[i + 1][1], edge[i + 1][0], color);
    }
    return this;
  }

  strip(points, w, t, color, n) {
    for (let i = 0; i < points.length - 1; i++) this.beam(points[i], points[i + 1], w, t, color, n);
    return this;
  }

  /** 一根尖刺（耳朵、腮毛、鬃毛）：base 是底面中心，tip 是尖。flat 把底面压扁成椭圆。 */
  spike(base, tip, r, color, sides = 4, flat = 1, tipColor = null, split = 0.6) {
    const axis = tip.clone().sub(base);
    const ref = Math.abs(axis.clone().normalize().y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0);
    const u = V(0, 0, 0).crossVectors(axis, ref).normalize();
    const v = V(0, 0, 0).crossVectors(axis, u).normalize();
    const ring = (at, rr) => Array.from({ length: sides }, (_, k) => {
      const a = (k / sides) * Math.PI * 2 + Math.PI / sides;
      return at.clone().addScaledVector(u, Math.cos(a) * rr).addScaledVector(v, Math.sin(a) * rr * flat);
    });
    const loops = [ring(base, r)];
    if (tipColor !== null) loops.push(ring(base.clone().addScaledVector(axis, split), r * (1 - split)));
    loops.push(ring(tip, 0.001));
    return this.bands(loops, tipColor !== null ? [color, tipColor] : color, true, false);
  }

  /** 沿一条在 XY 平面里弯的路径放样（尾巴）。 */
  tube(points, radii, colors, sides = 6) {
    const loops = points.map((p, i) => {
      const a = points[Math.max(0, i - 1)];
      const b = points[Math.min(points.length - 1, i + 1)];
      const t = b.clone().sub(a).normalize();
      const nrm = V(-t.y, t.x, 0);
      return Array.from({ length: sides }, (_, k) => {
        const ang = (k / sides) * Math.PI * 2;
        return p.clone().addScaledVector(nrm, Math.cos(ang) * radii[i]).add(V(0, 0, Math.sin(ang) * radii[i]));
      });
    });
    return this.bands(loops, colors, true, true);
  }

  box(center, size, color, rot = null) {
    const g = new THREE.BoxGeometry(size[0], size[1], size[2]).toNonIndexed();
    if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])));
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i += 3) this.tri(V(p.getX(i), p.getY(i), p.getZ(i)).add(center), V(p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)).add(center), V(p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)).add(center), color);
    return this;
  }

  mesh(material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, material);
    m.castShadow = true;
    return m;
  }
}

/** 竖着的一圈（四肢、躯干）：高度 y，前后半径 rx，左右半径 rz。sq 越大越方。 */
function ringY(y, rx, rz = rx, cx = 0, cz = 0, n = 8, sq = 0.18) {
  const e = 1 - sq;
  return Array.from({ length: n }, (_, k) => {
    const a = (k / n) * Math.PI * 2 + Math.PI / n;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return V(cx + Math.sign(c) * Math.abs(c) ** e * rx, y, cz + Math.sign(s) * Math.abs(s) ** e * rz);
  });
}

/** 朝前的一圈（头、脚）：位置 x，中心高 cy，上半高 ht，下半高 hb，半宽 w。 */
function ringX(x, cy, ht, hb, w, n = 8, sq = 0.2) {
  const e = 1 - sq;
  return Array.from({ length: n }, (_, k) => {
    const a = (k / n) * Math.PI * 2 + Math.PI / n;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return V(x, cy + Math.sign(s) * Math.abs(s) ** e * (s >= 0 ? ht : hb), Math.sign(c) * Math.abs(c) ** e * w);
  });
}

const rings = (rows, n, sq) => rows.map((r) => ringY(r[0], r[1], r[2] ?? r[1], r[3] ?? 0, 0, n, sq));

/**
 * 三张脸。每张脸是一层层水平的截面（从下巴到头顶），每层从脸的正中绕到后脑正中，只写右半边，左半边镜像。
 * 每个点是 [前后 x, 左右 z, 高度微调]。第 0 列是脸的中线，第 2~3 列之间是眼睛，最后一列是后脑中线。
 * 这样眉骨、鼻梁、吻部、腮帮都是真的面，而不是在一个圆头上贴零件。
 */
const HEADS = {
  // 虎：宽脸。鼻梁宽，眼睛紧贴鼻梁两侧；方方的吻部从两腮中间顶出来，鼻头在吻部上沿；两腮比头顶宽
  tiger: {
    ys: [0, 0.045, 0.09, 0.125, 0.145, 0.19, 0.235, 0.28, 0.312, 0.385, 0.445, 0.478],
    eyeBand: 6,
    rows: [
      [[0.19, 0], [0.188, 0.04], [0.17, 0.075], [0.1, 0.1], [0.04, 0.17], [-0.03, 0.19], [-0.12, 0.13], [-0.16, 0]],
      [[0.255, 0], [0.252, 0.045], [0.228, 0.085], [0.125, 0.115], [0.06, 0.235], [-0.03, 0.262], [-0.14, 0.165], [-0.19, 0]],
      [[0.275, 0], [0.278, 0.052], [0.25, 0.102], [0.13, 0.128], [0.065, 0.27], [-0.03, 0.298], [-0.15, 0.175], [-0.2, 0]],
      [[0.3, 0], [0.3, 0.056], [0.262, 0.108], [0.135, 0.132], [0.07, 0.285], [-0.03, 0.312], [-0.155, 0.18], [-0.205, 0]],
      [[0.312, 0], [0.305, 0.036], [0.26, 0.104], [0.14, 0.132], [0.072, 0.282], [-0.03, 0.308], [-0.158, 0.18], [-0.208, 0]],
      [[0.298, 0], [0.29, 0.06], [0.23, 0.092], [0.148, 0.135], [0.075, 0.262], [-0.03, 0.285], [-0.16, 0.18], [-0.212, 0]],
      [[0.262, 0], [0.255, 0.048], [0.21, 0.058, -0.012], [0.165, 0.148, 0.012], [0.08, 0.235], [-0.03, 0.258], [-0.16, 0.182], [-0.215, 0]],
      [[0.24, 0], [0.236, 0.046], [0.208, 0.058, -0.014], [0.168, 0.15, 0.02], [0.08, 0.232], [-0.03, 0.252], [-0.16, 0.184], [-0.215, 0]],
      [[0.246, 0, -0.012], [0.254, 0.046, -0.016], [0.25, 0.07, -0.012], [0.198, 0.158, 0.024], [0.088, 0.232], [-0.03, 0.25], [-0.16, 0.184], [-0.215, 0]],
      [[0.215, 0], [0.212, 0.05], [0.2, 0.1], [0.15, 0.172], [0.065, 0.222], [-0.035, 0.235], [-0.155, 0.175], [-0.205, 0]],
      [[0.135, 0], [0.132, 0.05], [0.122, 0.1], [0.085, 0.155], [0.02, 0.19], [-0.05, 0.195], [-0.135, 0.14], [-0.18, 0]],
      [[0.04, 0], [0.04, 0.04], [0.03, 0.075], [0.01, 0.105], [-0.02, 0.12], [-0.055, 0.12], [-0.1, 0.085], [-0.125, 0]],
    ],
  },
  // 狼：楔形的长吻。上沿从鼻头斜着升到两眼之间，下颌从下巴尖斜着收回喉咙，所以鼻尖是小的
  wolf: {
    ys: [0.03, 0.075, 0.105, 0.135, 0.16, 0.2, 0.235, 0.268, 0.293, 0.335, 0.36],
    eyeBand: 6,
    rows: [
      [[0.12, 0], [0.115, 0.03], [0.1, 0.05], [0.06, 0.085], [0.01, 0.105], [-0.04, 0.11], [-0.1, 0.08], [-0.13, 0]],
      [[0.28, 0], [0.275, 0.026], [0.25, 0.04], [0.1, 0.105], [0.04, 0.14], [-0.03, 0.145], [-0.12, 0.1], [-0.16, 0]],
      [[0.335, 0], [0.33, 0.03], [0.3, 0.046], [0.115, 0.12], [0.05, 0.155], [-0.03, 0.16], [-0.13, 0.11], [-0.175, 0]],
      [[0.355, 0], [0.35, 0.03], [0.315, 0.046], [0.125, 0.125], [0.055, 0.162], [-0.03, 0.168], [-0.135, 0.12], [-0.185, 0]],
      [[0.345, 0], [0.34, 0.026], [0.305, 0.04], [0.13, 0.12], [0.058, 0.163], [-0.03, 0.17], [-0.138, 0.123], [-0.188, 0]],
      [[0.235, 0], [0.233, 0.03], [0.22, 0.05], [0.132, 0.112], [0.06, 0.163], [-0.03, 0.172], [-0.14, 0.125], [-0.19, 0]],
      [[0.158, 0], [0.156, 0.028], [0.15, 0.048, -0.01], [0.122, 0.115, 0.012], [0.06, 0.16], [-0.03, 0.174], [-0.14, 0.128], [-0.19, 0]],
      [[0.148, 0], [0.146, 0.028], [0.142, 0.05, -0.01], [0.116, 0.117, 0.018], [0.055, 0.157], [-0.03, 0.172], [-0.14, 0.126], [-0.19, 0]],
      [[0.154, 0, -0.006], [0.158, 0.03, -0.01], [0.158, 0.058, -0.006], [0.13, 0.122, 0.022], [0.055, 0.154], [-0.03, 0.167], [-0.135, 0.122], [-0.185, 0]],
      [[0.09, 0], [0.088, 0.035], [0.08, 0.065], [0.055, 0.1], [0.01, 0.125], [-0.04, 0.13], [-0.11, 0.095], [-0.15, 0]],
      [[0.02, 0], [0.02, 0.02], [0.015, 0.04], [0, 0.06], [-0.02, 0.07], [-0.045, 0.07], [-0.08, 0.05], [-0.1, 0]],
    ],
  },
};
// 狐的脸从狼的变过来：吻更细更短，两腮更宽
HEADS.fox = {
  ys: HEADS.wolf.ys.map((y) => y * 0.95),
  eyeBand: 6,
  rows: HEADS.wolf.rows.map((row, i) => row.map(([x, z, dy = 0], k) => {
    if (k <= 2) return i >= 1 && i <= 5 ? [x * (i === 5 ? 0.9 : 0.78), z * 0.74, dy] : [x * 0.97, z * 0.92, dy];
    return [x, z * (i >= 1 && i <= 6 && k >= 3 && k <= 5 ? 1.16 : 1.0), dy];
  })),
};

/** 把一张脸的截面连成面（左右镜像），返回一个取表面点的函数 at(行, 列, 左右, 抬高)。 */
function relief(m, H, colorOf) {
  const P = H.rows.map((row, i) => row.map(([x, z, dy = 0]) => V(x, H.ys[i] + dy, z)));
  const nR = P.length;
  const nC = P[0].length;
  const center = V(0, (H.ys[0] + H.ys[nR - 1]) / 2, 0);
  const mir = (p, sg) => V(p.x, p.y, p.z * sg);
  for (const sg of [1, -1]) {
    for (let i = 0; i < nR - 1; i++) {
      for (let k = 0; k < nC - 1; k++) {
        const col = colorOf(i, k);
        const a = mir(P[i][k], sg), b = mir(P[i][k + 1], sg), c = mir(P[i + 1][k + 1], sg), d = mir(P[i + 1][k], sg);
        m.tri(a, b, c, col, center);
        m.tri(a, c, d, col, center);
      }
    }
    for (const [i, inside] of [[0, 1], [nR - 1, -1]]) {
      const mid = P[i].reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / nC);
      mid.z = 0;
      for (let k = 0; k < nC - 1; k++) m.tri(mid, mir(P[i][k], sg), mir(P[i][k + 1], sg), colorOf(Math.min(i, nR - 2), k), center.clone().setY(center.y + inside * 0.01));
    }
  }
  return (r, c, sg = 1, lift = 0) => {
    const i = Math.min(nR - 2, Math.max(0, Math.floor(r)));
    const k = Math.min(nC - 2, Math.max(0, Math.floor(c)));
    const u = r - i;
    const v = c - k;
    const a = P[i][k], b = P[i][k + 1], cc = P[i + 1][k + 1], d = P[i + 1][k];
    const p = a.clone().multiplyScalar((1 - u) * (1 - v)).addScaledVector(b, (1 - u) * v).addScaledVector(cc, u * v).addScaledVector(d, u * (1 - v));
    const du = d.clone().sub(a).lerp(cc.clone().sub(b), v);
    const dv = b.clone().sub(a).lerp(cc.clone().sub(d), u);
    const n = V(0, 0, 0).crossVectors(dv, du).normalize();
    if (n.dot(p.clone().sub(center)) < 0) n.negate();
    p.addScaledVector(n, lift);
    return { p: mir(p, sg), n: mir(n, sg) };
  };
}

/** 一撮毛：底边 A-B 贴在身上，尖在 T。薄薄的三角片。 */
function tuft(m, A, B, T, color, thick = 0.03) {
  const n = V(0, 0, 0).crossVectors(B.clone().sub(A), T.clone().sub(A)).normalize().multiplyScalar(thick / 2);
  m.bands([[A.clone().add(n), B.clone().add(n), B.clone().sub(n), A.clone().sub(n)], [T.clone().addScaledVector(n, 0.15), T.clone().addScaledVector(n, 0.15), T.clone().addScaledVector(n, -0.15), T.clone().addScaledVector(n, -0.15)]], color, true, false);
}

function buildHead(hm, L) {
  const kind = L.beast;
  const H = HEADS[kind];
  const dark = 0x2a2624;
  const shade = (c, f) => new THREE.Color(c).multiplyScalar(f).getHex();
  const eb = H.eyeBand;
  const colorOf = (i, k) => {
    if (kind === 'tiger') {
      if (i === 4 && k === 0) return 0xa97468;
      if (i <= 4 && k <= 1) return L.fur2;
      if (i <= 4 && k === 2) return shade(L.fur2, 0.9);
      return k >= 4 && i <= 5 ? shade(L.fur, 0.94) : L.fur;
    }
    if (i === 3 && k === 0) return dark;
    const fox = kind === 'fox';
    if (i <= 2 && k <= (fox ? 4 : 3)) return L.fur2;
    if (i <= (fox ? 5 : 4) && k === 3) return L.fur2;
    if (fox && (i === 3 || i === 4) && k === 4) return L.fur2;
    if (!fox && (i >= 8 || k >= 5)) return shade(L.fur, 0.8);
    return L.fur;
  };
  const at = relief(hm, H, colorOf);
  const tri = (a, b, c, col) => hm.tri(a.p, b.p, c.p, col);
  const ribbon = (path, sg, w, col, lift = 0.004) => hm.decal(path.map(([r, c]) => at(r, c, sg, lift)), w, col);

  for (const sg of [1, -1]) {
    // 眼睛：深色的眼眶，里面是琥珀色的眼和一点瞳孔；上眼睑压一道粗线，内低外高
    const eye = (lift, f, col) => {
      const cr = eb + 0.5;
      const cc = 2.5;
      const pts = [[eb + 0.08, 2.06], [eb + 0.8, 2.16], [eb + 0.96, 2.96], [eb + 0.26, 2.9]].map(([r, c]) => at(cr + (r - cr) * f, cc + (c - cc) * f, sg, lift));
      tri(pts[0], pts[1], pts[2], col);
      tri(pts[0], pts[2], pts[3], col);
    };
    eye(0.003, 1.0, dark);
    eye(0.006, 0.74, L.eye);
    eye(0.009, 0.3, dark);
    ribbon([[eb + 0.55, 1.9], [eb + 0.92, 2.3], [eb + 1.06, 3.1]], sg, 0.02, kind === 'tiger' ? L.stripe : dark, 0.011);
  }

  if (kind === 'tiger') {
    // 鼻头下的人中和下撇的嘴
    hm.decal([at(4.0, 0, 1, 0.004), at(2.0, 0, 1, 0.004)], 0.012, L.stripe);
    for (const sg of [1, -1]) {
      ribbon([[2.0, 0], [2.0, 1.7], [1.5, 2.0]], sg, 0.012, L.stripe);
      // 额头正中的几道横纹（左右合起来是一道），鬓角顺着脸颊弯下来的粗纹
      ribbon([[9.78, 0], [9.8, 0.9], [9.82, 1.5], [9.75, 2.0]], sg, 0.042, L.stripe);
      ribbon([[9.25, 0], [9.27, 0.7], [9.3, 1.1], [9.26, 1.5]], sg, 0.04, L.stripe);
      ribbon([[8.75, 0], [8.77, 0.4], [8.78, 0.65], [8.76, 0.9]], sg, 0.034, L.stripe);
      ribbon([[9.7, 2.5], [9.0, 3.3], [7.8, 3.75], [6.4, 3.8], [5.3, 3.5]], sg, 0.05, L.stripe);
      ribbon([[8.8, 4.0], [7.4, 4.45], [5.9, 4.5], [4.5, 4.25]], sg, 0.05, L.stripe);
      ribbon([[4.5, 3.5], [3.5, 4.1], [2.5, 4.0]], sg, 0.04, L.stripe);
      ribbon([[10.5, 1.2], [10.45, 2.0], [10.4, 2.8]], sg, 0.04, L.stripe);
      // 腮帮下沿的毛尖
      tuft(hm, at(4.8, 4.2, sg).p, at(2.2, 5.0, sg).p, at(3.0, 4.8, sg).p.add(V(-0.03, -0.05, sg * 0.1)), L.fur, 0.1);
      tuft(hm, at(3.0, 3.6, sg).p, at(1.0, 4.6, sg).p, at(1.2, 4.2, sg).p.add(V(0.0, -0.09, sg * 0.05)), L.fur2, 0.1);
      // 圆耳：背面和耳廓是深色，里面浅
      const c = at(10.45, 3.3, sg).p;
      const face = V(0.75, 0.25, sg * 0.6).normalize();
      const up = V(-0.1, 1, sg * 0.25).normalize();
      const side = V(0, 0, 0).crossVectors(up, face).normalize();
      const arc = (R, off) => Array.from({ length: 6 }, (_, q) => c.clone().addScaledVector(side, Math.cos((q / 5) * Math.PI) * R).addScaledVector(up, Math.sin((q / 5) * Math.PI) * R * 1.05).addScaledVector(face, off));
      const back = arc(0.085, -0.02);
      const rim = arc(0.085, 0.012);
      const inner = arc(0.055, 0.02);
      for (let q = 0; q < 5; q++) {
        hm.tri(c.clone().addScaledVector(face, -0.02), back[q], back[q + 1], L.stripe);
        hm.tri(back[q], back[q + 1], rim[q + 1], L.stripe);
        hm.tri(back[q], rim[q + 1], rim[q], L.stripe);
        hm.tri(c.clone().addScaledVector(face, 0.012), rim[q], rim[q + 1], L.stripe);
        hm.tri(c.clone().addScaledVector(face, 0.02), inner[q], inner[q + 1], L.fur2);
      }
    }
    // 下巴的一撮
    tuft(hm, at(0.4, 0.9, 1).p, at(0.4, 0.9, -1).p, V(0.19, -0.07, 0), L.fur2, 0.06);
    return;
  }

  const fox = kind === 'fox';
  // 鼻头、嘴线
  hm.box(at(3.5, 0, 1, 0).p.add(V(0.002, 0.004, 0)), [0.03, 0.03, fox ? 0.04 : 0.05], dark);
  for (const sg of [1, -1]) {
    ribbon([[2.0, 0.4], [2.0, 2.0], [1.7, 2.6]], sg, 0.007, dark, 0.003);
    // 尖耳：外廓深色，里面浅
    const eh = fox ? 0.3 : 0.21;
    const ew = fox ? 0.17 : 0.11;
    const c = at(9.3, fox ? 3.2 : 3.0, sg).p;
    const face = V(0.8, 0.1, sg * 0.55).normalize();
    const up = V(-0.12, 1, sg * (fox ? 0.3 : 0.2)).normalize();
    const side = V(0, 0, 0).crossVectors(up, face).normalize();
    const A = c.clone().addScaledVector(side, ew / 2);
    const B = c.clone().addScaledVector(side, -ew / 2);
    const T = c.clone().addScaledVector(up, eh);
    tuft(hm, A, B, T, fox ? L.stripe : shade(L.fur, 0.7), 0.05);
    const inA = c.clone().addScaledVector(side, ew * 0.3).addScaledVector(up, eh * 0.06).addScaledVector(face, 0.03);
    const inB = c.clone().addScaledVector(side, -ew * 0.3).addScaledVector(up, eh * 0.06).addScaledVector(face, 0.03);
    hm.tri(inA, inB, c.clone().addScaledVector(up, eh * 0.74).addScaledVector(face, 0.012), fox ? 0xf3e3cf : shade(L.fur2, 0.92));
    if (fox) tuft(hm, A.clone().addScaledVector(face, -0.03), B.clone().addScaledVector(face, -0.03), c.clone().addScaledVector(up, eh * 0.55).addScaledVector(face, -0.03), L.fur, 0.03);
    // 腮毛向后下方炸开；狼的更长更深，一直连到颈后的鬃毛
    const tufts = fox
      ? [[4.8, 3.6, 2.0, 4.6, [-0.08, -0.04, 0.055], L.fur2, 0.1], [2.8, 3.4, 0.8, 4.2, [-0.05, -0.07, 0.03], L.fur2, 0.09], [6.4, 4.4, 4.4, 5.2, [-0.1, 0.0, 0.04], L.fur, 0.08]]
      : [[3.8, 3.6, 1.4, 4.4, [-0.06, -0.06, 0.045], L.fur2, 0.1], [5.8, 4.3, 3.2, 5.2, [-0.13, -0.06, 0.06], shade(L.fur, 0.78), 0.11], [7.8, 5.0, 4.8, 6.0, [-0.16, -0.06, 0.03], L.stripe, 0.12], [3.4, 5.3, 1.0, 6.3, [-0.13, -0.14, 0.02], L.stripe, 0.12], [8.8, 5.8, 6.2, 6.8, [-0.15, -0.04, 0.0], L.stripe, 0.1]];
    for (const [r0, c0, r1, c1, d, col, th] of tufts) {
      const a = at(r0, c0, sg).p;
      const b = at(r1, c1, sg).p;
      tuft(hm, a, b, a.clone().lerp(b, 0.5).add(V(d[0], d[1], sg * d[2])), col, th);
    }
  }
}

export function buildBeast(fig) {
  // 第四版：整个角色从设计稿立起来（beast_art.js）。下面是第三版手搭的造型，只在没有数据时兜底。
  if (hasArt(fig.look.beast)) return buildArtBeast(fig);
  const L = fig.look;
  const S = SHAPES[L.beast];
  const j = fig.joints;
  fig.dims = { ...RIG, ...S.dims };
  const D = fig.dims;
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  paperFade(material, 0);
  fig._mats.set('beast', material);
  const group = (parent, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };
  const put = (parent, mesher) => parent.add(mesher.mesh(material));
  const dark = 0x2a2624;
  const inner = new THREE.Color(L.top).multiplyScalar(0.55).getHex();

  const body = (j.body = group(fig.rig));

  // —— 上衣的下摆：前后两片（设计稿里衣服压在腰带下面，盖到大腿） ——
  const skirt = (j.skirt = group(body, 0, 0.04, 0));
  const [hemLen, hemSpan, hemTop, hemBot] = S.hem;
  for (const [name, mid] of [['skirtF', 0], ['skirtB', Math.PI]]) {
    const px = Math.cos(mid) * hemTop[0] * 0.92;
    const holder = (j[name] = group(skirt, px, 0.06, 0));
    const m = new Mesher();
    const arc = (y, r, grow) => Array.from({ length: 6 }, (_, k) => {
      const a = mid + (k / 5 - 0.5) * Math.PI * hemSpan * grow;
      return V(Math.cos(a) * r[0] - px, y, Math.sin(a) * r[1]);
    });
    const A = arc(0, hemTop, 1);
    const B = arc(-hemLen * 0.55, [(hemTop[0] + hemBot[0]) / 2, (hemTop[1] + hemBot[1]) / 2], 1);
    const C = arc(-hemLen, hemBot, 1.04);
    for (const [P, Q] of [[A, B], [B, C]]) {
      for (let k = 0; k < 5; k++) {
        m.tri(P[k], Q[k], Q[k + 1], L.top, V(-px, P[0].y, 0));
        m.tri(P[k], Q[k + 1], P[k + 1], L.top, V(-px, P[0].y, 0));
      }
    }
    put(holder, m);
  }

  // —— 腿：灯笼裤在小腿扎口，下面是毛腿、缠布、兽爪 ——
  for (const side of ['R', 'L']) {
    const hip = (j['hip' + side] = group(body, 0, 0, (side === 'R' ? 1 : -1) * S.hipZ));
    put(hip, new Mesher().bands(rings(S.thigh, 7, 0.1), L.pants, true, false));
    const knee = (j['knee' + side] = group(hip, 0, -RIG.thigh, 0));
    const m = new Mesher().bands(rings(S.knee, 7, 0.1), L.pants, false, true);
    const kb = S.knee[S.knee.length - 1][0];
    const [s0, s1] = S.shin;
    const shin = [[kb + 0.01, s0], [kb - 0.045, s0 * 0.97], [kb - 0.07, s0 * 0.95], [kb - 0.1, s0 * 0.93], [-0.35, s1 * 1.08], [-0.385, s1 * 1.1], [-0.43, s1 * 1.04]];
    m.bands(rings(shin, 6, 0.1), [L.fur, S.shinStripe ? L.stripe : L.fur, L.fur, L.wrap, new THREE.Color(L.wrap).multiplyScalar(0.9).getHex(), L.wrap]);
    put(knee, m);
    const foot = (j['foot' + side] = group(knee, 0, -RIG.shin, 0));
    const p = S.paw;
    const fm = new Mesher().bands([
      ringX(-0.09 * p, -0.015, 0.05 * p, 0.05, 0.075 * p, 6), ringX(0.0, -0.005, 0.075 * p, 0.062, 0.1 * p, 6),
      ringX(0.11 * p, -0.02, 0.06 * p, 0.048, 0.128 * p, 6), ringX(0.2 * p, -0.035, 0.035 * p, 0.033, 0.12 * p, 6),
    ], L.fur, true, true);
    for (const tz of [-0.085, -0.03, 0.03, 0.085]) fm.box(V(0.215 * p, -0.045, tz * p), [0.06 * p, 0.045, 0.045 * p], L.fur2);
    put(foot, fm);
  }

  // —— 上身 ——
  const torso = (j.torso = group(body, 0, RIG.waist - RIG.hip, 0));
  const tm = new Mesher();
  const T = S.torso;
  const neckFrom = T.length - 2;
  tm.bands(rings(T, 8, 0.22), T.map((_, i) => (i >= neckFrom ? L.fur : L.top)), true, true);
  // 腰带：比腰粗一圈，打结，垂两条
  tm.bands([ringY(-0.085, S.sash[0] * 1.05, S.sash[1] * 1.04, 0, 0, 8, 0.22), ringY(-0.01, S.sash[0] * 1.12, S.sash[1] * 1.08, 0, 0, 8, 0.22), ringY(0.085, S.sash[0] * 1.07, S.sash[1] * 1.06, 0, 0, 8, 0.22)], L.sash, true, true);
  tm.box(V(S.sash[0] * 1.13, 0.0, 0.07), [0.08, 0.12, 0.13], L.sash, [0, 0, 0.2]);
  // 躯干表面上的点：高度 y、方位角 deg（0 是正前，90 是右侧，180 是背后）
  const surf = (y, deg, lift = 0) => {
    let i = 0;
    while (i < T.length - 2 && y > T[i + 1][0]) i++;
    const u = Math.min(1, Math.max(0, (y - T[i][0]) / (T[i + 1][0] - T[i][0])));
    const mix = (k) => (T[i][k] ?? 0) + ((T[i + 1][k] ?? 0) - (T[i][k] ?? 0)) * u;
    const a = (deg * Math.PI) / 180;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const e = 0.78;
    const n = V(c / mix(1), 0.12, sn / mix(2)).normalize();
    const pt = V(mix(3) + Math.sign(c) * Math.abs(c) ** e * mix(1), y, Math.sign(sn) * Math.abs(sn) ** e * mix(2));
    return { p: pt.addScaledVector(n, lift), n };
  };
  const yN = T[neckFrom][0] + 0.015;
  const lw = S.lapelW;
  // 领口里露出来的胸毛
  const vee = [[yN, -46], [yN - 0.07, -34], [yN - 0.16, -18], [0.25, 0], [yN - 0.16, 18], [yN - 0.07, 34], [yN, 46]].map(([y, a]) => surf(y, a, 0.008).p);
  const veeTop = surf(yN + 0.03, 0, 0.0).p;
  for (let i = 0; i < vee.length - 1; i++) tm.tri(veeTop, vee[i], vee[i + 1], L.fur2, V(0, 0.3, 0));
  // 交领：左襟压右襟，从颈侧斜到腰带；再绕颈后一圈
  tm.ribbon([[yN + 0.01, -80], [yN - 0.04, -52], [yN - 0.12, -30], [0.3, -12], [0.2, 2], [0.07, 14]].map(([y, a]) => surf(y, a, 0.002)), lw, 0.013, L.lapel);
  tm.ribbon([[yN + 0.01, 80], [yN - 0.04, 52], [yN - 0.12, 30], [0.31, 12], [0.25, 3]].map(([y, a]) => surf(y, a, 0.0)), lw, 0.009, L.lapel);
  tm.ribbon([80, 115, 150, 180, 210, 245, 280].map((a) => surf(yN + 0.012, a, 0.0)), lw * 0.9, 0.013, L.lapel);
  if (L.beast === 'wolf') {
    // 颈后的鬃毛
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (0.5 + i / 6);
      const hy = T[T.length - 1][0];
      tm.spike(V(Math.cos(a) * 0.09, hy + 0.04, Math.sin(a) * 0.12), V(Math.cos(a) * 0.27 - 0.04, hy - 0.22, Math.sin(a) * 0.27), 0.12, i % 3 === 1 ? new THREE.Color(L.fur).multiplyScalar(0.8).getHex() : L.stripe, 4, 0.8);
    }
  }
  if (L.beast === 'fox') {
    // 斜背带和箭袋
    tm.ribbon([[0.46, -84], [0.38, -52], [0.28, -20], [0.16, 16], [0.07, 48], [0.07, 84], [0.14, 128], [0.3, 170], [0.42, 215], [0.46, 276]].map(([y, a]) => surf(y, a, 0.006)), 0.06, 0.02, L.sash);
    const q0 = V(-0.2, 0.12, 0.1);
    const q1 = V(-0.23, 0.6, -0.12);
    tm.beam(q0, q1, 0.13, 0.11, 0x6d4832, V(-1, 0, 0));
    const qd = q1.clone().sub(q0).normalize();
    for (let i = 0; i < 4; i++) {
      const b = q1.clone().add(V(((i % 2) - 0.5) * 0.05, 0, ((i >> 1) - 0.5) * 0.06));
      tm.beam(b, b.clone().addScaledVector(qd, 0.2), 0.012, 0.012, 0xc9b58a, V(-1, 0, 0));
      tm.spike(b.clone().addScaledVector(qd, 0.13), b.clone().addScaledVector(qd, 0.3), 0.04, 0xf5ebdc, 3, 0.35);
    }
  }
  put(torso, tm);
  // 腰带垂下来的两条
  const tails = (j.sashTails = group(torso, S.sash[0] * 1.17, -0.04, 0.07));
  if (S.sashTails.length) {
    const sm = new Mesher();
    S.sashTails.forEach((len, i) => sm.beam(V(i * 0.012, 0, i * 0.075 - 0.02), V(i * 0.012 + 0.02, -len, i * 0.1 - 0.03), 0.1 - i * 0.02, 0.022, L.sash, V(1, 0, 0)));
    put(tails, sm);
  }

  // —— 尾巴 ——
  const tail = (j.tail = group(body, -T[0][1] * 0.9, 0.0, 0));
  const tl = new Mesher();
  if (L.beast === 'tiger') {
    const path = [[0, 0], [-0.14, -0.1], [-0.27, -0.26], [-0.36, -0.44], [-0.44, -0.6], [-0.55, -0.7], [-0.68, -0.72], [-0.79, -0.66], [-0.85, -0.54], [-0.84, -0.42]].map(([x, y]) => V(x, y, 0));
    tl.tube(path, path.map((_, i) => 0.055 - i * 0.0018), path.map((_, i) => (i % 2 ? L.stripe : L.fur)), 6);
  } else if (L.beast === 'wolf') {
    const path = [[0, 0], [-0.13, -0.1], [-0.28, -0.3], [-0.38, -0.54], [-0.43, -0.74], [-0.44, -0.86]].map(([x, y]) => V(x, y, 0));
    tl.tube(path, [0.06, 0.1, 0.125, 0.11, 0.06, 0.01], [L.fur, L.fur, L.fur, L.stripe, L.stripe], 6);
  } else {
    const path = [[0, 0], [-0.16, -0.04], [-0.36, -0.16], [-0.53, -0.38], [-0.62, -0.62], [-0.63, -0.82], [-0.6, -0.94]].map(([x, y]) => V(x, y, 0));
    tl.tube(path, [0.06, 0.12, 0.17, 0.18, 0.14, 0.07, 0.01], [L.fur, L.fur, L.fur, L.fur, L.fur2, L.fur2], 7);
  }
  put(tail, tl);

  // —— 头：按设计稿的脸，一层层截面搭出眉骨、鼻梁、吻部和腮帮（见 HEADS / buildHead） ——
  const head = (j.head = group(torso, S.headAt[0], S.headAt[1], 0));
  head.scale.setScalar(S.headScale);
  const hm = new Mesher();
  buildHead(hm, L);
  put(head, hm);

  // —— 手臂 ——
  for (const side of ['R', 'L']) {
    const s = side === 'R' ? 1 : -1;
    const shoulder = (j['shoulder' + side] = group(torso, 0, S.shoulder[0], s * S.shoulder[1]));
    const um = new Mesher().bands(rings(S.sleeveU, 7, 0.12), L.under ?? L.top, true, !S.sleeveF);
    if (S.armU) um.bands(rings(S.armU, 6, 0.1), L.fur, true, true);
    put(shoulder, um);
    const elbow = (j['elbow' + side] = group(shoulder, 0, -D.upper, 0));
    const em = new Mesher();
    if (S.sleeveF) {
      // 阔袖盖过手肘，袖口里是暗的
      const end = S.sleeveF[S.sleeveF.length - 1];
      em.bands(rings(S.sleeveF, 7, 0.12), L.top);
      em.bands([ringY(end[0], end[1], end[1], 0, 0, 7, 0.12), ringY(end[0] + 0.012, S.armF[1][1] * 1.02, S.armF[1][1] * 1.02, 0, 0, 7, 0.12)], inner);
    }
    const f = S.armF;
    if (S.stripesF.length) {
      // 小臂上的条纹：把小臂切成一段毛、一段纹
      const rAt = (y) => f[1][1] + ((f[2][1] - f[1][1]) * (y - f[1][0])) / (f[2][0] - f[1][0]);
      const rows = [f[0], f[1]];
      const cols = [L.fur];
      for (const y of S.stripesF) {
        rows.push([y + 0.014, rAt(y + 0.014)], [y - 0.014, rAt(y - 0.014)]);
        cols.push(L.fur, L.stripe);
      }
      rows.push(f[2]);
      cols.push(L.fur);
      em.bands(rings(rows, 6, 0.1), cols, true, true);
    } else em.bands(rings(f, 6, 0.1), L.fur, true, true);
    if (S.bracer) em.bands(rings(S.bracer, 6, 0.1), L.bracer, true, true);
    put(elbow, em);
    j['drape' + side] = group(elbow);
    const hand = (j['hand' + side] = group(elbow, 0, -D.fore, 0));
    // 手握成拳：兵器穿过拳心
    const h = S.hand;
    const fist = new Mesher().bands([ringY(h * 0.75, h * 0.7, h * 0.75, 0, 0, 6, 0.3), ringY(h * 0.25, h, h * 1.05, 0, 0, 6, 0.3), ringY(-h * 0.5, h * 0.98, h * 1.02, 0, 0, 6, 0.3), ringY(-h * 0.95, h * 0.6, h * 0.7, 0, 0, 6, 0.3)], L.fur, true, true);
    fist.box(V(h * 0.75, -h * 0.1, 0), [h * 0.6, h * 0.9, h * 1.5], L.fur2, [0, 0, 0.15]);
    put(hand, fist);
  }

  // —— 兵器（和古装人物用同一套） ——
  if (fig.style === 'sword') j.handR.add((fig.weapon = fig._sword(fig.isMaster ? 1.12 : 1.04)));
  if (fig.style === 'sword') fig.weapon.scale.set(1, 1.6, 1.7);
  else if (fig.style === 'spear') j.handR.add((fig.weapon = fig._spear(fig.isMaster ? 2.6 : 2.4)));
  else j.handL.add((fig.weapon = fig._bow()));
  fig.root.traverse((o) => {
    if (o.isMesh) o.userData.cast = o.castShadow;
  });
}
