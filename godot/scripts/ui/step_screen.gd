class_name StepScreen
extends Control
## 战后的一步：传艺（选一项）、歇脚、二选一、商店、研习。
## 候选在胜利时已经生成并存档，这里只展示。每张牌画的是它的范围或效果，点一下就生效。

signal acted
signal menu_pressed

var flow: RunFlow
## 页面上的牌，按内容 id 或 "heal" / "shop:序号" 取。界面测试靠它找到要点的牌。
var cards: Dictionary = {}
var _toast: Label


func _init(p_flow: RunFlow) -> void:
	flow = p_flow


func _ready() -> void:
	UIKit.full_rect(self)
	add_child(Backdrop.new())
	var run: Dictionary = flow.run
	var step: Dictionary = RunLogic.current_step(run)
	var root: VBoxContainer = UIKit.vbox(12)
	UIKit.full_rect(root)
	root.offset_left = 60
	root.offset_right = -60
	root.offset_top = 28
	root.offset_bottom = -28
	add_child(root)

	var head: HBoxContainer = UIKit.hbox(16)
	var titles: Dictionary = {"pick": "传艺", "fallback": "传艺", "rest": step.get("name", "歇脚点"), "either": "渡口歇息", "shop": "小商店", "study": "问艺研习"}
	head.add_child(UIKit.title(titles.get(step.get("type", ""), "路上"), 48))
	var spoils: Dictionary = run.get("spoils", {})
	if not spoils.is_empty():
		var bits: Array = ["%s 得胜" % Content.encounter(spoils["node"])["name"]]
		if int(spoils["silver"]) > 0:
			bits.append("银两 +%d" % int(spoils["silver"]))
		if int(spoils["heal"]) > 0:
			bits.append("体力 +%d（实际恢复 %d）" % [int(spoils["heal"]), int(spoils["healed"])])
		head.add_child(UIKit.label(" · ".join(bits), 16, UIKit.INK_SOFT))
	head.add_child(UIKit.spacer())
	head.add_child(UIKit.label("体力 %d / %d" % [int(run["hp"]), int(run["max_hp"])], 20, UIKit.INDIGO, true))
	head.add_child(UIKit.label("银两 %d" % int(run["silver"]), 20, UIKit.GOLD, true))
	head.add_child(UIKit.button("菜单", func(): menu_pressed.emit(), 16))
	root.add_child(head)
	root.add_child(UIKit.rule_line(UIKit.INK, 2))

	match step.get("type", ""):
		"pick":
			_build_pick(root, step["options"], "pick")
		"fallback":
			_build_heal_only(root, "养伤", int(step["heal"]), "%s已经全部学完" % ("秘技" if step["pool"] == "technique" else "心法"), "收下")
		"rest":
			_build_heal_only(root, "歇脚", int(step["heal"]), "", "上路")
		"either":
			_build_either(root, step)
		"shop":
			_build_shop(root, step)
		"study":
			_build_study(root, step)

	_toast = UIKit.label("", 17, UIKit.PAPER_LIGHT, true)
	_toast.add_theme_stylebox_override("normal", UIKit.panel_style(UIKit.CINNABAR_DARK, UIKit.CINNABAR_DARK, 1, 12))
	_toast.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
	_toast.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_toast.offset_bottom = -90
	_toast.offset_top = -130
	_toast.visible = false
	add_child(_toast)


func _right(c: Control) -> Control:
	var row: HBoxContainer = UIKit.hbox(10)
	row.add_child(UIKit.spacer())
	row.add_child(c)
	return row


## 恢复体力的牌。实际能恢复多少（会不会被上限截掉）写在一句话里。
func _heal_card(title_text: String, heal: int) -> ItemCard:
	var actual: int = RunLogic.heal_preview(flow.run, heal)
	var line: String = "体力 +%d" % heal if actual == heal else "体力 +%d（已近上限，实际 +%d）" % [heal, actual]
	return ItemCard.custom(CardArt.for_heal(heal, Vector2(0, 210)), title_text, line, "", "", UIKit.JADE)


func _card_row(root: VBoxContainer) -> HBoxContainer:
	var row: HBoxContainer = UIKit.hbox(14)
	row.size_flags_vertical = Control.SIZE_EXPAND_FILL
	root.add_child(row)
	return row


## 三选一：点哪张就学哪张。
func _build_pick(root: VBoxContainer, options: Array, action_type: String) -> void:
	var row: HBoxContainer = _card_row(root)
	for id in options:
		var card: ItemCard = ItemCard.of(id).on_pick(_act.bind({"type": action_type, "id": id}))
		cards[id] = card
		row.add_child(card)


## 只有恢复体力可拿（歇脚点，或者能学的已经学完）。
func _build_heal_only(root: VBoxContainer, title_text: String, heal: int, why: String, button_text: String) -> void:
	if why != "":
		root.add_child(UIKit.label(why, 17, UIKit.INK_SOFT))
	var row: HBoxContainer = _card_row(root)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	var card: ItemCard = _heal_card(title_text, heal)
	card.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	card.custom_minimum_size = Vector2(380, 0)
	cards["heal"] = card
	row.add_child(card)
	root.add_child(_right(UIKit.primary_button(button_text, _act.bind({"type": "take"}))))


## 二选一：养伤，或者学一门心法。点哪张就是哪张。
func _build_either(root: VBoxContainer, step: Dictionary) -> void:
	var row: HBoxContainer = _card_row(root)
	var heal: ItemCard = _heal_card("养伤", int(step["heal"])).on_pick(_act.bind({"type": "either_heal"}))
	heal.size_flags_stretch_ratio = 0.8
	cards["heal"] = heal
	row.add_child(heal)
	var either: Label = UIKit.title("或", 40, UIKit.INK_FAINT)
	either.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	row.add_child(either)
	if step["options"].is_empty():
		# 心法学完了：这一边也只剩恢复体力
		var other: ItemCard = _heal_card("心法已学完", int(step["fallback_heal"])).on_pick(_act.bind({"type": "either_pick", "id": ""}))
		cards["fallback"] = other
		row.add_child(other)
		return
	for id in step["options"]:
		var card: ItemCard = ItemCard.of(id).on_pick(_act.bind({"type": "either_pick", "id": id}))
		cards[id] = card
		row.add_child(card)


## 商店：三样东西各限一次。点一张就买下。
func _build_shop(root: VBoxContainer, step: Dictionary) -> void:
	var run: Dictionary = flow.run
	var row: HBoxContainer = _card_row(root)
	for i in step["items"].size():
		var item: Dictionary = step["items"][i]
		var price: String = "%d 银两" % int(item["price"])
		var card: ItemCard
		if item["kind"] == "potion":
			card = _heal_card("汤药", int(item["heal"]))
			card._footer.text = price
			card._footer.visible = true
		elif item["id"] == "":
			card = ItemCard.custom(null, "秘技" if item["kind"] == "technique" else "心法", "这一类已经全部学会。")
		else:
			card = ItemCard.of(item["id"], price)
		if bool(item["bought"]):
			card.set_unavailable("已买")
		elif item["kind"] != "potion" and item["id"] == "":
			card.set_unavailable("")
		elif int(run["silver"]) < int(item["price"]):
			card.set_unavailable("%s · 银两不够" % price)
		else:
			card.on_pick(_act.bind({"type": "buy", "index": i}))
		cards["shop:%d" % i] = card
		row.add_child(card)
	root.add_child(_right(UIKit.primary_button("离开", _act.bind({"type": "leave"}))))


## 研习：花钱三选一，也可以直接离开。
func _build_study(root: VBoxContainer, step: Dictionary) -> void:
	var run: Dictionary = flow.run
	var price: int = int(step["price"])
	var done: bool = bool(step["done"])
	if not done and step["options"].is_empty():
		root.add_child(UIKit.label("心法已经全部学完。", 17, UIKit.INK_SOFT))
	var row: HBoxContainer = _card_row(root)
	for id in step["options"]:
		var card: ItemCard = ItemCard.of(id, "%d 银两" % price)
		if done:
			card.set_unavailable("已学会" if id == step.get("chosen", "") else "")
		elif int(run["silver"]) < price:
			card.set_unavailable("%d 银两 · 银两不够" % price)
		else:
			card.on_pick(_act.bind({"type": "study", "id": id}))
		cards[id] = card
		row.add_child(card)
	root.add_child(_right(UIKit.primary_button("离开", _act.bind({"type": "leave"}))))


func _act(action: Dictionary) -> void:
	var err: String = flow.act(action)
	if err != "":
		_toast.text = err
		_toast.visible = true
		_toast.modulate.a = 1.0
		var tw: Tween = _toast.create_tween()
		tw.tween_interval(1.6)
		tw.tween_property(_toast, "modulate:a", 0.0, 0.3)
		tw.tween_callback(_toast.hide)
		return
	acted.emit()
