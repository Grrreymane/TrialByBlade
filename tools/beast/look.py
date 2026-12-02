"""放大看设计稿的一块（带坐标格和补过的轮廓线）。用法: python3 look.py x0 y0 x1 y1 zoom out.png [thr]"""
import sys, numpy as np, shutil, os
import headlib, grid
a = sys.argv
box = tuple(int(v) for v in a[1:5]); z = float(a[5]); thr = float(a[7]) if len(a) > 7 else 5.0
art = headlib.load_art(); fg = np.load('mask.npy')
diff = headlib.cached_diff(art, fg)
m = headlib.refine_mask(fg, diff, box, thr)
print(grid.render(box, z, a[6], mask_edge=True, mask=m))
