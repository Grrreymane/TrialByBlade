extends RefCounted
## 单局流程、奖励、商店与存档测试。

const K := preload("res://tests/test_kit.gd")
const TEST_DIR := "user://test_saves"


func _text(v) -> String:
	return JSON.stringify(SaveStore.canon(v), "", true, true)


func _use_test_dir() -> void:
	DirAccess.make_dir_recursive_absolute(TEST_DIR)
	SaveStore.base_dir = TEST_DIR
	SaveStore.fail_writes = 0
	SaveStore.clear_run()
	for f in ["meta.json", "meta.json.bak"]:
		if FileAccess.file_exists(TEST_DIR.path_join(f)):
			DirAccess.remove_absolute(TEST_DIR.path_join(f))


## 把一局推进到指定阶段之前，战斗用自动玩家。
func _advance_until(run: Dictionary, stop_phase: String, branches: Dictionary = {}) -> void:
	var guard: int = 0
	while run["phase"] != stop_phase and run["phase"] != RunLogic.END and guard < 600:
		guard += 1
		if run["phase"] == RunLogic.PLANNING:
			RunLogic.submit(run, Bot.choose(run["combat"]["snapshot"], run["combat"]["locked"]))
		else:
			Bot.handle_non_combat(run, branches)


func test_new_run_setup(t: TestKit) -> void:
	for w in Content.weapon_ids():
		var run: Dictionary = RunLogic.new_run(7, w)
		t.eq(run["hp"], 100, "开局体力 100")
		t.eq(run["silver"], 0, "初始银两 0")
		t.eq(run["loadout"]["techniques"].size(), 3, "三个秘技栏")
		t.eq(run["loadout"]["passives"], ["", ""], "两个心法栏，初始为空")
		t.eq(run["loadout"]["techniques"][0], Content.weapon(w)["start_technique"], "起始秘技已装备")
		t.eq(run["loadout"]["qinggong"], "Q_WINDSTEP", "默认轻功踏风步")
		t.eq(RunLogic.route_options(run), ["N01"], "第一站固定")
		t.eq(RunLogic.enter_node(run, "N03"), "这个节点不在当前路线上", "不能跳站")
		t.eq(RunLogic.enter_node(run, "N01"), "", "进入第一站")
		t.eq(run["phase"], RunLogic.PLANNING, "进入战斗即是 PLANNING")
		t.eq(run["combat"]["locked"].size(), 1, "敌方指令已锁定")


func test_a27_save_load_mid_combat(t: TestKit) -> void:
	_use_test_dir()
	var run: Dictionary = RunLogic.new_run(11, "W_BOW")
	RunLogic.enter_node(run, "N01")
	# 第一回合：破风箭射空，制造整弦
	var s: Dictionary = run["combat"]["snapshot"]
	var res: Dictionary = RunLogic.submit(run, K.tech_cmd(s, "player", "T_BOW_POWER", float(s["actors"][0]["pos"][0]), float(s["actors"][0]["pos"][1]), 270))
	t.ok(res["ok"], "破风箭提交成功")
	t.eq(Rules.player_of(run["combat"]["snapshot"])["bow_recovery"], 1, "进入整弦")
	t.ok(SaveStore.save_run(run), "保存成功")
	var loaded: Dictionary = SaveStore.load_run()
	t.ok(loaded["ok"], "读取成功")
	var run2: Dictionary = loaded["run"]
	t.eq(_text(run2), _text(run), "读档后的状态与内存一致")
	t.eq(Rules.player_of(run2["combat"]["snapshot"])["bow_recovery"], 1, "读档不清除整弦")
	t.eq(_text(run2["combat"]["locked"]), _text(run["combat"]["locked"]), "读档不重抽敌人行动")
	var p2: Dictionary = Rules.player_of(run2["combat"]["snapshot"])
	t.eq(Rules.check_command(run2["combat"]["snapshot"], p2, K.move_cmd(run2["combat"]["snapshot"], "player", float(p2["pos"][0]), float(p2["pos"][1]), 90)), "E_RECOVERY", "读档后仍受整弦限制")
	# 第二回合：内存与读档各走一遍，结果必须一致
	var a: Dictionary = RunLogic.submit(run, K.defend_cmd(run["combat"]["snapshot"], "player"))
	var b: Dictionary = RunLogic.submit(run2, K.defend_cmd(run2["combat"]["snapshot"], "player"))
	t.eq(_text(b["events"]), _text(a["events"]), "读档后继续与不读档继续，事件完全相同")
	t.eq(_text(run2["combat"]), _text(run["combat"]), "下一回合的快照与锁定指令也相同")
	# 凝弦不能靠读档复制
	var s3 := K.snap([K.player("W_BOW", 0, 0, 0, {"bow_focus": true}), K.enemy(1, "E_SWORD", 4.0, 0, 0, {"hp": 90})])
	var round_trip: Dictionary = SaveStore.decode(SaveStore.encode(s3))
	t.eq(Rules.player_of(round_trip)["bow_focus"], true, "凝弦随存档保存")
	t.eq(Rules.check_command(round_trip, Rules.player_of(round_trip), K.tech_cmd(round_trip, "player", "T_BOW_FOCUS", 0, 0, 0)), "E_FOCUS_READY", "读档后也不能再叠一层凝弦")


func test_a28_reward_pools(t: TestKit) -> void:
	for w in Content.weapon_ids():
		var mine: Array = Content.weapon_technique_ids(w)
		for run_seed in 40:
			var run: Dictionary = RunLogic.new_run(run_seed, w)
			for pool in ["technique", "passive"]:
				for round_i in 5:
					var step: Dictionary = RunLogic._make_step(run, {"type": "pick", "pool": pool, "count": 3 if pool == "passive" else 2})
					if step["type"] != "pick":
						t.ok(RunLogic.unlearned(run, pool).is_empty(), "只有池子耗尽才会补位")
						continue
					var uniq: Dictionary = {}
					for id in step["options"]:
						uniq[id] = true
						if pool == "technique":
							t.ok(id in mine, "奖励只含当前兵器的秘技（%s 出现在 %s）" % [id, w])
							t.ok(not (id in run["learned"]["techniques"]), "不含已学秘技")
						else:
							t.ok(Content.passives().has(id), "心法池只含心法")
							t.ok(not (id in run["learned"]["passives"]), "不含已学心法")
					t.eq(uniq.size(), step["options"].size(), "无放回抽取，候选不重复")
					RunLogic._learn(run, step["options"][0])
	# 学会但没装备的也算已学
	var run2: Dictionary = RunLogic.new_run(3, "W_SWORD")
	for id in ["T_SW_DASH", "T_SW_SWEEP"]:
		RunLogic._learn(run2, id)
	RunLogic.set_slot(run2, "techniques", 2, "")
	var step2: Dictionary = RunLogic._make_step(run2, {"type": "pick", "pool": "technique", "count": 2})
	t.eq(step2["options"], ["T_SW_GUARD"], "剩余不足时只显示实际剩余；未装备库存也排除")


func test_reward_rng_is_seeded(t: TestKit) -> void:
	var a: Dictionary = RunLogic.new_run(123, "W_SPEAR")
	var b: Dictionary = RunLogic.new_run(123, "W_SPEAR")
	var c: Dictionary = RunLogic.new_run(124, "W_SPEAR")
	var sa: Array = []
	var sb: Array = []
	var sc: Array = []
	for i in 2:
		sa.append(RunLogic._make_step(a, {"type": "pick", "pool": "passive", "count": 3})["options"])
		sb.append(RunLogic._make_step(b, {"type": "pick", "pool": "passive", "count": 3})["options"])
		sc.append(RunLogic._make_step(c, {"type": "pick", "pool": "passive", "count": 3})["options"])
	t.eq(_text(sa), _text(sb), "同一种子奖励相同")
	t.ok(_text(sa) != _text(sc), "不同种子奖励不同")
	# 每项被抽中的机会大致相等
	var counts: Dictionary = {}
	var state: int = Rng.seed_state(99, 1)
	for i in 6000:
		var r: Dictionary = Rng.pick(Content.passive_ids(), 1, state)
		state = r["state"]
		counts[r["picked"][0]] = int(counts.get(r["picked"][0], 0)) + 1
	for id in Content.passive_ids():
		t.ok(absi(int(counts.get(id, 0)) - 1000) < 150, "等权抽取：%s 出现 %d 次" % [id, int(counts.get(id, 0))])


func test_a29_pool_exhausted(t: TestKit) -> void:
	var run: Dictionary = RunLogic.new_run(5, "W_SWORD")
	for id in Content.passive_ids():
		RunLogic._learn(run, id)
	var step: Dictionary = RunLogic._make_step(run, {"type": "pick", "pool": "passive", "count": 3})
	t.eq(step["type"], "fallback", "心法池耗尽：替换为恢复体力")
	t.eq(step["heal"], 12, "替代奖励恢复 12")
	run["hp"] = 100
	run["steps"] = [step]
	run["phase"] = RunLogic.REWARD
	t.eq(RunLogic.heal_preview(run, 12), 0, "满体力时明确显示实际恢复 0")
	t.eq(RunLogic.act(run, {"type": "take"}), "", "满体力仍可领取")
	t.eq(run["hp"], 100, "恢复上限 100，溢出不换银两")
	t.eq(run["silver"], 0, "没有换成银两")
	run["hp"] = 95
	t.eq(RunLogic.heal_preview(run, 12), 5, "只补到上限")
	# 商店：对应池子耗尽显示“已研习完毕”，不收钱
	for id in Content.weapon_technique_ids("W_SWORD"):
		RunLogic._learn(run, id)
	var shop: Dictionary = RunLogic._make_step(run, {"type": "shop"})
	run["steps"] = [shop]
	run["phase"] = RunLogic.SHOP
	run["silver"] = 100
	t.eq(shop["items"][0]["id"], "", "秘技位已研习完毕")
	t.eq(RunLogic.act(run, {"type": "buy", "index": 0}), "已研习完毕", "耗尽的商品位不能买")
	t.eq(RunLogic.act(run, {"type": "buy", "index": 1}), "已研习完毕", "心法位同理")
	t.eq(run["silver"], 100, "没有扣钱")


func test_a30_no_double_claim(t: TestKit) -> void:
	_use_test_dir()
	var run: Dictionary = RunLogic.new_run(21, "W_SPEAR")
	run["silver"] = 60
	run["hp"] = 50
	run["steps"] = [RunLogic._make_step(run, {"type": "shop"})]
	run["phase"] = RunLogic.SHOP
	SaveStore.save_run(run)
	t.eq(RunLogic.act(run, {"type": "buy", "index": 2}), "", "买汤药")
	t.eq(run["hp"], 75, "汤药恢复 25")
	t.eq(run["silver"], 42, "扣 18 银两")
	t.eq(RunLogic.act(run, {"type": "buy", "index": 2}), "已经买过了", "每件限购一次")
	t.eq(run["silver"], 42, "重复购买不扣钱")
	var tech_id: String = run["steps"][0]["items"][0]["id"]
	t.eq(RunLogic.act(run, {"type": "buy", "index": 0}), "", "买秘技")
	t.ok(tech_id in run["learned"]["techniques"], "秘技进入库存")
	t.eq(run["silver"], 12, "扣 30 银两")
	t.eq(RunLogic.act(run, {"type": "buy", "index": 1}), "银两不够", "钱不够不能买")
	t.eq(run["learned"]["passives"].size(), 0, "没买到的不入库")
	# 买完保存再读：商品不会复活
	SaveStore.save_run(run)
	var again: Dictionary = SaveStore.load_run()["run"]
	t.eq(RunLogic.act(again, {"type": "buy", "index": 2}), "已经买过了", "读档后购买标记仍在")
	t.eq(RunLogic.act(again, {"type": "buy", "index": 0}), "已经买过了", "读档后不能重复获得秘技")
	t.eq(again["silver"], 12, "读档后银两不变")
	t.eq(RunLogic.act(again, {"type": "leave"}), "", "离开商店")
	t.eq(again["phase"], RunLogic.ROUTE, "离开后进入路线")
	t.eq(RunLogic.act(again, {"type": "buy", "index": 2}), "现在没有可处理的奖励", "离开后不能再买")

	# 奖励领取：领完就没有了
	var r2: Dictionary = RunLogic.new_run(22, "W_SWORD")
	r2["steps"] = [RunLogic._make_step(r2, {"type": "pick", "pool": "passive", "count": 3})]
	r2["phase"] = RunLogic.REWARD
	var options: Array = r2["steps"][0]["options"].duplicate()
	SaveStore.save_run(r2)
	var same: Dictionary = SaveStore.load_run()["run"]
	t.eq(same["steps"][0]["options"], options, "奖励生成后已保存：读档不重新抽取")
	t.eq(RunLogic.act(r2, {"type": "pick", "id": "P_NOPE"}), "请从候选里选一项", "只能选候选里的")
	t.eq(RunLogic.act(r2, {"type": "pick", "id": options[0]}), "", "领取")
	t.eq(r2["learned"]["passives"], [options[0]], "只得到一项")
	t.eq(r2["loadout"]["passives"][0], options[0], "有空栏时自动装上")
	t.eq(RunLogic.act(r2, {"type": "pick", "id": options[1]}), "现在没有可处理的奖励", "不能再领第二次")

	# 研习：只看不扣钱；确认后扣款、入库、标记一次完成
	var r3: Dictionary = RunLogic.new_run(23, "W_BOW")
	r3["silver"] = 50
	r3["steps"] = [RunLogic._make_step(r3, {"type": "study", "pool": "passive", "count": 3, "price": 24})]
	r3["phase"] = RunLogic.SHOP
	var opts: Array = r3["steps"][0]["options"].duplicate()
	t.eq(opts.size(), 3, "研习三选一")
	t.eq(r3["silver"], 50, "只查看不扣钱")
	t.eq(RunLogic.act(r3, {"type": "study", "id": opts[1]}), "", "研习")
	t.eq(r3["silver"], 26, "扣 24 银两")
	t.eq(r3["learned"]["passives"], [opts[1]], "入库")
	t.eq(RunLogic.act(r3, {"type": "study", "id": opts[0]}), "已经研习过了", "只能研习一次")
	t.eq(r3["silver"], 26, "不会重复扣款")
	var r4: Dictionary = RunLogic.new_run(24, "W_BOW")
	r4["silver"] = 23
	r4["steps"] = [RunLogic._make_step(r4, {"type": "study", "pool": "passive", "count": 3, "price": 24})]
	r4["phase"] = RunLogic.SHOP
	t.eq(RunLogic.act(r4, {"type": "study", "id": r4["steps"][0]["options"][0]}), "银两不够", "钱不够不能研习")
	t.eq(RunLogic.act(r4, {"type": "leave"}), "", "可以直接离开")
	t.eq(r4["silver"], 23, "离开不扣钱")


func test_loadout_editing(t: TestKit) -> void:
	var run: Dictionary = RunLogic.new_run(2, "W_SWORD")
	for id in ["T_SW_DASH", "T_SW_SWEEP", "T_SW_GUARD"]:
		RunLogic._learn(run, id)
	t.eq(run["loadout"]["techniques"], ["T_SW_POINT", "T_SW_DASH", "T_SW_SWEEP"], "前三项自动装备")
	t.ok("T_SW_GUARD" in run["learned"]["techniques"], "第四项留在库存")
	t.eq(RunLogic.set_slot(run, "techniques", 0, "T_SW_GUARD"), "", "替换第一栏")
	t.eq(run["loadout"]["techniques"], ["T_SW_GUARD", "T_SW_DASH", "T_SW_SWEEP"], "替换成功")
	t.eq(RunLogic.set_slot(run, "techniques", 0, "T_SW_SWEEP"), "", "装已在别栏的秘技：两栏互换")
	t.eq(run["loadout"]["techniques"], ["T_SW_SWEEP", "T_SW_DASH", "T_SW_GUARD"], "互换而不是重复")
	t.eq(RunLogic.set_slot(run, "techniques", 1, "T_SP_BUTT"), "还没学会", "不能装没学的")
	for id in ["P_ROAM", "P_STILL", "P_STORE"]:
		RunLogic._learn(run, id)
	t.eq(run["loadout"]["passives"], ["P_ROAM", "P_STILL"], "最多两条心法")
	RunLogic.set_slot(run, "passives", 1, "P_ROAM")
	t.eq(run["loadout"]["passives"], ["P_STILL", "P_ROAM"], "同一心法只能装备一份")
	RunLogic.enter_node(run, "N01")
	t.eq(RunLogic.set_slot(run, "passives", 0, "P_STORE"), "战斗中不能换装", "战斗中不能换装")
	t.eq(Rules.player_of(run["combat"]["snapshot"])["techniques"], ["T_SW_SWEEP", "T_SW_DASH", "T_SW_GUARD"], "战斗用的是出发时的装备")


func test_victory_flow_and_rest(t: TestKit) -> void:
	var run: Dictionary = RunLogic.new_run(31, "W_SWORD")
	_advance_until(run, RunLogic.REWARD)
	t.eq(run["phase"], RunLogic.REWARD, "第一战胜利后进入奖励")
	t.eq(run["silver"], 8, "第一战银两 +8")
	t.eq(run["steps"][0]["type"], "pick", "心法三选一")
	t.eq(run["steps"][0]["options"].size(), 3, "三个候选")
	Bot.handle_non_combat(run, {})
	t.eq(run["phase"], RunLogic.ROUTE, "领取后回到路线")
	t.eq(run["stage"], 1, "进入第二站")
	t.eq(RunLogic.route_options(run), ["N02_A", "N02_B"], "第二站有分支")
	var pv: Dictionary = RunLogic.node_preview(run, "N02_B")
	t.eq(pv["enemies"].size(), 2, "分支预览列出敌人")
	t.ok(String(pv["reward_text"]).contains("心法"), "分支预览列出奖励类别")
	Bot.handle_non_combat(run, {"2": "B"})
	t.eq(run["node"], "N02_B", "走 B 线")
	var hp_before: int = 0
	_advance_until(run, RunLogic.REWARD)
	if run["phase"] == RunLogic.REWARD:
		t.eq(run["steps"].size(), 2, "第二战后：奖励 + 歇脚点")
		t.eq(run["steps"][1]["type"], "rest", "固定歇脚点")
		Bot.handle_non_combat(run, {})
		hp_before = int(run["hp"])
		t.eq(run["phase"], RunLogic.REWARD, "歇脚点也是一步")
		Bot.handle_non_combat(run, {})
		t.eq(run["hp"], mini(100, hp_before + 10), "歇脚点免费恢复 10，上限 100")
		t.eq(RunLogic.route_options(run), ["N03"], "第三站问艺台")


func test_a35_save_failure(t: TestKit) -> void:
	_use_test_dir()
	var flow := RunFlow.new()
	flow.start("W_SWORD", 77)
	flow.enter("N01")
	var disk_before: String = FileAccess.get_file_as_string(TEST_DIR.path_join(SaveStore.RUN_FILE))
	var failed: Array = []
	flow.save_failed.connect(func(msg): failed.append(msg))
	SaveStore.fail_writes = 1
	var s: Dictionary = flow.run["combat"]["snapshot"]
	var res: Dictionary = flow.submit(K.defend_cmd(s, "player"))
	t.ok(res["ok"], "保存失败不影响本回合结算")
	t.eq(failed.size(), 1, "提示保存失败")
	t.ok(flow.unsaved, "标记为未保存")
	t.eq(flow.run["stats"]["rounds"], 1, "回合只结算一次")
	t.eq(flow.run["combat"]["snapshot"]["round"], 2, "内存状态保留在第 2 回合")
	t.eq(FileAccess.get_file_as_string(TEST_DIR.path_join(SaveStore.RUN_FILE)), disk_before, "上一个有效存档原样保留")
	t.ok(flow.retry_save(), "重试保存成功")
	t.eq(flow.run["stats"]["rounds"], 1, "重试保存不会重复结算")
	t.eq(flow.run["combat"]["snapshot"]["round"], 2, "仍在第 2 回合")
	var loaded: Dictionary = SaveStore.load_run()["run"]
	t.eq(loaded["combat"]["snapshot"]["round"], 2, "重试后磁盘与内存一致")
	# 被拒绝的指令不保存、不推进
	var bad: Dictionary = Rules.command(2, "player", Rules.TECHNIQUE, flow.run["combat"]["snapshot"]["actors"][0]["pos"], 0, "T_SW_DASH")
	flow.run["combat"]["snapshot"]["actors"][0]["qi"] = 0
	var res2: Dictionary = flow.submit(bad)
	t.ok(not res2["ok"], "气力不足被拒绝")
	t.eq(flow.run["stats"]["rounds"], 1, "被拒绝不推进回合")
	# 主存档损坏时回到备份
	var f := FileAccess.open(TEST_DIR.path_join(SaveStore.RUN_FILE), FileAccess.WRITE)
	f.store_string("{坏掉的存档")
	f.close()
	var from_bak: Dictionary = SaveStore.load_run()
	t.ok(from_bak["ok"], "主存档损坏时读取备份")
	# 版本不符拒绝载入
	var old: Dictionary = flow.run.duplicate(true)
	old["rules_version"] = "0.0.1"
	SaveStore.save_run(old)
	t.ok(not SaveStore.load_run()["ok"], "规则版本不符的存档不载入")
	SaveStore.base_dir = "user://"


func test_replay_is_consistent(t: TestKit) -> void:
	# 同一规则版本、同一种子、同一指令序列：重放结果一致
	var r: Dictionary = Bot.play_run(404, "W_SPEAR", {"2": "A", "4": "A"})
	var run: Dictionary = r["run"]
	t.ok(not r["guard_hit"], "自动玩家把这一局打完了（%s）" % r["error"])
	var again: Dictionary = RunLogic.new_run(404, "W_SPEAR")
	var ok: bool = true
	for battle in run["replay"]:
		while again["phase"] != RunLogic.PLANNING and again["phase"] != RunLogic.END:
			Bot.handle_non_combat(again, {"2": "A", "4": "A"})
		for rd in battle["rounds"]:
			if _text(again["combat"]["locked"]) != _text(rd["enemies"]):
				ok = false
			var res: Dictionary = RunLogic.submit(again, rd["player"])
			if not res["ok"]:
				ok = false
	while again["phase"] != RunLogic.END and again["phase"] != RunLogic.PLANNING:
		Bot.handle_non_combat(again, {"2": "A", "4": "A"})
	t.ok(ok, "重放时敌方锁定指令逐回合一致，玩家指令全部合法")
	t.eq(_text(again["result"]), _text(run["result"]), "重放得到同样的结算")
