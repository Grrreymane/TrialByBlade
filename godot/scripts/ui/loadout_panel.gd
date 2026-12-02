class_name LoadoutPanel
extends PanelContainer
## 行囊：战斗外免费调整秘技与心法。学会但没装备的留在本局库存里。
## 每一栏画的是那一招的形状；光标停上去，下面出现大图和说明。

signal message(text: String)

const SLOT := Vector2(108, 74)
const ICON := Vector2(0, 36)

var flow: RunFlow
var _box: VBoxContainer
var _detail: HBoxContainer
var _selected: Dictionary = {"techniques": -1, "passives": -1}


func _init(p_flow: RunFlow) -> void:
	flow = p_flow


func _ready() -> void:
	add_theme_stylebox_override("panel", UIKit.panel_style(UIKit.INK, UIKit.PAPER_LIGHT, 2, 14))
	_box = UIKit.vbox(5)
	add_child(_box)
	refresh()


func refresh() -> void:
	UIKit.clear(_box)
	var run: Dictionary = flow.run
	var w: Dictionary = Content.weapon(run["weapon"])
	_box.add_child(UIKit.label("行囊 · %s" % w["name"], 22, UIKit.INK, true))

	_box.add_child(UIKit.label("秘技", 14, UIKit.INK_SOFT))
	var row: HBoxContainer = _slot_row("techniques")
	var q_id: String = run["loadout"]["qinggong"]
	var q: Button = UIKit.art_button(CardArt.for_id(q_id, ICON, true), Content.name_of(q_id), Callable(), SLOT, 14)
	q.tooltip_text = "轻功，固定带着（战斗里按 4）"
	q.mouse_entered.connect(_show_detail.bind(q_id))
	_key_tag(q, "4")
	row.add_child(q)
	_box.add_child(row)
	_box.add_child(UIKit.label("心法", 14, UIKit.INK_SOFT))
	_box.add_child(_slot_row("passives"))
	_box.add_child(UIKit.rule_line(Color(UIKit.INK, 0.25), 1))

	_box.add_child(UIKit.label("已学会 · 点一下装上或卸下", 14, UIKit.INK_SOFT))
	# 学得多了一屏放不下，这一块自己滚动，下面的说明区始终留在画面里
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.custom_minimum_size = Vector2(0, SLOT.y + 4)
	_box.add_child(scroll)
	var flowbox := HFlowContainer.new()
	flowbox.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	flowbox.add_theme_constant_override("h_separation", 6)
	flowbox.add_theme_constant_override("v_separation", 6)
	scroll.add_child(flowbox)
	for kind in ["techniques", "passives"]:
		for id in run["learned"][kind]:
			var equipped: bool = id in run["loadout"][kind]
			var b: Button = UIKit.art_button(CardArt.for_id(id, ICON, true), Content.name_of(id), _toggle.bind(kind, id), SLOT, 14)
			b.mouse_entered.connect(_show_detail.bind(id))
			if equipped:
				b.add_theme_stylebox_override("normal", UIKit.panel_style(UIKit.CINNABAR, Color("f3ddd3"), 3, 10))
				b.tooltip_text = "已装备，点一下卸下"
			else:
				b.tooltip_text = "点一下装上"
			flowbox.add_child(b)

	var panel: PanelContainer = UIKit.panel(Color(UIKit.INK, 0.3), UIKit.PAPER, 1, 8)
	panel.custom_minimum_size = Vector2(0, 122)
	_box.add_child(panel)
	_detail = UIKit.hbox(12)
	panel.add_child(_detail)
	_show_detail(run["loadout"]["techniques"][0] if run["loadout"]["techniques"][0] != "" else q_id)


func _key_tag(b: Button, key: String) -> void:
	var k: Label = UIKit.label(key, 12, UIKit.INK_FAINT)
	k.position = Vector2(6, 2)
	b.add_child(k)


func _slot_row(kind: String) -> HBoxContainer:
	var row: HBoxContainer = UIKit.hbox(6)
	var slots: Array = flow.run["loadout"][kind]
	for i in slots.size():
		var id: String = slots[i]
		var art: CardArt = CardArt.for_id(id, ICON, true) if id != "" else null
		var b: Button = UIKit.art_button(art, Content.name_of(id) if id != "" else "空", _pick_slot.bind(kind, i), SLOT, 14)
		b.tooltip_text = "选中这一栏：栏位满了以后，新装的会替换它。"
		if kind == "techniques":
			_key_tag(b, str(i + 1))
		if id == "":
			(b.find_child("Title", true, false) as Label).add_theme_color_override("font_color", UIKit.INK_FAINT)
		if int(_selected[kind]) == i:
			b.add_theme_stylebox_override("normal", UIKit.panel_style(UIKit.CINNABAR, Color("f3ddd3"), 3, 10))
		if id != "":
			b.mouse_entered.connect(_show_detail.bind(id))
		row.add_child(b)
	return row


func _pick_slot(kind: String, index: int) -> void:
	_selected[kind] = -1 if int(_selected[kind]) == index else index
	refresh()


func _toggle(kind: String, id: String) -> void:
	var slots: Array = flow.run["loadout"][kind]
	var at: int = slots.find(id)
	var err: String = ""
	if at >= 0:
		err = flow.set_slot(kind, at, "")
	else:
		var target: int = int(_selected[kind])
		if target < 0:
			target = slots.find("")
		if target < 0:
			message.emit("栏位已满：先点上面的一栏选中它，再点这一项来替换。")
			return
		err = flow.set_slot(kind, target, id)
	if err != "":
		message.emit(err)
	_selected[kind] = -1
	refresh()
	_show_detail(id)


## 下面的说明区：左边大图，右边名字、一句话和数值。
func _show_detail(id: String) -> void:
	if _detail == null or id == "":
		return
	UIKit.clear(_detail)
	var art: CardArt = CardArt.for_id(id, Vector2(186, 106))
	art.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	_detail.add_child(art)
	var d: Array = UIKit.describe(id)
	var text: VBoxContainer = UIKit.vbox(3)
	text.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	text.add_child(UIKit.title(Content.name_of(id), 26, UIKit.CINNABAR_DARK))
	text.add_child(UIKit.wrap_label(d[1], 15, UIKit.INK))
	if d[2] != "":
		text.add_child(UIKit.wrap_label(d[2], 13, UIKit.INK_SOFT))
	_detail.add_child(text)
