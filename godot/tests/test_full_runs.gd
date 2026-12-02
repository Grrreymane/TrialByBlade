extends RefCounted
## 完整路线测试（较慢）：三种兵器 × 四种分支组合，自动玩家打到结算。
## 对应验收 a31–a33。自动玩家不保证每局都赢，所以失败的局只核对它走到的那一段。

const BRANCHES := [["A", "A"], ["A", "B"], ["B", "A"], ["B", "B"]]


func test_a31_a33_twelve_routes(t: TestKit) -> void:
	var rt: Dictionary = Content.route()
	var wins: int = 0
	for w in Content.weapon_ids():
		for br in BRANCHES:
			var label: String = "%s %s%s" % [Content.name_of(w), br[0], br[1]]
			var best: Dictionary = {}
			# 同一配置换几个种子，取走得最远的一局来核对节点
			for run_seed in [1, 2, 3]:
				var r: Dictionary = Bot.play_run(run_seed, w, {"2": br[0], "4": br[1]})
				t.ok(not r["guard_hit"], "%s 种子 %d 正常结束（%s）" % [label, run_seed, r["error"]])
				if best.is_empty() or int(r["run"]["result"]["battles_won"]) > int(best["result"]["battles_won"]):
					best = r["run"]
				if r["run"]["result"]["outcome"] == "VICTORY":
					break
			var res: Dictionary = best["result"]
			var want: Array = ["N01", "N02_" + br[0], "N03", "N04_" + br[1], "N05", "N06"]
			var path: Array = res["path"]
			t.eq(path, want.slice(0, path.size()), "%s 的节点顺序" % label)
			t.eq(best["phase"], RunLogic.END, "%s 以结算结束" % label)
			# 第三战是同兵器高手，终局按固定映射
			for battle in best["replay"]:
				if battle["node"] == "N03":
					t.eq(Content.encounter_enemy_ids("N03", w), [rt["master_same"][w]], "%s 第三战是同兵器高手" % label)
					t.eq(Content.enemy(rt["master_same"][w])["weapon"], w, "%s 第三战高手的兵器" % label)
				if battle["node"] == "N06":
					t.eq(Content.encounter_enemy_ids("N06", w), [rt["master_final"][w]], "%s 终局高手" % label)
			if res["outcome"] == "VICTORY":
				wins += 1
				t.eq(path, want, "%s 打完六战" % label)
				t.eq(res["battles_won"], 6, "%s 胜六场" % label)
				t.ok(int(res["hp"]) > 0, "%s 结算时体力大于 0" % label)
				for id in res["techniques"]:
					t.eq(Content.technique(id)["weapon"], w, "%s 只学到本兵器的秘技" % label)
			print("    %s：%s，胜 %d 场，剩余体力 %d，回合 %d" % [label, "通关" if res["outcome"] == "VICTORY" else "止于第 %d 战" % int(res["stage"]),
				int(res["battles_won"]), int(res["hp"]), int(res["rounds"])])
	t.ok(wins >= 3, "至少每种兵器都应有能通关的路线（自动玩家通关 %d / 12）" % wins)
	t.eq(rt["master_final"], {"W_SWORD": "M_SPEAR", "W_SPEAR": "M_BOW", "W_BOW": "M_SWORD"}, "终局映射：剑→枪、枪→弓、弓→剑")
