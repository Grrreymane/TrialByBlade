"""抠图的掩膜（mask.npy）里有几块其实是背景：胳膊和身体之间的空当、箭袋里箭与箭之间的空当，
还有几处当初手工补轮廓时补宽了的边。这些地方的颜色和背景一样，在原图上看是连着外面背景的。
这个脚本把它们从掩膜里去掉（只需要跑一次；再跑一次也不会多去掉什么）。

找法：掩膜里颜色和“平滑背景”差不到 6 的连通块，凡是包含下面这些点的就去掉（往外多去 2 个像素）。
老虎脖子上也有一块颜色像背景的（454,246 附近），那是阴影里的毛，不动它。"""
import os
import numpy as np
from scipy import ndimage as ndi
import headlib

SEEDS = [
    (857, 378),    # 狼：右臂和身体之间
    (770, 355),    # 狼：右臂外侧补宽的边
    (1393, 440),   # 狐狸：右臂和身体之间
    (1509, 459),   # 狐狸：左臂和身体之间
    (1369, 281), (1388, 275),  # 狐狸：箭袋里箭与箭之间
    (621, 549),    # 老虎：左拳拇指下面的凹口
    (675, 483), (661, 590),    # 老虎：左拳右边、下边补宽的边
    (572, 770),    # 老虎：左小腿右边补宽的边
]

here = os.path.dirname(os.path.abspath(__file__))
art = headlib.load_art()
fg = np.load(os.path.join(here, 'mask.npy'))
diff = headlib.background_diff(art, fg)
d = np.abs(ndi.gaussian_filter(diff, (0.6, 0.6, 0))).max(axis=2)
like = ndi.binary_opening((d <= 6.0) & fg, iterations=1)
lab, n = ndi.label(like)
removed = 0
for x, y in SEEDS:
    i = lab[y, x]
    if i == 0:
        print('  (%d, %d): 这里已经不在掩膜里，或者颜色不像背景，跳过' % (x, y))
        continue
    blob = ndi.binary_dilation(lab == i, iterations=2)
    removed += int((blob & fg).sum())
    fg &= ~blob
fg = ndi.binary_opening(fg, iterations=1)
l2, n2 = ndi.label(fg)
sizes = ndi.sum(fg, l2, range(1, n2 + 1))
fg = np.isin(l2, [i + 1 for i, s in enumerate(sizes) if s > 3000])
np.save(os.path.join(here, 'mask.npy'), fg)
print('去掉 %d 个像素，剩 %d 块，共 %d 个像素' % (removed, int((sizes > 3000).sum()), int(fg.sum())))
