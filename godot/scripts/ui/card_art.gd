class_name CardArt
extends Control
## 牌面上的示意图：不读字也能看出一张牌是干什么的。
##
## 兵器和秘技：俯视、按比例画“从脚下打出去的形状”，用的是战斗里同一套颜色——
##   白色的一片 = 能走到的范围（只有普通出招和轻功有；秘技原地发动，所以没有）；
##   蓝色的形状 = 攻击范围；红点 = 一次能打中几个人；右上角的红圆 = 伤害；左上角的金点 = 气耗。
## 同一种兵器的牌用同一个比例尺，形状可以直接比大小。
## 心法：画“什么情况 → 得到什么”。

const GROUND := Color("efe5cb")
const ZONE := UIKit.INDIGO
const FOE := UIKit.CINNABAR
## 心法、凝弦、防御、歇脚这几种不按比例的图，统一在这个尺寸里画，再整体缩放到控件大小。
const DESIGN := Vector2(300, 170)

enum { NONE, BASIC, TECHNIQUE, PASSIVE, DEFEND, HEAL }

var kind: int = NONE
var data: Dictionary = {}
## 画面要容纳的最远攻击距离（米）。0 表示用这件兵器自己的最远距离。
var reach_m: float = 0.0
## 普通出招的移动距离（米）；大于 0 时画出白色的可移动范围。
var move_m: float = 0.0
## 小图标（战斗里的指令牌）：只画形状，不画数字、刻度和底色。
var compact: bool = false
var amount: int = 0
var is_bow: bool = false
## 范围和人的颜色：自己是靛蓝，对手是朱砂（和战斗里一致）。
var tint: Color = ZONE


# ---------- 构造 ----------

## 秘技、轻功或心法。
static func for_id(id: String, art_size: Vector2, p_compact: bool = false) -> CardArt:
	var a := CardArt.new()
	a.custom_minimum_size = art_size
	a.compact = p_compact
	if Content.techniques().has(id):
		a.kind = TECHNIQUE
		a.data = Content.technique(id)
		var wid: String = a.data.get("weapon", "")
		if wid != "":
			a.reach_m = weapon_reach(wid)
			a.is_bow = bool(Content.weapon(wid).get("is_bow", false))
	elif Content.passives().has(id):
		a.kind = PASSIVE
		a.data = Content.passive(id)
	return _finish(a)


## 一件兵器的普通出招：走位（白圈）加攻击范围。p_reach 用来让几件兵器共用一个比例尺。
static func for_weapon(weapon_id: String, art_size: Vector2, p_reach: float = 0.0, p_compact: bool = false) -> CardArt:
	var a := CardArt.new()
	a.custom_minimum_size = art_size
	a.compact = p_compact
	a.kind = BASIC
	a.data = Content.weapon(weapon_id)
	a.reach_m = p_reach if p_reach > 0.0 else weapon_reach(weapon_id)
	a.move_m = float(a.data["move"])
	a.is_bow = bool(a.data.get("is_bow", false))
	return _finish(a)


## 一个对手平常出招的样子（红色）。普通敌人用自己的数值，高手用兵器的数值。
static func for_enemy(enemy_id: String, art_size: Vector2, p_compact: bool = false) -> CardArt:
	var e: Dictionary = Content.enemy(enemy_id)
	var w: Dictionary = Content.weapon(e["weapon"])
	var src: Dictionary = w if e["kind"] == "master" else e
	var a := CardArt.new()
	a.custom_minimum_size = art_size
	a.compact = p_compact
	a.kind = BASIC
	a.data = {"damage": int(src["damage"]), "min_range": float(src["min_range"]), "max_range": float(src["max_range"]),
		"angle": float(src["angle"]), "max_targets": 1}
	a.reach_m = float(src["max_range"])
	a.move_m = float(e["move"])
	a.is_bow = bool(w.get("is_bow", false))
	a.tint = FOE
	return _finish(a)


static func for_defend(art_size: Vector2, p_compact: bool = false) -> CardArt:
	var a := CardArt.new()
	a.custom_minimum_size = art_size
	a.compact = p_compact
	a.kind = DEFEND
	return _finish(a)


static func for_heal(p_amount: int, art_size: Vector2) -> CardArt:
	var a := CardArt.new()
	a.custom_minimum_size = art_size
	a.kind = HEAL
	a.amount = p_amount
	return _finish(a)


static func _finish(a: CardArt) -> CardArt:
	a.mouse_filter = Control.MOUSE_FILTER_IGNORE
	a.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	a.clip_contents = true
	return a


## 这件兵器的普攻和全部秘技里，打得最远的距离。同兵器的牌都按它定比例。
static func weapon_reach(weapon_id: String) -> float:
	var r: float = float(Content.weapon(weapon_id)["max_range"])
	for tid in Content.weapon_technique_ids(weapon_id):
		var atk = Content.technique(tid).get("attack")
		if atk is Dictionary:
			r = maxf(r, float(atk["max_range"]))
	return r


## 所有兵器里打得最远的距离：几件兵器并排比较时用。
static func longest_reach() -> float:
	var r: float = 0.0
	for wid in Content.weapon_ids():
		r = maxf(r, weapon_reach(wid))
	return r


func _ready() -> void:
	resized.connect(queue_redraw)


# ---------- 绘制 ----------

func _draw() -> void:
	if not compact:
		var bg := StyleBoxFlat.new()
		bg.bg_color = GROUND
		bg.border_color = Color(UIKit.INK, 0.35)
		bg.set_border_width_all(1)
		bg.set_corner_radius_all(4)
		draw_style_box(bg, Rect2(Vector2.ZERO, size))
	match kind:
		BASIC:
			_draw_attack(data, move_m, {})
			_draw_corner_marks(0, int(data["damage"]), is_bow)
		TECHNIQUE:
			var atk = data.get("attack")
			if atk is Dictionary:
				# 背后那圈细灰线是这件兵器平常出招的范围，方便看出这一招“比平常多了什么”
				var usual: Dictionary = Content.weapon(data["weapon"]) if data.get("weapon", "") != "" else {}
				_draw_attack(atk, 0.0, usual)
				if data.get("effect", "") == "GUARD" and not compact:
					_shield(Vector2(30, size.y - 32), 14.0, UIKit.GOLD)
					_text(Vector2(70, size.y - 25), "-%d%%" % int(round((1.0 - float(data["damage_taken_mult"])) * 100.0)), 17, UIKit.GOLD, true)
				_draw_corner_marks(int(data["cost"]), int(atk["damage"]), "BOW_SHOT" in data.get("tags", []))
			elif float(data.get("move_max", 0.0)) > 0.0:
				_draw_dash(float(data["move_max"]))
				_draw_corner_marks(int(data["cost"]), 0, false)
			elif compact:
				# 小图标：一个蓄着力的人，一支箭
				var fc := Vector2(size.x * 0.3, size.y * 0.5)
				draw_arc(fc, 8.0, 0.0, TAU, 28, UIKit.GOLD, 2.0, true)
				_figure(fc, 3.6)
				_arrow(fc + Vector2(13, 0), Vector2(size.x * 0.84, size.y * 0.5), UIKit.GOLD, 2.5)
			else:
				_in_design(_draw_focus)
				_draw_corner_marks(int(data["cost"]), 0, false)
		PASSIVE:
			if compact:
				_draw_passive_small()
			else:
				_in_design(_draw_passive)
		DEFEND:
			if compact:
				var dc := Vector2(size.x * 0.5, size.y - 8.0)
				_figure(dc, 3.6)
				_shield(dc + Vector2(0, -size.y * 0.5 + 2.0), minf(13.0, size.y * 0.3), UIKit.GOLD)
			else:
				_in_design(_draw_defend)
		HEAL:
			_in_design(_draw_heal)


## 在 DESIGN 尺寸的坐标里画，整体缩放、居中到控件上。
func _in_design(painter: Callable) -> void:
	var k: float = minf(size.x / DESIGN.x, size.y / DESIGN.y)
	draw_set_transform((size - DESIGN * k) * 0.5, 0.0, Vector2(k, k))
	painter.call()
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)


## 攻击范围（按比例）。move > 0 时连白色的可移动范围一起画；usual 非空时在背后描出平常出招的范围。
func _draw_attack(profile: Dictionary, move: float, usual: Dictionary) -> void:
	var pad: float = 3.0 if compact else 12.0
	var r0m: float = float(profile["min_range"])
	var r1m: float = float(profile["max_range"])
	var deg: float = float(profile["angle"])
	# 小图标只求认得出形状，按自己的大小撑满；牌面图按兵器的最远距离定比例，互相可比
	var reach: float = r1m if compact else maxf(reach_m, r1m)
	var up: float = maxf(reach, move)
	var down: float = maxf(move, 0.3 if compact else 0.5)
	var half_w: float = maxf(r1m * sin(minf(deg_to_rad(deg) * 0.5, PI * 0.5)), move) if compact else maxf(reach * 0.78, move)
	var ppm: float = minf((size.y - pad * 2.0) / (up + down), (size.x - pad * 2.0) / (2.0 * maxf(half_w, 0.4)))
	var c := Vector2(size.x * 0.5, pad + up * ppm)
	if not compact:
		var step: float = 1.0 if reach <= 5.0 else 2.0
		var m: float = step
		while m <= reach + 0.01:
			draw_arc(c, m * ppm, 0.0, TAU, 64, Color(UIKit.INK, 0.09), 1.0, true)
			m += step
	if move > 0.0:
		draw_circle(c, move * ppm, Color(1, 1, 1, 0.55 if not compact else 0.8))
		draw_arc(c, move * ppm, 0.0, TAU, 64, Color(1, 1, 1, 0.95), 2.0, true)
		draw_arc(c, move * ppm + 1.5, 0.0, TAU, 64, Color(UIKit.INK_SOFT, 0.45), 1.0, true)
	if not usual.is_empty() and not compact:
		var ghost: PackedVector2Array = _sector(c, float(usual["min_range"]) * ppm, float(usual["max_range"]) * ppm, float(usual["angle"]))
		ghost.append(ghost[0])
		draw_polyline(ghost, Color(UIKit.INK, 0.28), 1.0, true)
	var pts: PackedVector2Array = _sector(c, r0m * ppm, r1m * ppm, deg)
	draw_colored_polygon(pts, Color(tint, 0.30 if not compact else 0.4))
	pts.append(pts[0])
	draw_polyline(pts, tint, 2.0, true)
	var fig: float = 3.2 if compact else clampf(Content.actor_radius() * ppm * 1.25, 3.5, 13.0)
	if not compact:
		# 范围里的点 = 一次能打中几个人。对手的图上，被打的是你，所以点是蓝的。
		for p in _foe_spots(r0m, r1m, deg, int(profile["max_targets"])):
			var at: Vector2 = c + Vector2(sin(p.x), -cos(p.x)) * p.y * ppm
			var fr: float = clampf(fig * 0.9, 4.0, 10.0)
			draw_circle(at, fr + 1.5, Color(1, 1, 1, 0.9))
			draw_circle(at, fr, FOE if tint == ZONE else ZONE)
	_figure(c, fig)


## 一次能打中几个人：返回若干个 (角度, 距离米)，画成范围里的红点。
func _foe_spots(r0: float, r1: float, deg: float, max_targets: int) -> Array:
	var half: float = deg_to_rad(deg) * 0.5
	var inner: float = maxf(r0, 0.55)
	var far: float = lerpf(inner, r1, 0.74)
	if max_targets == 1:
		return [Vector2(0.0, far)]
	if max_targets == 2:
		return [Vector2(-half * 0.5, far), Vector2(half * 0.5, far)]
	if deg < 25.0:
		# 很窄的一条线：三个人排成一串
		return [Vector2(0.0, lerpf(inner, r1, 0.3)), Vector2(0.0, lerpf(inner, r1, 0.62)), Vector2(0.0, lerpf(inner, r1, 0.92))]
	return [Vector2(-half * 0.62, far), Vector2(0.0, lerpf(inner, r1, 0.5)), Vector2(half * 0.62, far)]


## 轻功：只移动。白色的范围、一条虚线和落点。
func _draw_dash(move: float) -> void:
	var pad: float = 3.0 if compact else 12.0
	var ppm: float = minf((size.y - pad * 2.0) / (move * 2.0), (size.x - pad * 2.0) / (move * 2.0))
	var c := size * 0.5
	draw_circle(c, move * ppm, Color(1, 1, 1, 0.55 if not compact else 0.8))
	draw_arc(c, move * ppm, 0.0, TAU, 64, Color(1, 1, 1, 0.95), 2.0, true)
	draw_arc(c, move * ppm + 1.5, 0.0, TAU, 64, Color(UIKit.INK_SOFT, 0.45), 1.0, true)
	var fig: float = 3.2 if compact else clampf(Content.actor_radius() * ppm * 1.25, 3.5, 12.0)
	var to: Vector2 = c + Vector2(0.62, -0.62) * move * ppm * 0.92
	_dashed(c, to, ZONE, 2.0)
	draw_arc(to, fig, 0.0, TAU, 32, ZONE, 2.0, true)
	_figure(c, fig)


## 凝弦：不出手，下一箭更重。
func _draw_focus() -> void:
	var c := Vector2(70, 92)
	draw_arc(c, 19.0, 0.0, TAU, 40, Color(UIKit.GOLD, 0.9), 2.5, true)
	draw_arc(c, 27.0, 0.0, TAU, 40, Color(UIKit.GOLD, 0.45), 2.5, true)
	_figure(c, 12.0)
	_arrow(Vector2(108, 92), Vector2(244, 92), UIKit.GOLD, 4.0)
	_text(Vector2(172, 74), "+%d" % int(Content.config()["combat"]["bow_focus_bonus"]), 28, UIKit.GOLD, true)


func _draw_defend() -> void:
	var c := Vector2(150, 112)
	_figure(c, 12.0)
	_shield(c + Vector2(0, -46), 20.0, UIKit.GOLD)
	_text(Vector2(150, 160), "-%d%%" % int(round((1.0 - float(Content.config()["combat"]["defend_damage_mult"])) * 100.0)), 20, UIKit.GOLD, true)


func _draw_heal() -> void:
	var c := Vector2(100, 85)
	var s: float = 34.0
	draw_rect(Rect2(c - Vector2(s * 0.3, s), Vector2(s * 0.6, s * 2.0)), UIKit.JADE)
	draw_rect(Rect2(c - Vector2(s, s * 0.3), Vector2(s * 2.0, s * 0.6)), UIKit.JADE)
	_text(Vector2(205, 98), "+%d" % amount, 36, UIKit.JADE, true)


## 心法：左边是条件，右边是得到什么。
func _draw_passive() -> void:
	var fig: float = 11.0
	var gain := Vector2(250, 85)
	match data.get("type", ""):
		"ROAM":
			# 走了一段再出手
			var from := Vector2(50, 128)
			var to := Vector2(110, 82)
			draw_arc(from, fig, 0.0, TAU, 32, Color(ZONE, 0.6), 2.0, true)
			_dashed(from, to, ZONE, 2.0)
			_fan(to, 50.0, 80.0, 20.0)
			_figure(to, fig)
			_text(Vector2(84, 160), "%s 米以上" % UIKit._num(data["min_move"]), 13, UIKit.INK_SOFT, false)
			_arrow(Vector2(176, 85), Vector2(206, 85), UIKit.INK_SOFT, 2.5)
			_roundel(gain, "+%d" % int(data["bonus"]))
		"STILL":
			# 不走，原地出手
			var at := Vector2(76, 112)
			var away := Vector2(142, 138)
			_fan(at, 54.0, 80.0, 0.0)
			_dashed(at, away, Color(UIKit.INK_FAINT, 0.9), 2.0)
			draw_arc(away, fig, 0.0, TAU, 32, Color(UIKit.INK_FAINT, 0.9), 2.0, true)
			var x: Vector2 = (at + away) * 0.5 + Vector2(4, 2)
			draw_line(x + Vector2(-9, -9), x + Vector2(9, 9), UIKit.CINNABAR, 3.0, true)
			draw_line(x + Vector2(-9, 9), x + Vector2(9, -9), UIKit.CINNABAR, 3.0, true)
			_figure(at, fig)
			_arrow(Vector2(176, 85), Vector2(206, 85), UIKit.INK_SOFT, 2.5)
			_roundel(gain, "+%d" % int(data["bonus"]))
		"STORE":
			# 上一回合防御，这一回合出手
			var a := Vector2(46, 116)
			_figure(a, fig)
			_shield(a + Vector2(0, -40), 16.0, UIKit.GOLD)
			_arrow(Vector2(72, 104), Vector2(98, 104), UIKit.INK_SOFT, 2.5)
			var b := Vector2(138, 120)
			_fan(b, 50.0, 80.0, 0.0)
			_figure(b, fig)
			_arrow(Vector2(182, 85), Vector2(208, 85), UIKit.INK_SOFT, 2.5)
			_roundel(Vector2(254, 85), "+%d" % int(data["bonus"]))
		"BREATH":
			# 气力见底时多回一点
			for i in 4:
				draw_arc(Vector2(40.0 + i * 27.0, 85), 9.0, 0.0, TAU, 28, UIKit.GOLD, 2.0, true)
			_arrow(Vector2(148, 85), Vector2(178, 85), UIKit.INK_SOFT, 2.5)
			draw_circle(Vector2(208, 85), 12.0, UIKit.GOLD)
			_text(Vector2(250, 95), "+%d" % int(data["bonus"]), 28, UIKit.GOLD, true)
		"BREAK":
			# 打在防御的人身上更疼
			var me := Vector2(48, 124)
			var foe := Vector2(120, 78)
			_fan(me, 96.0, 50.0, 57.0)
			_figure(me, fig)
			draw_circle(foe, fig + 1.5, Color(1, 1, 1, 0.9))
			draw_circle(foe, fig, FOE)
			var sh := Vector2(96, 96)
			_shield(sh, 14.0, UIKit.GOLD)
			draw_line(sh + Vector2(-15, 15), sh + Vector2(15, -15), UIKit.CINNABAR, 3.0, true)
			_arrow(Vector2(170, 85), Vector2(196, 85), UIKit.INK_SOFT, 2.5)
			_roundel(Vector2(248, 85), "×%s" % str(data["mult"]), 32.0, 20)
		"GUARD":
			# 体力见底时少挨一点
			var bar := Rect2(28, 76, 112, 16)
			draw_rect(bar, Color(UIKit.INK, 0.16))
			var frac: float = float(data["hp_threshold"]) / float(Content.config()["player"]["max_hp"])
			draw_rect(Rect2(bar.position, Vector2(bar.size.x * frac, bar.size.y)), UIKit.CINNABAR)
			draw_rect(bar, UIKit.INK, false, 1.5)
			_text(Vector2(bar.position.x + bar.size.x * frac, bar.end.y + 22.0), "%d" % int(data["hp_threshold"]), 16, UIKit.CINNABAR_DARK, true)
			_arrow(Vector2(158, 85), Vector2(186, 85), UIKit.INK_SOFT, 2.5)
			_shield(Vector2(218, 84), 21.0, UIKit.GOLD)
			_text(Vector2(266, 93), "-%d%%" % int(round((1.0 - float(data["mult"])) * 100.0)), 20, UIKit.GOLD, true)


## 心法的小图标：只画最能认出它的那一样东西。
func _draw_passive_small() -> void:
	var w: float = size.x
	var h: float = size.y
	var m := Vector2(w * 0.5, h * 0.5)
	match data.get("type", ""):
		"ROAM":
			var from: Vector2 = m + Vector2(-22, 12)
			var to: Vector2 = m + Vector2(14, -8)
			draw_arc(from, 4.0, 0.0, TAU, 20, Color(ZONE, 0.7), 1.5, true)
			_dashed(from, to, ZONE, 1.5)
			_figure(to, 4.5)
		"STILL":
			_fan(m + Vector2(0, 12), 22.0, 80.0, 0.0)
			_figure(m + Vector2(0, 12), 4.5)
			draw_line(m + Vector2(-13, 19), m + Vector2(13, 19), UIKit.INK, 2.5, true)
		"STORE":
			_shield(m + Vector2(-20, 0), 9.0, UIKit.GOLD)
			_arrow(m + Vector2(-7, 0), m + Vector2(7, 0), UIKit.INK_SOFT, 1.8)
			_fan(m + Vector2(22, 10), 20.0, 80.0, 0.0)
			_figure(m + Vector2(22, 10), 4.0)
		"BREATH":
			draw_arc(m + Vector2(-18, 0), 7.0, 0.0, TAU, 24, UIKit.GOLD, 2.0, true)
			_arrow(m + Vector2(-6, 0), m + Vector2(8, 0), UIKit.INK_SOFT, 1.8)
			draw_circle(m + Vector2(20, 0), 8.0, UIKit.GOLD)
		"BREAK":
			_shield(m, 12.0, UIKit.GOLD)
			draw_line(m + Vector2(-14, 14), m + Vector2(14, -14), UIKit.CINNABAR, 3.0, true)
		"GUARD":
			var bar := Rect2(m.x - 30, m.y - 4, 26, 8)
			draw_rect(bar, Color(UIKit.INK, 0.16))
			draw_rect(Rect2(bar.position, Vector2(9, 8)), UIKit.CINNABAR)
			draw_rect(bar, UIKit.INK, false, 1.0)
			_shield(m + Vector2(16, 0), 11.0, UIKit.GOLD)


## 左上角的气耗（金点）、右上角的伤害（红圆）、右下角的“整弦”。小图标不画。
func _draw_corner_marks(cost: int, damage: int, bow_shot: bool) -> void:
	if compact:
		return
	for i in cost:
		draw_circle(Vector2(18.0 + i * 16.0, 18.0), 6.0, UIKit.GOLD)
		draw_arc(Vector2(18.0 + i * 16.0, 18.0), 6.0, 0.0, TAU, 24, Color(UIKit.INK, 0.5), 1.0, true)
	if damage > 0:
		_roundel(Vector2(size.x - 28.0, 28.0), str(damage), 19.0, 20)
	if bow_shot:
		var font: Font = UIKit.bold_font
		var label: String = "整弦"
		var ts: Vector2 = font.get_string_size(label, HORIZONTAL_ALIGNMENT_LEFT, -1, 13)
		var box := Rect2(size.x - ts.x - 20.0, size.y - 28.0, ts.x + 12.0, 20.0)
		draw_rect(box, UIKit.CINNABAR)
		draw_string(font, Vector2(box.position.x + 6.0, box.position.y + 15.0), label, HORIZONTAL_ALIGNMENT_LEFT, -1, 13, UIKit.PAPER_LIGHT)


# ---------- 小零件 ----------

## 扇形（或扇环）的一圈边界点。朝上；angle 是整个张角。
func _sector(c: Vector2, r0: float, r1: float, deg: float) -> PackedVector2Array:
	var pts := PackedVector2Array()
	var half: float = deg_to_rad(minf(deg, 359.0)) * 0.5
	var n: int = maxi(6, int(deg / 5.0))
	for i in n + 1:
		var a: float = -half + 2.0 * half * float(i) / float(n)
		pts.append(c + Vector2(sin(a), -cos(a)) * r1)
	if r0 < 1.0:
		pts.append(c)
	else:
		for i in range(n, -1, -1):
			var a2: float = -half + 2.0 * half * float(i) / float(n)
			pts.append(c + Vector2(sin(a2), -cos(a2)) * r0)
	return pts


## 心法图里用的小扇形：不按比例，只表示“出手”。turn 是朝向（度，0 朝上，顺时针为正）。
func _fan(c: Vector2, radius: float, deg: float, turn: float) -> void:
	var pts := PackedVector2Array()
	var half: float = deg_to_rad(deg) * 0.5
	var base: float = deg_to_rad(turn)
	for i in 13:
		var a: float = base - half + 2.0 * half * float(i) / 12.0
		pts.append(c + Vector2(sin(a), -cos(a)) * radius)
	pts.append(c)
	draw_colored_polygon(pts, Color(ZONE, 0.30))
	pts.append(pts[0])
	draw_polyline(pts, ZONE, 2.0, true)


## 出手的人：一个圆，上方的小白点表示朝向。
func _figure(c: Vector2, r: float) -> void:
	draw_circle(c, r + 1.5, Color(1, 1, 1, 0.9))
	draw_circle(c, r, tint)
	draw_circle(c + Vector2(0, -r * 0.45), r * 0.28, Color(1, 1, 1, 0.9))


func _shield(c: Vector2, s: float, color: Color) -> void:
	var pts := PackedVector2Array([
		c + Vector2(-s, -s * 0.8), c + Vector2(0, -s * 1.05), c + Vector2(s, -s * 0.8),
		c + Vector2(s, s * 0.15), c + Vector2(0, s * 1.15), c + Vector2(-s, s * 0.15),
	])
	draw_colored_polygon(pts, Color(color, 0.85))
	pts.append(pts[0])
	draw_polyline(pts, Color(UIKit.INK, 0.75), 1.5, true)


func _arrow(a: Vector2, b: Vector2, color: Color, width: float) -> void:
	var dir: Vector2 = (b - a).normalized()
	var side := Vector2(-dir.y, dir.x)
	var head: float = width * 3.2
	draw_line(a, b - dir * head * 0.6, color, width, true)
	draw_colored_polygon(PackedVector2Array([b, b - dir * head + side * head * 0.6, b - dir * head - side * head * 0.6]), color)


func _dashed(a: Vector2, b: Vector2, color: Color, width: float) -> void:
	var total: float = a.distance_to(b)
	var dir: Vector2 = (b - a).normalized()
	var at: float = 0.0
	while at < total:
		draw_line(a + dir * at, a + dir * minf(total, at + 7.0), color, width, true)
		at += 12.0


## 红底白字的圆：伤害，或者伤害的加成。
func _roundel(c: Vector2, text: String, radius: float = 26.0, font_size: int = 24) -> void:
	draw_circle(c, radius, UIKit.CINNABAR)
	draw_arc(c, radius, 0.0, TAU, 40, UIKit.CINNABAR_DARK, 1.5, true)
	_text(c + Vector2(0, font_size * 0.36), text, font_size, UIKit.PAPER_LIGHT, true)


## 以 pos 为基线中点画一行字。
func _text(pos: Vector2, text: String, font_size: int, color: Color, bold: bool) -> void:
	var font: Font = UIKit.bold_font if bold else get_theme_default_font()
	var ts: Vector2 = font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size)
	draw_string(font, pos - Vector2(ts.x * 0.5, 0), text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, color)
