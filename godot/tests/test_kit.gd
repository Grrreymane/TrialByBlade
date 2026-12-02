class_name TestKit
extends RefCounted
## 测试小工具：断言计数与快照搭建。

var checks: int = 0
var failures: Array = []
var current: String = ""
## 本测试里预料之中的引擎报错（按子串匹配）。其余报错一律算失败。每个测试开始时清空。
var allowed_errors: Array = []


## 声明：这个测试会故意触发含有 fragment 的报错。
func allow_errors(fragment: String) -> void:
	allowed_errors.append(fragment)


func ok(cond: bool, msg: String) -> void:
	checks += 1
	if not cond:
		failures.append("%s：%s" % [current, msg])


func eq(actual, expected, msg: String) -> void:
	checks += 1
	if str(actual) != str(expected):
		failures.append("%s：%s（期望 %s，实际 %s）" % [current, msg, str(expected), str(actual)])


func near(actual: float, expected: float, msg: String, tol: float = 1e-6) -> void:
	checks += 1
	if absf(actual - expected) > tol:
		failures.append("%s：%s（期望 %f，实际 %f）" % [current, msg, expected, actual])


# ---------- 搭建 ----------

## 玩家：默认装备该兵器的全部秘技（测试不受三栏限制）。
static func player(weapon: String, x: float, y: float, facing: int, opts: Dictionary = {}) -> Dictionary:
	var loadout: Dictionary = {
		"techniques": opts.get("techniques", Content.weapon_technique_ids(weapon)),
		"qinggong": opts.get("qinggong", "Q_WINDSTEP"),
		"passives": opts.get("passives", []),
	}
	var a: Dictionary = CombatSetup.player_actor(weapon, int(opts.get("hp", 100)), 100, loadout)
	a["pos"] = [x, y]
	a["facing"] = facing
	for k in ["qi", "bow_recovery", "bow_focus", "last_action"]:
		if opts.has(k):
			a[k] = opts[k]
	return a


static func enemy(index: int, template: String, x: float, y: float, facing: int, opts: Dictionary = {}) -> Dictionary:
	var a: Dictionary = CombatSetup.enemy_actor(template, index, opts.get("hp_key", "hp"))
	a["pos"] = [x, y]
	a["facing"] = facing
	for k in ["hp", "qi", "bow_recovery", "bow_focus", "last_action", "move", "passives"]:
		if opts.has(k):
			a[k] = opts[k]
	if opts.has("hp"):
		a["max_hp"] = maxi(int(a["max_hp"]), int(opts["hp"]))
	return a


static func snap(actors: Array, radius: float = 0.0, obstacles: Array = [], round_index: int = 1) -> Dictionary:
	var s: Dictionary = CombatSetup.custom(radius, actors, obstacles)
	s["round"] = round_index
	return s


static func move_cmd(s: Dictionary, id: String, x: float, y: float, facing: int, preferred: String = "") -> Dictionary:
	return Rules.command(int(s["round"]), id, Rules.MOVE_ATTACK, [x, y], facing, "", preferred)


static func tech_cmd(s: Dictionary, id: String, tid: String, x: float, y: float, facing: int, preferred: String = "") -> Dictionary:
	return Rules.command(int(s["round"]), id, Rules.TECHNIQUE, [x, y], facing, tid, preferred)


static func defend_cmd(s: Dictionary, id: String) -> Dictionary:
	return Rules.defend_command(s, Rules.find_actor(s, id))


## 原地、背对的“空挥”指令：让某个敌人这回合什么都打不到。
static func idle_cmd(s: Dictionary, id: String, facing: int) -> Dictionary:
	var a: Dictionary = Rules.find_actor(s, id)
	return Rules.command(int(s["round"]), id, Rules.MOVE_ATTACK, a["pos"], facing)


static func resolve(s: Dictionary, pcmd: Dictionary, ecmds: Dictionary = {}) -> Dictionary:
	return Rules.resolve_round(s, pcmd, ecmds, {})


static func events_of(res: Dictionary, type: String, key: String = "", value = null) -> Array:
	var out: Array = []
	for e in res["events"]:
		if e["t"] != type:
			continue
		if key != "" and e.get(key) != value:
			continue
		out.append(e)
	return out


static func actor_in(res: Dictionary, id: String) -> Dictionary:
	return Rules.find_actor(res["state"], id)
