"""在设计稿上取一块放大并画上坐标格，用来读特征点。
用法: python3 grid.py x0 y0 x1 y1 zoom out.png [pts.json 键]"""
import sys, json
import numpy as np
from PIL import Image, ImageDraw
import os
ART = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../assets/design/sheet.png')
def render(box, z, out, marks=None, step=10, label=20, mask_edge=False, mask=None, art=None):
    im = Image.open(art or ART).convert('RGB')
    x0, y0, x1, y1 = box
    M = 26
    c = im.crop(box).resize((int((x1-x0)*z), int((y1-y0)*z)), Image.LANCZOS).convert('RGBA')
    ov = Image.new('RGBA', c.size, (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
    for x in range((x0//step+1)*step, x1, step):
        d.line([((x-x0)*z, 0), ((x-x0)*z, c.height)], fill=(0, 255, 255, 110 if x % label == 0 else 45), width=1)
    for y in range((y0//step+1)*step, y1, step):
        d.line([(0, (y-y0)*z), (c.width, (y-y0)*z)], fill=(0, 255, 255, 110 if y % label == 0 else 45), width=1)
    if mask_edge:
        m = (np.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mask.npy')) if mask is None else mask)[y0:y1, x0:x1]
        e = np.zeros_like(m); e[:-1] |= m[:-1] != m[1:]; e[:, :-1] |= m[:, :-1] != m[:, 1:]
        ei = Image.fromarray((e*255).astype(np.uint8)).resize(c.size, Image.NEAREST)
        ov.paste((255, 0, 255, 255), mask=ei)
    if marks:
        for name, (px, py) in marks.items():
            X, Y = (px-x0)*z, (py-y0)*z
            d.ellipse([X-3, Y-3, X+3, Y+3], outline=(255, 255, 0, 255), width=1)
            d.point((X, Y), fill=(255, 0, 0, 255))
            d.text((X+4, Y-10), name, fill=(255, 255, 0, 255))
    c = Image.alpha_composite(c, ov)
    canvas = Image.new('RGB', (c.width + M, c.height + M), (20, 20, 20)); canvas.paste(c, (M, M))
    d = ImageDraw.Draw(canvas)
    for x in range((x0//label+1)*label, x1, label): d.text(((x-x0)*z + M - 9, 7), str(x), fill=(255, 255, 0))
    for y in range((y0//label+1)*label, y1, label): d.text((1, (y-y0)*z + M - 5), str(y), fill=(255, 255, 0))
    canvas.save(out); return canvas.size
if __name__ == '__main__':
    a = sys.argv
    box = tuple(int(v) for v in a[1:5]); z = float(a[5])
    marks = None
    if len(a) > 7:
        spec = json.load(open(a[7])); marks = {k: v for k, v in spec[a[8]].items()} if len(a) > 8 else spec
    print(render(box, z, a[6], marks))
