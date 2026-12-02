"""做一个角色的整身（头 + 身体），出几张预览。用法: python3 run_body.py tiger"""
import sys, math, pickle
import numpy as np
from PIL import Image
import headlib, head, body, specs, specs_body
from pack import assemble

name = sys.argv[1]
art = headlib.load_art(); fg = np.load('mask.npy'); diff = headlib.cached_diff(art, fg)
model = assemble(name, art, fg, diff)
print({k: v for k, v in model['info'].items()})
P = model['tris'].reshape(-1, 3); T = np.arange(len(P)).reshape(-1, 3)
res = dict(tris=model['tris'], uvA=model['uvA'], uvB=model['uvB'], okA=model['okA'], okB=model['okB'], ramp=model['ramp'],
           shade=model['shade'], cols=model['cols'], atlas=model['atlas'])
def shot(yaw, elev, scale, size, side=None):
    R = headlib.view_matrix(yaw, elev)
    c = (P.max(axis=0) + P.min(axis=0)) / 2
    Q = (P - c) @ R.T
    V = np.stack([Q[:, 0] * scale + size[1] / 2, Q[:, 1] * scale + size[0] / 2, Q[:, 2]], axis=1)
    # 头的两套贴法按“镜头在头的哪一侧”选：这里用头部左右轴在镜头方向上的分量
    s = float(R[2] @ model['head_right']) if side is None else side
    img, ids = head.shade_view(res, V, T, size, s)
    img[ids < 0] = (162, 146, 138)
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
px = model['px']
views = [(0, 8), (35, 8), (-35, 8), (90, 4), (180, 8), (20, 44), (-150, 44), (180, 44)]
cw, ch = 440, 440
sheet = Image.new('RGB', (cw * 4, ch * 2), (40, 40, 40))
for i, (y, e) in enumerate(views):
    sheet.paste(shot(y, e, 215, (ch, cw)), ((i % 4) * cw, (i // 4) * ch))
sheet.save(f'/tmp/ref/{name}_body.png'); print(sheet.size)
x0, y0, x1, y1 = model['box']
z = 0.9
a = Image.open(headlib.ART).convert('RGB').crop((x0, y0, x1, y1)); a = a.resize((int(a.width * z), int(a.height * z)), Image.LANCZOS)
m = shot(0, model['eps'], px * z, (a.height, a.width))
both = Image.new('RGB', (a.width * 2 + 6, a.height), (30, 30, 30)); both.paste(a, (0, 0)); both.paste(m, (a.width + 6, 0))
both.save(f'/tmp/ref/{name}_bodycmp.png'); print(both.size)
