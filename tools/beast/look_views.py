"""把背面图 / 侧面图上量的东西（多边形、关节、各部件露出来的像素）画出来检查。
用法：python3 look_views.py tiger back|side out.png [x0 y0 x1 y1 zoom]"""
import sys
import numpy as np
from PIL import Image, ImageDraw
import headlib, specs_views
from views import Sheet

name, which, out = sys.argv[1:4]
spec = specs_views.SPECS[name][which]
sh = Sheet(which, spec)
H, W = sh.mask.shape
box = tuple(int(v) for v in sys.argv[4:8]) if len(sys.argv) > 7 else None
z = float(sys.argv[8]) if len(sys.argv) > 8 else 1.5
if box is None:
    ys, xs = np.nonzero(np.any([m for m in sh.shape.values()], axis=0))
    box = (max(xs.min() - 20, 0), max(ys.min() - 20, 0), min(xs.max() + 20, W), min(ys.max() + 20, H))
x0, y0, x1, y1 = box
img = sh.art.astype(np.float64).copy()
rs = np.random.RandomState(3)
cols = {k: rs.randint(60, 255, 3) for k in spec['order']}
for k in spec['order']:
    m = sh.source[k]
    img[m] = img[m] * 0.55 + cols[k] * 0.45
img[~sh.mask] = img[~sh.mask] * 0.6 + np.array([40, 40, 40]) * 0.4
im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).crop(box).resize((int((x1 - x0) * z), int((y1 - y0) * z)), Image.LANCZOS)
d = ImageDraw.Draw(im)
T = lambda p: ((p[0] - x0) * z, (p[1] - y0) * z)
for k in spec['order']:
    poly = [T(p) for p in spec['polys'][k]]
    d.line(poly + poly[:1], fill=tuple(int(c) for c in cols[k]), width=1)
    cx, cy = np.mean(poly, axis=0)
    d.text((cx - 12, cy), k, fill=(255, 255, 0))
for k, p in spec['joints'].items():
    X, Y = T(p)
    d.ellipse([X - 4, Y - 4, X + 4, Y + 4], outline=(255, 0, 0), width=2)
    d.text((X + 5, Y - 5), k, fill=(255, 255, 255))
im.save(out)
print(im.size, {k: int(v.sum()) for k, v in sh.source.items()})
