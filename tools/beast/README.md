# 兽人造型的生成脚本
这里是把三张设计稿（`assets/design/` 里的 `sheet.png` 正面、`side.png` 侧面、`back.png` 背面）变成网格和贴图的 Python 脚本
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
node tools/compare_views.mjs /tmp/lj-views                              # 每个角色拍三张：正面图的站姿、站直的侧面（拍空着的手那一侧）、站直的背面（长焦）
python3 tools/beast/compare_views.py /tmp/lj-views /tmp/lj-views/out    # 和三张设计稿对齐着拼：上排设计稿，下排游戏
node tools/compare_beasts.mjs /tmp/lj-compare && python3 tools/beast/compare_sheet.py /tmp/lj-compare /tmp/lj-compare-out   # 只比正面图，另出兵器特写
```
实验页：`lab.html?view=beasts&pose=art`（正面图的站姿）、`pose=rest`（站直，侧面图和背面图的站法；`&arms=0` 藏起兵器）、`pose=stance`；
可加 `&face=0`（朝画面右，看右侧身）/ `90`（背对）/ `270`（正对）、`&fov=3` 用长焦、`&flash=0.6`、`&fade=0.5`。
`view=states&cast=beast&w=W_SPEAR`（各种状态）、`view=clip&cast=beast&w=W_BOW&clip=shoot`（一招的几个定格）、`view=heads`。
