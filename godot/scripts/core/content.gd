class_name Content
extends RefCounted
## 内容数据库：载入 data/*.json 并校验。规则层只从这里读数值。

const FILES := ["config", "weapons", "techniques", "passives", "enemies", "encounters", "route"]

static var _data: Dictionary = {}
static var errors: PackedStringArray = PackedStringArray()


static func ensure_loaded() -> void:
	if _data.is_empty():
		load_all()


static func load_all(dir: String = "res://data") -> bool:
	_data = {}
	errors = PackedStringArray()
	for f in FILES:
		var path: String = "%s/%s.json" % [dir, f]
		if not FileAccess.file_exists(path):
			errors.append("缺少数据文件 %s" % path)
			_data[f] = {}
			continue
		var json := JSON.new()
		var err: int = json.parse(FileAccess.get_file_as_string(path))
		if err != OK or not (json.data is Dictionary):
			errors.append("%s 解析失败（第 %d 行）：%s" % [path, json.get_error_line(), json.get_error_message()])
			_data[f] = {}
			continue
		_data[f] = json.data
	if errors.is_empty():
		_validate()
	if errors.is_empty():
		var g: Dictionary = _data["config"]["geometry"]
		Geom.eps = float(g["eps"])
		Geom.quantum = float(g["position_quantum"])
	for e in errors:
		push_error("[内容校验] " + e)
	return errors.is_empty()


# ---------- 读取 ----------

static func config() -> Dictionary:
	ensure_loaded()
	return _data["config"]


static func weapons() -> Dictionary:
	ensure_loaded()
	return _data["weapons"]


static func weapon(id: String) -> Dictionary:
	return weapons().get(id, {})


static func techniques() -> Dictionary:
	ensure_loaded()
	return _data["techniques"]


static func technique(id: String) -> Dictionary:
	return techniques().get(id, {})


static func passives() -> Dictionary:
	ensure_loaded()
	return _data["passives"]


static func passive(id: String) -> Dictionary:
	return passives().get(id, {})


static func enemies() -> Dictionary:
	ensure_loaded()
	return _data["enemies"]


static func enemy(id: String) -> Dictionary:
	return enemies().get(id, {})


static func encounters() -> Dictionary:
	ensure_loaded()
	return _data["encounters"]


static func encounter(id: String) -> Dictionary:
	return encounters().get(id, {})


static func route() -> Dictionary:
	ensure_loaded()
	return _data["route"]


static func actor_radius() -> float:
	return float(config()["geometry"]["actor_radius"])


## 某把兵器的全部秘技 id（按 id 排序，不含轻功）。
static func weapon_technique_ids(weapon_id: String) -> Array:
	var out: Array = []
	for id in techniques():
		var t: Dictionary = techniques()[id]
		if t["slot"] == "technique" and t["weapon"] == weapon_id:
			out.append(id)
	out.sort()
	return out


static func passive_ids() -> Array:
	var out: Array = passives().keys()
	out.sort()
	return out


static func weapon_ids() -> Array:
	var out: Array = weapons().keys()
	out.sort_custom(func(a, b): return int(weapons()[a]["order"]) < int(weapons()[b]["order"]))
	return out


## 名称查询：秘技、轻功、心法、兵器通用。
static func name_of(id: String) -> String:
	if techniques().has(id):
		return techniques()[id]["name"]
	if passives().has(id):
		return passives()[id]["name"]
	if weapons().has(id):
		return weapons()[id]["name"]
	if enemies().has(id):
		return enemies()[id]["name"]
	return id


## 遭遇里实际出场的敌人模板（高手按兵器映射）。
static func encounter_enemy_ids(node_id: String, player_weapon: String) -> Array:
	var enc: Dictionary = encounter(node_id)
	if enc.has("master"):
		var key: String = "master_same" if enc["master"] == "SAME" else "master_final"
		return [route()[key][player_weapon]]
	return enc["enemies"].duplicate()


## 出生点（已量化）：返回 {player: [x,y], enemies: [[x,y], ...]}。
static func spawn_points(node_id: String, player_weapon: String) -> Dictionary:
	var enc: Dictionary = encounter(node_id)
	var sp: Dictionary = config()["spawn"]
	var r: float = float(enc["radius"])
	var ids: Array = encounter_enemy_ids(node_id, player_weapon)
	var raw: Array = []
	if enc.has("master"):
		raw = [sp["master"]]
	else:
		raw = sp["enemy_%d" % ids.size()]
	var pts: Array = []
	for f in raw:
		pts.append(Geom.quantize_pos([float(f[0]) * r, float(f[1]) * r]))
	return {
		"player": Geom.quantize_pos([float(sp["player"][0]) * r, float(sp["player"][1]) * r]),
		"enemies": pts,
	}


# ---------- 校验 ----------

static func _need(d: Dictionary, keys: Array, where: String) -> bool:
	var ok := true
	for k in keys:
		if not d.has(k):
			errors.append("%s 缺少字段 %s" % [where, k])
			ok = false
	return ok


static func _validate() -> void:
	var cfg: Dictionary = _data["config"]
	_need(cfg, ["rules_version", "content_version", "save_version", "geometry", "combat", "player", "ai", "spawn", "rewards", "shop", "presentation"], "config")
	if not errors.is_empty():
		return
	var weapons_d: Dictionary = _data["weapons"]
	var techs: Dictionary = _data["techniques"]
	var pas: Dictionary = _data["passives"]
	var ens: Dictionary = _data["enemies"]
	var encs: Dictionary = _data["encounters"]
	var rt: Dictionary = _data["route"]

	for id in techs:
		var t: Dictionary = techs[id]
		if not _need(t, ["name", "slot", "weapon", "cost", "move_max", "attack", "effect", "tags", "desc"], "秘技 " + id):
			continue
		if not (t["slot"] in ["technique", "qinggong"]):
			errors.append("秘技 %s 的 slot 无效" % id)
		if not (t["effect"] in ["NONE", "GUARD", "FOCUS"]):
			errors.append("秘技 %s 的 effect 无效" % id)
		if t["weapon"] != "" and not weapons_d.has(t["weapon"]):
			errors.append("秘技 %s 引用了未知兵器 %s" % [id, t["weapon"]])
		if t["attack"] != null:
			_need(t["attack"], ["damage", "min_range", "max_range", "angle", "max_targets"], "秘技 %s 的 attack" % id)
		if t["effect"] == "GUARD" and not t.has("damage_taken_mult"):
			errors.append("秘技 %s 缺少 damage_taken_mult" % id)
		# 一回合只做一件事：秘技原地发动（不能移动）；轻功只移动（不能出手）。
		if t["slot"] == "technique" and float(t["move_max"]) != 0.0:
			errors.append("秘技 %s 的 move_max 必须是 0：秘技一律原地发动" % id)
		if t["slot"] == "qinggong" and (t["attack"] != null or float(t["move_max"]) <= 0.0):
			errors.append("轻功 %s 必须只移动、不出手" % id)

	for id in weapons_d:
		var w: Dictionary = weapons_d[id]
		if not _need(w, ["name", "order", "damage", "min_range", "max_range", "angle", "move", "max_targets", "is_bow", "start_technique"], "兵器 " + id):
			continue
		if not techs.has(w["start_technique"]) or techs[w["start_technique"]]["weapon"] != id:
			errors.append("兵器 %s 的起始秘技无效" % id)
		var count: int = 0
		for tid in techs:
			if techs[tid]["slot"] == "technique" and techs[tid]["weapon"] == id:
				count += 1
		if count != 4:
			errors.append("兵器 %s 应有 4 个秘技，实际 %d" % [id, count])

	for id in pas:
		var p: Dictionary = pas[id]
		if _need(p, ["name", "type", "desc"], "心法 " + id):
			if not (p["type"] in ["ROAM", "STILL", "STORE", "BREATH", "BREAK", "GUARD"]):
				errors.append("心法 %s 的 type 无效" % id)

	if not techs.has(cfg["player"]["default_qinggong"]):
		errors.append("默认轻功不存在")

	for id in ens:
		var e: Dictionary = ens[id]
		if not _need(e, ["name", "kind", "weapon", "move", "behavior"], "敌人 " + id):
			continue
		if not weapons_d.has(e["weapon"]):
			errors.append("敌人 %s 引用了未知兵器" % id)
		var beh: Dictionary = e["behavior"]
		if not (beh.get("type", "") in ["APPROACH", "GUARD_ALTERNATE", "BOW", "CYCLE"]):
			errors.append("敌人 %s 的行为类型无效" % id)
		if e["kind"] == "master":
			_need(e, ["hp_trial", "hp_final", "techniques", "school"], "高手 " + id)
			for step in beh.get("cycle", []):
				if step in ["MOVE_ATTACK", "DEFEND"]:
					continue
				if not techs.has(step) or techs[step]["weapon"] != e["weapon"]:
					errors.append("高手 %s 的循环引用了无效秘技 %s" % [id, step])
				elif not (step in e.get("techniques", [])):
					errors.append("高手 %s 的循环秘技 %s 不在其秘技表里" % [id, step])
		else:
			_need(e, ["hp", "damage", "min_range", "max_range", "angle"], "敌人 " + id)

	if not _need(rt, ["stages", "after_stage_steps", "master_same", "master_final"], "route"):
		return
	for key in ["master_same", "master_final"]:
		for wid in weapons_d:
			if not rt[key].has(wid) or not ens.has(rt[key][wid]):
				errors.append("route.%s 缺少兵器 %s 的映射" % [key, wid])
	if not errors.is_empty():
		return

	var min_d: float = float(cfg["spawn"]["min_distance"])
	var radius: float = float(cfg["geometry"]["actor_radius"])
	for stage in rt["stages"]:
		for nid in stage:
			if not encs.has(nid):
				errors.append("路线引用了未知遭遇 %s" % nid)
	for nid in encs:
		var enc: Dictionary = encs[nid]
		if not _need(enc, ["name", "theme", "radius", "silver", "heal", "steps", "reward_text"], "遭遇 " + nid):
			continue
		if not enc.has("master"):
			for eid in enc.get("enemies", []):
				if not ens.has(eid):
					errors.append("遭遇 %s 引用了未知敌人 %s" % [nid, eid])
			var n: int = enc.get("enemies", []).size()
			if n < 1 or n > 3:
				errors.append("遭遇 %s 的敌人数量应为 1–3" % nid)
				continue
		for wid in weapons_d:
			var sp: Dictionary = spawn_points(nid, wid)
			var all_pts: Array = [sp["player"]]
			all_pts.append_array(sp["enemies"])
			for p in all_pts:
				if not Geom.inside_arena(p, float(enc["radius"]), radius):
					errors.append("遭遇 %s 的出生点 %s 越界" % [nid, str(p)])
			for p in sp["enemies"]:
				if Geom.dist(p, sp["player"]) < min_d:
					errors.append("遭遇 %s 的敌人出生点离玩家不足 %.1f 米" % [nid, min_d])
