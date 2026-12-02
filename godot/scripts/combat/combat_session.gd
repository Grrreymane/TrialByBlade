class_name CombatSession
extends RefCounted
## 战斗界面面对的“一场战斗”：正式流程走 RunFlow（带存档），演武场只在内存里。

var flow: RunFlow = null
var title: String = ""
var subtitle: String = ""

var _snapshot: Dictionary = {}
var _locked: Dictionary = {}
var _log: Array = []


static func for_run(run_flow: RunFlow) -> CombatSession:
	var s := CombatSession.new()
	s.flow = run_flow
	var enc: Dictionary = Content.encounter(run_flow.run["node"])
	s.title = "第 %d 战 · %s" % [int(run_flow.run["stage"]) + 1, enc["name"]]
	s.subtitle = enc.get("label", "")
	return s


## 演武场：不存档、不计入本局。
static func practice(snapshot: Dictionary, name: String) -> CombatSession:
	var s := CombatSession.new()
	s._snapshot = snapshot
	s._locked = EnemyAI.plan_all(snapshot)
	s.title = "演武场 · " + name
	s.subtitle = "不计入本局"
	return s


func is_practice() -> bool:
	return flow == null


func snapshot() -> Dictionary:
	return _snapshot if flow == null else flow.run["combat"]["snapshot"]


func locked() -> Dictionary:
	return _locked if flow == null else flow.run["combat"]["locked"]


## 已结算回合的日志：[{round, events}]。
func history() -> Array:
	return _log if flow == null else flow.run["combat"]["log"]


func submit(command: Dictionary) -> Dictionary:
	if flow != null:
		return flow.submit(command)
	var res: Dictionary = Rules.resolve_round(_snapshot, command, _locked, {})
	if not res["ok"]:
		return {"ok": false, "error": Rules.reason_text(res["error"]), "events": [], "outcome": Rules.CONTINUE}
	_log.append({"round": int(_snapshot["round"]), "events": res["events"]})
	if res["outcome"] == Rules.CONTINUE:
		_snapshot = Rules.next_round(res["state"])
		_locked = EnemyAI.plan_all(_snapshot)
	else:
		_snapshot = res["state"]
		_locked = {}
	return {"ok": true, "error": "", "events": res["events"], "outcome": res["outcome"]}
