extends Node
## 界面自动操作：用合成的鼠标与键盘事件把游戏真的点一遍，并截图。
## 只在带 "--drive=<脚本名>" 启动时由 main.gd 挂上；不参与游戏逻辑。
##
## 例：godot --path . -- --drive=tour --shots=/tmp/shots
## 事件走引擎正常的输入管线（先界面、后地面），所以也能验证界面点击不穿透。

var main: Node
var script_name: String = ""
var shots_dir: String = "user://shots"
var failures: Array = []
var notes: Array = []
var _shot_index: int = 0
var _opts: Dictionary = {}
## 上一次 perform 定朝向时，光标是否落在了对手身上（界面会自动对准它，朝向就不再等于计划值）。
var _aim_snapped: bool = false


func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--shots="):
			shots_dir = a.trim_prefix("--shots=")
		elif a.begins_with("--opt="):
			var kv: PackedStringArray = a.trim_prefix("--opt=").split(":")
			_opts[kv[0]] = kv[1] if kv.size() > 1 else "1"
	DirAccess.make_dir_recursive_absolute(shots_dir)
	# 用单独的存档目录，不碰玩家的存档
	SaveStore.base_dir = "user://driver_saves"
	DirAccess.make_dir_recursive_absolute(SaveStore.base_dir)
	if _opts.get("keep", "") == "":
		SaveStore.clear_run()
		for f in ["meta.json", "meta.json.bak"]:
			if FileAccess.file_exists(SaveStore.base_dir.path_join(f)):
				DirAccess.remove_absolute(SaveStore.base_dir.path_join(f))
	_fresh_flow()
	await wait(0.3)
	if has_method("run_" + script_name):
		await call("run_" + script_name)
	else:
		fail("没有名为 %s 的脚本" % script_name)
	print("DRIVER_NOTES " + JSON.stringify(notes))
	print("DRIVER_RESULT %s failures=%d %s" % ["FAIL" if not failures.is_empty() else "OK", failures.size(), JSON.stringify(failures)])
	get_tree().quit(1 if not failures.is_empty() else 0)


## 相当于重新启动游戏：内存里的流程丢掉，只留磁盘上的存档。
func _fresh_flow() -> void:
	main.flow = RunFlow.new()
	main.flow.save_failed.connect(main._on_save_failed)
	main.flow.settings()["volume"] = 0.0
	main._apply_settings()
	main.show_title()


# ---------- 工具 ----------

func fail(msg: String) -> void:
	failures.append(msg)
	print("[driver] 失败：" + msg)


func check(cond: bool, msg: String) -> void:
	if not cond:
		fail(msg)


func note(msg: String) -> void:
	notes.append(msg)


func wait(seconds: float) -> void:
	await get_tree().create_timer(seconds).timeout


func frames(n: int = 2) -> void:
	for i in n:
		await get_tree().process_frame


func shot(label: String) -> void:
	await frames(2)
	await RenderingServer.frame_post_draw
	_shot_index += 1
	var img: Image = get_viewport().get_texture().get_image()
	img.save_png(shots_dir.path_join("%02d_%s.png" % [_shot_index, label]))


func _to_window(canvas_pos: Vector2) -> Vector2:
	return get_tree().root.get_final_transform() * canvas_pos


func move_mouse(canvas_pos: Vector2) -> void:
	var ev := InputEventMouseMotion.new()
	ev.position = _to_window(canvas_pos)
	ev.global_position = ev.position
	Input.parse_input_event(ev)
	await frames(2)


func click(canvas_pos: Vector2, button: int = MOUSE_BUTTON_LEFT) -> void:
	await move_mouse(canvas_pos)
	for pressed in [true, false]:
		var ev := InputEventMouseButton.new()
		ev.position = _to_window(canvas_pos)
		ev.global_position = ev.position
		ev.button_index = button
		ev.pressed = pressed
		Input.parse_input_event(ev)
		await frames(2)


func key(code: int) -> void:
	for pressed in [true, false]:
		var ev := InputEventKey.new()
		ev.keycode = code
		ev.physical_keycode = code
		ev.pressed = pressed
		Input.parse_input_event(ev)
		await frames(2)


## 按钮上的字：普通按钮看 text，带小图的按钮（UIKit.art_button）看里面名为 Title 的那一行。
func _button_text(b: Button) -> String:
	var title: Node = b.find_child("Title", true, false)
	return String(b.text) + (String((title as Label).text) if title is Label else "")


func _find_buttons(node: Node, text: String, out: Array) -> void:
	if node is Button and node.is_visible_in_tree() and _button_text(node).contains(text):
		out.append(node)
	for c in node.get_children():
		_find_buttons(c, text, out)


func find_button(text: String, index: int = 0) -> Button:
	var out: Array = []
	_find_buttons(main._ui, text, out)
	return out[index] if index < out.size() else null


## 一个控件是不是整个都在画面里（排版把按钮挤出屏幕的话，玩家点不到）。
func on_screen(c: Control) -> bool:
	return main._ui.get_global_rect().grow(1.0).encloses(c.get_global_rect())


func click_button(text: String, index: int = 0) -> bool:
	var b: Button = find_button(text, index)
	if b == null:
		fail("找不到按钮「%s」" % text)
		return false
	if b.disabled:
		fail("按钮「%s」是禁用的" % text)
		return false
	if not on_screen(b):
		fail("按钮「%s」被挤到画面外面了（%s）" % [text, str(b.get_global_rect())])
		return false
	await click(b.get_global_rect().get_center())
	await frames(3)
	return true


func _find_labels(node: Node, text: String, out: Array) -> void:
	if node is Label and node.is_visible_in_tree() and String(node.text).contains(text):
		out.append(node)
	for c in node.get_children():
		_find_labels(c, text, out)


func has_text(text: String) -> bool:
	var out: Array = []
	_find_labels(main._ui, text, out)
	return not out.is_empty()


func click_text(text: String, index: int = 0) -> bool:
	var out: Array = []
	_find_labels(main._ui, text, out)
	if index >= out.size():
		fail("找不到文字「%s」" % text)
		return false
	await click(out[index].get_global_rect().get_center())
	await frames(3)
	return true


func combat() -> CombatScreen:
	return main.screen as CombatScreen


## 战后页面上的一张牌（按内容 id，或 "heal"、"shop:序号"）。
func card(key: String) -> ItemCard:
	var s: StepScreen = main.screen as StepScreen
	if s == null or not s.cards.has(key):
		fail("页面上没有这张牌：%s" % key)
		return null
	return s.cards[key]


## 点一张牌。牌点一下就生效。
func click_card(key: String) -> void:
	var c: ItemCard = card(key)
	if c == null:
		return
	if not on_screen(c):
		fail("牌「%s」被挤到画面外面了（%s）" % [key, str(c.get_global_rect())])
		return
	await click(c.get_global_rect().get_center())
	await frames(3)


func click_world(p: Array) -> void:
	await click(main.arena.rule_to_screen(p))


# ---------- 战斗：用真实输入执行一条指令 ----------

## 把一条指令用键鼠做出来：选行动 →（点落点）→（点朝向）。最后一下就是执行，没有确认。
## 返回实际提交给规则层的指令，供与计划对照（演武场不记录，返回空）。
func perform(cmd: Dictionary) -> Dictionary:
	var cs: CombatScreen = combat()
	var me: Dictionary = Rules.player_of(cs.session.snapshot())
	var rounds_before: int = cs.session.history().size()
	var tid: String = cmd.get("technique_id", "")
	match cmd["kind"]:
		Rules.DEFEND:
			await key(KEY_F)
		Rules.MOVE_ATTACK:
			await key(KEY_A)
		Rules.TECHNIQUE:
			if tid == me.get("qinggong", ""):
				await key(KEY_4)
			else:
				await key([KEY_1, KEY_2, KEY_3][me["techniques"].find(tid)])
	var needs_dest: bool = Rules.move_limit(me, cmd["kind"], tid) > Geom.eps
	var needs_facing: bool = not Rules.attack_profile(me, cmd["kind"], tid).is_empty()
	if needs_dest:
		await click_world(cmd["destination"])
	_aim_snapped = false
	if needs_facing:
		# 沿计划的朝向找一个不压在对手身上的点来点：这里要验证的是任意角度都点得出来。
		var dir: Array = Geom.dir_of(float(cmd["facing_degrees"]))
		var aim: Array = []
		for k in [2.5, 4.0, 1.4, 6.0, 0.9, 8.0]:
			aim = [float(cmd["destination"][0]) + dir[0] * k, float(cmd["destination"][1]) + dir[1] * k]
			await move_mouse(main.arena.rule_to_screen(aim))
			if cs._hover_id == "":
				break
		_aim_snapped = cs._hover_id != ""
		await click_world(aim)
	await frames(2)
	if cs.session.history().size() == rounds_before:
		fail("指令没有被提交：%s" % JSON.stringify(cmd))
		return {}
	if cs.session.is_practice():
		return {}
	var replay: Array = main.flow.run["replay"]
	var rounds: Array = replay[replay.size() - 1]["rounds"]
	return rounds[rounds.size() - 1]["player"]


func wait_round_end(skip: bool = true) -> void:
	var guard: int = 0
	while is_instance_valid(main.arena) and main.arena.playing and guard < 3000:
		if skip and guard % 10 == 3:
			await key(KEY_SPACE)
		await frames(1)
		guard += 1
	await frames(3)


## 用自动玩家把当前这场打完，并对照“计划的指令”和“界面实际提交的指令”。
func fight(max_rounds: int = 60, skip: bool = true) -> void:
	var rounds: int = 0
	while main.screen is CombatScreen and rounds < max_rounds:
		var cs: CombatScreen = combat()
		if cs._over:
			break
		var snap: Dictionary = cs.session.snapshot()
		var plan: Dictionary = Bot.choose(snap, cs.session.locked())
		var done: Dictionary = await perform(plan)
		if not done.is_empty():
			var has_attack: bool = not Rules.attack_profile(Rules.player_of(snap), plan["kind"], plan.get("technique_id", "")).is_empty()
			if done["kind"] != plan["kind"] or done.get("technique_id", "") != plan.get("technique_id", ""):
				fail("提交的行动与计划不同：%s vs %s" % [JSON.stringify(done), JSON.stringify(plan)])
			elif plan["kind"] != Rules.DEFEND:
				if Geom.dist(done["destination"], plan["destination"]) > 0.035:
					fail("落点偏差过大：计划 %s，实际 %s" % [str(plan["destination"]), str(done["destination"])])
				var diff: int = absi(int(done["facing_degrees"]) - int(plan["facing_degrees"])) % 360
				if has_attack and not _aim_snapped and mini(diff, 360 - diff) > 2:
					fail("朝向偏差过大：计划 %d，实际 %d" % [int(plan["facing_degrees"]), int(done["facing_degrees"])])
		rounds += 1
		await wait_round_end(skip)
	# 打完了的话，等“胜 / 负伤退场”的横幅过去；没打完（到了回合上限）就直接返回
	var guard: int = 0
	while main.screen is CombatScreen and combat()._over and guard < 600:
		await frames(2)
		guard += 1


# ---------- 脚本 ----------

## 各个页面走一遍并截图：标题、设置、选兵器、路线、战斗的三步输入、奖励。
func run_tour() -> void:
	await shot("title")
	await click_button("设置")
	await shot("settings")
	await click_button("关闭")
	await click_button("新的一局")
	await shot("weapons")
	await click_button("用%s出发" % _opts.get("weapon", "剑"))
	check(main.screen is HubScreen, "选完兵器应进入路线页")
	await shot("hub")
	await click_button("出发")
	check(main.screen is CombatScreen, "出发后应进入战斗")
	await wait(0.4)
	var cs: CombatScreen = combat()
	await move_mouse(main.arena.rule_to_screen([1.2, -1.6]))
	await shot("combat_pick_destination")
	# 敌方指令在悬停、取消、换技能、切换显示时都不应改变
	var locked_before: String = JSON.stringify(cs.session.locked())
	var me0: Dictionary = Rules.player_of(cs.session.snapshot())
	await click_world([1.2, -1.6])
	check(cs._step == CombatScreen.STEP_FACING and cs.session.history().is_empty(), "点完落点进入定朝向，这时还没有执行")
	await move_mouse(main.arena.rule_to_screen([0.4, 1.5]))
	await shot("combat_pick_facing")
	await click(Vector2(640, 330), MOUSE_BUTTON_RIGHT)
	check(cs._step == CombatScreen.STEP_DEST, "右键应退回选落点")
	# 秘技原地发动：选了牌直接定朝向，没有落点这一步；右键放下，回到出招
	await key(KEY_1)
	check(cs._kind == Rules.TECHNIQUE and cs._step == CombatScreen.STEP_FACING, "选了秘技直接定朝向（原地发动）")
	await move_mouse(main.arena.rule_to_screen([1.5, 1.0]))
	check(Geom.same_pos(cs._dest, me0["pos"]), "拿着秘技时落点始终是脚下")
	await shot("combat_technique_aim")
	await click(Vector2(640, 330), MOUSE_BUTTON_RIGHT)
	check(cs._kind == Rules.MOVE_ATTACK and cs._step == CombatScreen.STEP_DEST, "右键放下秘技，回到出招")
	await key(KEY_4)
	check(cs._tid == me0["qinggong"] and cs._step == CombatScreen.STEP_DEST, "轻功是选落点")
	await key(KEY_A)
	await key(KEY_I)
	await shot("combat_category_intent")
	await key(KEY_I)
	check(JSON.stringify(cs.session.locked()) == locked_before, "悬停、取消、换技能、切换意图显示后，敌方锁定指令不变")
	check(cs.session.history().is_empty(), "到这里为止只是在选，没有执行过任何行动")
	await click_world([1.2, -1.6])
	var foe: Dictionary = Rules.living(cs.session.snapshot(), 1)[0]
	# 光标还压在落点上（刚点完、或者双击）：朝最近的对手，而不是从几毫米长的线段算出一个乱方向
	check(Geom.dist(cs._hover, cs._dest) < CombatScreen.FACING_DEADZONE_M, "点完落点时光标就在落点上")
	check(cs._facing == Geom.facing_to(cs._dest, cs.session.locked()[foe["id"]]["destination"], 0), "光标压在落点上时，朝向取最近的对手")
	# 指在对手身上（不是脚下）：出现情报卡，朝向自动对准它脚下的位置
	await move_mouse(main.arena.rule_to_screen(foe["pos"], 1.3))
	check(cs._hover_id == foe["id"] and cs._info.visible, "光标指到对手身上时应出现情报卡")
	check(cs._facing == Geom.facing_to(cs._dest, foe["pos"], 0), "指在对手身上定朝向时，应对准它脚下而不是光标背后的地面")
	await shot("combat_hover_body")
	# 光标指到对手的落点：同样出现情报卡
	await move_mouse(main.arena.rule_to_screen(cs.session.locked()[foe["id"]]["destination"]))
	check(cs._hover_id == foe["id"] and cs._info.visible, "光标指到对手的落点时应出现情报卡")
	await shot("combat_hover_info")
	# 界面点击不穿透：点菜单按钮不应改变已定的落点和步骤，更不应执行
	var dest_before: String = str(cs._dest)
	await click_button("≡")
	check(str(cs._dest) == dest_before and cs._step == CombatScreen.STEP_FACING and cs.session.history().is_empty(), "点界面按钮不应穿透到地面")
	await shot("combat_menu")
	await click_button("战斗日志")
	check(cs._log_panel.visible, "菜单里能打开战斗日志")
	await key(KEY_L)
	check(not cs._log_panel.visible, "L 键收起日志")
	# 点朝向就是执行：没有确认这一步
	await click_world([0.4, 1.5])
	check(cs.session.history().size() == 1, "点完朝向就执行这一回合")
	check(cs._preferred == "", "朝向点在空地上时不指定优先目标")
	await wait(0.5)
	await shot("combat_resolving")
	await wait_round_end(false)
	check(int(cs.session.snapshot()["round"]) == 2, "演出结束后进入第 2 回合")
	check(cs._kind == Rules.MOVE_ATTACK and cs._step == CombatScreen.STEP_DEST, "新回合默认拿着出招，可以直接点落点")
	await shot("combat_round2")
	# 防御一按就执行
	await key(KEY_F)
	check(cs.session.history().size() == 2, "防御一按就执行")
	await wait_round_end()
	await key(KEY_L)
	await shot("combat_log_open")
	await key(KEY_L)
	await fight()
	check(main.screen is StepScreen, "第一战打完应进入奖励（实际：%s）" % str(main.screen))
	await shot("reward_pick")
	if main.screen is StepScreen:
		var step: Dictionary = RunLogic.current_step(main.flow.run)
		var first: String = step["options"][0]
		await move_mouse(card(first).get_global_rect().get_center())
		await shot("reward_hover")
		var kind: String = "passives" if Content.passives().has(first) else "techniques"
		check(not (first in main.flow.run["learned"][kind]), "光标停在牌上只是看，还没有学")
		await click_card(first)
		check(first in main.flow.run["learned"][kind], "点一下牌就学会，没有再确认")
	check(main.screen is HubScreen, "领完奖励回到路线页")
	await shot("hub_branch")
	note("first_battle_hp=%d" % int(main.flow.run["hp"]))


## 用界面把整局打完。opt: weapon=剑|枪|弓, b2=A|B, b4=A|B, seed=N
func run_full() -> void:
	var weapon: String = _opts.get("weapon", "剑")
	var branches: Dictionary = {"2": _opts.get("b2", "A"), "4": _opts.get("b4", "A")}
	var want_seed: String = _opts.get("seed", "")
	if want_seed != "":
		main.flow.settings()["dev_mode"] = true
	await click_button("新的一局")
	if want_seed != "":
		main.screen._seed_edit.text = want_seed
	await click_button("用%s出发" % weapon)
	var guard: int = 0
	var seen: Dictionary = {}
	while not (main.screen is EndScreen) and guard < 80:
		guard += 1
		var s: Control = main.screen
		if s is HubScreen:
			var options: Array = RunLogic.route_options(main.flow.run)
			var index: int = 0
			if options.size() > 1:
				var want: String = branches.get(str(int(main.flow.run["stage"]) + 1), "A")
				index = 0 if String(options[0]).ends_with("_" + want) else 1
				await shot("hub_stage%d" % (int(main.flow.run["stage"]) + 1))
			await click_button("出发", index)
		elif s is CombatScreen:
			await wait(0.3)
			await shot("battle_%s" % main.flow.run["node"])
			await fight()
		elif s is StepScreen:
			var step: Dictionary = RunLogic.current_step(main.flow.run)
			var type: String = step["type"]
			if not seen.has(type):
				seen[type] = true
				await shot("step_%s" % type)
			match type:
				"pick":
					await click_card(step["options"][0])
				"fallback":
					await click_button("收下")
				"rest":
					await click_button("上路")
				"either":
					if int(main.flow.run["hp"]) <= 70 or step["options"].is_empty():
						await click_card("heal")
					else:
						await click_card(step["options"][0])
				"shop":
					var bought: bool = false
					for i in step["items"].size():
						var item: Dictionary = step["items"][i]
						if bool(item["bought"]) or int(main.flow.run["silver"]) < int(item["price"]):
							continue
						if item["kind"] != "potion" and item["id"] == "":
							continue
						if item["kind"] == "potion" and int(main.flow.run["hp"]) > 80:
							continue
						var silver_before: int = int(main.flow.run["silver"])
						await click_card("shop:%d" % i)
						check(int(main.flow.run["silver"]) == silver_before - int(item["price"]), "点一下牌就买下，并扣银两")
						bought = true
						break
					if not bought:
						await shot("shop_after")
						await click_button("离开")
				"study":
					if not bool(step["done"]) and not step["options"].is_empty() and int(main.flow.run["silver"]) >= int(step["price"]):
						await click_card(step["options"][0])
						await shot("study_done")
					else:
						await click_button("离开")
		else:
			fail("意料之外的页面：%s" % str(s))
			break
		await frames(3)
	check(main.screen is EndScreen, "应到达结算页")
	await shot("end")
	if main.flow.active():
		var res: Dictionary = main.flow.run["result"]
		note("outcome=%s battles=%d hp=%d rounds=%d path=%s" % [res["outcome"], int(res["battles_won"]), int(res["hp"]), int(res["rounds"]), str(res["path"])])
		note("history=%d" % main.flow.meta["history"].size())
	if main.screen is EndScreen:
		await click_button("回到标题")
		check(main.screen is TitleScreen, "结算后回到标题")
		check(not SaveStore.has_run(), "离开结算页后本局存档已清除")
		await shot("title_after_run")


## 存档继续：打到一半回标题，丢掉内存，再“继续这一局”。
func run_resume() -> void:
	await click_button("新的一局")
	await click_button("用%s出发" % _opts.get("weapon", "弓"))
	await click_button("出发")
	await wait(0.3)
	var cs: CombatScreen = combat()
	var me: Dictionary = Rules.player_of(cs.session.snapshot())
	if me["weapon"] == "W_BOW":
		# 第一回合用破风箭朝背后射空，制造整弦
		await key(KEY_1)
		await click_world([float(me["pos"][0]), float(me["pos"][1]) - 2.0])
		check(cs.session.history().size() == 1, "破风箭：选牌、点朝向就执行")
		await wait_round_end()
		check(Rules.is_recovering(Rules.player_of(cs.session.snapshot())), "破风箭射空后进入整弦")
		check(cs._kind == "" and cs._step == CombatScreen.STEP_NONE, "整弦时出不了招，手里什么都不拿")
		var rounds_before: int = cs.session.history().size()
		await click_world([0.0, 0.0])
		check(cs.session.history().size() == rounds_before, "整弦时点地面不会执行任何行动")
		check(find_button("出招").disabled, "整弦时移动出招按钮禁用")
		check(find_button("踏风步").disabled, "整弦时轻功按钮禁用")
		await move_mouse(find_button("踏风步").get_global_rect().get_center())
		await shot("bow_recovery")
	var before: String = JSON.stringify(SaveStore.canon(main.flow.run["combat"]))
	await click_button("≡")
	await shot("pause_menu")
	await click_button("回到标题")
	check(main.screen is TitleScreen, "回到标题")
	check(find_button("继续这一局") != null, "标题页出现“继续这一局”")
	await shot("title_with_continue")
	_fresh_flow()
	await frames(3)
	await click_button("继续这一局")
	check(main.screen is CombatScreen, "继续后回到战斗")
	await wait(0.3)
	check(JSON.stringify(SaveStore.canon(main.flow.run["combat"])) == before, "读档后的战斗状态（整弦、锁定指令、日志）与离开时一致")
	await shot("resumed")
	if me["weapon"] == "W_BOW":
		check(Rules.is_recovering(Rules.player_of(combat().session.snapshot())), "读档不清除整弦")
		await key(KEY_F)
		await wait_round_end()
		check(not Rules.is_recovering(Rules.player_of(combat().session.snapshot())), "整弦一回合后解除")
	note("resumed_round=%d" % int(main.flow.run["combat"]["snapshot"]["round"]))


## 演武场：障碍调试场，以及枪、弓各一场多敌战。
func run_practice() -> void:
	await click_button("演武场")
	await shot("practice_menu")
	await click_button("障碍调试场")
	await click_button("开始演练")
	check(main.screen is CombatScreen, "进入障碍调试场")
	await wait(0.4)
	var cs: CombatScreen = combat()
	await move_mouse(main.arena.rule_to_screen([1.8, -2.4]))
	await shot("obstacle_field")
	# 用踏风步点墙后面：路径被挡，不能确定落点
	await key(KEY_4)
	await click_world([0.0, 0.4])
	check(cs._step == CombatScreen.STEP_DEST, "路径被障碍挡住时不能确定落点")
	await shot("obstacle_blocked")
	await key(KEY_A)
	# 在障碍场里打几回合（落点、朝向、路径和视线都走一遍），然后从菜单离开。
	# 这一场不要求打完：测试用的自动玩家只看眼前一回合，弓手躲在墙后不出来时它也不会绕过去，
	# 秘技不能走位之后（v0.2.0）它在这里会一直对峙下去。正式路线里没有障碍，不受影响。
	var before_rounds: int = cs.session.history().size()
	await fight(6)
	check(cs.session.history().size() >= before_rounds + 1, "障碍场里能正常出招")
	if main.screen is CombatScreen and not combat()._over:
		await click_button("≡")
		await click_button("离开演武场")
	await frames(5)
	check(main.screen is PracticeScreen, "离开后回到演武场")
	for w in ["枪", "弓"]:
		await click_button("○ " + w)
		await click_button("渡口合试")
		await click_button("开始演练")
		await wait(0.4)
		await move_mouse(main.arena.rule_to_screen([0.5, -2.0]))
		await shot("practice_%s_multi" % ("spear" if w == "枪" else "bow"))
		await fight(60)
		await frames(5)
		check(main.screen is PracticeScreen, "%s 的演练结束回到演武场" % w)


## 标题、选兵器、演武场里的一场各截一张图（看布景、看不同窗口尺寸的排版用）。opt: node=N01 等, weapon=剑
func run_look() -> void:
	await shot("look_title")
	await click_button("新的一局")
	await shot("look_weapons")
	await click_button("返回")
	await click_button("演武场")
	var w: String = _opts.get("weapon", "剑")
	if w != "剑":
		await click_button("○ " + w)
	await click_button(Content.encounter(_opts.get("node", "N01"))["name"])
	await click_button("开始演练")
	await wait(0.4)
	await move_mouse(main.arena.rule_to_screen([1.0, -1.5]))
	await shot("look_%s" % _opts.get("node", "N01"))


## 录演示用：剑开局，不跳过动画，每一步之间稍停，打完第一战并领奖励，再打第二战的前几回合。
## 配合 --write-movie 使用（固定帧率逐帧渲染，和真实耗时无关）。
func run_demo() -> void:
	await wait(1.2)
	await click_button("新的一局")
	await wait(1.0)
	await click_button("用剑出发")
	await wait(1.4)
	await click_button("出发")
	await wait(1.6)
	await _demo_fight(30)
	await wait(0.8)
	if main.screen is StepScreen:
		var step: Dictionary = RunLogic.current_step(main.flow.run)
		var pick: ItemCard = card(step["options"][0])
		for c in (main.screen as StepScreen).cards.values():
			await move_mouse(c.get_global_rect().get_center())
			await wait(0.7)
		await move_mouse(pick.get_global_rect().get_center())
		await wait(0.6)
		await click_card(step["options"][0])
		await wait(1.2)
	if main.screen is HubScreen:
		await click_button("出发", 0)
		await wait(1.4)
		await _demo_fight(4)
	await wait(0.6)


func _demo_fight(max_rounds: int) -> void:
	var rounds: int = 0
	while main.screen is CombatScreen and rounds < max_rounds:
		var cs: CombatScreen = combat()
		if cs._over:
			break
		var me: Dictionary = Rules.player_of(cs.session.snapshot())
		var plan: Dictionary = Bot.choose(cs.session.snapshot(), cs.session.locked())
		var tid: String = plan.get("technique_id", "")
		if rounds == 0:
			# 每场开头先把光标指到一个对手身上，看一眼它的情报
			var foe: Dictionary = Rules.living(cs.session.snapshot(), 1)[0]
			var body: Vector2 = main.arena.rule_to_screen(foe["pos"], 1.2)
			var start: Vector2 = main.arena.rule_to_screen(me["pos"], 1.0)
			for i in 8:
				await move_mouse(start.lerp(body, (i + 1) / 8.0))
			await wait(1.1)
		match plan["kind"]:
			Rules.DEFEND:
				await key(KEY_F)
			Rules.MOVE_ATTACK:
				await key(KEY_A)
			Rules.TECHNIQUE:
				await key(KEY_4 if tid == me.get("qinggong", "") else [KEY_1, KEY_2, KEY_3][me["techniques"].find(tid)])
		await wait(0.35)
		if Rules.move_limit(me, plan["kind"], tid) > Geom.eps:
			# 鼠标先滑过去，再点落点
			var from: Vector2 = main.arena.rule_to_screen(me["pos"])
			var to: Vector2 = main.arena.rule_to_screen(plan["destination"])
			for i in 6:
				await move_mouse(from.lerp(to, (i + 1) / 6.0))
			await wait(0.25)
			await click(to)
			await wait(0.3)
		if not Rules.attack_profile(me, plan["kind"], tid).is_empty():
			var dir: Array = Geom.dir_of(float(plan["facing_degrees"]))
			var aim: Vector2 = main.arena.rule_to_screen([float(plan["destination"][0]) + dir[0] * 2.5, float(plan["destination"][1]) + dir[1] * 2.5])
			await move_mouse(aim)
			await wait(0.45)
			await click(aim)
			await wait(0.35)
		rounds += 1
		await wait_round_end(false)
		await wait(0.3)
	var guard: int = 0
	while main.screen is CombatScreen and combat()._over and guard < 300:
		await frames(2)
		guard += 1


## 示意图总览：把每一张牌面图排在一起截图，用来检查画得对不对、认不认得出来。
func run_arts() -> void:
	var sheet := ColorRect.new()
	sheet.color = UIKit.PAPER
	UIKit.full_rect(sheet)
	main._ui.add_child(sheet)
	var grid := GridContainer.new()
	grid.columns = 5
	grid.add_theme_constant_override("h_separation", 10)
	grid.add_theme_constant_override("v_separation", 8)
	UIKit.full_rect(grid)
	grid.offset_left = 14
	grid.offset_top = 10
	grid.offset_right = -14
	grid.offset_bottom = -10
	sheet.add_child(grid)
	var cell := Vector2(240, 150)
	var page: int = 0
	var items: Array = []
	for wid in Content.weapon_ids():
		items.append([Content.weapon(wid)["name"] + " · 出招", CardArt.for_weapon(wid, cell)])
		for tid in Content.weapon_technique_ids(wid):
			items.append([Content.name_of(tid), CardArt.for_id(tid, cell)])
	items.append(["踏风步", CardArt.for_id("Q_WINDSTEP", cell)])
	items.append(["防御", CardArt.for_defend(cell)])
	for pid in Content.passive_ids():
		items.append([Content.name_of(pid), CardArt.for_id(pid, cell)])
	items.append(["歇脚 / 汤药", CardArt.for_heal(25, cell)])
	for i in items.size():
		var box: VBoxContainer = UIKit.vbox(0)
		box.add_child(items[i][1])
		box.add_child(UIKit.label(items[i][0], 15, UIKit.INK, true))
		grid.add_child(box)
		if grid.get_child_count() == 15 or i == items.size() - 1:
			await frames(4)
			page += 1
			await shot("arts_%d" % page)
			UIKit.clear(grid)
	# 小图标（战斗指令牌上用的尺寸）
	grid.columns = 10
	var small := Vector2(84, 46)
	for wid in Content.weapon_ids():
		grid.add_child(CardArt.for_weapon(wid, small, 0.0, true))
		for tid in Content.weapon_technique_ids(wid):
			grid.add_child(CardArt.for_id(tid, small, true))
	grid.add_child(CardArt.for_id("Q_WINDSTEP", small, true))
	grid.add_child(CardArt.for_defend(small, true))
	await frames(4)
	await shot("arts_compact")
	sheet.queue_free()


## 把一局里战斗之外的每一页都过一遍并截图，检查按钮和牌有没有被挤出画面。
## 战斗本身不演：用自动玩家直接在规则层打完，只为了走到下一页。几十秒就能看完整局的排版。
## opt: weapon=剑|枪|弓, b2=A|B, b4=A|B, seed=N
func run_pages() -> void:
	var weapon_id: String = ""
	for wid in Content.weapon_ids():
		if Content.weapon(wid)["name"] == _opts.get("weapon", "剑"):
			weapon_id = wid
	var branches: Dictionary = {"2": _opts.get("b2", "A"), "4": _opts.get("b4", "A")}
	main.flow.start(weapon_id, int(_opts.get("seed", "7")))
	var guard: int = 0
	var seen: Dictionary = {}
	while main.flow.active() and main.flow.phase() != RunLogic.END and guard < 600:
		guard += 1
		var run: Dictionary = main.flow.run
		if main.flow.phase() == RunLogic.PLANNING:
			var res: Dictionary = main.flow.submit(Bot.choose(run["combat"]["snapshot"], run["combat"]["locked"]))
			if not res["ok"]:
				fail("规则层打不下去：%s" % res["error"])
				break
			continue
		main.route()
		await frames(4)
		var label: String = "hub_%d" % (int(run["stage"]) + 1)
		if main.screen is StepScreen:
			label = "step_%s" % RunLogic.current_step(run)["type"]
		if not seen.has(label):
			seen[label] = true
			await shot(label)
		var out: Array = []
		_find_buttons(main._ui, "", out)
		for b in out:
			check(on_screen(b), "%s：按钮「%s」被挤到画面外面了（%s）" % [label, _button_text(b), str(b.get_global_rect())])
		if main.screen is StepScreen:
			for key in (main.screen as StepScreen).cards:
				var c: ItemCard = (main.screen as StepScreen).cards[key]
				check(on_screen(c), "%s：牌「%s」被挤到画面外面了" % [label, key])
		var err: String = Bot.handle_non_combat(run, branches)
		if err != "":
			fail("走不下去：%s" % err)
			break
		main.flow.commit()
	main.route()
	await frames(4)
	await shot("end")
	note("pages=%d outcome=%s" % [seen.size(), str(main.flow.run.get("result", {}).get("outcome", "?"))])
