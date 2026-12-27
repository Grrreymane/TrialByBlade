"""三章的对头：屠三刀 野猪、夜无声 黑豹、铁山 犀牛。三位掌门：周定岳 狮、陆听弦 鹿、柳疏风 鹤。掌柜 鼠。"""
import numpy as np, kit, dress as d, body as b, canid
from person import At, head, horn, torso, shirt, legs, arms, skirt, pads, lamellar, rows_panel, cape, cloak_bone, lion_ring, rims, left_hand
from folk1 import BASE
from folk2 import tube, ring_pts
from sdf import ell, cap, rot, box
from kit import hull
lerp = b.lerp
def lam_bone(y0, y1, bone='skFR'): return lambda P: [b.mixw(('body', 1 - q), (bone, q)) for q in b.step(y0 - .02, y1, P[:, 1])]
def tassets(M, r, rows, colors, angs=(18, 38, 58, 78, 98), rim=None, back=None):
    """腿裙：几排甲片压在衣摆外头。rows [(上, 下, 往外撑几倍)…]。"""
    y0, y1 = rows[0][0], rows[-1][1]
    for i, (a0, a1, f) in enumerate(rows):
        P = [[(np.cos(np.radians(a)) * r[0] * f * (1 + .06 * t) + .02 * np.sign(np.cos(np.radians(a))), lerp(a0, a1, t), np.sin(np.radians(a)) * r[1] * f * (1 + .06 * t) + .01) for a in angs] for t in (0, 1)]
        rows_panel(M, f'tasset{i}', P, .024, colors, lam_bone(y0, lerp(y0, y1, .7)), mirror=True)
        if rim: rows_panel(M, f'tassetrim{i}', [[(x, y + .013, z) for x, y, z in P[1]], [(x * 1.01, y - .012, z * 1.01) for x, y, z in P[1]]], .034, rim, lam_bone(y0, lerp(y0, y1, .7)), mirror=True)
def mirror_plate(M, x, y, r=.09, sg=1, rim='gold', face='steel2', n=10):
    """护心镜。"""
    V, F, L = d.loft([(x - .055 * sg, y, 0), (x - .02 * sg, y, 0), (x, y, 0), (x + .012 * sg, y, 0)], [r, r * 1.02, r * .78, r * .38], n=n, up=(0, 1, 0), spin=0, full=True); M.add('mirror', V, F, np.array([rim if l in (-1, 0) else face if l == 1 else {'steel2': 'steel'}.get(face, face) for l in L], object), 'torso')
def cleaver(M, A, B, w, nrm, bone='torso', thick=.012):
    """背上的大剁刀：A 刀柄头，B 刀尖那头，w 刀面多宽。"""
    A, B = np.array(A, float), np.array(B, float); t = b.unit(B - A); n = b.unit(np.array(nrm, float)); s = np.cross(t, n); L = np.linalg.norm(B - A); P = lambda a, c, e: A + t * a * L + s * c * w + n * e * thick
    M.add('clv', *hull([P(.36, -.5, 1), P(.36, .5, 1), P(1, -.5, 1), P(1, .5, 1), P(.36, -.5, -1), P(.36, .5, -1), P(1, -.5, -1), P(1, .5, -1)]), 'steel2', bone); M.add('clve', *hull([P(.36, .45, 1), P(1, .45, 1), P(.36, .45, -1), P(1, .45, -1), P(.37, .72, 0), P(.99, .72, 0)]), 'steel', bone)
    tube(M, 'clvh', [A, A + t * L * .34], [.021, .021], 'grip', bone, n=6); tube(M, 'clvg', [A + t * L * .32, A + t * L * .37], [.036, .036], 'gold', bone, n=6)

# ---------- 屠三刀：野猪屠户。手里一把，背上交叉两把，皮围裙 ----------
class tu:
    J = d.joints(leg=.77, hipz=.165, foot=.275, sh=(-.055, 1.43, .335), upper=.35, fore=.30, out=.23, neck=(.055, 1.535), tail=(-.2, .90), ankle=.13)
    PAL = dict(BASE, fur=0x7c6656, fur2=0x665345, face=0xc59a86, face2=0xb08674, hair=0x3b2d28, iris=0xe0922e, horn=0xf0e6d0, ear=0xb08674, cloth=0x8e372d, cloth2=0x7b2e26, trim=0xc79d58, sash=0xb48a45, sash2=0x9e783a, pants=0x4b4044, pants2=0x3f3639, leather=0x6b4836, leather2=0x583a2b, iron=0x7f828b, iron2=0x6a6d77, red=0xb0402e, red2=0x95362a)
    RIG = dict(style='sword', arms='broad', height=1.95, gripReach=.160, extra=d.skirt_bones(J, 1.02, .13, .14))
    def build():
        s, M = tu, kit.Mesh(); J = s.J; H = At(J['neck'], 1.24); belt = 1.045
        head(M, H, dict(
            skull=([(-9, 5, 0), (-12, 13, 0), (-11, 13, 8), (-6, 20, 0), (-5, 20, 7), (3, 21.5, 0), (3, 21, 6), (9, 18.4, 0), (8.6, 18, 6), (3, 15.6, 11), (-5, 11, 11.4), (0, 4, 9), (7, 6, 8.6), (9.6, 13, 8)], 'fur', False),
            snout=([(8.6, 18.6, 0), (8.6, 18, 5), (18.4, 12.8, 0), (18.2, 12.6, 3.7), (17.8, 7.6, 3.9), (8, 8, 8.8), (8, 14.4, 9.2), (18, 7.4, 0)], 'fur', False),
            disc=([(17.6, 13.6, 0), (17.4, 13.4, 3.7), (20.2, 12.8, 0), (20, 12.4, 3.2), (20, 8.2, 3.4), (20.2, 7.8, 0), (17.4, 7.2, 4.1), (20.2, 10.2, 4.2), (17.4, 10.4, 4.8)], 'face', False),
            nostril=([(20.4, 11.2, .7), (20.3, 11.2, 2.3), (20.4, 9.2, .8), (20.3, 9.2, 2.2), (19.4, 10.2, 1.5)], 'line', True),
            jaw=([(16.6, 7.8, 3.4), (17, 7.8, 0), (14.6, 4, 0), (14.2, 4, 3.4), (4, 1.6, 6.8), (3, 8, 9.4), (9, 8.2, 8.4)], 'fur2', False),
            brow=([(5.6, 19, 9.6), (9.4, 18.8, 5), (11.6, 16.6, 4.2), (10.2, 15.2, 8.6), (4.8, 16.2, 11.4), (7, 20, 5)], 'fur2', True),
            cheek=([(8, 13, 9), (3, 15, 11.6), (-3, 8, 13), (0, 1.6, 10), (8, 5, 8.6), (4, 8, 6)], 'fur2', True)),
            eye=([(8.8, 15.7, 9.4), (10.8, 15.5, 7.4), (11.6, 14.1, 6.8), (10.4, 13.2, 7.8), (9.2, 13.7, 9.2)], [(9.4, 15.2, 8.9), (10.7, 15.0, 7.5), (10.9, 14.1, 7.4), (9.6, 13.9, 8.8)], [(9.9, 15.0, 8.4), (10.5, 14.9, 7.8), (10.5, 14.1, 7.8), (9.9, 14.1, 8.4)]),
            ear=dict(root=(-3, 17.6, 8.8), tip=(-7, 23, 16.5), fwd=(.88, .05, .35), outline=[(-2.8, -.6), (2.8, -.6), (3.9, 3.4), (2.0, 8), (0, 10.6), (-2.4, 7.4), (-3.9, 3)], depth=2.4, rim=.7, colors=('ear', 'fur', 'fur2')))
        horn(M, H.pts((14, 7, 5), (16, 8.6, 8), (16.4, 12.4, 10), (14.6, 16.6, 10.6), (12.6, 18.6, 10)), [.021, .020, .017, .010, .002], 'horn', n=6)
        for i, (x, y, tx, ty, w) in enumerate(((7, 18.6, 8.6, 25.5, 5), (3.6, 20.4, 3.4, 29, 6), (-.6, 20.8, -3.4, 30, 6.6), (-4.6, 19.2, -10, 27.6, 6.6), (-8, 15.4, -16, 21.6, 6.4), (-10, 10.6, -18.6, 13.6, 6.2), (-10, 6, -18, 5.4, 6))): M.add(f'crest{i}', *canid.tuft(np.array(H(x, y, 0)), np.array(H(tx, ty, 0)), w * H.k, .045, up=(0, 0, 1)), 'hair', 'head')
        d.neck(M, J, [(-.03, 1.40, .165, .18), (.02, 1.52, .138, .145), (.055, 1.65, .125, .13)], n=9)
        T = torso(J, belt, sw=.345, df=.205, db=.195, ww=.255, wf=.225, wb=.165, hw=.262, more=(ell((.085, 1.20, 0), (.18, .17, .22)), ell((.09, 1.35, .13), (.11, .11, .13)), ell((.09, 1.35, -.13), (.11, .11, .13))), k=.06, slope=.76)
        p = M.add('shirt', *kit.lowpoly(T, 250, .012), 'cloth', b.rigid('torso')); kit.paint(p, [(-.12, 1.60), (.12, 1.60), (.15, 1.40), (.145, 1.24), (.10, belt - .02), (-.10, belt - .02), (-.145, 1.24), (-.15, 1.40)], ('z', 'y'), 'fur', facing=(1, .2, 0), fmin=.12); kit.tidy(p)
        for sg in (1, -1): d.collar(M, T, [(-.18, 1.52, -.02 * sg), (-.14, 1.54, .09 * sg), (.0, 1.525, .15 * sg), (.13, 1.44, .15 * sg), (.21, 1.31, .155 * sg), (.255, 1.18, .13 * sg), (.235, belt + .03, .10 * sg)], [.055, .06, .064, .064, .062, .058, .05], 'trim', .022, 13, f'collar{sg}')
        arms(M, J, .140, 'bare', fore=(.098, .096), hand=(1.40, .160, True), n=9, bracer='leather'); rims(M, J, ((1.24, .121), (1.82, .103)), 'iron')
        d.arm_tiers(M, J, 'capsl', [[(-.09, .068, .074, (0, 0, -.12)), (.0, .140, .138, (0, 0, -.05)), (.17, .162, .158, (0, 0, -.008)), (.30, .156, .154), (.33, .10, .10)]], 'cloth', n=9, seed=2)
        pads(M, J, R=.170, color='leather', rim='trim', y=.075, out=.055, tiers=2)
        d.belt(M, T, belt - .066, belt + .066, 'sash', thick=.026, seg=18); mirror_plate(M, .262, belt, .075, 1, 'gold', 'iron'); r = (.232, .262)
        skirt(M, belt - .02, .70, (r[0], r[1] * 1.04), back=.190, flare=1.44, n=4)
        rows_panel(M, 'apron', [[(.255 + .02 * (1 - abs(k) * .5) + e, y, z * k) for k in (-1, 0, 1)] for y, z, e in ((belt - .05, .13, 0), (.80, .155, .070), (.56, .15, .115), (.50, .10, .12))], .02, 'leather', lambda P: [b.mixw(('body', 1 - q), ('skFR', q * .5), ('skFL', q * .5)) for q in b.step(belt - .06, .62, P[:, 1])])
        legs(M, J, belt - .02, g=.172, ww=.255, wf=.215, wb=.165, hw=.262, ys=None, foot=('boot', 22, 1.24, .0, 1.36), shape='lantern', seg=10)
        cleaver(M, (-.255, 1.70, .33), (-.235, 1.00, -.17), .17, (-1, 0, 0)); cleaver(M, (-.285, 1.70, -.33), (-.265, 1.00, .17), .17, (-1, 0, 0))
        M.add('tail', *d.loft([(-.21, .92, 0), (-.29, .88, .02), (-.33, .94, .05), (-.30, .98, .07)], [.017, .015, .012, .004], n=5), 'fur', 'tail'); return M

# ---------- 夜无声：黑豹。高领长衣，半张银面具，两把长匕首 ----------
class ye:
    J = d.joints(leg=.885, hipz=.105, foot=.19, sh=(-.05, 1.425, .215), upper=.32, fore=.29, out=.15, neck=(.005, 1.54), tail=(-.14, .93), ankle=.12)
    PAL = dict(BASE, fur=0x3a3846, fur2=0x2e2c39, ear=0x6d5a72, nose=0x1e1c24, iris=0xc4a4ff, silver=0xd6dae2, silver2=0xaab0bd, cloth=0x474064, cloth2=0x3b3554, trim=0xa79fce, sash=0x6d57a6, sash2=0x5c488e, pants=0x37343f, pants2=0x2d2a35, wrap=0x5e5674, wrap2=0x4f4863, leather=0x33303b, leather2=0x29262f, cape=0x352f4e, cape2=0x2b2641, gold=0xb9bfd0, grip=0x4d3f78)
    TAIL = [(-.13, .95, 0, .032), (-.27, .84, .01, .034), (-.42, .79, .03, .032), (-.55, .86, .06, .030), (-.62, 1.01, .08, .028), (-.59, 1.16, .09, .024), (-.50, 1.21, .09, .010)]
    RIG = dict(style='sword', arms='dagger', armk=1.35, height=1.90, gripReach=.120, extra={**d.skirt_bones(J, 1.15, .07, .095, sash=(.125, 1.16, .02)), **d.tail_bones(J, TAIL), **cloak_bone(J, .10)})
    def build():
        s, M = ye, kit.Mesh(); J = s.J; H = At(J['neck'], 1.14); belt = 1.165
        head(M, H, dict(
            skull=([(-8, 6, 0), (-10, 12, 0), (-9, 12, 7), (-6, 19, 0), (-5, 19, 6), (3, 21.5, 0), (3, 21, 5.4), (8, 18.6, 0), (7.8, 18.2, 5), (3, 16, 10), (-5, 11, 9.8), (0, 5.4, 8), (6.6, 6.6, 7), (9, 13, 6.8)], 'fur', False),
            bridge=([(7.6, 18.8, 0), (7.6, 18.4, 3.4), (14.8, 13.4, 0), (14.6, 13.2, 2.7), (14.4, 11, 3), (8.6, 12, 7), (8.6, 15.6, 6.6)], 'fur', False),
            muzzle=([(13, 13.2, 2.7), (15, 12.2, 3), (15.6, 9.4, 3.2), (15.8, 9.4, 0), (14, 7.2, 4), (8, 7.4, 6.8), (8, 11.6, 7.2), (13.4, 6.8, 0)], 'fur2', False),
            lip=([(15.8, 9, 0), (15.4, 9, 3.2), (11, 8.4, 5.8), (11, 7.8, 5.6), (15.2, 8.3, 3), (12, 8, 1)], 'line', False),
            nose=([(14, 14.2, 0), (13.8, 14, 2.1), (16.2, 12.8, 0), (15.8, 12.6, 2), (15.8, 11, 0), (15, 11.4, 1.8)], 'nose', False),
            jaw=([(13.6, 7.4, 3), (14, 7.4, 0), (12, 4.6, 0), (11.6, 4.6, 3), (3.6, 3, 5.6), (3, 8, 7.8), (8, 8, 6)], 'fur', False),
            brow=([(5, 18.6, 9), (8.6, 18.2, 5), (10.6, 16.4, 2), (9.8, 15.4, 4.4), (8, 15.6, 8.2), (4.6, 16.6, 10)], 'fur2', True),
            cheek=([(6, 13, 8.2), (1, 14.6, 10), (-3, 8, 12.4), (0, 3.4, 8.2), (6, 6, 6.6), (3, 9, 5)], 'fur', True)),
            eye=([(7.8, 16.4, 8.6), (10.2, 15.4, 6.2), (12.0, 13.6, 3.6), (10.6, 12.8, 5.6), (8.4, 13.4, 7.9)], [(8.4, 15.8, 8.0), (10.2, 14.9, 6.0), (11.1, 13.7, 4.7), (10.2, 13.3, 5.9), (8.7, 13.9, 7.6)], [(9.3, 15.2, 7.1), (9.9, 14.9, 6.4), (9.9, 13.6, 6.3), (9.4, 13.7, 7.0)]),
            ear=dict(root=(-1.6, 18.2, 6.4), tip=(-3, 25.6, 10.2), fwd=(.9, 0, .42), outline=[(-3.8, -.8), (3.8, -.8), (4.0, 3), (2.0, 7.6), (0, 8.6), (-2.2, 7.6), (-4.2, 3)], depth=2.6, rim=.68, colors=('ear', 'fur', 'fur2')))
        # 半张银面具：罩着右眼
        M.add('mask', *hull(H.pts((8.0, 18.6, 1.0), (4.6, 17.6, 9.8), (10.8, 16.8, .8), (13.6, 13.8, .8), (13.2, 13.2, 2.9), (9.4, 12.0, 7.2), (4, 11.2, 10.0), (2.4, 15.4, 10.6), (9.6, 16.8, 6.4), (11.4, 14.6, 4.8))), 'silver', 'head'); M.add('maskeye', *kit.flat_poly(H.pts((8.0, 16.2, 9.2), (10.6, 15.6, 6.8), (12.2, 14.0, 4.6), (11.0, 13.4, 6.2), (8.8, 13.9, 8.6))[::-1], .010), 'line', 'head'); M.add('maskiris', *kit.flat_poly(H.pts((8.8, 15.6, 8.8), (10.7, 15.1, 6.8), (11.5, 14.1, 5.6), (10.6, 13.9, 6.7), (9.2, 14.3, 8.3))[::-1], .006), 'iris', 'head')
        d.neck(M, J, [(-.03, 1.44, .085, .095), (-.01, 1.53, .072, .076), (.01, 1.63, .070, .070)], n=8)
        T = torso(J, belt, sw=.225, df=.13, db=.125, ww=.15, wf=.115, wb=.11, hw=.165, more=(ell((.05, 1.34, .085), (.07, .09, .095)), ell((.05, 1.34, -.085), (.07, .09, .095)))); shirt(M, T, J, belt, v=.24, vw=.085, tris=190, sw=.225, wf=.115, wb=.11, df=.13, trimw=.044)
        # 高领：竖起来的一圈，前面开着
        rows = [[(-.02 + np.cos(np.radians(a)) * r[0], y + (.02 if t and k in (0, 6) else 0), np.sin(np.radians(a)) * r[1]) for k, a in enumerate((62, 95, 135, 180, 225, 265, 298))] for t, (y, r) in enumerate(((1.505, (.105, .125)), (1.625, (.150, .175))))]; rows_panel(M, 'highcol', rows, .014, 'cloth2', 'torso'); rows_panel(M, 'highrim', [[(x * 1.02, y + .012, z * 1.02) for x, y, z in rows[1]], [(x * 1.01, y - .012, z * 1.01) for x, y, z in rows[1]]], .02, 'trim', 'torso')
        arms(M, J, .078, 'tight', fore=(.050, .049), hand=(1.02, .120, True), n=8, bracer='leather'); rims(M, J, ((1.26, .061), (1.80, .053)), 'silver2', 8)
        pads(M, J, R=.115, color='leather', rim='silver2', y=.045, out=.03, tiers=2)
        d.belt(M, T, belt - .038, belt + .04, 'sash', thick=.016, seg=13); d.sash(M, .118, belt, .03, L=.46, k=.72)
        r = (.120, .152); skirt(M, belt, .52, (r[0], .162), back=.122, flare=1.72, front=(8, -8), n=5, wave=1.7)
        legs(M, J, belt, g=.092, ww=.146, wf=.110, wb=.106, hw=.158, ys=((.37, .006), (.32, .006), (.27, .005), (.22, .005), (.175, .004)), wrap=(.056, .058, .044, .048), foot=('paw', 18, 1.0, 4, True), seg=8)
        cape(M, J, 1.02, w0=.17, w1=.27, back=.12, n=7, sweep=.07); d.tail(M, s.TAIL, lambda q, l, k, u: 'fur2' if q > .8 else 'fur', n=6, seg=12)
        # 左手反握另一把
        Q = left_hand(J, .120); c6 = np.linspace(0, 2 * np.pi, 7)[:-1]
        for sg, col in ((1, 'steel'), (-1, 'steel2')): M.add('lblade', *hull([Q(-.10, 0, .012), Q(-.10, 0, -.012), Q(-.10, .034 * sg, 0), Q(-.42, 0, .010), Q(-.42, 0, -.010), Q(-.42, .038 * sg, 0), Q(-.62, 0, 0)]), col, 'palmL')
        M.add('lgrip', *hull([Q(t, .021 * np.cos(q), .021 * np.sin(q)) for t in (-.08, .11) for q in c6]), 'grip', 'palmL'); M.add('lguard', *hull([Q(t, .060 * np.cos(q), .026 * np.sin(q)) for t in (-.10, -.075) for q in c6]), 'gold', 'palmL'); M.add('lpom', *hull([Q(t, .026 * np.cos(q), .026 * np.sin(q)) for t in (.105, .13) for q in c6]), 'gold', 'palmL')
        return M

# ---------- 铁山：犀牛。一身铁叶子，双面开山斧 ----------
class shan:
    J = d.joints(leg=.785, hipz=.175, foot=.295, sh=(-.055, 1.475, .375), upper=.36, fore=.31, out=.22, neck=(.085, 1.545), tail=(-.22, .90), ankle=.14)
    PAL = dict(BASE, fur=0x8c8785, fur2=0x767170, pale=0xa39c97, ear=0x8f7f7a, iris=0xd08a3a, horn=0xd9cdb6, horn2=0xb5a68c, iron=0x7b818c, iron2=0x666c77, trim=0xb48c48, cloth=0x455769, cloth2=0x3a4a5a, sash=0x5a3f34, sash2=0x4b342b, pants=0x47444a, pants2=0x3c393f, leather=0x5a4338, leather2=0x4a362d)
    RIG = dict(style='sword', arms='maul', height=1.98, gripReach=.168, extra=d.skirt_bones(J, 1.02, .14, .16))
    def build():
        s, M = shan, kit.Mesh(); J = s.J; H = At(J['neck'], 1.24, -4); belt = 1.05
        head(M, H, dict(
            skull=([(-9, 2, 0), (-12, 10, 0), (-11, 10, 9), (-6, 17, 0), (-5, 17, 8), (3, 18.6, 0), (3, 18, 7), (9, 16, 0), (8.6, 15.6, 6.6), (3, 13.4, 11), (-5, 8.6, 11.8), (0, 1, 9.4), (8, 4, 8.6), (10, 11, 8.6)], 'fur', False),
            snout=([(8.6, 16.2, 0), (8.6, 15.6, 6), (18.6, 13.6, 0), (18.2, 13.2, 5), (20.6, 8.4, 0), (20, 8.4, 5.6), (18.6, 5, 5.8), (9, 4.6, 9), (8, 11.6, 9.6), (19, 4.6, 0)], 'fur', False),
            lip=([(20.2, 6.6, 0), (19.6, 6.7, 5.8), (11, 6.2, 9), (11, 5.5, 8.9), (19.4, 6, 5.7), (20, 5.9, 0), (14, 6, 2)], 'line', False),
            jaw=([(18.4, 5.6, 5.2), (18.8, 5.6, 0), (15.6, 2.4, 0), (15.2, 2.4, 5), (4, 0, 7.4), (3, 5, 10), (10, 5.6, 8.8)], 'fur2', False),
            fold=([(-3, 16, 9), (-1, 16.4, 8), (-2, 9, 13), (-5, 8.6, 12.6), (-2, 1, 11), (-5, .6, 10.6), (0, 8, 8)], 'fur2', True),
            nostril=([(19.6, 10.4, 3.4), (18.8, 10.8, 5.2), (19.9, 9, 3.8), (19.2, 9.2, 5.5), (18, 9.8, 4)], 'line', True),
            brow=([(5.4, 16.8, 9.4), (9.6, 16.4, 6), (11.8, 14.4, 5.8), (10.4, 13.2, 9), (5, 14, 11.6), (7, 17.6, 5)], 'fur2', True)),
            eye=([(9.0, 13.6, 9.9), (10.8, 13.5, 8.6), (11.8, 12.3, 8.2), (10.8, 11.4, 9.0), (9.4, 11.8, 9.9)], [(9.6, 13.2, 9.5), (10.8, 13, 8.6), (11.0, 12.2, 8.5), (9.9, 12, 9.4)], [(10.0, 13.0, 9.2), (10.6, 12.9, 8.8), (10.6, 12.2, 8.8), (10.0, 12.2, 9.2)]),
            ear=dict(root=(-4.4, 16.4, 7.8), tip=(-7.6, 25.6, 12.4), fwd=(.88, .1, .4), outline=[(-1.6, -.6), (1.6, -.6), (3.2, 3), (2.6, 8), (0, 11), (-2.6, 8), (-3.2, 3)], depth=2.4, rim=.66, colors=('ear', 'fur', 'fur2')))
        horn(M, H.pts((17.4, 12, 0), (19.8, 16.4, 0), (20.6, 22, 0), (19.2, 27.6, 0), (16, 32, 0)), [(.062, .056), (.054, .046), (.040, .034), (.024, .020), .003], 'horn', n=7, mirror=False, tipc='horn2'); horn(M, H.pts((12, 14.4, 0), (13, 18.6, 0), (12.4, 22, 0)), [(.042, .036), (.028, .024), .003], 'horn', n=6, mirror=False)
        d.neck(M, J, [(-.03, 1.42, .18, .20), (.03, 1.52, .155, .165), (.08, 1.64, .14, .145)], n=9)
        T = torso(J, belt, sw=.385, df=.225, db=.225, ww=.285, wf=.225, wb=.185, hw=.285, more=(ell((.085, 1.38, .14), (.12, .12, .15)), ell((.085, 1.38, -.14), (.12, .12, .15))), k=.06); p = M.add('shirt', *kit.lowpoly(T, 170, .013), 'cloth', b.rigid('torso')); kit.tidy(p)
        lamellar(M, T, belt + .05, 1.50, ('iron', 'iron2'), rows=5, seg=20, thick=.028); mirror_plate(M, .318, 1.315, .115, 1, 'trim'); mirror_plate(M, -.285, 1.315, .115, -1, 'trim')
        V, F, L = d.loft([(-.03, 1.465, 0), (-.025, 1.52, 0), (.0, 1.60, 0), (.005, 1.605, 0)], [(.215, .295), (.225, .275), (.195, .215), (.16, .175)], n=12, up=(1, 0, 0), spin=0, full=True); M.add('gorget', V, F, np.array(['iron2' if l == 0 else 'iron' if l == 1 else 'leather' for l in L], object), 'torso')
        pads(M, J, R=.205, color='iron', rim='trim', y=.085, out=.06, tiers=3)
        for i, (x, y, r) in enumerate(((.0, .175, .034), (.09, .150, .028), (-.09, .150, .028))): o = J['shoulderR'] + np.array([x, y, .05]); M.add(f'spike{i}', *hull([o + (r * np.cos(a), -.05, r * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 6)[:-1]] + [o + (x * .3, r * 2.6, .03)]), 'trim', 'torso', mirror=True)
        arms(M, J, .132, 'short', fore=(.104, .102), hand=(1.48, .168, False), n=9, bracer='iron'); rims(M, J, ((1.23, .129), (1.84, .109)), 'trim')
        d.belt(M, T, belt - .062, belt + .062, 'leather', thick=.034, seg=18); M.add('buckle', *hull([(.255 + a, belt + c, e) for a, c, e in ((0, -.075, -.08), (0, -.075, .08), (0, .08, -.08), (0, .08, .08), (.042, -.05, -.055), (.042, -.05, .055), (.042, .055, -.055), (.042, .055, .055))]), 'trim', 'body'); M.add('buckle2', *hull([(.288 + a, belt + c, e) for a, c, e in ((0, -.03, -.035), (0, -.03, .035), (0, .035, -.035), (0, .035, .035), (.022, 0, 0))]), 'iron2', 'body')
        r = (.235, .285); skirt(M, belt, .62, r, back=.195, flare=1.22, n=4); tassets(M, r, ((belt - .05, .86, 1.07), (.88, .70, 1.20), (.72, .56, 1.32)), ('iron', 'iron2'), rim='trim')
        legs(M, J, belt, g=.178, ww=.28, wf=.215, wb=.18, hw=.282, ys=None, foot=('paw', 22, 1.38, 3, False), shape='lantern', seg=10, footc='fur2'); d.wraps(M, J, (.104, .106), (.090, .094), ((.31, .006), (.225, .006)), top=1.2, seg=10, h=(.046, .040), colors=('iron', 'iron2'), under='leather', thick=.018)
        M.add('tail', *d.loft([(-.21, .93, 0), (-.29, .80, .01), (-.31, .66, .02)], [.026, .018, .012], n=5), 'fur', 'tail'); return M

# ---------- 周定岳：狮。金甲红披风，偃月刀 ----------
class zhou:
    J = d.joints(leg=.85, hipz=.145, foot=.245, sh=(-.05, 1.485, .305), upper=.34, fore=.295, out=.18, neck=(.02, 1.60), tail=(-.18, .92), ankle=.13)
    PAL = dict(BASE, fur=0xdba660, fur2=0xc28d4b, pale=0xf2ddb6, nose=0x4a2e28, ear=0xc98f62, iris=0xf0b53c, mane=0x9a5128, mane2=0x83421f, mane3=0xb0632f, cloth=0x9c3a2e, cloth2=0x872f25, trim=0xd6a94e, gold=0xd6a94e, iron=0x6b4a40, iron2=0x5a3d35, sash=0xd0a04a, sash2=0xb88a3c, pants=0x5b3a32, pants2=0x4d3029, leather=0x54382e, leather2=0x452d25, cape=0x9a3229, cape2=0x842921, red=0xb23c2e, red2=0x98322a, wood=0x6b3328)
    RIG = dict(style='spear', arms='guandao', height=2.06, gripReach=.142, extra={**d.skirt_bones(J, 1.10, .11, .13), **cloak_bone(J, .17)})
    def build():
        s, M = zhou, kit.Mesh(); J = s.J; H = At(J['neck'], 1.22); belt = 1.115
        head(M, H, dict(
            skull=([(-7, 6, 0), (-9, 12, 0), (-8, 12, 8), (-5, 20, 0), (-4, 20, 7), (3, 23.4, 0), (3, 23, 6), (8.4, 20.4, 0), (8.2, 20, 5.6), (4, 17, 10.6), (-3, 12, 11), (0, 5, 9), (7, 6, 8.4), (9.6, 13, 7.4)], 'fur', False),
            bridge=([(8, 20.6, 0), (8, 20.2, 3.8), (16.4, 15.2, 0), (16.2, 15, 3.4), (16, 12.6, 3.8), (9, 13, 7.6), (9, 17, 6.8)], 'fur', False),
            muzzle=([(14.6, 14.8, 3.2), (16.6, 13.6, 3.6), (17.6, 10.2, 3.8), (17.8, 10.2, 0), (15.8, 7.8, 5.2), (9, 8, 8), (9, 12.8, 8), (15, 7.2, 0)], 'pale', False),
            lip=([(17.7, 9.8, 0), (17.3, 9.8, 3.9), (12, 8.8, 7), (12, 8.1, 6.9), (17.1, 9, 3.7), (13, 8.4, 1)], 'line', False),
            nose=([(15.4, 16.6, 0), (15.2, 16.4, 3), (18.4, 15, 0), (18, 14.8, 2.9), (17.8, 12.6, 0), (16.8, 13.2, 2.5)], 'nose', False),
            jaw=([(15.4, 8, 4), (15.8, 8, 0), (14, 4.6, 0), (13.6, 4.6, 4), (4, 3, 7), (3, 9, 9.4), (9, 9, 7.6)], 'pale', False),
            brow=([(5.6, 20.6, 8.8), (9, 20.6, 4.4), (11.2, 18.6, 1.4), (10.6, 17.2, 3), (9, 16.8, 8.2), (5, 18, 10.6), (7, 21.4, 5)], 'fur2', True),
            goatee=([(14.6, 5.4, 0), (13.8, 5.4, 3.4), (8, 4, 4.6), (12, -2, 2), (9.6, -6.5, 0), (8, -2, 3)], 'mane', False)),
            eye=([(8.4, 17.4, 8.4), (10.8, 16.8, 5.6), (12.2, 15.2, 4.0), (10.9, 14.2, 5.8), (9.0, 14.8, 8.0)], [(9.0, 16.8, 7.8), (10.8, 16.2, 5.6), (11.4, 15.2, 4.9), (10.6, 14.8, 6.0), (9.4, 15.1, 7.6)], [(9.8, 16.4, 6.9), (10.4, 16.2, 6.2), (10.5, 15.0, 6.1), (9.9, 15.1, 6.9)]),
            ear=dict(root=(-1.6, 20, 7.6), tip=(-3.6, 28, 12.6), fwd=(.88, .1, .42), outline=[(-3.2, -.8), (3.2, -.8), (4.6, 2.6), (3.4, 6.4), (0, 7.8), (-3.4, 6.4), (-4.6, 2.6)], depth=2.6, rim=.68, colors=('ear', 'fur', 'fur2')))
        lion_ring(M, H, [(3.2, 9.6, 15, 9.5, 7.4, 3.2, .42), (-1.8, 10.8, 15, 14.5, 9.4, 3.8, .62), (-7, 9.6, 13, 18, 10.4, 4.2, .92), (-10, 5, 8, 17, 10, 4, 1.25)], ('mane', 'mane2', 'mane3'), seed=4)
        d.neck(M, J, [(-.04, 1.48, .13, .15), (-.01, 1.59, .11, .115), (.02, 1.70, .10, .10)], n=9)
        T = torso(J, belt, sw=.315, df=.185, db=.18, ww=.215, wf=.165, wb=.15, hw=.225, more=(ell((.07, 1.40, .115), (.10, .11, .125)), ell((.07, 1.40, -.115), (.10, .11, .125)))); p = M.add('shirt', *kit.lowpoly(T, 170, .012), 'cloth', b.rigid('torso')); kit.tidy(p)
        lamellar(M, T, belt + .05, 1.49, ('iron', 'iron2'), rows=5, seg=18, thick=.022)
        for y in (belt + .055, 1.485): M.add('hoop', *b.band(T, y - .014, y + .014, .034, 18), 'gold', 'torso')
        mirror_plate(M, .272, 1.375, .112, 1, 'gold')
        for sg in (1, -1): d.collar(M, T, [(.20, 1.37, .07 * sg), (.17, 1.43, .15 * sg), (.12, 1.485, .20 * sg)], .034, 'gold', .040, 6, f'cross{sg}'); d.collar(M, T, [(.20, 1.37, .07 * sg), (.17, 1.30, .16 * sg), (.12, 1.24, .22 * sg)], .034, 'gold', .040, 6, f'crossb{sg}')
        V, F, L = d.loft([(-.03, 1.475, 0), (-.025, 1.525, 0), (-.01, 1.575, 0), (-.008, 1.58, 0)], [(.175, .230), (.180, .215), (.155, .172), (.12, .13)], n=12, up=(1, 0, 0), spin=0, full=True); M.add('gorget', V, F, np.array(['gold' if l == 0 else 'cloth2' for l in L], object), 'torso')
        pads(M, J, R=.170, color='iron', rim='gold', y=.075, out=.05, tiers=3); o = J['shoulderR'] + np.array([.01, .135, .06]); M.add('lionpad', *hull([o + q for q in np.array([(-.07, -.05, -.03), (.07, -.05, -.03), (-.06, .03, -.02), (.06, .03, -.02), (-.05, -.04, .07), (.05, -.04, .07), (0, .045, .02), (0, -.01, .095)])]), 'gold', 'torso', mirror=True)
        arms(M, J, .102, 'tight', fore=(.076, .074), hand=(1.22, .142, True), n=9, bracer='iron'); rims(M, J, ((1.23, .094), (1.84, .079)), 'gold')
        d.belt(M, T, belt - .05, belt + .05, 'leather', thick=.026, seg=17); mirror_plate(M, .208, belt, .078, 1, 'gold', 'gold')
        r = (.176, .222); skirt(M, belt, .44, r, back=.162, flare=1.62, front=(-4, 14), n=5, wave=1.2); tassets(M, r, ((belt - .045, .92, 1.07), (.94, .76, 1.22), (.78, .62, 1.36)), ('iron', 'iron2'), rim='gold')
        legs(M, J, belt, g=.128, ww=.206, wf=.158, wb=.146, hw=.216, ys=None, foot=('boot', 20, 1.14, .02, 1.30), shape='lantern', seg=10); d.wraps(M, J, (.090, .092), (.072, .076), ((.38, .004),), top=1.25, seg=9, h=(.05, .05), colors=('gold', 'gold'), under='leather')
        cape(M, J, .30, w0=.24, w1=.42, back=.17, n=9, sweep=.20); return M

# ---------- 陆听弦：鹿。大角，靛蓝长衫，背一张琴，长弓 ----------
class lu:
    J = d.joints(leg=.90, hipz=.105, foot=.18, sh=(-.05, 1.435, .215), upper=.325, fore=.295, out=.16, neck=(.005, 1.55), tail=(-.15, .94), ankle=.12)
    PAL = dict(BASE, fur=0xbb8d61, fur2=0xa3784f, pale=0xeedcc0, nose=0x33272a, ear=0xe0bb9c, iris=0x6b4a8a, horn=0xcdb490, horn2=0xe6d5b6, cloth=0x4e5f98, cloth2=0x425185, trim=0xdcc88e, sash=0x7c3f4a, sash2=0x6a343f, pants=0x434a66, pants2=0x383e57, leather=0x5a3e36, leather2=0x49312b, cape=0x3f4d80, cape2=0x35416e, qin=0x6e3a2c, qin2=0x5b2f24, cord=0xf0e2c0, wood=0x4a5a92, wood2=0xd2b56a)
    RIG = dict(style='bow', arms='bow', height=2.02, gripReach=.114, extra={**d.skirt_bones(J, 1.15, .085, .105, sash=(.132, 1.17, -.02)), **cloak_bone(J, .12)})
    def build():
        s, M = lu, kit.Mesh(); J = s.J; H = At(J['neck'], 1.10); belt = 1.175
        head(M, H, dict(
            skull=([(-7, 6, 0), (-9, 12, 0), (-8, 12, 5.6), (-5, 19, 0), (-4, 19, 5), (3, 21.6, 0), (3, 21.2, 4), (7.6, 18.8, 0), (7.4, 18.4, 4), (3, 16, 8), (-4, 11, 8), (0, 6, 6.4), (6, 8, 6), (8.6, 13, 5.6)], 'fur', False),
            bridge=([(7, 19.2, 0), (7, 18.8, 3.4), (17.8, 11, 0), (17.4, 10.8, 2.4), (15.6, 8, 3), (8, 10, 6), (8, 15, 6.4), (14, 7.4, 0)], 'fur', False),
            muzzle=([(14.6, 11.4, 2.7), (17.6, 10, 2.5), (18.2, 8, 0), (17.6, 7.8, 2.4), (16, 6.2, 2.9), (16.4, 6, 0), (9, 6, 5), (8, 9.6, 6.2)], 'pale', False),
            lip=([(18, 7.6, 0), (17.3, 7.6, 2.5), (13, 7, 4.2), (13, 6.4, 4.1), (17.1, 6.9, 2.3), (14, 6.6, 1)], 'line', False),
            nose=([(16.4, 11.9, 0), (16.2, 11.7, 1.9), (18.8, 10.6, 0), (18.4, 10.4, 1.9), (18.2, 8.8, 0), (17.4, 9.2, 1.8)], 'nose', False),
            cheek=([(8, 13.6, 6), (3, 15, 8.2), (-1, 8, 8.6), (1, 3, 6.6), (8, 6.4, 5.4), (5, 9, 4)], 'fur', True),
            throat=([(8, 6.4, 4.4), (8, 6.4, 0), (1, 2.6, 5.4), (0, 2.4, 0), (4, 8, 4)], 'pale', False),
            brow=([(4.6, 18.8, 7.2), (8.4, 18.8, 4), (10, 17.2, 3.6), (9, 16.4, 6), (4.6, 16.8, 8.2), (6, 19.6, 4.4)], 'pale', True)),
            eye=([(7.0, 17.0, 7.4), (9.4, 16.8, 5.2), (11.2, 14.8, 4.6), (9.8, 13.4, 5.8), (7.6, 13.8, 7.4)], [(7.8, 16.4, 6.9), (9.4, 16.2, 5.3), (10.2, 14.8, 5.1), (9.5, 14, 5.8), (8.1, 14.3, 6.9)], [(8.4, 16.0, 6.4), (9.3, 15.9, 5.5), (9.4, 14.6, 5.6), (8.5, 14.6, 6.5)], [(8.6, 15.9, 6.2), (9.0, 15.9, 5.8), (9.0, 15.4, 5.8), (8.6, 15.4, 6.2)]),
            ear=dict(root=(-1.6, 16.4, 7.2), tip=(-4, 17, 18), fwd=(.88, .15, .1), outline=[(-1.8, 0), (1.8, 0), (3.6, 4), (2.4, 9), (0, 12), (-2.4, 9), (-3.6, 4)], depth=2, rim=.68, colors=('ear', 'fur', 'fur2')))
        for pts, rs in ((((.5, 19.6, 3.6), (-3, 25, 7.4), (-6, 32, 13), (-5, 40, 17.4), (-1, 47, 18.6), (2.6, 52, 17)), [.024, .022, .020, .017, .012, .003]), (((-1.4, 23, 6), (4, 26.4, 8.4), (8.6, 31.6, 9)), [.018, .013, .003]), (((-5.6, 30.6, 12), (.4, 34.6, 14.8), (5, 40, 14.8)), [.017, .013, .003]), (((-5.4, 36, 15.6), (-11, 40.6, 18.4), (-14.6, 46.6, 19)), [.016, .012, .003]), (((-3.6, 42.6, 18), (-5, 48, 21), (-4.4, 52.6, 22)), [.013, .009, .003])): horn(M, H.pts(*pts), rs, 'horn', n=6, tipc='horn2')
        d.neck(M, J, [(-.03, 1.45, .082, .092), (-.01, 1.54, .068, .072), (.01, 1.64, .066, .064)], n=8, color='pale')
        T = torso(J, belt, sw=.225, df=.13, db=.125, ww=.155, wf=.12, wb=.11, hw=.165, more=(ell((.05, 1.35, .085), (.065, .085, .095)), ell((.05, 1.35, -.085), (.065, .085, .095)))); shirt(M, T, J, belt, v=.21, vw=.082, tris=190, sw=.225, wf=.12, wb=.11, df=.13, trimw=.056, inner='pale')
        arms(M, J, .084, 'long', cuffc='trim', fore=(.047, .046), hand=(.98, .114, False), n=8)
        # 肩上一道金边云肩
        V, F, L = d.loft([(-.03, 1.375, 0), (-.03, 1.41, 0), (-.025, 1.505, 0), (-.025, 1.51, 0)], [(.195, .345), (.190, .328), (.110, .135), (.08, .09)], n=12, up=(1, 0, 0), spin=0, jit=.03, full=True); M.add('yunjian', V, F, np.array(['trim' if l == 0 else 'cloth2' for l in L], object), 'torso')
        d.belt(M, T, belt - .044, belt + .046, 'sash', thick=.016, seg=13); d.sash(M, .126, belt, -.02, L=.52, k=.80); M.add('jade', *hull([(.15, belt - .10, .075), (.15, belt - .16, .055), (.15, belt - .16, .095), (.15, belt - .22, .075), (.17, belt - .16, .075), (.135, belt - .16, .075)]), 'horn2', 'body')
        r = (.122, .155); skirt(M, belt, .30, r, back=.118, flare=1.78, front=(-12, 22), n=5, wave=1.4); legs(M, J, belt, g=.108, ww=.15, wf=.118, wb=.108, hw=.162, ys=None, foot=('hoof', 16, .98), shape='straight', seg=8, footc='fur')
        cape(M, J, .62, w0=.18, w1=.30, back=.12, n=7, sweep=.12)
        # 琴：斜背在披风外头，七根弦
        A, B = np.array([-.29, 1.66, .30]), np.array([-.25, .84, -.26]); t = B - A; n = b.unit(np.array([-1, .02, 0])); sd = np.cross(b.unit(t), n); P = lambda k, c, e: A + t * k + sd * c + n * e
        for k0, k1, w0, w1, col in ((0, .10, .072, .085, 'qin2'), (.10, .36, .085, .078, 'qin'), (.36, .70, .078, .074, 'qin'), (.70, 1.0, .074, .060, 'qin2')): M.add('qin', *hull([P(k, c * w, e) for k, w in ((k0, w0), (k1, w1)) for c in (-1, 1) for e in (-.014, .008)] + [P(k, 0, .022) for k in (k0, k1)]), col, 'torso')
        for c in (-.042, -.021, 0, .021, .042): M.add('strings', *hull([P(.04, c + e, .024 - abs(c) * .22) for e in (-.0035, .0035)] + [P(.97, c * .8 + e, .024 - abs(c) * .2) for e in (-.0035, .0035)] + [P(.5, c * .9, .030 - abs(c) * .22)]), 'cord', 'torso')
        d.collar(M, T, [(-.10, 1.49, .10), (-.02, 1.505, .13), (.06, 1.44, .11), (.12, 1.34, .02), (.115, 1.24, -.10), (.05, 1.20, -.16)], .036, 'leather', .02, 12, 'strap')
        M.add('tail', *canid.tuft((-.14, .98, 0), (-.27, .90, 0), .075, .05), 'pale', 'tail'); return M

# ---------- 柳疏风：鹤。白衣大袖，袖口裙边一圈黑羽，细长剑 ----------
class liu:
    J = d.joints(leg=.97, hipz=.10, foot=.155, sh=(-.045, 1.465, .205), upper=.325, fore=.295, out=.17, neck=(.02, 1.57), tail=(-.15, 1.0), ankle=.12)
    PAL = dict(BASE, fur=0xf3f1ea, fur2=0xdedcd6, black=0x31323b, black2=0x25262e, crown=0xc23a30, beak=0x9c9a72, beak2=0x7f7d5c, iris=0xd8a23c, cloth=0xe4e8e6, cloth2=0xd0d6d6, trim=0x5f8791, sash=0x4c6c78, sash2=0x3f5b66, pants=0x5c6b72, pants2=0x4d5a61, claw=0x3b3a3a, leg=0x55534f, cape=0xeef0ec, cape2=0xdadfdd, gold=0xb7c3c6, grip=0x3f5b66)
    RIG = dict(style='sword', arms='sword', height=2.08, face=.33, gripReach=.112, extra={**d.skirt_bones(J, 1.17, .08, .10, sash=(.125, 1.19, -.02)), **cloak_bone(J, .11)})
    def build():
        s, M = liu, kit.Mesh(); J = s.J; belt = 1.195; H = At((.055, J['neck'][1] + .185, 0), 1.22)
        head(M, H, dict(
            skull=([(-6, 6, 0), (-8, 10, 0), (-6.6, 10, 4.4), (-4, 15.6, 0), (-3, 15.4, 3.8), (3, 16.8, 0), (3, 16.4, 3.2), (6.8, 13.6, 0), (6.6, 13.2, 3), (5, 9, 4.6), (-2, 7, 5.2), (2, 4.6, 4), (5.4, 7, 0), (-3, 3, 3.6)], 'fur', False),
            crown=([(-3.6, 16, 0), (-3, 15.8, 3.0), (3, 17.8, 0), (3, 17.2, 2.8), (6.8, 14.4, 0), (6.6, 14, 2.5), (1, 15, 3.8)], 'crown', False),
            beakA=([(5.6, 13.4, 0), (5.6, 12.8, 2.5), (5.6, 10, 2.8), (6, 10, 0), (13, 11.4, 0), (13, 10.6, 1.5), (25, 8.6, 0), (13, 9.4, 1.4)], 'beak', False),
            beakB=([(5.6, 10, 2.5), (5.6, 10, 0), (6, 7.8, 0), (6, 8, 2), (13, 9.2, 1.2), (13, 8.2, 0), (23.6, 8.4, 0)], 'beak2', False),
            cheek=([(5.4, 11, 4.4), (2, 12.4, 5.2), (-3, 9, 5.8), (-2, 4, 4.6), (4, 5.4, 4.4)], 'black', True)),
            eye=([(3.0, 14.0, 5.3), (5.2, 13.8, 4.4), (6.2, 12.6, 3.8), (5.0, 11.6, 4.8), (3.2, 12, 5.6)], [(3.6, 13.6, 5.1), (5.0, 13.4, 4.5), (5.4, 12.6, 4.4), (4.8, 12, 4.9), (3.7, 12.3, 5.4)], [(4.1, 13.3, 4.9), (4.8, 13.2, 4.6), (4.8, 12.4, 4.8), (4.2, 12.5, 5.1)]))
        # 长脖子：后头白，前头黑，弯一点
        C = [(-.035, 1.45, 0), (-.03, 1.55, 0), (.0, 1.64, 0), (.035, 1.73, 0), (.05, 1.80, 0)]; V, F, L = d.loft(C, [(.082, .092), (.058, .062), (.046, .048), (.043, .044), (.046, .046)], n=10, seed=2, full=True, up=(1, 0, 0)); P = V[F].mean(1); cx = np.interp(P[:, 1], [c[1] for c in C], [c[0] for c in C]); M.add('neck', V, F, np.where((P[:, 0] - cx > -.012) & (P[:, 1] > 1.50), 'black', 'fur').astype(object), lambda P: [b.mixw(('torso', 1 - q), ('halfHead', q * (1 - r)), ('head', q * r)) for q, r in zip(b.step(1.50, 1.62, P[:, 1]), b.step(1.60, 1.74, P[:, 1]))])
        T = torso(J, belt, sw=.215, df=.12, db=.12, ww=.145, wf=.11, wb=.105, hw=.155, more=(ell((.045, 1.38, .08), (.06, .08, .09)), ell((.045, 1.38, -.08), (.06, .08, .09)))); shirt(M, T, J, belt, v=.23, vw=.082, tris=190, sw=.215, wf=.11, wb=.105, df=.12, trimw=.056)
        arms(M, J, .084, 'wide', fore=(.044, .043), hand=(.95, .112, True), n=8, fur='leg')
        # 袖口一圈黑羽
        V, F, inn = b.cuff(d.on(J, 1.60), d.on(J, 2.0), .124, .146, 11, .014, jit=.05, seed=7, deep=.12); M.add('feathers', V, F, np.where(inn, 'black2', 'black').astype(object), b.arm_w(J, 'R', near=0, mid=.22), mirror=True)
        d.belt(M, T, belt - .046, belt + .048, 'sash', thick=.016, seg=13); d.sash(M, .118, belt, -.02, L=.62, k=.80)
        r = (.114, .148); skirt(M, belt, .40, r, back=.112, flare=1.86, front=(-12, 22), n=5, wave=1.5)
        g = np.random.default_rng(8)
        for sg, bone in ((1, 'skFR'), (-1, 'skFL')):   # 裙边的黑羽，前后各几片
            for i, a in enumerate((8, 30, 52, 74)): q = np.radians(a); o = np.array([np.cos(q) * r[0] * 1.80, .47, sg * np.sin(q) * r[1] * 1.80]); M.add('hemf', *canid.tuft(o * [.93, 1, .93] - [0, .05, 0], o * [1.04, 0, 1.04] + [0, .25 + g.uniform(-.02, .02), 0], .115, .016, up=(np.cos(q), .1, sg * np.sin(q))), 'black' if i % 2 else 'black2', bone)
        for i, a in enumerate((100, 124, 148, 172)): q = np.radians(a); o = np.array([np.cos(q) * .112 * 1.95, .46, np.sin(q) * r[1] * 1.80]); M.add('hemb', *canid.tuft(o * [.93, 1, .93] - [0, .04, 0], o * [1.07, 0, 1.04] + [0, .24, 0], .125, .016, up=(np.cos(q), .1, np.sin(q))), 'black' if i % 2 else 'black2', 'skBR', mirror=True)
        legs(M, J, belt, g=.098, ww=.142, wf=.108, wb=.104, hw=.152, ys=None, foot=('talon', 14, 1.12), shape='short', seg=7, wrap=(.034, .034, .024, .024), colors=('leg', 'leg'), footc='leg')
        # 披风像合着的两扇翅膀，尖上黑
        for sg in (1, -1):
            for i, (z, L, w) in enumerate(((.045, .86, .10), (.11, .82, .10), (.17, .74, .095), (.225, .62, .085))):
                x0, y0 = -.115 - .010 * (3 - i), 1.47 - .02 * i; x1, y1, z1 = x0 - .14 - .02 * (3 - i), y0 - L, sg * (z * 1.45 + .02); bw = lambda P, t=y0: [b.mixw(('torso', 1 - q), ('cloak', q)) for q in b.step(t - .01, t - .14, P[:, 1])]
                Q = lambda t, u: (lerp(x0, x1, t) - .012 * (abs(u) < .5), lerp(y0, y1, t), lerp(sg * z, z1, t) + u * w * (.55 + .5 * t) * (1 if t < .95 else .35)); rows_panel(M, f'wing{i}', [[Q(t, u) for u in (-.5, 0, .5)] for t in (0, .4, .72)], .012, 'cape' if i % 2 else 'cape2', bw); rows_panel(M, f'wingtip{i}', [[Q(t, u) for u in (-.5, 0, .5)] for t in (.71, .88, 1)], .013, 'black' if i % 2 else 'black2', bw)
        return M

# ---------- 掌柜：鼠。瓜皮帽，长褂，手里拨算盘 ----------
class shopman:
    J = d.joints(leg=.60, hipz=.10, foot=.165, sh=(-.035, 1.05, .185), upper=.25, fore=.225, out=.2, neck=(.025, 1.155), tail=(-.14, .64), ankle=.11)
    PAL = dict(BASE, fur=0xb7a898, fur2=0x9d8f80, pale=0xeadfcf, nose=0xc4958a, ear=0xcfa497, cloth=0x4f7a74, cloth2=0x446a65, trim=0x8c3a2e, sash=0xb89250, sash2=0xa07e42, pants=0x54494a, pants2=0x473d3e, hat=0x2f3d42, hat2=0x27343a, leather=0x3a302e, leather2=0x2e2624, bead=0xb0402e, wood=0x7a5340)
    RIG = dict(style='sword', arms='none', height=1.48, gripReach=.105, extra=d.skirt_bones(J, .83, .09, .10))
    def build():
        import folk2
        s, M = shopman, kit.Mesh(); J = s.J; H = At(J['neck'], 1.10); belt = .845
        old = folk2.huo.J['neck']; R = folk2.huo.build()
        for p in R.parts:      # 头用火药郎那只
            if p['bone'] == 'head': q = dict(p); q['V'] = (p['V'] - old) * (1.10 / 1.08) + J['neck']; M.parts.append(q)
        V, F, L = kit.rings([[H(-.6 + r * np.cos(a), y, r * .94 * np.sin(a)) for a in 2 * np.pi * (np.arange(8) + .5 * (i % 2)) / 8] for i, (y, r) in enumerate(((17.6, 8.9), (19.8, 9.6), (24.4, 7.8), (27.4, 3.2)))]); M.add('cap', V, F, np.array(['hat2' if l == 0 else 'hat' if (k // 2) % 2 else 'hat2' for k, l in enumerate(L)], object), 'head'); M.add('capknob', *hull(H.both((-.6, 29.6, 0), (1.4, 28.2, 0), (-2.6, 28.2, 0), (-.6, 28.2, 2), (-.6, 27, 0))), 'bead', 'head')
        d.neck(M, J, [(-.01, 1.065, .075, .085), (.015, 1.155, .064, .070), (.03, 1.25, .062, .064)], n=8)
        T = torso(J, belt, sw=.20, df=.135, db=.12, ww=.175, wf=.155, wb=.115, hw=.18, more=(ell((.05, .95, 0), (.12, .13, .15)),)); shirt(M, T, J, belt, v=.12, vw=.06, tris=150, sw=.20, wf=.155, wb=.115, df=.135, trimw=.036, folds=False, inner='pale')
        arms(M, J, .078, 'wide', fore=(.042, .042), hand=(.92, .105, True), n=8); d.belt(M, T, belt - .03, belt + .032, 'sash', thick=.014, seg=13)
        skirt(M, belt, .24, (.158, .176), back=.122, flare=1.42, front=(-12, 22), n=5); legs(M, J, belt, g=.10, ww=.17, wf=.15, wb=.112, hw=.175, ys=None, foot=('boot', 14, .92, .01, 1.42), shape='straight', seg=8)
        # 算盘挂在腰上
        c = np.array([.172, .735, .02]); P = lambda y, z, e=0: c + [e, y, z]
        for y in (-.065, .065): M.add('abacus', *hull([P(y + a, z, e) for a in (-.009, .009) for z in (-.13, .13) for e in (0, .02)]), 'wood', 'skFL')
        for z in (-.125, .125): M.add('abacus', *hull([P(y, z + a, e) for a in (-.009, .009) for y in (-.065, .065) for e in (0, .02)]), 'wood', 'skFL')
        for i in range(5):
            for y in (-.036, -.012, .034): z = -.09 + i * .045; M.add('bead', *hull([P(y + a, z + e, .010 + f) for a, e, f in ((.011, 0, 0), (-.011, 0, 0), (0, .017, 0), (0, -.017, 0), (0, 0, .014), (0, 0, -.006))]), 'bead', 'skFL')
        return M
WHO = dict(tu=tu, ye=ye, shan=shan, zhou=zhou, lu=lu, liu=liu, shopman=shopman)
if __name__ == '__main__':
    import look, sys, time
    for n in sys.argv[1:] or WHO:
        c = WHO[n]; look.reset(); t = time.time(); M = c.build(); print(n, round(time.time() - t, 1), 's  面数', M.count()); h = c.RIG['height'] * (1.16 if n in ('lu', 'shan') else 1.06); d.show(M, c.PAL, f'/tmp/ref/{n}.png', size=(1500, 560), height=h * 1.12, center=h * .5, gap=1.25 * max(1, h / 1.75), samples=8)
