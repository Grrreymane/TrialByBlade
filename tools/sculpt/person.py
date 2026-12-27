"""一个人的身子：按身材和穿着一次搭好（各人各的在 folk*.py）。"""
import numpy as np, kit, dress as d, body as b, canid, cage, sdf
lerp = b.lerp
class At:
    """头用的坐标：原点在脖子的关节，单位厘米，x 前、y 上、z 右。k 整个放大多少。"""
    def __init__(s, o, k=1.0, pitch=0): s.o, s.k, s.a = np.asarray(o, float), k * .01, np.radians(pitch)
    def __call__(s, x, y, z=0): c, n = np.cos(s.a), np.sin(s.a); return tuple(s.o + np.array([x * c - y * n, x * n + y * c, z]) * s.k)
    def pts(s, *a): return [s(*q) for q in a]
    def both(s, *a): return [s(*q) for q in a] + [s(q[0], q[1], -q[2]) for q in a if len(q) > 2 and q[2]]
def head(M, H, blocks, eye=None, ear=None, colors=('line', 'iris', 'line', 'white')):
    """blocks: {名字: (点, 颜色, 是不是只有右边一块)}；eye: 几圈点（黑框、虹膜、瞳孔、高光）；ear: canid 的耳朵。"""
    for n, (q, c, side) in blocks.items(): M.add(n, *kit.hull(H.pts(*q) if side else H.both(*q)), c, 'head', mirror=side)
    if eye: canid.eye(M, H, *(list(eye) + [None] * 4)[:4], colors=colors)
    for e in (ear if isinstance(ear, list) else [ear] if ear else []):
        o = np.array(H(*e['root'])); up = np.array(H(*e['tip'])) - o; q = [(x * H.k, y * H.k) for x, y in e['outline']]; V, F, L = kit.ear(o, up, e.get('fwd', (.8, 0, .6)), q, e.get('depth', 3) * H.k, rim=e.get('rim', .72), bulge=e.get('bulge', .35)); c = e['colors']
        M.add('ear', V, F, np.where(L == 'in', c[0], np.where(L == 'back', c[2], c[1])), 'head', mirror=True)
def horn(M, pts, rs, color='horn', n=6, bone='head', mirror=True, tipc=None):
    """角：沿一条线越来越细。"""
    V, F, L = d.loft(pts, rs, n=n, spin=.5, up=(0, 1, .01), full=True); m = len(pts) - 2; M.add('horn', V, F, np.array([tipc if tipc and (l >= m or l == -2) else color for l in L], object), bone, mirror=mirror)
def torso(J, belt, sw=.24, df=.15, db=.15, ww=.17, wf=.14, wb=.13, hw=.19, more=(), k=.05, slope=.90):
    """躯干：sw 肩半宽，df/db 胸前后，ww/wf/wb 腰，hw 胯，slope 肩头收多少（脖子短的人收多一点）。belt 腰带多高。"""
    ny, sy = J['neck'][1], J['shoulderR'][1]; m = lerp(sy, belt, .55)
    r = [[ny + .015, .02, -.72 * db, .36 * sw, 2.1], [ny - .015, .34 * df, -.86 * db, slope * .70 * sw, 2.1], [max(sy + .052, belt + .2), .62 * df, -.97 * db, slope * sw, 2.2], [sy - .005, .90 * df, -1.02 * db, .985 * sw, 2.4], [sy - .10, df, -db, .97 * sw, 2.6], [m, lerp(df, wf, .4), -lerp(db, wb, .5), lerp(sw, ww, .42), 2.6], [belt + .06, wf * 1.02, -wb * 1.02, ww * 1.06, 2.5], [belt, wf, -wb, ww, 2.5], [belt - .07, wf * 1.04, -wb * 1.08, hw, 2.4]]
    r = sorted(r, key=lambda q: -q[0]); keep = [r[0]]
    for q in r[1:]:
        if keep[-1][0] - q[0] > .02: keep.append(q)
    return d.shape(keep, *more, k=k)
# 上衣的大块面，从赤狐那件短衫上量来的：(绕身子多少度：0 正前、90 右边、180 正后；多高：0 领口、1 肩、2 腰带；往外撑几倍)
COAT = dict(cb0=(180, -.12), cb1=(144, -.11), st=(115, -.10), sf=(78, .06), n1=(36, .36), n0=(0, .52), sh=(109, .24), af=(77, .82), ab=(129, .80),
            cr0=(50, .56), cr1=(38, 1.22, 1.02), ce0=(0, 1.0), ce1=(0, 1.26, 1.01), ce2=(0, 1.58), m1=(20, 1.34, 1.01), ua=(82, 1.38, .98), wf0=(0, 1.64), wf1=(34, 1.60), ws=(88, 1.64), hf0=(0, 1.79, 1.06), hf1=(34, 1.80, 1.06), hs=(90, 1.73, 1.08), tf0=(0, 1.88, .98), tf1=(36, 1.88, .98), ts=(90, 1.87, .98),
            bk1=(142, .44), bk2=(145, 1.08), bv=(180, 1.0), ub=(131, 1.40, .98), bl0=(180, 1.42), bl1=(146, 1.42), wb0=(180, 1.62), wb1=(142, 1.63), hb0=(180, 1.77, 1.06), hb1=(143, 1.77, 1.07), tb0=(180, 1.87, .98), tb1=(142, 1.87, .98))
COAT_FACES = ('st sh af cr0 sf,sf cr0 n1,n1 cr0 ce0 n0,af cr1 cr0,cr0 cr1 m1 ce0,ce0 m1 ce1,af ua wf1 cr1,cr1 wf1 m1,m1 ce2 ce1,m1 wf1 wf0 ce2,ua ws wf1,cb0 cb1 bk1 bv,cb1 st sh bk1,bk1 sh ab bk2,bk1 bk2 bv,bv bk2 bl1 bl0,bk2 ab ub bl1,bl0 bl1 wb1 wb0,bl1 ub ws wb1,ua ub ws,sh af ua ub ab,wf0 wf1 hf1 hf0,wf1 ws hs hf1,ws wb1 hb1 hs,wb0 wb1 hb1 hb0'.split(','), 'hf0 hf1 tf1 tf0,hf1 hs ts tf1,hs hb1 tb1 ts,hb0 hb1 tb1 tb0,tf0 tf1 ts tb1 tb0'.split(','), ['st sf n1 n0 cb0 cb1'])
def coat(M, s, J, belt, color='cloth', dark='cloth2'):
    """照身材 s 裁一件上衣：每个点贴到身子表面上，块面和主角的衣服一样大。"""
    ny, sy = J['neck'][1], J['shoulderR'][1]; F = lambda P: s(np.asarray(P, sdf.F)); X = np.linspace(-.55, .55, 441); c = cage.Cage(lambda *p: p)
    for k, (a, h, *e) in COAT.items():
        y = ny + (sy - ny) * h if h < 1 else sy + (belt - sy) * (h - 1); on = X[F(np.stack([X, X * 0 + y, X * 0], 1)) < 0]; x0 = (on[0] + on[-1]) / 2
        z = np.linspace(0, .6, 241); zs = z[F(np.stack([z * 0 + x0, z * 0 + y, z], 1)) < 0][-1]; r = np.radians(a); v = np.array([np.cos(r) * (on[-1] - on[0]) / 2, np.sin(r) * zs]); L = np.linalg.norm(v); v /= L
        t = np.linspace(L * .4, L * 1.7, 160); t = t[F(np.stack([x0 + v[0] * t, t * 0 + y, v[1] * t], 1)) < 0][-1] * (e[0] if e else 1); c.at(**{k: (x0 + v[0] * t, y, v[1] * t)})
    for q, col in zip(COAT_FACES, (color, dark, 'hollow')): c.face(col, *q)
    V, T, C = c.mesh((0, lerp(sy, belt, .3), 0)); return M.add('shirt', np.vstack([V, V * [1, 1, -1]]), np.vstack([T, T[:, ::-1] + len(V)]), np.concatenate([C, C]), b.rigid('torso'))
def shirt(M, s, J, belt, v=.24, vw=.10, color='cloth', inner='fur', trim='trim', trimw=.05, sw=.24, wf=.14, wb=.13, thick=.016, df=.15):
    """斜襟的上衣：领口开到哪、两条领子。"""
    ny = J['neck'][1]; p = coat(M, s, J, belt, color); bot = ny - v
    if v: d.cut_v(p, ny + .06, bot, vw, color=inner, mid=(lerp(ny + .02, bot, .42), vw * .64)); kit.tidy(p)
    if trim and v:
        w = trimw * 1.18; back = -.72 * .9 * wb * 1.05
        for sg, n, t, low in ((1, 'collar', thick, 0), (-1, 'collar2', thick * 1.45, 1)):
            path = [(back, ny + .005, -.04 * sg), (back * .96, ny + .008, .035 * sg), (back * .5, ny + .012, vw * .92 * sg), (.1 * df, ny - .005, vw * 1.12 * sg), (.6 * df, lerp(ny, bot, .42), vw * .72 * sg), (.92 * df, lerp(ny, bot, .78), vw * .32 * sg), (df, bot - .01, -.008 * sg)]
            W = [w * .84, w * .9, w, w * 1.05, w * 1.05, w, w * .8]
            if low: path += [(wf, lerp(bot, belt + .05, .5), .035), (wf, belt + .055, .07)]; W += [w * .66, w * .22]
            d.collar(M, s, path, W, trim, t, 9 if low else 7, n)
    return p

# ---------- 省事的整套 ----------
def legs(M, J, belt, g=.13, ww=.16, wf=.13, wb=.12, hw=.18, wrap=(.060, .062, .046, .050), ys=(.215, .165), colors=('wrap', 'wrap2'), foot=('paw', 22, .92, 4, True), pants='pants', hem='pants2', seg=9, footc='fur', shape='lantern', soft=0.):
    """裤子、绑腿、脚。g 大腿多粗；shape: lantern 灯笼裤 / straight 直筒塞进靴子 / short 半截裤。"""
    hy = J['hipR'][1]
    if shape == 'lantern': rows, h = [(-.28, g * .84, g * .80), (-.06, g * .98, g * .92), (.2, g * 1.03, g * .99, (0, 0, .006)), (.76, g * 1.07, g * 1.06, (-.004, 0, .013)), (1.06, g * .78, g * .77), (1.18, g * .6, g * .58)], (1.10, 1.33, g * .72, g * .62)
    elif shape == 'short': rows, h = [(-.06, g * .84, g * .92), (.25, g * .97, g * 1.02, (0, 0, .010)), (.6, g * .97, g, (0, 0, .012)), (.86, g * .90, g * .92, (0, 0, .006)), (.92, g * .6, g * .6)], (.80, 1.0, g * .90, g * .94)
    else: rows, h = [(-.06, g * .80, g * .88), (.2, g * .92, g * .97, (0, 0, .010)), (.6, g * .86, g * .88, (0, 0, .010)), (1.0, g * .70, g * .71), (1.3, g * .64, g * .65), (1.4, g * .5, g * .5)], None
    lo = hy * .985
    d.pants(M, J, rows, [[belt - .02, wf * .96, -wb * .96, ww * .96, 2.3], [lerp(belt, lo, .55), wf * 1.0, -wb * 1.05, lerp(ww, hw, .8) * .97, 2.3], [lo - .01, wf * .95, -wb * 1.03, hw * .95, 2.3], [lo - .11, wf * .6, -wb * .7, hw * .6, 2]], n=min(seg, 8), jit=.02, hem=h, color=pants, hemc=hem)
    if ys: d.bindings(M, J, 1.27 if shape != 'short' else .9, wrap[:2], wrap[2:], [y for y in ys if y < d.on(J, 1.27, 'leg')[1] - .02], colors=(*colors, colors[1]))
    elif shape == 'short': M.add('calf', *d.limb(J, [(.86, wrap[0] * 1.05, wrap[1] * 1.05), (1.0, wrap[0] * 1.08, wrap[1] * 1.06), (1.35, wrap[0] * 1.06, wrap[1] * 1.06, (-.008, 0, 0)), (1.75, wrap[2], wrap[3]), (2.1, wrap[2], wrap[3])], 'leg', n=seg, jit=.02), colors[0], b.leg_w(J), mirror=True)
    k = foot[0]
    if k == 'paw': d.feet(M, J, foot[1], foot[2], toes=foot[3], claws=foot[4], color=footc)
    elif k == 'boot':
        d.boots(M, J, foot[1], foot[2], curl=foot[3] if len(foot) > 3 else 0.)
        t = foot[4] if len(foot) > 4 else 1.34; M.add('bootleg', *d.limb(J, [(t, .076 * foot[2], .078 * foot[2]), (t + .06, .083 * foot[2], .085 * foot[2]), (1.72, .066 * foot[2], .068 * foot[2]), (2.0, .060 * foot[2], .062 * foot[2]), (2.12, .056 * foot[2], .056 * foot[2])], 'leg', n=seg, jit=.012), 'leather', b.leg_w(J), mirror=True)
    elif k == 'hoof':
        d.hoofs(M, J, foot[1], foot[2])
        if not ys: M.add('shin', *d.limb(J, [(1.24, wrap[0] * .92, wrap[1] * .92), (1.5, wrap[0] * .86, wrap[1] * .86, (-.008, 0, 0)), (1.8, wrap[2], wrap[3]), (2.1, wrap[2], wrap[3])], 'leg', n=seg, jit=.02), footc, b.leg_w(J), mirror=True)
    elif k == 'talon': d.talons(M, J, foot[1], foot[2])
def arms(M, J, g=.09, kind='short', cloth='cloth', cuffc='cloth', fore=(.050, .050), fur='fur', hand=(1.0, .115, True), n=8, seed=2, bracer=None):
    """袖子和胳膊。g 袖子多粗，fore 小臂多粗。kind: short 半袖 / long 到腕 / wide 宽袖 / bare 光膀子 / tight 紧袖。"""
    a, c = fore
    if kind == 'short': d.arm_tiers(M, J, 'sleeve', [[(-.10, g * .42, g * .46, (0, 0, -.64 * g)), (.0, g * .87, g * .86, (0, 0, -.25 * g)), (.2, g, g * .98), (.45, g, g), (.60, g * .93, g * .92), (.66, g * .55, g * .55)]], cloth, n=n, jit=.015, seed=seed); d.rolled(M, J, 'cuff', .46, .76, g * .93, g, color=cuffc, thick=.013, seg=n, jit=.015); s0 = .62
    elif kind == 'long': d.arm_tiers(M, J, 'sleeve', [[(-.12, g * .44, g * .48, (0, 0, -.68 * g)), (-.01, g * .88, g * .87, (0, 0, -.27 * g)), (.25, g, g * .98), (.6, g * .96, g * .95), (.95, g * .92, g * .92), (1.02, g * .6, g * .6)], [(.9, g * .7, g * .7), (1.0, g * .92, g * .92), (1.35, g * .92, g * .92), (1.62, g * .84, g * .84), (1.68, g * .5, g * .5)]], cloth, n=n, jit=.015, seed=seed); d.rolled(M, J, 'cuff', 1.55, 1.82, g * .84, g * .92, color=cuffc, thick=.013, seg=n, jit=.015); s0 = 1.6
    elif kind == 'wide':
        # 宽袖：到手腕，口子大大地垂下来
        d.arm_tiers(M, J, 'sleeve', [[(-.12, g * .44, g * .48, (0, 0, -.68 * g)), (-.01, g * .88, g * .87, (0, 0, -.27 * g)), (.25, g, g * .98), (.6, g * .98, g * .97), (.95, g * 1.02, g * .98, (-.006, 0, 0)), (1.03, g * .7, g * .7)]], cloth, n=n, jit=.015, seed=seed); d.rolled(M, J, 'cuff', .88, 1.86, g * 1.0, g * 1.62, color=cloth, thick=.014, seg=n + 2, deep=.14, jit=.02); s0 = 1.2
    elif kind == 'tight': d.arm_tiers(M, J, 'sleeve', [[(-.14, g * .46, g * .5, (0, 0, -.68 * g)), (-.02, g * .86, g * .85, (0, 0, -.28 * g)), (.25, g * .92, g * .9), (.8, g * .78, g * .77), (1.0, g * .78, g * .77), (1.5, g * .66, g * .66), (1.6, g * .5, g * .5)]], cloth, n=n, jit=.015, seed=seed, mid=.2); s0 = 1.45
    else: M.add('upper', *d.limb(J, [(-.22, g * .4, g * .42, (0, 0, -.9 * g)), (-.10, g * .84, g * .82, (0, 0, -.42 * g)), (.12, g * 1.0, g * .96, (0, 0, -.06 * g)), (.45, g * .92, g * .88, (.004, 0, 0)), (.8, g * .76, g * .74), (1.02, g * .74, g * .72), (1.12, g * .5, g * .5)], n=n, jit=.02, seed=seed), fur, b.arm_w(J, 'R', near=0, mid=.22), mirror=True); s0 = .92
    d.forearm(M, J, [(s0, a * .88, c * .88), *([(1.0, a * .98, c * .98)] if s0 < .98 else []), (max(1.3, s0 + .1), a * 1.08, c * 1.08, (.004, 0, .003)), (1.72, a * .86, c * .87), (2.05, a * .74, c * .80)], color=fur, n=min(n, 7))
    if bracer: M.add('bracer', *d.limb(J, [(1.18, a * 1.05, c * 1.05), (1.20, a * 1.24, c * 1.24), (1.5, a * 1.18, c * 1.18), (1.88, a * 1.0, c * 1.04), (1.90, a * .8, c * .85)], n=n, spin=0), bracer, b.arm_w(J, 'R'), mirror=True)
    d.hands(M, J, k=hand[0], reach=hand[1], claws=hand[2], color=fur)
def rims(M, J, rows, color, n=9):
    """护腕上下两道箍。rows [(在胳膊上哪里, 多粗)…]。"""
    for t, r in rows: M.add('rim', *d.limb(J, [(t - .045, r * .97, r * .97), (t - .03, r * 1.06, r * 1.06), (t + .03, r * 1.04, r * 1.05), (t + .045, r * .93, r * .94)], n=n, spin=0), color, b.arm_w(J, 'R'), mirror=True)
def left_hand(J, reach, diag=10):
    """左手里握着的东西：t 顺着手心的空当朝前，u 朝外，v 是剩下的那边。给 palmL 用。"""
    put = b.frame(J['wristL'], J['wristL'] - J['elbowL'], (1, 0, 0)); c = np.array([0, -reach, 0]); a = np.radians(diag); ax = np.array([np.cos(a), -np.sin(a), 0]); up = np.array([0, 0, 1.]); sd = np.cross(ax, up); return lambda t, u=0, v=0: put(c + ax * t + up * u + sd * v)
def skirt(M, belt, y1, r, back=None, flare=1.3, front=(-10, 20), color='cloth', n=4, split=178, lift=.01, wave=1., edge=None):
    d.flap(M, 'flapFR', front[0], 92, belt - .028, y1, r, 'skFR', color, n=n, flare=flare, lift=lift, back=back, wave=wave); d.flap(M, 'flapFL', front[1], -92, belt - .028, y1 - .01, r, 'skFL', color, n=n, flare=flare, back=back, wave=wave); d.flap(M, 'flapBR', 88, split, belt - .028, y1 - .015, r, 'skBR', color, n=n, flare=flare, back=back, mirror=True, wave=wave)
def plate(M, name, pts, thick, color, bone='torso', mirror=True): return M.add(name, *kit.flat_poly(pts, thick), color, bone, mirror=mirror)
def rows_panel(M, name, rows, thick, color, bone='torso', mirror=False): V, F = b.panel(rows, thick); return M.add(name, V, F, color if isinstance(color, str) else np.array([color[(k // 2) % len(color)] for k in range(len(F))], object), b.rigid(bone) if isinstance(bone, str) else bone, mirror=mirror)
def pads(M, J, R=.13, color='iron', rim='gold', y=.045, out=.05, tiers=3):
    """披膊：一片压一片的护肩。"""
    A = J['shoulderR']
    for i in range(tiers):
        r = R * (1 - .06 * i); o = A + np.array([0, y - .062 * i, out + .026 * i]); rows = []
        for t, f in ((0, .62), (.5, .96), (1, 1.0)): rows.append([tuple(o + np.array([np.sin(np.radians(a)) * r * 1.02, -t * .085 + .03 - abs(a) * .00028, np.cos(np.radians(a)) * r * f * .72])) for a in (-84, -42, 0, 42, 84)])
        rows_panel(M, f'pad{i}', rows, .014, color, 'torso', True)
        if rim: rows_panel(M, f'padrim{i}', [[tuple(np.array(p) + [0, .012, .004]) for p in rows[-1]], [tuple(np.array(p) + [0, -.012, .008]) for p in rows[-1]]], .028, rim, 'torso', True)
def lamellar(M, s, y0, y1, colors=('iron', 'iron2'), rows=4, seg=16, thick=.02, bone='torso', span=None):
    """札甲：一圈圈小甲片。"""
    h = (y1 - y0) / rows
    for i in range(rows):
        V, F = b.band(s, y0 + h * i, y0 + h * (i + 1) + .012, thick * (1 + .25 * (i % 2)), seg, jit=.0, seed=i); M.add(f'lam{i}', V, F, np.array([colors[(k // 8 + i) % 2] for k in range(len(F))], object), b.rigid(bone))
def cape(M, J, y1, w0=.20, w1=.36, color='cape', color2='cape2', back=.16, n=7, bone='cloak', sweep=.10):
    """披风：几折，挂在 cloak 骨头上。"""
    y0 = J['shoulderR'][1] + .045; rows = []
    for t in (0, .33, .7, 1.): rows.append([(-back - sweep * t ** 1.3 - (.035 if k % 2 else 0) * (.3 + t), lerp(y0, y1, t) - (.03 if k % 2 and t == 1 else 0), (k / (n - 1) - .5) * 2 * lerp(w0, w1, t ** .8)) for k in range(n)])
    V, F = b.panel(rows, .012); M.add('cape', V, F, np.array([color if (k // 4) % 2 else color2 for k in range(len(F))], object), lambda P: [b.mixw(('torso', 1 - q), (bone, q)) for q in b.step(y0 - .01, y0 - .14, P[:, 1])])
def cloak_bone(J, back=.16): return {'cloak': ['torso', [round(-back - 0., 4), round(float(J['shoulderR'][1] + .03 - J['body'][1] - .06), 4), 0]]}
def lion_ring(M, H, rows, colors, seed=1, bone='head'):
    """脸四周一圈往外炸的鬃毛：rows 每层 (前后位置 x, 半径, 几撮, 多长, 宽, 厚, 往后倒多少)，单位厘米。"""
    g = np.random.default_rng(seed); k = 0
    for x, r, n, L, w, t, lean in rows:
        for i in range(n):
            a = 2 * np.pi * (i + .5 * (k % 2)) / n; o = np.array([0, np.cos(a), np.sin(a)]); q = 1 + g.uniform(-.14, .14); root = np.array([x, 13, 0]) + o * r; tip = root + (o * np.cos(lean) + np.array([-np.sin(lean), -.12, 0])) * L * q
            M.add(f'mane{k}{i}', *canid.tuft(np.array(H(*root)), np.array(H(*tip)), w * H.k * q, t * H.k, up=(1, .1, 0)), colors[(i + k) % len(colors)], bone)
        k += 1
