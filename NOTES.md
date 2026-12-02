
## 进度

- [x] 规则、内容、AI、流程搬完（src/core、src/ai、src/run）。tests/godot_parity.test.mjs：
      36 整局逐回合重放 + 几何随机用例 + 3000 随机场景，共 84128 条断言，全部和 Godot v0.2.0 一致。
      做过变异检查：把伤害取整改成向下取整、把四舍五入换成 Math.round，测试都会报错。
      对照数据由 ../wumingliu/tests/dump_traces.gd 和 dump_fuzz.gd 生成（改了规则或数据要重新生成）。
- [x] 打磨玩法第 1 步（2026-12-01）：对手这一回合的打算不再显示，界面层也拿不到；换成悬停 / 长按看对手的情报和“走得到哪、够得着哪”。
      规则、数值、敌人 AI 没动。做法和验证见 docs/DECISIONS.md“打磨玩法 · 第 1 步”。
- [x] 第 2 步（2026-12-01）：对手的打法分三档（直追 / 抢位 / 读招，src/ai/mind.js）、攻防档位进了规则；规则 0.3.0、内容 0.4.0。
      和 Godot 0.2.0 的对照改读 tests/fixtures/data_v020/。见 docs/DECISIONS.md“打磨玩法 · 第 2 步”。
- [x] 难度曲线和技能图鉴（2026-12-02 下午）：抢位 / 读招分成数（behavior.sharp），两个老练的小兵，遭遇分前中后三段，
      起手战给秘技二选一，问艺掌门七成抢位、决战掌门收了一截；src/ui/codex.js 技能图鉴。内容 0.6.0。见 docs/DECISIONS.md“难度曲线和技能图鉴”。
- [ ] 第 3 步：第一批辅助秘技（照原作的秘技札做，图鉴里标出处）。第 4 步：强敌也用辅助秘技、调平衡（弓在自动玩家手里很弱）。调研见 docs/RESEARCH-original-duel.md。
- [x] 路线图（2026-12-02）：一局是一张按种子生成的九层图，沿着线选节点（战斗 / 强敌 / 歇脚 / 商铺 / 研习 / 掌门）。
      src/run/route_map.js、src/ui/map_page.js、data/route.json 的 map；内容 0.5.0。旧的六站流程只留给对照测试。
      见 docs/DECISIONS.md“路线图”。不偷看的自动玩家一局都走不完，卡在两位掌门（尤其决战）——留到调平衡。
