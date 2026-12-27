# 论剑 Trial by Blade

画一笔，斩一路。浏览器里就能玩的武侠棋盘肉鸽，手机、电脑都行。

**[点这里直接玩](https://grrreymane.github.io/TrialByBlade/)**

![论剑](docs/img/title.jpg)

- 从自己身上拖出一条线，穿过谁就斩谁。走一格花一点气，斩倒一个回一点。
- 一刀比一刀重：先斩小的，攒起势头再砍大的。
- 红格子会挨打，收笔时别停在上面。
- 三章，三位掌门。一路上学“一字诀”，同一个字最多练到三重。

![画一笔](docs/img/stroke.jpg)
![收势那一刻](docs/img/stillness.jpg)

| | | |
|---|---|---|
| **白虎** 剑：穿身而过 | **灰狼** 枪：直线冲锋，一枪扎两个，扎不倒就顶开 | **赤狐** 弓：先挪两步，再画箭的路 |

![竹林月夜，掌门陆听弦](docs/img/boss.jpg)
![雪岭日出](docs/img/snow.jpg)
![对手](docs/img/foes.jpg)

## 在自己电脑上跑

```
npm ci
npm test                          # 规则测试
npm run build                     # 打包到 dist/，用任意静态服务器打开
```

推到 `main` 会自动测试、打包、更新试玩页。

## 文档

- [玩法设计](docs/GDD.md)：规则、数值、敌人、心法
- [项目总览](docs/OVERVIEW.md)：代码怎么分、怎么加东西、怎么检查

字体：霞鹜文楷、马善政毛笔楷书（SIL OFL 1.1，授权原文在 `assets/fonts/`）。
