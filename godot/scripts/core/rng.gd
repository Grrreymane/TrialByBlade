class_name Rng
extends RefCounted
## 可存档的确定性随机流（Park–Miller）。状态是一个整数，随存档保存。
## 每条流独立：奖励用 reward 流，AI 预留 ai 流（切片内的 AI 不用随机）。

const M := 2147483647
const A := 48271


static func seed_state(run_seed: int, stream: int) -> int:
	var s: int = posmod(run_seed * 2654435761 + stream * 104729 + 12345, M - 1) + 1
	# 先空转几步，让相邻种子的首个输出拉开
	for i in 4:
		s = (s * A) % M
	return s


## 返回 [0..M-1) 的整数和新状态：[value, new_state]。
static func next(state: int) -> Array:
	var s: int = (int(state) * A) % M
	return [s - 1, s]


## 等权、无放回地从 ids 里抽 count 个。ids 会先按内容 ID 排序。
## 返回 {picked: [...], state: new_state}。
static func pick(ids: Array, count: int, state: int) -> Dictionary:
	var pool: Array = ids.duplicate()
	pool.sort()
	var picked: Array = []
	var s: int = int(state)
	while picked.size() < count and not pool.is_empty():
		var r: Array = next(s)
		s = r[1]
		var i: int = int(r[0]) % pool.size()
		picked.append(pool[i])
		pool.remove_at(i)
	return {"picked": picked, "state": s}
