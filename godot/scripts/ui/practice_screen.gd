class_name PracticeScreen
extends Control
## 演武场：任选兵器、秘技、心法和对手打单场，不存档、不计入本局。
## 也包含带矩形障碍的调试场地。

signal start(snapshot: Dictionary, name: String)
signal back_pressed

const OBSTACLE_FIELD := "障碍调试场"

var _weapon: String = "W_SWORD"
var _techs: Array = []
var _passives: Array = []
var _node: String = "N01"
var _body: VBoxContainer
var _note: Label


func _init(default_weapon: String = "W_SWORD") -> void:
	_weapon = default_weapon
	_reset_techs()


func _reset_techs() -> void:
	var all: Array = Content.weapon_technique_ids(_weapon)
	var start_id: String = Content.weapon(_weapon)["start_technique"]
	_techs = [start_id]
	for id in all:
		if id != start_id and _techs.size() < 3:
			_techs.append(id)


func _ready() -> void:
	UIKit.full_rect(self)
	add_child(Backdrop.new())
	var root: VBoxContainer = UIKit.vbox(10)
	UIKit.full_rect(root)
	root.offset_left = 60
	root.offset_right = -60
	root.offset_top = 30
	root.offset_bottom = -26
	add_child(root)
	var head: HBoxContainer = UIKit.hbox(16)
	head.add_child(UIKit.title("演武场", 52))
	head.add_child(UIKit.label("单场演练：不存档，不计入本局。", 16, UIKit.INK_SOFT))
	head.add_child(UIKit.spacer())
	head.add_child(UIKit.button("返回", func(): back_pressed.emit()))
	root.add_child(head)
	root.add_child(UIKit.rule_line(UIKit.INK, 2))
	_body = UIKit.vbox(10)
	_body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	root.add_child(_body)
	var foot: HBoxContainer = UIKit.hbox(12)
	_note = UIKit.label("", 15, UIKit.CINNABAR_DARK)
	foot.add_child(_note)
	foot.add_child(UIKit.spacer())
	foot.add_child(UIKit.primary_button("开始演练", _go))
	root.add_child(foot)
	_rebuild()


func _toggle_button(text: String, on: bool, cb: Callable) -> Button:
	var b: Button = UIKit.button(("● " if on else "○ ") + text, cb, 16)
	if on:
		b.add_theme_stylebox_override("normal", UIKit.panel_style(UIKit.CINNABAR, Color("f3ddd3"), 2, 12))
		b.add_theme_color_override("font_color", UIKit.CINNABAR_DARK)
	return b


func _rebuild() -> void:
	UIKit.clear(_body)
	_body.add_child(UIKit.label("兵器", 16, UIKit.INK_SOFT))
	var wrow: HBoxContainer = UIKit.hbox(8)
	for wid in Content.weapon_ids():
		wrow.add_child(_toggle_button(Content.name_of(wid), wid == _weapon, _set_weapon.bind(wid)))
	_body.add_child(wrow)

	_body.add_child(UIKit.label("秘技（最多三项）", 16, UIKit.INK_SOFT))
	var trow: HBoxContainer = UIKit.hbox(8)
	for tid in Content.weapon_technique_ids(_weapon):
		var b: Button = _toggle_button(Content.name_of(tid), tid in _techs, _toggle.bind(_techs, tid, 3))
		b.tooltip_text = UIKit.tip_of(tid)
		trow.add_child(b)
	_body.add_child(trow)

	_body.add_child(UIKit.label("心法（最多两条）", 16, UIKit.INK_SOFT))
	var prow: HBoxContainer = UIKit.hbox(8)
	for pid in Content.passive_ids():
		var b2: Button = _toggle_button(Content.name_of(pid), pid in _passives, _toggle.bind(_passives, pid, 2))
		b2.tooltip_text = UIKit.tip_of(pid)
		prow.add_child(b2)
	_body.add_child(prow)

	_body.add_child(UIKit.label("对手", 16, UIKit.INK_SOFT))
	var grid := GridContainer.new()
	grid.columns = 3
	grid.add_theme_constant_override("h_separation", 8)
	grid.add_theme_constant_override("v_separation", 8)
	_body.add_child(grid)
	var nodes: Array = Content.encounters().keys()
	nodes.sort()
	nodes.append(OBSTACLE_FIELD)
	for nid in nodes:
		var text: String = OBSTACLE_FIELD + "：试剑门徒、弓手，两堵矮墙"
		if nid != OBSTACLE_FIELD:
			var names: Array = []
			for eid in Content.encounter_enemy_ids(nid, _weapon):
				names.append(Content.name_of(eid))
			text = "%s：%s" % [Content.encounter(nid)["name"], "、".join(names)]
		var nb: Button = _toggle_button(text, nid == _node, _set_node.bind(nid))
		nb.alignment = HORIZONTAL_ALIGNMENT_LEFT
		nb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		grid.add_child(nb)


func _set_weapon(wid: String) -> void:
	_weapon = wid
	_reset_techs()
	_rebuild()


func _set_node(nid: String) -> void:
	_node = nid
	_rebuild()


func _toggle(list: Array, id: String, limit: int) -> void:
	if id in list:
		list.erase(id)
	elif list.size() < limit:
		list.append(id)
	else:
		_note.text = "已经选满 %d 项，先取消一项。" % limit
		return
	_note.text = ""
	_rebuild()


func _go() -> void:
	var loadout: Dictionary = {"techniques": _techs.duplicate(), "qinggong": Content.config()["player"]["default_qinggong"], "passives": _passives.duplicate()}
	if _node == OBSTACLE_FIELD:
		start.emit(obstacle_field(_weapon, loadout), OBSTACLE_FIELD)
		return
	var max_hp: int = int(Content.config()["player"]["max_hp"])
	start.emit(CombatSetup.build(_node, _weapon, max_hp, max_hp, loadout), Content.encounter(_node)["name"])


## 矩形障碍调试场：路径用扩展后的矩形判定，视线用实际矩形判定。
static func obstacle_field(weapon_id: String, loadout: Dictionary) -> Dictionary:
	var max_hp: int = int(Content.config()["player"]["max_hp"])
	var p: Dictionary = CombatSetup.player_actor(weapon_id, max_hp, max_hp, loadout)
	p["pos"] = [0.0, -4.2]
	p["facing"] = 90
	var e1: Dictionary = CombatSetup.enemy_actor("E_SWORD", 1)
	e1["pos"] = [2.8, 2.6]
	e1["facing"] = 225
	var e2: Dictionary = CombatSetup.enemy_actor("E_BOW", 2)
	e2["pos"] = [-0.5, 4.4]
	e2["facing"] = 270
	var obstacles: Array = [
		{"x": 0.0, "y": 0.6, "w": 3.0, "h": 0.8},
		{"x": -3.4, "y": -0.8, "w": 0.8, "h": 2.4},
	]
	return CombatSetup.custom(7.0, [p, e1, e2], obstacles, "court")
