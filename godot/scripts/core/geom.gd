class_name Geom
extends RefCounted
## 规则层的几何与坐标转换，全部集中在这里。
##
## 规则坐标：连续二维平面，单位米。0 度朝 +x，正角度朝 +y 旋转。
## 位置在规则层用 [x, y] 数组（64 位浮点）表示，不用 Vector2（32 位）。
## 三维映射：[x, y] -> Vector3(x, 0, y)。

static var eps: float = 0.000001
static var quantum: float = 0.01


# ---------- 基础 ----------

static func pt(x: float, y: float) -> Array:
	return [x, y]


static func dist(a: Array, b: Array) -> float:
	var dx: float = float(a[0]) - float(b[0])
	var dy: float = float(a[1]) - float(b[1])
	return sqrt(dx * dx + dy * dy)


static func length(a: Array) -> float:
	var x: float = float(a[0])
	var y: float = float(a[1])
	return sqrt(x * x + y * y)


static func same_pos(a: Array, b: Array) -> bool:
	return dist(a, b) <= eps


static func quantize(x: float) -> float:
	var steps: float = round(x / quantum)
	return steps * quantum if quantum != 0.01 else steps / 100.0


static func quantize_pos(p: Array) -> Array:
	return [quantize(float(p[0])), quantize(float(p[1]))]


## 朝向量化到整数度，并归一到 [0, 360)。
static func quantize_deg(deg: float) -> int:
	var d: int = int(round(deg))
	d = d % 360
	if d < 0:
		d += 360
	return d


## 从 a 指向 b 的朝向（度）。两点重合时返回 fallback。
static func facing_to(a: Array, b: Array, fallback: int = 0) -> int:
	var dx: float = float(b[0]) - float(a[0])
	var dy: float = float(b[1]) - float(a[1])
	if dx * dx + dy * dy <= eps * eps:
		return fallback
	return quantize_deg(rad_to_deg(atan2(dy, dx)))


static func dir_of(deg: float) -> Array:
	var r: float = deg_to_rad(deg)
	return [cos(r), sin(r)]


# ---------- 规则坐标 <-> 三维 ----------

static func to3(p: Array, height: float = 0.0) -> Vector3:
	return Vector3(float(p[0]), height, float(p[1]))


static func from3(v: Vector3) -> Array:
	return [float(v.x), float(v.z)]


## 规则朝向（度）对应的三维 Y 轴旋转（弧度）。模型默认朝 +X。
static func yaw_of(deg: float) -> float:
	return -deg_to_rad(deg)


# ---------- 扇形 / 扇环 ----------

## 点到闭合扇形（min_r = 0）或扇环区域的最短距离。点在区域内返回 0。
## angle_deg 是完整夹角。预览与结算共用这一个函数。
static func dist_to_sector(p: Array, origin: Array, facing_deg: float,
		min_r: float, max_r: float, angle_deg: float) -> float:
	var dx: float = float(p[0]) - float(origin[0])
	var dy: float = float(p[1]) - float(origin[1])
	var r: float = sqrt(dx * dx + dy * dy)
	if angle_deg >= 360.0 - eps:
		return maxf(0.0, maxf(min_r - r, r - max_r))
	if r <= eps:
		# 与出手者重合：没有方向可言，只看内半径
		return maxf(0.0, min_r)
	var f: float = deg_to_rad(facing_deg)
	var cf: float = cos(f)
	var sf: float = sin(f)
	var lx: float = dx * cf + dy * sf
	var ly: float = absf(-dx * sf + dy * cf)  # 关于朝向轴对称，折到上半平面
	var half: float = deg_to_rad(angle_deg) * 0.5
	var theta: float = atan2(ly, lx)  # 0..PI
	if theta <= half + 1e-12:
		return maxf(0.0, maxf(min_r - r, r - max_r))
	# 在夹角之外：最近点落在边线段（半径 min_r..max_r）上
	var ex: float = cos(half)
	var ey: float = sin(half)
	var t: float = clampf(lx * ex + ly * ey, min_r, max_r)
	var qx: float = ex * t
	var qy: float = ey * t
	return sqrt((lx - qx) * (lx - qx) + (ly - qy) * (ly - qy))


## 目标判定圆与攻击区域相交即命中，恰好相切也算。
static func circle_hits_sector(center: Array, radius: float, origin: Array, facing_deg: float,
		min_r: float, max_r: float, angle_deg: float) -> bool:
	return dist_to_sector(center, origin, facing_deg, min_r, max_r, angle_deg) <= radius + eps


# ---------- 场地 ----------

## 圆场：中心在原点。角色圆不得超出边界。arena_radius <= 0 表示不限制。
static func inside_arena(p: Array, arena_radius: float, actor_radius: float) -> bool:
	if arena_radius <= 0.0:
		return true
	return length(p) + actor_radius <= arena_radius + eps


## 线段与轴对齐矩形是否相交（接触也算）。
static func segment_hits_rect(a: Array, b: Array, min_x: float, min_y: float,
		max_x: float, max_y: float) -> bool:
	var ax: float = float(a[0])
	var ay: float = float(a[1])
	var dx: float = float(b[0]) - ax
	var dy: float = float(b[1]) - ay
	var t0: float = 0.0
	var t1: float = 1.0
	for axis in 2:
		var d: float = dx if axis == 0 else dy
		var s: float = ax if axis == 0 else ay
		var lo: float = min_x if axis == 0 else min_y
		var hi: float = max_x if axis == 0 else max_y
		if absf(d) < 1e-12:
			if s < lo - eps or s > hi + eps:
				return false
		else:
			var ta: float = (lo - s) / d
			var tb: float = (hi - s) / d
			if ta > tb:
				var tmp: float = ta
				ta = tb
				tb = tmp
			t0 = maxf(t0, ta)
			t1 = minf(t1, tb)
			if t0 > t1 + 1e-9:
				return false
	return true


## 障碍矩形：{x, y, w, h}，(x, y) 是中心。
static func rect_bounds(ob: Dictionary, grow: float = 0.0) -> Array:
	var cx: float = float(ob["x"])
	var cy: float = float(ob["y"])
	var hw: float = float(ob["w"]) * 0.5 + grow
	var hh: float = float(ob["h"]) * 0.5 + grow
	return [cx - hw, cy - hh, cx + hw, cy + hh]


## 移动路径：把障碍向外扩展角色半径，路径接触或穿过都算非法。
static func path_blocked(a: Array, b: Array, obstacles: Array, actor_radius: float) -> bool:
	for ob in obstacles:
		var r: Array = rect_bounds(ob, actor_radius)
		if segment_hits_rect(a, b, r[0], r[1], r[2], r[3]):
			return true
	return false


## 视线：两个中心的连线对实际障碍矩形。
static func sight_blocked(a: Array, b: Array, obstacles: Array) -> bool:
	for ob in obstacles:
		var r: Array = rect_bounds(ob, 0.0)
		if segment_hits_rect(a, b, r[0], r[1], r[2], r[3]):
			return true
	return false


## 把想去的点收进“移动上限 + 场地边界”之内，并量化到 0.01 米。
## 不处理障碍：非法路径由规则层拒绝，不自动改道。
static func clamp_move(start: Array, target: Array, max_move: float,
		arena_radius: float, actor_radius: float) -> Array:
	var sx: float = float(start[0])
	var sy: float = float(start[1])
	var dx: float = float(target[0]) - sx
	var dy: float = float(target[1]) - sy
	var d: float = sqrt(dx * dx + dy * dy)
	if d <= eps or max_move <= eps:
		return [sx, sy]
	var ux: float = dx / d
	var uy: float = dy / d
	var want: float = minf(d, max_move)
	if arena_radius > 0.0:
		# 沿射线能走到场地内圈（半径 R - r）的最远距离
		var lim: float = arena_radius - actor_radius
		var bq: float = sx * ux + sy * uy
		var cq: float = sx * sx + sy * sy - lim * lim
		var disc: float = bq * bq - cq
		if disc >= 0.0:
			want = minf(want, maxf(0.0, -bq + sqrt(disc)))
		else:
			want = 0.0
	# 量化后可能略微越界，往回收到合法为止
	for i in 12:
		var p: Array = quantize_pos([sx + ux * want, sy + uy * want])
		if dist(p, start) <= max_move + eps and inside_arena(p, arena_radius, actor_radius):
			return p
		want = maxf(0.0, want - quantum)
	return [sx, sy]
