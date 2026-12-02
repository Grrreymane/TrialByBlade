class_name HubScreen
extends Control
## 路线页（ROUTE_CHOICE）：看下一站的敌人与奖励、选分支、调整行囊，然后出发。

signal depart(node_id: String)
signal menu_pressed

var flow: RunFlow
var _toast: Label


func _init(p_flow: RunFlow) -> void:
	flow = p_flow


func _ready() -> void:
	UIKit.full_rect(self)
	add_child(Backdrop.new())
	var run: Dictionary = flow.run
	var root: VBoxContainer = UIKit.vbox(12)
	UIKit.full_rect(root)
	root.offset_left = 36
	root.offset_right = -36
	root.offset_top = 22
	root.offset_bottom = -22
	add_child(root)

	var head: HBoxContainer = UIKit.hbox(16)
	head.add_child(UIKit.title("问锋之路", 44))
	head.add_child(UIKit.spacer())
	head.add_child(UIKit.label("体力 %d / %d" % [int(run["hp"]), int(run["max_hp"])], 20, UIKit.INDIGO, true))
	head.add_child(UIKit.label("银两 %d" % int(run["silver"]), 20, UIKit.GOLD, true))
	if bool(flow.settings().get("dev_mode", false)):
		head.add_child(UIKit.label("种子 %d" % int(run["seed"]), 14, UIKit.INK_FAINT))
	head.add_child(UIKit.button("菜单", func(): menu_pressed.emit(), 16))
	root.add_child(head)
	root.add_child(_route_strip())

	var body: HBoxContainer = UIKit.hbox(16)
	body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	root.add_child(body)
	var left: VBoxContainer = UIKit.vbox(10)
	left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left.size_flags_stretch_ratio = 1.25
	body.add_child(left)
	var options: Array = RunLogic.route_options(run)
	left.add_child(UIKit.label("下一站" if options.size() == 1 else "下一站有两条路，选一条", 20, UIKit.INK, true))
	var cards: HBoxContainer = UIKit.hbox(12)
	cards.size_flags_vertical = Control.SIZE_EXPAND_FILL
	left.add_child(cards)
	for nid in options:
		cards.add_child(_node_card(nid, options.size() > 1))

	var loadout := LoadoutPanel.new(flow)
	loadout.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	loadout.message.connect(_show_toast)
	body.add_child(loadout)

	_toast = UIKit.label("", 17, UIKit.PAPER_LIGHT, true)
	_toast.add_theme_stylebox_override("normal", UIKit.panel_style(UIKit.CINNABAR_DARK, UIKit.CINNABAR_DARK, 1, 12))
	_toast.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
	_toast.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_toast.offset_bottom = -30
	_toast.offset_top = -70
	_toast.visible = false
	add_child(_toast)


func _route_strip() -> PanelContainer:
	var panel: PanelContainer = UIKit.panel(Color(UIKit.INK, 0.5), Color(UIKit.PAPER_LIGHT, 0.85), 1, 10)
	var row: HBoxContainer = UIKit.hbox(6)
	panel.add_child(row)
	var run: Dictionary = flow.run
	var stages: Array = Content.route()["stages"]
	for i in stages.size():
		var done: bool = i < int(run["stage"])
		var current: bool = i == int(run["stage"])
		var names: Array = []
		if done and i < run["path"].size():
			names.append(Content.encounter(run["path"][i])["name"])
		else:
			for nid in stages[i]:
				names.append(Content.encounter(nid)["name"])
		var cell: VBoxContainer = UIKit.vbox(0)
		cell.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var color: Color = UIKit.CINNABAR_DARK if current else (UIKit.INK_FAINT if done else UIKit.INK)
		var mark: String = "✓ " if done else ("▶ " if current else "")
		var l1: Label = UIKit.label("%s第 %d 战" % [mark, i + 1], 15, color, current)
		l1.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		var l2: Label = UIKit.label(" / ".join(names), 14, color)
		l2.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		cell.add_child(l1)
		cell.add_child(l2)
		row.add_child(cell)
		if i < stages.size() - 1:
			row.add_child(UIKit.label("—", 15, UIKit.INK_FAINT))
	return panel


## 下一站的牌：对手画成它平常出招的样子（红色），高手另外列出会用的秘技。
## narrow：两条路并排时牌比较窄，对手的图画小一号，一行能排下两个。
func _node_card(node_id: String, narrow: bool) -> PanelContainer:
	var pv: Dictionary = RunLogic.node_preview(flow.run, node_id)
	var card: PanelContainer = UIKit.panel(UIKit.INK, UIKit.PAPER_LIGHT, 2, 16)
	card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	# 两张牌一样宽：最小宽度定死，里面的字自己折行，多出来的空间平分
	card.custom_minimum_size = Vector2(300 if narrow else 0, 0)
	card.clip_contents = true
	var foe_art := Vector2(128, 84) if narrow else Vector2(156, 100)
	var box: VBoxContainer = UIKit.vbox(8)
	card.add_child(box)
	var head: HBoxContainer = UIKit.hbox(10)
	head.add_child(UIKit.title(pv["name"], 34 if narrow else 40, UIKit.CINNABAR_DARK))
	var tag: Label = UIKit.label(pv["label"], 15, UIKit.INK_SOFT)
	tag.size_flags_vertical = Control.SIZE_SHRINK_END
	head.add_child(tag)
	box.add_child(head)
	box.add_child(UIKit.rule_line(Color(UIKit.INK, 0.25), 1))
	# 对手排成一行，放不下就折行；每一格是图加名字，说明在悬停提示里
	var foes := HFlowContainer.new()
	foes.add_theme_constant_override("h_separation", 12)
	foes.add_theme_constant_override("v_separation", 8)
	box.add_child(foes)
	for e in pv["enemies"]:
		var cell: VBoxContainer = UIKit.vbox(2)
		var art: CardArt = CardArt.for_enemy(e["id"], foe_art)
		art.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
		art.mouse_filter = Control.MOUSE_FILTER_STOP
		art.tooltip_text = e["blurb"]
		cell.add_child(art)
		var title_text: String = "%s × %d" % [e["name"], int(e["count"])]
		if e["kind"] == "master":
			title_text = "%s · %s" % [e["school"], e["name"]]
		cell.add_child(UIKit.label(title_text, 16, UIKit.INK, true))
		foes.add_child(cell)
		var known: Array = Content.enemy(e["id"]).get("techniques", [])
		if not known.is_empty():
			# 高手会用的秘技（红色 = 对手的范围）
			var techs: VBoxContainer = UIKit.vbox(2)
			var trow: HBoxContainer = UIKit.hbox(8)
			for tid in known:
				var tcell: VBoxContainer = UIKit.vbox(0)
				var small: CardArt = CardArt.for_id(tid, Vector2(92, 50), true)
				small.tint = CardArt.FOE
				small.mouse_filter = Control.MOUSE_FILTER_STOP
				small.tooltip_text = UIKit.tip_of(tid)
				tcell.add_child(small)
				var tl: Label = UIKit.label(Content.name_of(tid), 13, UIKit.INK_SOFT)
				tl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
				tcell.add_child(tl)
				trow.add_child(tcell)
			techs.add_child(UIKit.label("会用的秘技", 13, UIKit.INK_SOFT))
			techs.add_child(trow)
			foes.add_child(techs)
	box.add_child(UIKit.spacer())
	var reward: Label = UIKit.wrap_label("胜利可得 · " + pv["reward_text"], 15, UIKit.GOLD)
	reward.custom_minimum_size = Vector2(120, 0)
	box.add_child(reward)
	box.add_child(UIKit.primary_button("出发", func(): depart.emit(node_id)))
	return card


func _show_toast(text: String) -> void:
	_toast.text = text
	_toast.visible = true
	_toast.modulate.a = 1.0
	var tw: Tween = _toast.create_tween()
	tw.tween_interval(2.2)
	tw.tween_property(_toast, "modulate:a", 0.0, 0.3)
	tw.tween_callback(_toast.hide)
