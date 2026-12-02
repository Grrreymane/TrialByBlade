extends Node
## 入口：在各个页面之间切换，把流程（RunFlow）接到界面和战斗表现上。

var flow: RunFlow
var sfx: Sfx
var arena: ArenaView
var screen: Control
var overlay: Control

var _ui: Control
var _notice: Label
var _practice_weapon: String = "W_SWORD"


func _ready() -> void:
	var layer := CanvasLayer.new()
	add_child(layer)
	_ui = Control.new()
	UIKit.full_rect(_ui)
	_ui.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_ui.theme = UIKit.setup()
	layer.add_child(_ui)
	if not Content.load_all():
		var msg: Label = UIKit.wrap_label("内容数据有误，无法启动：\n" + "\n".join(Content.errors), 18, UIKit.CINNABAR_DARK)
		UIKit.full_rect(msg)
		_ui.add_child(msg)
		return
	sfx = Sfx.new()
	add_child(sfx)
	flow = RunFlow.new()
	flow.save_failed.connect(_on_save_failed)
	_apply_settings()

	_notice = UIKit.label("", 16, UIKit.PAPER_LIGHT, true)
	_notice.add_theme_stylebox_override("normal", UIKit.panel_style(UIKit.CINNABAR_DARK, UIKit.CINNABAR_DARK, 1, 12))
	_notice.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
	_notice.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_notice.offset_top = -190
	_notice.offset_bottom = -150
	_notice.visible = false
	_notice.z_index = 50
	_ui.add_child(_notice)

	show_title()
	_start_driver_if_asked()


func _apply_settings() -> void:
	var s: Dictionary = flow.settings()
	sfx.volume = float(s.get("volume", 0.8))
	sfx.muted = bool(s.get("muted", false))
	if arena != null:
		arena.shake_enabled = bool(s.get("shake", true))
		arena.flash_enabled = bool(s.get("flash", true))


func _process(delta: float) -> void:
	SaveStore.web_tick(delta)


# ---------- 页面切换 ----------

func _set_screen(next: Control, keep_arena: bool = false) -> void:
	close_overlay()
	if screen != null:
		screen.queue_free()
		screen = null
	if not keep_arena and arena != null:
		arena.queue_free()
		arena = null
	screen = next
	_ui.add_child(next)
	_ui.move_child(_notice, -1)


func close_overlay() -> void:
	if overlay != null:
		overlay.queue_free()
		overlay = null


func _open_overlay(c: Control) -> void:
	close_overlay()
	overlay = c
	_ui.add_child(c)
	_ui.move_child(_notice, -1)


func show_title(notice: String = "") -> void:
	var t := TitleScreen.new(flow, notice)
	t.continue_pressed.connect(_continue)
	t.new_pressed.connect(show_weapons)
	t.practice_pressed.connect(show_practice)
	t.settings_pressed.connect(open_settings)
	t.quit_pressed.connect(func(): get_tree().quit())
	_set_screen(t)


func show_weapons() -> void:
	var w := WeaponScreen.new(flow)
	w.chosen.connect(_start_run)
	w.back_pressed.connect(show_title)
	_set_screen(w)


func show_practice() -> void:
	var p := PracticeScreen.new(_practice_weapon)
	p.back_pressed.connect(show_title)
	p.start.connect(func(snapshot, label):
		_practice_weapon = Rules.player_of(snapshot)["weapon"]
		_enter_combat(CombatSession.practice(snapshot, label)))
	_set_screen(p)


func open_settings() -> void:
	_open_overlay(Overlays.settings(flow.settings(), _apply_settings, func():
		flow.save_settings()
		close_overlay()
		# 开发模式等开关会影响当前页面的内容
		if screen is TitleScreen:
			show_title()
		elif screen is WeaponScreen:
			show_weapons()))


func _continue() -> void:
	var err: String = flow.continue_saved()
	if err != "":
		show_title(err)
		return
	route()


func _start_run(weapon_id: String, run_seed: int) -> void:
	flow.start(weapon_id, run_seed)
	sfx.play("confirm")
	route()


## 按本局所处的稳定阶段显示对应页面。
func route() -> void:
	if not flow.active():
		show_title()
		return
	match flow.phase():
		RunLogic.ROUTE:
			var h := HubScreen.new(flow)
			h.depart.connect(_depart)
			h.menu_pressed.connect(_run_menu)
			_set_screen(h)
		RunLogic.PLANNING:
			_enter_combat(CombatSession.for_run(flow))
		RunLogic.REWARD, RunLogic.SHOP:
			var s := StepScreen.new(flow)
			s.acted.connect(func():
				sfx.play("reward")
				route())
			s.menu_pressed.connect(_run_menu)
			_set_screen(s)
		RunLogic.END:
			var e := EndScreen.new(flow)
			var weapon_id: String = flow.run["weapon"]
			e.again_pressed.connect(func():
				flow.clear()
				_start_run(weapon_id, -1))
			e.change_weapon_pressed.connect(func():
				flow.clear()
				show_weapons())
			e.title_pressed.connect(func():
				flow.clear()
				show_title())
			_set_screen(e)


func _depart(node_id: String) -> void:
	var err: String = flow.enter(node_id)
	if err != "":
		notify(err)
		return
	sfx.play("confirm")
	route()


func _enter_combat(session: CombatSession) -> void:
	close_overlay()
	if screen != null:
		screen.queue_free()
		screen = null
	if arena != null:
		arena.queue_free()
	arena = ArenaView.new()
	arena.sfx = sfx
	add_child(arena)
	var c := CombatScreen.new()
	c.setup(session, arena, sfx, flow.settings())
	c.finished.connect(_on_combat_finished.bind(session))
	c.menu_requested.connect(_combat_menu.bind(session))
	screen = c
	_ui.add_child(c)
	_ui.move_child(_notice, -1)


func _on_combat_finished(_outcome: String, session: CombatSession) -> void:
	flow.save_settings()
	if session.is_practice():
		show_practice()
	else:
		route()


func _combat_menu(session: CombatSession) -> void:
	if overlay != null:
		close_overlay()
		return
	var items: Array = [["继续", close_overlay], ["战斗日志", func():
		close_overlay()
		if screen is CombatScreen:
			(screen as CombatScreen).toggle_log()], ["设置", open_settings_in_combat]]
	if session.is_practice():
		items.append(["离开演武场", show_practice])
		_open_overlay(Overlays.menu("暂停", "演武场不存档。", items))
	else:
		items.append(["回到标题", func(): show_title()])
		var note: String = "进度在每个回合结算后自动保存，回到标题后可以从这一回合继续。"
		if flow.unsaved:
			note = "上一次存档失败，现在回到标题会丢掉没保存的回合。"
			items.insert(1, ["重试保存", func():
				if flow.retry_save():
					notify("已保存。")
				close_overlay()])
		_open_overlay(Overlays.menu("暂停", note, items))


func open_settings_in_combat() -> void:
	_open_overlay(Overlays.settings(flow.settings(), _apply_settings, func():
		flow.save_settings()
		close_overlay()))


func _run_menu() -> void:
	_open_overlay(Overlays.menu("菜单", "这一局已自动保存，可以随时回来继续。", [
		["继续", close_overlay],
		["设置", open_settings_in_combat],
		["回到标题", func(): show_title()],
	]))


# ---------- 提示 ----------

func notify(text: String, seconds: float = 2.4) -> void:
	_notice.text = text
	_notice.visible = true
	_notice.modulate.a = 1.0
	var tw: Tween = _notice.create_tween()
	tw.tween_interval(seconds)
	tw.tween_property(_notice, "modulate:a", 0.0, 0.3)
	tw.tween_callback(_notice.hide)


func _on_save_failed(message: String) -> void:
	notify(message, 5.0)
	sfx.play("deny")


# ---------- 界面自动操作（只在带 --drive 参数启动时启用，用于验收截图） ----------

func _start_driver_if_asked() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--drive=") and ResourceLoader.exists("res://tests/ui_driver.gd"):
			var d: Node = load("res://tests/ui_driver.gd").new()
			d.set("main", self)
			d.set("script_name", a.trim_prefix("--drive="))
			add_child(d)
