"""狼和狐狸的头：同一套凿法，量的点不一样。点是侧面图的像素 (横, 竖, 离中线多少像素)。"""
import numpy as np, kit
from kit import hull
class Px:
    """侧面图、背面图上的像素 → 身架坐标。k：整个头放大多少（绕脖子）。"""
    def __init__(s, ox, oy=855, scale=430., about=None, k=1.0): s.ox, s.oy, s.s, s.a, s.k = ox, oy, scale, about, k
    def __call__(s, u, v, z=0):
        p = np.array([(u - s.ox) / s.s, (s.oy - v) / s.s, z / s.s])
        return tuple(p if s.a is None else np.array(s.a) + (p - s.a) * s.k)
    def pts(s, *a): return [s(*x) for x in a]
    def both(s, *a): return [s(*x) for x in a] + [s(x[0], x[1], -x[2]) for x in a if len(x) > 2 and x[2]]
def tuft(root, tip, w, t, up=(0, 1, 0), bend=0.):
    """一撮毛：根上一个菱形，尖上一点。w 宽，t 厚。"""
    root, tip = np.asarray(root, float), np.asarray(tip, float); d = tip - root; L = np.linalg.norm(d); d /= L; n = np.asarray(up, float); n = n - (n @ d) * d; n /= np.linalg.norm(n); s = np.cross(d, n); m = root + d * L * .38
    return hull([root + s * w * .42, root - s * w * .42, root + n * t * .8, root - n * t * .5, m + s * w * .5 + n * t * .1, m - s * w * .5 + n * t * .1, m + n * t * (.9 + bend), tip])
def ruff(M, name, rows, color, bone='head', seed=2):
    """一层层往下盖的毛：rows 每层 (高, 前后半径, 左右半径, 圆心前后, 几撮, 从哪转到哪(度，0 正后方), 多长, 往下垂几成, 宽, 厚)。"""
    g = np.random.default_rng(seed); k = 0
    for y, rx, rz, cx, n, a0, a1, L, drop, w, t in rows:
        for a in np.linspace(a0, a1, n):
            r = np.radians(a); o = np.array([-np.cos(r), 0, np.sin(r)]); base = np.array([cx, y, 0]) + o * [rx, 0, rz]; q = 1 + g.uniform(-.13, .13); tip = base + (o * (1 - drop) + [0, -drop, 0]) / np.hypot(1 - drop, drop) * L * q
            if a and abs(a) != 180: M.add(f'{name}{k}', *tuft(base - o * .02, tip, w * q, t, up=o + [0, .4, 0]), color if isinstance(color, str) else color[k % len(color)], bone, mirror=a0 == 0)
            else: M.add(f'{name}{k}', *tuft(base - o * .02, tip, w * q, t, up=o + [0, .4, 0]), color if isinstance(color, str) else color[0], bone)
            k += 1
def eye(M, P, rim, iris, pupil, glint, bone='head', lift=(.022, .014, .014, .009), colors=('line', 'iris', 'line', 'white')):
    """黑框、虹膜、瞳孔、高光：四片叠着的平面。各是侧面看的一圈点。"""
    for n, q, t, c in zip(('eye', 'iris', 'pupil', 'glint'), (rim, iris, pupil, glint), lift, colors):
        if q: M.add(n, *kit.flat_poly(P.pts(*q)[::-1], t), c, bone, mirror=True)
def build(M, P, H, dark='dark'):
    """H：各块的点。"""
    B = 'head'
    for name, (q, c, side) in H['blocks'].items(): M.add(name, *hull(P.pts(*q) if side else P.both(*q)), c, B, mirror=side)
    e = H['ear']; o = np.array(P(*e['root'])); up = np.array(P(*e['tip'])) - o; V, F, L = kit.ear(o, up, e['fwd'], e['outline'], e['depth'], rim=e.get('rim', .72), bulge=.35)
    M.add('ear', V, F, np.where(L == 'in', e['colors'][0], np.where(L == 'back', e['colors'][2], e['colors'][1])), B, mirror=True)
    eye(M, P, *H['eye'])
