# 捏人

所有人物、兵器的模型都是这里的脚本捏出来的：在 Blender（当 Python 包用）里把形状凿成一片一片的平面，颜色和材料记在面上，不用贴图。
主角照 `assets/design/` 里的设计稿搭，别的人跟着同一套画法。

```
pip install bpy numpy scipy
python3 view.py lou tu        # 看一眼：正、侧、背、斜四面，存到 /tmp/sculpt/
python3 make.py               # 全部重做，写进 src/view/cast/（十来秒）
python3 make.py lou saber     # 只重做这几个
```

| 文件 | |
|---|---|
| `people.py` | 有哪些人、写在哪个文件里 |
| `tiger.py` `wolf.py` `fox.py` | 三个主角；头在各自的 `*_head.py` |
| `cage.py` `proof.py` `match.py` | 照原画搭：量点、连面、对稿 |
| `folk1.py` `folk2.py` | 敌人 |
| `folk3.py` | 三章的对头、三位掌门、掌柜 |
| `arms.py` | 兵器 |
| `person.py` `dress.py` `body.py` `canid.py` | 零件：头、角、躯干、袖子、裤子、绑腿、靴子、铠甲、披风、尾巴、手脚 |
| `sdf.py` `kit.py` | 揉形状、减面、凸多面体、沿线切开上色 |
| `export.py` | 去掉埋在里头的面、算四周多空旷、压紧写成 `cast.bin` |

## 照原画搭（三个主角）

原画上哪里有一道棱，模型上就有一条边；原画上是一整块面，模型上就是一块平面。

1. `Frame` 记着这个人在三张图里各在哪。正面图里头是转过去的，用 `shot` 写明转多少、俯多少、放大多少：这是一个真镜头，不能为了叠得上把横竖各拉一点，否则图上对得上，游戏里是另一张脸。
2. 身子、后脑勺在侧面图上量点，记像素 `(x, y)`，离中线多远记成 `z`。脸上的点照正面图写：`P.see(u, v, x)` 是正面图上的一点，侧面图里它在 `x`。
3. 一块大面先定三个点，剩下的用 `P.onto` 落到那块面上，脸才干净。
4. `Cage` 里给点起名字，一块面写一串名字；左右一样的只写右边。花纹、嘴角这些细的，用 `Frame.paint` 照正面图上的多边形画上去。领子用 `band(…, on=[衣服])`，会贴着衣服走。
5. `python3 proof.py wolf`：用原画的镜头画出来，和原画并排、叠着看，几秒钟一次。
6. `python3 match.py`：把游戏里的主角转到原画的角度并排拍下来。最后以这张为准。

敌人的上衣（`person.coat`）用的是赤狐那件短衫的分面，按各人的身材贴上去。

## 一个人怎么写

- `J`：站直时的关节，`dress.joints(...)` 按身高、腿长、肩宽摆一副。面朝 +x，上 +y，右手 +z，单位米。
- `PAL`：颜色。名字决定材料（`cloth` 是布、`iron` 是铁……，见 `src/view/body.js` 的 `STUFF`），没写的当毛。
- `RIG`：`style` 使剑、枪还是弓的架势，`arms` 拿什么兵器，`height` 多高，`extra` 会飘的骨头（衣摆、尾巴、披风）。
- `build()`：把零件一件件放上去。左右一样的只做右边，加 `mirror=True`。

加一个人：照着写一个类，`people.py` 里登记，`make.py` 跑一遍，再到 `src/view/cast.js` 给他一行。
