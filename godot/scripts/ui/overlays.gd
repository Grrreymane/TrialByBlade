class_name Overlays
extends RefCounted
## 盖在当前页面上的小面板：设置、暂停、确认。


static func _frame(title_text: String, width: float = 460.0) -> Array:
	var root := Control.new()
	UIKit.full_rect(root)
	var dim := Backdrop.new()
	dim.dim = true
	root.add_child(dim)
	var center := CenterContainer.new()
	UIKit.full_rect(center)
	center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(center)
	var panel: PanelContainer = UIKit.panel(UIKit.INK, UIKit.PAPER_LIGHT, 3, 22)
	panel.custom_minimum_size = Vector2(width, 0)
	center.add_child(panel)
	var box: VBoxContainer = UIKit.vbox(10)
	panel.add_child(box)
	box.add_child(UIKit.title(title_text, 40))
	box.add_child(UIKit.rule_line(UIKit.INK, 2))
	return [root, box]


static func _check(text: String, on: bool, cb: Callable) -> CheckBox:
	var c := CheckBox.new()
	c.text = text
	c.button_pressed = on
	c.focus_mode = Control.FOCUS_NONE
	c.add_theme_font_size_override("font_size", 17)
	c.toggled.connect(cb)
	return c


## 设置。settings 是 meta 里的同一个字典，改动即时生效；关闭时由 on_close 负责保存。
static func settings(s: Dictionary, on_change: Callable, on_close: Callable) -> Control:
	var f: Array = _frame("设置", 500.0)
	var root: Control = f[0]
	var box: VBoxContainer = f[1]
	var vol_row: HBoxContainer = UIKit.hbox(10)
	vol_row.add_child(UIKit.label("音量", 17))
	var slider := HSlider.new()
	slider.min_value = 0.0
	slider.max_value = 1.0
	slider.step = 0.05
	slider.value = float(s.get("volume", 0.8))
	slider.custom_minimum_size = Vector2(240, 24)
	slider.focus_mode = Control.FOCUS_NONE
	slider.value_changed.connect(func(v):
		s["volume"] = v
		on_change.call())
	vol_row.add_child(slider)
	box.add_child(vol_row)
	box.add_child(_check("静音", bool(s.get("muted", false)), func(on):
		s["muted"] = on
		on_change.call()))
	box.add_child(_check("镜头震动", bool(s.get("shake", true)), func(on):
		s["shake"] = on
		on_change.call()))
	box.add_child(_check("受击闪光", bool(s.get("flash", true)), func(on):
		s["flash"] = on
		on_change.call()))
	box.add_child(_check("动画二倍速", float(s.get("speed", 1.0)) > 1.5, func(on):
		s["speed"] = 2.0 if on else 1.0
		on_change.call()))
	box.add_child(_check("敌方意图只显示类别（试验）", s.get("intent_mode", "FULL") == "CATEGORY", func(on):
		s["intent_mode"] = "CATEGORY" if on else "FULL"
		on_change.call()))
	box.add_child(UIKit.wrap_label("默认显示完整意图：终点、路径、朝向和攻击范围。类别模式只告诉你“逼近 / 守距 / 防御 / 秘技名”，更难。两种模式只改显示，不改敌人的决定。", 14, UIKit.INK_SOFT, 440))
	box.add_child(_check("开发模式（显示并可指定种子）", bool(s.get("dev_mode", false)), func(on):
		s["dev_mode"] = on
		on_change.call()))
	var row: HBoxContainer = UIKit.hbox(10)
	row.add_child(UIKit.spacer())
	row.add_child(UIKit.primary_button("关闭", on_close))
	box.add_child(row)
	return root


## 暂停菜单。items: [[文字, Callable], ...]
static func menu(title_text: String, note: String, items: Array) -> Control:
	var f: Array = _frame(title_text, 380.0)
	var root: Control = f[0]
	var box: VBoxContainer = f[1]
	if note != "":
		box.add_child(UIKit.wrap_label(note, 15, UIKit.INK_SOFT, 330))
	for i in items.size():
		var b: Button = UIKit.primary_button(items[i][0], items[i][1]) if i == 0 else UIKit.button(items[i][0], items[i][1], 19)
		box.add_child(b)
	return root
