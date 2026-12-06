# 论剑 · Trial by Blade

**在线试玩：https://grrreymane.github.io/TrialByBlade/**

武侠背景的单人战术肉鸽，战斗参照《太阁立志传 5》的个人战：每回合只做一件事——走位出招、原地放秘技、用轻功换位置、或者防御；敌我同时行动，全部站定后一起结算。

![战斗画面](docs/img/in-game.jpg)

| 看对手 | 对手的打法 |
|---|---|
| ![看对手](docs/img/look-at-foe.jpg) | ![对手的打法](docs/img/tiers.jpg) |
| **路线图** | **技能图鉴** |
| ![路线图](docs/img/route-map.jpg) | ![技能图鉴](docs/img/codex.jpg) |

## 怎么玩

- 一回合四选一：**出招**（走到落点再出手）、**秘技**（原地发动，耗气）、**轻功**（只换位置）、**防御**（伤害减半，多回气）。
- 选牌 → 点落点 → 点朝向，最后一下就是执行。右键 / Esc 退回。手机上点和拖。
- **秘技先手**：要打人、要上状态的秘技按对方回合开始时的位置结算，走开躲不掉。普通出招要预判。
- **看破**：普通出招打中在躲的（往旁边闪、往后退）、背对你的、正在运功的对手，伤害 ×1.5。对手打你也一样。
- 对手这一回合的打算看不到。光标停在对手身上（手机上长按）看它的情报；实线圈是它最多走到哪，虚线圈是它最远够得着哪。
- 对手名字旁的小印是它的打法：直追、抢位、读招。带“偶尔 / 时常 / 多半”的，只有那么多回合这样走。
- 开局不带秘技，沿路线图一路挑。学过的秘技再挑一次就升一重，研习节点也能升；第三重两条路选一条。
- 快捷键：A 出招，1–3 秘技，4 轻功，F 防御，Tab 换目标，空格快进。

## 怎么跑

```
npm install
node tools/build.mjs            # 打包到 dist/
node tools/build.mjs --dev      # 另外生成 lab.html、dev.html
node tests/run.mjs              # 测试
node tests/routes.mjs 1 2 smart # 自动玩家走整局，量难度
node tests/duel.mjs 18          # 单挑台：自动玩家对三位掌门
node tools/drive.mjs tour       # 无头浏览器点一遍（full 打完整一局，peek 检查看对手）
node tools/smoke.mjs            # 正式包冒烟
python3 tools/build_fonts.py    # 界面加了新字要重新裁剪字体
```

浏览器脚本要 Playwright 和 Chrome（路径见 `tools/shot.mjs` 开头）。推到 `main` 会自动跑测试、打包、发到 GitHub Pages。

## 目录

- `data/` 全部数值和内容。
- `src/core`、`src/ai`、`src/run` 规则、对手 AI、一局的流程。
- `src/view` 人物、动作、场景、镜头；`src/ui` 页面和战斗界面；`src/audio` 音效。
- `tests/` 测试和自动玩家；`tools/` 打包、截图、字体；`tools/beast/` 兽人造型的生成脚本。
- `docs/` 设计文档、总览、决定记录、原作调研。

## 第三方

- 字体：霞鹜文楷、马善政楷书（子集），SIL OFL 1.1，见 [`assets/fonts/`](assets/fonts/)。
- [three.js](https://threejs.org/)、[esbuild](https://esbuild.github.io/)（MIT）。
- 玩法参照光荣《太阁立志传 5 DX》的个人战。爱好者作品，和光荣特库摩无关，没有使用原作素材。
- `assets/design/` 的角色设计稿由仓库主人用 GPT 生成。
