class_name WeaponScreen
extends Control
## 开局选兵器。选定后本局不更换。
## 每张牌画的是这件兵器平常出招的样子：白色是能走到的范围，蓝色是打得到的范围。
## 三张图用同一个比例尺，够得远近可以直接比。

signal chosen(weapon_id: String, run_seed: int)
signal back_pressed

var flow: RunFlow
var _seed_edit: LineEdit


func _init(p_flow: RunFlow) -> void:
	flow = p_flow


func _ready() -> void:
	UIKit.full_rect(self)
	add_child(Backdrop.new())
	var root: VBoxContainer = UIKit.vbox(12)
	UIKit.full_rect(root)
	root.offset_left = 60
	root.offset_right = -60
	root.offset_top = 30
	root.offset_bottom = -26
	add_child(root)
	var head: HBoxContainer = UIKit.hbox(16)
	head.add_child(UIKit.title("选一件兵器", 48))
	head.add_child(UIKit.label("选定后这一局不能换", 16, UIKit.INK_SOFT))
	head.add_child(UIKit.spacer())
	head.add_child(UIKit.button("返回", func(): back_pressed.emit()))
	root.add_child(head)

	var row: HBoxContainer = UIKit.hbox(18)
	row.size_flags_vertical = Control.SIZE_EXPAND_FILL
	root.add_child(row)
	var reach: float = CardArt.longest_reach()
	for wid in Content.weapon_ids():
		var w: Dictionary = Content.weapon(wid)
		var card: PanelContainer = UIKit.panel(UIKit.INK, UIKit.PAPER_LIGHT, 2, 14)
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(card)
		var box: VBoxContainer = UIKit.vbox(6)
		card.add_child(box)
		var top: HBoxContainer = UIKit.hbox(12)
		top.add_child(UIKit.title(w["name"], 72, UIKit.CINNABAR_DARK))
		var summary: Label = UIKit.wrap_label(w["summary"], 16, UIKit.INK)
		summary.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		summary.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		top.add_child(summary)
		box.add_child(top)
		var art: CardArt = CardArt.for_weapon(wid, Vector2(0, 230), reach)
		art.size_flags_vertical = Control.SIZE_EXPAND_FILL
		art.mouse_filter = Control.MOUSE_FILTER_STOP
		art.tooltip_text = "平常出招：先走位（白色），再出手（蓝色）\n移动 %s 米 · %s%s" % [
			UIKit._num(w["move"]), UIKit.weapon_stats(w), "\n" + w["note"] if w["note"] != "" else ""]
		box.add_child(art)
		# 这件兵器的秘技：第一张是起手就会的，其余路上能学
		var techs: HBoxContainer = UIKit.hbox(6)
		var ids: Array = [w["start_technique"]]
		for tid in Content.weapon_technique_ids(wid):
			if tid != w["start_technique"]:
				ids.append(tid)
		for tid in ids:
			var cell: VBoxContainer = UIKit.vbox(0)
			cell.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			var small: CardArt = CardArt.for_id(tid, Vector2(0, 52), true)
			small.mouse_filter = Control.MOUSE_FILTER_STOP
			small.tooltip_text = UIKit.tip_of(tid)
			cell.add_child(small)
			var known: bool = tid == w["start_technique"]
			var name_label: Label = UIKit.label(Content.name_of(tid), 13, UIKit.INK if known else UIKit.INK_FAINT, known)
			name_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
			cell.add_child(name_label)
			techs.add_child(cell)
		box.add_child(techs)
		box.add_child(UIKit.primary_button("用%s出发" % w["name"], _choose.bind(wid)))

	if bool(flow.settings().get("dev_mode", false)):
		var dev: HBoxContainer = UIKit.hbox(8)
		dev.add_child(UIKit.label("开发模式 · 种子（留空则随机）", 15, UIKit.INK_SOFT))
		_seed_edit = LineEdit.new()
		_seed_edit.placeholder_text = "例如 404"
		_seed_edit.custom_minimum_size = Vector2(160, 0)
		dev.add_child(_seed_edit)
		root.add_child(dev)


func _choose(weapon_id: String) -> void:
	var run_seed: int = -1
	if _seed_edit != null and _seed_edit.text.strip_edges().is_valid_int():
		run_seed = absi(_seed_edit.text.strip_edges().to_int())
	chosen.emit(weapon_id, run_seed)
