class_name SaveStore
extends RefCounted
## 存档：本局进度（run）与跨局数据（meta：设置、教学标记、图鉴、历史）。
## 写入走“临时文件 → 校验 → 备份旧档 → 替换”，失败时保留上一个有效存档。

const RUN_FILE := "run_save.json"
const META_FILE := "meta.json"

static var base_dir: String = "user://"
## 测试钩子：让接下来的 N 次写入失败。
static var fail_writes: int = 0
static var last_error: String = ""
## 浏览器里还要补做的同步（距现在多少秒），见 web_tick。
static var web_sync_due: Array = []


static func _path(file: String) -> String:
	return base_dir.path_join(file)


## 把 JSON 读回来的整数值浮点数还原成整数（JSON 不区分 3 和 3.0）。
static func canon(v):
	if v is float:
		if v == floor(v) and absf(v) < 1e15:
			return int(v)
		return v
	if v is Dictionary:
		var d: Dictionary = {}
		for k in v:
			d[k] = canon(v[k])
		return d
	if v is Array:
		var a: Array = []
		for x in v:
			a.append(canon(x))
		return a
	return v


static func encode(data: Dictionary) -> String:
	return JSON.stringify(data, "", false, true)


static func decode(text: String) -> Dictionary:
	var json := JSON.new()
	if json.parse(text) != OK or not (json.data is Dictionary):
		return {}
	return canon(json.data)


static func _atomic_write(file: String, text: String) -> bool:
	last_error = ""
	if fail_writes > 0:
		fail_writes -= 1
		last_error = "模拟的写入失败"
		return false
	var path: String = _path(file)
	var tmp: String = path + ".tmp"
	var bak: String = path + ".bak"
	var f := FileAccess.open(tmp, FileAccess.WRITE)
	if f == null:
		last_error = "无法写入临时文件（错误 %d）" % FileAccess.get_open_error()
		return false
	f.store_string(text)
	f.close()
	# 写完读回校验，再动正式文件
	if decode(FileAccess.get_file_as_string(tmp)).is_empty():
		last_error = "临时文件校验失败"
		DirAccess.remove_absolute(tmp)
		return false
	if FileAccess.file_exists(path):
		if FileAccess.file_exists(bak):
			DirAccess.remove_absolute(bak)
		if DirAccess.rename_absolute(path, bak) != OK:
			last_error = "无法备份旧存档"
			DirAccess.remove_absolute(tmp)
			return false
	if DirAccess.rename_absolute(tmp, path) != OK:
		last_error = "无法替换存档"
		if FileAccess.file_exists(bak):
			DirAccess.rename_absolute(bak, path)
		return false
	if OS.has_feature("web"):
		web_sync_due = [0.0, 0.5, 1.5]
	return true


## 浏览器里 user:// 落在 IndexedDB，由引擎在帧与帧之间同步。
## 实测保存后紧接着的那一次同步不一定把“临时文件改名”后的结果带进去，
## 所以保存后立刻、半秒后、一秒半后各明确要求一次同步。由 main.gd 每帧调用。
static func web_tick(delta: float) -> void:
	if web_sync_due.is_empty():
		return
	var fire: bool = false
	var rest: Array = []
	for t in web_sync_due:
		if float(t) - delta <= 0.0:
			fire = true
		else:
			rest.append(float(t) - delta)
	web_sync_due = rest
	if fire and OS.has_feature("web"):
		JavaScriptBridge.force_fs_sync()


static func _read(file: String) -> Dictionary:
	for suffix in ["", ".bak"]:
		var path: String = _path(file) + suffix
		if not FileAccess.file_exists(path):
			continue
		var d: Dictionary = decode(FileAccess.get_file_as_string(path))
		if not d.is_empty():
			return d
	return {}


# ---------- 本局 ----------

static func save_run(run: Dictionary) -> bool:
	return _atomic_write(RUN_FILE, encode(run))


## 返回 {ok, run, error}。版本不符的存档不会被载入。
static func load_run() -> Dictionary:
	var d: Dictionary = _read(RUN_FILE)
	if d.is_empty():
		return {"ok": false, "run": {}, "error": ""}
	var cfg: Dictionary = Content.config()
	if int(d.get("save_version", -1)) != int(cfg["save_version"]) \
			or str(d.get("rules_version", "")) != str(cfg["rules_version"]) \
			or str(d.get("content_version", "")) != str(cfg["content_version"]):
		return {"ok": false, "run": {}, "error": "存档来自不同的规则或内容版本，无法继续"}
	return {"ok": true, "run": d, "error": ""}


static func has_run() -> bool:
	return FileAccess.file_exists(_path(RUN_FILE)) or FileAccess.file_exists(_path(RUN_FILE) + ".bak")


static func clear_run() -> void:
	for suffix in ["", ".bak", ".tmp"]:
		var p: String = _path(RUN_FILE) + suffix
		if FileAccess.file_exists(p):
			DirAccess.remove_absolute(p)


# ---------- 跨局 ----------

static func default_meta() -> Dictionary:
	return {
		"settings": {
			"volume": 0.8, "muted": false, "shake": true, "flash": true, "speed": 1.0,
			"intent_mode": "FULL", "dev_mode": false, "last_weapon": "W_SWORD",
		},
		"tutorial": {},
		"codex": {"techniques": [], "passives": [], "enemies": []},
		"history": [],
	}


static func load_meta() -> Dictionary:
	var meta: Dictionary = default_meta()
	var d: Dictionary = _read(META_FILE)
	for k in d:
		if meta.has(k) and meta[k] is Dictionary and d[k] is Dictionary:
			for kk in d[k]:
				meta[k][kk] = d[k][kk]
		else:
			meta[k] = d[k]
	return meta


static func save_meta(meta: Dictionary) -> bool:
	return _atomic_write(META_FILE, encode(meta))
