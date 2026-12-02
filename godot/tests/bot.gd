class_name Bot
extends RefCounted
## 测试用的自动玩家：在 FULL 信息下枚举候选指令，用规则层试算挑一个。
## 只用于流程测试和界面自动操作，不进游戏逻辑。

## 返回本回合要提交的玩家指令。
static func choose(snapshot: Dictionary, locked: Dictionary) -> Dictionary:
	var me: Dictionary = Rules.player_of(snapshot)
	var round_index: int = int(snapshot["round"])
	var arena_r: float = float(snapshot["arena"].get("radius", 0.0))
	var radius: float = Content.actor_radius()
	var foes: Array = Rules.living(snapshot, 1)
	# 敌人这回合的最终位置（已锁定）
	var foe_final: Array = []
	for f in foes:
		var c: Dictionary = locked.get(f["id"], {})
		foe_final.append(c["destination"] if c.get("kind", "") != Rules.DEFEND and c.has("destination") else f["pos"])

	var kinds: Array = [[Rules.MOVE_ATTACK, ""], [Rules.DEFEND, ""]]
	for tid in me["techniques"]:
		kinds.append([Rules.TECHNIQUE, tid])
	if me.get("qinggong", "") != "":
		kinds.append([Rules.TECHNIQUE, me["qinggong"]])

	var best: Dictionary = Rules.defend_command(snapshot, me)
	var best_score: float = -INF
	for k in kinds:
		var kind: String = k[0]
		var tid: String = k[1]
		var probe: Dictionary = Rules.command(round_index, "player", kind, me["pos"], int(me["facing"]), tid)
		if kind == Rules.DEFEND:
			var s0: float = _score(snapshot, Rules.defend_command(snapshot, me), locked)
			if s0 > best_score:
				best_score = s0
				best = Rules.defend_command(snapshot, me)
			continue
		if Rules.check_command(snapshot, me, probe) != "":
			continue
		var limit: float = Rules.move_limit(me, kind, tid)
		var profile: Dictionary = Rules.attack_profile(me, kind, tid)
		var dests: Array = [me["pos"]]
		if limit > Geom.eps:
			for i in 12:
				var d: Array = Geom.dir_of(30.0 * i)
				for frac in [0.5, 1.0]:
					dests.append(Geom.clamp_move(me["pos"], [float(me["pos"][0]) + d[0] * limit * frac,
						float(me["pos"][1]) + d[1] * limit * frac], limit, arena_r, radius))
			if not profile.is_empty():
				var reach: float = (float(profile["min_range"]) + float(profile["max_range"])) * 0.5
				for fp in foe_final:
					for i in 10:
						var d2: Array = Geom.dir_of(36.0 * i)
						for rr in [reach, float(profile["max_range"]) - 0.05]:
							dests.append(Geom.clamp_move(me["pos"], [float(fp[0]) + d2[0] * rr, float(fp[1]) + d2[1] * rr],
								limit, arena_r, radius))
		var seen: Dictionary = {}
		for p in dests:
			var key: String = "%.2f,%.2f" % [float(p[0]), float(p[1])]
			if seen.has(key):
				continue
			seen[key] = true
			var facings: Array = []
			if profile.is_empty():
				facings.append(int(me["facing"]))
			else:
				for fp in foe_final:
					facings.append(Geom.facing_to(p, fp, int(me["facing"])))
			for facing in facings:
				var cmd: Dictionary = Rules.command(round_index, "player", kind, p, facing, tid)
				if Rules.check_command(snapshot, me, cmd) != "":
					continue
				var s: float = _score(snapshot, cmd, locked)
				if s > best_score + 1e-9:
					best_score = s
					best = cmd
	return best


static func _score(snapshot: Dictionary, cmd: Dictionary, locked: Dictionary) -> float:
	var res: Dictionary = Rules.resolve_round(snapshot, cmd, locked, {})
	if not res["ok"]:
		return -INF
	if res["outcome"] == Rules.DEFEAT:
		return -100000.0
	var dealt: float = 0.0
	var taken: float = 0.0
	var kills: int = 0
	for e in res["events"]:
		if e["t"] == "DAMAGE":
			if e["target"] == "player":
				taken += float(e["amount"])
			elif e["source"] == "player":
				dealt += float(e["amount"])
		elif e["t"] == "DOWN" and e["actor"] != "player":
			kills += 1
	var me: Dictionary = Rules.player_of(res["state"])
	var score: float = dealt - taken * 1.6 + kills * 12.0 + float(me["qi"]) * 0.4
	if res["outcome"] == Rules.VICTORY:
		score += 1000.0
	# 整弦的下一回合动不了：放箭要值得
	if int(me.get("bow_recovery", 0)) == 1:
		score -= 4.0
	return score


## 自动处理一局里战斗之外的选择。branches: 第 2、4 站各选 "A" 或 "B"。
static func handle_non_combat(run: Dictionary, branches: Dictionary) -> String:
	match run["phase"]:
		RunLogic.ROUTE:
			var options: Array = RunLogic.route_options(run)
			var pick: String = options[0]
			if options.size() > 1:
				var want: String = branches.get(str(int(run["stage"]) + 1), "A")
				for o in options:
					if String(o).ends_with("_" + want):
						pick = o
			return RunLogic.enter_node(run, pick)
		RunLogic.REWARD, RunLogic.SHOP:
			var step: Dictionary = RunLogic.current_step(run)
			match step["type"]:
				"pick":
					return RunLogic.act(run, {"type": "pick", "id": step["options"][0]})
				"fallback", "rest":
					return RunLogic.act(run, {"type": "take"})
				"either":
					if int(run["hp"]) <= 70 or step["options"].is_empty():
						return RunLogic.act(run, {"type": "either_heal"})
					return RunLogic.act(run, {"type": "either_pick", "id": step["options"][0]})
				"shop":
					for i in step["items"].size():
						var item: Dictionary = step["items"][i]
						if bool(item["bought"]) or int(run["silver"]) < int(item["price"]):
							continue
						if item["kind"] == "potion" and int(run["hp"]) > 80:
							continue
						if item["kind"] != "potion" and item["id"] == "":
							continue
						return RunLogic.act(run, {"type": "buy", "index": i})
					return RunLogic.act(run, {"type": "leave"})
				"study":
					if not bool(step["done"]) and not step["options"].is_empty() and int(run["silver"]) >= int(step["price"]):
						return RunLogic.act(run, {"type": "study", "id": step["options"][0]})
					return RunLogic.act(run, {"type": "leave"})
	return "无事可做"


## 把一局打到结束。返回 {run, guard_hit}；guard_hit 表示触发了回合数保险。
static func play_run(run_seed: int, weapon: String, branches: Dictionary, max_rounds: int = 400) -> Dictionary:
	var run: Dictionary = RunLogic.new_run(run_seed, weapon)
	var rounds: int = 0
	while run["phase"] != RunLogic.END:
		if run["phase"] == RunLogic.PLANNING:
			var cmd: Dictionary = choose(run["combat"]["snapshot"], run["combat"]["locked"])
			var res: Dictionary = RunLogic.submit(run, cmd)
			if not res["ok"]:
				return {"run": run, "guard_hit": true, "error": res["error"]}
			rounds += 1
			if rounds > max_rounds:
				return {"run": run, "guard_hit": true, "error": "回合数超过保险上限"}
		else:
			var err: String = handle_non_combat(run, branches)
			if err != "":
				return {"run": run, "guard_hit": true, "error": err}
	return {"run": run, "guard_hit": false, "error": ""}
