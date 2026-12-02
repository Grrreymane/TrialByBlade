class_name Backdrop
extends Control
## 菜单背景：纸色底，加一枚淡墨的扇环（游戏里攻击范围的形状）。

var dim: bool = false


func _ready() -> void:
	UIKit.full_rect(self)
	mouse_filter = Control.MOUSE_FILTER_STOP if dim else Control.MOUSE_FILTER_IGNORE


func _draw() -> void:
	var s: Vector2 = size
	if dim:
		draw_rect(Rect2(Vector2.ZERO, s), Color(UIKit.INK, 0.45))
		return
	draw_rect(Rect2(Vector2.ZERO, s), UIKit.PAPER)
	var c := Vector2(s.x * 0.84, s.y * 0.82)
	var r: float = s.y * 0.62
	draw_arc(c, r, 0.0, TAU, 96, Color(UIKit.INK, 0.07), 3.0, true)
	draw_arc(c, r * 0.36, 0.0, TAU, 64, Color(UIKit.INK, 0.05), 2.0, true)
	var pts := PackedVector2Array()
	var a0: float = deg_to_rad(-158.0)
	var a1: float = deg_to_rad(-112.0)
	for i in 25:
		var a: float = lerpf(a0, a1, i / 24.0)
		pts.append(c + Vector2(cos(a), sin(a)) * r * 0.36)
	for i in 25:
		var a: float = lerpf(a1, a0, i / 24.0)
		pts.append(c + Vector2(cos(a), sin(a)) * r)
	draw_colored_polygon(pts, Color(UIKit.CINNABAR, 0.08))
	draw_rect(Rect2(0, 0, s.x, 6), UIKit.INK)
	draw_rect(Rect2(0, s.y - 6, s.x, 6), UIKit.INK)
