"""三张设计稿（正面、侧面、背面）和游戏里同角度拍的图（tools/compare_views.mjs 的输出）对齐着拼在一起。
用法：python3 compare_views.py <compare_views 的输出目录> <拼图输出目录> [tiger wolf fox]
每个角色出一张 views-<名字>.png：上排设计稿，下排游戏；三列是 正面 / 侧面 / 背面。

对齐的办法和 compare_sheet.py 一样：截图里记了角色脚下那一点和它正上方一米处的屏幕位置；每张设计稿上脚下那一点和“多少像素一米”
在 specs_body.py（正面）和 specs_views.py（侧面、背面）里。"""
import sys, os, json, math
from PIL import Image, ImageDraw, ImageFont
import headlib, specs_body, specs_views

src, out = sys.argv[1], sys.argv[2]
names = sys.argv[3:] or list(specs_views.SPECS)
os.makedirs(out, exist_ok=True)
anchors = json.load(open(os.path.join(src, 'anchors.json')))
S = anchors['scale']
PAPER, INK = (40, 38, 36), (235, 227, 207)
try:
    font = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc', 26)
except Exception:
    font = ImageFont.load_default()
SHEETS = {k: Image.open(v).convert('RGB') for k, v in headlib.SHEETS.items()}
# 每张设计稿上每个角色取哪一块（左、上、右、下）
BOXES = {
    'tiger': dict(front=(30, 30, 730, 887), side=(50, 10, 570, 887), back=(60, 30, 640, 887)),
    'wolf': dict(front=(690, 0, 1270, 887), side=(660, 0, 1070, 887), back=(690, 0, 1160, 887)),
    'fox': dict(front=(1210, 100, 1774, 887), side=(1160, 60, 1590, 887), back=(1180, 90, 1690, 887)),
}
TITLES = dict(front='正面', side='侧面', back='背面')
Z = 0.8


def origin_px(species, view):
    if view == 'front':
        sp = getattr(specs_body, species.upper())
        return sp['origin'], sp['px']
    sp = specs_views.SPECS[species][view]
    return sp['origin'], sp['px']


def game_crop(species, view, box):
    a = anchors['shots'][f'{view}_{species}']
    shot = Image.open(os.path.join(src, a['file'])).convert('RGB')
    per_m = (a['foot']['y'] - a['up']['y']) * S
    (u0, v0), px = origin_px(species, view)
    k = per_m / (px * math.cos(math.radians(a.get('pitch', 8))))
    fx, fy = a['foot']['x'] * S, a['foot']['y'] * S
    if a.get('flip'):      # 从另一侧拍的（空着的手在那一侧）：左右翻过来再和侧面图比
        shot = shot.transpose(Image.FLIP_LEFT_RIGHT)
        fx = shot.width - fx
    x0, y0, x1, y1 = box
    return shot.crop((round(fx + k * (x0 - u0)), round(fy + k * (y0 - v0)), round(fx + k * (x1 - u0)), round(fy + k * (y1 - v0))))


for sp in names:
    cols = [(v, BOXES[sp][v]) for v in ('front', 'side', 'back')]
    sizes = [(round((b[2] - b[0]) * Z), round((b[3] - b[1]) * Z)) for _, b in cols]
    row_h = max(h for _, h in sizes)
    W = sum(w for w, _ in sizes) + 8 * (len(cols) - 1)
    img = Image.new('RGB', (W, (row_h + 44) * 2), PAPER)
    d = ImageDraw.Draw(img)
    for r, who in enumerate(('设计稿', '游戏里')):
        y = r * (row_h + 44)
        x = 0
        for (v, b), (w, h) in zip(cols, sizes):
            d.text((x + 10, y + 6), f'{who} · {TITLES[v]}', fill=INK, font=font)
            tile = SHEETS[v].crop(b) if r == 0 else game_crop(sp, v, b)
            img.paste(tile.resize((w, h), Image.LANCZOS), (x, y + 44 + row_h - h))
            x += w + 8
    path = os.path.join(out, f'views-{sp}.png')
    img.save(path)
    print(path, img.size)
