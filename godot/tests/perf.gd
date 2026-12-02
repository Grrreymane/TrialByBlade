extends SceneTree
## 规则层耗时：godot --headless --path . -s tests/perf.gd
## 量的是一回合里纯规则部分（敌方决策 + 同步结算）的时间，不含渲染。


func _init() -> void:
	Content.load_all()
	var loadout: Dictionary = {"techniques": ["T_SW_POINT", "T_SW_DASH", "T_SW_SWEEP"], "qinggong": "Q_WINDSTEP", "passives": ["P_ROAM", "P_BREAK"]}
	var snap: Dictionary = CombatSetup.build("N05", "W_SWORD", 100, 100, loadout)
	var locked: Dictionary = EnemyAI.plan_all(snap)
	var me: Dictionary = Rules.player_of(snap)
	var cmd: Dictionary = Rules.command(1, "player", Rules.MOVE_ATTACK, [1.0, -2.5], 90)
	var n: int = 2000
	var t0: int = Time.get_ticks_usec()
	for i in n:
		EnemyAI.plan_all(snap)
	var t1: int = Time.get_ticks_usec()
	for i in n:
		Rules.resolve_round(snap, cmd, locked, {})
	var t2: int = Time.get_ticks_usec()
	for i in n:
		Rules.check_command(snap, me, cmd)
	var t3: int = Time.get_ticks_usec()
	var text: String = SaveStore.encode({"combat": {"snapshot": snap, "locked": locked}})
	var t4: int = Time.get_ticks_usec()
	for i in 200:
		SaveStore.decode(SaveStore.encode({"combat": {"snapshot": snap, "locked": locked}}))
	var t5: int = Time.get_ticks_usec()
	print("三名敌人的一回合（渡口合试）：")
	print("  敌方决策 plan_all      %.3f 毫秒" % ((t1 - t0) / 1000.0 / n))
	print("  同步结算 resolve_round %.3f 毫秒" % ((t2 - t1) / 1000.0 / n))
	print("  指令验证 check_command %.4f 毫秒" % ((t3 - t2) / 1000.0 / n))
	print("  战斗状态编码+解码      %.3f 毫秒（%d 字节）" % [(t5 - t4) / 1000.0 / 200, text.length()])
	quit(0)
