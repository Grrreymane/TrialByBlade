"""设计稿的一块 和 模型在同一角度、同一位置的渲染 并排（左原画，右模型）。
用法: python3 cmp_region.py tiger x0 y0 x1 y1 zoom out.png"""
import sys
import numpy as np
from PIL import Image
import headlib, head
from pack import assemble

def render(name, box, z, art=None, fg=None, diff=None, model=None):
    art = headlib.load_art() if art is None else art
    if model is None:
        fg = np.load('mask.npy') if fg is None else fg
        diff = headlib.cached_diff(art, fg) if diff is None else diff
        model = assemble(name, art, fg, diff)
    x0, y0, x1, y1 = box
    W, H = int((x1 - x0) * z), int((y1 - y0) * z)
    P = model['tris'].reshape(-1, 3); T = np.arange(len(P)).reshape(-1, 3)
    R = headlib.view_matrix(0, model['eps'])
    Q = P @ R.T
    ou, ov = model['spec']['origin']
    px = model['px']
    V = np.stack([(Q[:, 0] * px + ou - x0) * z, (Q[:, 1] * px + ov - y0) * z, Q[:, 2]], axis=1)
    res = dict(uvA=model['uvA'], uvB=model['uvB'], okA=model['okA'], okB=model['okB'], ramp=model['ramp'], shade=model['shade'], cols=model['cols'], atlas=model['atlas'])
    img, ids = head.shade_view(res, V, T, (H, W), float(R[2] @ model['head_right']))
    img[ids < 0] = (162, 146, 138)
    a = Image.fromarray(art.astype(np.uint8)).crop(box).resize((W, H), Image.LANCZOS)
    out = Image.new('RGB', (W * 2 + 6, H), (30, 30, 30))
    out.paste(a, (0, 0)); out.paste(Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)), (W + 6, 0))
    return out, model

if __name__ == '__main__':
    a = sys.argv
    im, _ = render(a[1], tuple(int(v) for v in a[2:6]), float(a[6]))
    im.save(a[7]); print(im.size)
