class_name ActorView
extends Node3D
## 一名角色的三维表现：几何占位人形、兵器、地面判定圈。
## 只读取规则层给的位置与朝向；自身的动作全部是纯表现。

const ROBE_COLORS := {
	"PLAYER": Color("2f4a6b"),
	"E_SWORD": Color("8a735c"),
	"E_SPEAR": Color("76664f"),
	"E_GUARD": Color("4a4039"),
	"E_BOW": Color("6d7052"),
	"M_SWORD": Color("e6e0d0"),
	"M_SPEAR": Color("3a3531"),
	"M_BOW": Color("8a96a3"),
}
const SASH_COLORS := {
	"PLAYER": Color("f1ead9"),
	"E_SWORD": Color("b23a2c"),
	"E_SPEAR": Color("b23a2c"),
	"E_GUARD": Color("b23a2c"),
	"E_BOW": Color("b23a2c"),
	"M_SWORD": Color("4a7560"),
	"M_SPEAR": Color("a97a1f"),
	"M_BOW": Color("b23a2c"),
}

var actor_id: String = ""
var team: int = 0
var weapon_id: String = ""
var is_master: bool = false

var _body: Node3D          # 会做动作的部分（不含地面圈）
var _weapon: Node3D
var _bow_string: MeshInstance3D
var _ring: MeshInstance3D
var _guard_ring: MeshInstance3D
var _mats: Array = []      # 身体材质，受击闪白用
var _base_colors: Array = []
var _tween: Tween
var _down: bool = false


static func _mat(color: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = 0.9
	m.metallic_specular = 0.1
	return m


func _part(mesh: Mesh, color: Color, pos: Vector3, parent: Node3D, track: bool = true) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	var m: StandardMaterial3D = _mat(color)
	mi.material_override = m
	mi.position = pos
	parent.add_child(mi)
	if track:
		_mats.append(m)
		_base_colors.append(color)
	return mi


func setup(actor: Dictionary) -> void:
	actor_id = actor["id"]
	team = int(actor["team"])
	weapon_id = actor["weapon"]
	is_master = actor.get("kind", "") == "master"
	var template: String = actor.get("template", "PLAYER")
	var robe: Color = ROBE_COLORS.get(template, Color("7a6a58"))
	var sash: Color = SASH_COLORS.get(template, UIKit.CINNABAR)
	var skin := Color("e2c4a2")
	var hair := Color("1f1b18")
	var scale_k: float = _model_scale()

	# 地面判定圈：显示真实规则位置与半径。我方实心，敌方空心。
	var r: float = Content.actor_radius()
	var ring_color: Color = UIKit.INDIGO if team == 0 else UIKit.CINNABAR
	if team == 0:
		add_child(Shapes.mesh_instance(Shapes.disc(r), Color(ring_color, 0.55), 6, 0.03))
		_ring = Shapes.mesh_instance(Shapes.ring(r, 0.04), UIKit.PAPER_LIGHT, 7, 0.035)
	else:
		add_child(Shapes.mesh_instance(Shapes.disc(r), Color(UIKit.PAPER_LIGHT, 0.5), 6, 0.03))
		_ring = Shapes.mesh_instance(Shapes.ring(r, 0.05), ring_color, 7, 0.035)
	add_child(_ring)
	# 朝向标记：圈外的小三角
	add_child(Shapes.mesh_instance(Shapes.arrow(r + 0.24, 0.18, 0.2), ring_color, 7, 0.035))
	# 防御时亮起的外圈
	_guard_ring = Shapes.mesh_instance(Shapes.ring(r + 0.16, 0.07), UIKit.GOLD, 8, 0.04)
	_guard_ring.visible = false
	add_child(_guard_ring)

	_body = Node3D.new()
	_body.scale = Vector3.ONE * scale_k
	add_child(_body)

	# 布衣：上窄下宽的袍身
	var robe_mesh := CylinderMesh.new()
	robe_mesh.top_radius = 0.17
	robe_mesh.bottom_radius = 0.27
	robe_mesh.height = 0.98
	robe_mesh.radial_segments = 16
	_part(robe_mesh, robe, Vector3(0, 0.49, 0), _body)
	# 肩
	var chest := SphereMesh.new()
	chest.radius = 0.2
	chest.height = 0.34
	_part(chest, robe, Vector3(0, 0.98, 0), _body)
	# 腰封
	var sash_mesh := CylinderMesh.new()
	sash_mesh.top_radius = 0.215
	sash_mesh.bottom_radius = 0.225
	sash_mesh.height = 0.1
	sash_mesh.radial_segments = 16
	_part(sash_mesh, sash, Vector3(0, 0.66, 0), _body, false)
	# 头与束发
	var head := SphereMesh.new()
	head.radius = 0.14
	head.height = 0.28
	_part(head, skin, Vector3(0.01, 1.24, 0), _body)
	var hair_cap := SphereMesh.new()
	hair_cap.radius = 0.145
	hair_cap.height = 0.2
	_part(hair_cap, hair, Vector3(-0.025, 1.3, 0), _body, false)
	var bun := SphereMesh.new()
	bun.radius = 0.065
	bun.height = 0.13
	_part(bun, hair, Vector3(-0.05, 1.42, 0), _body, false)
	if is_master:
		# 高手：发带
		var band := CylinderMesh.new()
		band.top_radius = 0.07
		band.bottom_radius = 0.07
		band.height = 0.03
		_part(band, sash, Vector3(-0.05, 1.37, 0), _body, false)

	_weapon = Node3D.new()
	_body.add_child(_weapon)
	_build_weapon()


func _build_weapon() -> void:
	var steel := Color("c9c9c4")
	var wood := Color("5a4330")
	match weapon_id:
		"W_SWORD":
			_weapon.position = Vector3(0.18, 0.86, 0.24)
			_weapon.rotation = Vector3(0, 0, deg_to_rad(18))
			var blade := BoxMesh.new()
			blade.size = Vector3(0.82, 0.022, 0.06)
			_part(blade, steel, Vector3(0.5, 0, 0), _weapon, false)
			var guard := BoxMesh.new()
			guard.size = Vector3(0.04, 0.05, 0.18)
			_part(guard, Color("a97a1f"), Vector3(0.08, 0, 0), _weapon, false)
			var grip := BoxMesh.new()
			grip.size = Vector3(0.16, 0.035, 0.04)
			_part(grip, wood, Vector3(-0.02, 0, 0), _weapon, false)
		"W_SPEAR":
			_weapon.position = Vector3(0.0, 0.92, 0.26)
			_weapon.rotation = Vector3(0, 0, deg_to_rad(6))
			var shaft := CylinderMesh.new()
			shaft.top_radius = 0.022
			shaft.bottom_radius = 0.022
			shaft.height = 2.2
			var sm: MeshInstance3D = _part(shaft, wood, Vector3(0.55, 0, 0), _weapon, false)
			sm.rotation.z = deg_to_rad(-90)
			var tip := CylinderMesh.new()
			tip.top_radius = 0.0
			tip.bottom_radius = 0.05
			tip.height = 0.26
			var tm: MeshInstance3D = _part(tip, steel, Vector3(1.78, 0, 0), _weapon, false)
			tm.rotation.z = deg_to_rad(-90)
			var tassel := SphereMesh.new()
			tassel.radius = 0.06
			tassel.height = 0.12
			_part(tassel, UIKit.CINNABAR, Vector3(1.6, -0.03, 0), _weapon, false)
		"W_BOW":
			_weapon.position = Vector3(0.3, 0.95, -0.22)
			# 竖握的弓：弓臂在 XY 平面里向前鼓出
			var seg := BoxMesh.new()
			seg.size = Vector3(0.035, 0.22, 0.04)
			for i in 6:
				var a: float = deg_to_rad(-55.0 + 22.0 * i)
				var m: MeshInstance3D = _part(seg, wood, Vector3(cos(a) * 0.3 - 0.3, sin(a) * 0.62, 0), _weapon, false)
				m.rotation.z = a
			var string_mesh := CylinderMesh.new()
			string_mesh.top_radius = 0.006
			string_mesh.bottom_radius = 0.006
			string_mesh.height = 1.02
			_bow_string = _part(string_mesh, Color("efe8d6"), Vector3(-0.13, 0, 0), _weapon, false)
			# 背上的箭囊
			var quiver := CylinderMesh.new()
			quiver.top_radius = 0.05
			quiver.bottom_radius = 0.04
			quiver.height = 0.42
			var qm: MeshInstance3D = _part(quiver, Color("7a2a20"), Vector3(-0.45, -0.05, 0.22), _weapon, false)
			qm.rotation.z = deg_to_rad(-20)


## 模型比规则判定圈略大一些，只为看得清；真实大小以地面的圈为准。
func _model_scale() -> float:
	return 1.42 if is_master else 1.28


# ---------- 位置 ----------

func place(pos: Array, facing: float) -> void:
	position = Geom.to3(pos)
	rotation.y = Geom.yaw_of(facing)


func set_down(down: bool, instant: bool = true) -> void:
	_down = down
	if instant:
		_kill()
		_body.rotation = Vector3(0, 0, deg_to_rad(-88)) if down else Vector3.ZERO
		_body.position = Vector3(0, 0.12, 0) if down else Vector3.ZERO
		_ring.visible = not down
		_guard_ring.visible = false


func is_down() -> bool:
	return _down


func _kill() -> void:
	if _tween != null and _tween.is_valid():
		_tween.kill()
	_tween = null


func reset_pose() -> void:
	_kill()
	_guard_ring.visible = false
	_restore_colors()
	if not _down:
		_body.position = Vector3.ZERO
		_body.rotation = Vector3.ZERO
		_body.scale = Vector3.ONE * _model_scale()
	_weapon_rest()


func _weapon_rest() -> void:
	match weapon_id:
		"W_SWORD":
			_weapon.rotation = Vector3(0, 0, deg_to_rad(18))
		"W_SPEAR":
			_weapon.rotation = Vector3(0, 0, deg_to_rad(6))
			_weapon.position = Vector3(0.0, 0.92, 0.26)
		"W_BOW":
			if _bow_string != null:
				_bow_string.position.x = -0.13


# ---------- 动作（纯表现） ----------

## 走到新位置并转向。返回补间，调用方决定是否等待。
func play_move(to: Array, facing: float, duration: float) -> void:
	var target: Vector3 = Geom.to3(to)
	var yaw: float = Geom.yaw_of(facing)
	# 走最短的转向
	var cur: float = rotation.y
	yaw = cur + wrapf(yaw - cur, -PI, PI)
	_kill()
	_tween = create_tween().set_parallel(true)
	_tween.tween_property(self, "position", target, duration).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	_tween.tween_property(self, "rotation:y", yaw, minf(duration, 0.22))
	if position.distance_to(target) > 0.05:
		# 迈步的起伏
		var bob: Tween = create_tween()
		var steps: int = clampi(int(position.distance_to(target) / 0.7), 1, 5)
		for i in steps:
			bob.tween_property(_body, "position:y", 0.07, duration / steps * 0.5)
			bob.tween_property(_body, "position:y", 0.0, duration / steps * 0.5)


func play_defend(duration: float) -> void:
	_guard_ring.visible = true
	var tw: Tween = create_tween()
	tw.tween_property(_body, "scale:y", 0.86 * _body.scale.x, duration * 0.3)
	tw.tween_interval(duration * 0.4)
	tw.tween_property(_body, "scale:y", _body.scale.x, duration * 0.3)


func play_attack(duration: float, sweeping: bool) -> void:
	_kill()
	_tween = create_tween()
	match weapon_id:
		"W_SWORD":
			var from: float = deg_to_rad(70 if sweeping else 50)
			var to: float = deg_to_rad(-80 if sweeping else -45)
			_weapon.rotation = Vector3(0, from, deg_to_rad(4))
			_tween.set_parallel(true)
			_tween.tween_property(_weapon, "rotation:y", to, duration * 0.45).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
			_tween.tween_property(_body, "position:x", 0.16, duration * 0.3)
			_tween.chain().tween_property(_body, "position:x", 0.0, duration * 0.4)
		"W_SPEAR":
			if sweeping:
				_weapon.rotation = Vector3(0, deg_to_rad(80), 0)
				_tween.tween_property(_weapon, "rotation:y", deg_to_rad(-80), duration * 0.55).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
			else:
				_weapon.rotation = Vector3.ZERO
				_tween.tween_property(_weapon, "position:x", 0.75, duration * 0.3).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
				_tween.tween_property(_weapon, "position:x", 0.0, duration * 0.45)
		"W_BOW":
			# 拉弓、放箭
			if _bow_string != null:
				_tween.tween_property(_bow_string, "position:x", -0.42, duration * 0.5)
				_tween.tween_property(_bow_string, "position:x", -0.13, duration * 0.08)
	_tween.chain().tween_callback(_weapon_rest)


## 弓：只拉开又松回（整弦或凝弦的表现）。
func play_bow_tend(duration: float) -> void:
	if _bow_string == null:
		return
	var tw: Tween = create_tween()
	tw.tween_property(_bow_string, "position:x", -0.3, duration * 0.5)
	tw.tween_property(_bow_string, "position:x", -0.13, duration * 0.5)


func play_hit(duration: float, flash: bool) -> void:
	if flash:
		for m in _mats:
			m.albedo_color = Color(1, 0.96, 0.9)
		var tw: Tween = create_tween()
		tw.tween_interval(0.07)
		tw.tween_callback(_restore_colors)
	var shake: Tween = create_tween()
	shake.tween_property(_body, "position:x", -0.14, duration * 0.25)
	shake.tween_property(_body, "position:x", 0.05, duration * 0.25)
	shake.tween_property(_body, "position:x", 0.0, duration * 0.25)


func _restore_colors() -> void:
	for i in _mats.size():
		_mats[i].albedo_color = _base_colors[i]


func play_down(duration: float) -> void:
	_down = true
	_ring.visible = false
	_guard_ring.visible = false
	var tw: Tween = create_tween().set_parallel(true)
	tw.tween_property(_body, "rotation:z", deg_to_rad(-88), duration).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
	tw.tween_property(_body, "position:y", 0.12, duration)
