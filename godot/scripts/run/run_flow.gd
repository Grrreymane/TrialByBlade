class_name RunFlow
extends RefCounted
## 流程外壳：持有当前这一局和跨局数据，把每次操作落到存档上。
## 顺序固定为：规则结算 → 准备下一个稳定状态 → 原子保存 → （外层）播放动画。
## 保存失败时内存状态照常前进，上一个有效存档保留，可以重试保存，但不会重复结算。

signal changed
signal save_failed(message: String)

var run: Dictionary = {}
var meta: Dictionary = {}
## 内存里的状态比磁盘上的新（上一次保存失败）。
var unsaved: bool = false


func _init() -> void:
	Content.ensure_loaded()
	meta = SaveStore.load_meta()


func active() -> bool:
	return not run.is_empty()


func phase() -> String:
	return run.get("phase", "")


func settings() -> Dictionary:
	return meta["settings"]


func save_settings() -> void:
	SaveStore.save_meta(meta)


func commit() -> bool:
	var ok: bool = SaveStore.save_run(run)
	unsaved = not ok
	if not ok:
		save_failed.emit("存档失败：%s。进度保留在内存里，可以稍后重试。" % SaveStore.last_error)
	return ok


func retry_save() -> bool:
	if not unsaved:
		return true
	return commit()


# ---------- 开始与继续 ----------

func can_continue() -> bool:
	return SaveStore.has_run()


## 读取存档继续。成功返回 ""。
func continue_saved() -> String:
	var r: Dictionary = SaveStore.load_run()
	if not r["ok"]:
		return r["error"] if r["error"] != "" else "没有可继续的存档"
	run = r["run"]
	unsaved = false
	changed.emit()
	return ""


func start(weapon_id: String, run_seed: int = -1) -> void:
	if run_seed < 0:
		run_seed = randi() % 1000000000
	run = RunLogic.new_run(run_seed, weapon_id)
	meta["settings"]["last_weapon"] = weapon_id
	SaveStore.save_meta(meta)
	commit()
	changed.emit()


## 放弃或离开结算页：清掉本局，保留设置、教学标记、图鉴与历史。
func clear() -> void:
	run = {}
	unsaved = false
	SaveStore.clear_run()
	changed.emit()


# ---------- 操作 ----------

func enter(node_id: String) -> String:
	var err: String = RunLogic.enter_node(run, node_id)
	if err == "":
		_note_codex()
		commit()
		changed.emit()
	return err


## 提交回合。返回 RunLogic.submit 的结果；被拒绝时什么都不保存。
func submit(command: Dictionary) -> Dictionary:
	var res: Dictionary = RunLogic.submit(run, command)
	if not res["ok"]:
		return res
	if run["phase"] == RunLogic.END:
		_record_result()
	commit()
	changed.emit()
	return res


func act(action: Dictionary) -> String:
	var err: String = RunLogic.act(run, action)
	if err == "":
		_note_codex()
		commit()
		changed.emit()
	return err


func set_slot(kind: String, index: int, id: String) -> String:
	var err: String = RunLogic.set_slot(run, kind, index, id)
	if err == "":
		commit()
		changed.emit()
	return err


# ---------- 跨局记录 ----------

func _note_codex() -> void:
	var codex: Dictionary = meta["codex"]
	var dirty: bool = false
	for kind in ["techniques", "passives"]:
		for id in run["learned"][kind]:
			if not (id in codex[kind]):
				codex[kind].append(id)
				dirty = true
	if run.get("combat", {}).has("snapshot"):
		for a in run["combat"]["snapshot"]["actors"]:
			if int(a["team"]) == 1 and not (a["template"] in codex["enemies"]):
				codex["enemies"].append(a["template"])
				dirty = true
	if dirty:
		SaveStore.save_meta(meta)


func _record_result() -> void:
	var result: Dictionary = run["result"]
	if bool(result.get("recorded", false)):
		return
	result["recorded"] = true
	var entry: Dictionary = {
		"outcome": result["outcome"], "weapon": result["weapon"], "stage": result["stage"],
		"rounds": result["rounds"], "hp": result["hp"], "seed": result["seed"],
		"time": Time.get_datetime_string_from_system(false, true),
	}
	meta["history"].push_front(entry)
	while meta["history"].size() > 30:
		meta["history"].pop_back()
	SaveStore.save_meta(meta)
