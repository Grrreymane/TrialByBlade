extends SceneTree
## 随机对照用例：给网页版（../wumingliu-web）核对几何、指令校验、敌方决策和回合结算。
## 这里只负责生成“输入 + Godot 的输出”，网页版拿同样的输入算一遍，必须得到同样的输出。
## 用法：godot --headless -s tests/dump_fuzz.gd -- 输出文件 [随机种子] [场景数]

var rng := RandomNumberGenerator.new()


func _f(lo: float, hi: float) -> float:
	return rng.randf_range(lo, hi)


func _q(lo: float, hi: float) -> float:
	return Geom.quantize(rng.randf_range(lo, hi))


func _pick(a: Array):
	return a[rng.randi() % a.size()]


func _geom_cases() -> Dictionary:
	var sector: Array = []
	for i in 4000:
		var origin: Array = [_f(-3, 3), _f(-3, 3)]
		var facing: float = float(rng.randi_range(0, 359)) if rng.randf() < 0.8 else _f(0, 360)
		var min_r: float = _pick([0.0, 0.0, 1.2, 2.0])
		var max_r: float = min_r + _f(0.5, 5.0)
		var angle: float = _pick([14.0, 20.0, 25.0, 28.0, 30.0, 45.0, 50.0, 60.0, 90.0, 100.0, 160.0, 180.0, 270.0, 360.0])
		var p: Array = [origin[0] + _f(-7, 7), origin[1] + _f(-7, 7)]
		var mode: int = rng.randi() % 6
		if mode == 0:
			# 正好在外弧上、相差一个判定半径（相切）
			var a: float = deg_to_rad(facing + _f(-angle * 0.5, angle * 0.5))
			var rr: float = max_r + _pick([0.25, 0.25 + 1e-7, 0.25 - 1e-7, 0.2500011, 0.2499989])
			p = [origin[0] + cos(a) * rr, origin[1] + sin(a) * rr]
		elif mode == 1:
			# 贴着边线
			var a2: float = deg_to_rad(facing + angle * 0.5 * _pick([1.0, -1.0]) + _f(-3, 3))
			var rr2: float = _f(min_r, max_r)
			p = [origin[0] + cos(a2) * rr2, origin[1] + sin(a2) * rr2]
		elif mode == 2:
			p = [origin[0] + _f(-1e-7, 1e-7), origin[1] + _f(-1e-7, 1e-7)]
		sector.append({"p": p, "o": origin, "f": facing, "min": min_r, "max": max_r, "a": angle,
			"d": Geom.dist_to_sector(p, origin, facing, min_r, max_r, angle),
			"hit": Geom.circle_hits_sector(p, 0.25, origin, facing, min_r, max_r, angle)})
	var clamp: Array = []
	for i in 3000:
		var arena: float = _pick([0.0, 5.5, 6.0, 6.5])
		var lim: float = maxf(arena - 0.25, 1.0)
		var ang: float = _f(0, TAU)
		var rad: float = _f(0, lim) if rng.randf() < 0.8 else lim
		var start: Array = Geom.quantize_pos([cos(ang) * rad * 0.99, sin(ang) * rad * 0.99])
		var target: Array = [start[0] + _f(-6, 6), start[1] + _f(-6, 6)]
		if rng.randi() % 8 == 0:
			target = start.duplicate()
		var mv: float = _pick([0.0, 1.5, 2.4, 2.6, 3.0, 4.8])
		clamp.append({"s": start, "t": target, "m": mv, "r": arena, "out": Geom.clamp_move(start, target, mv, arena, 0.25),
			"inside": Geom.inside_arena(target, arena, 0.25)})
	var seg: Array = []
	for i in 3000:
		var a: Array = [_f(-4, 4), _f(-4, 4)]
		var b: Array = [_f(-4, 4), _f(-4, 4)]
		if rng.randi() % 6 == 0:
			b = [a[0], _f(-4, 4)]
		if rng.randi() % 9 == 0:
			b = a.duplicate()
		var ob: Dictionary = {"x": _q(-2, 2), "y": _q(-2, 2), "w": _q(0.2, 3), "h": _q(0.2, 3)}
		if rng.randi() % 5 == 0:
			# 端点正好压在扩展后的边上
			a = [ob["x"] - ob["w"] * 0.5 - 0.25, _f(-4, 4)]
		seg.append({"a": a, "b": b, "ob": ob, "path": Geom.path_blocked(a, b, [ob], 0.25), "sight": Geom.sight_blocked(a, b, [ob])})
	var facing_cases: Array = []
	for i in 3000:
		var a3: Array = [_q(-6, 6), _q(-6, 6)]
		var b3: Array = [_q(-6, 6), _q(-6, 6)] if rng.randi() % 10 != 0 else a3.duplicate()
		var raw: float = _f(-720, 720)
		if rng.randi() % 3 == 0:
			raw = float(rng.randi_range(-720, 720)) + 0.5
		facing_cases.append({"a": a3, "b": b3, "to": Geom.facing_to(a3, b3, 77), "raw": raw, "qd": Geom.quantize_deg(raw),
			"x": raw * 0.013, "qx": Geom.quantize(raw * 0.013)})
	return {"sector": sector, "clamp": clamp, "segment": seg, "facing": facing_cases}


func _random_player() -> Dictionary:
	var w: String = _pick(Content.weapon_ids())
	var all: Array = Content.weapon_technique_ids(w)
	all.shuffle()  # 用的是全局随机，但结果会原样写进用例，不影响对照
	var techs: Array = all.slice(0, rng.randi_range(0, 3))
	var pas: Array = []
	for pid in Content.passive_ids():
		if rng.randi() % 3 == 0 and pas.size() < 2:
			pas.append(pid)
	var p: Dictionary = CombatSetup.player_actor(w, rng.randi_range(1, 100), 100,
		{"techniques": techs, "qinggong": "Q_WINDSTEP" if rng.randi() % 4 != 0 else "", "passives": pas})
	p["qi"] = rng.randi_range(0, 8)
	if Rules.is_bow(p):
		p["bow_recovery"] = _pick([0, 0, 1])
		p["bow_focus"] = rng.randi() % 4 == 0
	p["last_action"] = _pick(["", Rules.DEFEND, Rules.MOVE_ATTACK, Rules.TECHNIQUE])
	return p


func _place(actor: Dictionary, lim: float, near: Array = []) -> void:
	var ang: float = _f(0, TAU)
	var rad: float = _f(0, lim)
	var p: Array = [cos(ang) * rad, sin(ang) * rad]
	if not near.is_empty() and rng.randi() % 2 == 0:
		p = [near[0] + _f(-3.5, 3.5), near[1] + _f(-3.5, 3.5)]
		var l: float = Geom.length(p)
		if l > lim:
			p = [p[0] / l * lim, p[1] / l * lim]
	actor["pos"] = Geom.quantize_pos([p[0] * 0.98, p[1] * 0.98])
	actor["facing"] = rng.randi_range(0, 359)


func _random_command(snap: Dictionary, me: Dictionary) -> Dictionary:
	var kind: String = _pick([Rules.MOVE_ATTACK, Rules.MOVE_ATTACK, Rules.TECHNIQUE, Rules.TECHNIQUE, Rules.DEFEND, "DANCE"])
	var tid: String = ""
	if kind == Rules.TECHNIQUE:
		var pool: Array = me["techniques"].duplicate()
		if me["qinggong"] != "":
			pool.append(me["qinggong"])
		pool.append_array(["T_SW_POINT", "T_BOW_FOCUS", "T_SP_SWEEP", "NOPE"])
		tid = _pick(pool)
	var dest: Array = me["pos"].duplicate()
	var mode: int = rng.randi() % 10
	if mode < 6:
		var lim: float = Rules.move_limit(me, kind, tid) if kind != "DANCE" else 3.0
		dest = Geom.clamp_move(me["pos"], [me["pos"][0] + _f(-5, 5), me["pos"][1] + _f(-5, 5)], maxf(lim, 0.0),
			float(snap["arena"]["radius"]), 0.25)
	elif mode == 6:
		dest = [me["pos"][0] + _q(-6, 6), me["pos"][1] + _q(-6, 6)]  # 多半超范围或出界
	elif mode == 7:
		dest = [me["pos"][0] + _f(-1, 1), me["pos"][1] + _f(-1, 1)]  # 没对齐到 0.01
	var facing = rng.randi_range(0, 359)
	if rng.randi() % 25 == 0:
		facing = _pick([-1, 360, 12.5, 400])
	var foes: Array = Rules.living(snap, 1)
	var pref: String = "" if foes.is_empty() or rng.randi() % 2 == 0 else _pick(foes)["id"]
	var cmd: Dictionary = Rules.command(int(snap["round"]) if rng.randi() % 30 != 0 else 99, "player", kind, dest, 0, tid, pref)
	cmd["facing_degrees"] = facing
	return cmd


func _rule_cases(count: int) -> Array:
	var out: Array = []
	var enemy_ids: Array = Content.enemies().keys()
	for i in count:
		var radius: float = _pick([5.5, 6.0, 6.5])
		var lim: float = radius - 0.25
		var obstacles: Array = []
		if rng.randi() % 3 == 0:
			for k in rng.randi_range(1, 2):
				obstacles.append({"x": _q(-2.5, 2.5), "y": _q(-2.5, 2.5), "w": _q(0.3, 2.5), "h": _q(0.3, 2.5)})
		var me: Dictionary = _random_player()
		_place(me, lim)
		var actors: Array = [me]
		for k in rng.randi_range(1, 3):
			var eid: String = _pick(enemy_ids)
			var e: Dictionary = CombatSetup.enemy_actor(eid, k + 1, _pick(["hp_trial", "hp_final"]))
			_place(e, lim, me["pos"])
			e["hp"] = rng.randi_range(1, int(e["max_hp"]))
			e["qi"] = rng.randi_range(0, 8)
			if Rules.is_bow(e):
				e["bow_recovery"] = _pick([0, 0, 1])
				e["bow_focus"] = rng.randi() % 4 == 0
			e["last_action"] = _pick(["", Rules.DEFEND, Rules.MOVE_ATTACK])
			if rng.randi() % 12 == 0:
				e["alive"] = false
				e["hp"] = 0
			actors.append(e)
		var snap: Dictionary = CombatSetup.custom(radius, actors, obstacles)
		snap["round"] = rng.randi_range(1, 9)
		var locked: Dictionary = EnemyAI.plan_all(snap)
		var used: Dictionary = locked.duplicate(true)
		# 偶尔把锁定指令弄坏，核对“敌方指令非法时回退为防御”
		for id in used:
			var m: int = rng.randi() % 14
			if m == 0:
				used[id]["destination"] = [used[id]["destination"][0] + 9.0, used[id]["destination"][1]]
			elif m == 1:
				used[id] = {}
			elif m == 2:
				used[id]["round_index"] = 0
		var cmd: Dictionary = _random_command(snap, me)
		var res: Dictionary = Rules.resolve_round(snap, cmd, used, {})
		var foes: Array = Rules.living(snap, 1)
		var cover: Dictionary = {}
		var category: Dictionary = {}
		for f in foes:
			for tid in f["techniques"]:
				cover["%s:%s" % [f["id"], tid]] = EnemyAI.covers(snap, f, tid, me)
			category[f["id"]] = EnemyAI.category_of(snap, f, locked[f["id"]])
		out.append({"snapshot": snap, "locked": locked, "used": used, "player": cmd,
			"reason": Rules.check_command(snap, me, cmd), "ok": res["ok"], "error": res["error"], "events": res["events"],
			"state": res["state"], "outcome": res["outcome"], "covers": cover, "category": category,
			"recovering": Rules.is_recovering(me), "next_round": int(Rules.next_round(res["state"])["round"])})
	return out


func _init() -> void:
	Content.load_all()
	var args: Array = Array(OS.get_cmdline_user_args())
	var out_path: String = args[0] if args.size() > 0 else "/tmp/fuzz.json"
	rng.seed = int(args[1]) if args.size() > 1 else 20261126
	seed(rng.seed)
	var count: int = int(args[2]) if args.size() > 2 else 3000
	var data: Dictionary = {"geom": _geom_cases(), "rules": _rule_cases(count)}
	var f := FileAccess.open(out_path, FileAccess.WRITE)
	f.store_string(JSON.stringify(data, "", false, true))
	f.close()
	var reasons: Dictionary = {}
	for c in data["rules"]:
		reasons[c["reason"]] = int(reasons.get(c["reason"], 0)) + 1
	print("规则场景 %d 个；指令校验结果分布：%s" % [count, str(reasons)])
	quit(0)
