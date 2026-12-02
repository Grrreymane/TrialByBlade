class_name Shapes
extends RefCounted
## 地面图形的网格：扇形、扇环、圆环、路径、箭头。
## 全部画在 XZ 平面上（y = 0），朝向 +X；只做表现，不参与判定。

const ARC_STEP_DEG := 4.0


static func material(color: Color, priority: int = 0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.albedo_color = color
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	m.render_priority = priority
	return m


static func mesh_instance(mesh: Mesh, color: Color, priority: int = 0, height: float = 0.02) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = material(color, priority)
	mi.position.y = height
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return mi


static func _commit(verts: PackedVector3Array, indices: PackedInt32Array) -> ArrayMesh:
	var mesh := ArrayMesh.new()
	if verts.is_empty():
		return mesh
	var arrays: Array = []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = verts
	arrays[Mesh.ARRAY_INDEX] = indices
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	return mesh


static func _p(r: float, deg: float) -> Vector3:
	var a: float = deg_to_rad(deg)
	return Vector3(cos(a) * r, 0.0, sin(a) * r)


static func _quad(verts: PackedVector3Array, indices: PackedInt32Array, a: Vector3, b: Vector3, c: Vector3, d: Vector3) -> void:
	var i: int = verts.size()
	verts.append(a)
	verts.append(b)
	verts.append(c)
	verts.append(d)
	indices.append_array([i, i + 1, i + 2, i, i + 2, i + 3])


## 一段圆弧带（内外半径之间），角度 from..to（度）。
static func _arc_band(verts: PackedVector3Array, indices: PackedInt32Array, r_in: float, r_out: float, from_deg: float, to_deg: float) -> void:
	var span: float = to_deg - from_deg
	var steps: int = maxi(1, int(ceil(absf(span) / ARC_STEP_DEG)))
	for i in steps:
		var a0: float = from_deg + span * float(i) / float(steps)
		var a1: float = from_deg + span * float(i + 1) / float(steps)
		_quad(verts, indices, _p(r_in, a0), _p(r_out, a0), _p(r_out, a1), _p(r_in, a1))


## 一条直线带：从 a 到 b，宽 width。
static func _line_band(verts: PackedVector3Array, indices: PackedInt32Array, a: Vector3, b: Vector3, width: float) -> void:
	var dir: Vector3 = b - a
	if dir.length() < 0.0001:
		return
	var n: Vector3 = Vector3(-dir.z, 0.0, dir.x).normalized() * width * 0.5
	_quad(verts, indices, a - n, a + n, b + n, b - n)


static func _dashed_line(verts: PackedVector3Array, indices: PackedInt32Array, a: Vector3, b: Vector3, width: float, dash: float, gap: float) -> void:
	var total: float = a.distance_to(b)
	if total < 0.0001:
		return
	var dir: Vector3 = (b - a) / total
	var at: float = 0.0
	while at < total:
		var end: float = minf(total, at + dash)
		_line_band(verts, indices, a + dir * at, a + dir * end, width)
		at = end + gap


static func _dashed_arc(verts: PackedVector3Array, indices: PackedInt32Array, radius: float, width: float, from_deg: float, to_deg: float, dash: float, gap: float) -> void:
	if radius < 0.01:
		return
	var dash_deg: float = rad_to_deg(dash / radius)
	var gap_deg: float = rad_to_deg(gap / radius)
	var at: float = from_deg
	while at < to_deg:
		var end: float = minf(to_deg, at + dash_deg)
		_arc_band(verts, indices, radius - width * 0.5, radius + width * 0.5, at, end)
		at = end + gap_deg


## 扇形 / 扇环的填充。
static func sector_fill(min_r: float, max_r: float, angle_deg: float) -> ArrayMesh:
	var verts := PackedVector3Array()
	var indices := PackedInt32Array()
	_arc_band(verts, indices, maxf(0.0, min_r), max_r, -angle_deg * 0.5, angle_deg * 0.5)
	return _commit(verts, indices)


## 扇形 / 扇环的边线。dashed 用来区分敌我（不只靠颜色）。
static func sector_outline(min_r: float, max_r: float, angle_deg: float, width: float = 0.05, dashed: bool = false) -> ArrayMesh:
	var verts := PackedVector3Array()
	var indices := PackedInt32Array()
	var half: float = angle_deg * 0.5
	var full: bool = angle_deg >= 359.9
	var dash: float = 0.22
	var gap: float = 0.14
	if dashed:
		_dashed_arc(verts, indices, max_r, width, -half, half, dash, gap)
		if min_r > 0.01:
			_dashed_arc(verts, indices, min_r, width, -half, half, dash, gap)
		if not full:
			for s in [-1.0, 1.0]:
				_dashed_line(verts, indices, _p(min_r, half * s), _p(max_r, half * s), width, dash, gap)
	else:
		_arc_band(verts, indices, max_r - width * 0.5, max_r + width * 0.5, -half, half)
		if min_r > 0.01:
			_arc_band(verts, indices, min_r - width * 0.5, min_r + width * 0.5, -half, half)
		if not full:
			for s in [-1.0, 1.0]:
				_line_band(verts, indices, _p(min_r, half * s), _p(max_r, half * s), width)
	return _commit(verts, indices)


static func ring(radius: float, width: float = 0.05, dashed: bool = false) -> ArrayMesh:
	var verts := PackedVector3Array()
	var indices := PackedInt32Array()
	if dashed:
		_dashed_arc(verts, indices, radius, width, 0.0, 360.0, 0.2, 0.14)
	else:
		_arc_band(verts, indices, radius - width * 0.5, radius + width * 0.5, 0.0, 360.0)
	return _commit(verts, indices)


static func disc(radius: float) -> ArrayMesh:
	var verts := PackedVector3Array()
	var indices := PackedInt32Array()
	_arc_band(verts, indices, 0.0, radius, 0.0, 360.0)
	return _commit(verts, indices)


## 一圈任意形状的面：pts 是按顺序围成一圈的边界点，center 是圈内一点。
## 用来画“这一步能走到哪”——整圆被场地边缘截掉一部分之后的形状。
static func loop_fill(center: Vector3, pts: PackedVector3Array) -> ArrayMesh:
	var verts := PackedVector3Array()
	var indices := PackedInt32Array()
	var n: int = pts.size()
	if n < 3:
		return _commit(verts, indices)
	verts.append(center)
	verts.append_array(pts)
	for i in n:
		indices.append_array([0, 1 + i, 1 + (i + 1) % n])
	return _commit(verts, indices)


## 同一圈的描边：沿边界向内收 width 宽。
static func loop_outline(center: Vector3, pts: PackedVector3Array, width: float = 0.05) -> ArrayMesh:
	var verts := PackedVector3Array()
	var indices := PackedInt32Array()
	var n: int = pts.size()
	if n < 3:
		return _commit(verts, indices)
	var inner := PackedVector3Array()
	for q in pts:
		var back: Vector3 = center - q
		inner.append(q + back.normalized() * minf(width, back.length()))
	for i in n:
		var j: int = (i + 1) % n
		_quad(verts, indices, inner[i], pts[i], pts[j], inner[j])
	return _commit(verts, indices)


## 从 a 到 b 的路径线（局部坐标，XZ 平面）。
static func path_line(a: Vector3, b: Vector3, width: float = 0.06, dashed: bool = false) -> ArrayMesh:
	var verts := PackedVector3Array()
	var indices := PackedInt32Array()
	if dashed:
		_dashed_line(verts, indices, a, b, width, 0.2, 0.14)
	else:
		_line_band(verts, indices, a, b, width)
	return _commit(verts, indices)


## 朝 +X 的箭头，尖端在 (tip, 0)。
static func arrow(tip: float, length: float = 0.36, width: float = 0.3) -> ArrayMesh:
	var verts := PackedVector3Array([
		Vector3(tip, 0, 0), Vector3(tip - length, 0, -width * 0.5), Vector3(tip - length, 0, width * 0.5),
	])
	return _commit(verts, PackedInt32Array([0, 1, 2]))


## 轴对齐矩形的边框（障碍的扩展范围等）。
static func rect_outline(w: float, h: float, width: float = 0.04, dashed: bool = true) -> ArrayMesh:
	var verts := PackedVector3Array()
	var indices := PackedInt32Array()
	var c: Array = [Vector3(-w / 2, 0, -h / 2), Vector3(w / 2, 0, -h / 2), Vector3(w / 2, 0, h / 2), Vector3(-w / 2, 0, h / 2)]
	for i in 4:
		if dashed:
			_dashed_line(verts, indices, c[i], c[(i + 1) % 4], width, 0.18, 0.12)
		else:
			_line_band(verts, indices, c[i], c[(i + 1) % 4], width)
	return _commit(verts, indices)
