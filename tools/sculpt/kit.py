"""零件：把捏好的形状变成一片片的低面网格；凸多面体；沿线切开上色；环境光遮蔽；拼成一个人。"""
import bpy, bmesh, numpy as np
from scipy.spatial import ConvexHull
import sdf

def _obj(V, F):
    me = bpy.data.meshes.new('t'); me.from_pydata(np.asarray(V).tolist(), [], np.asarray(F).tolist()); me.update()
    o = bpy.data.objects.new('t', me); bpy.context.collection.objects.link(o); return o
def _take(o, mods=True):
    dg = bpy.context.evaluated_depsgraph_get(); e = o.evaluated_get(dg) if mods else o; me = e.to_mesh(); me.calc_loop_triangles()
    V = np.array([v.co[:] for v in me.vertices]); F = np.array([t.vertices[:] for t in me.loop_triangles], int)
    if mods: e.to_mesh_clear()
    me2 = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(me2); return V, F

def lowpoly(s, tris, h=0.007, sym=False, smooth=0):
    """捏好的形状 → 大约 tris 个三角形。sym：左右对称地减。"""
    V, F = sdf.surface(s, h) if isinstance(s, sdf.S) else s
    o = _obj(V, F)
    if smooth: m = o.modifiers.new('s', 'SMOOTH'); m.iterations = smooth; m.factor = 0.5
    d = o.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, tris / len(F)); d.use_collapse_triangulate = True
    if sym: d.use_symmetry = True; d.symmetry_axis = 'Z'
    return _take(o)

def hull(pts):
    """这些点的凸包：平平整整的几个面。"""
    P = np.asarray(pts, float); H = ConvexHull(P); F = H.simplices.copy(); n = H.equations[:, :3]
    a, b, c = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]; flip = np.einsum('ij,ij->i', np.cross(b - a, c - a), n) < 0; F[flip] = F[flip][:, ::-1]
    used = np.unique(F); re = np.full(len(P), -1); re[used] = np.arange(len(used)); return P[used], re[F]

class Mesh:
    """攒起来的一堆零件：顶点、三角形、每个三角形的颜色号、每个顶点跟哪几根骨头。"""
    def __init__(s): s.parts = []
    def add(s, name, V, F, color, bone='body', mirror=False):
        """mirror：只做右边（+z）这一件，左边那件是镜像（存一份，用的时候翻过去）。"""
        V = np.asarray(V, float); F = np.asarray(F, int)
        C = np.asarray(color) if not isinstance(color, str) else np.array([color] * len(F), object)
        p = dict(name=name, V=V, F=F, C=C, bone=bone, mirror=mirror); s.parts.append(p); return p
    def count(s): return sum(len(p['F']) * (2 if p['mirror'] else 1) for p in s.parts)
def twin(p):
    """右边那件翻成左边的。"""
    b = p['bone']; return dict(p, V=p['V'] * [1, 1, -1], F=p['F'][:, ::-1], bone=(lambda P: flip_bones(b(P * [1, 1, -1]))) if callable(b) else flip_name(b), mirror=False)
def expand(parts): return [q for p in parts for q in ((p, twin(p)) if p['mirror'] else (p,))]
def flip_name(b): return b[:-1] + {'R': 'L', 'L': 'R'}[b[-1]] if b[-1] in 'RL' else b
def flip_bones(w): return [{flip_name(k): v for k, v in d.items()} for d in w]

def paint(p, poly, axes, color, facing=None, only=None, depth=None, fmin=0.02):
    """沿多边形的边把三角形切开，里面的换颜色。axes: (取哪根轴当横, 哪根当竖) 或两个向量；facing：只管朝这边的面（向量）；only：只改原来是这些颜色的；depth: (向量, 近, 远)。"""
    E = {'x': [1, 0, 0], 'y': [0, 1, 0], 'z': [0, 0, 1], '-z': [0, 0, -1], '-x': [-1, 0, 0]}
    ex, ey = [np.array(E[a] if isinstance(a, str) else a, float) for a in axes]; Q = np.asarray(poly, float)
    if np.sum(Q[:, 0] * np.roll(Q[:, 1], -1) - np.roll(Q[:, 0], -1) * Q[:, 1]) < 0: Q = Q[::-1]
    V, F, C = [list(map(tuple, p['V'])), [tuple(f) for f in p['F']], list(p['C'])]
    fac = None if facing is None else np.asarray(facing, float)
    def ok(f):
        a, b, c = (np.array(V[i]) for i in f); n = np.cross(b - a, c - a); l = np.linalg.norm(n)
        if l < 1e-12: return False
        if fac is not None and n @ fac / l <= fmin: return False
        if depth is not None: d = (a + b + c) / 3 @ np.asarray(depth[0], float); return depth[1] <= d <= depth[2]
        return True
    # 耳切成三角形，每个三角形是凸的，一个个切
    for tri in ears(Q):
        T = Q[list(tri)]; cache = {}
        lines = []
        for i in range(3):
            a, b = T[i], T[(i + 1) % 3]; e = b - a; n = np.array([-e[1], e[0]]); n /= np.linalg.norm(n); lines.append((n, n @ a))
        lo, hi = T.min(0), T.max(0)
        F2, C2 = [], []
        for f, c in zip(F, C):
            uv = np.array([[np.dot(V[i], ex), np.dot(V[i], ey)] for i in f])
            if c == color or (only and c not in only) or (uv.max(0) < lo).any() or (uv.min(0) > hi).any() or not ok(f): F2.append(f); C2.append(c); continue
            inside = [f]; out = []
            for li, (n, k) in enumerate(lines):
                nxt = []
                for g in inside:
                    d = [np.dot(V[i], ex) * n[0] + np.dot(V[i], ey) * n[1] - k for i in g]
                    d = [0 if abs(x) < 1e-6 else x for x in d]
                    if min(d) >= 0: nxt.append(g); continue
                    if max(d) <= 0: out.append(g); continue
                    A, B = [], []
                    for i in range(3):
                        j = (i + 1) % 3; 
                        if d[i] >= 0: A.append(g[i])
                        if d[i] <= 0: B.append(g[i])
                        if d[i] * d[j] < 0:
                            key = (min(g[i], g[j]), max(g[i], g[j]), li)
                            if key not in cache:
                                a, b = (g[i], g[j]) if g[i] < g[j] else (g[j], g[i]); da, db = (d[i], d[j]) if g[i] < g[j] else (d[j], d[i]); t = da / (da - db)
                                V.append(tuple(np.array(V[a]) + (np.array(V[b]) - np.array(V[a])) * t)); cache[key] = len(V) - 1
                            A.append(cache[key]); B.append(cache[key])
                    for k2 in range(1, len(A) - 1): nxt.append((A[0], A[k2], A[k2 + 1]))
                    for k2 in range(1, len(B) - 1): out.append((B[0], B[k2], B[k2 + 1]))
                inside = nxt
            if not inside: F2.append(f); C2.append(c); continue
            F2 += out + inside; C2 += [c] * len(out) + [color] * len(inside)
        F, C = F2, C2
    p['V'], p['F'], p['C'] = np.array(V), np.array(F, int), np.array(C, object)
    # 去掉没有面积的
    a, b, c = (p['V'][p['F'][:, i]] for i in range(3)); keep = np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-9; p['F'], p['C'] = p['F'][keep], p['C'][keep]

def ears(Q):
    """多边形（逆时针）切成三角形。"""
    idx = list(range(len(Q))); out = []; cr = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); guard = 0
    while len(idx) > 3 and guard < 999:
        guard += 1
        for i in range(len(idx)):
            a, b, c = idx[i - 1], idx[i], idx[(i + 1) % len(idx)]
            if cr(Q[a], Q[b], Q[c]) <= 1e-12: continue
            if any(cr(Q[a], Q[b], Q[k]) >= 0 and cr(Q[b], Q[c], Q[k]) >= 0 and cr(Q[c], Q[a], Q[k]) >= 0 for k in idx if k not in (a, b, c)): continue
            out.append((a, b, c)); idx.pop(i); break
        else: break
    if len(idx) == 3: out.append(tuple(idx))
    return out

def flat_poly(pts, thick=0.004):
    """空间里一片平的多边形，做成薄片：正面朝逆时针那边。"""
    P = np.asarray(pts, float); n = np.zeros(3)
    for i in range(len(P)): n += np.cross(P[i], P[(i + 1) % len(P)])
    n /= np.linalg.norm(n); ex = P[1] - P[0]; ex /= np.linalg.norm(ex); ey = np.cross(n, ex); q = np.stack([(P - P[0]) @ ex, (P - P[0]) @ ey], 1); t = ears(q); m = len(P)
    V = np.vstack([P, P - n * thick]); F = [tuple(x) for x in t] + [(c + m, b + m, a + m) for a, b, c in t]
    for i in range(m): j = (i + 1) % m; F += [(i, i + m, j + m), (i, j + m, j)]
    return V, np.array(F)

def rings(R, cap0=True, cap1=True, colors=None, twist=0):
    """一圈一圈的点（每圈个数一样，从外面看逆时针或顺时针都行）连成筒。返回 V, F, 每个三角形属于第几段（盖子是 -1、-2）。"""
    R = [np.asarray(r, float) for r in R]; n = len(R[0]); V = np.vstack(R); F, L = [], []
    for i in range(len(R) - 1):
        for k in range(n):
            a, b, c, d = i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k
            # 两条对角线里挑让面更“鼓”的那条：看起来像凿出来的棱
            if np.linalg.norm(V[a] - V[c]) + ((k + i) % 2) * twist < np.linalg.norm(V[b] - V[d]): F += [(a, b, c), (a, c, d)]
            else: F += [(a, b, d), (b, c, d)]
            L += [i, i]
    V = list(V)
    for on, i, tag in ((cap0, 0, -1), (cap1, len(R) - 1, -2)):
        if not on: continue
        c = len(V); V.append(R[i].mean(0))
        for k in range(n):
            a, b = i * n + k, i * n + (k + 1) % n; F.append((c, b, a) if i == 0 else (c, a, b)); L.append(tag)
    V, F, L = np.array(V), np.array(F, int), np.array(L)
    # 朝外：拿体积的正负号看
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    if np.einsum('ij,ij->i', a - V.mean(0), np.cross(b - V.mean(0), c - V.mean(0))).sum() < 0: F = F[:, ::-1]
    return V, F, L

def ear(o, up, fwd, outline, depth, rim=.74, bulge=.5):
    """耳朵：outline 是正面看的轮廓 [(横, 竖)…]，o 是耳根，up 朝上，fwd 耳窝朝哪。返回 V, F, 每个面是 rim / in / back。"""
    up = np.asarray(up, float); up /= np.linalg.norm(up); fwd = np.asarray(fwd, float); fwd -= (fwd @ up) * up; fwd /= np.linalg.norm(fwd); ac = np.cross(up, fwd)
    Q = np.asarray(outline, float); m = Q.mean(0); put = lambda q, d: np.asarray(o) + q[:, :1] * ac + q[:, 1:] * up + d * fwd
    sc = lambda k, s=(0, 0): m + (Q - m) * k + s
    V, F, L = rings([put(sc(.42), -depth * .92), put(sc(rim * .8), -depth * .62), put(sc(rim), -depth * .1), put(Q, 0.0), put(sc(.97), -depth * .45), put(sc(.62), -depth * (1 + bulge))], True, True)
    return V, F, np.array([{0: 'in', 1: 'in', 2: 'rim', 3: 'rim', 4: 'back', -1: 'in', -2: 'back'}[k] for k in L], object)

def tidy(p, angle=0.8):
    """切花纹切出来的碎三角形：同一个平面、同一种颜色的并回去，再切成尽量少的三角形。"""
    names = sorted(set(p['C'])); me = bpy.data.meshes.new('t'); me.from_pydata(p['V'].tolist(), [], p['F'].tolist())
    for n in names: me.materials.append(None)
    me.polygons.foreach_set('material_index', np.array([names.index(c) for c in p['C']], 'i4'))
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5); bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-5)
    bmesh.ops.dissolve_limit(bm, angle_limit=np.radians(angle), use_dissolve_boundaries=False, verts=bm.verts, edges=bm.edges, delimit={'MATERIAL'})
    # 直线上多余的点
    vs = [v for v in bm.verts if len(v.link_edges) == 2 and (v.link_edges[0].other_vert(v).co - v.co).angle(v.co - v.link_edges[1].other_vert(v).co, 9) < 0.01]; bmesh.ops.dissolve_verts(bm, verts=vs)
    bmesh.ops.triangulate(bm, faces=bm.faces, quad_method='BEAUTY', ngon_method='BEAUTY'); bm.verts.index_update()
    p['V'] = np.array([v.co[:] for v in bm.verts]); p['F'] = np.array([[v.index for v in f.verts] for f in bm.faces], int); p['C'] = np.array([names[f.material_index] for f in bm.faces], object); bm.free(); bpy.data.meshes.remove(me)
def stitch(p, eps=4e-5):
    """花纹切出来的点会落在隔壁三角形的边当中，接缝就漏光：把隔壁也从那一点切开。"""
    from scipy.spatial import cKDTree
    U, inv = np.unique(np.round(np.asarray(p['V'], float), 5), axis=0, return_inverse=True); F = inv.reshape(-1)[np.asarray(p['F'])]; tree = cKDTree(U); seen = {}; out, col = [], []
    def inner(a, b):
        k = (min(a, b), max(a, b))
        if k not in seen:
            A, B = U[k[0]], U[k[1]]; L = np.linalg.norm(B - A); best = None
            for i in tree.query_ball_point((A + B) / 2, L / 2):
                if i in k: continue
                t = (U[i] - A) @ (B - A) / L ** 2
                if eps < t * L < L - eps and np.linalg.norm(A + (B - A) * t - U[i]) < eps and (best is None or abs(t - .5) < best[0]): best = (abs(t - .5), i)
            seen[k] = best and best[1]
        return seen[k]
    todo = [(tuple(f), c, 0) for f, c in zip(F, p['C'])]
    while todo:
        (a, b, d), c, n = todo.pop()
        if a == b or b == d or d == a: continue
        e = [U[b] - U[a], U[d] - U[b], U[a] - U[d]]
        if np.linalg.norm(np.cross(e[0], e[1])) < eps * max(np.linalg.norm(x) for x in e): continue  # 一条线那么扁的，丢掉
        if n > 12: out.append((a, b, d)); col.append(c); continue
        for i, j, k in ((a, b, d), (b, d, a), (d, a, b)):
            m = inner(i, j)
            if m is not None:
                if m != k: todo += [((i, m, k), c, n + 1), ((m, j, k), c, n + 1)]
                break
        else: out.append((a, b, d)); col.append(c)
    p['V'], p['F'], p['C'] = U, np.array(out, int), np.array(col, object)
