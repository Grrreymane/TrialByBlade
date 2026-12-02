class_name EndScreen
extends Control
## 结算页（RUN_END）：得胜或负伤退场。本局的体力、银两、装备与库存到此为止。

signal again_pressed
signal change_weapon_pressed
signal title_pressed

var flow: RunFlow


func _init(p_flow: RunFlow) -> void:
	flow = p_flow


func _ready() -> void:
	UIKit.full_rect(self)
	add_child(Backdrop.new())
	var res: Dictionary = flow.run["result"]
	var won: bool = res["outcome"] == "VICTORY"
	var root: VBoxContainer = UIKit.vbox(12)
	UIKit.full_rect(root)
	root.offset_left = 110
	root.offset_right = -110
	root.offset_top = 56
	root.offset_bottom = -50
	add_child(root)
	root.add_child(UIKit.title("问锋得胜" if won else "负伤退场", 92, UIKit.CINNABAR if won else UIKit.INK))
	var w: String = Content.name_of(res["weapon"])
	if won:
		root.add_child(UIKit.wrap_label("你带着一把%s走完六战，在群山试剑台上赢下了最后一场。" % w, 20, UIKit.INK))
	else:
		root.add_child(UIKit.wrap_label("这一趟止步于第 %d 战「%s」。养好伤，换个走法再来。" % [int(res["stage"]), Content.encounter(res["node"])["name"]], 20, UIKit.INK))
	root.add_child(UIKit.rule_line(UIKit.INK, 2))
	var grid := GridContainer.new()
	grid.columns = 4
	grid.add_theme_constant_override("h_separation", 36)
	grid.add_theme_constant_override("v_separation", 8)
	root.add_child(grid)
	var rows: Array = [
		["兵器", w], ["胜场", "%d / 6" % int(res["battles_won"])],
		["回合", str(int(res["rounds"]))], ["剩余体力", str(int(res["hp"]))],
		["造成伤害", str(int(res["dealt"]))], ["承受伤害", str(int(res["taken"]))],
		["银两", str(int(res["silver"]))], ["种子", str(int(res["seed"]))],
	]
	for r in rows:
		grid.add_child(UIKit.label(r[0], 16, UIKit.INK_SOFT))
		grid.add_child(UIKit.label(r[1], 20, UIKit.INK, true))
	var names: Array = []
	for id in res["techniques"]:
		names.append(Content.name_of(id))
	root.add_child(UIKit.wrap_label("学会的秘技：" + "、".join(names), 16, UIKit.INK_SOFT))
	names = []
	for id in res["passives"]:
		names.append(Content.name_of(id))
	root.add_child(UIKit.wrap_label("学会的心法：" + ("、".join(names) if not names.is_empty() else "无"), 16, UIKit.INK_SOFT))
	root.add_child(UIKit.wrap_label("本局的体力、银两、装备和已学库存不带到下一局；设置、教学标记、图鉴与这条记录会保留。", 14, UIKit.INK_FAINT))
	root.add_child(UIKit.spacer())
	var buttons: HBoxContainer = UIKit.hbox(12)
	buttons.add_child(UIKit.primary_button("同兵器再来一局", func(): again_pressed.emit()))
	buttons.add_child(UIKit.button("更换兵器", func(): change_weapon_pressed.emit(), 20))
	buttons.add_child(UIKit.button("回到标题", func(): title_pressed.emit(), 20))
	root.add_child(buttons)
