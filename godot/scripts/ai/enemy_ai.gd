class_name EnemyAI
extends RefCounted
## 敌方决策：只读取回合开始快照，用有限候选点评分。
## 不读取玩家的任何输入过程；锁定后不再重算。


## 为所有存活敌人生成并验证指令，返回 {actor_id: command}。
static func plan_all(snapshot: Dictionary) -> Dictionary:
	var out: Dictionary = {}
	for a in Rules.living(snapshot, 1):
		out[a["id"]] = plan(snapshot, a)
	return out


static func plan(snapshot: Dictionary, actor: Dictionary) -> Dictionary:
	var target: Dictionary = Rules.player_of(snapshot)
	var beh: Dictionary = actor.get("behavior", {})
	var round_index: int = int(snapshot["round"])
	var kind: String = Rules.MOVE_ATTACK
	var tid: String = ""

	match beh.get("type", "APPROACH"):
		"GUARD_ALTERNATE":
			# 第一轮防御，此后防御与进攻交替
			if round_index % 2 == 1:
				return Rules.defend_command(snapshot, actor)
		"CYCLE":
			var cycle: Array = beh.get("cycle", [])
			var step: String = cycle[(round_index - 1) % cycle.size()] if not cycle.is_empty() else Rules.MOVE_ATTACK
			if step == Rules.DEFEND:
				return Rules.defend_command(snapshot, actor)
			if step != Rules.MOVE_ATTACK:
				kind = Rules.TECHNIQUE
				tid = step
	if target.is_empty() or not bool(target["alive"]):
		return Rules.defend_command(snapshot, actor)

	# 秘技原地发动：轮到的那一招从现在站的地方够不着对手，就改成普通的走位出招，不对着空气放。
	# 循环照常推进。不出手的秘技（凝弦）不受影响。
	if kind == Rules.TECHNIQUE and not covers(snapshot, actor, tid, target):
		kind = Rules.MOVE_ATTACK
		tid = ""

	# 预定行动不合法（气力不足、整弦等）时回退为防御，循环照常推进
	var probe: Dictionary = Rules.command(round_index, actor["id"], kind, actor["pos"], int(actor["facing"]), tid, target["id"])
	if Rules.check_command(snapshot, actor, probe) != "":
		return Rules.defend_command(snapshot, actor)

	var ai: Dictionary = Content.config()["ai"]
	var radius: float = Content.actor_radius()
	var arena_r: float = float(snapshot["arena"].get("radius", 0.0))
	var start: Array = actor["pos"]
	var tpos: Array = target["pos"]
	var limit: float = Rules.move_limit(actor, kind, tid)
	var desired: float = float(beh.get("desired", 1.3))
	var profile: Dictionary = Rules.attack_profile(actor, kind, tid)

	# 候选落点：原地、尝试达到期望距离的一点、十六个方向上的半程与全程
	var points: Array = [start]
	if limit > Geom.eps:
		var dx: float = float(start[0]) - float(tpos[0])
		var dy: float = float(start[1]) - float(tpos[1])
		var d: float = sqrt(dx * dx + dy * dy)
		if d <= Geom.eps:
			# 与目标重合：没有方向，沿自己朝向的反方向退开
			var back: Array = Geom.dir_of(float(actor["facing"]) + 180.0)
			dx = back[0]
			dy = back[1]
			d = 1.0
		var want: Array = [float(tpos[0]) + dx / d * desired, float(tpos[1]) + dy / d * desired]
		points.append(Geom.clamp_move(start, want, limit, arena_r, radius))
		var n: int = int(ai["ring_directions"])
		for i in n:
			var dir: Array = Geom.dir_of(360.0 * float(i) / float(n))
			for frac in ai["ring_fractions"]:
				var dist_m: float = limit * float(frac)
				var raw: Array = [float(start[0]) + dir[0] * dist_m, float(start[1]) + dir[1] * dist_m]
				# 越界的候选直接剔除；界内的量化后可能略超移动上限，收回到合法为止
				if Geom.inside_arena(raw, arena_r, radius):
					points.append(Geom.clamp_move(start, raw, limit, arena_r, radius))

	var mates: Array = []
	for m in Rules.living(snapshot, 1):
		if m["id"] != actor["id"]:
			mates.append(m["pos"])

	var seen: Dictionary = {}
	var best: Dictionary = {}
	var best_score: float = -INF
	for p in points:
		var key: String = "%.2f,%.2f" % [float(p[0]), float(p[1])]
		if seen.has(key):
			continue
		seen[key] = true
		var facing: int = Geom.facing_to(p, tpos, int(actor["facing"]))
		var cmd: Dictionary = Rules.command(round_index, actor["id"], kind, p, facing, tid, target["id"])
		if Rules.check_command(snapshot, actor, cmd) != "":
			continue
		var score: float = -float(ai["score_distance_per_m"]) * absf(Geom.dist(p, tpos) - desired)
		if not profile.is_empty() and Geom.circle_hits_sector(tpos, radius, p, float(facing),
				float(profile["min_range"]), float(profile["max_range"]), float(profile["angle"])):
			score += float(ai["score_cover_bonus"])
		score -= float(ai["score_move_per_m"]) * Geom.dist(start, p)
		for mp in mates:
			if Geom.dist(p, mp) < float(ai["crowd_distance"]):
				score -= float(ai["score_crowd_penalty"])
				break
		if score > best_score + 1e-9:
			best_score = score
			best = cmd
	if best.is_empty():
		return Rules.defend_command(snapshot, actor)
	return best


## 站在原地、转向对手，这一招打不打得到它现在的位置。没有攻击的秘技算“打得到”（照常使用）。
static func covers(snapshot: Dictionary, actor: Dictionary, technique_id: String, target: Dictionary) -> bool:
	var profile: Dictionary = Rules.attack_profile(actor, Rules.TECHNIQUE, technique_id)
	if profile.is_empty():
		return true
	var origin: Array = actor["pos"]
	var facing: int = Geom.facing_to(origin, target["pos"], int(actor["facing"]))
	if not Geom.circle_hits_sector(target["pos"], Content.actor_radius(), origin, float(facing),
			float(profile["min_range"]), float(profile["max_range"]), float(profile["angle"])):
		return false
	var obstacles: Array = snapshot["arena"].get("obstacles", [])
	return obstacles.is_empty() or not Geom.sight_blocked(origin, target["pos"], obstacles)


## CATEGORY 显示用：把已锁定的指令归成“逼近 / 守距 / 拉开 / 防御 / 秘技名”。只影响显示。
static func category_of(snapshot: Dictionary, actor: Dictionary, cmd: Dictionary) -> String:
	if cmd.get("kind", "") == Rules.DEFEND:
		return "防御"
	if cmd.get("kind", "") == Rules.TECHNIQUE:
		return Content.name_of(cmd.get("technique_id", ""))
	var target: Dictionary = Rules.player_of(snapshot)
	var before: float = Geom.dist(actor["pos"], target["pos"])
	var after: float = Geom.dist(cmd["destination"], target["pos"])
	if after < before - 0.3:
		return "逼近"
	if after > before + 0.3:
		return "拉开"
	return "守距"
