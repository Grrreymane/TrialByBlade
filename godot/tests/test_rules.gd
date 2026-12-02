extends RefCounted
## 回合规则测试。函数名里的 aNN 对应 GDD 第十五节的验收条目。

const K := preload("res://tests/test_kit.gd")


func test_a01_full_move_then_attack(t: TestKit) -> void:
	var s := K.snap([K.player("W_SWORD", 0, 0, 0), K.enemy(1, "E_SWORD", 4.5, 0, 0, {"hp": 30})])
	var r := K.resolve(s, K.move_cmd(s, "player", 3.0, 0, 0), {"e1": K.idle_cmd(s, "e1", 0)})
	t.ok(r["ok"], "走满 3 米应合法")
	t.eq(K.actor_in(r, "e1")["hp"], 16, "走满 3 米后普攻仍应命中 14")
	t.eq(Rules.check_command(s, s["actors"][0], K.move_cmd(s, "player", 3.01, 0, 0)), "E_RANGE", "3.01 米应超出移动范围")


func test_a02_technique_replaces_basic(t: TestKit) -> void:
	var s := K.snap([K.player("W_SWORD", 0, 0, 0), K.enemy(1, "E_SWORD", 1.5, 0, 0, {"hp": 60})])
	var r := K.resolve(s, K.tech_cmd(s, "player", "T_SW_POINT", 0, 0, 0), {"e1": K.idle_cmd(s, "e1", 0)})
	t.eq(K.events_of(r, "DAMAGE", "source", "player").size(), 1, "秘技只应产生一次伤害")
	t.eq(K.actor_in(r, "e1")["hp"], 40, "点雪刺伤害应为 20，不叠加普攻")
	# 纯移动的轻功没有攻击
	var r2 := K.resolve(s, K.tech_cmd(s, "player", "Q_WINDSTEP", 0, 1.0, 270), {"e1": K.idle_cmd(s, "e1", 0)})
	t.eq(K.events_of(r2, "ATTACK", "actor", "player").size(), 0, "踏风步不应有攻击")
	t.eq(K.actor_in(r2, "e1")["hp"], 60, "踏风步不应造成伤害")


## 一回合只做一件事：秘技原地发动，轻功只移动。
func test_techniques_are_rooted(t: TestKit) -> void:
	for w in Content.weapon_ids():
		var all: Array = Content.weapon_technique_ids(w)
		var s := K.snap([K.player(w, 0, 0, 0, {"qi": 8, "techniques": all}), K.enemy(1, "E_SWORD", 3.0, 0, 180)], 6.0)
		var me: Dictionary = s["actors"][0]
		for tid in all:
			var label: String = Content.name_of(tid)
			t.eq(Rules.move_limit(me, Rules.TECHNIQUE, tid), 0.0, "%s 的移动上限是 0" % label)
			t.eq(Rules.check_command(s, me, K.tech_cmd(s, "player", tid, 0, 0, 0)), "", "%s 原地发动合法" % label)
			t.eq(Rules.check_command(s, me, K.tech_cmd(s, "player", tid, 0.01, 0, 0)), "E_ROOTED", "%s 挪 0.01 米也不行" % label)
			t.eq(Rules.check_command(s, me, K.tech_cmd(s, "player", tid, 1.0, 0, 0)), "E_ROOTED", "%s 不能边走边放" % label)
			var r := K.resolve(s, K.tech_cmd(s, "player", tid, 0, 0, 0), {"e1": K.idle_cmd(s, "e1", 180)})
			t.ok(r["ok"], "%s 能结算" % label)
			t.eq(K.actor_in(r, "player")["pos"], [0.0, 0.0], "%s 结算后人还在原地" % label)
	# 被拒绝的秘技不推进回合、不扣气
	var s2 := K.snap([K.player("W_SWORD", 0, 0, 0, {"qi": 5}), K.enemy(1, "E_SWORD", 1.5, 0, 180)], 6.0)
	var bad := K.resolve(s2, K.tech_cmd(s2, "player", "T_SW_POINT", 1.0, 0, 0), {"e1": K.idle_cmd(s2, "e1", 180)})
	t.ok(not bad["ok"], "边走边放不结算")
	t.eq(bad["error"], "E_ROOTED", "原因是秘技要原地发动")
	t.eq(bad["events"].size(), 0, "被拒绝时不产生事件")
	# 轻功是另一面：只移动，不出手
	var q: Dictionary = Content.technique("Q_WINDSTEP")
	t.ok(float(q["move_max"]) > 3.0 and q["attack"] == null, "踏风步走得比普攻远、没有攻击")
	t.eq(Rules.check_command(s2, s2["actors"][0], K.tech_cmd(s2, "player", "Q_WINDSTEP", 0, 4.8, 90)), "", "踏风步可以走 4.8 米")
	for tid in Content.techniques():
		var tech: Dictionary = Content.technique(tid)
		if tech["slot"] == "technique":
			t.eq(float(tech["move_max"]), 0.0, "%s 的数据里 move_max 是 0" % tech["name"])


## 内容校验会拦住“带位移的秘技”和“能出手的轻功”，以后加新招时不会悄悄破坏这条规则。
func test_content_rejects_moving_techniques(t: TestKit) -> void:
	var tmp: String = OS.get_user_data_dir().path_join("content_check_%d" % Time.get_ticks_usec())
	DirAccess.make_dir_recursive_absolute(tmp)
	var names: Array = []
	for f in DirAccess.get_files_at("res://data"):
		if f.ends_with(".json"):
			names.append(f)
			var text: String = FileAccess.get_file_as_string("res://data".path_join(f))
			if f == "techniques.json":
				var data: Dictionary = JSON.parse_string(text)
				data["T_SW_POINT"]["move_max"] = 1.5
				data["Q_WINDSTEP"]["attack"] = {"damage": 5, "min_range": 0.0, "max_range": 1.0, "angle": 90, "max_targets": 1}
				text = JSON.stringify(data)
			var out := FileAccess.open(tmp.path_join(f), FileAccess.WRITE)
			out.store_string(text)
			out.close()
	t.ok(names.has("techniques.json"), "找到了秘技数据")
	t.allow_errors("[内容校验]")
	t.ok(not Content.load_all(tmp), "带位移的秘技通不过校验")
	var joined: String = "\n".join(Content.errors)
	t.ok(joined.contains("T_SW_POINT") and joined.contains("原地发动"), "报错指出是哪一招、为什么（%s）" % joined)
	t.ok(joined.contains("Q_WINDSTEP"), "能出手的轻功也被拦住")
	for f in names:
		DirAccess.remove_absolute(tmp.path_join(f))
	DirAccess.remove_absolute(tmp)
	t.ok(Content.load_all(), "换回正式数据后校验通过")


func test_a03_cost_paid_from_current_qi(t: TestKit) -> void:
	var s := K.snap([K.player("W_SWORD", 0, 0, 0, {"qi": 1}), K.enemy(1, "E_SWORD", 1.5, 0, 0)])
	var r := K.resolve(s, K.tech_cmd(s, "player", "T_SW_POINT", 0, 0, 0), {"e1": K.idle_cmd(s, "e1", 0)})
	t.ok(not r["ok"], "气力不足不应推进回合")
	t.eq(r["error"], "E_QI", "应返回气力不足")
	t.eq(r["events"].size(), 0, "被拒绝时不应产生事件")
	t.eq(r["state"]["actors"][1]["hp"], 30, "被拒绝时状态不变")
	# 不能预支本回合的回气：气力 2 用不了 3 气的秘技
	var s2 := K.snap([K.player("W_SWORD", 0, 0, 0, {"qi": 2}), K.enemy(1, "E_SWORD", 1.5, 0, 0)])
	t.eq(Rules.check_command(s2, s2["actors"][0], K.tech_cmd(s2, "player", "T_SW_DASH", 0, 0, 0)), "E_QI", "不能预支回气")
	var r3 := K.resolve(s2, K.tech_cmd(s2, "player", "T_SW_POINT", 0, 0, 90), {"e1": K.idle_cmd(s2, "e1", 0)})
	t.eq(K.actor_in(r3, "player")["qi"], 1, "2 气付 2 气后回气 +1；打空也不退费")


func test_a04_empty_defend_gains_two(t: TestKit) -> void:
	var s := K.snap([K.player("W_SWORD", 0, 0, 0), K.enemy(1, "E_SWORD", 5, 0, 0)])
	var r := K.resolve(s, K.defend_cmd(s, "player"), {"e1": K.idle_cmd(s, "e1", 0)})
	t.eq(K.actor_in(r, "player")["qi"], 4, "空防应回气 +2")


func test_a05_hit_bonus_once(t: TestKit) -> void:
	var s := K.snap([
		K.player("W_SWORD", 0, 0, 0),
		K.enemy(1, "E_SWORD", 1.2, 0, 180), K.enemy(2, "E_SWORD", -1.2, 0, 0), K.enemy(3, "E_SWORD", 0, 1.2, 270),
	])
	var cmds := {"e1": K.idle_cmd(s, "e1", 180), "e2": K.idle_cmd(s, "e2", 0), "e3": K.idle_cmd(s, "e3", 270)}
	var r := K.resolve(s, K.move_cmd(s, "player", 0, 0, 270), cmds)
	t.eq(K.events_of(r, "DAMAGE", "target", "player").size(), 3, "三人都应命中")
	t.eq(K.actor_in(r, "player")["hp"], 70, "三次 10 点同时生效")
	t.eq(K.actor_in(r, "player")["qi"], 4, "多次受击的额外回气仍只有 1")


func test_a06_qi_cap(t: TestKit) -> void:
	var s := K.snap([K.player("W_SWORD", 0, 0, 0, {"qi": 7}), K.enemy(1, "E_SWORD", 1.2, 0, 180)])
	var r := K.resolve(s, K.defend_cmd(s, "player"), {"e1": K.idle_cmd(s, "e1", 180)})
	t.eq(K.actor_in(r, "player")["qi"], 8, "气力上限为 8")
	t.eq(K.actor_in(r, "player")["hp"], 95, "防御时 10 点减半")


func test_a07_move_first_then_attack(t: TestKit) -> void:
	# 敌人冲着玩家的起点出剑；玩家走开后不应被打到
	var s := K.snap([K.player("W_SWORD", 0, 0, 0), K.enemy(1, "E_SWORD", 3.5, 0, 180)])
	var r := K.resolve(s, K.move_cmd(s, "player", 0, 3.0, 0), {"e1": K.move_cmd(s, "e1", 1.5, 0, 180)})
	t.eq(K.actor_in(r, "player")["hp"], 100, "按最终站位判定：玩家已走开")
	# 起点够不着、终点够得着：应命中
	var r2 := K.resolve(s, K.move_cmd(s, "player", 1.5, 1.5, 270), {"e1": K.move_cmd(s, "e1", 1.5, 0, 180)})
	t.eq(K.actor_in(r2, "e1")["hp"], 16, "按最终站位判定：玩家绕到侧面命中")
	t.eq(K.actor_in(r2, "player")["hp"], 100, "敌人的朝向锁定后不追踪玩家")


func test_a08_simultaneous_lethal(t: TestKit) -> void:
	var s := K.snap([K.player("W_SWORD", 0, 0, 0, {"hp": 10}), K.enemy(1, "E_SWORD", 1.2, 0, 180, {"hp": 10})])
	var r := K.resolve(s, K.move_cmd(s, "player", 0, 0, 0), {"e1": K.idle_cmd(s, "e1", 180)})
	t.eq(K.events_of(r, "DAMAGE").size(), 2, "双方的攻击都应生效")
	t.eq(K.actor_in(r, "e1")["hp"], 0, "敌人归零")
	t.eq(K.actor_in(r, "player")["hp"], 0, "玩家归零")
	t.eq(r["outcome"], Rules.DEFEAT, "同归于尽按玩家失败")


func test_a09_blind_spots(t: TestKit) -> void:
	var s := K.snap([K.player("W_SPEAR", 0, 0, 0), K.enemy(1, "E_SWORD", 0.9, 0, 0)])
	var r := K.resolve(s, K.move_cmd(s, "player", 0, 0, 0), {"e1": K.idle_cmd(s, "e1", 0)})
	t.eq(K.actor_in(r, "e1")["hp"], 30, "枪：0.9 米在盲区内")
	var s2 := K.snap([K.player("W_SPEAR", 0, 0, 0), K.enemy(1, "E_SWORD", 0.96, 0, 0)])
	var r2 := K.resolve(s2, K.move_cmd(s2, "player", 0, 0, 0), {"e1": K.idle_cmd(s2, "e1", 0)})
	t.eq(K.actor_in(r2, "e1")["hp"], 14, "枪：0.96 米时判定圆已碰到内圈")
	var s3 := K.snap([K.player("W_BOW", 0, 0, 0), K.enemy(1, "E_SWORD", 1.7, 0, 0)])
	var r3 := K.resolve(s3, K.move_cmd(s3, "player", 0, 0, 0), {"e1": K.idle_cmd(s3, "e1", 0)})
	t.eq(K.actor_in(r3, "e1")["hp"], 30, "弓：1.7 米在盲区内")
	t.eq(K.events_of(r3, "BOW")[0]["shot_fired"], false, "盲区内没有合法目标，不放箭")
	# 枪尾击补上盲区
	var r4 := K.resolve(s, K.tech_cmd(s, "player", "T_SP_BUTT", 0, 0, 0), {"e1": K.idle_cmd(s, "e1", 0)})
	t.eq(K.actor_in(r4, "e1")["hp"], 18, "枪尾击（12）能打到贴身目标")


func test_a10_tangent_counts(t: TestKit) -> void:
	var r: float = Content.actor_radius()
	t.ok(Geom.circle_hits_sector([2.25, 0.0], r, [0.0, 0.0], 0, 0.0, 2.0, 90), "外弧相切应命中")
	t.ok(not Geom.circle_hits_sector([2.2501, 0.0], r, [0.0, 0.0], 0, 0.0, 2.0, 90), "差一点点不应命中")
	# 与 45 度边线相切
	var e := [cos(PI / 4), sin(PI / 4)]
	var n := [-sin(PI / 4), cos(PI / 4)]
	var c := [e[0] * 1.0 + n[0] * 0.25, e[1] * 1.0 + n[1] * 0.25]
	t.near(Geom.dist_to_sector(c, [0.0, 0.0], 0, 0.0, 2.0, 90), 0.25, "到边线的距离")
	t.ok(Geom.circle_hits_sector(c, r, [0.0, 0.0], 0, 0.0, 2.0, 90), "边线相切应命中")
	var c2 := [e[0] * 1.0 + n[0] * 0.2501, e[1] * 1.0 + n[1] * 0.2501]
	t.ok(not Geom.circle_hits_sector(c2, r, [0.0, 0.0], 0, 0.0, 2.0, 90), "边线外差一点点不应命中")
	# 扇环内弧相切
	t.ok(Geom.circle_hits_sector([0.95, 0.0], r, [0.0, 0.0], 0, 1.2, 3.2, 45), "内弧相切应命中")
	t.ok(not Geom.circle_hits_sector([0.9499, 0.0], r, [0.0, 0.0], 0, 1.2, 3.2, 45), "内弧里面差一点点不应命中")
	# 180 度与朝向换算
	t.ok(Geom.circle_hits_sector([0.0, 1.0], r, [0.0, 0.0], 90, 0.0, 2.0, 35), "90 度朝 +y")
	t.ok(not Geom.circle_hits_sector([0.0, -1.0], r, [0.0, 0.0], 90, 0.0, 2.0, 35), "背后不应命中")
	t.ok(Geom.circle_hits_sector([-0.2, 0.0], r, [0.0, 0.0], 0, 0.0, 1.9, 180), "半圆：身后 0.2 米仍被判定圆碰到")
	# 结算层：恰好 2.25 米
	var s := K.snap([K.player("W_SWORD", 0, 0, 0), K.enemy(1, "E_SWORD", 2.25, 0, 0)])
	var res := K.resolve(s, K.move_cmd(s, "player", 0, 0, 0), {"e1": K.idle_cmd(s, "e1", 0)})
	t.eq(K.actor_in(res, "e1")["hp"], 16, "结算与预览用同一个函数：相切命中")


func test_a11_fallback_target(t: TestKit) -> void:
	var s := K.snap([
		K.player("W_SWORD", 0, 0, 0),
		K.enemy(1, "E_SWORD", 1.5, 0.5, 0), K.enemy(2, "E_SWORD", 1.5, -0.5, 0), K.enemy(3, "E_SWORD", 6, 0, 0),
	])
	var idle := {"e1": K.idle_cmd(s, "e1", 0), "e2": K.idle_cmd(s, "e2", 0), "e3": K.idle_cmd(s, "e3", 0)}
	var r := K.resolve(s, K.move_cmd(s, "player", 0, 0, 0, "e3"), idle)
	t.eq(K.events_of(r, "ATTACK", "actor", "player")[0]["targets"], ["e1"], "优先目标不合法、距离相同：按 actor_id")
	var r2 := K.resolve(s, K.move_cmd(s, "player", 0, 0, 0, "e2"), idle)
	t.eq(K.events_of(r2, "ATTACK", "actor", "player")[0]["targets"], ["e2"], "优先目标合法时先选它")
	var s3 := K.snap([K.player("W_SWORD", 0, 0, 0), K.enemy(1, "E_SWORD", 1.8, 0, 0), K.enemy(2, "E_SWORD", 1.0, 0, 0)])
	var r3 := K.resolve(s3, K.move_cmd(s3, "player", 0, 0, 0), {"e1": K.idle_cmd(s3, "e1", 0), "e2": K.idle_cmd(s3, "e2", 0)})
	t.eq(K.events_of(r3, "ATTACK", "actor", "player")[0]["targets"], ["e2"], "没有优先目标时选最近的")
	var r4 := K.resolve(s3, K.move_cmd(s3, "player", 0, 0, 180), {"e1": K.idle_cmd(s3, "e1", 0), "e2": K.idle_cmd(s3, "e2", 0)})
	t.eq(K.events_of(r4, "ATTACK", "actor", "player")[0]["targets"], [], "没有合法目标：攻击落空")
	t.eq(K.events_of(r4, "DAMAGE").size(), 0, "落空不生成伤害包")


func test_a12_aoe_hits_each_once(t: TestKit) -> void:
	var s := K.snap([
		K.player("W_SWORD", 0, 0, 0, {"qi": 3}),
		K.enemy(1, "E_SWORD", 1.5, 0, 0), K.enemy(2, "E_SWORD", 0, 1.5, 0), K.enemy(3, "E_SWORD", 0, -1.5, 0),
		K.enemy(4, "E_SWORD", -1.5, 0, 0),
	])
	var idle := {}
	for id in ["e1", "e2", "e3", "e4"]:
		idle[id] = K.idle_cmd(s, id, 0)
	var r := K.resolve(s, K.tech_cmd(s, "player", "T_SW_SWEEP", 0, 0, 0), idle)
	var hits := K.events_of(r, "DAMAGE", "source", "player")
	t.eq(hits.size(), 3, "回风剑命中前方半圈的三人")
	var seen := {}
	for h in hits:
		seen[h["target"]] = int(seen.get(h["target"], 0)) + 1
	t.ok(seen.get("e1", 0) == 1 and seen.get("e2", 0) == 1 and seen.get("e3", 0) == 1, "每名目标只受击一次")
	t.eq(K.actor_in(r, "e4")["hp"], 30, "身后的人不受伤")
	t.eq(K.actor_in(r, "e1")["hp"], 16, "回风剑伤害 14")


func test_a13_fan_max_two(t: TestKit) -> void:
	var s := K.snap([
		K.player("W_BOW", 0, 0, 0, {"qi": 3}),
		K.enemy(1, "E_SWORD", 4.0, 0, 0), K.enemy(2, "E_SWORD", 3.0, 0.8, 0), K.enemy(3, "E_SWORD", 3.5, -0.8, 0),
	])
	var idle := {"e1": K.idle_cmd(s, "e1", 0), "e2": K.idle_cmd(s, "e2", 0), "e3": K.idle_cmd(s, "e3", 0)}
	var r := K.resolve(s, K.tech_cmd(s, "player", "T_BOW_FAN", 0, 0, 0), idle)
	t.eq(K.events_of(r, "ATTACK", "actor", "player")[0]["targets"], ["e2", "e3"], "散羽箭取最近的两人")
	t.eq(K.events_of(r, "DAMAGE", "source", "player").size(), 2, "最多命中两人")
	t.eq(K.actor_in(r, "e1")["hp"], 30, "第三人不受伤")
	t.eq(K.events_of(r, "BOW", "actor", "player").size(), 1, "命中两人也只算一次放箭")


func test_a16_obstacles(t: TestKit) -> void:
	var wall := [{"x": 2.0, "y": 0.0, "w": 1.0, "h": 2.0}]
	var s := K.snap([K.player("W_BOW", 0, 0, 0), K.enemy(1, "E_SWORD", 4.0, 0, 180)], 0.0, wall)
	var p: Dictionary = s["actors"][0]
	t.eq(Rules.check_command(s, p, K.move_cmd(s, "player", 3.0, 0, 0)), "E_BLOCKED", "穿过障碍非法")
	t.eq(Rules.check_command(s, p, K.move_cmd(s, "player", 1.25, 0, 0)), "E_BLOCKED", "碰到扩展后的障碍也非法")
	t.eq(Rules.check_command(s, p, K.move_cmd(s, "player", 1.24, 0, 0)), "", "差 0.01 米没碰到：合法")
	t.eq(Rules.check_command(s, p, K.move_cmd(s, "player", 1.0, 1.25, 0)), "", "从旁边走：合法")
	var r := K.resolve(s, K.move_cmd(s, "player", 0, 0, 0), {"e1": K.idle_cmd(s, "e1", 0)})
	t.eq(K.actor_in(r, "e1")["hp"], 30, "障碍挡住视线：射不到")
	t.eq(K.events_of(r, "BOW")[0]["shot_fired"], false, "被挡住等于没有合法目标")
	# 视线用实际矩形，不用扩展后的：贴着墙角 0.1 米擦过去仍然看得见
	var s2 := K.snap([K.player("W_BOW", 0, 1.1, 0), K.enemy(1, "E_SWORD", 4.0, 1.1, 180)], 0.0, wall)
	var r2 := K.resolve(s2, K.move_cmd(s2, "player", 0, 1.1, 0), {"e1": K.idle_cmd(s2, "e1", 0)})
	t.eq(K.actor_in(r2, "e1")["hp"], 10, "视线擦着障碍 0.1 米：能射到")
	t.eq(Rules.check_command(s2, s2["actors"][0], K.move_cmd(s2, "player", 3.0, 1.1, 0)), "E_BLOCKED", "同一条线走过去却会碰到扩展障碍")
	# 近战同样被挡
	var s3 := K.snap([K.player("W_SPEAR", 0.6, 0, 0), K.enemy(1, "E_SWORD", 3.4, 0, 180)], 0.0, wall)
	var r3 := K.resolve(s3, K.move_cmd(s3, "player", 0.6, 0, 0), {"e1": K.idle_cmd(s3, "e1", 0)})
	t.eq(K.actor_in(r3, "e1")["hp"], 30, "障碍也挡近战")


func test_arena_bounds(t: TestKit) -> void:
	var s := K.snap([K.player("W_SWORD", 0, -4.0, 90), K.enemy(1, "E_SWORD", 0, 3, 270)], 6.0)
	var p: Dictionary = s["actors"][0]
	t.eq(Rules.check_command(s, p, K.move_cmd(s, "player", 0, -5.75, 90)), "", "圆心 5.75 + 半径 0.25 = 6.0：贴边合法")
	t.eq(Rules.check_command(s, p, K.move_cmd(s, "player", 0, -5.76, 90)), "E_BOUNDS", "再出去 0.01 米越界")
	var c: Array = Geom.clamp_move([0.0, -4.0], [0.0, -9.0], 3.0, 6.0, 0.25)
	t.eq(Rules.check_command(s, p, K.move_cmd(s, "player", c[0], c[1], 90)), "", "clamp_move 的结果必须合法")
	t.near(float(c[1]), -5.75, "clamp_move 贴到边界")
	var c2: Array = Geom.clamp_move([0.0, 0.0], [5.0, 5.0], 3.0, 6.0, 0.25)
	t.ok(Geom.dist(c2, [0.0, 0.0]) <= 3.0 + Geom.eps, "clamp_move 不超过移动上限")


func test_a17_a20_bow_recovery(t: TestKit) -> void:
	var s := K.snap([K.player("W_BOW", 0, 0, 0), K.enemy(1, "E_SWORD", 4.0, 0, 0, {"hp": 90})])
	var r := K.resolve(s, K.move_cmd(s, "player", 0, 0, 0), {"e1": K.idle_cmd(s, "e1", 0)})
	t.eq(K.actor_in(r, "e1")["hp"], 70, "弓普攻 20")
	t.eq(K.actor_in(r, "player")["bow_recovery"], 1, "实际放箭后创建整弦，且不在当轮被减掉")
	var s2 := Rules.next_round(r["state"])
	t.eq(Rules.player_of(s2)["bow_recovery"], 1, "下一回合开始时处于整弦")
	var p2: Dictionary = Rules.player_of(s2)
	# a21：整弦时的限制
	t.eq(Rules.check_command(s2, p2, K.move_cmd(s2, "player", 0, 0, 0)), "E_RECOVERY", "零位移普攻也不行")
	t.eq(Rules.check_command(s2, p2, K.move_cmd(s2, "player", 1, 0, 0)), "E_RECOVERY", "不能移动")
	t.eq(Rules.check_command(s2, p2, K.tech_cmd(s2, "player", "T_BOW_POWER", 0, 0, 0)), "E_RECOVERY", "不能用射击秘技")
	t.eq(Rules.check_command(s2, p2, K.tech_cmd(s2, "player", "Q_WINDSTEP", 1, 0, 0)), "E_RECOVERY", "不能用轻功")
	# a22：免费防御始终可用
	t.eq(Rules.check_command(s2, p2, K.defend_cmd(s2, "player")), "", "整弦时可以防御")
	t.eq(Rules.check_command(s2, p2, K.tech_cmd(s2, "player", "T_BOW_FOCUS", 0, 0, 0)), "", "整弦时可以凝弦")
	var r2 := K.resolve(s2, K.defend_cmd(s2, "player"), {"e1": K.idle_cmd(s2, "e1", 0)})
	t.eq(K.actor_in(r2, "player")["bow_recovery"], 0, "整弦一回合后解除")
	t.eq(K.actor_in(r2, "player")["qi"], 5, "整弦防御是完整防御：2 +1 +2")
	# 整弦回合用凝弦：不减伤、回气 +1
	var s2b := s2.duplicate(true)
	s2b["actors"][1]["pos"] = [1.2, 0.0]
	var r2b := K.resolve(s2b, K.tech_cmd(s2b, "player", "T_BOW_FOCUS", 0, 0, 0), {"e1": K.idle_cmd(s2b, "e1", 180)})
	t.eq(K.actor_in(r2b, "player")["hp"], 90, "凝弦不减伤")
	t.eq(K.actor_in(r2b, "player")["qi"], 3, "3 气付 2，回气 +1，受击 +1")
	t.eq(K.actor_in(r2b, "player")["bow_focus"], true, "获得凝弦")
	t.eq(K.actor_in(r2b, "player")["bow_recovery"], 0, "凝弦不延长整弦")


func test_a22_defend_always_legal_in_recovery(t: TestKit) -> void:
	var s := K.snap([
		K.player("W_BOW", 0, 0, 0, {"qi": 0, "bow_recovery": 1, "techniques": ["T_BOW_POWER"]}),
		K.enemy(1, "E_SWORD", 4.0, 0, 0),
	])
	var p: Dictionary = s["actors"][0]
	t.eq(Rules.check_command(s, p, K.defend_cmd(s, "player")), "", "没学凝弦、气力为 0 时仍可防御")
	t.eq(Rules.check_command(s, p, K.tech_cmd(s, "player", "T_BOW_FOCUS", 0, 0, 0)), "E_NOT_EQUIPPED", "没装备凝弦不能用")


func test_a18_no_target_no_shot(t: TestKit) -> void:
	var s := K.snap([K.player("W_BOW", 0, 0, 0, {"bow_focus": true}), K.enemy(1, "E_SWORD", 4.0, 0, 0)])
	var r := K.resolve(s, K.move_cmd(s, "player", 0, 0, 180), {"e1": K.idle_cmd(s, "e1", 0)})
	var bow: Dictionary = K.events_of(r, "BOW", "actor", "player")[0]
	t.eq(bow["shot_fired"], false, "没有合法目标不放箭")
	t.eq(K.actor_in(r, "player")["bow_recovery"], 0, "未放箭不整弦")
	t.eq(K.actor_in(r, "player")["bow_focus"], true, "未放箭保留凝弦")
	t.eq(K.actor_in(r, "player")["qi"], 3, "未放箭仍完成行动并回气 +1")


func test_a19_shot_technique_whiff(t: TestKit) -> void:
	var s := K.snap([K.player("W_BOW", 0, 0, 0, {"bow_focus": true}), K.enemy(1, "E_SWORD", 4.0, 0, 0)])
	var r := K.resolve(s, K.tech_cmd(s, "player", "T_BOW_POWER", 0, 0, 180), {"e1": K.idle_cmd(s, "e1", 0)})
	var bow: Dictionary = K.events_of(r, "BOW", "actor", "player")[0]
	t.eq(bow["shot_fired"], true, "射击秘技射空也算放箭")
	t.eq(K.actor_in(r, "player")["qi"], 1, "射空仍扣气")
	t.eq(K.actor_in(r, "player")["bow_focus"], false, "射空也消耗凝弦")
	t.eq(K.actor_in(r, "player")["bow_recovery"], 1, "射空也整弦")
	t.eq(K.actor_in(r, "e1")["hp"], 30, "射空没有伤害")


func test_a23_focus_rules(t: TestKit) -> void:
	var s := K.snap([K.player("W_BOW", 0, 0, 0, {"bow_focus": true}), K.enemy(1, "E_SWORD", 4.0, 0, 0)])
	t.eq(Rules.check_command(s, s["actors"][0], K.tech_cmd(s, "player", "T_BOW_FOCUS", 0, 0, 0)), "E_FOCUS_READY", "已有凝弦不能再用")
	var s2 := K.snap([K.player("W_BOW", 0, 0, 0, {"techniques": ["T_BOW_POWER", "T_BOW_FAN", "T_BOW_STEP"]}), K.enemy(1, "E_SWORD", 4.0, 0, 0)])
	t.eq(Rules.check_command(s2, s2["actors"][0], K.tech_cmd(s2, "player", "T_BOW_FOCUS", 0, 0, 0)), "E_NOT_EQUIPPED", "凝弦必须装备")
	var s3 := K.snap([K.player("W_BOW", 0, 0, 0, {"qi": 1}), K.enemy(1, "E_SWORD", 4.0, 0, 0)])
	t.eq(Rules.check_command(s3, s3["actors"][0], K.tech_cmd(s3, "player", "T_BOW_FOCUS", 0, 0, 0)), "E_QI", "凝弦需要 2 气")
	# 凝弦不随回合过期
	var s4 := K.snap([K.player("W_BOW", 0, 0, 0, {"bow_focus": true}), K.enemy(1, "E_SWORD", 4.0, 0, 0, {"hp": 90})])
	var r := K.resolve(s4, K.defend_cmd(s4, "player"), {"e1": K.idle_cmd(s4, "e1", 0)})
	var s5 := Rules.next_round(r["state"])
	var r5 := K.resolve(s5, K.defend_cmd(s5, "player"), {"e1": K.idle_cmd(s5, "e1", 0)})
	t.eq(K.actor_in(r5, "player")["bow_focus"], true, "凝弦持续到下一次实际放箭")
	var s6 := Rules.next_round(r5["state"])
	var r6 := K.resolve(s6, K.move_cmd(s6, "player", 0, 0, 0), {"e1": K.idle_cmd(s6, "e1", 0)})
	t.eq(K.actor_in(r6, "e1")["hp"], 64, "普通射击吃到凝弦：20 + 6")
	t.eq(K.actor_in(r6, "player")["bow_focus"], false, "放箭后凝弦消耗")


func test_a24_focus_on_fan(t: TestKit) -> void:
	var s := K.snap([
		K.player("W_BOW", 0, 0, 0, {"qi": 3, "bow_focus": true}),
		K.enemy(1, "E_SWORD", 3.0, 0.6, 0), K.enemy(2, "E_SWORD", 3.0, -0.6, 0),
	])
	var r := K.resolve(s, K.tech_cmd(s, "player", "T_BOW_FAN", 0, 0, 0), {"e1": K.idle_cmd(s, "e1", 0), "e2": K.idle_cmd(s, "e2", 0)})
	t.eq(K.actor_in(r, "e1")["hp"], 8, "第一人 16 + 6")
	t.eq(K.actor_in(r, "e2")["hp"], 8, "第二人 16 + 6")
	t.eq(K.actor_in(r, "player")["bow_focus"], false, "凝弦只消耗一次")
	t.eq(K.events_of(r, "BOW", "actor", "player")[0]["focus_used"], true, "记录凝弦被消耗")


func test_a25_store_window(t: TestKit) -> void:
	var base := [K.player("W_BOW", 0, 0, 0, {"passives": ["P_STORE"], "qi": 4}), K.enemy(1, "E_SWORD", 4.0, 0, 0, {"hp": 200})]
	var s := K.snap(base)
	var r1 := K.resolve(s, K.defend_cmd(s, "player"), {"e1": K.idle_cmd(s, "e1", 0)})
	var s2 := Rules.next_round(r1["state"])
	var r2 := K.resolve(s2, K.tech_cmd(s2, "player", "T_BOW_FOCUS", 0, 0, 0), {"e1": K.idle_cmd(s2, "e1", 0)})
	var s3 := Rules.next_round(r2["state"])
	var r3 := K.resolve(s3, K.move_cmd(s3, "player", 0, 0, 0), {"e1": K.idle_cmd(s3, "e1", 0)})
	t.eq(K.events_of(r3, "DAMAGE", "source", "player")[0]["amount"], 26, "凝弦不延长蓄锋窗口：20 + 6，没有 +4")
	# 对照：防御后紧接着出手
	var sb := K.snap(base)
	var rb1 := K.resolve(sb, K.defend_cmd(sb, "player"), {"e1": K.idle_cmd(sb, "e1", 0)})
	var sb2 := Rules.next_round(rb1["state"])
	var rb2 := K.resolve(sb2, K.move_cmd(sb2, "player", 0, 0, 0), {"e1": K.idle_cmd(sb2, "e1", 0)})
	t.eq(K.events_of(rb2, "DAMAGE", "source", "player")[0]["amount"], 24, "防御后的下一回合：20 + 4")
	# 窗口内没出手也会过期
	var sc := K.snap(base)
	var rc1 := K.resolve(sc, K.defend_cmd(sc, "player"), {"e1": K.idle_cmd(sc, "e1", 0)})
	var sc2 := Rules.next_round(rc1["state"])
	var rc2 := K.resolve(sc2, K.move_cmd(sc2, "player", 0, 0, 180), {"e1": K.idle_cmd(sc2, "e1", 0)})
	var sc3 := Rules.next_round(rc2["state"])
	var rc3 := K.resolve(sc3, K.move_cmd(sc3, "player", 0, 0, 0), {"e1": K.idle_cmd(sc3, "e1", 0)})
	t.eq(K.events_of(rc3, "DAMAGE", "source", "player")[0]["amount"], 20, "隔了一回合：蓄锋已过期")


func test_a26_new_combat_resets(t: TestKit) -> void:
	var lo := {"techniques": ["T_BOW_POWER", "T_BOW_FOCUS"], "qinggong": "Q_WINDSTEP", "passives": ["P_STORE"]}
	var s := CombatSetup.build("N01", "W_BOW", 57, 100, lo)
	var p: Dictionary = Rules.player_of(s)
	t.eq(p["bow_recovery"], 0, "新战斗清除整弦")
	t.eq(p["bow_focus"], false, "新战斗清除凝弦")
	t.eq(p["last_action"], "", "新战斗清除上一回合行动")
	t.eq(p["qi"], 2, "每场初始气力 2")
	t.eq(p["hp"], 57, "体力跨战继承")
	t.eq(s["round"], 1, "从第 1 回合开始")


func test_passives_and_damage_order(t: TestKit) -> void:
	# 破守：×1.35 之后再算防御 ×0.5，最后向上取整
	var s := K.snap([K.player("W_SWORD", 0, 0, 0, {"passives": ["P_BREAK"]}), K.enemy(1, "E_SWORD", 1.5, 0, 0)])
	var r := K.resolve(s, K.move_cmd(s, "player", 0, 0, 0), {"e1": K.defend_cmd(s, "e1")})
	t.eq(K.events_of(r, "DAMAGE", "source", "player")[0]["amount"], 10, "14 × 1.35 × 0.5 = 9.45 → 10")
	var r0 := K.resolve(s, K.move_cmd(s, "player", 0, 0, 0), {"e1": K.idle_cmd(s, "e1", 0)})
	t.eq(K.events_of(r0, "DAMAGE", "source", "player")[0]["amount"], 14, "目标没防御时破守无效")
	# 护元：开局体力 <= 35
	var s2 := K.snap([K.player("W_SWORD", 0, 0, 0, {"hp": 35, "passives": ["P_GUARD"]}), K.enemy(1, "E_SWORD", 1.2, 0, 180)])
	var r2 := K.resolve(s2, K.move_cmd(s2, "player", 0, 0, 90), {"e1": K.idle_cmd(s2, "e1", 180)})
	t.eq(K.events_of(r2, "DAMAGE", "target", "player")[0]["amount"], 9, "10 × 0.85 = 8.5 → 9")
	var r2b := K.resolve(s2, K.defend_cmd(s2, "player"), {"e1": K.idle_cmd(s2, "e1", 180)})
	t.eq(K.events_of(r2b, "DAMAGE", "target", "player")[0]["amount"], 5, "护元与防御乘算：10 × 0.85 × 0.5 = 4.25 → 5")
	var r2c := K.resolve(s2, K.tech_cmd(s2, "player", "T_SW_GUARD", 0, 0, 0), {"e1": K.idle_cmd(s2, "e1", 180)})
	t.eq(K.events_of(r2c, "DAMAGE", "target", "player")[0]["amount"], 7, "护元与护身剑乘算：10 × 0.85 × 0.75 = 6.375 → 7")
	t.eq(K.actor_in(r2c, "player")["qi"], 2, "护身剑只按秘技回气：2 - 2 + 1 + 受击 1")
	t.eq(K.actor_in(r2c, "player")["last_action"], Rules.TECHNIQUE, "护身剑不算防御")
	var s3 := K.snap([K.player("W_SWORD", 0, 0, 0, {"hp": 36, "passives": ["P_GUARD"]}), K.enemy(1, "E_SWORD", 1.2, 0, 180)])
	var r3 := K.resolve(s3, K.move_cmd(s3, "player", 0, 0, 90), {"e1": K.idle_cmd(s3, "e1", 180)})
	t.eq(K.events_of(r3, "DAMAGE", "target", "player")[0]["amount"], 10, "体力 36 不触发护元")
	# 游身：只加普攻，位移 >= 1.5
	var s4 := K.snap([K.player("W_SWORD", 0, 0, 0, {"passives": ["P_ROAM"], "qi": 3}), K.enemy(1, "E_SWORD", 3.0, 0, 0, {"hp": 90})])
	var r4 := K.resolve(s4, K.move_cmd(s4, "player", 1.5, 0, 0), {"e1": K.idle_cmd(s4, "e1", 0)})
	t.eq(K.events_of(r4, "DAMAGE", "source", "player")[0]["amount"], 16, "游身：14 + 2")
	var r4b := K.resolve(s4, K.move_cmd(s4, "player", 1.49, 0, 0), {"e1": K.idle_cmd(s4, "e1", 0)})
	t.eq(K.events_of(r4b, "DAMAGE", "source", "player")[0]["amount"], 14, "位移 1.49 不触发游身")
	# 秘技原地发动，位移永远是 0，游身管不到它
	var s4c := K.snap([K.player("W_SWORD", 0, 0, 0, {"passives": ["P_ROAM"], "qi": 3}), K.enemy(1, "E_SWORD", 1.5, 0, 0, {"hp": 90})])
	var r4c := K.resolve(s4c, K.tech_cmd(s4c, "player", "T_SW_DASH", 0, 0, 0), {"e1": K.idle_cmd(s4c, "e1", 0)})
	t.eq(K.events_of(r4c, "DAMAGE", "source", "player")[0]["amount"], 26, "游身不增强秘技：掠燕斩仍是 26")
	# 守拙：位移 <= 0.05，对秘技也有效
	var s5 := K.snap([K.player("W_SWORD", 0, 0, 0, {"passives": ["P_STILL"]}), K.enemy(1, "E_SWORD", 1.5, 0, 0, {"hp": 90})])
	var r5 := K.resolve(s5, K.move_cmd(s5, "player", 0.05, 0, 0), {"e1": K.idle_cmd(s5, "e1", 0)})
	t.eq(K.events_of(r5, "DAMAGE", "source", "player")[0]["amount"], 17, "守拙：14 + 3")
	var r5b := K.resolve(s5, K.move_cmd(s5, "player", 0.06, 0, 0), {"e1": K.idle_cmd(s5, "e1", 0)})
	t.eq(K.events_of(r5b, "DAMAGE", "source", "player")[0]["amount"], 14, "位移 0.06 不触发守拙")
	var r5c := K.resolve(s5, K.tech_cmd(s5, "player", "T_SW_POINT", 0, 0, 0), {"e1": K.idle_cmd(s5, "e1", 0)})
	t.eq(K.events_of(r5c, "DAMAGE", "source", "player")[0]["amount"], 23, "守拙对秘技也有效：20 + 3")
	# 调息：按回合开始时的气力判断
	var s6 := K.snap([K.player("W_SWORD", 0, 0, 0, {"passives": ["P_BREATH"], "qi": 0}), K.enemy(1, "E_SWORD", 5, 0, 0)])
	var r6 := K.resolve(s6, K.move_cmd(s6, "player", 0, 0, 0), {"e1": K.idle_cmd(s6, "e1", 0)})
	t.eq(K.actor_in(r6, "player")["qi"], 2, "调息：0 + 1 + 1")
	var s7 := K.snap([K.player("W_SWORD", 0, 0, 0, {"passives": ["P_BREATH"], "qi": 2}), K.enemy(1, "E_SWORD", 5, 0, 0)])
	var r7 := K.resolve(s7, K.tech_cmd(s7, "player", "T_SW_POINT", 0, 0, 0), {"e1": K.idle_cmd(s7, "e1", 0)})
	t.eq(K.actor_in(r7, "player")["qi"], 1, "付完秘技归零不算：2 - 2 + 1")


func test_resolve_is_pure(t: TestKit) -> void:
	var s := K.snap([K.player("W_SWORD", 0, 0, 0), K.enemy(1, "E_SWORD", 1.5, 0, 180)])
	var before: String = JSON.stringify(s, "", true, true)
	var a := K.resolve(s, K.move_cmd(s, "player", 0.5, 0.5, 0), {"e1": K.idle_cmd(s, "e1", 180)})
	var b := K.resolve(s, K.move_cmd(s, "player", 0.5, 0.5, 0), {"e1": K.idle_cmd(s, "e1", 180)})
	t.eq(JSON.stringify(s, "", true, true), before, "结算不修改传入的快照")
	t.eq(JSON.stringify(a, "", true, true), JSON.stringify(b, "", true, true), "同样的输入得到同样的结果")
	# 敌方指令非法时回退为防御，不让回合卡住
	var bad := {"e1": Rules.command(1, "e1", Rules.MOVE_ATTACK, [9.0, 0.0], 180)}
	var c := K.resolve(s, K.move_cmd(s, "player", 0, 0, 0), bad)
	t.ok(c["ok"], "敌方非法指令不应使回合失败")
	t.eq(K.events_of(c, "FALLBACK").size(), 1, "记录回退")
	t.eq(K.actor_in(c, "e1")["hp"], 23, "回退为防御：14 减半")


func test_victory_and_continue(t: TestKit) -> void:
	var s := K.snap([K.player("W_SWORD", 0, 0, 0), K.enemy(1, "E_SWORD", 1.5, 0, 0, {"hp": 14}), K.enemy(2, "E_SWORD", 5, 0, 0)])
	var r := K.resolve(s, K.move_cmd(s, "player", 0, 0, 0), {"e1": K.idle_cmd(s, "e1", 0), "e2": K.idle_cmd(s, "e2", 0)})
	t.eq(r["outcome"], Rules.CONTINUE, "还有敌人：继续")
	t.eq(K.actor_in(r, "e1")["alive"], false, "体力归零倒下")
	var s2 := Rules.next_round(r["state"])
	s2["actors"][2]["hp"] = 5
	s2["actors"][2]["pos"] = [1.0, 0.0]
	var r2 := K.resolve(s2, K.move_cmd(s2, "player", 0, 0, 0), {"e2": K.idle_cmd(s2, "e2", 0)})
	t.eq(r2["outcome"], Rules.VICTORY, "敌人全倒：胜利")
	t.eq(K.events_of(r2, "ATTACK", "actor", "player")[0]["targets"], ["e2"], "已倒下的角色不再是合法目标")
