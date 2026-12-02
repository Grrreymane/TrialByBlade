extends SceneTree
## 测试入口：godot --headless --path . -s tests/run_tests.gd
## 可在 "--" 之后给出过滤词，只跑名字里包含它的测试；
## 加 --full 再跑十二条完整路线（自动玩家，较慢）。

const SUITES := [
	"res://tests/test_rules.gd",
	"res://tests/test_ai.gd",
	"res://tests/test_run.gd",
	"res://tests/test_view.gd",
]


## 把测试运行期间引擎报出的脚本错误记下来。
## 测试函数里一旦出运行时错误（比如对空数组取下标），GDScript 只是中止那个函数、不抛异常，
## 后面的断言就悄悄不跑了。没有这个记录，这种测试会被算成“通过”。
class ErrorTap extends Logger:
	var seen: Array = []

	func _log_error(function: String, file: String, line: int, code: String, rationale: String,
			_editor_notify: bool, _error_type: int, _script_backtraces: Array) -> void:
		seen.append("%s:%d %s %s" % [file.get_file(), line, function, rationale if rationale != "" else code])


func _init() -> void:
	var tap := ErrorTap.new()
	OS.add_logger(tap)
	var filter: String = ""
	var suites: Array = SUITES.duplicate()
	for a in OS.get_cmdline_user_args():
		if a == "--full":
			suites.append("res://tests/test_full_runs.gd")
		elif not a.begins_with("--"):
			filter = a
	var ok: bool = Content.load_all()
	var kit := TestKit.new()
	var ran: int = 0
	if not ok:
		kit.failures.append("内容数据校验失败：" + ", ".join(Content.errors))
	else:
		for path in suites:
			if not ResourceLoader.exists(path):
				continue
			# 脚本有语法错误时 load 得到的东西不能实例化：记成失败继续跑，而不是卡在这里不退出
			var script = load(path)
			if script == null or not script.can_instantiate():
				kit.failures.append("%s：脚本加载失败（多半是语法错误）" % path.get_file())
				continue
			var suite = script.new()
			var names: Array = []
			for m in suite.get_method_list():
				if String(m["name"]).begins_with("test_"):
					names.append(String(m["name"]))
			names.sort()
			for n in names:
				if filter != "" and not n.contains(filter):
					continue
				kit.current = n
				var before: int = kit.failures.size()
				tap.seen.clear()
				kit.allowed_errors.clear()
				suite.call(n, kit)
				ran += 1
				for line in tap.seen:
					var expected: bool = false
					for fragment in kit.allowed_errors:
						if String(line).contains(fragment):
							expected = true
					if not expected:
						kit.failures.append("%s：运行中出错，后面的断言可能没有执行（%s）" % [n, line])
				print("  %s %s" % ["通过" if kit.failures.size() == before else "失败", n])
	print("")
	for f in kit.failures:
		print("✗ " + f)
	print("测试 %d 个，断言 %d 条，失败 %d 条" % [ran, kit.checks, kit.failures.size()])
	quit(1 if not kit.failures.is_empty() else 0)
