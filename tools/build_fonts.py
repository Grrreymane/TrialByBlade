#!/usr/bin/env python3
"""裁剪内嵌字体（woff2）。

正文：霞鹜文楷 Regular（OFL 1.1）→ assets/fonts/body.woff2
标题：马善政毛笔楷书（OFL 1.1）→ assets/fonts/title.woff2
字集 = 项目源码和数据里实际出现的字 + ASCII + 常用标点。新增界面文字后重跑一次。
两种字体的授权都保留了名称，裁剪属于修改版本，所以把内部字体名改掉。
源字体不入库（两个 ttf 一共五十多兆）：把 LXGWWenKai-Regular.ttf（霞鹜文楷，https://github.com/lxgw/LxgwWenKai）和
MaShanZheng-Regular.ttf（马善政楷书，https://github.com/googlefonts/mashanzheng）放进 tools/font_src/，
或者用环境变量 WM_FONT_SRC 指到放它们的文件夹。两种字体都是 SIL OFL 1.1，授权原文在 assets/fonts/。

用法：python3 tools/build_fonts.py          重新裁剪
      python3 tools/build_fonts.py --check  只检查：界面上会出现的字，两个字体里是不是都有（缺字时浏览器会拿别的字体顶上，一行字里混两种字体）
"""
import os
import pathlib
import re
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
# 源字体在哪：环境变量 > tools/font_src/ > 旧的 Godot 工程旁边那一份（开发机上的老位置）
SRC = next((p for p in (
    pathlib.Path(os.environ["WM_FONT_SRC"]) if os.environ.get("WM_FONT_SRC") else None,
    ROOT / "tools" / "font_src",
    ROOT.parent / "wumingliu" / "tools" / "font_src",
) if p is not None and p.is_dir()), ROOT / "tools" / "font_src")
OUT = ROOT / "assets" / "fonts"
PUNCT = "　、。·—～…‘’“”《》「」『』【】（）！，：；？×÷→←↑↓▸▶◀✓•–％＋－"


def project_chars(with_tools=True):
    """with_tools：把 tools/*.mjs 里的字也算上（裁剪时多带一些无妨；检查时只看游戏里真会显示的 src 和 data）。"""
    found = set()
    for d, exts in (("src", {".js", ".css"}), ("data", {".json"})) + ((("tools", {".mjs"}),) if with_tools else ()):
        for p in (ROOT / d).rglob("*"):
            if p.suffix in exts:
                text = p.read_text(encoding="utf-8")
                if p.suffix in (".js", ".css", ".mjs"):
                    # 注释里的字不会显示出来，不用打进字体
                    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
                    text = re.sub(r"(?m)^\s*//.*$", "", text)
                    text = re.sub(r"\s//\s.*$", "", text, flags=re.M)
                found.update(text)
    return {c for c in found if ord(c) >= 0x80 and not c.isspace()}


def build(src, dst, text, family):
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.notdef_outline = True
    font = TTFont(SRC / src)
    sub = subset.Subsetter(opts)
    sub.populate(text=text)
    sub.subset(font)
    for rec in font["name"].names:
        if rec.nameID in (1, 4, 16):
            rec.string = family
        elif rec.nameID == 6:
            rec.string = family.replace(" ", "")
    font.flavor = "woff2"
    OUT.mkdir(parents=True, exist_ok=True)
    font.save(OUT / dst)
    print(dst, (OUT / dst).stat().st_size // 1024, "KB,", len(text), "字")


def check():
    """缺汉字算没通过（重新裁剪就有）；缺的是符号（· → 这类，源字体里本来就没有）只报出来，浏览器会拿别的字体顶上。"""
    need = project_chars(with_tools=False)
    bad = 0
    for name in ("body.woff2", "title.woff2"):
        cmap = TTFont(OUT / name).getBestCmap()
        miss = sorted(c for c in need if ord(c) not in cmap)
        han = [c for c in miss if 0x4E00 <= ord(c) <= 0x9FFF]
        other = [c for c in miss if c not in han]
        print(name, "有", len(cmap), "个字，要用", len(need), "个；缺汉字", len(han), "".join(han), "；缺符号", len(other), "".join(other))
        bad += len(han)
    return bad


if "--check" in sys.argv:
    sys.exit(1 if check() else 0)
chars = "".join(sorted(project_chars() | set(PUNCT))) + "".join(chr(i) for i in range(0x20, 0x7F))
build("LXGWWenKai-Regular.ttf", "body.woff2", chars, "Wm Body")
build("MaShanZheng-Regular.ttf", "title.woff2", chars, "Wm Title")
check()
