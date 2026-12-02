extends RefCounted
## 表现层里带计算的部分：不需要渲染就能核对的几何。


## 白色的可移动范围：离边缘远时是整圆。
func test_reach_outline_full_circle_when_far_from_edge(t: TestKit) -> void:
	var pts: Array = ArenaView.reach_outline([0.0, 0.0], 2.4, 6.0, 0.25)
	t.eq(pts.size(), 120, "默认 120 个边界点")
	for q in pts:
		t.near(Geom.dist(q, [0.0, 0.0]), 2.4, "离边缘远时每个方向都能走满", 1e-6)


## 贴着边缘时，外面的部分被截掉，里面的部分不受影响。
func test_reach_outline_clipped_by_arena_edge(t: TestKit) -> void:
	var start: Array = [0.0, -5.0]
	var pts: Array = ArenaView.reach_outline(start, 2.4, 6.0, 0.25)
	var clipped: int = 0
	var full: int = 0
	for q in pts:
		t.ok(Geom.dist(q, start) <= 2.4 + 1e-6, "不超过移动上限")
		t.ok(Geom.length(q) <= 5.75 + 1e-6, "不超出圆心能到的范围（6 - 0.25）")
		t.ok(Geom.inside_arena(q, 6.0, 0.25), "和规则层的场地判定一致")
		if Geom.dist(q, start) < 2.4 - 1e-4:
			clipped += 1
			t.near(Geom.length(q), 5.75, "被截掉的方向正好落在边缘上", 1e-6)
		else:
			full += 1
	t.ok(clipped > 0, "朝场外的方向被截短")
	t.ok(full > 0, "朝场内的方向仍能走满")


## 正好站在边缘上：朝外一步都走不了，朝圆心能走满。
func test_reach_outline_start_on_edge(t: TestKit) -> void:
	var start: Array = [5.75, 0.0]
	var pts: Array = ArenaView.reach_outline(start, 2.4, 6.0, 0.25, 360)
	t.near(Geom.dist(pts[0], start), 0.0, "正朝场外：0 米", 1e-6)
	t.near(Geom.dist(pts[180], start), 2.4, "正朝圆心：走满", 1e-6)
	for q in pts:
		t.ok(Geom.length(q) <= 5.75 + 1e-6, "任何方向都不出界")


## 没有边界的场地（半径 <= 0）：整圆，不截。
func test_reach_outline_without_boundary(t: TestKit) -> void:
	for q in ArenaView.reach_outline([9.0, 9.0], 3.0, 0.0, 0.25, 36):
		t.near(Geom.dist(q, [9.0, 9.0]), 3.0, "无边界时每个方向都走满", 1e-6)
