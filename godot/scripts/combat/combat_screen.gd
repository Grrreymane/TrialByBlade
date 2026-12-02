class_name CombatScreen
extends Control
## 战斗界面：行动选择、落点与朝向输入、敌方意图与回合演出的调度。
##
## 画面构成参照《太阁立志传 5 DX》个人战：常驻的只有体力、气力、状态和几张指令牌；
## 其余信息画在场地上（脚下的体力条、移动圈、攻击范围），对手的详细情报只在光标指到时出现。
##
## 输入只产生一条玩家指令；敌方指令在回合开始时就已锁定，
## 悬停、取消、换技能、切换意图显示都不会让它们重算。
##
## 一回合只做一件事，决定做完就执行，没有“确认”这一步（和原作一样）：
##   出招 = 点落点 → 点朝向；秘技（原地发动）= 选牌 → 点朝向；
##   轻功 = 选牌 → 点落点；防御和不用瞄准的秘技 = 选牌即执行。

signal finished(outcome: String)
signal menu_requested

const STEP_DEST := "DEST"
const STEP_FACING := "FACING"
## 手里没有拿着任何行动（整弦回合的开头：出不了招，等玩家点防御或凝弦）。
const STEP_NONE := "NONE"
## 光标“指到”对手的宽容度：身体按屏幕像素算，落点按场地上的米算。
const BODY_HEIGHT := 2.2
const BODY_PICK_PX := 26.0
const DEST_PICK_M := 0.6
## 定朝向时，光标离落点不到这么远（米）就不从它算方向：线段太短，算出来的方向是乱的。
## 这时朝最近的对手。所以在落点上再点一下（双击）= 走到那里，朝最近的对手出手。
const FACING_DEADZONE_M := 0.25

var session: CombatSession
var arena: ArenaView
var sfx: Sfx
var settings: Dictionary = {}

var _snapshot: Dictionary = {}
var _locked: Dictionary = {}
var _me: Dictionary = {}
var _kind: String = Rules.MOVE_ATTACK
var _tid: String = ""
var _step: String = STEP_DEST
var _dest: Array = [0.0, 0.0]
var _facing: int = 0
var _preferred: String = ""
var _hover: Array = [0.0, 0.0]
var _mouse: Vector2 = Vector2.ZERO
var _hover_legal: String = ""
var _busy: bool = false
var _over: bool = false
var _log_lines: Array = []
var _names: Dictionary = {}
var _hp_shown: Dictionary = {}
var _hover_id: String = ""
var _floats: Array = []

var _round_label: Label
var _hp_bar: ProgressBar
var _hp_label: Label
var _qi_label: Label
var _status_row: HBoxContainer
var _status_panel: PanelContainer
var _action_box: HBoxContainer
var _action_buttons: Array = []
var _log_panel: PanelContainer
var _log_label: Label
var _log_scroll: ScrollContainer
var _float_layer: Control
var _foot_bars: Dictionary = {}
var _intent_labels: Dictionary = {}
var _tag_layer: Control
var _info: PanelContainer
var _info_box: VBoxContainer
var _toast: Label
var _banner: Label


func setup(p_session: CombatSession, p_arena: ArenaView, p_sfx: Sfx, p_settings: Dictionary) -> void:
	session = p_session
	arena = p_arena
	sfx = p_sfx
	settings = p_settings


func _ready() -> void:
	UIKit.full_rect(self)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_build()
	arena.hp_shown.connect(_on_hp_shown)
	arena.float_text.connect(_on_float_text)
	arena.shake_enabled = bool(settings.get("shake", true))
	arena.flash_enabled = bool(settings.get("flash", true))
	arena.view_frac = Rect2(0.03, 0.06, 0.94, 0.77)
	arena.setup(session.snapshot())
	for entry in session.history():
		_names_from(session.snapshot())
		_log_lines.append_array(CombatLog.lines(entry["events"], _names))
	_begin_round()


# ---------- 界面搭建 ----------

func _outlined(l: Label, width: int = 5) -> Label:
	l.add_theme_color_override("font_outline_color", UIKit.PAPER_LIGHT)
	l.add_theme_constant_override("outline_size", width)
	return l


func _build() -> void:
	# 场地上的东西垫在最下面：脚下体力条、意图名、预计伤害
	_float_layer = Control.new()
	UIKit.full_rect(_float_layer)
	_float_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_float_layer)
	_tag_layer = Control.new()
	UIKit.full_rect(_tag_layer)
	_tag_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_tag_layer)

	# 左上：体力、气力、状态
	_status_panel = UIKit.panel(Color(UIKit.INK, 0.55), Color(UIKit.PAPER_LIGHT, 0.9), 1, 10)
	_status_panel.position = Vector2(12, 12)
	add_child(_status_panel)
	var sbox: VBoxContainer = UIKit.vbox(4)
	sbox.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_status_panel.add_child(sbox)
	var hp_row: HBoxContainer = UIKit.hbox(8)
	hp_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hp_bar = UIKit.bar(100, 100, UIKit.INDIGO, Vector2(220, 14))
	_hp_bar.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	hp_row.add_child(_hp_bar)
	_hp_label = UIKit.label("100", 18, UIKit.INK, true)
	hp_row.add_child(_hp_label)
	sbox.add_child(hp_row)
	_qi_label = UIKit.label("", 20, UIKit.GOLD)
	sbox.add_child(_qi_label)
	_status_row = UIKit.hbox(5)
	_status_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	sbox.add_child(_status_row)

	# 顶部正中：第几战、第几回合
	_round_label = _outlined(UIKit.label("", 15, UIKit.INK_SOFT))
	_round_label.set_anchors_and_offsets_preset(Control.PRESET_CENTER_TOP)
	_round_label.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_round_label.offset_top = 10
	add_child(_round_label)

	# 右上：菜单
	var menu: Button = UIKit.button("≡", _open_menu, 22)
	menu.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT)
	menu.offset_left = -58
	menu.offset_right = -12
	menu.offset_top = 12
	menu.offset_bottom = 54
	menu.tooltip_text = "菜单（Esc）：日志、设置、回到标题"
	add_child(menu)

	# 底部正中：指令牌
	var bottom := CenterContainer.new()
	bottom.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
	bottom.offset_top = -106
	bottom.offset_bottom = -8
	bottom.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(bottom)
	_action_box = UIKit.hbox(8)
	_action_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	bottom.add_child(_action_box)

	# 光标指到对手时的情报卡
	_info = UIKit.panel(UIKit.CINNABAR_DARK, UIKit.PAPER_LIGHT, 2, 10)
	_info.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_info.visible = false
	add_child(_info)
	_info_box = UIKit.vbox(2)
	_info_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_info.add_child(_info_box)

	# 日志：默认收起，L 或菜单里打开
	_log_panel = UIKit.panel(UIKit.INK_SOFT, Color(UIKit.PAPER_LIGHT, 0.95), 1, 10)
	_log_panel.position = Vector2(12, 120)
	_log_panel.visible = false
	add_child(_log_panel)
	_log_scroll = ScrollContainer.new()
	_log_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_log_scroll.custom_minimum_size = Vector2(300, 380)
	_log_panel.add_child(_log_scroll)
	_log_label = UIKit.wrap_label("", 14, UIKit.INK_SOFT, 284)
	_log_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_log_scroll.add_child(_log_label)

	_toast = UIKit.label("", 18, UIKit.PAPER_LIGHT, true)
	_toast.add_theme_stylebox_override("normal", UIKit.panel_style(UIKit.CINNABAR_DARK, UIKit.CINNABAR_DARK, 1, 12))
	_toast.set_anchors_and_offsets_preset(Control.PRESET_CENTER_TOP)
	_toast.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_toast.offset_top = 44
	_toast.visible = false
	add_child(_toast)

	_banner = UIKit.title("", 96, UIKit.CINNABAR)
	_banner.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	_banner.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_banner.grow_vertical = Control.GROW_DIRECTION_BOTH
	_outlined(_banner, 14)
	_banner.visible = false
	add_child(_banner)


func _names_from(snapshot: Dictionary) -> void:
	var seen: Dictionary = {}
	var total: Dictionary = {}
	for a in snapshot["actors"]:
		total[a["name"]] = int(total.get(a["name"], 0)) + 1
	for a in snapshot["actors"]:
		var n: String = a["name"]
		if int(total[n]) > 1:
			seen[n] = int(seen.get(n, 0)) + 1
			n = "%s%s" % [n, ["甲", "乙", "丙"][int(seen[n]) - 1]]
		_names[a["id"]] = n


# ---------- 回合开始 ----------

func _begin_round() -> void:
	_snapshot = session.snapshot()
	_locked = session.locked()
	_me = Rules.player_of(_snapshot)
	_names_from(_snapshot)
	_busy = false
	_hp_shown.clear()
	for a in _snapshot["actors"]:
		_hp_shown[a["id"]] = int(a["hp"])
	if _preferred != "" and not bool(Rules.find_actor(_snapshot, _preferred).get("alive", false)):
		_preferred = ""
	_round_label.text = "%s · 回合 %d" % [session.title, int(_snapshot["round"])]
	_build_field_marks()
	_kind = ""
	_tid = ""
	_step = STEP_NONE
	_rebuild_actions()
	# 默认手里拿着“出招”：进回合就能直接点落点。整弦时出不了招，就什么都不拿。
	if _probe(Rules.MOVE_ATTACK, "") == "":
		_select(Rules.MOVE_ATTACK, "", true)
	else:
		_sync_action_buttons()
		_refresh_preview()
	_refresh_status()
	_refresh_log()
	arena.show_intents(_snapshot, _locked, settings.get("intent_mode", "FULL"))


func _probe(kind: String, tid: String) -> String:
	var cmd: Dictionary = Rules.command(int(_snapshot["round"]), "player", kind, _me["pos"], int(_me["facing"]), tid)
	return Rules.check_command(_snapshot, _me, cmd)


func _rebuild_actions() -> void:
	UIKit.clear(_action_box)
	_action_buttons.clear()
	var basic: Dictionary = _me["basic"]
	_add_action("A", "出招", 0, Rules.MOVE_ATTACK, "",
		"点落点，再点朝向 · 不耗气\n移动 %s 米 · %s" % [UIKit._num(_me["move"]), UIKit.weapon_stats(basic)]
		+ ("\n实际放箭后，下一回合要整弦" if Rules.is_bow(_me) else ""))
	var slots: Array = _me["techniques"]
	for i in slots.size():
		var t: Dictionary = Content.technique(slots[i])
		_add_action(str(i + 1), t["name"], int(t["cost"]), Rules.TECHNIQUE, slots[i], _technique_tip(t))
	var q: String = _me.get("qinggong", "")
	if q != "":
		var qt: Dictionary = Content.technique(q)
		_add_action("4", qt["name"], int(qt["cost"]), Rules.TECHNIQUE, q, _technique_tip(qt))
	_add_action("F", "防御", 0, Rules.DEFEND, "", "一按就执行 · 原地不动，这一回合受到的伤害减半 · 回气 +2")


func _technique_tip(t: Dictionary) -> String:
	var how: String = "原地发动：选牌，再点朝向"
	if float(t["move_max"]) > 0.0:
		how = "选牌，再点落点"
	elif not (t["attack"] is Dictionary):
		how = "一按就执行"
	var lines: Array = [how, UIKit.technique_stats(t), t["desc"]]
	if t.get("detail", "") != "":
		lines.append(t["detail"])
	return "\n".join(lines)


## 一张指令牌：上面是这一招的形状，下面是名字；角上是快捷键和气耗（圆点）。说明只在悬停时出现。
func _add_action(key: String, title_text: String, cost: int, kind: String, tid: String, tip: String) -> void:
	var art: CardArt
	var art_size := Vector2(0, 44)
	if kind == Rules.DEFEND:
		art = CardArt.for_defend(art_size, true)
	elif kind == Rules.MOVE_ATTACK:
		art = CardArt.for_weapon(_me["weapon"], art_size, 0.0, true)
	else:
		art = CardArt.for_id(tid, art_size, true)
	var b: Button = UIKit.art_button(art, title_text, Callable(), Vector2(98, 94), 16)
	b.toggle_mode = true
	var pressed := UIKit.panel_style(UIKit.CINNABAR, Color("f3ddd3"), 3, 10)
	b.add_theme_stylebox_override("pressed", pressed)
	b.add_theme_stylebox_override("hover_pressed", pressed)
	var k: Label = UIKit.label(key, 12, UIKit.INK_FAINT)
	k.position = Vector2(6, 2)
	b.add_child(k)
	if cost > 0:
		var pips: Label = UIKit.label("●".repeat(cost), 10, UIKit.GOLD)
		pips.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT)
		pips.grow_horizontal = Control.GROW_DIRECTION_BEGIN
		pips.offset_right = -6
		pips.offset_top = 3
		b.add_child(pips)
	var why: String = _probe(kind, tid)
	b.tooltip_text = tip
	if why != "":
		b.disabled = true
		art.modulate.a = 0.35
		(b.find_child("Title", true, false) as Label).add_theme_color_override("font_color", UIKit.INK_FAINT)
		b.tooltip_text = "现在不能用：%s\n%s" % [Rules.reason_text(why), tip]
	b.pressed.connect(func(): _select(kind, tid))
	_action_box.add_child(b)
	_action_buttons.append({"button": b, "kind": kind, "tid": tid})


# ---------- 选择行动 ----------

func _needs_dest() -> bool:
	return Rules.move_limit(_me, _kind, _tid) > Geom.eps


func _needs_facing() -> bool:
	return not Rules.attack_profile(_me, _kind, _tid).is_empty()


func _select(kind: String, tid: String, silent: bool = false) -> void:
	if _busy or _over:
		return
	var why: String = _probe(kind, tid)
	if why != "":
		_show_toast(Rules.reason_text(why))
		if sfx != null:
			sfx.play("deny")
		_sync_action_buttons()
		return
	_kind = kind
	_tid = tid
	_dest = [float(_me["pos"][0]), float(_me["pos"][1])]
	_facing = int(_me["facing"])
	_sync_action_buttons()
	if _needs_dest():
		_step = STEP_DEST
	elif _needs_facing():
		_step = STEP_FACING
	else:
		# 不用选落点、也不用瞄准（防御、凝弦）：决定已经做完，直接执行
		_commit()
		return
	if not silent and sfx != null:
		sfx.play("select")
	_update_from_mouse()
	_refresh_preview()


func _sync_action_buttons() -> void:
	for entry in _action_buttons:
		var b: Button = entry["button"]
		b.set_pressed_no_signal(entry["kind"] == _kind and entry["tid"] == _tid)


# ---------- 输入 ----------

## 鼠标位置从事件里记，不向系统查询：这样界面上方的移动也能跟上。
func _input(event: InputEvent) -> void:
	if event is InputEventMouse:
		_mouse = event.position


func _unhandled_input(event: InputEvent) -> void:
	if _over:
		return
	if event is InputEventKey and event.pressed and not event.echo:
		_on_key(event.keycode)
		get_viewport().set_input_as_handled()
		return
	if _busy:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			_skip()
		return
	if event is InputEventMouseMotion:
		_update_from_mouse()
		_refresh_preview()
	elif event is InputEventMouseButton and event.pressed:
		if event.button_index == MOUSE_BUTTON_LEFT:
			_update_from_mouse()
			_on_ground_click()
		elif event.button_index == MOUSE_BUTTON_RIGHT:
			_back()
		get_viewport().set_input_as_handled()


func _on_key(code: int) -> void:
	match code:
		KEY_L:
			toggle_log()
		KEY_X:
			_toggle_speed()
		KEY_I:
			_toggle_intent()
		KEY_SPACE:
			_skip()
		KEY_ESCAPE:
			if _busy or not _back():
				_open_menu()
	if _busy:
		return
	match code:
		KEY_A, KEY_Q:
			_select(Rules.MOVE_ATTACK, "")
		KEY_1, KEY_2, KEY_3, KEY_KP_1, KEY_KP_2, KEY_KP_3:
			var i: int = [KEY_1, KEY_2, KEY_3].find(code)
			if i < 0:
				i = [KEY_KP_1, KEY_KP_2, KEY_KP_3].find(code)
			if i < _me["techniques"].size():
				_select(Rules.TECHNIQUE, _me["techniques"][i])
		KEY_4, KEY_KP_4:
			if _me.get("qinggong", "") != "":
				_select(Rules.TECHNIQUE, _me["qinggong"])
		KEY_F:
			_select(Rules.DEFEND, "")
		KEY_TAB:
			_cycle_target()


func _update_from_mouse() -> void:
	if arena == null or arena.camera == null:
		return
	_hover = arena.screen_to_rule(_mouse)
	if _busy or _over:
		return
	_hover_id = _foe_under_cursor()
	if _step == STEP_DEST:
		var limit: float = Rules.move_limit(_me, _kind, _tid)
		_dest = Geom.clamp_move(_me["pos"], _hover, limit, float(_snapshot["arena"].get("radius", 0.0)), Content.actor_radius())
		_facing = _auto_facing()
		_hover_legal = Rules.check_command(_snapshot, _me, _command())
	elif _step == STEP_FACING:
		var aim: Array = _aim_point()
		_facing = _auto_facing() if Geom.dist(_dest, aim) < FACING_DEADZONE_M else Geom.facing_to(_dest, aim, _facing)
		_hover_legal = ""


## 光标指着哪个对手：指在它身上（屏幕上从脚到头的一段），或指在它这回合的落点上。没有则返回 ""。
func _foe_under_cursor() -> String:
	var best: String = ""
	var best_d: float = 1.0
	for foe in Rules.living(_snapshot, 1):
		var feet: Vector2 = arena.rule_to_screen(foe["pos"])
		var head: Vector2 = arena.rule_to_screen(foe["pos"], BODY_HEIGHT)
		var on_body: float = Geometry2D.get_closest_point_to_segment(_mouse, feet, head).distance_to(_mouse) / BODY_PICK_PX
		var on_dest: float = Geom.dist(_hover, _foe_future(foe)) / DEST_PICK_M
		var d: float = minf(on_body, on_dest)
		if d < best_d:
			best_d = d
			best = foe["id"]
	return best


## 定朝向时光标该对准的点。指在对手身上时对准它脚下，指在它的落点上时对准落点；
## 否则就是光标下的地面。只是帮玩家对准，不改变规则。
func _aim_point() -> Array:
	if _hover_id == "":
		return _hover
	var foe: Dictionary = Rules.find_actor(_snapshot, _hover_id)
	var future: Array = _foe_future(foe)
	return future if Geom.dist(_hover, future) < DEST_PICK_M else foe["pos"]


## 选落点时先替玩家朝向一个合理的方向，方便看范围；真正的朝向在下一步确定。
func _auto_facing() -> int:
	var profile: Dictionary = Rules.attack_profile(_me, _kind, _tid)
	if profile.is_empty():
		# 纯移动：朝移动方向
		return Geom.facing_to(_me["pos"], _dest, int(_me["facing"]))
	var best: Array = []
	var best_d: float = INF
	for foe in Rules.living(_snapshot, 1):
		var p: Array = _foe_future(foe)
		var d: float = Geom.dist(_dest, p)
		if foe["id"] == _preferred:
			d -= 1000.0
		if d < best_d:
			best_d = d
			best = p
	if best.is_empty():
		return int(_me["facing"])
	return Geom.facing_to(_dest, best, int(_me["facing"]))


## 敌人这回合结束时会在哪。CATEGORY 模式下看不到终点，只能用当前位置。
func _foe_future(foe: Dictionary) -> Array:
	if settings.get("intent_mode", "FULL") == "FULL":
		var cmd: Dictionary = _locked.get(foe["id"], {})
		if cmd.get("kind", "") != Rules.DEFEND and cmd.has("destination"):
			return cmd["destination"]
	return foe["pos"]


## 点在场地上。每种行动的最后一下点击就是执行，没有另外的确认。
func _on_ground_click() -> void:
	match _step:
		STEP_DEST:
			if _hover_legal != "":
				_show_toast(Rules.reason_text(_hover_legal))
				if sfx != null:
					sfx.play("deny")
				return
			if not _needs_facing():
				_commit()
				return
			_step = STEP_FACING
			if sfx != null:
				sfx.play("click")
			_update_from_mouse()
			_refresh_preview()
		STEP_FACING:
			# 朝向点在谁身上，就优先打谁
			_preferred = _hover_id
			_commit()
		STEP_NONE:
			# 手里没有行动（整弦）：告诉玩家为什么点地面没用
			_show_toast(Rules.reason_text(_probe(Rules.MOVE_ATTACK, "")))
			if sfx != null:
				sfx.play("deny")


## 右键 / Esc：退回上一步。
## 定朝向时退回选落点；手里拿着秘技或轻功时放下它、回到“出招”。已经没得退时返回 false。
func _back() -> bool:
	if _busy or _over:
		return false
	if _step == STEP_FACING and _needs_dest():
		_step = STEP_DEST
		if sfx != null:
			sfx.play("click")
		_update_from_mouse()
		_refresh_preview()
		return true
	if _kind != "" and _kind != Rules.MOVE_ATTACK and _probe(Rules.MOVE_ATTACK, "") == "":
		_select(Rules.MOVE_ATTACK, "")
		return true
	return false


func _cycle_target() -> void:
	var foes: Array = Rules.living(_snapshot, 1)
	if foes.is_empty():
		return
	var ids: Array = [""]
	for f in foes:
		ids.append(f["id"])
	_preferred = ids[(ids.find(_preferred) + 1) % ids.size()]
	_update_from_mouse()
	_refresh_preview()


# ---------- 预览：全部画在场地上 ----------

func _command() -> Dictionary:
	if _kind == "":
		return {}
	var dest: Array = _me["pos"] if _kind == Rules.DEFEND else _dest
	var facing: int = int(_me["facing"]) if _kind == Rules.DEFEND else _facing
	return Rules.command(int(_snapshot["round"]), "player", _kind, dest, facing, _tid, _preferred)


func _tag(text: String, at: Array, lift: float, bg: Color) -> void:
	var l: Label = UIKit.label(text, 17, UIKit.PAPER_LIGHT, true)
	var sb: StyleBoxFlat = UIKit.flat(bg, 10)
	sb.content_margin_left = 9
	sb.content_margin_right = 9
	sb.content_margin_top = 1
	sb.content_margin_bottom = 1
	l.add_theme_stylebox_override("normal", sb)
	_tag_layer.add_child(l)
	var s: Vector2 = arena.rule_to_screen(at, lift)
	l.position = s - Vector2(l.get_minimum_size().x * 0.5, l.get_minimum_size().y)


func _refresh_preview() -> void:
	if _busy or _over:
		return
	UIKit.clear(_tag_layer)
	_refresh_info()
	if _kind == "":
		arena.show_preview({})
		return
	var full: bool = settings.get("intent_mode", "FULL") == "FULL"
	var cmd: Dictionary = _command()
	var legal: String = Rules.check_command(_snapshot, _me, cmd)
	var profile: Dictionary = Rules.attack_profile(_me, _kind, _tid)
	var hits: Array = []
	if legal == "" and full:
		# 完整意图下直接试算这一回合，把结果标在头顶
		var res: Dictionary = Rules.resolve_round(_snapshot, cmd, _locked, {})
		var dealt: Dictionary = {}
		var taken: int = 0
		for e in res["events"]:
			if e["t"] == "DAMAGE":
				if e["target"] == "player":
					taken += int(e["amount"])
				elif e["source"] == "player":
					dealt[e["target"]] = int(dealt.get(e["target"], 0)) + int(e["amount"])
		# 数字标在人现在站的地方的头顶；金圈标在它被打中时所在的位置
		for id in dealt:
			hits.append(Rules.find_actor(res["state"], id)["pos"])
			_tag("-%d" % int(dealt[id]), Rules.find_actor(_snapshot, id)["pos"], 2.5, UIKit.INDIGO)
		if taken > 0:
			_tag("-%d" % taken, _me["pos"], 2.5, UIKit.CINNABAR)
	arena.show_preview({
		"start": _me["pos"], "move_limit": Rules.move_limit(_me, _kind, _tid),
		"dest": _dest, "facing": _facing, "profile": profile, "show_sector": true,
		"legal": legal == "", "hits": hits, "step": _step,
	})


## 对手的情报：只在光标指到它（或它的落点）时出现。
func _refresh_info() -> void:
	var foe: Dictionary = Rules.find_actor(_snapshot, _hover_id) if _hover_id != "" else {}
	if foe.is_empty() or _busy or _over:
		_info.visible = false
		return
	UIKit.clear(_info_box)
	var max_qi: int = int(Content.config()["combat"]["qi_max"])
	var head: HBoxContainer = UIKit.hbox(6)
	head.add_child(UIKit.label(_names[foe["id"]], 17, UIKit.CINNABAR_DARK, true))
	head.add_child(UIKit.label(Content.weapon(foe["weapon"])["name"], 15, UIKit.INK_SOFT))
	if foe["id"] == _preferred:
		head.add_child(UIKit.label("◎", 15, UIKit.GOLD))
	_info_box.add_child(head)
	var hp_row: HBoxContainer = UIKit.hbox(6)
	var bar: ProgressBar = UIKit.bar(float(foe["hp"]), float(foe["max_hp"]), UIKit.CINNABAR, Vector2(110, 8))
	bar.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	hp_row.add_child(bar)
	hp_row.add_child(UIKit.label("%d / %d" % [int(foe["hp"]), int(foe["max_hp"])], 14, UIKit.INK))
	_info_box.add_child(hp_row)
	_info_box.add_child(UIKit.label(_qi_text(int(foe["qi"]), max_qi), 13, UIKit.GOLD))
	var cmd: Dictionary = _locked.get(foe["id"], {})
	var notes: Array = []
	if not cmd.is_empty():
		if settings.get("intent_mode", "FULL") != "FULL":
			notes.append(EnemyAI.category_of(_snapshot, foe, cmd))
		elif cmd["kind"] == Rules.DEFEND:
			notes.append("防御")
		elif cmd["kind"] == Rules.TECHNIQUE:
			notes.append(Content.name_of(cmd["technique_id"]))
		else:
			notes.append("出招")
	if Rules.is_recovering(foe):
		notes.append("整弦")
	if bool(foe.get("bow_focus", false)):
		notes.append("凝弦")
	if not notes.is_empty():
		_info_box.add_child(UIKit.label(" · ".join(notes), 14, UIKit.INK))
	_info.reset_size()
	_info.visible = true
	var vp: Vector2 = get_viewport_rect().size
	var at: Vector2 = _mouse + Vector2(22, -_info.size.y - 10)
	at.x = clampf(at.x, 8.0, vp.x - _info.size.x - 8.0)
	at.y = clampf(at.y, 8.0, vp.y - _info.size.y - 8.0)
	_info.position = at


# ---------- 提交与演出 ----------

## 把手里的行动交给规则层结算，然后演出。这一回合的决定到此为止。
func _commit() -> void:
	if _busy or _over or _kind == "":
		return
	var res: Dictionary = session.submit(_command())
	if not res["ok"]:
		_show_toast(Rules.reason_text(res["error"]))
		if sfx != null:
			sfx.play("deny")
		return
	if sfx != null:
		sfx.play("confirm")
	_play(res)


func _play(res: Dictionary) -> void:
	_busy = true
	_info.visible = false
	UIKit.clear(_tag_layer)
	for entry in _action_buttons:
		entry["button"].disabled = true
		entry["button"].set_pressed_no_signal(false)
	for id in _intent_labels:
		_intent_labels[id].visible = false
	_log_lines.append_array(CombatLog.lines(res["events"], _names))
	_refresh_log()
	var end_state: Dictionary = session.snapshot()
	await arena.play_round(res["events"], end_state, float(settings.get("speed", 1.0)))
	if not is_inside_tree():
		return
	for a in end_state["actors"]:
		_hp_shown[a["id"]] = int(a["hp"])
	if res["outcome"] == Rules.CONTINUE:
		_begin_round()
		return
	_over = true
	_busy = false
	_snapshot = end_state
	_me = Rules.player_of(_snapshot)
	_refresh_status()
	var won: bool = res["outcome"] == Rules.VICTORY
	_banner.text = "胜" if won else "负伤退场"
	_banner.add_theme_color_override("font_color", UIKit.CINNABAR if won else UIKit.INK)
	_banner.visible = true
	if sfx != null:
		sfx.play("win" if won else "lose")
	await get_tree().create_timer(1.3).timeout
	if is_inside_tree():
		finished.emit(res["outcome"])


func _skip() -> void:
	if _busy:
		arena.request_skip()


func _toggle_speed() -> void:
	settings["speed"] = 2.0 if float(settings.get("speed", 1.0)) < 1.5 else 1.0
	_show_toast("速度 ×%d" % int(round(float(settings["speed"]))))


## 只改变显示，不会让敌人重新决定。
func _toggle_intent() -> void:
	settings["intent_mode"] = "CATEGORY" if settings.get("intent_mode", "FULL") == "FULL" else "FULL"
	_show_toast("意图：%s" % ("完整" if settings["intent_mode"] == "FULL" else "只看类别"))
	if not _busy and not _over:
		arena.show_intents(_snapshot, _locked, settings["intent_mode"])
		_refresh_intent_labels()
		_update_from_mouse()
		_refresh_preview()


func _open_menu() -> void:
	_info.visible = false
	menu_requested.emit()


func toggle_log() -> void:
	_log_panel.visible = not _log_panel.visible
	_refresh_log()


# ---------- 左上的状态 ----------

func _qi_text(qi: int, max_qi: int) -> String:
	return "●".repeat(qi) + "○".repeat(maxi(0, max_qi - qi))


func _seal(text: String, color: Color, tip: String) -> void:
	var l: Label = UIKit.label(text, 14, UIKit.PAPER_LIGHT, true)
	var sb: StyleBoxFlat = UIKit.flat(color, 3)
	sb.content_margin_left = 7
	sb.content_margin_right = 7
	sb.content_margin_top = 1
	sb.content_margin_bottom = 1
	l.add_theme_stylebox_override("normal", sb)
	l.mouse_filter = Control.MOUSE_FILTER_STOP
	l.tooltip_text = tip
	_status_row.add_child(l)


func _refresh_status() -> void:
	var max_qi: int = int(Content.config()["combat"]["qi_max"])
	var hp: int = int(_hp_shown.get("player", _me["hp"]))
	_hp_bar.max_value = float(_me["max_hp"])
	_hp_bar.value = float(hp)
	_hp_label.text = str(hp)
	_qi_label.text = _qi_text(int(_me["qi"]), max_qi)
	UIKit.clear(_status_row)
	if Rules.is_recovering(_me):
		_seal("整弦", UIKit.CINNABAR, "上一回合放过箭：这一回合只能防御，或用已装备的凝弦式。")
	if bool(_me.get("bow_focus", false)):
		_seal("凝弦", UIKit.GOLD, "下一次实际放箭基础伤害 +6。")
	if not Rules.has_passive(_me, "STORE").is_empty() and _me.get("last_action", "") == Rules.DEFEND:
		_seal("蓄锋", UIKit.GOLD, "上一回合防御了：这一回合出手基础伤害 +4。")
	var guard: Dictionary = Rules.has_passive(_me, "GUARD")
	if not guard.is_empty() and int(_me["hp"]) <= int(guard["hp_threshold"]):
		_seal("护元", UIKit.GOLD, "体力不超过 35：这一回合受到的伤害 ×0.85。")
	var tips: Array = ["体力 %d / %d · 气力 %d / %d · %s" % [hp, int(_me["max_hp"]), int(_me["qi"]), max_qi, Content.weapon(_me["weapon"])["name"]]]
	for pid in _me["passives"]:
		tips.append("%s：%s" % [Content.name_of(pid), Content.passive(pid).get("detail", Content.passive(pid)["desc"])])
	_status_panel.tooltip_text = "\n".join(tips)


func _refresh_log() -> void:
	_log_label.text = "\n".join(_log_lines) if not _log_lines.is_empty() else "战斗日志会记在这里。"
	if not _log_panel.visible:
		return
	await get_tree().process_frame
	if is_instance_valid(_log_scroll):
		_log_scroll.scroll_vertical = 100000


# ---------- 场地上的标记 ----------

## 每个人脚下一条体力条；对手用秘技时，在它的落点旁标出招名。
func _build_field_marks() -> void:
	for id in _foot_bars:
		_foot_bars[id].queue_free()
	_foot_bars.clear()
	for id in _intent_labels:
		_intent_labels[id].queue_free()
	_intent_labels.clear()
	for a in _snapshot["actors"]:
		if not bool(a["alive"]):
			continue
		var mine: bool = int(a["team"]) == 0
		var bar: ProgressBar = UIKit.bar(float(a["hp"]), float(a["max_hp"]), UIKit.INDIGO if mine else UIKit.CINNABAR, Vector2(48, 7))
		var bg: StyleBoxFlat = UIKit.flat(Color(UIKit.PAPER_LIGHT, 0.95), 2)
		bg.border_color = UIKit.INK
		bg.set_border_width_all(1)
		bar.add_theme_stylebox_override("background", bg)
		_float_layer.add_child(bar)
		_foot_bars[a["id"]] = bar
		if not mine:
			var il: Label = _outlined(UIKit.label("", 14, UIKit.CINNABAR_DARK, true))
			_float_layer.add_child(il)
			_intent_labels[a["id"]] = il
	_refresh_intent_labels()


## 完整意图：只给秘技标出招名，写在它的落点旁（路径和范围已经画在地上）。
## 只看类别：地上什么都不画，所以在每个对手脚下写出类别。
func _refresh_intent_labels() -> void:
	var full: bool = settings.get("intent_mode", "FULL") == "FULL"
	for id in _intent_labels:
		var il: Label = _intent_labels[id]
		var cmd: Dictionary = _locked.get(id, {})
		il.set_meta("at_dest", full)
		if cmd.is_empty() or _busy:
			il.visible = false
		elif full:
			il.visible = cmd["kind"] == Rules.TECHNIQUE
			if il.visible:
				il.text = Content.name_of(cmd["technique_id"])
		else:
			il.visible = true
			il.text = EnemyAI.category_of(_snapshot, Rules.find_actor(_snapshot, id), cmd)


func _process(_delta: float) -> void:
	if arena == null or arena.camera == null:
		return
	for id in _foot_bars:
		var v: ActorView = arena.actor_view(id)
		var bar: ProgressBar = _foot_bars[id]
		if v == null:
			continue
		bar.visible = not v.is_down()
		bar.value = float(_hp_shown.get(id, bar.value))
		bar.position = arena.world_to_screen(v.position) + Vector2(-24, 12)
	for id in _intent_labels:
		var il: Label = _intent_labels[id]
		var cmd: Dictionary = _locked.get(id, {})
		if not il.visible or cmd.is_empty():
			continue
		var at: Array = cmd["destination"] if bool(il.get_meta("at_dest", true)) else Rules.find_actor(_snapshot, id)["pos"]
		il.position = arena.rule_to_screen(at) + Vector2(-il.size.x * 0.5, 22)


func _on_hp_shown(actor_id: String, hp: int) -> void:
	_hp_shown[actor_id] = hp
	if actor_id == "player":
		_hp_bar.value = float(hp)
		_hp_label.text = str(hp)


## 头顶飘字。新的一条出现时，把同一处还没飘走的旧字往上顶，不让它们叠在一起。
func _on_float_text(world: Vector3, text: String, color: Color) -> void:
	var l: Label = _outlined(UIKit.label(text, 26 if text.begins_with("-") else 17, color, true), 7)
	var holder := Control.new()
	holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_float_layer.add_child(holder)
	holder.add_child(l)
	var sz: Vector2 = l.get_minimum_size()
	holder.position = arena.world_to_screen(world) - Vector2(sz.x * 0.5, sz.y)
	var left: float = holder.position.x
	var right: float = left + sz.x
	var ceiling: float = holder.position.y
	var live: Array = []
	for f in _floats:
		if is_instance_valid(f):
			live.append(f)
	for i in range(live.size() - 1, -1, -1):
		var f: Control = live[i]
		var fl: Label = f.get_child(0)
		var fsz: Vector2 = fl.get_minimum_size()
		if f.position.x + fsz.x < left or f.position.x > right:
			continue
		var bottom: float = f.position.y + fl.position.y + fsz.y
		if bottom > ceiling - 2.0:
			f.position.y -= bottom - ceiling + 2.0
		ceiling = minf(ceiling, f.position.y + fl.position.y)
	live.append(holder)
	_floats = live
	var tw: Tween = l.create_tween().set_parallel(true)
	tw.tween_property(l, "position:y", -46.0, 0.9)
	tw.tween_property(l, "modulate:a", 0.0, 0.9).set_delay(0.45)
	tw.chain().tween_callback(holder.queue_free)


func _show_toast(text: String) -> void:
	_toast.text = text
	_toast.visible = true
	_toast.modulate.a = 1.0
	var tw: Tween = _toast.create_tween()
	tw.tween_interval(1.3)
	tw.tween_property(_toast, "modulate:a", 0.0, 0.3)
	tw.tween_callback(_toast.hide)
