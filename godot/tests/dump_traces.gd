extends SceneTree
## 把自动玩家打的整局逐步记录下来，给网页版（../wumingliu-web）做对照：
## 每一回合的开局快照、敌方锁定指令、玩家指令、事件、结算后的状态；每一次战斗外操作之后的整局状态。
## 用法：godot --headless -s tests/dump_traces.gd -- 输出文件 [种子...]

func _digest(run: Dictionary) -> Dictionary:
	var d: Dictionary = run.duplicate(true)
	d.erase("replay")
	if d.get("combat", {}).has("log"):
		d["combat"].erase("log")
	return d


func _init() -> void:
	Content.load_all()
	var args: Array = Array(OS.get_cmdline_user_args())
	var out_path: String = args.pop_front() if not args.is_empty() else "/tmp/traces.json"
	var seeds: Array = []
	for a in args:
		seeds.append(int(a))
	if seeds.is_empty():
		seeds = [1, 2]
	var runs: Array = []
	for run_seed in seeds:
		for w in Content.weapon_ids():
			for br in [["A", "A"], ["A", "B"], ["B", "A"], ["B", "B"]]:
				var branches: Dictionary = {"2": br[0], "4": br[1]}
				var run: Dictionary = RunLogic.new_run(run_seed, w)
				var steps: Array = []
				var guard: int = 0
				while run["phase"] != RunLogic.END and guard < 2000:
					guard += 1
					if run["phase"] == RunLogic.PLANNING:
						var snap: Dictionary = run["combat"]["snapshot"].duplicate(true)
						var locked: Dictionary = run["combat"]["locked"].duplicate(true)
						var cmd: Dictionary = Bot.choose(snap, locked)
						var res: Dictionary = Rules.resolve_round(snap, cmd, locked, {})
						var sub: Dictionary = RunLogic.submit(run, cmd)
						steps.append({"kind": "round", "snapshot": snap, "locked": locked, "player": cmd,
							"events": res["events"], "outcome": res["outcome"], "state": res["state"], "ok": sub["ok"], "after": _digest(run)})
					else:
						var before_phase: String = run["phase"]
						var stage: int = int(run["stage"])
						var path_n: int = run["path"].size()
						var step: Dictionary = RunLogic.current_step(run).duplicate(true)
						var err: String = Bot.handle_non_combat(run, branches)
						steps.append({"kind": "other", "phase": before_phase, "stage": stage, "step": step,
							"entered": run["path"][path_n] if run["path"].size() > path_n else "", "error": err, "after": _digest(run)})
				runs.append({"seed": run_seed, "weapon": w, "branches": branches, "start": _digest(RunLogic.new_run(run_seed, w)), "steps": steps, "result": run["result"]})
	var f := FileAccess.open(out_path, FileAccess.WRITE)
	f.store_string(JSON.stringify({"rules_version": Content.config()["rules_version"], "runs": runs}, "", false, true))
	f.close()
	print("写出 %d 局到 %s" % [runs.size(), out_path])
	quit(0)
