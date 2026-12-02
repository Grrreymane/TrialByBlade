class_name Rules
extends RefCounted
## 回合规则：行动验证与同步结算。
##
## 只读取二维位置、朝向、属性、指令与状态；不依赖场景树、物理或动画。
## 快照与指令都是可直接写进 JSON 的字典。

const MOVE_ATTACK := "MOVE_ATTACK"
const DEFEND := "DEFEND"
const TECHNIQUE := "TECHNIQUE"

const CONTINUE := "CONTINUE"
const VICTORY := "VICTORY"
const DEFEAT := "DEFEAT"

const REASON_TEXT := {
	"E_DEAD": "角色已倒下",
	"E_ROUND": "指令回合与当前回合不符",
	"E_ACTOR": "指令不属于该角色",
	"E_KIND": "未知的行动类型",
	"E_UNKNOWN": "未知的秘技",
	"E_NOT_EQUIPPED": "没有装备这个秘技",
	"E_WEAPON": "当前兵器用不了这个秘技",
	"E_RECOVERY": "整弦中：只能防御或凝弦",
	"E_FOCUS_READY": "已有凝弦，不能叠加",
	"E_QI": "气力不足",
	"E_DEFEND_MOVE": "防御不能移动",
	"E_ROOTED": "秘技要原地发动，不能移动",
	"E_RANGE": "超出移动范围",
	"E_QUANT": "落点没有对齐到 0.01 米",
	"E_BOUNDS": "超出场地边界",
	"E_BLOCKED": "路径被障碍挡住",
	"E_FACING": "朝向无效",
}


static func reason_text(code: String) -> String:
	return REASON_TEXT.get(code, code)


# ---------- 指令与查询 ----------

static func command(round_index: int, actor_id: String, kind: String, destination: Array,
		facing: int, technique_id: String = "", preferred_target_id: String = "") -> Dictionary:
	return {
		"round_index": round_index,
		"actor_id": actor_id,
		"kind": kind,
		"destination": [float(destination[0]), float(destination[1])],
		"facing_degrees": facing,
		"technique_id": technique_id,
		"preferred_target_id": preferred_target_id,
	}


static func defend_command(snapshot: Dictionary, actor: Dictionary) -> Dictionary:
	return command(int(snapshot["round"]), actor["id"], DEFEND, actor["pos"], int(actor["facing"]))


static func find_actor(snapshot: Dictionary, id: String) -> Dictionary:
	for a in snapshot["actors"]:
		if a["id"] == id:
			return a
	return {}


static func player_of(snapshot: Dictionary) -> Dictionary:
	for a in snapshot["actors"]:
		if int(a["team"]) == 0:
			return a
	return {}


static func living(snapshot: Dictionary, team: int) -> Array:
	var out: Array = []
	for a in snapshot["actors"]:
		if bool(a["alive"]) and int(a["team"]) == team:
			out.append(a)
	return out


static func is_bow(actor: Dictionary) -> bool:
	return bool(Content.weapon(actor["weapon"]).get("is_bow", false))


static func is_recovering(actor: Dictionary) -> bool:
	return is_bow(actor) and int(actor.get("bow_recovery", 0)) == 1


static func knows(actor: Dictionary, technique_id: String) -> bool:
	return technique_id != "" and (technique_id in actor["techniques"] or technique_id == actor.get("qinggong", ""))


static func has_passive(actor: Dictionary, type: String) -> Dictionary:
	for pid in actor.get("passives", []):
		var p: Dictionary = Content.passive(pid)
		if p.get("type", "") == type:
			return p
	return {}


static func move_limit(actor: Dictionary, kind: String, technique_id: String = "") -> float:
	if kind == MOVE_ATTACK:
		return float(actor["move"])
	if kind == TECHNIQUE:
		return float(Content.technique(technique_id).get("move_max", 0.0))
	return 0.0


static func cost_of(kind: String, technique_id: String = "") -> int:
	if kind == TECHNIQUE:
		return int(Content.technique(technique_id).get("cost", 0))
	return 0


## 本次行动的主攻击参数；没有主攻击时返回空字典。
static func attack_profile(actor: Dictionary, kind: String, technique_id: String = "") -> Dictionary:
	if kind == MOVE_ATTACK:
		return actor["basic"]
	if kind == TECHNIQUE:
		var atk = Content.technique(technique_id).get("attack")
		if atk is Dictionary:
			return atk
	return {}


## 指令是否合法；合法返回 ""，否则返回原因代码。
static func check_command(snapshot: Dictionary, actor: Dictionary, cmd: Dictionary) -> String:
	if actor.is_empty() or not bool(actor["alive"]):
		return "E_DEAD"
	if int(cmd.get("round_index", -1)) != int(snapshot["round"]):
		return "E_ROUND"
	if cmd.get("actor_id", "") != actor["id"]:
		return "E_ACTOR"
	var kind: String = cmd.get("kind", "")
	var start: Array = actor["pos"]
	var dest: Array = cmd.get("destination", start)
	var recovering: bool = is_recovering(actor)
	var limit: float = 0.0
	match kind:
		DEFEND:
			if not Geom.same_pos(dest, start):
				return "E_DEFEND_MOVE"
			return ""
		MOVE_ATTACK:
			if recovering:
				return "E_RECOVERY"
			limit = float(actor["move"])
		TECHNIQUE:
			var tid: String = cmd.get("technique_id", "")
			var t: Dictionary = Content.technique(tid)
			if t.is_empty():
				return "E_UNKNOWN"
			if not knows(actor, tid):
				return "E_NOT_EQUIPPED"
			if t["weapon"] != "" and t["weapon"] != actor["weapon"]:
				return "E_WEAPON"
			if recovering and not bool(t.get("usable_in_recovery", false)):
				return "E_RECOVERY"
			if t["effect"] == "FOCUS":
				if not is_bow(actor):
					return "E_WEAPON"
				if bool(actor.get("bow_focus", false)):
					return "E_FOCUS_READY"
			if int(actor["qi"]) < int(t["cost"]):
				return "E_QI"
			limit = float(t["move_max"])
			if limit <= Geom.eps and not Geom.same_pos(dest, start):
				return "E_ROOTED"
		_:
			return "E_KIND"
	var facing = cmd.get("facing_degrees", 0)
	if float(facing) != floor(float(facing)) or int(facing) < 0 or int(facing) >= 360:
		return "E_FACING"
	var q: Array = Geom.quantize_pos(dest)
	if absf(float(q[0]) - float(dest[0])) > 1e-9 or absf(float(q[1]) - float(dest[1])) > 1e-9:
		return "E_QUANT"
	var d: float = Geom.dist(start, dest)
	if d > limit + Geom.eps:
		return "E_RANGE"
	var arena: Dictionary = snapshot["arena"]
	var radius: float = Content.actor_radius()
	if not Geom.inside_arena(dest, float(arena.get("radius", 0.0)), radius):
		return "E_BOUNDS"
	if d > Geom.eps and Geom.path_blocked(start, dest, arena.get("obstacles", []), radius):
		return "E_BLOCKED"
	return ""


## 在给定站位下，这次攻击会选中谁。预览与结算共用。
## candidates: [{id, team, pos, order}]，只放回合开始时存活的角色。
static func select_targets(candidates: Array, attacker_id: String, attacker_team: int, origin: Array,
		facing: float, profile: Dictionary, preferred: String, obstacles: Array) -> Array:
	var radius: float = Content.actor_radius()
	var legal: Array = []
	for c in candidates:
		if c["id"] == attacker_id or int(c["team"]) == attacker_team:
			continue
		if not Geom.circle_hits_sector(c["pos"], radius, origin, facing, float(profile["min_range"]),
				float(profile["max_range"]), float(profile["angle"])):
			continue
		if not obstacles.is_empty() and Geom.sight_blocked(origin, c["pos"], obstacles):
			continue
		legal.append({"id": c["id"], "d": Geom.dist(origin, c["pos"]), "order": int(c["order"])})
	legal.sort_custom(func(a, b):
		if a["id"] == preferred and b["id"] != preferred:
			return true
		if b["id"] == preferred and a["id"] != preferred:
			return false
		if absf(float(a["d"]) - float(b["d"])) > Geom.eps:
			return float(a["d"]) < float(b["d"])
		return int(a["order"]) < int(b["order"]))
	var max_targets: int = int(profile["max_targets"])
	var out: Array = []
	for item in legal:
		if max_targets >= 0 and out.size() >= max_targets:
			break
		out.append(item["id"])
	return out


static func _ceil_damage(raw: float) -> int:
	return maxi(int(Content.config()["combat"]["min_damage"]), int(ceil(raw - 1e-9)))


# ---------- 回合结算 ----------

## 同步结算一个回合。snapshot 不会被修改。
## 返回 {ok, error, state, events, outcome, rng_state}。
## state 是回合结束时的状态（round 不变）；下一回合由流程层准备。
static func resolve_round(snapshot: Dictionary, player_command: Dictionary,
		locked_enemy_commands: Dictionary, rng_state: Dictionary) -> Dictionary:
	var cfg: Dictionary = Content.config()["combat"]
	var player: Dictionary = player_of(snapshot)
	var reason: String = check_command(snapshot, player, player_command)
	if reason != "":
		return {"ok": false, "error": reason, "state": snapshot, "events": [], "outcome": CONTINUE, "rng_state": rng_state}

	var state: Dictionary = snapshot.duplicate(true)
	var events: Array = [{"t": "ROUND", "round": int(snapshot["round"])}]
	var arena: Dictionary = snapshot["arena"]
	var obstacles: Array = arena.get("obstacles", [])

	# 1. 收齐指令：敌方指令非法时回退为防御
	var cmds: Dictionary = {}
	var starts: Dictionary = {}
	for a in snapshot["actors"]:
		if not bool(a["alive"]):
			continue
		starts[a["id"]] = a
		if int(a["team"]) == 0:
			cmds[a["id"]] = player_command
			continue
		var c: Dictionary = locked_enemy_commands.get(a["id"], {})
		var why: String = "E_KIND" if c.is_empty() else check_command(snapshot, a, c)
		if why != "":
			events.append({"t": "FALLBACK", "actor": a["id"], "reason": why})
			c = defend_command(snapshot, a)
		cmds[a["id"]] = c

	# 2. 支付气力、建立防御、同时就位
	var info: Dictionary = {}
	for a in state["actors"]:
		if not starts.has(a["id"]):
			continue
		var s: Dictionary = starts[a["id"]]
		var c: Dictionary = cmds[a["id"]]
		var kind: String = c["kind"]
		var tid: String = c.get("technique_id", "") if kind == TECHNIQUE else ""
		var tech: Dictionary = Content.technique(tid) if tid != "" else {}
		var cost: int = cost_of(kind, tid)
		var def_mult: float = 1.0
		if kind == DEFEND:
			def_mult *= float(cfg["defend_damage_mult"])
		elif tech.get("effect", "") == "GUARD":
			def_mult *= float(tech["damage_taken_mult"])
		var guard: Dictionary = has_passive(s, "GUARD")
		if not guard.is_empty() and int(s["hp"]) <= int(guard["hp_threshold"]):
			def_mult *= float(guard["mult"])
		var dest: Array = s["pos"] if kind == DEFEND else c["destination"]
		var facing: int = int(s["facing"]) if kind == DEFEND else int(c["facing_degrees"])
		a["qi"] = int(s["qi"]) - cost
		a["pos"] = [float(dest[0]), float(dest[1])]
		a["facing"] = facing
		info[a["id"]] = {
			"kind": kind, "tid": tid, "tech": tech, "cost": cost, "def_mult": def_mult,
			"disp": Geom.dist(s["pos"], dest), "shot": false, "focus_cast": tech.get("effect", "") == "FOCUS",
			"hit": false,
		}
		events.append({
			"t": "ACTION", "actor": a["id"], "kind": kind, "technique": tid, "cost": cost,
			"from": s["pos"], "to": a["pos"], "facing": facing,
		})

	# 3. 以统一的最终站位生成全部伤害包（此时不扣体力、不移除角色）
	var candidates: Array = []
	for a in state["actors"]:
		if starts.has(a["id"]):
			candidates.append({"id": a["id"], "team": int(a["team"]), "pos": a["pos"], "order": int(a["order"])})
	var packets: Array = []
	for a in state["actors"]:
		if not starts.has(a["id"]):
			continue
		var s: Dictionary = starts[a["id"]]
		var inf: Dictionary = info[a["id"]]
		var profile: Dictionary = attack_profile(s, inf["kind"], inf["tid"])
		if profile.is_empty():
			continue
		var targets: Array = select_targets(candidates, a["id"], int(a["team"]), a["pos"], float(a["facing"]),
				profile, cmds[a["id"]].get("preferred_target_id", ""), obstacles)
		var bow: bool = is_bow(s)
		var shot_technique: bool = "BOW_SHOT" in inf["tech"].get("tags", [])
		var bow_basic: bool = bow and inf["kind"] == MOVE_ATTACK
		if bow_basic and targets.is_empty():
			# 普通弓行动没有合法目标：不放箭，不整弦，不消耗凝弦
			events.append({"t": "ATTACK", "actor": a["id"], "technique": "", "origin": a["pos"], "facing": int(a["facing"]),
				"profile": profile, "targets": [], "held": true, "shot_fired": false})
			continue
		var shot: bool = shot_technique or bow_basic
		inf["shot"] = shot
		var flat: int = 0
		if shot and bool(s.get("bow_focus", false)):
			flat += int(cfg["bow_focus_bonus"])
		var roam: Dictionary = has_passive(s, "ROAM")
		if not roam.is_empty() and inf["kind"] == MOVE_ATTACK and float(inf["disp"]) >= float(roam["min_move"]) - Geom.eps:
			flat += int(roam["bonus"])
		var still: Dictionary = has_passive(s, "STILL")
		if not still.is_empty() and float(inf["disp"]) <= float(still["max_move"]) + Geom.eps:
			flat += int(still["bonus"])
		var store: Dictionary = has_passive(s, "STORE")
		if not store.is_empty() and s.get("last_action", "") == DEFEND:
			flat += int(store["bonus"])
		var brk: Dictionary = has_passive(s, "BREAK")
		events.append({"t": "ATTACK", "actor": a["id"], "technique": inf["tid"], "origin": a["pos"], "facing": int(a["facing"]),
			"profile": profile, "targets": targets, "held": false, "shot_fired": shot})
		for target_id in targets:
			var tinf: Dictionary = info[target_id]
			var atk_mult: float = 1.0
			if not brk.is_empty() and tinf["kind"] == DEFEND:
				atk_mult *= float(brk["mult"])
			var raw: float = (float(profile["damage"]) + float(flat)) * atk_mult * float(tinf["def_mult"])
			packets.append({
				"source": a["id"], "target": target_id, "amount": _ceil_damage(raw),
				"base": int(profile["damage"]), "flat": flat, "atk_mult": atk_mult, "def_mult": float(tinf["def_mult"]),
			})

	# 4. 汇总并同时应用伤害
	var totals: Dictionary = {}
	for p in packets:
		totals[p["target"]] = int(totals.get(p["target"], 0)) + int(p["amount"])
		info[p["target"]]["hit"] = true
		events.append({"t": "DAMAGE", "source": p["source"], "target": p["target"], "amount": p["amount"],
			"base": p["base"], "flat": p["flat"], "atk_mult": p["atk_mult"], "def_mult": p["def_mult"]})
	for a in state["actors"]:
		if not totals.has(a["id"]):
			continue
		var before: int = int(a["hp"])
		a["hp"] = maxi(0, before - int(totals[a["id"]]))
		events.append({"t": "HP", "actor": a["id"], "from": before, "to": int(a["hp"])})
		if int(a["hp"]) <= 0:
			a["alive"] = false
			events.append({"t": "DOWN", "actor": a["id"]})

	# 5. 弓状态、回气、上一回合行动
	for a in state["actors"]:
		if not starts.has(a["id"]):
			continue
		var s: Dictionary = starts[a["id"]]
		var inf: Dictionary = info[a["id"]]
		if is_bow(s):
			var start_recovery: int = int(s.get("bow_recovery", 0))
			var had_focus: bool = bool(s.get("bow_focus", false))
			a["bow_recovery"] = 1 if inf["shot"] else maxi(0, start_recovery - 1)
			if inf["shot"]:
				a["bow_focus"] = false
			elif inf["focus_cast"]:
				a["bow_focus"] = true
			events.append({"t": "BOW", "actor": a["id"], "shot_fired": inf["shot"], "recovery": int(a["bow_recovery"]),
				"focus": bool(a["bow_focus"]), "focus_used": inf["shot"] and had_focus, "focus_cast": inf["focus_cast"]})
		a["last_action"] = inf["kind"]
		if not bool(a["alive"]):
			continue
		var base_gain: int = int(cfg["qi_gain_defend"]) if inf["kind"] == DEFEND else (
			int(cfg["qi_gain_technique"]) if inf["kind"] == TECHNIQUE else int(cfg["qi_gain_move_attack"]))
		var hit_gain: int = int(cfg["qi_gain_hit"]) if inf["hit"] else 0
		var bonus: int = 0
		var breath: Dictionary = has_passive(s, "BREATH")
		if not breath.is_empty() and int(s["qi"]) == 0:
			bonus += int(breath["bonus"])
		var after: int = mini(int(cfg["qi_max"]), int(a["qi"]) + base_gain + hit_gain + bonus)
		events.append({"t": "QI", "actor": a["id"], "from": int(s["qi"]), "paid": inf["cost"], "base": base_gain,
			"hit": hit_gain, "bonus": bonus, "to": after})
		a["qi"] = after

	# 6. 胜负：玩家与最后一个敌人同时归零，按玩家失败处理
	var outcome: String = CONTINUE
	var p_after: Dictionary = player_of(state)
	if not bool(p_after["alive"]):
		outcome = DEFEAT
	elif living(state, 1).is_empty():
		outcome = VICTORY
	events.append({"t": "END", "round": int(snapshot["round"]), "outcome": outcome})
	return {"ok": true, "error": "", "state": state, "events": events, "outcome": outcome, "rng_state": rng_state}


## 由回合结束状态得到下一回合的开始快照。只读取整弦，不递减。
static func next_round(state: Dictionary) -> Dictionary:
	var nxt: Dictionary = state.duplicate(true)
	nxt["round"] = int(state["round"]) + 1
	return nxt
