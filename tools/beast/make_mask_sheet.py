"""背面、侧面设计稿的抠图掩膜 → mask_back.npy / mask_side.npy。整个过程是自动的，可以重跑。
用法：python3 make_mask_sheet.py back|side

1. 背景从四边灌进去：顺着缓慢的明暗渐变走，遇到陡的边就停。（老虎的剑身颜色和背景太接近，会被当成背景灌掉——背面图上的兵器本来就不用。）
2. 被角色围住、灌不到的背景（狼两腿之间、狼和枪之间、狐狸的弓和弦之间、狐狸右臂和身体之间、箭袋里箭与箭之间）：
   颜色和“平滑背景”差不到 6、面积不小于 120 像素的连通块，去掉。事先看过，背面图上这样的块只有这五处；
   侧面图上没有被围住的背景，这一步不做（做了会把狼身上和背景颜色接近的灰毛挖掉）。"""
import os, sys
from collections import deque
import numpy as np
from scipy import ndimage as ndi
import headlib

which = sys.argv[1] if len(sys.argv) > 1 else 'back'
art = headlib.load_art(headlib.SHEETS[which])
a = art.astype(np.int32)
H, W, _ = a.shape
bg = np.zeros((H, W), bool)
q = deque()
for x in range(W):
    for y in (0, H - 1):
        bg[y, x] = True
        q.append((y, x))
for y in range(H):
    for x in (0, W - 1):
        bg[y, x] = True
        q.append((y, x))
while q:
    y, x = q.popleft()
    c = a[y, x]
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        yy, xx = y + dy, x + dx
        if 0 <= yy < H and 0 <= xx < W and not bg[yy, xx]:
            p = a[yy, xx]
            if np.abs(p - c).max() <= 7 and p.max() - p.min() < 34 and 95 < p.mean() < 185:
                bg[yy, xx] = True
                q.append((yy, xx))


def big_pieces(m):
    lab, n = ndi.label(m)
    sizes = ndi.sum(m, lab, range(1, n + 1))
    return np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s > 3000])


fg = big_pieces(ndi.binary_opening(ndi.binary_closing(~bg, iterations=2), iterations=1))
diff = headlib.background_diff(art, fg)
d = np.abs(ndi.gaussian_filter(diff, (0.6, 0.6, 0))).max(axis=2)
like = ndi.binary_opening((d <= 6.0) & fg, iterations=1)
lab, n = ndi.label(like)
sizes = ndi.sum(like, lab, range(1, n + 1))
removed = []
for i, s in enumerate(sizes):
    if which == 'back' and s >= 120:
        blob = ndi.binary_dilation(lab == i + 1, iterations=2)
        ys, xs = np.where(lab == i + 1)
        removed.append((int(s), int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())))
        fg &= ~blob
fg = big_pieces(ndi.binary_opening(fg, iterations=1))
np.save(os.path.join(headlib.HERE, 'mask_%s.npy' % which), fg)
print('去掉的背景块（像素数, 范围）：', removed)
print('掩膜像素', int(fg.sum()))
