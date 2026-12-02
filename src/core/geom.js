// 规则层的几何，全部集中在这里。照搬 Godot 版 scripts/core/geom.gd，逐行对应。
//
// 规则坐标：连续二维平面，单位米。0 度朝 +x，正角度朝 +y 旋转。位置是 [x, y]。
// 三维映射（表现层用）：[x, y] -> (x, 0, y)。

const DEG = Math.PI / 180;

/** GDScript 的 round()：四舍五入时 .5 远离零（JS 的 Math.round 是朝正无穷）。 */
export function roundHalfAway(x) {
  return x < 0 ? -Math.floor(-x + 0.5) : Math.floor(x + 0.5);
}

export const Geom = {
  eps: 0.000001,
  quantum: 0.01,

  dist(a, b) {
    const dx = a[0] - b[0];
    const dy = a[1] - b[1];
    return Math.sqrt(dx * dx + dy * dy);
  },

  length(a) {
    return Math.sqrt(a[0] * a[0] + a[1] * a[1]);
  },

  samePos(a, b) {
    return Geom.dist(a, b) <= Geom.eps;
  },

  quantize(x) {
    const steps = roundHalfAway(x / Geom.quantum);
    return Geom.quantum !== 0.01 ? steps * Geom.quantum : steps / 100.0;
  },

  quantizePos(p) {
    return [Geom.quantize(p[0]), Geom.quantize(p[1])];
  },

  /** 朝向量化到整数度，归一到 [0, 360)。 */
  quantizeDeg(deg) {
    let d = roundHalfAway(deg) % 360;
    if (d < 0) d += 360;
    return d === 0 ? 0 : d; // 去掉 -0
  },

  /** 从 a 指向 b 的朝向（度）。两点重合时返回 fallback。 */
  facingTo(a, b, fallback = 0) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    if (dx * dx + dy * dy <= Geom.eps * Geom.eps) return fallback;
    return Geom.quantizeDeg(Math.atan2(dy, dx) / DEG);
  },

  dirOf(deg) {
    const r = deg * DEG;
    return [Math.cos(r), Math.sin(r)];
  },

  /**
   * 点到闭合扇形（minR = 0）或扇环的最短距离。点在区域内返回 0。angleDeg 是完整夹角。
   * 预览与结算共用这一个函数。
   */
  distToSector(p, origin, facingDeg, minR, maxR, angleDeg) {
    const dx = p[0] - origin[0];
    const dy = p[1] - origin[1];
    const r = Math.sqrt(dx * dx + dy * dy);
    if (angleDeg >= 360.0 - Geom.eps) return Math.max(0.0, Math.max(minR - r, r - maxR));
    if (r <= Geom.eps) return Math.max(0.0, minR); // 与出手者重合：只看内半径
    const f = facingDeg * DEG;
    const cf = Math.cos(f);
    const sf = Math.sin(f);
    const lx = dx * cf + dy * sf;
    const ly = Math.abs(-dx * sf + dy * cf); // 关于朝向轴对称，折到上半平面
    const half = angleDeg * DEG * 0.5;
    const theta = Math.atan2(ly, lx);
    if (theta <= half + 1e-12) return Math.max(0.0, Math.max(minR - r, r - maxR));
    // 在夹角之外：最近点落在边线段（半径 minR..maxR）上
    const ex = Math.cos(half);
    const ey = Math.sin(half);
    const t = Math.min(maxR, Math.max(minR, lx * ex + ly * ey));
    const qx = ex * t;
    const qy = ey * t;
    return Math.sqrt((lx - qx) * (lx - qx) + (ly - qy) * (ly - qy));
  },

  /** 目标判定圆与攻击区域相交即命中，恰好相切也算。 */
  circleHitsSector(center, radius, origin, facingDeg, minR, maxR, angleDeg) {
    return Geom.distToSector(center, origin, facingDeg, minR, maxR, angleDeg) <= radius + Geom.eps;
  },

  /** 圆场：中心在原点。角色圆不得超出边界。arenaRadius <= 0 表示不限制。 */
  insideArena(p, arenaRadius, actorRadius) {
    if (arenaRadius <= 0.0) return true;
    return Geom.length(p) + actorRadius <= arenaRadius + Geom.eps;
  },

  /** 线段与轴对齐矩形是否相交（接触也算）。 */
  segmentHitsRect(a, b, minX, minY, maxX, maxY) {
    const ax = a[0];
    const ay = a[1];
    const dx = b[0] - ax;
    const dy = b[1] - ay;
    let t0 = 0.0;
    let t1 = 1.0;
    for (let axis = 0; axis < 2; axis++) {
      const d = axis === 0 ? dx : dy;
      const s = axis === 0 ? ax : ay;
      const lo = axis === 0 ? minX : minY;
      const hi = axis === 0 ? maxX : maxY;
      if (Math.abs(d) < 1e-12) {
        if (s < lo - Geom.eps || s > hi + Geom.eps) return false;
      } else {
        let ta = (lo - s) / d;
        let tb = (hi - s) / d;
        if (ta > tb) {
          const tmp = ta;
          ta = tb;
          tb = tmp;
        }
        t0 = Math.max(t0, ta);
        t1 = Math.min(t1, tb);
        if (t0 > t1 + 1e-9) return false;
      }
    }
    return true;
  },

  /** 障碍矩形：{x, y, w, h}，(x, y) 是中心。 */
  rectBounds(ob, grow = 0.0) {
    const hw = ob.w * 0.5 + grow;
    const hh = ob.h * 0.5 + grow;
    return [ob.x - hw, ob.y - hh, ob.x + hw, ob.y + hh];
  },

  /** 移动路径：把障碍向外扩展角色半径，路径接触或穿过都算非法。 */
  pathBlocked(a, b, obstacles, actorRadius) {
    for (const ob of obstacles) {
      const r = Geom.rectBounds(ob, actorRadius);
      if (Geom.segmentHitsRect(a, b, r[0], r[1], r[2], r[3])) return true;
    }
    return false;
  },

  /** 视线：两个中心的连线对实际障碍矩形。 */
  sightBlocked(a, b, obstacles) {
    for (const ob of obstacles) {
      const r = Geom.rectBounds(ob, 0.0);
      if (Geom.segmentHitsRect(a, b, r[0], r[1], r[2], r[3])) return true;
    }
    return false;
  },

  /**
   * 把想去的点收进“移动上限 + 场地边界”之内，并量化到 0.01 米。
   * 不处理障碍：非法路径由规则层拒绝，不自动改道。
   */
  clampMove(start, target, maxMove, arenaRadius, actorRadius) {
    const sx = start[0];
    const sy = start[1];
    const dx = target[0] - sx;
    const dy = target[1] - sy;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d <= Geom.eps || maxMove <= Geom.eps) return [sx, sy];
    const ux = dx / d;
    const uy = dy / d;
    let want = Math.min(d, maxMove);
    if (arenaRadius > 0.0) {
      // 沿射线能走到场地内圈（半径 R - r）的最远距离
      const lim = arenaRadius - actorRadius;
      const bq = sx * ux + sy * uy;
      const cq = sx * sx + sy * sy - lim * lim;
      const disc = bq * bq - cq;
      if (disc >= 0.0) want = Math.min(want, Math.max(0.0, -bq + Math.sqrt(disc)));
      else want = 0.0;
    }
    // 量化后可能略微越界，往回收到合法为止
    for (let i = 0; i < 12; i++) {
      const p = Geom.quantizePos([sx + ux * want, sy + uy * want]);
      if (Geom.dist(p, start) <= maxMove + Geom.eps && Geom.insideArena(p, arenaRadius, actorRadius)) return p;
      want = Math.max(0.0, want - Geom.quantum);
    }
    return [sx, sy];
  },
};
