class_name UIKit
extends RefCounted
## 界面的颜色、字体和常用控件。墨色、纸色、朱砂色为主。

const PAPER := Color("ece5d4")
const PAPER_LIGHT := Color("f6f1e4")
const PAPER_DARK := Color("d9cfb8")
const INK := Color("26221e")
const INK_SOFT := Color("5b544b")
const INK_FAINT := Color("9a9184")
const CINNABAR := Color("b23a2c")
const CINNABAR_DARK := Color("8a2a1f")
const INDIGO := Color("2f4a6b")
const GOLD := Color("a97a1f")
const JADE := Color("4a7560")

static var title_font: Font
static var bold_font: Font
static var theme: Theme


static func setup() -> Theme:
	if theme != null:
		return theme
	var body: Font = ThemeDB.fallback_font
	if ResourceLoader.exists("res://assets/fonts/body.ttf"):
		body = load("res://assets/fonts/body.ttf")
	var fv := FontVariation.new()
	fv.base_font = body
	fv.variation_embolden = 0.7
	bold_font = fv
	if ResourceLoader.exists("res://assets/fonts/title.ttf"):
		var tf := FontVariation.new()
		tf.base_font = load("res://assets/fonts/title.ttf")
		tf.fallbacks = [body]
		title_font = tf
	else:
		title_font = bold_font

	var t := Theme.new()
	t.default_font = body
	t.default_font_size = 18

	t.set_color("font_color", "Label", INK)
	t.set_constant("line_spacing", "Label", 4)

	for state in ["normal", "hover", "pressed", "disabled", "focus"]:
		var sb := StyleBoxFlat.new()
		sb.set_corner_radius_all(3)
		sb.set_border_width_all(2)
		sb.content_margin_left = 14
		sb.content_margin_right = 14
		sb.content_margin_top = 7
		sb.content_margin_bottom = 7
		match state:
			"normal":
				sb.bg_color = PAPER_LIGHT
				sb.border_color = INK
			"hover":
				sb.bg_color = Color("fffaf0")
				sb.border_color = CINNABAR
			"pressed":
				sb.bg_color = PAPER_DARK
				sb.border_color = CINNABAR_DARK
			"disabled":
				sb.bg_color = Color(PAPER_DARK, 0.55)
				sb.border_color = INK_FAINT
			"focus":
				sb.bg_color = Color(0, 0, 0, 0)
				sb.border_color = Color(0, 0, 0, 0)
		t.set_stylebox(state, "Button", sb)
	t.set_color("font_color", "Button", INK)
	t.set_color("font_hover_color", "Button", CINNABAR_DARK)
	t.set_color("font_pressed_color", "Button", CINNABAR_DARK)
	t.set_color("font_focus_color", "Button", INK)
	t.set_color("font_disabled_color", "Button", INK_FAINT)

	t.set_stylebox("panel", "PanelContainer", panel_style())
	t.set_stylebox("panel", "TooltipPanel", panel_style(INK, PAPER_LIGHT, 1))
	t.set_color("font_color", "TooltipLabel", INK)
	t.set_font_size("font_size", "TooltipLabel", 15)

	var bar_bg := StyleBoxFlat.new()
	bar_bg.bg_color = Color(INK, 0.16)
	bar_bg.set_corner_radius_all(2)
	var bar_fg := StyleBoxFlat.new()
	bar_fg.bg_color = CINNABAR
	bar_fg.set_corner_radius_all(2)
	t.set_stylebox("background", "ProgressBar", bar_bg)
	t.set_stylebox("fill", "ProgressBar", bar_fg)

	var le := StyleBoxFlat.new()
	le.bg_color = PAPER_LIGHT
	le.border_color = INK_SOFT
	le.set_border_width_all(1)
	le.content_margin_left = 8
	le.content_margin_right = 8
	le.content_margin_top = 4
	le.content_margin_bottom = 4
	t.set_stylebox("normal", "LineEdit", le)
	t.set_stylebox("focus", "LineEdit", le)
	t.set_color("font_color", "LineEdit", INK)
	t.set_color("caret_color", "LineEdit", INK)
	t.set_color("font_placeholder_color", "LineEdit", INK_FAINT)

	t.set_color("font_color", "CheckBox", INK)
	t.set_color("font_hover_color", "CheckBox", CINNABAR_DARK)
	t.set_color("font_pressed_color", "CheckBox", INK)
	t.set_color("font_hover_pressed_color", "CheckBox", CINNABAR_DARK)
	t.set_color("font_focus_color", "CheckBox", INK)
	var empty := StyleBoxEmpty.new()
	for state in ["normal", "hover", "pressed", "hover_pressed", "focus", "disabled"]:
		t.set_stylebox(state, "CheckBox", empty)
	theme = t
	return t


static func panel_style(border: Color = INK, bg: Color = PAPER_LIGHT, width: int = 2, margin: int = 12) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(width)
	sb.set_corner_radius_all(3)
	sb.content_margin_left = margin
	sb.content_margin_right = margin
	sb.content_margin_top = margin - 2
	sb.content_margin_bottom = margin - 2
	return sb


static func flat(bg: Color, radius: int = 2) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.set_corner_radius_all(radius)
	return sb


# ---------- 控件 ----------

static func label(text: String, size: int = 18, color: Color = INK, bold: bool = false) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	if bold:
		l.add_theme_font_override("font", bold_font)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l


static func wrap_label(text: String, size: int = 16, color: Color = INK_SOFT, min_width: float = 0.0) -> Label:
	var l: Label = label(text, size, color)
	l.autowrap_mode = TextServer.AUTOWRAP_ARBITRARY
	if min_width > 0.0:
		l.custom_minimum_size.x = min_width
	return l


static func title(text: String, size: int = 40, color: Color = INK) -> Label:
	var l: Label = label(text, size, color)
	l.add_theme_font_override("font", title_font)
	return l


static func button(text: String, on_press: Callable = Callable(), size: int = 18) -> Button:
	var b := Button.new()
	b.text = text
	b.add_theme_font_size_override("font_size", size)
	b.focus_mode = Control.FOCUS_NONE
	if on_press.is_valid():
		b.pressed.connect(on_press)
	return b


## 主要按钮：朱砂底。
static func primary_button(text: String, on_press: Callable = Callable(), size: int = 20) -> Button:
	var b: Button = button(text, on_press, size)
	b.add_theme_font_override("font", bold_font)
	for state in ["normal", "hover", "pressed"]:
		var sb := StyleBoxFlat.new()
		sb.set_corner_radius_all(3)
		sb.set_border_width_all(2)
		sb.content_margin_left = 22
		sb.content_margin_right = 22
		sb.content_margin_top = 9
		sb.content_margin_bottom = 9
		sb.bg_color = CINNABAR if state == "normal" else (Color("c4493a") if state == "hover" else CINNABAR_DARK)
		sb.border_color = CINNABAR_DARK
		b.add_theme_stylebox_override(state, sb)
	for c in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		b.add_theme_color_override(c, PAPER_LIGHT)
	return b


static func panel(border: Color = INK, bg: Color = PAPER_LIGHT, width: int = 2, margin: int = 12) -> PanelContainer:
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", panel_style(border, bg, width, margin))
	return p


static func vbox(sep: int = 8) -> VBoxContainer:
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", sep)
	return v


static func hbox(sep: int = 8) -> HBoxContainer:
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", sep)
	return h


static func spacer(expand: bool = true, min_size: Vector2 = Vector2.ZERO) -> Control:
	var c := Control.new()
	c.custom_minimum_size = min_size
	if expand:
		c.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		c.size_flags_vertical = Control.SIZE_EXPAND_FILL
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return c


static func rule_line(color: Color = INK, thickness: int = 2) -> ColorRect:
	var r := ColorRect.new()
	r.color = color
	r.custom_minimum_size = Vector2(0, thickness)
	r.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return r


static func bar(value: float, max_value: float, color: Color, size: Vector2 = Vector2(180, 12)) -> ProgressBar:
	var b := ProgressBar.new()
	b.min_value = 0
	b.max_value = max_value
	b.value = value
	b.show_percentage = false
	b.custom_minimum_size = size
	b.add_theme_stylebox_override("fill", flat(color))
	b.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return b


static func full_rect(c: Control) -> Control:
	c.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	return c


static func clear(node: Node) -> void:
	for ch in node.get_children():
		node.remove_child(ch)
		ch.queue_free()


# ---------- 文案 ----------

static func weapon_stats(w: Dictionary) -> String:
	return "伤害 %d · 范围 %s–%s 米 · %d°" % [int(w["damage"]), _num(w["min_range"]), _num(w["max_range"]), int(w["angle"])]


static func _num(v) -> String:
	var f: float = float(v)
	return str(int(f)) if f == floor(f) else ("%.1f" % f)


## 秘技 / 轻功的数值一行：气耗、移动、范围。
static func technique_stats(t: Dictionary) -> String:
	var parts: Array = ["气耗 %d" % int(t["cost"])]
	parts.append("移动 %s 米" % _num(t["move_max"]) if float(t["move_max"]) > 0.0 else "原地")
	var atk = t.get("attack")
	if atk is Dictionary:
		parts.append("伤害 %d" % int(atk["damage"]))
		parts.append("范围 %s–%s 米 · %d°" % [_num(atk["min_range"]), _num(atk["max_range"]), int(atk["angle"])])
		var mt: int = int(atk["max_targets"])
		parts.append("单体" if mt == 1 else ("全部目标" if mt < 0 else "最多 %d 人" % mt))
	else:
		parts.append("不出手")
	return " · ".join(parts)


## 任意内容 id 的说明：[数值, 一句话, 细则]。牌面上只写一句话，其余放进悬停提示。
static func describe(id: String) -> Array:
	if Content.techniques().has(id):
		var t: Dictionary = Content.technique(id)
		return [technique_stats(t), t["desc"], t.get("detail", "")]
	if Content.passives().has(id):
		var p: Dictionary = Content.passive(id)
		return ["心法 · 装备后一直生效", p["desc"], p.get("detail", "")]
	return ["", "", ""]


## 悬停提示用的完整说明。
static func tip_of(id: String) -> String:
	var d: Array = describe(id)
	var lines: Array = ["%s（%s）" % [Content.name_of(id), kind_label(id)]]
	for line in d:
		if line != "":
			lines.append(line)
	return "\n".join(lines)


## 上面一张小图、下面一行名字的按钮（战斗里的指令牌、行囊里的栏位）。
static func art_button(art: Control, text: String, callback: Callable, min_size: Vector2, font_size: int = 16) -> Button:
	var b: Button = button("", callback, font_size)
	b.custom_minimum_size = min_size
	var box: VBoxContainer = vbox(1)
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.alignment = BoxContainer.ALIGNMENT_CENTER
	full_rect(box)
	box.offset_left = 5
	box.offset_right = -5
	box.offset_top = 6
	box.offset_bottom = -5
	b.add_child(box)
	if art != null:
		art.size_flags_vertical = Control.SIZE_EXPAND_FILL
		box.add_child(art)
	var l: Label = label(text, font_size, INK, true)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.name = "Title"
	box.add_child(l)
	return b


static func kind_label(id: String) -> String:
	if Content.techniques().has(id):
		return "轻功" if Content.technique(id)["slot"] == "qinggong" else "秘技"
	if Content.passives().has(id):
		return "心法"
	return ""
