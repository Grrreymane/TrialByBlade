# 项目总览

浏览器游戏，Three.js 画 3D，界面是 HTML/CSS，esbuild 打包。没有后端，进度存在玩家自己的浏览器里。

- 试玩：<https://grrreymane.github.io/TrialByBlade/>（推到 `main` 自动更新）
- 玩法：[GDD.md](GDD.md)

## 代码怎么分

| 目录 | 管什么 | 碰不碰画面 |
|---|---|---|
| `src/game/` | 全部规则和数值。纯数据进、纯数据出 | 不碰，Node 里直接跑 |
| `src/view/` | 3D：台子、场地、人、特效、演出 | |
| `src/ui/` | 界面：战斗里的 HUD、各个页面、图标、样式 | |
| `src/audio/` | 合成器、音效、配乐 | |
| `src/app/` | 把上面几样串起来：首页到结局的流程、接手指、存档、教学、自动换画质 | |
| `tests/` | 规则测试、自动玩家、量难度 | |
| `tools/` | 打包、裁字体、浏览器检查；`tools/sculpt/` 是捏人的脚本 | |

### 一笔是怎么走的

`app/fight.js` 接手指 → `game/battle.js` 的 `begin` / `step` / `finish` 算出新局面和一串事件 → `view/battle_view.js` 把事件一件件演出来 → `enemyPhase` 算敌人 → 再演。
预览和真打是同一个函数，所以预览一定准。演完会对一遍账（`settle`），画面上的人和局面不一致时以局面为准。

随机数都有种子，状态就存在局面里：同一个种子每次一样，悔棋、存档、每日论剑都靠它。

### 主要文件

| 文件 | |
|---|---|
| `game/battle.js` | 战斗规则和常数（几个震一圈、绝学要几个、头目破一次高几倍、识破翻几倍、几回合力竭）。`power` 是起手的功力，`edgeOn` 是这一下按多少功力算 |
| `game/foes.js` `heroes.js` `arts.js` `plans.js` | 敌人、主角和两式绝学、心法（得什么、失什么、凑三凑五）、每一场怎么摆（按多少修为配、分四档、人数、发怒、场面、赏格、对头、掌门、入门和重天） |
| `game/run.js` | 一局：出师、路线图、修为怎么涨、对头几时来、奖励、商铺、客栈、奇遇 |
| `game/meta.js` | 局外：名望、江湖谱、信物。只换机制，不卖数值 |
| `game/search.js` | 把能画的笔都试一遍：掌门猜你、教学示范、自动玩家都用它 |
| `view/stage.js` `post.js` | 渲染器、镜头（平时、开场飞入、特写、收场）、三档画质、后期（泛光、调色、水墨定格、震波、拉线、环境光遮蔽） |
| `view/mat.js` `bake.js` | 材质：石木布铁各有各的反光和纹理。纹理开场时在显卡上现画，不用下载 |
| `view/sky.js` | 天：渐变、日月、云、星；同一片天也当四周照过来的光 |
| `view/ground.js` | 石板地（泰森多边形）和标格子的那一层 |
| `view/scenes.js` `props.js` `trees.js` `vista.js` | 三个场地：光和天、摆设、草木、远景（大殿、远山、云海、光柱、火） |
| `view/fx.js` `brush.js` `trail.js` | 特效：刀光、斩痕、朱痕、烟火、雷、地上的印子；画出来的那一笔 |
| `view/cast.js` | 谁长什么样：用哪个身子、多大、换什么色、拿什么兵器 |
| `view/cast/` `body.js` | 捏好的人和兵器（`cast.bin` 是形状，`cast.json` 是关节和颜色）；读出来，配上材质和明暗 |
| `view/figure.js` `poses.js` `animator.js` | 骨架、姿势、动作 |
| `view/clay.js` | 不是人的小东西：火药坛、草人、旗子、地上捡的 |
| `ui/snap.js` | 图鉴和路线图上的头像，现场拍 |
| `view/vignette.js` | 首页、客栈、商铺、奇遇的小场面 |

## 加东西

- **加一个心法**：`arts.js` 加一行（字不能重），只写得什么；失什么跟着门派走。效果用现成的 `mods`；要新效果就在 `battle.js` 的 `power` / `edgeOn` / `cut` / `finish` 里认它，再到 `tests/run.mjs` 加一条。
- **加一件信物**：`meta.js` 的 `RELICS` 写得失，`LEDGER` 写几点名望。
- **加一个奇遇**：`run.js` 的 `EVENTS` 加一项，两个选项都要写 `gain` 和 `cost`；`vignette.js` 的 `scene` 给它摆个小场面。
- **加一个敌人**：`foes.js` 加一行，`plans.js` 的 `FOLK` 里排进去，`hud.js` 的 `FOE_LINE` 写一句话，`cast.js` 给个长相：现成的身子换个色，或者到 [tools/sculpt](../tools/sculpt/README.md) 捏一个新的。
- **加一种场面**：`plans.js` 的 `SCENES` 和 `POOL` 各加一项，规则写在 `battle.js`，`hud.js` 的 `SCENE_ICON` 给个图标。
- **加一个场地**：`scenes.js` 照着写一份光和天（`mood`）、石板（`pal`）、四边和天边的摆设。点着的灯最多两盏：灯的数目固定，换场才不用重新编译着色器。
- **加一种动作**：写在 `poses.js`。同一件事三种身子（剑、枪、弓）各用各的，像 `RIPOSTE` 那样列成一张表，少一种测试会报。
- **加一种特效**：写在 `fx.js`，再到 `warm()` 里放一次：开场就把它的着色器编译好，第一次放才不卡。
- **改了界面上的字**：`FONT_SRC=放源字体的文件夹 python3 tools/build_fonts.py` 重新裁一次字体；`--check` 只检查缺不缺字。

## 检查

```
npm test                                              # 规则：七十来条，几秒钟，推上去也会跑
node tests/balance.mjs 60                             # 自动玩家量难度：几局 主角 玩家 重天 门派，都可以省
node tools/build.mjs --dev && node tools/smoke.mjs    # 开一个真浏览器，把主要操作点一遍、每一种事都演一遍（要 Playwright 和 Chrome）
node tools/soak.mjs 6                                 # 在真页面里自己打几整局，专找卡死和报错，一局半分钟
```

`--dev` 打包多两页：`dev.html?hero=wolf&ch=1&kind=boss&seed=5` 直接开一场，`lab.html?who=lou,zhou` 看人物（加 `&place=yard` 站到场地里），`lab.html?surf=shade` 看现画的纹理。

## 画质

| | 分辨率 | 影子 | 材质 | 后期 |
|---|---|---|---|---|
| 高 | 2 倍 | 4096 | 全开 | 全开 |
| 中 | 1.5 倍 | 2048 | 全开，树叶和飘的东西少些 | 没有环境光遮蔽 |
| 低 | 1.1 倍 | 1024 | 没有反光和凹凸 | 关，调色在材质里做；没有水墨，只褪色 |

“自动”（`app/pace.js`）：电脑从高起、手机从中起，帧数上不去就降一档，记在本机。降到底也没变快的（省电模式把帧数锁在 30），升回去，不再试。一场战斗两百来次绘制，十二万到二十四万个三角形。

系统里开了“减少动态效果”，镜头就不飞、不拉近、不绕。

## 发布

`.github/workflows/pages.yml`：推到 `main` → `npm ci` → 测试 → 打包 → 发到 GitHub Pages。测试没过就不发。
