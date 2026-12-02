# 论剑 · Trial by Blade

**在线试玩：https://grrreymane.github.io/TrialByBlade/** （电脑浏览器为主；手机竖屏、横屏也能玩）

原名《无名流》（GDD 里的暂定名；`godot/` 里的对照版和 GDD 原文里还是这个名字）。

架空江湖背景的单人战术肉鸽，核心战斗参照《太阁立志传 5》的个人战：每回合只做一件事——走位出招、原地放一招秘技、用轻功换位置、或者防御；
敌我同时行动，全部站定后按最后的位置和攻击范围一起结算。对手这一回合打算干什么是看不到的，要靠它够得着哪、会哪几手、是哪种脾气去猜。

![战斗画面](docs/img/in-game.jpg)

| 看对手：情报卡和“走得到 / 够得着”的圈 | 对手的打法分三档 |
|---|---|
| ![看对手](docs/img/look-at-foe.jpg) | ![三档打法](docs/img/tiers.jpg) |

一局是一张按种子生成的路线图：九层，沿着线自己选走哪边——战斗、强敌、歇脚、商铺、研习，中间一位问艺的掌门，山顶决战。

![路线图](docs/img/route-map.jpg)

主版本是这个浏览器版（Three.js + HTML/CSS）。规则从 Godot 版 v0.2.0 搬过来（现在是 0.3.0：多了对手的攻防档位，对手的打法分了三档；一局的结构从固定六站换成了路线图），画面用 Three.js 重做。
Godot 版留在 [`godot/`](godot/) 里，作为规则的对照实现。手机没有在真机上试过。

## 文档

- [`docs/GDD.md`](docs/GDD.md) 最初的设计文档，原文照录。
- [`docs/OVERVIEW.md`](docs/OVERVIEW.md) 项目总览：怎么一路做过来的、现在有什么、哪些验证过、下一步。
- [`docs/DECISIONS.md`](docs/DECISIONS.md) 浏览器版每一轮改了什么、为什么、怎么验证的（最细的记录）。
- [`docs/RESEARCH-original-duel.md`](docs/RESEARCH-original-duel.md) 原作个人战的调研：94 张秘技札、对手 AI 的说法。
  （现在游戏里的 19 种技能是 GDD 里那一套，不是照原作的卡做的；接下来的辅助秘技会照原作来。）
- [`godot/README.md`](godot/README.md)、[`godot/docs/`](godot/docs/) Godot 版自己的说明、决定记录和验收对照。

## 怎么跑

```
npm install
node tools/build.mjs          # 正式版 → dist/index.html（连同 index.js、两个 woff2 字体）
node tools/build.mjs --dev    # 另外生成 lab.html（看人物、动作、场景）和 dev.html（给自动点击脚本用）
node tests/run.mjs            # 全部测试（和 Godot v0.2.0 的对照用冻结在 tests/fixtures/data_v020/ 的旧数据）
node tests/routes.mjs 1 2     # 自动玩家在路线图上走：三种兵器 × 四种走法 × 2 个种子（看得见对手指令的那个，只看流程走不走得通）
node tests/routes.mjs 1 2 smart # 同上，战斗换成不偷看的自动玩家（量难度用这个；smart 把小兵当直追来算，read 是和读招的对手同一套推演）
node tests/duel.mjs 18        # 单挑台：不偷看的自动玩家（三种打法）对三位掌门的三档打法，各 18 场，看胜率
node tools/drive.mjs tour     # 无头浏览器真的用鼠标点一遍，各页截图
node tools/drive.mjs full --weapon=W_BOW --touch --size=390x844   # 打完整一局（可换兵器、手机尺寸、--cast=beast、--policy=left|right|fights|calm 走哪边）
node tools/map_shots.mjs      # 只看路线图那一页：几种屏幕各截几张，顺带查节点有没有互相压着
node tools/codex_shots.mjs    # 只看技能图鉴和“几成抢位”的小印
node tools/drive.mjs peek --battle=3 [--touch --size=390x844]     # 检查“看对手”：打算没有画出来、界面拿不到；悬停 / 长按看得到情报；长按不会误落子
node tools/smoke.mjs          # 正式包（dist/index.html）冒烟：打开 → 开战 → 看一眼对手 → 出一招，看有没有报错
python3 tools/build_fonts.py  # 界面文字有新增的字时重新裁剪字体；--check 只查缺不缺字（缺了浏览器会拿别的字体顶，一行字里混两种）
```

dist 里的文件放到任何静态网页空间就能玩；存档在浏览器的 localStorage 里。

`tools/drive.mjs`、`smoke.mjs`、`shot.mjs` 这些浏览器脚本要用 Playwright 和 Chrome；它们在开发机上装在固定的位置（见 `tools/shot.mjs` 开头），换一台机器要改那两行。

## 怎么玩

- 一回合四选一：**出招**（走到落点再出手）、**秘技**（原地发动，耗气）、**轻功**（只换位置）、**防御**（伤害减半，多回气）。
- 开局不带秘技，路上挑。秘技分兵器秘技和通用秘技（定身、封技、削气、化解、反击、强化、恢复——照原作的秘技札做的）。
  **秘技先手**：要打人、要给人上状态的秘技按对方回合开始时站的位置算，走开躲不掉——你的和对手的都一样；普通出招没有先手，还得预判。
  会抢位、读招的对手也带着这些通用秘技。
- 选牌 → 点落点 → 点朝向，最后一下点击就是执行。右键 / Esc /「返回」退回上一步。手机上是点和拖。
- 所有人同时行动，按最后站的位置结算。**对手这一回合打算干什么是看不到的**（2026-12-01 起；以前会画出来）。
  能看的是局面：光标停在对手身上（手机上长按），出它的情报卡——体力、气力、会哪几手、上一回合干了什么——
  地上画两个圈：实线是它这一回合最多走到哪，虚线是它走到头再出手最远够得着哪。看过的对手，圈留到这一回合结束；右上角的眼睛让所有对手的圈一直画着。
  自己出手时对手脚下的金色虚线圈只表示“按它现在站的位置够得着”，它一动就不一定了。
- **对手的打法分三档**（名字旁边的小印）：直追（朝你现在站的地方来、朝那儿打）、抢位（猜你怎么对付直追，先封住那一手）、读招（把你这一回合能走的都掂量一遍，没有定式）。
  抢位和读招还分成数：小印上带“偶尔 / 时常 / 多半”的，只有那么多回合会这样走，其余回合只是直追。
  门徒是直追；游方剑客、镖行枪手时常抢位；护院剑客和问艺时的掌门多半抢位；决战的掌门读招。
- **技能图鉴**（标题页、菜单、行囊旁边）：一共有哪些学得到的秘技、轻功、心法，局内会标出已经学会的。
- **路上**是一张路线图：从最下面一层出发，沿着线往上选。点一个节点看那里有什么，发亮的是现在能去的，再点“出发”。
  每条路 5～6 场战斗，中间必过一位问艺的掌门，决战前有一次歇脚。同一个种子的图一样。
- 快捷键：A 出招，1–3 秘技，4 轻功，F 防御，Tab 换优先目标，空格快进演出。

## 目录

- `data/` 所有数值和内容（兵器、秘技、心法、敌人、遭遇、路线、场地半径、出生点、演出时间）。
- `src/core`、`src/ai`、`src/run` 规则、敌人 AI（`enemy_ai.js` 直追和分档的入口，`mind.js` 第 2、3 档的推演）、一局的流程（`route_map.js` 生成路线图，`run_logic.js` 在图上走）。纯逻辑，只认二维坐标、朝向、属性、指令、状态。
- `src/view` 画面：人物（`figure.js` 古装；兽人造型 `beast_art.js` 读 `beast_art/` 里从设计稿算出来的网格和贴图，`beast.js` 是配色和旧版兜底）、架势和动作（`poses.js`、`animator.js`）、四个场景、特效、地面标记、镜头。
- `src/ui` 页面和战斗界面（`insight.js`：从局面算对手走得到哪、够得着哪；战斗界面拿不到对手这一回合定下的指令）；`src/audio` 现场合成的音效。
- `tests/` 规则对照（`fixtures/` 是 Godot 版导出的对照数据和当时的那份 `data_v020/`）、两个自动玩家（`bot.js` 看得见对手指令，对照和巡检用；`fair_bot.js` 不偷看，量强弱用）。

## 试玩页怎么更新

推到 `main` 以后，GitHub Actions（`.github/workflows/pages.yml`）会先跑一遍 `node tests/run.mjs`，过了再 `node tools/build.mjs`，把 `dist/` 发到 GitHub Pages。
测试没过就不发。

## 用到的别人的东西

- 界面字体：霞鹜文楷、马善政楷书的裁剪子集，SIL OFL 1.1，见 [`assets/fonts/`](assets/fonts/)。
- [three.js](https://threejs.org/)（MIT）、[esbuild](https://esbuild.github.io/)（MIT）。
- 玩法参照光荣《太阁立志传 5 DX》的个人战（官方说明书：https://www.gamecity.com.tw/manual/taikou5dx/sc/3500.html ）。这是爱好者的致敬之作，和光荣特库摩没有关系，没有用原作的任何素材。
- `assets/design/` 里的三张角色设计稿是仓库主人让 GPT 画的，游戏里的兽人模型和贴图是照着它们算出来的。

## 验证到什么程度

见 `docs/DECISIONS.md` 末尾的“验证记录”。没有量过帧率，不对流畅度做任何保证。

## 兽人造型的数据怎么来的
`tools/beast/` 里是把三张设计稿（`assets/design/` 里的 `sheet.png` 正面、`side.png` 侧面、`back.png` 背面）变成网格和贴图的 Python 脚本
（要 numpy、scipy、scikit-image、Pillow、matplotlib）：
```
cd tools/beast
python3 make_mask_sheet.py back && python3 make_mask_sheet.py side   # 背面图、侧面图的抠图掩膜（mask_back.npy / mask_side.npy）
python3 look_views.py tiger back /tmp/v.png     # 把背面图（或 side）上量的多边形、关节、各部件能用的像素画出来检查
python3 head_fit.py wolf                         # 按侧面图校“头转过去多少度”：扫一遍角度，看取多少度时脸上的点和侧面图对得上
python3 build_views.py tiger                     # 做身体，出预览（/tmp/ref/tiger_v5_views.png）和与背面图、侧面图叠在一起的对照
python3 export.py tiger wolf fox                 # 写出 src/view/beast_art/models.json 和三张贴图，然后 node tools/build.mjs
```
量法都写在数据里，坐标是各张设计稿原图的像素：
- `specs_views.py`：背面图、侧面图上的关节、部件的多边形、对齐用的特征线，以及放样的部件表（第五版的主体）。
- `specs.py`：头的特征点（正面图）；`specs_body.py`：正面图上的关节、部件轮廓、兵器 `arms`（第四版的量法，正面的贴图、握兵器的手、兵器还用它）。

各个脚本管什么：
- `views.py` 每张图上各部件占哪块、哪些像素能用、沿骨头量宽度、三张图之间按特征线对齐；`loft.py` 放样（躯干、裤子、袖子、胳膊、腿、后脑勺、
  狼和狐狸的尾巴、空着的拳头）；`relief_side.py` 直接取自侧面图 / 背面图的浮雕（脚、老虎的尾巴、喉咙、耳朵的侧面、箭袋）；
  `rest.py` 站直时的骨架；`preview3.py` 离线预览。
- `headlib.py`/`head.py` 脸，`body.py` 第四版的浮雕（握兵器的手还用），`weapon.py` 兵器，`pack.py` 拼成一个角色和一张贴图。
- `look.py` / `grid.py` 出带坐标格的放大图，用来读点。正面图的掩膜是 `mask.npy`（`mask_holes.py` 记着从里面去掉了哪几块背景）。
- `run_head.py`、`run_body.py`、`cmp_region.py`、`coverage.py` 是第四版的检查工具（只看正面图），还能用。
- 第六版（老虎、狼、狐狸都是）：`lowpoly.py` 身体的筒（截面只取在转折处、每圈点数固定；可以接在别的筒上、可以挖袖窿）；`headmesh.py` 头连耳朵；
  `extras_clean.py` 尾巴、腰带垂下来的带子、剑；`build_clean.py` 按 `specs_views.py` 里 `mesh` 那张表（谁接在谁上面）搭起来、
  按 `pieces` 合成“一件一件”（上衣、裤子连腿脚、胳膊……）、配好蒙皮（有 `mesh` 的角色走这条路，没有的还是第五版的 `build_views.py`）。
  导出的是 `models.json` 里的 `skin`：一个蒙皮的网格，游戏里由 `beast_art.js` 的 `bindSkin` 绑到人物的关节上。
  蒙皮的角色比原来的人物多几根骨头（`figure.js` 的 `arm` / `setPose`）：`palm`（拳头，顺着小臂、只绕小臂拧）、`fore1–3`（把拧的角度分摊在小臂上）、
  `half…`（肩、肘、胯、膝、踝各一个“转一半”的节点，关节那一圈顶点跟它）。头接在上衣上（脖子在领口那一圈和上衣共用顶点，`headmesh.py` 的 `collar`）。脚是 `tools/beast/paw.py` 单独搭的（脚跟、脚背、四个脚趾、爪子），手是 `tools/beast/hand.py`（手背、三根卷回来的手指、拇指，中间留着握东西的空当），都不贴图。
  握兵器的手：胳膊当“上臂、小臂、手”三段解，手往“横握”那边掰，手腕最多弯 50°（`figure.js` 的 `WRIST_BEND`）。
  领口：正面设计稿是斜着 15° 画的，上衣正面的贴图按“身子正面的中线”取（`lowpoly.front_true`，腰带的带子跟着它放），不按掩膜的左右边取；
  头最下面那一圈是衣服上立着的领子，只有正前面的 V 字里是喉咙（`headmesh.bake` 的 `neck`），和上衣贴图上那块脖子的毛在领口那一圈上同色（`front_top`）。
  狼、狐狸（2026-12-01）用的是同一套，多出来的几样：头最下面是鬃毛 / 腮毛的下沿，往里收到另外给的“脖子那一圈”再接上衣（`collar.ring`、`collar.fringe`）；
  筒可以有斜着的一圈（`slant`，短袖）、外面给的第一圈可以按实际位置取贴图（`ring0_true`）；尖耳朵前后的位置照侧面图（`ear.profile`）；
  枪、弓搭成封闭的（`extras_clean.clean_spear` / `clean_bow`），狐狸背上的箭袋是 `extras_clean.build_quiver`；
  握法：每只握东西的手各有一份（`beast_art.js` 的 `bindSkin` 里的 `palm.R / palm.L`），枪的两只手、弓的两只手和握剑的手走同一套解法（`figure.js` 的 `arm`）。
  检查：`python3 tools/beast/check_mesh.py <tiger|wolf|fox>`（每件封闭、绕向一致、没有退化面）、`node tools/model_views.mjs <B_…>` + `model_sheet.py`（线框、破面）、
  `node tools/skin_check.mjs [--weapon=W_SPEAR|W_BOW]`（各个姿势下有没有捏扁、手心离它握的东西多远）、`node tools/compare_views.mjs` + `compare_views.py`（和三张设计稿并排）。
  改了头和身子相接的地方，要从正面和设计稿并排看一眼（`tools/compare_views.mjs` 拍三张设计稿的角度）。
做法和取舍见 `docs/DECISIONS.md`。

检查模型本身（做模型时先过这一关，再去和设计稿比）：
```
python3 tools/beast/check_mesh.py tiger          # 读 models.json，逐个部件查：封闭没有、绕向、退化 / 细长 / 重复的面、面数（不过就以 1 退出）
python3 tools/beast/build_clean.py tiger         # 离线：一圈角度 + 俯视 + 仰视，各出 着色 / 线框 / 破面检查（背面涂红）→ /tmp/ref/tiger_v6_body.png
node tools/build.mjs --dev
node tools/model_views.mjs B_TIGER /tmp/model_views && python3 tools/beast/model_sheet.py /tmp/model_views    # 游戏的渲染里拍同样三种，拼图并数红色像素
node tools/skin_check.mjs                         # 摆进站架、防御、奔跑、认输和每一招：胳膊有没有塌、手握的方向和兵器差多少（--selftest 先验脚本自己）
```
实验页里也可以直接看：`lab.html?view=beasts&who=B_TIGER&pose=rest&wire=1`（叠线框；`wire=2` 只看线框）、`&inside=1`（背面涂红——看到红色就是破面）。

和设计稿对照（出的是游戏里实时渲染的画面）：
```
node tools/build.mjs --dev
node tools/compare_views.mjs /tmp/wm-views                              # 每个角色拍三张：正面图的站姿、站直的侧面（拍空着的手那一侧）、站直的背面（长焦）
python3 tools/beast/compare_views.py /tmp/wm-views /tmp/wm-views/out    # 和三张设计稿对齐着拼：上排设计稿，下排游戏
node tools/compare_beasts.mjs /tmp/wm-compare && python3 tools/beast/compare_sheet.py /tmp/wm-compare /tmp/wm-compare-out   # 只比正面图，另出兵器特写
```
实验页：`lab.html?view=beasts&pose=art`（正面图的站姿）、`pose=rest`（站直，侧面图和背面图的站法；`&arms=0` 藏起兵器）、`pose=stance`；
可加 `&face=0`（朝画面右，看右侧身）/ `90`（背对）/ `270`（正对）、`&fov=3` 用长焦、`&flash=0.6`、`&fade=0.5`。
`view=states&cast=beast&w=W_SPEAR`（各种状态）、`view=clip&cast=beast&w=W_BOW&clip=shoot`（一招的几个定格）、`view=heads`。
