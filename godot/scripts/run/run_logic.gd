class_name RunLogic
extends RefCounted
## 单局流程：路线、战斗推进、奖励、商店、研习、装备。
## 全部是作用在 run 字典上的纯逻辑；存档与界面由外层负责。
## 每个公开操作都是一次完整提交：要么整体生效，要么返回错误且不改动状态。

const ROUTE := "ROUTE_CHOICE"
const PLANNING := "PLANNING"
const REWARD := "REWARD_PENDING"
const SHOP := "SHOP"
const END := "RUN_END"


# ---------- 开局 ----------

static func new_run(run_seed: int, weapon_id: String) -> Dictionary:
	var cfg: Dictionary = Content.config()
	var pc: Dictionary = cfg["player"]
	var start_tech: String = Content.weapon(weapon_id)["start_technique"]
	var techs: Array = []
	techs.resize(int(pc["technique_slots"]))
	techs.fill("")
	techs[0] = start_tech
	var pas: Array = []
	pas.resize(int(pc["passive_slots"]))
	pas.fill("")
	return {
		"save_version": int(cfg["save_version"]),
		"rules_version": cfg["rules_version"],
		"content_version": cfg["content_version"],
		"seed": run_seed,
		"rng": {"reward": Rng.seed_state(run_seed, 1), "ai": Rng.seed_state(run_seed, 2)},
		"weapon": weapon_id,
		"hp": int(pc["start_hp"]),
		"max_hp": int(pc["max_hp"]),
		"silver": int(pc["start_silver"]),
		"learned": {"techniques": [start_tech], "passives": [], "qinggong": [pc["default_qinggong"]]},
		"loadout": {"techniques": techs, "qinggong": pc["default_qinggong"], "passives": pas},
		"stage": 0,
		"path": [],
		"phase": ROUTE,
		"node": "",
		"combat": {},
		"steps": [],
		"spoils": {},
		"result": {},
		"stats": {"rounds": 0, "dealt": 0, "taken": 0, "battles_won": 0},
		"replay": [],
	}


# ---------- 路线 ----------

static func stage_count() -> int:
	return Content.route()["stages"].size()


static func route_options(run: Dictionary) -> Array:
	var stages: Array = Content.route()["stages"]
	var i: int = int(run["stage"])
	if run["phase"] != ROUTE or i >= stages.size():
		return []
	return stages[i].duplicate()


## 分支选择前展示：敌人类型与数量、确定的奖励类别。
static func node_preview(run: Dictionary, node_id: String) -> Dictionary:
	var enc: Dictionary = Content.encounter(node_id)
	var counts: Dictionary = {}
	var order: Array = []
	for eid in Content.encounter_enemy_ids(node_id, run["weapon"]):
		if not counts.has(eid):
			counts[eid] = 0
			order.append(eid)
		counts[eid] = int(counts[eid]) + 1
	var enemies: Array = []
	for eid in order:
		var e: Dictionary = Content.enemy(eid)
		enemies.append({"id": eid, "name": e["name"], "count": counts[eid], "weapon": e["weapon"], "kind": e["kind"],
			"school": e.get("school", ""), "blurb": e.get("blurb", "")})
	return {"id": node_id, "name": enc["name"], "label": enc.get("label", ""), "radius": float(enc["radius"]),
		"enemies": enemies, "reward_text": enc["reward_text"], "final": bool(enc.get("final", false))}


static func enter_node(run: Dictionary, node_id: String) -> String:
	if run["phase"] != ROUTE:
		return "现在不能出发"
	if not (node_id in route_options(run)):
		return "这个节点不在当前路线上"
	var snapshot: Dictionary = CombatSetup.build(node_id, run["weapon"], int(run["hp"]), int(run["max_hp"]), run["loadout"])
	run["node"] = node_id
	run["path"].append(node_id)
	run["combat"] = {"snapshot": snapshot, "locked": EnemyAI.plan_all(snapshot), "log": []}
	run["replay"].append({"node": node_id, "rounds": []})
	run["phase"] = PLANNING
	return ""


# ---------- 战斗推进 ----------

## 提交玩家指令并结算一回合。返回 {ok, error, events, outcome}。
## 结算完成后 run 已经是下一个稳定状态（下一回合 PLANNING / 奖励 / 结算），由外层保存。
static func submit(run: Dictionary, player_command: Dictionary) -> Dictionary:
	if run["phase"] != PLANNING:
		return {"ok": false, "error": "现在不在战斗中", "events": [], "outcome": Rules.CONTINUE}
	var combat: Dictionary = run["combat"]
	var res: Dictionary = Rules.resolve_round(combat["snapshot"], player_command, combat["locked"], run["rng"])
	if not res["ok"]:
		return {"ok": false, "error": Rules.reason_text(res["error"]), "events": [], "outcome": Rules.CONTINUE}
	var round_index: int = int(combat["snapshot"]["round"])
	combat["log"].append({"round": round_index, "events": res["events"]})
	run["replay"][run["replay"].size() - 1]["rounds"].append({"player": player_command, "enemies": combat["locked"]})
	var stats: Dictionary = run["stats"]
	stats["rounds"] = int(stats["rounds"]) + 1
	for e in res["events"]:
		if e["t"] == "DAMAGE":
			if e["target"] == "player":
				stats["taken"] = int(stats["taken"]) + int(e["amount"])
			elif e["source"] == "player":
				stats["dealt"] = int(stats["dealt"]) + int(e["amount"])
	var state: Dictionary = res["state"]
	run["hp"] = int(Rules.player_of(state)["hp"])
	match res["outcome"]:
		Rules.CONTINUE:
			var nxt: Dictionary = Rules.next_round(state)
			combat["snapshot"] = nxt
			combat["locked"] = EnemyAI.plan_all(nxt)
		Rules.VICTORY:
			combat["snapshot"] = state
			combat["locked"] = {}
			_on_victory(run)
		Rules.DEFEAT:
			combat["snapshot"] = state
			combat["locked"] = {}
			_finish(run, "DEFEAT")
	return {"ok": true, "error": "", "events": res["events"], "outcome": res["outcome"]}


static func _on_victory(run: Dictionary) -> void:
	var enc: Dictionary = Content.encounter(run["node"])
	var stats: Dictionary = run["stats"]
	stats["battles_won"] = int(stats["battles_won"]) + 1
	if bool(enc.get("final", false)):
		run["spoils"] = {}
		_finish(run, "VICTORY")
		return
	run["silver"] = int(run["silver"]) + int(enc["silver"])
	var healed: int = _heal(run, int(enc["heal"]))
	run["spoils"] = {"node": run["node"], "silver": int(enc["silver"]), "heal": int(enc["heal"]), "healed": healed}
	var steps: Array = []
	for spec in enc["steps"]:
		steps.append(_make_step(run, spec))
	for spec in Content.route()["after_stage_steps"].get(str(int(run["stage"])), []):
		steps.append(_make_step(run, spec))
	run["steps"] = steps
	_settle_phase(run)


static func _finish(run: Dictionary, outcome: String) -> void:
	run["phase"] = END
	run["steps"] = []
	run["result"] = {
		"outcome": outcome,
		"weapon": run["weapon"],
		"stage": int(run["stage"]) + 1,
		"node": run["node"],
		"hp": int(run["hp"]),
		"silver": int(run["silver"]),
		"seed": int(run["seed"]),
		"path": run["path"].duplicate(),
		"rounds": int(run["stats"]["rounds"]),
		"dealt": int(run["stats"]["dealt"]),
		"taken": int(run["stats"]["taken"]),
		"battles_won": int(run["stats"]["battles_won"]),
		"techniques": run["learned"]["techniques"].duplicate(),
		"passives": run["learned"]["passives"].duplicate(),
	}


## 步骤队列空了就进入下一站；否则按队首决定阶段。
static func _settle_phase(run: Dictionary) -> void:
	if run["steps"].is_empty():
		run["stage"] = int(run["stage"]) + 1
		run["node"] = ""
		run["combat"] = {}
		run["phase"] = ROUTE
		return
	run["phase"] = SHOP if run["steps"][0]["type"] in ["shop", "study"] else REWARD


# ---------- 奖励生成 ----------

static func unlearned(run: Dictionary, pool: String) -> Array:
	var all: Array = Content.weapon_technique_ids(run["weapon"]) if pool == "technique" else Content.passive_ids()
	var have: Array = run["learned"]["techniques"] if pool == "technique" else run["learned"]["passives"]
	var out: Array = []
	for id in all:
		if not (id in have):
			out.append(id)
	return out


static func _draw(run: Dictionary, pool: String, count: int) -> Array:
	var r: Dictionary = Rng.pick(unlearned(run, pool), count, int(run["rng"]["reward"]))
	run["rng"]["reward"] = r["state"]
	return r["picked"]


static func _make_step(run: Dictionary, spec: Dictionary) -> Dictionary:
	var fallback: int = int(Content.config()["rewards"]["fallback_heal"])
	match spec["type"]:
		"pick":
			var options: Array = _draw(run, spec["pool"], int(spec["count"]))
			if options.is_empty():
				return {"type": "fallback", "pool": spec["pool"], "heal": fallback}
			return {"type": "pick", "pool": spec["pool"], "options": options}
		"either":
			return {"type": "either", "heal": int(spec["heal"]), "pool": spec["pool"],
				"options": _draw(run, spec["pool"], int(spec["count"])), "fallback_heal": fallback}
		"rest":
			return {"type": "rest", "heal": int(spec["heal"]), "name": spec.get("name", "歇脚点")}
		"study":
			return {"type": "study", "pool": spec["pool"], "price": int(spec["price"]),
				"options": _draw(run, spec["pool"], int(spec["count"])), "done": false}
		"shop":
			var sc: Dictionary = Content.config()["shop"]
			var tech: Array = _draw(run, "technique", 1)
			var pas: Array = _draw(run, "passive", 1)
			return {"type": "shop", "items": [
				{"kind": "technique", "id": tech[0] if not tech.is_empty() else "", "price": int(sc["technique_price"]), "bought": false},
				{"kind": "passive", "id": pas[0] if not pas.is_empty() else "", "price": int(sc["passive_price"]), "bought": false},
				{"kind": "potion", "id": "", "heal": int(sc["potion_heal"]), "price": int(sc["potion_price"]), "bought": false},
			]}
	return {"type": "rest", "heal": 0, "name": "路过"}


static func current_step(run: Dictionary) -> Dictionary:
	if run["steps"].is_empty():
		return {}
	return run["steps"][0]


# ---------- 奖励、商店、研习 ----------

static func _heal(run: Dictionary, amount: int) -> int:
	var cap: int = mini(int(run["max_hp"]), int(Content.config()["player"]["heal_cap"]))
	var actual: int = clampi(amount, 0, maxi(0, cap - int(run["hp"])))
	run["hp"] = int(run["hp"]) + actual
	return actual


## 实际能恢复多少（界面要明确显示，满体力时为 0）。
static func heal_preview(run: Dictionary, amount: int) -> int:
	var cap: int = mini(int(run["max_hp"]), int(Content.config()["player"]["heal_cap"]))
	return clampi(amount, 0, maxi(0, cap - int(run["hp"])))


static func _learn(run: Dictionary, id: String) -> void:
	var is_tech: bool = Content.techniques().has(id)
	var kind: String = "techniques" if is_tech else "passives"
	if id in run["learned"][kind]:
		return
	run["learned"][kind].append(id)
	var slots: Array = run["loadout"][kind]
	for i in slots.size():
		if slots[i] == "":
			slots[i] = id
			break


static func _pop_step(run: Dictionary) -> void:
	run["steps"].remove_at(0)
	_settle_phase(run)


## 对当前步骤执行一个动作。成功返回 ""，失败返回原因且不改动状态。
## action.type: pick{id} / take / either_heal / either_pick{id} / buy{index} / study{id} / leave
static func act(run: Dictionary, action: Dictionary) -> String:
	if not (run["phase"] in [REWARD, SHOP]) or run["steps"].is_empty():
		return "现在没有可处理的奖励"
	var step: Dictionary = run["steps"][0]
	var kind: String = action.get("type", "")
	match step["type"]:
		"pick":
			if kind != "pick" or not (action.get("id", "") in step["options"]):
				return "请从候选里选一项"
			_learn(run, action["id"])
			_pop_step(run)
		"fallback":
			if kind != "take":
				return "无效操作"
			step["healed"] = _heal(run, int(step["heal"]))
			_pop_step(run)
		"rest":
			if kind != "take":
				return "无效操作"
			_heal(run, int(step["heal"]))
			_pop_step(run)
		"either":
			if kind == "either_heal":
				_heal(run, int(step["heal"]))
			elif kind == "either_pick":
				if step["options"].is_empty():
					_heal(run, int(step["fallback_heal"]))
				elif action.get("id", "") in step["options"]:
					_learn(run, action["id"])
				else:
					return "请从候选里选一项"
			else:
				return "无效操作"
			_pop_step(run)
		"shop":
			if kind == "leave":
				_pop_step(run)
			elif kind == "buy":
				var i: int = int(action.get("index", -1))
				if i < 0 or i >= step["items"].size():
					return "没有这件商品"
				var item: Dictionary = step["items"][i]
				if bool(item["bought"]):
					return "已经买过了"
				if item["kind"] != "potion" and item["id"] == "":
					return "已研习完毕"
				if int(run["silver"]) < int(item["price"]):
					return "银两不够"
				# 扣款、获得物品、购买标记一次提交
				run["silver"] = int(run["silver"]) - int(item["price"])
				if item["kind"] == "potion":
					item["healed"] = _heal(run, int(item["heal"]))
				else:
					_learn(run, item["id"])
				item["bought"] = true
			else:
				return "无效操作"
		"study":
			if kind == "leave":
				_pop_step(run)
			elif kind == "study":
				if bool(step["done"]):
					return "已经研习过了"
				if step["options"].is_empty():
					return "已研习完毕"
				if not (action.get("id", "") in step["options"]):
					return "请从候选里选一项"
				if int(run["silver"]) < int(step["price"]):
					return "银两不够"
				run["silver"] = int(run["silver"]) - int(step["price"])
				_learn(run, action["id"])
				step["done"] = true
				step["chosen"] = action["id"]
			else:
				return "无效操作"
		_:
			return "未知步骤"
	return ""


# ---------- 装备（战斗外免费调整） ----------

static func can_edit_loadout(run: Dictionary) -> bool:
	return run["phase"] in [ROUTE, REWARD, SHOP]


## kind: "techniques" 或 "passives"。id 为 "" 表示卸下；目标已在别的栏位时两栏互换。
static func set_slot(run: Dictionary, kind: String, index: int, id: String) -> String:
	if not can_edit_loadout(run):
		return "战斗中不能换装"
	if not (kind in ["techniques", "passives"]):
		return "无效栏位"
	var slots: Array = run["loadout"][kind]
	if index < 0 or index >= slots.size():
		return "无效栏位"
	if id != "" and not (id in run["learned"][kind]):
		return "还没学会"
	if id != "":
		var other: int = slots.find(id)
		if other >= 0 and other != index:
			slots[other] = slots[index]
	slots[index] = id
	return ""


## 把学会的条目装到第一个空栏；没有空栏返回错误。
static func equip_first_free(run: Dictionary, kind: String, id: String) -> String:
	var slots: Array = run["loadout"][kind]
	if id in slots:
		return ""
	var i: int = slots.find("")
	if i < 0:
		return "栏位已满，先卸下一项"
	return set_slot(run, kind, i, id)
