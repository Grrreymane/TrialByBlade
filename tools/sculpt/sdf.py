"""用距离函数捏形状：一堆圆柱、椭球、放样的筒揉在一起，再取表面。身架坐标 x 前 y 上 z 右，单位米。
每个形状是函数 f(P)->到表面的距离（里面是负的），带一个大致的范围 lo/hi。"""
import numpy as np
F = np.float32

class S:
    def __init__(self, f, lo, hi): self.f, self.lo, self.hi = f, np.asarray(lo, float), np.asarray(hi, float)
    def __call__(self, P): return self.f(P)
    def __or__(self, o): return union(self, o)
    def __sub__(self, o): return cut(self, o)
    def __and__(self, o): return both(self, o)

def _box(pts, r):
    pts = np.atleast_2d(np.asarray(pts, float)); r = np.max(r)
    return pts.min(0) - r, pts.max(0) + r

def ball(c, r): c = np.asarray(c, F); return S(lambda P: np.linalg.norm(P - c, axis=1) - F(r), c - r, c + r)

def rot(rx=0, ry=0, rz=0):
    a, b, c = np.radians([rx, ry, rz])
    X = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])
    Y = np.array([[np.cos(b), 0, np.sin(b)], [0, 1, 0], [-np.sin(b), 0, np.cos(b)]])
    Z = np.array([[np.cos(c), -np.sin(c), 0], [np.sin(c), np.cos(c), 0], [0, 0, 1]])
    return Y @ X @ Z

def ell(c, r, R=None):
    c = np.asarray(c, F); r = np.asarray(r, F); R = np.eye(3) if R is None else R; Ri = R.astype(F)
    def f(P):
        q = (P - c) @ Ri
        k0 = np.linalg.norm(q / r, axis=1); k1 = np.linalg.norm(q / (r * r), axis=1)
        return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
    m = r.max(); return S(f, c - m, c + m)

def cap(a, b, ra, rb=None):
    rb = ra if rb is None else rb; a, b = np.asarray(a, F), np.asarray(b, F); d = b - a; L2 = float(d @ d)
    def f(P):
        t = np.clip((P - a) @ d / L2, 0, 1)
        return np.linalg.norm(P - a - t[:, None] * d, axis=1) - (ra + (rb - ra) * t)
    lo, hi = _box([a, b], max(ra, rb)); return S(f, lo, hi)

def box(c, h, R=None, r=0.0):
    c = np.asarray(c, F); h = np.asarray(h, F) - F(r); R = np.eye(3) if R is None else R; Ri = R.astype(F)
    def f(P):
        q = np.abs((P - c) @ Ri) - h
        return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - F(r)
    m = float(np.linalg.norm(h) + r); return S(f, c - m, c + m)

def catmull(pts, n):
    """折线过点插值成 n 段（最后一维随便几列）。"""
    P = np.asarray(pts, float)
    if len(P) == 2: return P[0] + (P[1] - P[0]) * np.linspace(0, 1, n + 1)[:, None]
    Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); out = []
    seg = len(P) - 1; per = max(1, int(round(n / seg)))
    for i in range(seg):
        p0, p1, p2, p3 = Q[i:i + 4]
        for t in np.arange(per) / per:
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(P[-1]); return np.array(out)

def tube(path, up=(0, 1, 0), n=24, power=2.0, flat=False):
    """沿一条线放样。path 每行 [x,y,z, ru, rv]：rv 是朝 up 那边的半径，ru 是横着的。power 越大截面越方。flat：两头切平。"""
    path = np.asarray(path, float)
    if path.shape[1] == 4: path = np.hstack([path, path[:, 3:4]])
    Q = catmull(path, n); C, Ru, Rv = Q[:, :3], np.maximum(Q[:, 3], 1e-4), np.maximum(Q[:, 4], 1e-4)
    T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
    up = np.asarray(up, float); V = up - (T @ up)[:, None] * T; V /= np.maximum(np.linalg.norm(V, axis=1), 1e-6)[:, None]; U = np.cross(T, V)
    def f(P):
        best = np.full(len(P), 1e9, F)
        for i in range(len(C) - 1):
            a, d = C[i].astype(F), (C[i + 1] - C[i]).astype(F); L2 = float(d @ d)
            if L2 < 1e-12: continue
            t0 = (P - a) @ d / L2; t = np.clip(t0, 0, 1); q = P - a - t[:, None] * d
            u = q @ U[i].astype(F); v = q @ V[i].astype(F); w = np.where((t0 < 0) | (t0 > 1), q @ T[i].astype(F), 0)
            ru = Ru[i] + (Ru[i + 1] - Ru[i]) * t; rv = Rv[i] + (Rv[i + 1] - Rv[i]) * t
            g = (np.abs(u / ru) ** power + np.abs(v / rv) ** power) ** (1 / power); l = np.hypot(u, v)
            dr = np.where(g > 1e-4, l * (1 - 1 / np.maximum(g, 1e-4)), -np.minimum(ru, rv))
            dd = np.where(w != 0, np.maximum(np.hypot(np.maximum(dr, 0), w), np.minimum(dr, 0) + np.abs(w)), dr) if not flat else np.maximum(dr, np.abs(w))
            np.minimum(best, dd, out=best)
        return best
    lo, hi = _box(C, max(Ru.max(), Rv.max())); return S(f, lo, hi)

def column(rows, seg=None):
    """竖着的身子：rows 每行 [y, 前x, 后x, 半宽z, 方不方(2 圆 4 方), 前后重心偏(可省)]。上下切平。"""
    R = np.array([r if len(r) > 5 else list(r) + [0.0] for r in rows], float); R = R[np.argsort(R[:, 0])]
    ys = R[:, 0]; fine = np.linspace(ys[0], ys[-1], 160)
    from scipy.interpolate import PchipInterpolator
    I = PchipInterpolator(ys, R[:, 1:], axis=0)(fine)
    def f(P):
        y = P[:, 1]; g = lambda k: np.interp(y, fine, I[:, k]).astype(F)
        fx, bx, hz, pw = g(0), g(1), g(2), g(3); cx = (fx + bx) / 2 + g(4); x = P[:, 0] - cx
        rx = np.where(x > 0, fx - cx, cx - bx)
        k = (np.abs(x / rx) ** pw + np.abs(P[:, 2] / hz) ** pw) ** (1 / pw); l = np.hypot(x, P[:, 2])
        dr = np.where(k > 1e-3, l * (1 - 1 / np.maximum(k, 1e-3)), -np.minimum(rx, hz))
        return np.maximum(dr * 0.9, np.maximum(ys[0] - y, y - ys[-1]))
    return S(f, [R[:, 2].min(), ys[0], -R[:, 3].max()], [R[:, 1].max(), ys[-1], R[:, 3].max()])

def prism(poly, o, ex, ey, half, r=0.0):
    """平面多边形（ex、ey 张成的面里的坐标）往两边各长出 half。"""
    poly = np.asarray(poly, F); o = np.asarray(o, F); ex = np.asarray(ex, F); ex = ex / np.linalg.norm(ex); ey = np.asarray(ey, F); ey = ey - (ey @ ex) * ex; ey /= np.linalg.norm(ey); ez = np.cross(ex, ey)
    def f(P):
        q = P - o; x, y, z = q @ ex, q @ ey, q @ ez
        d = np.full(len(P), 1e9, F); s = np.ones(len(P), F); n = len(poly); j = n - 1
        for i in range(n):
            e = poly[j] - poly[i]; wx, wy = x - poly[i][0], y - poly[i][1]
            t = np.clip((wx * e[0] + wy * e[1]) / (e @ e), 0, 1); d = np.minimum(d, (wx - e[0] * t) ** 2 + (wy - e[1] * t) ** 2)
            c1 = y >= poly[i][1]; c2 = y < poly[j][1]; c3 = e[0] * wy > e[1] * wx; s = np.where((c1 & c2 & c3) | (~c1 & ~c2 & ~c3), -s, s); j = i
        d2 = s * np.sqrt(d) + r; dz = np.abs(z) - half + r
        return np.minimum(np.maximum(d2, dz), 0) + np.hypot(np.maximum(d2, 0), np.maximum(dz, 0)) - r
    W = o + poly @ np.stack([ex, ey]); lo, hi = _box(W, half + 0.001); return S(f, lo, hi)

def _lohi(a, b): return np.minimum(a.lo, b.lo), np.maximum(a.hi, b.hi)
def smin(a, b, k): h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def union(*s, k=0.0):
    lo = np.min([x.lo for x in s], 0); hi = np.max([x.hi for x in s], 0)
    def f(P):
        d = s[0](P)
        for x in s[1:]: e = x(P); d = smin(d, e, k) if k else np.minimum(d, e)
        return d
    return S(f, lo - k * 0.3, hi + k * 0.3)
def cut(a, b, k=0.0):
    return S(lambda P: -smin(-a(P), b(P), k) if k else np.maximum(a(P), -b(P)), a.lo, a.hi)
def both(a, b, k=0.0):
    return S(lambda P: -smin(-a(P), -b(P), k) if k else np.maximum(a(P), b(P)), np.maximum(a.lo, b.lo), np.minimum(a.hi, b.hi))
def grow(a, r): return S(lambda P: a(P) - r, a.lo - r, a.hi + r)
def bump(a, g, m=0.03):
    """g(P) 是往外鼓多少米。"""
    return S(lambda P: a(P) - g(P), a.lo - m, a.hi + m)
def warp(a, w, m=0.1): return S(lambda P: a(w(P)), a.lo - m, a.hi + m)
def half(n, d):
    """平面 n·p<=d 那一半。"""
    n = np.asarray(n, F); n = n / np.linalg.norm(n); return S(lambda P: P @ n - F(d), [-9] * 3, [9] * 3)
def mirror(a): return S(lambda P: a(P * np.array([1, 1, -1], F)), a.lo * [1, 1, 0] + [0, 0, -a.hi[2]], a.hi * [1, 1, 0] + [0, 0, -a.lo[2]])

def surface(s, h=0.007, pad=2):
    """取表面：三角网 (V, F)，面朝外。"""
    from skimage.measure import marching_cubes
    lo = s.lo - h * pad; hi = s.hi + h * pad; n = np.ceil((hi - lo) / h).astype(int) + 1
    xs = [lo[i] + h * np.arange(n[i]) for i in range(3)]
    D = np.empty(n, F); yy, zz = np.meshgrid(xs[1], xs[2], indexing='ij'); m = yy.size
    B = max(1, 400000 // m)
    for i in range(0, n[0], B):
        x = xs[0][i:i + B]; P = np.empty((len(x) * m, 3), F); P[:, 0] = np.repeat(x, m); P[:, 1] = np.tile(yy.ravel(), len(x)); P[:, 2] = np.tile(zz.ravel(), len(x))
        D[i:i + B] = s(P).reshape(len(x), n[1], n[2])
    V, Fa, _, _ = marching_cubes(D, 0.0, spacing=(h, h, h)); V = V + lo
    # 朝外
    a, b, c = V[Fa[:, 0]], V[Fa[:, 1]], V[Fa[:, 2]]
    if np.einsum('ij,ij->i', a, np.cross(b, c)).sum() < 0: Fa = Fa[:, ::-1]
    return V, Fa
