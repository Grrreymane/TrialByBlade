extends RefCounted
## 敌方决策测试。

const K := preload("res://tests/test_kit.gd")


func _text(v) -> String:
	return JSON.stringify(v, "", true, true)


func test_a14_plan_is_deterministic_and_snapshot_only(t: TestKit) -> void:
	var s: Dictionary = CombatSetup.build("N05", "W_SWORD", 100, 100, {"techniques": ["T_SW_POINT"], "qinggong": "Q_WINDSTEP", "passives": []})
	var before: String = _text(s)
	var a: Dictionary = EnemyAI.plan_all(s)
	var b: Dictionary = EnemyAI.plan_all(s)
	var c: Dictionary = EnemyAI.plan_all(s.duplicate(true))
	t.eq(_text(a), _text(b), "同一快照重复决策，结果相同")
	t.eq(_text(a), _text(c), "只依赖快照内容")
	t.eq(_text(s), before, "决策不修改快照")
	t.eq(a.size(), 3, "三名敌人各有指令")
	for id in a:
		t.eq(Rules.check_command(s, Rules.find_actor(s, id), a[id]), "", "%s 的锁定指令必须合法" % id)


func test_approach_and_facing(t: TestKit) -> void:
	var s := K.snap([K.player("W_SWORD", 0, 0, 0), K.enemy(1, "E_SWORD", 4.0, 0, 0)], 6.0)
	var cmd: Dictionary = EnemyAI.plan(s, s["actors"][1])
	t.eq(cmd["kind"], Rules.MOVE_ATTACK, "试剑门徒普通移动出招")
	t.near(Geom.dist(cmd["destination"], [4.0, 0.0]), 2.4, "距离够不着时走满 2.4 米", 0.011)
	t.eq(cmd["facing_degrees"], 180, "朝向指向玩家回合开始的位置")
	var s2 := K.snap([K.player("W_SWORD", 0, 0, 0), K.enemy(1, "E_SWORD", 3.0, 0, 0)], 6.0)
	var cmd2: Dictionary = EnemyAI.plan(s2, s2["actors"][1])
	t.near(Geom.dist(cmd2["destination"], [0.0, 0.0]), 1.3, "能到期望距离 1.3 米就停在那", 0.011)


func test_spear_backs_off(t: TestKit) -> void:
	var s := K.snap([K.player("W_SWORD", 0, 0, 0), K.enemy(1, "E_SPEAR", 0.8, 0, 180)], 6.0)
	var cmd: Dictionary = EnemyAI.plan(s, s["actors"][1])
	t.near(Geom.dist(cmd["destination"], [0.0, 0.0]), 2.5, "持枪门徒过近时退到 2.5 米", 0.011)


func test_guard_alternates(t: TestKit) -> void:
	var s := K.snap([K.player("W_SWORD", 0, 0, 0), K.enemy(1, "E_GUARD", 3.0, 0, 180)], 6.0)
	t.eq(EnemyAI.plan(s, s["actors"][1])["kind"], Rules.DEFEND, "护院剑客第一轮防御")
	s["round"] = 2
	t.eq(EnemyAI.plan(s, s["actors"][1])["kind"], Rules.MOVE_ATTACK, "第二轮进攻")
	s["round"] = 3
	t.eq(EnemyAI.plan(s, s["actors"][1])["kind"], Rules.DEFEND, "第三轮防御")


func test_bowman_recovery(t: TestKit) -> void:
	var s := K.snap([K.player("W_SWORD", 0, 0, 0), K.enemy(1, "E_BOW", 4.0, 0, 180, {"bow_recovery": 1})], 7.0)
	t.eq(EnemyAI.plan(s, s["actors"][1])["kind"], Rules.DEFEND, "弓手整弦回合固定防御")
	s["actors"][1]["bow_recovery"] = 0
	var cmd: Dictionary = EnemyAI.plan(s, s["actors"][1])
	t.eq(cmd["kind"], Rules.MOVE_ATTACK, "非整弦回合移动射击")
	# 玩家走出射界：弓手没放箭，不整弦
	var r := K.resolve(s, K.move_cmd(s, "player", 0, 3.0, 0), {"e1": cmd})
	t.eq(K.actor_in(r, "e1")["bow_recovery"], 0, "未实际放箭不创建整弦")
	var r2 := K.resolve(s, K.move_cmd(s, "player", 0, 0, 0), {"e1": cmd})
	t.eq(K.actor_in(r2, "e1")["bow_recovery"], 1, "放箭后整弦")
	t.eq(K.actor_in(r2, "player")["hp"], 88, "弓手伤害 12")


func test_master_cycles(t: TestKit) -> void:
	var s := K.snap([K.player("W_SWORD", 0, 0, 0), K.enemy(1, "M_SWORD", 2.0, 0, 180, {"hp_key": "hp_trial", "qi": 8})], 6.5)
	var want := [Rules.MOVE_ATTACK, "T_SW_DASH", Rules.DEFEND, "T_SW_SWEEP", Rules.MOVE_ATTACK]
	for i in want.size():
		s["round"] = i + 1
		var cmd: Dictionary = EnemyAI.plan(s, s["actors"][1])
		var got: String = cmd["technique_id"] if cmd["kind"] == Rules.TECHNIQUE else cmd["kind"]
		t.eq(got, want[i], "柳疏风第 %d 拍" % (i + 1))
		if cmd["kind"] == Rules.TECHNIQUE:
			t.eq(cmd["destination"], [2.0, 0.0], "第 %d 拍的秘技在原地发动" % (i + 1))
			t.eq(cmd["facing_degrees"], 180, "并转向对手")
	# 气力不足：回退为防御，循环照常推进
	s["actors"][1]["qi"] = 1
	s["round"] = 2
	t.eq(EnemyAI.plan(s, s["actors"][1])["kind"], Rules.DEFEND, "气力不足回退防御")
	s["round"] = 3
	t.eq(EnemyAI.plan(s, s["actors"][1])["kind"], Rules.DEFEND, "下一拍仍按循环走")
	s["actors"][1]["qi"] = 8
	s["round"] = 4
	t.eq(EnemyAI.plan(s, s["actors"][1])["technique_id"], "T_SW_SWEEP", "循环索引没有因回退而停住")


## 秘技原地发动：轮到的那一招够不着对手时，高手改成走位出招，不对着空气放；循环不停。
func test_master_technique_out_of_reach_falls_back_to_move(t: TestKit) -> void:
	var s := K.snap([K.player("W_SWORD", -3.0, 0, 0), K.enemy(1, "M_SWORD", 3.0, 0, 180, {"hp_key": "hp_trial", "qi": 8})], 6.5)
	var master: Dictionary = s["actors"][1]
	t.ok(not EnemyAI.covers(s, master, "T_SW_DASH", s["actors"][0]), "相距 6 米，掠燕斩够不着")
	var want := [Rules.MOVE_ATTACK, Rules.MOVE_ATTACK, Rules.DEFEND, Rules.MOVE_ATTACK]
	for i in want.size():
		s["round"] = i + 1
		var cmd: Dictionary = EnemyAI.plan(s, master)
		t.eq(cmd["kind"], want[i], "够不着时第 %d 拍" % (i + 1))
		t.eq(Rules.check_command(s, master, cmd), "", "第 %d 拍的指令合法" % (i + 1))
		if cmd["kind"] == Rules.MOVE_ATTACK:
			t.ok(Geom.dist(cmd["destination"], [-3.0, 0.0]) < 6.0 - 1.0, "第 %d 拍在逼近" % (i + 1))
	# 刚好够得着（判定圆相切也算）和差一点够不着
	var near := K.snap([K.player("W_SWORD", 0, 0, 0), K.enemy(1, "M_SWORD", 2.25, 0, 180, {"hp_key": "hp_trial", "qi": 8})], 6.5, [], 2)
	t.eq(EnemyAI.plan(near, near["actors"][1])["technique_id"], "T_SW_DASH", "2.25 米：2.0 的范围加 0.25 的判定圆，相切算够得着")
	var far := K.snap([K.player("W_SWORD", 0, 0, 0), K.enemy(1, "M_SWORD", 2.27, 0, 180, {"hp_key": "hp_trial", "qi": 8})], 6.5, [], 2)
	t.eq(EnemyAI.plan(far, far["actors"][1])["kind"], Rules.MOVE_ATTACK, "2.27 米：够不着，改走位出招")
	# 枪的盲区也算够不着
	var blind := K.snap([K.player("W_SWORD", 0, 0, 0), K.enemy(1, "M_SPEAR", 0.8, 0, 180, {"hp_key": "hp_trial", "qi": 8})], 6.5, [], 2)
	t.eq(EnemyAI.plan(blind, blind["actors"][1])["kind"], Rules.MOVE_ATTACK, "贴身 0.8 米在破阵刺的盲区里，改走位出招")
	# 隔着墙：够得着但看不见，也不放
	var wall := K.snap([K.player("W_SWORD", 0, 0, 0), K.enemy(1, "M_SPEAR", 3.0, 0, 180, {"hp_key": "hp_trial", "qi": 8})], 6.5,
		[{"x": 1.5, "y": 0.0, "w": 0.4, "h": 2.0}], 2)
	t.eq(EnemyAI.plan(wall, wall["actors"][1])["kind"], Rules.MOVE_ATTACK, "视线被挡时不原地放破阵刺")
	# 不出手的秘技（凝弦）不看距离
	var bow := K.snap([K.player("W_SWORD", -5.0, 0, 0), K.enemy(1, "M_BOW", 5.0, 0, 180, {"hp_key": "hp_trial", "qi": 8})], 6.5, [], 2)
	t.eq(EnemyAI.plan(bow, bow["actors"][1])["technique_id"], "T_BOW_FOCUS", "凝弦不受距离影响")


func test_bow_master_follows_bow_rules(t: TestKit) -> void:
	# 实战推进六回合：出手、凝弦、破风箭、防御…… 始终遵守整弦与凝弦规则
	var s := K.snap([K.player("W_SWORD", 0, -4.0, 90, {"hp": 100}), K.enemy(1, "M_BOW", 0, 0.8, 270, {"hp_key": "hp_trial"})], 6.5)
	var kinds: Array = []
	for i in 6:
		var cmd: Dictionary = EnemyAI.plan(s, s["actors"][1])
		t.eq(Rules.check_command(s, s["actors"][1], cmd), "", "陆听弦第 %d 回合的指令合法" % (i + 1))
		kinds.append(cmd["technique_id"] if cmd["kind"] == Rules.TECHNIQUE else cmd["kind"])
		var r := K.resolve(s, K.defend_cmd(s, "player"), {"e1": cmd})
		t.eq(K.events_of(r, "FALLBACK").size(), 0, "没有触发规则层回退")
		s = Rules.next_round(r["state"])
	t.eq(kinds[0], Rules.MOVE_ATTACK, "第一拍出手")
	t.eq(kinds[1], "T_BOW_FOCUS", "第二拍凝弦（整弦回合也能用）")
	t.eq(kinds[2], "T_BOW_POWER", "第三拍破风箭")
	t.eq(kinds[3], Rules.DEFEND, "第四拍防御")


func test_overlap_zero_vector(t: TestKit) -> void:
	var s := K.snap([K.player("W_SWORD", 1.0, 1.0, 0), K.enemy(1, "E_SWORD", 1.0, 1.0, 45), K.enemy(2, "E_SPEAR", 1.0, 1.0, 45)], 6.0)
	for i in [1, 2]:
		var cmd: Dictionary = EnemyAI.plan(s, s["actors"][i])
		t.eq(Rules.check_command(s, s["actors"][i], cmd), "", "与玩家重合时仍给出合法指令")
		t.ok(not is_nan(float(cmd["destination"][0])) and not is_nan(float(cmd["destination"][1])), "没有产生 NaN")


func test_crowd_penalty(t: TestKit) -> void:
	# 两名门徒从同一侧过来：第二个不会选队友脚下那个点
	var s := K.snap([K.player("W_SWORD", 0, 0, 0), K.enemy(1, "E_SWORD", 1.3, 0, 180), K.enemy(2, "E_SWORD", 3.0, 0, 180)], 6.0)
	var cmd: Dictionary = EnemyAI.plan(s, s["actors"][2])
	t.ok(Geom.dist(cmd["destination"], [1.3, 0.0]) >= 0.5, "避开队友回合开始的位置")
