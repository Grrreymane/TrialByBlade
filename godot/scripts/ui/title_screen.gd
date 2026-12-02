class_name TitleScreen
extends Control
## 标题页：继续、新的一局、演武场、设置，以及最近几局的记录。

signal continue_pressed
signal new_pressed
signal practice_pressed
signal settings_pressed
signal quit_pressed

var flow: RunFlow
var notice: String = ""


func _init(p_flow: RunFlow, p_notice: String = "") -> void:
	flow = p_flow
	notice = p_notice


func _ready() -> void:
	UIKit.full_rect(self)
	add_child(Backdrop.new())
	var left: VBoxContainer = UIKit.vbox(10)
	left.set_anchors_and_offsets_preset(Control.PRESET_LEFT_WIDE)
	left.offset_left = 96
	left.offset_right = 520
	left.offset_top = 70
	left.offset_bottom = -60
	add_child(left)
	left.add_child(UIKit.title("无名流", 104, UIKit.INK))
	left.add_child(UIKit.label("问锋会 · 六战切片", 22, UIKit.CINNABAR_DARK, true))
	left.add_child(UIKit.wrap_label("先看清对手要往哪里走，再决定自己站在哪、朝哪出手。所有人同时移动，然后一起出招。", 16, UIKit.INK_SOFT, 400))
	left.add_child(UIKit.spacer(false, Vector2(0, 14)))
	if notice != "":
		left.add_child(UIKit.wrap_label(notice, 15, UIKit.CINNABAR_DARK, 400))
	if flow.can_continue():
		var c: Button = UIKit.primary_button("继续这一局", func(): continue_pressed.emit())
		c.custom_minimum_size = Vector2(260, 0)
		c.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
		left.add_child(c)
	var items: Array = [
		["新的一局", func(): new_pressed.emit()],
		["演武场（单场演练）", func(): practice_pressed.emit()],
		["设置", func(): settings_pressed.emit()],
	]
	if not OS.has_feature("web"):
		items.append(["退出", func(): quit_pressed.emit()])
	for it in items:
		var b: Button = UIKit.button(it[0], it[1], 20)
		b.custom_minimum_size = Vector2(260, 0)
		b.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
		left.add_child(b)
	if flow.can_continue():
		left.add_child(UIKit.label("开新局会覆盖现在这一局的存档。", 14, UIKit.INK_FAINT))

	# 右侧：行脚录
	var panel: PanelContainer = UIKit.panel(Color(UIKit.INK, 0.5), Color(UIKit.PAPER_LIGHT, 0.9), 1, 16)
	panel.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT)
	panel.offset_left = -440
	panel.offset_right = -70
	panel.offset_top = 86
	add_child(panel)
	var box: VBoxContainer = UIKit.vbox(6)
	panel.add_child(box)
	box.add_child(UIKit.label("行脚录", 22, UIKit.INK, true))
	var history: Array = flow.meta["history"]
	if history.is_empty():
		box.add_child(UIKit.wrap_label("还没有走完的一局。失败只是负伤退场：本局的装备和银两清零，设置和这份记录留着。", 15, UIKit.INK_SOFT, 330))
	for i in mini(6, history.size()):
		var h: Dictionary = history[i]
		var won: bool = h["outcome"] == "VICTORY"
		var line: String = "%s · %s · %s · %d 回合" % [Content.name_of(h["weapon"]), "问锋得胜" if won else "止于第 %d 战" % int(h["stage"]),
			"余 %d 体力" % int(h["hp"]) if won else "负伤退场", int(h["rounds"])]
		box.add_child(UIKit.label(line, 15, UIKit.CINNABAR_DARK if won else UIKit.INK_SOFT))
	var codex: Dictionary = flow.meta["codex"]
	box.add_child(UIKit.rule_line(Color(UIKit.INK, 0.2), 1))
	box.add_child(UIKit.label("见过：秘技 %d / 12 · 心法 %d / 6 · 对手 %d / 7" % [codex["techniques"].size(), codex["passives"].size(), codex["enemies"].size()], 14, UIKit.INK_SOFT))

	var foot: Label = UIKit.label("原型 v%s · Godot %s · 字体：霞鹜文楷、马善政毛笔楷书（OFL）" % [
		ProjectSettings.get_setting("application/config/version", "0"), Engine.get_version_info()["string"]], 13, UIKit.INK_FAINT)
	foot.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT)
	foot.offset_left = 96
	foot.offset_top = -40
	foot.offset_bottom = -16
	add_child(foot)
