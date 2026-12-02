import sys, json
import numpy as np
from PIL import Image
import headlib, head, specs
art = headlib.load_art(); fg = np.load('mask.npy'); diff = headlib.cached_diff(art, fg)
name = sys.argv[1]
spec = getattr(specs, name.upper())
res = head.build_head(spec, art, fg, diff)
info = res['info']
print({k: v for k, v in info.items() if k not in ('marks', 'mid_z')})
print('marks', info['marks']); print('mid_z', info['mid_z'])
Image.fromarray(np.clip(res['atlas'], 0, 255).astype(np.uint8)).save(f'/tmp/ref/{name}_atlas.png')
ay, ae = info['art_yaw'], info['art_elev']
views = [(ay, ae), (0, 0), (-ay, ae), (-60, 0), (90, 0), (180, 0), (25, 44), (180, 44), (-90, 0)]
x0, y0, x1, y1 = spec['box']
ref = Image.open(headlib.ART).convert('RGB').crop((x0, y0, x1, y1)).resize(((x1 - x0) * 2, (y1 - y0) * 2), Image.LANCZOS)
cw, ch = 440, 400
def sheet(ims, out, with_ref):
    rows = (len(ims) + (1 if with_ref else 0) + 3) // 4
    sh = Image.new('RGB', (cw * 4, ch * rows), (40, 40, 40))
    k = 0
    if with_ref:
        sh.paste(ref.crop((0, 0, min(cw, ref.width), min(ch, ref.height))), (0, 0)); k = 1
    for im in ims:
        sh.paste(im, ((k % 4) * cw, (k // 4) * ch)); k += 1
    sh.save(out); print(out, sh.size)
mode = sys.argv[2] if len(sys.argv) > 2 else 'both'
if mode in ('tex', 'both'): sheet(head.preview(res, views[:8], scale=2.0, size=(ch, cw)), f'/tmp/ref/{name}_preview.png', False)
if mode in ('clay', 'both'): sheet(head.preview(res, views, scale=2.0, size=(ch, cw), clay=True), f'/tmp/ref/{name}_clay.png', False)
import pickle; pickle.dump({k: res[k] for k in ('tris', 'uvA', 'uvB', 'okA', 'okB', 'ramp', 'shade', 'cols', 'atlas', 'info', 'box', 'pivot')}, open(f'/tmp/ref/{name}_head.pkl', 'wb'))

def compare(out, z=3.2):
    """和设计稿同尺寸并排：左边原画，右边模型（画里的角度）。"""
    F = res['frame']; P = res['tris'].reshape(-1, 3)
    R = headlib.view_matrix(ay, ae)
    # 让模型和原画对齐：把鼻梁顶（原点）放到原画里它所在的位置
    pv = spec.get('pivot', (-40.0, -62.0))
    o = np.array([-pv[0], -pv[1], 0.0]) @ R.T
    W, H = int((x1 - x0) * z), int((y1 - y0) * z)
    ox, oy = (spec['origin'][0] - x0) * z, (spec['origin'][1] - y0) * z
    Q = P @ R.T
    V = np.stack([(Q[:, 0] - o[0]) * z + ox, (Q[:, 1] - o[1]) * z + oy, Q[:, 2]], axis=1)
    T = np.arange(len(P)).reshape(-1, 3)
    img, ids = head.shade_view(res, V, T, (H, W), R[2][2])
    img[ids < 0] = (162, 146, 138)
    a = Image.open(headlib.ART).convert('RGB').crop((x0, y0, x1, y1)).resize((W, H), Image.LANCZOS)
    sh = Image.new('RGB', (W * 2 + 6, H), (30, 30, 30)); sh.paste(a, (0, 0)); sh.paste(Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)), (W + 6, 0))
    sh.save(out); print(out, sh.size)
if mode in ('cmp', 'both'): compare(f'/tmp/ref/{name}_cmp.png')
