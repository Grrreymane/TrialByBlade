class_name ItemCard
extends PanelContainer
## 一张牌：上面是示意图，下面是名字和一句话；数值细则放在悬停提示里。
## 能点的牌点一下就生效，没有“先选中再确认”；悬停时描红边。

signal picked

var pickable: bool = false
var _hover: bool = false
var _footer: Label


## 秘技、轻功或心法的牌。
static func of(id: String, footer: String = "", art_height: float = 210.0) -> ItemCard:
	var d: Array = UIKit.describe(id)
	return custom(CardArt.for_id(id, Vector2(0, art_height)), Content.name_of(id), d[1], footer, UIKit.tip_of(id))


static func custom(art: Control, title: String, line: String, footer: String = "", tip: String = "",
		title_color: Color = UIKit.CINNABAR_DARK) -> ItemCard:
	var card := ItemCard.new()
	card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	card.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	card.tooltip_text = tip
	var box: VBoxContainer = UIKit.vbox(4)
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	card.add_child(box)
	if art != null:
		box.add_child(art)
	var name_label: Label = UIKit.title(title, 36, title_color)
	name_label.name = "Title"
	box.add_child(name_label)
	if line != "":
		box.add_child(UIKit.wrap_label(line, 16, UIKit.INK_SOFT))
	card._footer = UIKit.label(footer, 17, UIKit.GOLD, true)
	card._footer.visible = footer != ""
	box.add_child(card._footer)
	card._restyle()
	return card


func _ready() -> void:
	mouse_entered.connect(func():
		_hover = true
		_restyle())
	mouse_exited.connect(func():
		_hover = false
		_restyle())


func _gui_input(event: InputEvent) -> void:
	if pickable and event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		accept_event()
		picked.emit()


## 设成能点的牌。点一下就发出 picked。
func on_pick(callback: Callable) -> ItemCard:
	pickable = true
	mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	picked.connect(callback)
	_restyle()
	return self


## 现在点不了（买过了、钱不够、已学完）：变淡，脚注写原因。
func set_unavailable(reason: String) -> ItemCard:
	pickable = false
	mouse_default_cursor_shape = Control.CURSOR_ARROW
	modulate = Color(1, 1, 1, 0.5)
	_footer.text = reason
	_footer.visible = reason != ""
	_footer.add_theme_color_override("font_color", UIKit.INK_SOFT)
	_restyle()
	return self


func _restyle() -> void:
	var lit: bool = pickable and _hover
	add_theme_stylebox_override("panel", UIKit.panel_style(
		UIKit.CINNABAR if lit else UIKit.INK, Color("fbf1e6") if lit else UIKit.PAPER_LIGHT, 4 if lit else 2, 12))
