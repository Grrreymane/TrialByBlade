"""检查：设计稿上每个角色的像素，是不是都有部件（或头、兵器）管着。没人管的像素在模型里就是个洞。
用法：python3 coverage.py [out.png]   —— 把没人管的地方涂成品红，并按大小列出来。"""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
import headlib, head, body, specs, specs_body
from headlib import poly_mask

art = headlib.load_art()
fg = np.load('mask.npy')
diff = headlib.cached_diff(art, fg)
lab, n = ndi.label(fg)
H, W = fg.shape
RANGE = {'tiger': (0, 700), 'wolf': (700, 1255), 'fox': (1215, 1774)}  # 每个角色的连通块落在哪段 x 里
out = np.asarray(Image.open(headlib.ART).convert('RGB')).copy()
for name in ('tiger', 'wolf', 'fox'):
    bs = getattr(specs_body, name.upper())
    Hd = head.build_head(getattr(specs, name.upper()), art, fg, diff)
    hx0, hy0, hx1, hy1 = Hd['box']
    hm = np.zeros(fg.shape, bool)
    hm[hy0:hy1, hx0:hx1] = Hd['mask']
    B = body.build_body(bs, art, fg, diff, hm)
    x0, y0, x1, y1 = bs['box']
    cov = np.zeros(fg.shape, bool)
    for sh in B['shapes']:
        cov[y0:y1, x0:x1] |= sh
    cov |= ndi.binary_dilation(hm, iterations=2)
    A = bs.get('arms', {})
    polys = list(bs.get('weapon', [])) + [pc['poly'] for pc in A.get('pieces', [])] + list(A.get('cover', []))
    if 'tassel' in A:
        polys.append(A['tassel']['poly'])
    for poly in polys:
        cov |= poly_mask(poly, (0, 0, W, H))
    me = np.zeros(fg.shape, bool)
    for i in range(1, n + 1):
        xs = np.where(lab == i)[1]
        if RANGE[name][0] <= xs.min() and xs.max() <= RANGE[name][1]:
            me |= lab == i
    miss = ndi.binary_opening(me & ~cov, iterations=1)
    l2, n2 = ndi.label(miss)
    sizes = ndi.sum(miss, l2, range(1, n2 + 1)) if n2 else []
    print(name, '没人管的像素', int(miss.sum()))
    for i in np.argsort(-np.asarray(sizes))[:10]:
        if sizes[i] < 40:
            break
        ys, xs = np.where(l2 == i + 1)
        print('   %5d px  (%d,%d)-(%d,%d)' % (sizes[i], xs.min(), ys.min(), xs.max(), ys.max()))
    out[miss] = (255, 0, 255)
if len(sys.argv) > 1:
    Image.fromarray(out).save(sys.argv[1])
