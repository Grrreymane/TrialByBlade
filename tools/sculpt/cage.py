"""一块面一块面地搭：点有名字，面写点的名字，左右一样的只写右边。原画上哪里有一道棱，这里就有一条边。"""
import numpy as np, kit
class Frame:
    """一个人在三张原画里的位置。量点一律用侧面图的像素 (x, y) 加离中线多远 z；这里换成米，也管从正面图、背面图量来的多边形怎么落到身上。
    ox：侧面图里身子中线的横坐标；front：正面图 u = u0 + a (x - x0) - b z，v = v0 + c (y - y0) + d (x - x0)；back：背面图 u = cx + z，v = y + cy。"""
    def __init__(s, ox, front, back, oy=855, S=430): s.ox, s.oy, s.S, s.f, s.b = ox, oy, S, front, back
    def __call__(s, x, y, z=0): return ((x - s.ox) / s.S, (s.oy - y) / s.S, z / s.S)
    def px(s, V): V = np.asarray(V, float); return V[:, 0] * s.S + s.ox, s.oy - V[:, 1] * s.S, V[:, 2] * s.S
    def front(s, V): x, y, z = s.px(V); u0, x0, a, b, v0, y0, c, d = s.f; return u0 + a * (x - x0) - b * z, v0 + c * (y - y0) + d * (x - x0), x * b + z * a
    def side(s, V): x, y, z = s.px(V); return x, y, z
    def back(s, V): x, y, z = s.px(V); return s.b[0] + z, y + s.b[1], -x
    def paint(s, p, poly, color, **k):
        """照正面图上的多边形上色（u, v 是正面图的像素）。"""
        u0, x0, a, b, v0, y0, c, d = s.f; S = s.S; q = [(u - u0 - a * (s.ox - x0), v - v0 - c * (s.oy - y0) - d * (s.ox - x0)) for u, v in poly]; kit.paint(p, q, ((a * S, 0, -b * S), (d * S, -c * S, 0)), color, **{'facing': (1, .3, .2), 'fmin': .05, **k})
    def paint_side(s, p, poly, color, **k): kit.paint(p, [((x - s.ox) / s.S, (s.oy - y) / s.S) for x, y in poly], ('x', 'y'), color, **{'facing': (0, .2, 1), 'fmin': .1, **k})
    def paint_back(s, p, poly, color, **k): kit.paint(p, [((u - s.b[0]) / s.S, (s.oy - v + s.b[1]) / s.S) for u, v in poly], ('z', 'y'), color, **{'facing': (-1, .3, 0), 'fmin': .1, 'depth': ((-1, 0, 0), .02, 9), **k})
    def on(s, plane, uv, lift=0.): return [s(*p) for p in s.onto(plane, uv, lift)]
    def onto(s, plane, uv, lift=0.):
        """正面图上的点落到 plane 三个点定的平面上，再往外抬 lift 像素；返回像素坐标，on 返回米。"""
        A, B, C = (np.array(p, float) for p in plane); n = np.cross(B - A, C - A); n /= np.linalg.norm(n); n = -n if n[0] < 0 else n; u0, x0, a, b, v0, y0, c, d = s.f; o = []
        for u, v in uv: p = np.linalg.solve([[a, 0, -b], [d, c, 0], n], [u - u0 + a * x0, v - v0 + c * y0 + d * x0, n @ A]); o.append(tuple(p + n * lift))
        return o
class Cage:
    """put(x, y, z) 把量来的坐标换成米。点写 {名字: (x, y, z)}；z 是离中线多远，中线上的写 0。"""
    def __init__(s, put): s.put, s.v, s.f = put, {}, []
    def at(s, **k): s.v.update(k); return s
    def face(s, color, *polys):
        """polys：每个是一串点的名字（'a b c d'），按一圈的顺序；四个点以上从第一个点切成扇形。"""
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
            i = i[::-1] if flip[k] else i; F += [(i[0], i[m], i[m + 1]) for m in range(1, len(i) - 1)]; C += [c] * (len(i) - 2)
        return V, np.array(F), np.array(C, object)
    def add(s, M, name, bone, inside=None, mirror=True): V, F, C = s.mesh(inside); return M.add(name, V, F, C, bone, mirror=mirror)
def band(M, name, put, outer, inner, color, bone, axis=(400, 0), lift=2., thick=6., mirror=False):
    """领子：外沿、里沿各一串点（一样多），一段一块平面，边上有厚度。往外 = 离开 axis (前后, 左右) 那根竖轴。"""
    R = []
    for a, b in zip(outer, inner):
        o = []
        for p, k in ((a, lift - thick), (a, lift), (b, lift), (b, lift - thick)): d = np.array([p[0] - axis[0], 0, p[2] - axis[1]], float); d /= max(np.linalg.norm(d), 1e-6); o.append(put(*(np.array(p, float) + d * k)))
        R.append(o)
    V, F, L = kit.rings(R); return M.add(name, V, F, color, bone, mirror=mirror)
