class_name ArenaView
extends Node3D
## 战斗的三维表现：固定俯视正交相机、圆场、角色、地面范围与回合演出。
## 这里的一切只读取规则层算好的结果；跳过或加速动画都不会改变结果。

signal hp_shown(actor_id: String, hp: int)
signal float_text(world: Vector3, text: String, color: Color)

var camera: Camera3D
var sfx: Sfx
var shake_enabled: bool = true
var flash_enabled: bool = true
var playing: bool = false
## 场地在屏幕上可用的区域（留出界面）。x/y/w/h 都是 0..1 的比例。
var view_frac: Rect2 = Rect2(0.02, 0.09, 0.74, 0.70)

var _radius: float = 6.0
var _actors: Dictionary = {}
var _world: Node3D
var _actor_root: Node3D
var _intent_root: Node3D
var _preview_root: Node3D
var _fx_root: Node3D
var _preview_key: String = ""
var _skip: bool = false
var _cam_base: Vector3
var _pitch: float = 50.0


func _ready() -> void:
	_pitch = float(Content.config()["presentation"]["camera_pitch_degrees"])
	camera = Camera3D.new()
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.near = 0.1
	camera.far = 200.0
	add_child(camera)
	camera.make_current()

	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = UIKit.PAPER
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("fffdf8")
	env.ambient_light_energy = 0.64
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-52, 148, 0)
	# 兼容渲染器里平行光的实际亮度约是 energy 的 4.85 倍（实测），所以数值很小
	sun.light_energy = 0.08
	sun.light_color = Color("fff8ea")
	sun.shadow_enabled = true
	sun.shadow_opacity = 0.45
	sun.directional_shadow_max_distance = 60.0
	add_child(sun)

	_world = Node3D.new()
	add_child(_world)
	_actor_root = Node3D.new()
	add_child(_actor_root)
	_intent_root = Node3D.new()
	add_child(_intent_root)
	_preview_root = Node3D.new()
	add_child(_preview_root)
	_fx_root = Node3D.new()
	add_child(_fx_root)
	get_viewport().size_changed.connect(fit_camera)


# ---------- 搭建 ----------

func setup(snapshot: Dictionary) -> void:
	for root in [_world, _actor_root, _intent_root, _preview_root, _fx_root]:
		UIKit.clear(root)
	_actors.clear()
	_preview_key = ""
	var arena: Dictionary = snapshot["arena"]
	_radius = float(arena.get("radius", 6.0))
	if _radius <= 0.0:
		_radius = 6.0
	_build_arena(arena.get("theme", "court"), arena.get("obstacles", []), snapshot.get("node", ""))
	for a in snapshot["actors"]:
		var v := ActorView.new()
		_actor_root.add_child(v)
		v.setup(a)
		_actors[a["id"]] = v
	sync(snapshot)
	fit_camera()


## 立即把所有角色摆到快照里的位置。
func sync(snapshot: Dictionary) -> void:
	for a in snapshot["actors"]:
		var v: ActorView = _actors.get(a["id"])
		if v == null:
			continue
		v.reset_pose()
		v.place(a["pos"], float(a["facing"]))
		v.set_down(not bool(a["alive"]))


func actor_view(id: String) -> ActorView:
	return _actors.get(id)


func fit_camera() -> void:
	if camera == null or not is_inside_tree():
		return
	var vp: Vector2 = get_viewport().get_visible_rect().size
	if vp.x < 2.0 or vp.y < 2.0:
		return
	var margin: float = float(Content.config()["presentation"]["camera_margin"])
	var pitch: float = deg_to_rad(_pitch)
	var need_w: float = _radius * 2.0 + margin
	var need_h: float = _radius * 2.0 * sin(pitch) + margin + 1.5 * cos(pitch)
	var avail: Rect2 = Rect2(view_frac.position * vp, view_frac.size * vp)
	var upp: float = maxf(need_w / avail.size.x, need_h / avail.size.y)
	camera.size = upp * vp.y
	var dist: float = 40.0
	var base: Vector3 = Vector3(0, sin(pitch) * dist, -cos(pitch) * dist)
	camera.look_at_from_position(base, Vector3.ZERO, Vector3.UP)
	# 把场地中心挪到可用区域的中心（稍微偏下，给人物的高度留空）
	var want: Vector2 = avail.get_center() + Vector2(0, 0.6 * cos(pitch) / upp * 0.5)
	var off: Vector2 = want - vp * 0.5
	camera.position = base - camera.global_basis.x * off.x * upp + camera.global_basis.y * off.y * upp
	_cam_base = camera.position


func screen_to_rule(screen: Vector2) -> Array:
	var origin: Vector3 = camera.project_ray_origin(screen)
	var dir: Vector3 = camera.project_ray_normal(screen)
	if absf(dir.y) < 0.0001:
		return [0.0, 0.0]
	var t: float = -origin.y / dir.y
	return Geom.from3(origin + dir * t)


func rule_to_screen(p: Array, height: float = 0.0) -> Vector2:
	return camera.unproject_position(Geom.to3(p, height))


func world_to_screen(w: Vector3) -> Vector2:
	return camera.unproject_position(w)


# ---------- 场地与布景 ----------

func _box(size: Vector3, pos: Vector3, color: Color, yaw: float = 0.0, shadows: bool = true) -> MeshInstance3D:
	var mesh := BoxMesh.new()
	mesh.size = size
	return _solid(mesh, pos, color, yaw, shadows)


func _cyl(r_top: float, r_bottom: float, height: float, pos: Vector3, color: Color, shadows: bool = true) -> MeshInstance3D:
	var mesh := CylinderMesh.new()
	mesh.top_radius = r_top
	mesh.bottom_radius = r_bottom
	mesh.height = height
	mesh.radial_segments = 12
	return _solid(mesh, pos, color, 0.0, shadows)


func _solid(mesh: Mesh, pos: Vector3, color: Color, yaw: float, shadows: bool) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = 1.0
	m.metallic_specular = 0.0
	mi.material_override = m
	mi.position = pos
	mi.rotation.y = yaw
	if not shadows:
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_world.add_child(mi)
	return mi


func _build_arena(theme: String, obstacles: Array, node_id: String) -> void:
	var palette: Dictionary = {
		"court": {"out": Color("cdc3ab"), "floor": Color("e4dcc8"), "line": Color(UIKit.INK, 0.12)},
		"bamboo": {"out": Color("b7c19f"), "floor": Color("ded8c0"), "line": Color(UIKit.INK, 0.10)},
		"bridge": {"out": Color("c8c0aa"), "floor": Color("e0d6bf"), "line": Color(UIKit.INK, 0.12)},
		"summit": {"out": Color("d3d8db"), "floor": Color("e3dfd6"), "line": Color(UIKit.INK, 0.14)},
	}
	var pal: Dictionary = palette.get(theme, palette["court"])
	var out_mesh := PlaneMesh.new()
	out_mesh.size = Vector2(120, 120)
	var outside: MeshInstance3D = _solid(out_mesh, Vector3(0, -0.03, 0), pal["out"], 0.0, false)
	outside.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var floor_mesh := CylinderMesh.new()
	floor_mesh.top_radius = _radius
	floor_mesh.bottom_radius = _radius
	floor_mesh.height = 0.04
	floor_mesh.radial_segments = 96
	_solid(floor_mesh, Vector3(0, -0.02, 0), pal["floor"], 0.0, false)
	# 场地边界与地面纹理线
	_world.add_child(Shapes.mesh_instance(Shapes.ring(_radius, 0.09), UIKit.INK, 1, 0.012))
	for frac in [0.34, 0.67]:
		_world.add_child(Shapes.mesh_instance(Shapes.ring(_radius * frac, 0.03), pal["line"], 1, 0.008))
	for i in 8:
		var a: float = TAU * i / 8.0 + 0.2
		var line: Mesh = Shapes.path_line(Vector3(cos(a), 0, sin(a)) * _radius * 0.34, Vector3(cos(a), 0, sin(a)) * _radius, 0.03)
		_world.add_child(Shapes.mesh_instance(line, pal["line"], 1, 0.008))

	for ob in obstacles:
		var w: float = float(ob["w"])
		var h: float = float(ob["h"])
		_box(Vector3(w, 1.1, h), Vector3(float(ob["x"]), 0.55, float(ob["y"])), Color("6b6257"))
		# 路径判定用的扩展范围
		var grow: float = Content.actor_radius() * 2.0
		var outline: MeshInstance3D = Shapes.mesh_instance(Shapes.rect_outline(w + grow, h + grow), Color(UIKit.INK, 0.6), 2, 0.015)
		outline.position = Vector3(float(ob["x"]), 0.015, float(ob["y"]))
		_world.add_child(outline)

	var rng := RandomNumberGenerator.new()
	rng.seed = hash(theme + node_id)
	match theme:
		"bamboo":
			_decor_bamboo(rng)
		"bridge":
			_decor_bridge(rng)
		"summit":
			_decor_summit(rng)
		_:
			_decor_court(rng)


## 布景只放在场外，装饰不参与规则。相机在南侧（-z），高的东西放北半边。
func _decor_bamboo(rng: RandomNumberGenerator) -> void:
	for i in 46:
		var a: float = rng.randf_range(0.0, TAU)
		var d: float = _radius + rng.randf_range(0.8, 5.5)
		var pos := Vector3(cos(a) * d, 0, sin(a) * d)
		var tall: bool = pos.z > -_radius * 0.2
		var h: float = rng.randf_range(3.0, 5.6) if tall else rng.randf_range(0.3, 0.7)
		var green := Color("6f8f57").lerp(Color("8fa86a"), rng.randf())
		var stalk: MeshInstance3D = _cyl(0.05, 0.07, h, pos + Vector3(0, h * 0.5, 0), green)
		stalk.rotation.z = rng.randf_range(-0.06, 0.06)
		stalk.rotation.x = rng.randf_range(-0.06, 0.06)
		if tall:
			for j in 3:
				var leaf := SphereMesh.new()
				leaf.radius = rng.randf_range(0.35, 0.6)
				leaf.height = leaf.radius * 0.7
				_solid(leaf, pos + Vector3(rng.randf_range(-0.4, 0.4), h - 0.3 * j - 0.1, rng.randf_range(-0.4, 0.4)),
					Color("7fa063").lerp(Color("a3b97c"), rng.randf()), 0.0, true)
	for i in 7:
		var a2: float = rng.randf_range(0.0, TAU)
		var d2: float = _radius + rng.randf_range(0.5, 2.0)
		var rock := SphereMesh.new()
		rock.radius = rng.randf_range(0.25, 0.5)
		rock.height = rock.radius * 1.1
		_solid(rock, Vector3(cos(a2) * d2, 0.1, sin(a2) * d2), Color("9a9488"), 0.0, true)


func _decor_court(rng: RandomNumberGenerator) -> void:
	var wall := Color("d8d0bd")
	var wood := Color("6a4a34")
	var tile := Color("4f4a45")
	var z: float = _radius + 3.0
	_box(Vector3(_radius * 2.0 + 10.0, 2.2, 0.5), Vector3(0, 1.1, z), wall)
	_box(Vector3(_radius * 2.0 + 10.4, 0.25, 0.9), Vector3(0, 2.3, z), tile)
	# 门与匾
	_box(Vector3(2.6, 2.0, 0.6), Vector3(0, 1.0, z - 0.05), wood)
	_box(Vector3(1.6, 0.5, 0.1), Vector3(0, 2.75, z - 0.3), Color("2b2622"))
	for sx in [-1.0, 1.0]:
		_cyl(0.16, 0.16, 2.6, Vector3(1.6 * sx, 1.3, z - 0.3), UIKit.CINNABAR_DARK)
		# 灯笼
		_cyl(0.04, 0.04, 2.0, Vector3((_radius + 1.2) * sx, 1.0, _radius * 0.55), wood)
		_cyl(0.2, 0.2, 0.42, Vector3((_radius + 1.2) * sx, 2.1, _radius * 0.55), UIKit.CINNABAR)
		# 兵器架
		var rx: float = (_radius + 1.6) * sx
		_box(Vector3(0.1, 1.3, 0.1), Vector3(rx, 0.65, -0.9), wood)
		_box(Vector3(0.1, 1.3, 0.1), Vector3(rx, 0.65, 0.9), wood)
		_box(Vector3(0.08, 0.08, 2.0), Vector3(rx, 1.1, 0), wood)
		for k in 4:
			var pole: MeshInstance3D = _cyl(0.025, 0.025, 1.9, Vector3(rx + 0.12 * sx, 0.95, -0.6 + 0.4 * k), Color("8c7a5e"))
			pole.rotation.z = 0.18 * sx
	for i in 5:
		var jar_x: float = rng.randf_range(-_radius, _radius)
		_cyl(0.22, 0.3, 0.5, Vector3(jar_x, 0.25, z - 0.9), Color("7a6a58"))


func _decor_bridge(rng: RandomNumberGenerator) -> void:
	var wood := Color("7a5a3e")
	var dark := Color("5a4330")
	var z0: float = _radius + 1.0
	# 水渠与旧桥
	_box(Vector3(60, 0.02, 3.0), Vector3(0, -0.02, z0 + 1.5), Color("9fb3b8"), 0.0, false)
	_box(Vector3(2.4, 0.18, 3.6), Vector3(0, 0.12, z0 + 1.5), wood)
	for sx in [-1.0, 1.0]:
		for k in 4:
			_cyl(0.06, 0.06, 0.8, Vector3(1.15 * sx, 0.5, z0 - 0.1 + 1.1 * k), dark)
		_box(Vector3(0.07, 0.07, 3.5), Vector3(1.15 * sx, 0.85, z0 + 1.5), dark)
	# 院墙与杂物
	for sx in [-1.0, 1.0]:
		_box(Vector3(0.4, 1.5, _radius * 1.5), Vector3((_radius + 2.4) * sx, 0.75, _radius * 0.3), Color("d6cdb8"))
		_box(Vector3(0.7, 0.2, _radius * 1.5 + 0.3), Vector3((_radius + 2.4) * sx, 1.6, _radius * 0.3), Color("4f4a45"))
	for i in 9:
		var side: float = -1.0 if i % 2 == 0 else 1.0
		var px: float = (_radius + rng.randf_range(0.9, 1.9)) * side
		var pz: float = rng.randf_range(-_radius * 0.2, _radius * 0.9)
		if rng.randf() < 0.5:
			_box(Vector3(0.7, 0.6, 0.7), Vector3(px, 0.3, pz), Color("8a6c4c"), rng.randf_range(0.0, 1.0))
		else:
			_cyl(0.2, 0.28, 0.6, Vector3(px, 0.3, pz), Color("6b5c4d"))
	# 岸边的柳
	for sx in [-1.0, 1.0]:
		var tx: float = (_radius * 0.75) * sx
		_cyl(0.12, 0.18, 2.6, Vector3(tx, 1.3, z0 + 3.8), Color("5d4a38"))
		var crown := SphereMesh.new()
		crown.radius = 1.3
		crown.height = 1.7
		_solid(crown, Vector3(tx, 3.0, z0 + 3.8), Color("93a878"), 0.0, true)


func _decor_summit(rng: RandomNumberGenerator) -> void:
	# 远山
	for i in 7:
		var px: float = -18.0 + 6.0 * i + rng.randf_range(-1.5, 1.5)
		var h: float = rng.randf_range(5.0, 10.0)
		_cyl(0.0, rng.randf_range(3.5, 6.0), h, Vector3(px, h * 0.5 - 0.5, _radius + rng.randf_range(9.0, 14.0)),
			Color("aab4ba").lerp(Color("c3cbd0"), rng.randf()), false)
	# 台边的石块
	for i in 16:
		var a: float = TAU * i / 16.0 + rng.randf_range(-0.1, 0.1)
		var d: float = _radius + rng.randf_range(0.5, 1.2)
		var s: float = rng.randf_range(0.4, 0.9)
		var low: bool = sin(a) < -0.2
		_box(Vector3(s, s * (0.4 if low else rng.randf_range(0.7, 1.4)), s), Vector3(cos(a) * d, 0.2, sin(a) * d),
			Color("8f8c86").lerp(Color("a9a59c"), rng.randf()), rng.randf_range(0.0, 1.5))
	# 问锋会的旗
	for a_deg in [35.0, 90.0, 145.0]:
		var a2: float = deg_to_rad(a_deg)
		var p := Vector3(cos(a2), 0, sin(a2)) * (_radius + 1.8)
		_cyl(0.05, 0.05, 4.2, p + Vector3(0, 2.1, 0), Color("4a3a2c"))
		_box(Vector3(0.9, 1.5, 0.04), p + Vector3(0.5, 3.3, 0), UIKit.CINNABAR)


# ---------- 敌方意图 ----------

## FULL：终点、路径、最终朝向、攻击区域。CATEGORY：只标出敌人当前位置（类别由界面文字说明）。
## 只改变显示，不改变任何状态。
func show_intents(snapshot: Dictionary, locked: Dictionary, mode: String) -> void:
	UIKit.clear(_intent_root)
	if mode != "FULL":
		return
	var r: float = Content.actor_radius()
	var col: Color = UIKit.CINNABAR
	for a in Rules.living(snapshot, 1):
		var cmd: Dictionary = locked.get(a["id"], {})
		if cmd.is_empty():
			continue
		var from3: Vector3 = Geom.to3(a["pos"])
		if cmd["kind"] == Rules.DEFEND:
			var g: MeshInstance3D = Shapes.mesh_instance(Shapes.ring(r + 0.2, 0.06, true), UIKit.GOLD, 3, 0.02)
			g.position = from3 + Vector3(0, 0.02, 0)
			_intent_root.add_child(g)
			continue
		var tid: String = cmd.get("technique_id", "")
		var dest: Array = cmd["destination"]
		var to3: Vector3 = Geom.to3(dest)
		if from3.distance_to(to3) > 0.02:
			_intent_root.add_child(Shapes.mesh_instance(Shapes.path_line(from3, to3, 0.05, true), Color(col, 0.75), 3, 0.02))
		var ghost: MeshInstance3D = Shapes.mesh_instance(Shapes.ring(r, 0.04, true), Color(col, 0.9), 3, 0.02)
		ghost.position = to3 + Vector3(0, 0.02, 0)
		_intent_root.add_child(ghost)
		var profile: Dictionary = Rules.attack_profile(a, cmd["kind"], tid)
		if profile.is_empty():
			continue
		var holder := Node3D.new()
		holder.position = to3
		holder.rotation.y = Geom.yaw_of(float(cmd["facing_degrees"]))
		_intent_root.add_child(holder)
		var mn: float = float(profile["min_range"])
		var mx: float = float(profile["max_range"])
		var ang: float = float(profile["angle"])
		holder.add_child(Shapes.mesh_instance(Shapes.sector_fill(mn, mx, ang), Color(col, 0.16), 2, 0.016))
		holder.add_child(Shapes.mesh_instance(Shapes.sector_outline(mn, mx, ang, 0.045, true), Color(col, 0.85), 3, 0.02))
		holder.add_child(Shapes.mesh_instance(Shapes.arrow(minf(mx, mn + (mx - mn) * 0.5 + 0.3), 0.3, 0.26), Color(col, 0.85), 3, 0.02))


# ---------- 玩家预览 ----------

## p: {start, move_limit, dest, facing, profile, show_sector, legal, hits: [[x,y], ...], step}
func show_preview(p: Dictionary) -> void:
	var key: String = JSON.stringify(p)
	if key == _preview_key:
		return
	_preview_key = key
	UIKit.clear(_preview_root)
	if p.is_empty():
		return
	var r: float = Content.actor_radius()
	var col: Color = UIKit.INDIGO if bool(p.get("legal", true)) else UIKit.INK_FAINT
	var start3: Vector3 = Geom.to3(p["start"])
	var limit: float = float(p.get("move_limit", 0.0))
	if limit > 0.01 and p.get("step", "DEST") == "DEST":
		# 白色的一圈 = 这一步能走到的范围；落点定下来之后就收起
		var reach: PackedVector3Array = _reach_points(p["start"], limit)
		_preview_root.add_child(Shapes.mesh_instance(Shapes.loop_fill(start3, reach), Color(1, 1, 1, 0.36), 1, 0.014))
		_preview_root.add_child(Shapes.mesh_instance(Shapes.loop_outline(start3, reach, 0.08), Color(1, 1, 1, 0.95), 4, 0.022))
		_preview_root.add_child(Shapes.mesh_instance(Shapes.loop_outline(start3, reach, 0.02), Color(UIKit.INK_SOFT, 0.55), 4, 0.023))
	var dest: Array = p.get("dest", p["start"])
	var dest3: Vector3 = Geom.to3(dest)
	if start3.distance_to(dest3) > 0.02:
		_preview_root.add_child(Shapes.mesh_instance(Shapes.path_line(start3, dest3, 0.06), Color(col, 0.9), 5, 0.026))
		var ghost: MeshInstance3D = Shapes.mesh_instance(Shapes.ring(r, 0.05), col, 5, 0.026)
		ghost.position = dest3 + Vector3(0, 0.026, 0)
		_preview_root.add_child(ghost)
	var profile: Dictionary = p.get("profile", {})
	if not profile.is_empty() and bool(p.get("show_sector", true)):
		var holder := Node3D.new()
		holder.position = dest3
		holder.rotation.y = Geom.yaw_of(float(p.get("facing", 0)))
		_preview_root.add_child(holder)
		var mn: float = float(profile["min_range"])
		var mx: float = float(profile["max_range"])
		var ang: float = float(profile["angle"])
		var solid: bool = p.get("step", "") != "DEST"
		holder.add_child(Shapes.mesh_instance(Shapes.sector_fill(mn, mx, ang), Color(col, 0.26 if solid else 0.13), 4, 0.024))
		holder.add_child(Shapes.mesh_instance(Shapes.sector_outline(mn, mx, ang, 0.055), Color(col, 1.0 if solid else 0.6), 5, 0.028))
		holder.add_child(Shapes.mesh_instance(Shapes.arrow(minf(mx, mn + (mx - mn) * 0.5 + 0.3), 0.34, 0.3), col, 5, 0.028))
	for hp in p.get("hits", []):
		var mark: MeshInstance3D = Shapes.mesh_instance(Shapes.ring(r + 0.14, 0.07), UIKit.GOLD, 6, 0.03)
		mark.position = Geom.to3(hp) + Vector3(0, 0.03, 0)
		_preview_root.add_child(mark)


## 以起点为圆心、半径 limit 的圆，去掉场地外面的部分（场地按“圆心能到的范围”算，即半径减去角色半径）。
## 返回围成一圈的边界点（规则坐标）。只用于显示；合法性仍由规则层判定。arena_radius <= 0 表示没有边界。
static func reach_outline(start: Array, limit: float, arena_radius: float, actor_radius: float, steps: int = 120) -> Array:
	var pts: Array = []
	var px: float = float(start[0])
	var py: float = float(start[1])
	var inner: float = arena_radius - actor_radius
	for i in steps:
		var a: float = TAU * float(i) / float(steps)
		var dx: float = cos(a)
		var dy: float = sin(a)
		var t: float = limit
		if arena_radius > 0.0:
			# 从起点沿这个方向走到场地边缘的距离
			var b: float = px * dx + py * dy
			var edge: float = -b + sqrt(maxf(0.0, b * b - (px * px + py * py) + inner * inner))
			t = clampf(edge, 0.0, limit)
		pts.append([px + dx * t, py + dy * t])
	return pts


func _reach_points(start: Array, limit: float) -> PackedVector3Array:
	var out := PackedVector3Array()
	for q in reach_outline(start, limit, _radius, Content.actor_radius()):
		out.append(Geom.to3(q))
	return out


func clear_overlays() -> void:
	UIKit.clear(_intent_root)
	UIKit.clear(_preview_root)
	_preview_key = ""


# ---------- 回合演出 ----------

func request_skip() -> void:
	if playing:
		_skip = true


func _wait(seconds: float) -> void:
	var left: float = seconds
	while left > 0.0 and not _skip:
		await get_tree().process_frame
		left -= get_process_delta_time()


## 头顶飘字。位置只给出头顶一点；多条之间怎么错开由界面层处理。
func _float(id: String, text: String, color: Color, lift: float = 2.3) -> void:
	var v: ActorView = _actors.get(id)
	if v == null:
		return
	float_text.emit(v.position + Vector3(0, lift, 0), text, color)


## 按事件播放一回合。结果早已由规则层确定并保存，这里只负责表现。
func play_round(events: Array, end_state: Dictionary, speed: float) -> void:
	playing = true
	_skip = false
	clear_overlays()
	var pc: Dictionary = Content.config()["presentation"]
	var k: float = 1.0 / maxf(0.25, speed)
	var move_t: float = float(pc["move_time"]) * k
	var attack_t: float = float(pc["attack_time"]) * k
	var impact_t: float = float(pc["impact_time"]) * k

	# 1. 所有人同时就位
	var moved: bool = false
	for e in events:
		if e["t"] != "ACTION":
			continue
		var v: ActorView = _actors.get(e["actor"])
		if v == null:
			continue
		if e["kind"] == Rules.DEFEND:
			v.play_defend(move_t)
		else:
			v.play_move(e["to"], float(e["facing"]), move_t)
			if Geom.dist(e["from"], e["to"]) > 0.05:
				moved = true
			if e["technique"] != "":
				_float(e["actor"], Content.name_of(e["technique"]), UIKit.INK)
	if moved and sfx != null:
		sfx.play("step")
	await _wait(move_t)

	# 2. 出手
	var attacked: bool = false
	for e in events:
		if e["t"] == "ATTACK":
			var v: ActorView = _actors.get(e["actor"])
			if v == null:
				continue
			if bool(e["held"]):
				_float(e["actor"], "未放箭", UIKit.INK_SOFT)
				continue
			attacked = true
			var profile: Dictionary = e["profile"]
			v.play_attack(attack_t, int(profile["max_targets"]) != 1)
			_flash_sector(e["origin"], float(e["facing"]), profile, v.team)
			if v.weapon_id == "W_BOW":
				if e["targets"].is_empty():
					var dir: Array = Geom.dir_of(float(e["facing"]))
					_arrow(e["origin"], [float(e["origin"][0]) + dir[0] * float(profile["max_range"]),
						float(e["origin"][1]) + dir[1] * float(profile["max_range"])], attack_t)
				for tid in e["targets"]:
					var tv: ActorView = _actors.get(tid)
					if tv != null:
						_arrow(e["origin"], Geom.from3(tv.position), attack_t)
				if sfx != null:
					sfx.play("bow")
			elif sfx != null:
				sfx.play("swing", 1.0, 0.9 if v.weapon_id == "W_SPEAR" else 1.1)
			if e["targets"].is_empty():
				_float(e["actor"], "落空", UIKit.INK_SOFT)
		elif e["t"] == "BOW" and bool(e["focus_cast"]):
			var bv: ActorView = _actors.get(e["actor"])
			if bv != null:
				bv.play_bow_tend(attack_t)
				_float(e["actor"], "凝弦", UIKit.GOLD)
				if sfx != null:
					sfx.play("qi")
	if attacked:
		await _wait(attack_t * 0.55)

	# 3. 伤害同时落下
	var hurt: bool = false
	var player_hurt: bool = false
	var totals: Dictionary = {}
	var blocked: Dictionary = {}
	for e in events:
		if e["t"] == "DAMAGE":
			totals[e["target"]] = int(totals.get(e["target"], 0)) + int(e["amount"])
			if float(e["def_mult"]) < 0.999:
				blocked[e["target"]] = true
	for id in totals:
		hurt = true
		var v: ActorView = _actors.get(id)
		if v != null:
			v.play_hit(impact_t, flash_enabled)
			if v.team == 0:
				player_hurt = true
		_float(id, "-%d" % int(totals[id]), UIKit.CINNABAR if not blocked.has(id) else UIKit.GOLD)
	if hurt and sfx != null:
		sfx.play("block" if blocked.size() == totals.size() else "hit")
	if player_hurt and shake_enabled and not _skip:
		_shake()
	for e in events:
		if e["t"] == "HP":
			hp_shown.emit(e["actor"], int(e["to"]))
		elif e["t"] == "DOWN":
			var dv: ActorView = _actors.get(e["actor"])
			if dv != null:
				dv.play_down(impact_t)
			if sfx != null:
				sfx.play("down")
	if hurt:
		await _wait(impact_t)
	await _wait(float(pc["settle_time"]) * k)

	UIKit.clear(_fx_root)
	camera.position = _cam_base
	sync(end_state)
	playing = false
	_skip = false


func _flash_sector(origin: Array, facing: float, profile: Dictionary, team: int) -> void:
	var col: Color = UIKit.INDIGO if team == 0 else UIKit.CINNABAR
	var mi: MeshInstance3D = Shapes.mesh_instance(
		Shapes.sector_fill(float(profile["min_range"]), float(profile["max_range"]), float(profile["angle"])), Color(col, 0.42), 4, 0.03)
	mi.position = Geom.to3(origin) + Vector3(0, 0.03, 0)
	mi.rotation.y = Geom.yaw_of(facing)
	_fx_root.add_child(mi)
	var mat: StandardMaterial3D = mi.material_override
	var tw: Tween = mi.create_tween()
	tw.tween_property(mat, "albedo_color:a", 0.0, 0.4)
	tw.tween_callback(mi.queue_free)


## 箭只是表现：伤害在它飞出之前已经由规则层确定。
func _arrow(from: Array, to: Array, duration: float) -> void:
	var mesh := BoxMesh.new()
	mesh.size = Vector3(0.6, 0.03, 0.03)
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	var m := StandardMaterial3D.new()
	m.albedo_color = UIKit.INK
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = m
	var a: Vector3 = Geom.to3(from, 1.0)
	var b: Vector3 = Geom.to3(to, 0.9)
	mi.position = a
	mi.rotation.y = Geom.yaw_of(float(Geom.facing_to(from, to, 0)))
	mi.visible = false
	_fx_root.add_child(mi)
	var tw: Tween = mi.create_tween()
	tw.tween_interval(duration * 0.5)
	tw.tween_callback(mi.show)
	tw.tween_property(mi, "position", b, maxf(0.06, duration * 0.3))
	tw.tween_callback(mi.queue_free)


func _shake() -> void:
	var tw: Tween = create_tween()
	for i in 4:
		var off: Vector3 = camera.global_basis.x * randf_range(-0.09, 0.09) + camera.global_basis.y * randf_range(-0.09, 0.09)
		tw.tween_property(camera, "position", _cam_base + off, 0.035)
	tw.tween_property(camera, "position", _cam_base, 0.04)
