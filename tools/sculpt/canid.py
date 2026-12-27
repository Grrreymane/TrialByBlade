"""头上的零件：眼睛、一撮毛。"""
import numpy as np, kit
from kit import hull
def tuft(root, tip, w, t, up=(0, 1, 0), bend=0.):
    """一撮毛：根上一个菱形，尖上一点。w 宽，t 厚。"""
    root, tip = np.asarray(root, float), np.asarray(tip, float); d = tip - root; L = np.linalg.norm(d); d /= L; n = np.asarray(up, float); n = n - (n @ d) * d; n /= np.linalg.norm(n); s = np.cross(d, n); m = root + d * L * .38
    return hull([root + s * w * .42, root - s * w * .42, root + n * t * .8, root - n * t * .5, m + s * w * .5 + n * t * .1, m - s * w * .5 + n * t * .1, m + n * t * (.9 + bend), tip])
def eye(M, P, rim, iris, pupil, glint, bone='head', lift=(.022, .014, .014, .009), colors=('line', 'iris', 'line', 'white')):
    """黑框、虹膜、瞳孔、高光：四片叠着的平面。各是侧面看的一圈点。"""
    for n, q, t, c in zip(('eye', 'iris', 'pupil', 'glint'), (rim, iris, pupil, glint), lift, colors):
        if q: M.add(n, *kit.flat_poly(P.pts(*q)[::-1], t), c, bone, mirror=True)
