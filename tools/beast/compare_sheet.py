"""设计稿 和 游戏里拍的图（tools/compare_beasts.mjs 的输出）对齐着拼在一起。
用法：python3 compare_sheet.py <compare_beasts 的输出目录> <拼图输出目录>
出两张图：beasts-vs-design.png（三个角色：正面设计稿 / 游戏里同一站姿）、weapons-vs-design.png（兵器的特写，左设计稿右游戏）。
三张设计稿各一个角度的对比（正面、侧面、背面）见 compare_views.py。

对齐的办法：截图里记了角色脚下那一点和它正上方一米处的屏幕位置；设计稿上每个角色脚下那一点和“多少像素一米”在 specs_body.py 里。
两边都是俯 8° 看过去的，所以设计稿上的点 (u, v) 对应截图上的 脚下点 + k × (u − u0, v − v0)。"""
import sys, os, json, math
from PIL import Image, ImageDraw, ImageFont
import headlib, specs_body

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
anchors = json.load(open(os.path.join(src, 'anchors.json')))
S = anchors['scale']
sheet = Image.open(headlib.ART).convert('RGB')
PAPER, INK = (40, 38, 36), (235, 227, 207)
try:
    font = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc', 24)
    small = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc', 19)
except Exception:
    font = small = ImageFont.load_default()


def game_crop(species, box, view='front', mirror=False):
    """设计稿上的一块 box 在游戏截图里对应的那一块，缩放到和 box 一样大（返回 PIL 图）。"""
    spec = getattr(specs_body, species.upper())
    a = anchors['shots'][f'{view}_{species}']
    shot = Image.open(os.path.join(src, a['file'])).convert('RGB')
    per_m = (a['foot']['y'] - a['up']['y']) * S                      # 截图上一米高是多少像素
    k = per_m / (spec['px'] * math.cos(math.radians(spec.get('eps', 8.0))))
    u0, v0 = spec['origin']
    fx, fy = a['foot']['x'] * S, a['foot']['y'] * S
    x0, y0, x1, y1 = box
    if mirror:  # 背面：左右是反的，取镜像位置的那一块
        x0, x1 = 2 * u0 - x1, 2 * u0 - x0
    crop = shot.crop((round(fx + k * (x0 - u0)), round(fy + k * (y0 - v0)), round(fx + k * (x1 - u0)), round(fy + k * (y1 - v0))))
    return crop, k


def label(draw, xy, text, f=None):
    draw.text(xy, text, fill=INK, font=f or font)


# —— 三个角色：正面设计稿 / 游戏里同一站姿 ——
BOXES = {'tiger': (30, 30, 730, 887), 'wolf': (690, 0, 1270, 887), 'fox': (1210, 100, 1774, 887)}
Z = 0.82
cols = [(sp, b, (round((b[2] - b[0]) * Z), round((b[3] - b[1]) * Z))) for sp, b in BOXES.items()]
row_h = max(c[2][1] for c in cols)
W = sum(c[2][0] for c in cols) + 8 * (len(cols) - 1)
# 侧面、背面和各自那张设计稿的对比见 compare_views.py；这里只比正面图的站姿
rows = [('设计稿（正面图）', None), ('游戏里的模型：摆成正面图的站姿，同一角度', 'front')]
img = Image.new('RGB', (W, (row_h + 40) * len(rows)), PAPER)
d = ImageDraw.Draw(img)
for r, (text, view) in enumerate(rows):
    y = r * (row_h + 40)
    label(d, (10, y + 4), text)
    x = 0
    for sp, b, (w, h) in cols:
        if view is None:
            tile = sheet.crop(b).resize((w, h), Image.LANCZOS)
        else:
            tile, _ = game_crop(sp, b, view, mirror=(view == 'back'))
            tile = tile.resize((w, h), Image.LANCZOS)
        img.paste(tile, (x, y + 40 + row_h - h))
        x += w + 8
img.save(os.path.join(out, 'beasts-vs-design.png'))
print('beasts-vs-design.png', img.size)

# —— 兵器特写：左设计稿，右游戏 ——
CLOSE = [
    ('剑', 'tiger', (92, 478, 612, 762)),
    ('枪头、红缨', 'wolf', (1090, 0, 1270, 300)),
    ('握枪的两只手', 'wolf', (870, 215, 1150, 545)),
    ('枪尾', 'wolf', (680, 720, 860, 880)),
    ('弓', 'fox', (1212, 335, 1768, 625)),
]
tiles = []
for name, sp, b in CLOSE:
    g, k = game_crop(sp, b)
    a = sheet.crop(b).resize(g.size, Image.LANCZOS)
    pair = Image.new('RGB', (g.width * 2 + 6, g.height + 34), PAPER)
    dd = ImageDraw.Draw(pair)
    label(dd, (6, 4), name + '：设计稿', small)
    label(dd, (g.width + 12, 4), '游戏里', small)
    pair.paste(a, (0, 34)); pair.paste(g, (g.width + 6, 34))
    tiles.append(pair)
# 排版：剑一行；枪头 + 手 + 枪尾 一行；弓一行
def hstack(ts, gap=14):
    h = max(t.height for t in ts)
    im = Image.new('RGB', (sum(t.width for t in ts) + gap * (len(ts) - 1), h), PAPER)
    x = 0
    for t in ts:
        im.paste(t, (x, 0)); x += t.width + gap
    return im
lines = [hstack([tiles[0]]), hstack([tiles[1], tiles[2], tiles[3]]), hstack([tiles[4]])]
W = max(l.width for l in lines)
img = Image.new('RGB', (W, sum(l.height for l in lines) + 16 * (len(lines) - 1)), PAPER)
y = 0
for l in lines:
    img.paste(l, (0, y)); y += l.height + 16
img.save(os.path.join(out, 'weapons-vs-design.png'))
print('weapons-vs-design.png', img.size)
