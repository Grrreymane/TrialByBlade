class_name CombatLog
extends RefCounted
## 把回合事件写成可读的战斗日志。


static func _name(names: Dictionary, id: String) -> String:
	return names.get(id, id)


## names: {actor_id: 显示名}。返回若干行文字。
static func lines(events: Array, names: Dictionary) -> Array:
	var out: Array = []
	for e in events:
		match e["t"]:
			"ROUND":
				out.append("— 第 %d 回合 —" % int(e["round"]))
			"ACTION":
				var who: String = _name(names, e["actor"])
				var dist: float = Geom.dist(e["from"], e["to"])
				if e["kind"] == Rules.DEFEND:
					out.append("%s 防御。" % who)
				elif e["kind"] == Rules.TECHNIQUE:
					var t: String = Content.name_of(e["technique"])
					out.append("%s 用「%s」（气 -%d）%s。" % [who, t, int(e["cost"]), "，移动 %.1f 米" % dist if dist > 0.05 else ""])
				else:
					out.append("%s %s出招。" % [who, "移动 %.1f 米后" % dist if dist > 0.05 else "原地"])
			"FALLBACK":
				out.append("%s 的行动不合法，改为防御。" % _name(names, e["actor"]))
			"ATTACK":
				var who2: String = _name(names, e["actor"])
				if bool(e["held"]):
					out.append("%s 没有合法目标，未放箭（不整弦）。" % who2)
				elif e["targets"].is_empty():
					out.append("%s 的攻击落空%s。" % [who2, "（射空也算放箭）" if bool(e["shot_fired"]) else ""])
			"DAMAGE":
				var note: Array = []
				if int(e["flat"]) != 0:
					note.append("加值 +%d" % int(e["flat"]))
				if float(e["atk_mult"]) != 1.0:
					note.append("破守 ×%.2f" % float(e["atk_mult"]))
				if float(e["def_mult"]) != 1.0:
					note.append("减伤 ×%.2f" % float(e["def_mult"]))
				out.append("%s 命中 %s：%d%s。" % [_name(names, e["source"]), _name(names, e["target"]), int(e["amount"]),
					"（基础 %d，%s）" % [int(e["base"]), "，".join(note)] if not note.is_empty() else ""])
			"DOWN":
				out.append("%s 倒下。" % _name(names, e["actor"]))
			"BOW":
				var who3: String = _name(names, e["actor"])
				if bool(e["focus_cast"]):
					out.append("%s 凝弦：下一箭基础伤害 +6。" % who3)
				if bool(e["focus_used"]):
					out.append("%s 的凝弦已用掉。" % who3)
				if bool(e["shot_fired"]):
					out.append("%s 放箭，下一回合整弦。" % who3)
			"QI":
				if e["actor"] == "player":
					var parts: Array = ["行动 +%d" % int(e["base"])]
					if int(e["hit"]) > 0:
						parts.append("受击 +%d" % int(e["hit"]))
					if int(e["bonus"]) > 0:
						parts.append("调息 +%d" % int(e["bonus"]))
					out.append("你的气力 %d → %d（%s）。" % [int(e["from"]) - int(e["paid"]), int(e["to"]), "，".join(parts)])
			"END":
				if e["outcome"] == Rules.VICTORY:
					out.append("对手全部倒下，这一战赢了。")
				elif e["outcome"] == Rules.DEFEAT:
					out.append("你负伤退场。")
	return out
