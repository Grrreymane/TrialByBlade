"""一个人从脖子往下：身子、衣服、手脚。每个人的身材、穿着都是这些件拼出来的，尺寸各写各的（people/ 里）。
右边（+z）做一份，左边是镜像。J 是站直时的关节，单位米。"""
import numpy as np, kit, sdf, body as b
from sdf import column, union, tube
from kit import hull, rings, lowpoly
unit = b.unit; lerp = b.lerp

def joints(h=1.75, leg=.80, hipz=.13, foot=.21, sh=(-.05, 1.34, .26), upper=.32, fore=.25, out=.16, neck=(0, 1.47), tail=(-.16, .78), ankle=.12):
    """按身材摆一副站直的骨架：leg 胯多高，foot 两脚各离中线多远，sh 右肩，out 胳膊往外张多少。"""
    s = np.array(sh, float); d = unit([.05, -1, out * 1.6]); e = s + d * upper; w = e + unit([.2, -1, out]) * fore; H = np.array([0, leg, hipz]); N = np.array([-.028, ankle, foot]); K = (H * .52 + N * .48) + [.012, 0, .012]
    J = dict(neck=[neck[0], neck[1], 0], body=[0, leg, 0], torso=[0, leg + .06, 0], tail=[tail[0], tail[1], 0]); m = lambda v: [v[0], v[1], -v[2]]
    for k, v in (('shoulder', s), ('elbow', e), ('wrist', w), ('hip', H), ('knee', K), ('ankle', N)): J[k + 'R'] = [round(float(x), 4) for x in v]; J[k + 'L'] = [round(float(x), 4) for x in m(v)]
    return {k: np.array(v, float) for k, v in J.items()}

def loft(C, R, n=10, jit=0., seed=1, up=(1, 0, 0), power=2., spin=.5, phase=0., caps=(True, True), full=False):
    """一圈圈的点连成筒，相邻两圈错开半格：面是一片片大三角。C 每圈的圆心，R 每圈（朝 up 的半径, 横着的半径）。"""
    C = np.asarray(C, float); g = np.random.default_rng(seed); out = []; T = np.gradient(C, axis=0)
    for i, (c, r) in enumerate(zip(C, R)):
        ru, rv = (r, r) if np.isscalar(r) else r[:2]; t = unit(T[i]); u = np.asarray(up, float); u = unit(u - (u @ t) * t); v = np.cross(t, u); o = []
        for k in range(n):
            a = 2 * np.pi * (k + phase + (i % 2) * spin) / n; ca, sa = np.cos(a), np.sin(a); q = (abs(ca) ** power + abs(sa) ** power) ** (-1 / power) * (1 + g.uniform(-jit, jit)); o.append(c + ca * q * ru * u + sa * q * rv * v)
        out.append(o)
    V, F, L = rings(out, *caps); return (V, F, L) if full else (V, F)
def shell(rows, n=10, jit=.02, seed=1, full=False):
    """大块面的身子：rows 从上到下 [高, 前面到哪, 后面到哪, 半宽, 方不方]，一圈只有 n 个点，相邻两圈错开半格。"""
    g = np.random.default_rng(seed); R = []
    for i, (y, xf, xb, w, p) in enumerate(rows):
        c, r = (xf + xb) / 2, (xf - xb) / 2; o = []
        for k in range(n): a = 2 * np.pi * (k + .5 * (i % 2)) / n; ca, sa = np.cos(a), np.sin(a); f = (abs(ca) ** p + abs(sa) ** p) ** (-1 / p) * (1 + g.uniform(-jit, jit)); o.append((c + ca * f * r, y + g.uniform(-jit, jit) * .25, sa * f * w))
        R.append(o)
    V, F, L = rings(R); return (V, F, L) if full else (V, F)
def lay(V, F, cam, uv, lift):
    """原画上画的点落到衣服上：顺着镜头 cam 看过去碰到的那一点，再往外抬 lift 米。cam: (看过来的方向, 从 (u, v) 到方向线上一点)。"""
    from mathutils import Vector; from mathutils.bvhtree import BVHTree
    t = BVHTree.FromPolygons(np.asarray(V).tolist(), np.asarray(F).tolist()); D, put = cam; o = []
    for q in uv:
        p = put(*q[:2]) - D * 3; h = t.ray_cast(Vector(p), Vector(D)); k = lift if len(q) < 3 else q[2]
        if h[0] is None: h = t.find_nearest(Vector(put(*q[:2])))
        n = np.array(h[1]); n = n if n @ D < 0 else -n; o.append(np.array(h[0]) + n * k)
    return np.array(o)
def ribbon(M, name, V, F, cam, L, R, color, lift=.012, thick=.02, bone='torso', edge=None):
    """领子、带子：原画上左右两条边（点数一样多），铺在衣服上，一段一片平的。"""
    A, B = lay(V, F, cam, L, lift), lay(V, F, cam, R, lift); up = -cam[0]; rows = [[a - up * thick, a, c, c - up * thick] for a, c in zip(A, B)]; W, G, _ = rings(rows); return M.add(name, W, G, color, bone)
def on(J, t, limb='arm', sd='R'):
    """胳膊、腿上的一点：0 肩（胯），1 肘（膝），2 腕（踝）。"""
    A, B, C = (J[k + sd] for k in (('shoulder', 'elbow', 'wrist') if limb == 'arm' else ('hip', 'knee', 'ankle'))); return A + (B - A) * t if t <= 1 else B + (C - B) * (t - 1)
def limb(J, rows, limb='arm', sd='R', **k):
    """沿胳膊（腿）的筒。rows：[(t, 朝前的半径, 横的半径, (前, 上, 外) 偏多少)…]。"""
    C = [on(J, r[0], limb, sd) + (np.array(r[3]) if len(r) > 3 else 0) for r in rows]; return loft(C, [r[1:3] for r in rows], **k)
def ridged(s, lines, amp=.014, w=.05):
    """衣服上的折痕：一道道尖脊，从线的头上往尾上越来越浅。"""
    L = [(np.asarray(a, sdf.F), np.asarray(c, sdf.F)) for a, c in lines]
    def g(P):
        o = np.zeros(len(P), sdf.F)
        for a, c in L:
            d = c - a; t = (P - a) @ d / float(d @ d); q = np.clip(t, 0, 1); r = np.linalg.norm(P - a - q[:, None] * d, axis=1); o = np.maximum(o, amp * np.maximum(0, 1 - r / w) * np.clip(1.15 - q, 0, 1))
        return o
    return sdf.bump(s, g, .03)
def shape(rows, *more, k=.05): return union(column(rows), *more, k=k) if more else column(rows)

def cut_v(p, top, bottom, w, color='fur', facing=(1, .25, 0), mid=None):
    """领口的 V：露出里头。top/bottom 高度，w 上头半宽。"""
    m = mid or (lerp(top, bottom, .45), w * .72); kit.paint(p, [(-w, top), (w, top), (m[1], m[0]), (0, bottom), (-m[1], m[0])], ('z', 'y'), color, facing=facing, fmin=.15)

def arm_tiers(M, J, name, tiers, color, near=0, mid=.22, n=10, jit=.03, seed=1, **k):
    """袖子：几截，一截压一截。"""
    w = b.arm_w(J, 'R', near=near, mid=mid)
    for i, t in enumerate(tiers): M.add(f'{name}{i}', *limb(J, t, n=n, jit=jit, seed=seed + i, phase=.25 * i, **k), color, w, mirror=True)
def rolled(M, J, name, t0, t1, r0, r1, color='cloth2', seg=11, thick=.02, jit=.035, seed=4, deep=.05):
    """翻起来的袖口（开口里头是暗的）。"""
    V, F, inn = b.cuff(on(J, t0), on(J, t1), r0, r1, seg, thick, jit=jit, seed=seed, deep=deep); M.add(name, V, F, np.where(inn, 'hollow', color), b.arm_w(J, 'R', near=0, mid=.22), mirror=True)
def forearm(M, J, rows, color='fur', n=9, jit=.02, seed=3): return M.add('fore', *limb(J, rows, n=n, jit=jit, seed=seed), color, b.arm_w(J, 'R'), mirror=True)
def hands(M, J, k=1.16, reach=.125, rod=.021, diag=10, color='fur', claws=True, claw='claw'):
    put = b.frame(J['wristR'], J['wristR'] - J['elbowR'], (1, 0, 0))
    for n, V, F, c in b.fist(put, k, reach, rod, diag, claws): M.add('hand ' + n, V, F, color if c == 'fur' else claw, 'palmR', mirror=True)
def feet(M, J, yaw=25, k=1.14, toes=4, color='fur', claw='claw', claws=True, h=.13, instep=None):
    for n, V, F, c in b.paw(J['ankleR'], yaw, k, toes, h, claws): M.add('foot ' + n, V, F, (instep or color) if n == 'instep' else color if c == 'fur' else claw, 'footR', mirror=True)
def _foot(J, yaw, k):
    a = np.radians(yaw); R = np.array([[np.cos(a), 0, -np.sin(a)], [0, 1, 0], [np.sin(a), 0, np.cos(a)]]); g = np.array([J['ankleR'][0], 0, J['ankleR'][2]]); return lambda *q: hull([g + R @ (np.array(p) * [k, 1, k]) for p in q])
def boots(M, J, yaw=20, k=1.0, color='leather', sole='leather2', curl=0., cuff=None):
    """布靴、皮靴：鞋底一层、鞋帮、翘一点的鞋尖。"""
    H = _foot(J, yaw, k); c = curl
    M.add('foot sole', *H(*[(x, y, z * f) for y, f in ((0, 1.), (.024, 1.04)) for x, z in ((-.10, -.036), (-.10, .036), (-.05, -.050), (-.05, .050), (.06, -.063), (.06, .058))], *[(x, y + c * k, z) for y in (0, .024) for x, z, k in ((.135, -.050, .4), (.135, .044, .4), (.172, -.018, .9), (.172, .016, .9))]), sole, 'footR', mirror=True)
    M.add('foot shoe', *H((-.096, .020, -.034), (-.096, .020, .034), (-.10, .09, -.033), (-.10, .09, .033), (-.080, .165, -.052), (-.080, .165, .052), (.052, .165, -.054), (.052, .165, .054), (.072, .118, -.053), (.072, .118, .051), (.06, .020, -.060), (.06, .020, .055), (.108, .088 + c * .3, -.040), (.108, .088 + c * .3, .036), (.132, .022 + c * .4, -.047), (.132, .022 + c * .4, .041), (.150, .062 + c * .8, -.026), (.150, .062 + c * .8, .024), (.168, .026 + c, -.017), (.168, .026 + c, .015), (.172, .046 + c * 1.6, 0)), color, 'footR', mirror=True)
def hoofs(M, J, yaw=18, k=1.1, color='claw', fur='fur'):
    H = _foot(J, yaw, k)
    for i, s in enumerate((1, -1)): M.add(f'foot hoof{i}', *H((-.075, 0, s * .008), (-.075, 0, s * .06), (.05, 0, s * .012), (.05, 0, s * .082), (.142, 0, s * .012), (.118, 0, s * .062), (-.062, .066, s * .006), (-.062, .066, s * .052), (.04, .082, s * .008), (.04, .078, s * .062), (.092, .056, s * .01), (.084, .054, s * .048)), color, 'footR', mirror=True)
    M.add('foot pastern', *H((-.085, .05, -.045), (-.085, .05, .045), (-.07, .16, -.05), (-.07, .16, .05), (.05, .16, -.05), (.05, .16, .05), (.062, .07, -.056), (.062, .07, .056)), fur, 'footR', mirror=True)
def talons(M, J, yaw=16, k=1.1, color='claw', claw='claw'):
    H = _foot(J, yaw, k)
    for i, (a, L) in enumerate(((-32, .17), (0, .2), (32, .17), (180, .10))):
        r = np.radians(a); d = np.array([np.cos(r), 0, np.sin(r)]); s = np.array([-d[2], 0, d[0]]); P = lambda f, y, w: tuple(d * f + s * w + [0, y, 0])
        M.add(f'foot toe{i}', *H(P(0, .0, -.02), P(0, 0, .02), P(0, .055, -.014), P(0, .055, .014), P(L * .7, 0, -.016), P(L * .7, 0, .016), P(L * .7, .03, 0), P(L * .72, .02, .01), P(L * .72, .02, -.01)), color, 'footR', mirror=True)
        M.add(f'foot nail{i}', *H(P(L * .66, .002, -.011), P(L * .66, .002, .011), P(L * .66, .024, 0), P(L * .98, 0, 0)), claw, 'footR', mirror=True)
    M.add('foot shank', *H((-.03, .02, -.026), (-.03, .02, .026), (.03, .02, -.026), (.03, .02, .026), (-.032, .17, -.03), (-.032, .17, .03), (.03, .17, -.03), (.03, .17, .03)), color, 'footR', mirror=True)

def pants(M, J, rows, pelvis, n=11, jit=.028, color='pants', seed=7, hem=None, hemc='pants2'):
    """裤子：两条腿各一个筒，胯一截。hem: (t0, t1, r0, r1) 收口。"""
    M.add('leg', *limb(J, rows, 'leg', n=n, jit=jit, seed=seed, phase=.5), color, b.leg_w(J, ankle=False), mirror=True)
    M.add('pelvis', *lowpoly(column(pelvis), 90, .014, sym=True), color, b.leg_w(J, ankle=False))
    if hem: V, F, inn = b.cuff(on(J, hem[0], 'leg'), on(J, hem[1], 'leg'), hem[2], hem[3], n, .014, jit=.025, seed=seed + 1); M.add('hem', V, F, np.where(inn, 'hollow', hemc), b.leg_w(J), mirror=True)
def wraps(M, J, r0, r1, ys, colors=('wrap', 'wrap2'), top=1.16, seg=11, h=(.030, .022), thick=.012, under=None):
    """绑腿：一圈压一圈。r0 膝下、r1 脚踝上的（前后, 左右）半径。"""
    K, N = J['kneeR'], J['ankleR']; shin = tube([[*on(J, top, 'leg'), *r0], [*on(J, 1.6, 'leg'), *[lerp(a, c, .6) for a, c in zip(r0, r1)]], [*N, *r1], [*(N - [0, .05, 0]), *[x * .97 for x in r1]]], up=(1, 0, 0), n=12); lw = b.leg_w(J)
    M.add('shin', *limb(J, [(top, *r0), (1.6, *[lerp(a, c, .6) for a, c in zip(r0, r1)]), (2.0, *r1), (2.12, *r1)], 'leg', n=seg, seed=1), under or colors[1], lw, mirror=True)
    for i, (y, t) in enumerate(ys):
        c = K + (N - K) * ((K[1] - y) / (K[1] - N[1])); M.add(f'wrap{i}', *b.band(shin, y - h[0], y + h[1], thick, seg, tilt=(t * (1 if i % 2 else -1) * 1.3, .008 * (-1) ** i), center=(c[0], c[2]), jit=.002, seed=i), colors[i % 2], lw, mirror=True)
def belt(M, s, y0, y1, color='sash', thick=.024, seg=18, tilt=(-.01, 0), jit=.002, seed=3, center=(0, 0)): M.add('belt', *b.band(s, y0, y1, thick, min(seg, 12), tilt=tilt, center=center, jit=jit, seed=seed), color, b.rigid('body'))
def girdle(M, y0, y1, r, back, color='sash', n=12, thick=.012, seed=3):
    """一圈腰带：r (前面, 左右) 半径，back 后面。"""
    g = np.random.default_rng(seed); R = []
    for y, e in ((y0, -.02), (y0, thick), ((y0 + y1) / 2, thick * 1.25), (y1, thick), (y1, -.02)):
        o = []
        for k in range(n): a = 2 * np.pi * (k + .5) / n; ca, sa = np.cos(a), np.sin(a); f = (abs(ca) ** 2.5 + abs(sa) ** 2.5) ** (-1 / 2.5); o.append((ca * f * ((r[0] if ca > 0 else back) + e), y + g.uniform(-.002, .002), sa * f * (r[1] + e)))
        R.append(o)
    V, F, _ = rings(R, False, False); M.add('belt', V, F, color, b.rigid('body'))
def bindings(M, J, top, r0, r1, ys, n=8, colors=('wrap', 'wrap2', 'wrap2')):
    """绑腿：从 top（沿腿 1～2）到脚踝，一截压一截，接缝是一道暗线。r0 上头、r1 脚踝的 (前后, 左右) 半径；ys 接缝在哪（米）。"""
    K, N = J['kneeR'], J['ankleR']; T = lambda y: 1 + (K[1] - y) / (K[1] - N[1]); cuts = [on(J, top, 'leg')[1], *ys, N[1] - .03]; R = lambda y: [lerp(a, c, np.clip((T(y) - top) / (2.05 - top), 0, 1)) for a, c in zip(r0, r1)]; w = b.leg_w(J); rows, tags = [], []
    for i, (hi, lo) in enumerate(zip(cuts, cuts[1:])):
        a, c = R(hi), R(lo); rows += [(T(hi), a[0] * .965, a[1] * .965), (T(hi - .004), a[0], a[1]), (T(lo + .005), c[0] * 1.045, c[1] * 1.045)]; tags += [colors[0], colors[0], colors[2]]
    rows.append((T(cuts[-1]) + .02, *[x * .95 for x in R(cuts[-1])])); V, F, L = loft([on(J, r[0], 'leg') for r in rows], [r[1:3] for r in rows], n=n, jit=.012, seed=3, spin=0, full=True); M.add('bind', V, F, np.array([tags[l] if 0 <= l < len(tags) else colors[1] for l in L], object), w, mirror=True)
def sash(M, x, y, z, L=.36, color='sash', color2='sash2', k=1.0):
    """腰带前面的结和垂下来的两条。x 肚子前面多远，y 腰带中间。"""
    S = lambda *q: hull([(x + (a - .222) * k, y + (c - 1.062) * k, z + (d + .085) * k) for a, c, d in q])
    M.add('knot', *S((.215, 1.105, -.045), (.215, 1.03, -.04), (.215, 1.11, -.125), (.215, 1.02, -.12), (.275, 1.09, -.06), (.282, 1.07, -.085), (.272, 1.04, -.06), (.27, 1.05, -.11), (.268, 1.095, -.108)), color2, 'body')
    w = lambda P: [b.mixw(('body', 1 - q), ('sashEnds', q)) for q in b.step(y - .02, y - .11, P[:, 1])]; q = lambda *r: [(x + (a - .222) * k, y + c * L, z + d * k) for a, c, d in r]
    M.add('sash1', *b.panel([q((.25, -.02, .027), (.262, -.02, .003), (.25, -.02, -.027)), q((.268, -.37, .035), (.284, -.38, -.003), (.268, -.37, -.043)), q((.285, -.73, .047), (.306, -.76, -.005), (.285, -.73, -.061)), q((.292, -1.0, .055), (.316, -1.12, -.009), (.292, -.91, -.081))], .014), color, w)
    M.add('sash2', *b.panel([q((.24, -.03, 0), (.245, -.03, -.025), (.235, -.03, -.045)), q((.256, -.31, -.005), (.262, -.31, -.045), (.25, -.31, -.08)), q((.27, -.56, -.015), (.277, -.63, -.07), (.262, -.52, -.113))], .013), color2, w)
def flap(M, name, a0, a1, y0, y1, r, bone, color='cloth', lift=0., n=5, flare=1.34, dip=0., wide=2.6, back=None, edge=None, mirror=False, thick=.014, hang=.86, wave=1., cut=(0, 0)):
    """一片下摆：绕着腰从 a0 度到 a1 度（0 正前方，90 右边）。r 腰的（前后, 左右）半径，back 后面的半径。cut 到了下边，两条竖边各再偏几度（开衩越往下越大）。"""
    rows = []; ym = lerp(y0, y1, .42)
    for y, f in ((y0, 1.), (ym, lerp(1, flare, .36)), (y1, flare)):
        row = []
        for i in range(n):
            q = (y0 - y) / (y0 - y1); a = np.radians(lerp(a0 + cut[0] * q, a1 + cut[1] * q, i / (n - 1))); ca, sa = np.cos(a), np.sin(a); rx = r[0] if ca > 0 or back is None else back; g = (abs(ca / rx) ** wide + abs(sa / r[1]) ** wide) ** (-1 / wide); fo = 1 + (.035 if i % 2 else -.02) * (0 if y == y0 else 1 if y == ym else 1.8) * wave
            row.append((ca * g * f * fo + lift * ca, y - (dip * (1 - abs(2 * i / (n - 1) - 1)) if y == y1 else 0) - (.012 * wave if i % 2 and y == y1 else 0), sa * g * f * fo + lift * sa))
        rows.append(row)
    w = lambda P: [b.mixw(('body', 1 - k), (bone, k)) for k in b.step(y0 - .015, lerp(y0, y1, .66), P[:, 1])]
    p = M.add(name, *b.panel(rows, thick), color, w, mirror=mirror); return p
def collar(M, s, path, w, color='trim', thick=.02, n=12, name='collar', mirror=False): return M.add(name, *b.strap(s, path, w, thick, n), color, b.rigid('torso'), mirror=mirror)
def neck(M, J, rows, color='fur', n=9, chest=None, seed=2):
    """脖子：一头跟身子一头跟头。rows: [(前, 高, 前后半径, 左右半径)…]"""
    y = J['neck'][1]; M.add('neck', *loft([(r[0], r[1], 0) for r in rows], [r[2:] for r in rows], n=n, seed=seed, jit=.01), color, lambda P: [b.mixw(('torso', 1 - k), ('halfHead', k)) for k in b.step(y - .07, y + .09, P[:, 1])])
    if chest: M.add('chest', *lowpoly(chest, 60, .012, sym=True), color, 'torso')
def tail(M, rows, colors, n=8, seg=14, bones=3, jit=.02, seed=5, shag=0., up=(0, 0, 1)):
    """尾巴。rows: [(x, y, z, 粗)…] 或再加一个横着的粗；colors(第几段的位置 0～1, 第几圈, 第几条棱) → 颜色。shag 毛尖往外翘多少。"""
    R = np.array([r if len(r) > 4 else (*r, r[3]) for r in rows], float); Q = sdf.catmull(R, seg); C = Q[:, :3]; g = np.random.default_rng(seed); T = np.gradient(C, axis=0); out = []
    for i, c in enumerate(C):
        t = unit(T[i]); v = np.array(up, float); v = unit(v - (v @ t) * t); u = np.cross(t, v); o = []
        for k in range(n):
            a = 2 * np.pi * (k + (i % 2) * .5) / n; f = 1 + g.uniform(-jit, jit) + (shag if (i + k) % 2 else -shag * .4); o.append(c + (np.cos(a) * u * Q[i, 3] + np.sin(a) * v * Q[i, 4]) * f)
        out.append(o)
    V, F, L = rings(out); m = len(C) - 1; k3 = np.arange(len(F)); cen = V[F].mean(1); near = np.array([np.argmin(np.linalg.norm(C - p, axis=1)) for p in cen]) / m
    up = np.array([sum(int(i) >= (l + 1) * n for i in f) if l >= 0 else 0 for f, l in zip(F, L)])       # 这个三角形有几个角在靠尖的那一圈上：两个的尖朝根，锯齿的颜色分界就靠它
    col = np.array([colors(x, l if l >= 0 else (0 if l == -1 else m), k, u) for x, l, k, u in zip(near, L, k3, up)], object)
    s = np.linspace(0, 1, len(C))
    def w(P):
        o = []
        for p in P:
            k = s[np.argmin(np.linalg.norm(C - p, axis=1))]; o.append(b.mixw(('tail', max(0, 1 - k * 3)), ('tail2', max(0, 1 - abs(k * 3 - 1))), ('tail3', max(0, 1 - abs(k * 3 - 2)) if k < 2 / 3 else 1)) if bones == 3 else {'tail': 1.})
        return o
    p = M.add('tail', V, F, col, w); p['spine'] = C; return p
def plume(M, rows, cut, color='fur', core='tailc', long=(1, .8, 1, .8, 1, .8), n=6, lift=.012, seed=5):
    """大尾巴：外头一层毛盖到第 cut 圈，末了岔成几个尖（long 各有多长），里头浅色的芯子接着收到尾巴尖。rows: [(x, y, z, 上下粗, 左右粗)…]，一行就是一圈。"""
    R = np.array(rows, float); C = R[:, :3]; Q = sdf.catmull(R, 14)[:, :3]; T = np.gradient(C, axis=0); g = np.random.default_rng(seed); rings_, outs = [], []
    for i, c in enumerate(C):
        t = unit(T[i]); v = np.array([0, 0, 1.]); v = unit(v - (v @ t) * t); u = np.cross(t, v); u = -u if u @ [-.7, 1, 0] < 0 else u; o, q = [], []
        for k in range(n): a = 2 * np.pi * (k + .5 * (i % 2)) / n; h = np.cos(a) * u * R[i, 3] + np.sin(a) * v * R[i, 4]; o.append(c + h * (1 + g.uniform(-.03, .03))); q.append(unit(h))
        rings_.append(np.array(o)); outs.append(np.array(q))
    s = np.linspace(0, 1, len(Q)); w = lambda P: [(lambda k: b.mixw(('tail', max(0, 1 - k * 3)), ('tail2', max(0, 1 - abs(k * 3 - 1))), ('tail3', max(0, 1 - abs(k * 3 - 2)) if k < 2 / 3 else 1)))(s[np.argmin(np.linalg.norm(Q - p, axis=1))]) for p in P]
    V, F, _ = rings(rings_[:cut + 1]); M.add('tail', V, F, color, w)
    V, F, _ = rings([C[cut - 1] + (rings_[cut - 1] - C[cut - 1]) * .8, C[cut] + (rings_[cut] - C[cut]) * .93, *rings_[cut + 1:]]); M.add('tailcore', V, F, core, w)
    for k in range(n):
        A, B, O = rings_[cut][k], rings_[cut][(k + 1) % n], unit(outs[cut][k] + outs[cut][(k + 1) % n]); m = (A + B) / 2; f = long[k % len(long)]; nx = rings_[min(cut + 1, len(C) - 1)]; j = min(range(n), key=lambda q: -((outs[min(cut + 1, len(C) - 1)][q]) @ O)); e = C[cut + 1] + (nx[j] - C[cut + 1]) * (1 + lift * 5); tip = m + (e - m) * f + O * lift
        M.add(f'tailtuft{k}', *hull([A + O * .002, B + O * .002, m * .62 + tip * .38 + O * lift * 1.6, m * .6 + tip * .4 - O * lift * 1.5, m + O * lift * .8, tip]), color, w)
def tail_bones(J, rows, k=(1 / 3, 2 / 3)):
    """尾巴后两节的关节放在哪：相对上一节。"""
    R = np.array([r if len(r) > 4 else (*r, r[3]) for r in rows], float); Q = sdf.catmull(R, 14)[:, :3]; a, c = Q[int(round(len(Q) * k[0]))], Q[int(round(len(Q) * k[1]))]; f = lambda v: [round(float(x), 4) for x in v]
    return {'tail2': ['tail', f(a - J['tail'])], 'tail3': ['tail2', f(c - a)]}
def skirt_bones(J, y, x=.1, z=.12, sash=None):
    d = float(y - J['body'][1]); o = {'skFR': ['body', [x, d, z]], 'skFL': ['body', [x, d, -z]], 'skBR': ['body', [-x, d, z]], 'skBL': ['body', [-x, d, -z]]}
    if sash: o['sashEnds'] = ['body', [round(sash[0], 4), round(sash[1] - float(J['body'][1]), 4), round(sash[2], 4)]]
    return o
def show(M, pal, path, yaws=(0, 90, 180, -38), size=(1800, 740), center=.95, height=2.13, gap=1.3, samples=12, pitch=3):
    import look
    look.lights(); look.bpy.context.scene.cycles.samples = samples; rgb = {k: [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255] for k, v in pal.items()}
    for i, yaw in enumerate(yaws):
        a = np.radians(yaw); V, F, C, n = [], [], [], 0
        for p in kit.expand(M.parts):
            c = p['V']; V.append(np.stack([c[:, 0] * np.cos(a) + c[:, 2] * np.sin(a), c[:, 1], -c[:, 0] * np.sin(a) + c[:, 2] * np.cos(a)], 1) + [0, 0, gap * ((len(yaws) - 1) / 2 - i)]); F.append(p['F'] + n); n += len(c); C += [rgb[k] for k in p['C']]
        look.add('t%d' % i, np.vstack(V), np.vstack(F), C)
    look.shoot(path, *size, 0, pitch, (0, center, 0), height)
def brush(M, rows, base, tufts, n=8, seg=10, jit=.04, seed=5, tipc=None, tipat=.72):
    """蓬松的大尾巴：一根筒，外面一撮撮顺着往尖上盖的长毛。tufts: [(沿尾巴 0～1, 绕着转多少度, 多长, 宽, 颜色)…]；角度 0 是上（后）面，90 是右边。"""
    import canid
    p = tail(M, rows, lambda s, l, k, u: tipc if tipc and s > tipat else base, n=n, seg=seg, jit=jit, seed=seed); w = p['bone']
    R = np.array([r if len(r) > 4 else (*r, r[3]) for r in rows], float); Q = sdf.catmull(R, 40); C = Q[:, :3]; T = np.gradient(C, axis=0)
    for i, (s, a, L, wd, c) in enumerate(tufts):
        k = int(round(s * (len(C) - 1))); t = unit(T[k]); v = np.array([0, 0, 1.]); u = unit(np.cross(t, v)); u = -u if u @ [-.6, 1, 0] < 0 else u; r = np.radians(a); o = np.cos(r) * u + np.sin(r) * v
        ru, rv = Q[k, 3], Q[k, 4]; base_ = C[k] + (np.cos(r) * u * ru + np.sin(r) * v * rv) * .62; d = unit(unit(T[min(len(T) - 1, k + 6)]) + o * .28); tip = base_ + d * L
        M.add(f'tailtuft{i}', *canid.tuft(base_, tip, wd, min(ru, rv) * .62, up=o), c, w)
    return p
