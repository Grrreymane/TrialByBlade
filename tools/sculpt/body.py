"""身子、衣服、手脚的零件。J 是站直时的关节（身架坐标）。骨头的比重都在这里按位置算。"""
import numpy as np, kit, sdf
from sdf import tube, column, ell, cap, ball, box, union, cut, both, half, grow, bump, smin
from kit import hull, rings, lowpoly
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
lerp = lambda a, b, t: a + (b - a) * t
unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)

# ---------- 跟哪根骨头 ----------
def mixw(*ps):
    out = {}
    for b, w in ps:
        if w > 1e-3: out[b] = out.get(b, 0) + float(w)
    s = sum(out.values()); return {k: v / s for k, v in out.items()}
def along(P, A, B, C):
    """沿 A→B→C 两段骨头走了多远：0 在 A，1 在 B，2 在 C（A 以上是负的，C 以下大于 2）。"""
    P = np.atleast_2d(P); r = np.empty(len(P)); d1, d2 = B - A, C - B; l1, l2 = np.linalg.norm(d1), np.linalg.norm(d2); u1, u2 = d1 / l1, d2 / l2; m = unit(u1 + u2)
    s1 = (P - A) @ u1; s2 = (P - B) @ u2; low = (P - B) @ m > 0
    return np.where(low, 1 + np.maximum(s2, 0) / l2, np.minimum(s1, l1) / l1)
def arm_w(J, sd, near=.16, mid=.2, wrist=True):
    """袖子、胳膊：肩 → 半肩 → 肘 → 小臂一段段拧 → 腕。near：离肩多近还跟着身子（0 就是整个跟肩转）。"""
    A, B, C = (np.array(J[k + sd]) for k in ('shoulder', 'elbow', 'wrist'))
    def f(P):
        out = []
        for t in along(P, A, B, C):
            if t < near: out.append(mixw(('halfShoulder' + sd, 1 - t / near if t > 0 else 1), ('shoulder' + sd, max(0, t / near))) if near else {'shoulder' + sd: 1.})
            elif t < 1 - mid: out.append({'shoulder' + sd: 1.})
            elif t < 1: k = (t - 1 + mid) / mid; out.append(mixw(('shoulder' + sd, 1 - k), ('halfElbow' + sd, k)))
            elif t < 1 + mid: k = (t - 1) / mid; out.append(mixw(('halfElbow' + sd, 1 - k), ('elbow' + sd, k)))
            else:
                k = (t - 1 - mid) / (1 - mid); K = [('elbow', 0), ('fore1', .3), ('fore2', .55), ('fore3', .8), ('halfPalm', 1.0), ('palm', 1.12)]
                if not wrist: out.append({'elbow' + sd: 1.}); continue
                for (b0, k0), (b1, k1) in zip(K, K[1:]):
                    if k <= k1: q = np.clip((k - k0) / (k1 - k0), 0, 1); out.append(mixw((b0 + sd, 1 - q), (b1 + sd, q))); break
                else: out.append({'palm' + sd: 1.})
        return out
    return f
def rigid(b): return lambda P: [{b: 1.}] * len(P)
def leg_w(J, soft=.3, mid=.22, ankle=True, crotch=.07):
    """裤子：身子 → 半胯 → 大腿 → 半膝 → 小腿 → 脚踝。左右看 z。"""
    L = {sd: [np.array(J[k + sd]) for k in ('hip', 'knee', 'ankle')] for sd in 'RL'}
    def f(P):
        P = np.atleast_2d(P); out = []; T = {sd: along(P, *L[sd]) for sd in 'RL'}
        for i, p in enumerate(P):
            sd = 'R' if p[2] >= 0 else 'L'; t = T[sd][i]; leg = 1.0 if t > .55 else step(0.0, crotch, abs(p[2]))
            if t < 0: w = [('body', 1)]
            elif t < soft: k = t / soft; w = [('body', 1 - k), ('halfHip' + sd, k)] if k < .5 else [('halfHip' + sd, 2 - 2 * k), ('hip' + sd, 2 * k - 1)]
            elif t < 1 - mid: w = [('hip' + sd, 1)]
            elif t < 1: k = (t - 1 + mid) / mid; w = [('hip' + sd, 1 - k), ('halfKnee' + sd, k)]
            elif t < 1 + mid: k = (t - 1) / mid; w = [('halfKnee' + sd, 1 - k), ('knee' + sd, k)]
            elif t < 1.86 or not ankle: w = [('knee' + sd, 1)]
            elif t < 2: k = (t - 1.86) / .14; w = [('knee' + sd, 1 - k), ('halfFoot' + sd, k)]
            else: w = [('halfFoot' + sd, max(0, 3 - t * 1.0) if t < 3 else 0), ('foot' + sd, min(1, t - 2))]
            out.append(mixw(*[(b, v * leg) for b, v in w], ('body', 1 - leg)))
        return out
    return f

# ---------- 布 ----------
def hug(s, p, off):
    """把点挪到形状表面外 off 的地方。"""
    p = np.asarray(p, float).copy(); e = 2e-3
    for _ in range(6):
        P = np.array([p, p + [e, 0, 0], p - [e, 0, 0], p + [0, e, 0], p - [0, e, 0], p + [0, 0, e], p - [0, 0, e]], sdf.F); d = s(P).astype(float); g = np.array([d[1] - d[2], d[3] - d[4], d[5] - d[6]]) / (2 * e); L = np.linalg.norm(g)
        if L < 1e-6: break
        p -= g / L * (d[0] - off) * .9
    return p, g / max(L, 1e-9)
def strap(s, path, w, thick, n=12, off=.002, side=None):
    """贴着形状表面走的一条布带。path：几个点（自动贴到表面上）；w：宽（可以是每个点一个）。"""
    W = np.broadcast_to(np.asarray(w, float), (len(path),)); Q = sdf.catmull(np.hstack([np.asarray(path, float), W[:, None]]), n); C = np.array([hug(s, q[:3], off)[0] for q in Q]); R = []
    for i, c in enumerate(C):
        nrm = hug(s, c, off)[1]; t = unit(C[min(i + 1, len(C) - 1)] - C[max(i - 1, 0)]); b = unit(np.cross(nrm, t)); h = Q[i, 3] / 2
        a0, n0 = hug(s, c - b * h, off); a1, n1 = hug(s, c + b * h, off); R.append([a0 - n0 * .006, a0 + n0 * thick * .75, c + nrm * thick, a1 + n1 * thick * .75, a1 - n1 * .006])
    return rings(R)[:2]
def band(s, y0, y1, thick, seg=22, tilt=(0, 0), center=(0, 0), jit=0.0, seed=1, inner=.01):
    """绕身子一圈的带子（腰带、绑腿、护腕）：在 y0～y1 之间，贴着形状。tilt：前后、左右各斜多少。"""
    r = np.random.default_rng(seed); R = []
    for k in range(seg):
        a = 2 * np.pi * k / seg; d = np.array([np.cos(a), 0, np.sin(a)]); o = []
        for y, e in ((y0, -inner), (y0, thick * .8), ((y0 + y1) / 2, thick), (y1, thick * .8), (y1, -inner)):
            yy = y + tilt[0] * np.cos(a) + tilt[1] * np.sin(a) + (r.uniform(-jit, jit) if e > 0 else 0); lo, hi = 0.0, .8
            for _ in range(18):
                m = (lo + hi) / 2; p = np.array([[center[0] + d[0] * m, yy, center[1] + d[2] * m]], sdf.F)
                if s(p)[0] > 0: hi = m
                else: lo = m
            rad = lo + e + (r.uniform(-jit, jit) * .5 if e > 0 else 0); o.append([center[0] + d[0] * rad, yy, center[1] + d[2] * rad])
        R.append(o)
    # 首尾相接：把一圈圈的点转成绕着走的环
    n = 5; V = np.array(R).reshape(-1, 3); F = []
    for k in range(seg):
        for j in range(n - 1):
            a, b, c, d = k * n + j, k * n + j + 1, ((k + 1) % seg) * n + j + 1, ((k + 1) % seg) * n + j
            F += [(a, b, c), (a, c, d)] if (k + j) % 2 else [(a, b, d), (b, c, d)]
    F = np.array(F); a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]; o = np.array([center[0], (y0 + y1) / 2, center[1]])
    if np.einsum('ij,ij->i', (a + b + c) / 3 - o, np.cross(b - a, c - a)).sum() < 0: F = F[:, ::-1]
    return V, F
def panel(rows, thick=.012):
    """一片垂着的布：rows 每一行是从左到右的几个点。做成有厚度的薄片。"""
    R = np.array(rows, float); m, n = R.shape[:2]; N = np.zeros_like(R)
    for i in range(m):
        for j in range(n):
            du = R[i, min(j + 1, n - 1)] - R[i, max(j - 1, 0)]; dv = R[min(i + 1, m - 1), j] - R[max(i - 1, 0), j]; N[i, j] = unit(np.cross(dv, du))
    V = np.concatenate([(R + N * thick / 2).reshape(-1, 3), (R - N * thick / 2).reshape(-1, 3)]); F = []; id = lambda i, j, k: k * m * n + i * n + j
    for i in range(m - 1):
        for j in range(n - 1):
            q = [id(i, j, 0), id(i, j + 1, 0), id(i + 1, j + 1, 0), id(i + 1, j, 0)]; d = (i + j) % 2
            F += [(q[0], q[2], q[1]), (q[0], q[3], q[2])] if d else [(q[0], q[3], q[1]), (q[1], q[3], q[2])]
            q = [x + m * n for x in q]; F += [(q[0], q[1], q[2]), (q[0], q[2], q[3])] if d else [(q[0], q[1], q[3]), (q[1], q[2], q[3])]
    edge = [(0, j) for j in range(n)] + [(i, n - 1) for i in range(1, m)] + [(m - 1, j) for j in range(n - 2, -1, -1)] + [(i, 0) for i in range(m - 2, 0, -1)]
    for a, b in zip(edge, edge[1:] + edge[:1]): F += [(id(*a, 0), id(*b, 0), id(*b, 1)), (id(*a, 0), id(*b, 1), id(*a, 1))]
    F = np.array(F); a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]; n0 = np.cross(b - a, c - a)[0]
    if n0 @ N[0, 0] < 0: F = F[:, ::-1]
    return V, F
def cuff(c0, c1, r0, r1, seg=12, thick=.016, up=(1, 0, 0), squash=1.0, jit=.0, seed=1, deep=.05):
    """袖口、裤脚：一截翻出来的筒，c0 是接着的那头，c1 是开口；开口里面是暗的。返回 V, F, 哪些面在里头。"""
    g = np.random.default_rng(seed); c0, c1 = np.asarray(c0, float), np.asarray(c1, float); t = unit(c1 - c0); u = np.asarray(up, float); u = unit(u - (u @ t) * t); v = np.cross(t, u)
    def ring(c, r, j=0): return [c + (np.cos(a) * u + np.sin(a) * v * squash) * r * (1 + g.uniform(-j, j)) + t * g.uniform(-j, j) * r for a in 2 * np.pi * (np.arange(seg)) / seg]
    V, F, L = rings([ring(c0, r0 * .9), ring(lerp(c0, c1, .12), r0 + thick * .6, jit), ring(lerp(c0, c1, .55), (r0 + r1) / 2 + thick, jit), ring(c1, r1 + thick * .5, jit), ring(c1, r1 - thick * .4), ring(c1 - t * deep, r1 * .8)], True, True)
    return V, F, np.isin(L, (4, -2))

# ---------- 手、脚 ----------
def frame(o, d, fwd):
    """手腕那一点、胳膊往下的方向、朝前的方向 → 把手自己的坐标（x 前、y 上、z 外）换到身架坐标。"""
    y = -unit(d); x = unit(np.asarray(fwd, float) - (np.asarray(fwd, float) @ y) * y); z = np.cross(x, y); R = np.stack([x, y, z], 1); o = np.asarray(o, float); return lambda q: o + np.asarray(q, float) @ R.T
def fist(put, k=1.0, reach=.12, rod=.021, diag=10, claws=True):
    """握着一根杆的手（右手；杆朝前、往指尖斜 diag 度）。手背在外侧，三根手指绕到掌心，拇指从前面压过来。返回 [(名字, V, F, 颜色)]。"""
    out = []; s = np.sin(np.radians(diag)); r = rod + .004
    def T(x, y, z): return put(np.array([x * k, (y - s * x) * k, z * k]))          # y：离手腕多远（负的往下），跟着杆一起斜
    H = lambda *q: hull([T(*p) for p in q])
    c = -reach / k
    out.append(('back', *H((-.046, .03, .026), (.044, .03, .026), (-.05, .02, -.026), (.046, .02, -.03), (-.058, -.05, .046), (.056, -.05, .048), (-.062, c + .012, .054), (.062, c + .012, .056), (-.056, c + .03, r - .002), (.056, c + .03, r - .002), (-.05, -.04, -.012), (.05, -.04, -.014), (0, -.04, .058), (0, c + .02, .064)), 'fur'))
    w = .0385
    for i, x in enumerate((-w, 0, w)):
        a, b = x - w * .47, x + w * .47; g = .003 * (i == 1)
        out.append((f'finger{i}a', *H((a, c + .02, .034), (b, c + .02, .034), (a, c + .016, .06 + g), (b, c + .016, .06 + g), (a, c - r - .012, .046 + g), (b, c - r - .012, .046 + g), (a, c - r - .004, .018), (b, c - r - .004, .018), (a, c - r - .03, .024), (b, c - r - .03, .024)), 'fur'))
        out.append((f'finger{i}b', *H((a, c - r - .004, .03), (b, c - r - .004, .03), (a, c - r - .032, .024), (b, c - r - .032, .024), (a, c - r - .028, -.026), (b, c - r - .028, -.026), (a, c - r - .002, -.02), (b, c - r - .002, -.02), (a, c - .014, -r - .006), (b, c - .014, -r - .006), (a, c - .02, -r - .034), (b, c - .02, -r - .034)), 'fur'))
        out.append((f'finger{i}c', *H((a, c - .016, -r - .004), (b, c - .016, -r - .004), (a, c - .024, -r - .034), (b, c - .024, -r - .034), (a + .003, c + .022, -r - .026), (b - .003, c + .022, -r - .026), (a + .004, c + .02, -r - .002), (b - .004, c + .02, -r - .002)), 'fur'))
        if claws: out.append((f'claw{i}', *H((a + .008, c + .016, -r - .028), (b - .008, c + .016, -r - .028), (a + .008, c + .02, -r - .008), (b - .008, c + .02, -r - .008), (x, c + .04, -r - .016)), 'claw'))
    out.append(('thumb', *H((.04, -.03, .02), (.066, -.05, .012), (.05, -.036, -.022), (.078, c + .034, -.004), (.056, c + .036, -.03), (.074, c + .012, -.03), (.05, c + .02, -r - .012), (.05, c + .006, -r - .034), (.068, c + .004, -r - .02)), 'fur'))
    out.append(('thumb2', *H((.07, c + .024, -.024), (.05, c + .034, -r - .008), (.07, c + .0, -.028), (.046, c + .004, -r - .038), (.018, c + .022, -r - .036), (.018, c + .04, -r - .03), (.022, c + .024, -r - .008), (.05, c + .036, -r - .032)), 'fur'))
    return out
def paw(o, yaw, k=1.0, toes=4, h=.13, claws=True):
    """脚：脚跟、脚背、几个圆趾头、爪子。o 是脚踝的位置。返回 [(名字, V, F, 颜色)]，脚底在 y=0。"""
    a = np.radians(yaw); R = np.array([[np.cos(a), 0, -np.sin(a)], [0, 1, 0], [np.sin(a), 0, np.cos(a)]]); o = np.asarray(o, float); g = np.array([o[0], 0, o[2]])
    H = lambda *q: hull([g + R @ (np.array(p) * [k, 1, k]) for p in q]); out = []
    out.append(('instep', *H((-.098, .002, -.036), (-.098, .002, .036), (-.108, .045, -.03), (-.108, .045, .03), (-.076, h + .006, -.05), (-.076, h + .006, .05), (.05, h + .01, -.052), (.05, h + .01, .052), (.112, .078, -.074), (.112, .078, .07), (.118, .03, -.092), (.118, .03, .086), (.112, .002, -.09), (.112, .002, .084), (-.02, .002, -.066), (-.02, .002, .062), (.02, h * .74, -.072), (.02, h * .74, .07)), 'fur'))
    w = .19 / toes
    for i in range(toes):
        z = (i - (toes - 1) / 2) * w * 1.0; f = .012 * (1 - abs(i - (toes - 1) / 2) / (toes / 2)) + (-.004 if i in (0, toes - 1) else .004); b = w * .47; q = z * 1.06
        out.append((f'toe{i}', *H((.07, .002, z - b), (.07, .002, z + b), (.08, .07, z - b * .8), (.08, .07, z + b * .8), (.13 + f, .066, q - b * .62), (.13 + f, .066, q + b * .62), (.158 + f, .046, q - b * .8), (.158 + f, .046, q + b * .8), (.166 + f, .022, q - b * .74), (.166 + f, .022, q + b * .74), (.155 + f, .002, q - b * .7), (.155 + f, .002, q + b * .7), (.12, .03, q - b), (.12, .03, q + b)), 'fur'))
        if claws: out.append((f'nail{i}', *H((.15 + f, .036, q - .0095), (.15 + f, .036, q + .0095), (.156 + f, .012, q - .009), (.156 + f, .012, q + .009), (.186 + f, .008, q), (.176 + f, .024, q)), 'claw'))
    return out
