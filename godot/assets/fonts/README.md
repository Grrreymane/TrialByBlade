# 字体

| 文件 | 来源 | 授权 |
|---|---|---|
| `body.ttf` | 霞鹜文楷 LXGW WenKai Regular 的子集，<https://github.com/lxgw/LxgwWenKai> | SIL OFL 1.1（`LXGW-OFL.txt`） |
| `title.ttf` | 马善政毛笔楷书 Ma Shan Zheng Regular 的子集，<https://github.com/google/fonts/tree/main/ofl/mashanzheng> | SIL OFL 1.1（`MaShanZheng-OFL.txt`） |

两个文件都由 `tools/build_fonts.py` 生成。裁剪属于修改版本，子集的内部字体名改成了 “Wuming Kai” 和 “Wuming Brush”。

重新生成：把两种源字体的 TTF 放进 `tools/font_src/`（`LXGWWenKai-Regular.ttf`、`MaShanZheng-Regular.ttf`），运行 `python3 tools/build_fonts.py`。
