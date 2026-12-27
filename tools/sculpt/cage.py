"""一块面一块面地搭：点有名字，面写点的名字，左右一样的只写右边。原画上哪里有一道棱，这里就有一条边。"""
import numpy as np, kit
def shot(turn, down, zoom, at, to):
    """正面图的镜头：头转过去 turn 度、从上往下看 down 度、放大 zoom 倍，侧面图上中线的 at 这一点落在正面图的 to。
    只有这几个数，所以是一个真镜头：游戏里转到这个角度看，就是原画那张脸。"""
    t, p = np.radians([turn, down]); return to[0], at[0], zoom * np.sin(t), zoom * np.cos(t), to[1], at[1], zoom * np.cos(p), zoom * np.sin(p) * np.cos(t), zoom * np.sin(p) * np.sin(t)
class Frame:
    """一个人在三张原画里的位置。量点一律用侧面图的像素 (x, y) 加离中线多远 z；这里换成米，也管从正面图、背面图量来的多边形怎么落到身上。
    ox：侧面图里身子中线的横坐标；front：正面图 u = u0 + a (x - x0) - b z，v = v0 + c (y - y0) + d (x - x0) + e z；back：背面图 u = cx + z，v = y + cy。"""
    def __init__(s, ox, front, back, oy=855, S=430): s.ox, s.oy, s.S, s.f, s.b = ox, oy, S, (*front, 0)[:9], back
    def __call__(s, x, y, z=0): return ((x - s.ox) / s.S, (s.oy - y) / s.S, z / s.S)
    def px(s, V): V = np.asarray(V, float); return V[:, 0] * s.S + s.ox, s.oy - V[:, 1] * s.S, V[:, 2] * s.S
    def front(s, V): x, y, z = s.px(V); u0, x0, a, b, v0, y0, c, d, e = s.f; return u0 + a * (x - x0) - b * z, v0 + c * (y - y0) + d * (x - x0) + e * z, x * b + z * a
    def side(s, V): x, y, z = s.px(V); return x, y, z
    def see(s, u, v, x):
        """正面图上看见的一点 (u, v)，侧面图里它在前后哪儿 x：返回 (x, y, z)。脸要像，脸上的点就都这么写。"""
        u0, x0, a, b, v0, y0, c, d, e = s.f; z = (u0 + a * (x - x0) - u) / b; return (x, y0 + (v - v0 - d * (x - x0) - e * z) / c, z)
    def mid(s, v, x): u0, x0, a, b, v0, y0, c, d, e = s.f; return (x, y0 + (v - v0 - d * (x - x0)) / c, 0)  # 中线上的一点
    def back(s, V): x, y, z = s.px(V); return s.b[0] + z, y + s.b[1], -x
    def paint(s, p, poly, color, **k):
        """照正面图上的多边形上色（u, v 是正面图的像素）。"""
        u0, x0, a, b, v0, y0, c, d, e = s.f; S = s.S; q = [(u - u0 - a * (s.ox - x0), v - v0 - c * (s.oy - y0) - d * (s.ox - x0)) for u, v in poly]; kit.paint(p, q, ((a * S, 0, -b * S), (d * S, -c * S, e * S)), color, **{'facing': (1, .3, .2), 'fmin': .05, **k})
    def paint_side(s, p, poly, color, **k): kit.paint(p, [((x - s.ox) / s.S, (s.oy - y) / s.S) for x, y in poly], ('x', 'y'), color, **{'facing': (0, .2, 1), 'fmin': .1, **k})
    def paint_back(s, p, poly, color, **k): kit.paint(p, [((u - s.b[0]) / s.S, (s.oy - v + s.b[1]) / s.S) for u, v in poly], ('z', 'y'), color, **{'facing': (-1, .3, 0), 'fmin': .1, 'depth': ((-1, 0, 0), .02, 9), **k})
    def on(s, plane, uv, lift=0.): return [s(*p) for p in s.onto(plane, uv, lift)]
    def flat(s, plane, xy):
        """侧面图上的点落到 plane 那块平面上：返回 [(x, y, z)]。"""
        A, B, C = (np.array(p, float) for p in plane); n = np.cross(B - A, C - A); return [(x, y, float(A[2] - (n[0] * (x - A[0]) + n[1] * (y - A[1])) / n[2])) for x, y in xy]
    def onto(s, plane, uv, lift=0.):
        """正面图上的点落到 plane 三个点定的平面上，再往外抬 lift 像素；返回像素坐标，on 返回米。"""
        A, B, C = (np.array(p, float) for p in plane); n = np.cross(B - A, C - A); n /= np.linalg.norm(n); n = -n if n[0] < 0 else n; u0, x0, a, b, v0, y0, c, d, e = s.f; o = []
        for u, v in uv: p = np.linalg.solve([[a, 0, -b], [d, c, e], n], [u - u0 + a * x0, v - v0 + c * y0 + d * x0, n @ A]); o.append(tuple(p + n * lift))
        return o
def cut(Q):
    """一圈点切成三角形，凹的也行。返回 [(i, j, k)]，方向跟着点的顺序。"""
    Q = np.asarray(Q, float); n = len(Q); idx = list(range(n)); m = sum(np.cross(Q[i] - Q[0], Q[(i + 1) % n] - Q[0]) for i in range(1, n - 1)); m /= max(np.linalg.norm(m), 1e-12); T = []; X = lambda a, b, c: np.cross(b - a, c - a) @ m
    while len(idx) > 3:
        best = None
        for k in range(len(idx)):
            a, b, c = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]; ar = X(Q[a], Q[b], Q[c])
            if ar <= 1e-12 or any(X(Q[a], Q[b], Q[p]) > 1e-12 and X(Q[b], Q[c], Q[p]) > 1e-12 and X(Q[c], Q[a], Q[p]) > 1e-12 for p in idx if p not in (a, b, c)): continue
            w = ar / max(np.linalg.norm(Q[b] - Q[a]), np.linalg.norm(Q[c] - Q[b]), np.linalg.norm(Q[a] - Q[c])) ** 2
            if best is None or w > best[0]: best = (w, k, (a, b, c))
        if best is None: return T + [(idx[0], idx[k], idx[k + 1]) for k in range(1, len(idx) - 1)]
        T.append(best[2]); del idx[best[1]]
    return T + [tuple(idx)]
class Cage:
    """put(x, y, z) 把量来的坐标换成米。点写 {名字: (x, y, z)}；z 是离中线多远，中线上的写 0。"""
    def __init__(s, put): s.put, s.v, s.f = put, {}, []
    def at(s, **k): s.v.update(k); return s
    def face(s, color, *polys):
        """polys：每个是一串点的名字（'a b c d'），按一圈的顺序；四个点以上自动切开，凹的也行。"""
        for q in polys: s.f.append((color, q.split()))
        return s
    def tuft(s, name, a, b, tip, color='fur', under='dark', out=4., sink=5., axis=(0, 0)):
        """一绺尖毛：a、b 是根上两角（点名或坐标），tip 是尖，当中鼓出来 out，背面缩进去 sink（像素，离开 axis (x, z) 那根竖轴算）。"""
        g = lambda q: np.array(s.v[q] if isinstance(q, str) else q, float); A, B, T = g(a), g(b), g(tip); m = A * .36 + B * .36 + T * .28; h = np.array([m[0] - axis[0], 0, m[2] - axis[1]]); h /= max(np.linalg.norm(h), 1e-6)
        s.at(**{name + 'a': tuple(A), name + 'b': tuple(B), name + 't': tuple(T), name + 'r': tuple(m + h * out), name + 'u': tuple(m - h * sink)}); n = name
        return s.face(color, f'{n}a {n}r {n}t', f'{n}r {n}b {n}t', f'{n}a {n}b {n}r').face(under, f'{n}a {n}t {n}u', f'{n}b {n}u {n}t')
    def mesh(s, inside=None):
        """返回 V, F, 颜色。inside：里头的一点，用来认哪边朝外。"""
        n = list(s.v); V = np.array([s.put(*s.v[k]) for k in n]); P = []; o = np.array(s.put(*inside)) if inside is not None else V.mean(0) * [1, 1, .35]
        for c, q in s.f:
            i = [n.index(k) for k in q]; T = [(i[0], i[k], i[k + 1]) for k in range(1, len(i) - 1)]; nrm = sum(np.cross(V[b] - V[a], V[d] - V[a]) for a, b, d in T); d = V[i].mean(0) - o; P.append([c, i, nrm @ d / max(np.linalg.norm(nrm) * np.linalg.norm(d), 1e-12)])
        # 最有把握的那一面按 inside 定朝向，挨着的一面跟一面：凹进去的地方（耳朵里头）光看 inside 会认反
        E = {}; flip = {}
        for k, (_, i, _) in enumerate(P):
            for a, b in zip(i, i[1:] + i[:1]): E.setdefault((min(a, b), max(a, b)), []).append((k, a < b))
        for k0 in sorted(range(len(P)), key=lambda k: -abs(P[k][2])):
            if k0 in flip: continue
            flip[k0] = P[k0][2] < 0; todo = [k0]
            while todo:
                k = todo.pop(); i = P[k][1]
                for a, b in zip(i, i[1:] + i[:1]):
                    e = E[(min(a, b), max(a, b))]
                    if len(e) == 2:
                        (x, p), (y, q) = e; j = y if x == k else x
                        if j not in flip: flip[j] = flip[k] ^ (p == q); todo.append(j)
        F, C = [], []
        for k, (c, i, _) in enumerate(P):
            i = i[::-1] if flip[k] else i; T = [(0, 1, 2), (0, 2, 3)][:len(i) - 2] if len(i) < 5 else cut(V[i]); F += [tuple(i[m] for m in t) for t in T]; C += [c] * len(T)
        return V, np.array(F), np.array(C, object)
    def add(s, M, name, bone, inside=None, mirror=True): V, F, C = s.mesh(inside); return M.add(name, V, F, C, bone, mirror=mirror)
def reach(on, A, D):
    """从 A 往 D 看，最远在多远处碰到这些零件的面（碰不到是 0）。"""
    T = np.concatenate([p['V'][p['F']] for p in on]); a, u, v = T[:, 0], T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]; r = np.zeros(len(A))
    for i, (o, d) in enumerate(zip(A, D)):
        h = np.cross(d, v); k = np.einsum('ij,ij->i', u, h); ok = abs(k) > 1e-12; k = np.where(ok, k, 1); s = (o - a); m = np.einsum('ij,ij->i', s, h) / k; q = np.cross(s, u); n = q @ d / k; t = np.einsum('ij,ij->i', v, q) / k
        t = t[ok & (m >= -1e-6) & (n >= -1e-6) & (m + n <= 1 + 1e-6) & (t > 0)]; r[i] = t.max() if len(t) else 0
    return r
def band(M, name, put, outer, inner, color, bone, axis=(400, 0), lift=2., thick=6., mirror=False, on=None, sub=3, slack=30.):
    """领子：外沿、里沿各一串点（一样多），一段一块平面，边上有厚度。往外 = 离开 axis (前后, 左右) 那根竖轴。on：贴在这些零件外面，哪里会扎进去就往外让一点。"""
    A, B = np.asarray(outer, float), np.asarray(inner, float)
    if on is not None: t = np.linspace(0, len(A) - 1, (len(A) - 1) * sub + 1); A, B = ([[np.interp(k, np.arange(len(Q)), Q[:, j]) for j in range(3)] for k in t] for Q in (A, B)); A, B = np.array(A), np.array(B)
    cols = [A, (A + B) / 2, B] if on is not None else [A, B]; O = []
    for Q in cols:
        d = np.stack([Q[:, 0] - axis[0], np.zeros(len(Q)), Q[:, 2] - axis[1]], 1); r = np.maximum(np.linalg.norm(d, axis=1), 1e-6)[:, None]; d /= r
        if on is not None:
            C = Q - d * r; o = np.array([put(*p) for p in C]); w = np.array([put(*p) for p in Q]); e = w - o; l = np.maximum(np.linalg.norm(e, axis=1), 1e-9); k = r[:, 0] / l; h = reach(on, o, e / l[:, None]) * k; r = np.where((h > r[:, 0]) & (h < r[:, 0] + slack), h, r[:, 0])[:, None]
        O.append((Q - d * np.maximum(np.linalg.norm(Q[:, [0, 2]] - axis, axis=1), 1e-6)[:, None], d, r))
    at = lambda c, i, k: put(*(c[0][i] + c[1][i] * (c[2][i] + k)))
    R = [[at(O[0], i, lift - thick), *[at(c, i, lift) for c in O], at(O[-1], i, lift - thick)] for i in range(len(A))]
    V, F, L = kit.rings(R); return M.add(name, V, F, color, bone, mirror=mirror)
