extends SceneTree
## 平衡速查：自动玩家（完整意图、贪心）把三种兵器 × 四种分支各打一局，
## 打印结果和各类行动的使用次数。不是测试，只是改数值前后拿来对比的尺子。
## 用法：godot --headless -s tests/balance.gd [-- 种子]

func _init() -> void:
	Content.load_all()
	if not Content.errors.is_empty():
		print("内容错误：", Content.errors)
		quit(1)
		return
	var run_seed: int = 1
	for a in OS.get_cmdline_user_args():
		if a.is_valid_int():
			run_seed = int(a)
	print("种子 %d" % run_seed)
	var wins: int = 0
	for w in Content.weapon_ids():
		for br in [["A", "A"], ["A", "B"], ["B", "A"], ["B", "B"]]:
			var r: Dictionary = Bot.play_run(run_seed, w, {"2": br[0], "4": br[1]})
			var res: Dictionary = r["run"]["result"]
			var used: Dictionary = {}
			for battle in r["run"]["replay"]:
				for rd in battle["rounds"]:
					var c: Dictionary = rd["player"]
					var key: String = "普攻" if c["kind"] == Rules.MOVE_ATTACK else ("防御" if c["kind"] == Rules.DEFEND else Content.name_of(c["technique_id"]))
					used[key] = int(used.get(key, 0)) + 1
			var parts: Array = []
			for k in used:
				parts.append("%s×%d" % [k, int(used[k])])
			if res["outcome"] == "VICTORY":
				wins += 1
			print("%s %s%s：%s，胜 %d，体力 %d，回合 %d｜%s" % [Content.name_of(w), br[0], br[1],
				"通关" if res["outcome"] == "VICTORY" else "止于第 %d 战" % int(res["stage"]),
				int(res["battles_won"]), int(res["hp"]), int(res["rounds"]), "  ".join(parts)])
	print("通关 %d / 12" % wins)
	quit(0)
