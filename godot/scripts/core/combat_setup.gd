class_name CombatSetup
extends RefCounted
## 生成一场战斗的初始快照。每场开始时气力与所有临时战斗状态都重置。


static func _basic_from(src: Dictionary) -> Dictionary:
	return {
		"damage": int(src["damage"]),
		"min_range": float(src["min_range"]),
		"max_range": float(src["max_range"]),
		"angle": float(src["angle"]),
		"max_targets": int(src.get("max_targets", 1)),
	}


static func _fresh(actor: Dictionary) -> Dictionary:
	actor["qi"] = int(Content.config()["combat"]["qi_start"])
	actor["bow_recovery"] = 0
	actor["bow_focus"] = false
	actor["last_action"] = ""
	actor["alive"] = true
	return actor


## loadout: {techniques: [...], qinggong: "", passives: [...]}
static func player_actor(weapon_id: String, hp: int, max_hp: int, loadout: Dictionary) -> Dictionary:
	var w: Dictionary = Content.weapon(weapon_id)
	var techs: Array = []
	for t in loadout.get("techniques", []):
		if t != "":
			techs.append(t)
	var pas: Array = []
	for p in loadout.get("passives", []):
		if p != "":
			pas.append(p)
	return _fresh({
		"id": "player", "order": 0, "team": 0, "template": "PLAYER", "name": "你", "kind": "player",
		"weapon": weapon_id, "pos": [0.0, 0.0], "facing": 90,
		"hp": hp, "max_hp": max_hp, "move": float(w["move"]), "basic": _basic_from(w),
		"techniques": techs, "qinggong": loadout.get("qinggong", ""), "passives": pas,
		"behavior": {},
	})


static func enemy_actor(template_id: String, index: int, hp_key: String = "hp") -> Dictionary:
	var e: Dictionary = Content.enemy(template_id)
	var w: Dictionary = Content.weapon(e["weapon"])
	var is_master: bool = e["kind"] == "master"
	var hp: int = int(e[hp_key]) if is_master else int(e["hp"])
	return _fresh({
		"id": "e%d" % index, "order": index, "team": 1, "template": template_id, "name": e["name"], "kind": e["kind"],
		"weapon": e["weapon"], "pos": [0.0, 0.0], "facing": 270,
		"hp": hp, "max_hp": hp, "move": float(e["move"]), "basic": _basic_from(w if is_master else e),
		"techniques": e.get("techniques", []).duplicate(), "qinggong": "", "passives": [],
		"behavior": e["behavior"].duplicate(true),
	})


## 按遭遇数据建立第 1 回合快照。
static func build(node_id: String, weapon_id: String, hp: int, max_hp: int, loadout: Dictionary) -> Dictionary:
	var enc: Dictionary = Content.encounter(node_id)
	var sp: Dictionary = Content.spawn_points(node_id, weapon_id)
	var actors: Array = []
	var p: Dictionary = player_actor(weapon_id, hp, max_hp, loadout)
	p["pos"] = sp["player"]
	p["facing"] = Geom.facing_to(p["pos"], [0.0, 0.0], 90)
	actors.append(p)
	var ids: Array = Content.encounter_enemy_ids(node_id, weapon_id)
	for i in ids.size():
		var e: Dictionary = enemy_actor(ids[i], i + 1, enc.get("master_hp", "hp"))
		e["pos"] = sp["enemies"][i]
		e["facing"] = Geom.facing_to(e["pos"], [0.0, 0.0], 270)
		actors.append(e)
	return {
		"round": 1,
		"node": node_id,
		"arena": {"radius": float(enc["radius"]), "obstacles": [], "theme": enc["theme"]},
		"actors": actors,
	}


## 调试与测试用：自定义场地和角色。
static func custom(radius: float, actors: Array, obstacles: Array = [], theme: String = "court") -> Dictionary:
	return {
		"round": 1,
		"node": "CUSTOM",
		"arena": {"radius": radius, "obstacles": obstacles, "theme": theme},
		"actors": actors,
	}
