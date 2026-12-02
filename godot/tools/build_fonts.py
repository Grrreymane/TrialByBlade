#!/usr/bin/env python3
"""裁剪内嵌字体。

正文：霞鹜文楷 Regular（OFL 1.1）→ assets/fonts/body.ttf
      字集 = GB2312 一级字 + 项目里实际出现的字 + ASCII 与常用标点。
标题：马善政毛笔楷书（OFL 1.1）→ assets/fonts/title.ttf
      字集 = 项目里实际出现的字（它没有的字由正文字体兜底）。

两种字体的授权都保留了名称，裁剪属于修改版本，所以把内部字体名改掉。
源字体放在 tools/font_src/（不入库），下载地址见 assets/fonts/README.md。

用法：python3 tools/build_fonts.py   （新增界面文字后重跑一次）
"""
import pathlib
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "tools" / "font_src"
OUT = ROOT / "assets" / "fonts"
SCAN_DIRS = ["scripts", "data", "scenes", "tests"]
SCAN_EXT = {".gd", ".json", ".tscn", ".godot", ".cfg"}

PUNCT = (
    "　、。·ˉˇ¨〃々—～‖…‘’“”〔〕〈〉《》「」『』〖〗【】±×÷∶∧∨∑∏∪∩∈∷√⊥∥∠⌒⊙∫∮≡≌≈∽∝≠≮≯≤≥∞∵∴♂♀°′″℃＄¤￠￡‰§№☆★○●◎◇◆□■△▲※→←↑↓〓"
    "！＂＃￥％＆＇（）＊＋，－．／０１２３４５６７８９：；＜＝＞？＠［＼］＾＿｀｛｜｝￣"
    "①②③④⑤⑥⑦⑧⑨⑩⑴⑵⑶⑷⑸㈠㈡㈢㈣㈤ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ▶◀▷◁▸◂✓✗✕•‧–‑ⓘ"
)


def gb2312_level1():
    chars = []
    for hi in range(0xB0, 0xD8):
        for lo in range(0xA1, 0xFF):
            try:
                chars.append(bytes([hi, lo]).decode("gb2312"))
            except UnicodeDecodeError:
                pass
    return "".join(chars)


def project_chars():
    found = set()
    paths = [ROOT / "project.godot"]
    for d in SCAN_DIRS:
        base = ROOT / d
        if base.exists():
            paths += [p for p in base.rglob("*") if p.suffix in SCAN_EXT]
    for p in paths:
        try:
            found.update(p.read_text(encoding="utf-8"))
        except (UnicodeDecodeError, OSError):
            pass
    return {c for c in found if ord(c) >= 0x80 and not c.isspace()}


def rename(font, family):
    for rec in font["name"].names:
        if rec.nameID in (1, 4, 16):
            rec.string = family
        elif rec.nameID == 6:
            rec.string = family.replace(" ", "")
        elif rec.nameID == 3:
            rec.string = family + " subset"


def build(src_name, out_name, text, family):
    src = SRC / src_name
    if not src.exists():
        print(f"缺少源字体 {src}", file=sys.stderr)
        return False
    font = TTFont(src)
    cmap = font.getBestCmap()
    wanted = {ord(c) for c in text}
    missing = sorted(c for c in wanted if c not in cmap)
    opts = subset.Options()
    opts.hinting = False
    opts.layout_features = ["kern", "liga", "calt", "locl", "vert"]
    opts.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    opts.notdef_outline = True
    opts.glyph_names = False
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=[u for u in wanted if u in cmap])
    sub.subset(font)
    rename(font, family)
    OUT.mkdir(parents=True, exist_ok=True)
    font.save(OUT / out_name)
    size = (OUT / out_name).stat().st_size
    print(f"{out_name}: {len(wanted) - len(missing)} 字，{size / 1024:.0f} KB；源字体没有的字 {len(missing)} 个"
          + (("：" + "".join(chr(u) for u in missing[:40])) if missing else ""))
    return True


def main():
    ascii_chars = "".join(chr(c) for c in range(0x20, 0x7F))
    used = project_chars()
    body_text = set(ascii_chars) | set(PUNCT) | set(gb2312_level1()) | used
    title_text = set(ascii_chars) | {c for c in used if 0x4E00 <= ord(c) <= 0x9FFF} | set("《》·、，。：")
    ok = build("LXGWWenKai-Regular.ttf", "body.ttf", body_text, "Wuming Kai")
    ok = build("MaShanZheng-Regular.ttf", "title.ttf", title_text, "Wuming Brush") and ok
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
