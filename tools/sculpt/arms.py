"""兵器。本地 +X 指向尖端，刃宽沿 Z，原点在握着的地方。弓：箭往 +X 飞，弓臂沿 ±Y。单位米。"""
import numpy as np, kit, dress as d
from kit import hull
A = 'arm'
def ngon(x, r, n=8, ry=None, a0=0, c=(0, 0)): return [(x, c[0] + (r if ry is None else ry) * np.cos(a0 + 2 * np.pi * k / n), c[1] + r * np.sin(a0 + 2 * np.pi * k / n)) for k in range(n)]
def rod(M, name, xs, rs, color, n=6, **k): M.add(name, *d.loft([(x, 0, 0) for x in xs], rs, n=n, up=(0, 1, 0), spin=0, **k), color, A)
def blade(M, pts, colors=('steel', 'steel2')):
    """双刃：pts [(x, 半宽, 半厚)…]，中间一道脊，两边两种明暗。"""
    for s, c in ((1, colors[0]), (-1, colors[1])): M.add('blade', *hull([q for x, w, t in pts for q in ((x, t, 0), (x, -t, 0), (x, 0, s * w))]), c, A)
def grip(M, x0, x1, r=.0205, n=6, color='grip'):
    L = (x1 - x0) / n
    for i in range(n): x = x0 + i * L; M.add(f'wrap{i}', *hull(ngon(x, r, 7, r * .9, .2 * i) + ngon(x + L * .92, r, 7, r * .9, .2 * i) + ngon(x + L * .46, r * 1.1, 7, r, .2 * i)), color, A)
def sword():
    M = kit.Mesh(); blade(M, [(.155, .040, .011), (.92, .033, .009), (1.03, 0, 0)])
    M.add('guard', *hull(ngon(.114, .070, 8, .048, np.pi / 8) + ngon(.150, .070, 8, .048, np.pi / 8) + ngon(.104, .056, 8, .038, np.pi / 8) + ngon(.160, .056, 8, .038, np.pi / 8)), 'gold', A)
    M.add('collar', *hull(ngon(.158, .044, 6, .018) + ngon(.184, .041, 6, .014)), 'gold', A); grip(M, -.105, .12)
    M.add('pommel', *hull(ngon(-.150, .027, 6, .025) + ngon(-.122, .033, 6, .030) + ngon(-.102, .023, 6, .021)), 'gold', A)
    return M, dict(kind='sword', tip=1.02, base=.17)
def spear():
    M = kit.Mesh(); rod(M, 'shaft', [-.98, -.2, .5, .86], [.0175, .019, .0185, .0175], 'wood', 7); rod(M, 'butt', [-1.03, -1.0, -.90, -.895], [.012, .021, .022, .016], 'iron', 7)
    rod(M, 'ferrule', [.80, .806, .905, .915], [.020, .026, .027, .018], 'gold', 7); rod(M, 'neck', [.90, .955], [.017, .014], 'steel2', 6); blade(M, [(.945, .014, .012), (1.045, .062, .015), (1.10, .056, .013), (1.325, 0, 0)])
    rod(M, 'cord', [.768, .772, .805, .81], [.018, .0255, .0255, .018], 'red2', 7)
    return M, dict(kind='spear', tip=1.32, base=.93, tassel=[.79, 0, 0])
def tassel():
    """红缨：三片长布，从系着的地方往下垂（本地 -Y）。"""
    M = kit.Mesh()
    for i, (a, L, w, c) in enumerate(((0, .33, .052, 'red'), (2.0, .27, .045, 'red2'), (4.1, .30, .046, 'red'))):
        o = np.array([np.cos(a), 0, np.sin(a)]); s = np.array([-o[2], 0, o[0]]); Y = np.array([0, -1., 0]); p = lambda f, y, k: o * f + Y * y + s * k
        M.add(f't{i}', *hull([p(.012, .0, -.012), p(.012, .0, .012), p(.03, L * .45, -w * .8), p(.03, L * .45, w * .7), p(.05, L * .62, -w), p(.046, L * .66, w * .9), p(.028, L, 0), p(.044, L * .5, 0), p(.0, .0, 0)]), c, A)
    return M, dict(kind='tassel')
def bow():
    M = kit.Mesh(); path = [(.0, .0), (.016, .085), (.010, .20), (-.045, .33), (-.135, .445), (-.215, .525), (-.250, .585), (-.236, .645)]; r = [(.020, .0165), (.018, .015), (.0165, .0175), (.0155, .018), (.014, .0165), (.0125, .0145), (.0115, .0125), (.008, .009)]
    for s, n in ((1, 'a'), (-1, 'b')): M.add('limb' + n, *d.loft([(x, y * s, 0) for x, y in path], r, n=6, up=(1, 0, 0), spin=0), 'wood', A)
    for s in (1, -1): M.add('tip', *d.loft([(-.246, .575 * s, 0), (-.249, .60 * s, 0), (-.242, .632 * s, 0)], [.0135, .0145, .012], n=6, spin=0), 'wood2', A)
    M.add('hold', *d.loft([(.002, y, 0) for y in (-.075, -.07, .07, .075)], [(.018, .015), (.0245, .021), (.0245, .021), (.018, .015)], n=7, spin=0), 'leather', A)
    for s in (1, -1): M.add('band', *d.loft([(.0155, .115 * s, 0), (.0155, .135 * s, 0)], [(.0215, .0185), (.0215, .0185)], n=6, spin=0), 'leather2', A)
    return M, dict(kind='bow', tip=.7, base=.12, brace=.255, nock=.548)

# ---------- 敌人的兵器：刀背朝 +Y，刀刃朝 -Y ----------
def edge(M, pts, t, mid=.42):
    """单刃：pts 每行 [x, 刀背 y, 刀刃 y]，一截一截。"""
    for i, ((x0, b0, e0), (x1, b1, e1)) in enumerate(zip(pts, pts[1:])):
        m0, m1 = b0 + (e0 - b0) * mid, b1 + (e1 - b1) * mid; u = t * (1 - .5 * (i + 1) / len(pts))
        M.add('spine', *hull([(x0, b0, t), (x0, b0, -t), (x1, b1, u), (x1, b1, -u), (x0, m0, t), (x0, m0, -t), (x1, m1, u), (x1, m1, -u)]), 'steel2', A)
        M.add('edge', *hull([(x0, m0, t), (x0, m0, -t), (x1, m1, u), (x1, m1, -u), (x0, e0, 0), (x1, e1, 0)]), 'steel', A)
def disc(M, name, x0, x1, r, color='gold', n=8, ry=None): M.add(name, *hull(ngon(x0, r, n, ry) + ngon(x1, r, n, ry) + ngon(x0 - .008, r * .8, n, ry and ry * .8) + ngon(x1 + .008, r * .8, n, ry and ry * .8)), color, A)
def torus(M, name, c, R, r, color='gold', n=8, axis='z'):
    """一个小环。"""
    e = {'z': ([1, 0, 0], [0, 1, 0]), 'x': ([0, 1, 0], [0, 0, 1]), 'y': ([1, 0, 0], [0, 0, 1])}[axis]; e = np.array(e, float); q = [np.array(c) + (np.cos(a) * e[0] + np.sin(a) * e[1]) * R for a in np.linspace(0, 2 * np.pi, n + 1)]
    M.add(name, *d.loft(q, [r] * (n + 1), n=4, spin=0, up=tuple(np.cross(*e))), color, A)
def saber():
    M = kit.Mesh(); edge(M, [(.11, .024, -.034), (.40, .026, -.050), (.68, .055, -.046), (.90, .135, .110)], .012); disc(M, 'guard', .092, .112, .062, 'gold', 8, .052); grip(M, -.125, .09, .019, 5); disc(M, 'pommel', -.155, -.13, .026, 'gold', 6)
    return M, dict(kind='saber', tip=.86, base=.18)
def broad():
    """九环大刀。"""
    M = kit.Mesh(); edge(M, [(.15, .050, -.070), (.50, .066, -.125), (.90, .105, -.165), (1.20, .215, .120)], .019); disc(M, 'guard', .118, .150, .090, 'gold', 8, .070); grip(M, -.24, .12, .024, 7); torus(M, 'pommel', (-.30, 0, 0), .044, .011)
    for i in range(4): x = .40 + i * .165; torus(M, f'ring{i}', (x, .092 + i * .014, 0), .034, .0075, 'gold', 7)
    return M, dict(kind='broad', tip=1.12, base=.25)
def dagger():
    M = kit.Mesh(); blade(M, [(.075, .024, .009), (.30, .028, .008), (.46, 0, 0)]); disc(M, 'guard', .052, .070, .048, 'gold', 6, .022); grip(M, -.085, .052, .0165, 4); disc(M, 'pommel', -.11, -.09, .021, 'gold', 6)
    return M, dict(kind='dagger', tip=.45, base=.08)
def mace():
    """瓜锤。"""
    M = kit.Mesh(); rod(M, 'shaft', [-.24, .1, .50], [.022, .024, .025], 'wood', 7); disc(M, 'butt', -.27, -.23, .032, 'iron', 6); disc(M, 'neck', .44, .485, .052, 'gold', 8); grip(M, -.12, .12, .0255, 5, 'grip')
    V, F, L = kit.rings([ngon(x, r, 16) for x, r in ((.475, .055), (.515, .118), (.60, .158), (.69, .160), (.775, .122), (.815, .055))]); V = np.array(V); a = np.arctan2(V[:, 2], V[:, 1]); q = np.hypot(V[:, 1], V[:, 2]); f = np.where(np.round(a / (2 * np.pi / 16)).astype(int) % 2, .86, 1.0); V[:, 1] *= f; V[:, 2] *= f
    M.add('head', V, F, np.array(['iron' if (k // 4) % 2 else 'iron2' for k in range(len(F))], object), A); disc(M, 'knob', .81, .845, .045, 'gold', 7)
    return M, dict(kind='mace', tip=.92, base=.4)
def _bit(M, x, s, w, h, y0=.03, t=.022):
    """斧刃：s 朝上还是朝下，w 刃口半长，h 多高。"""
    M.add('bit', *hull([(x - w * .30, s * y0, t), (x + w * .30, s * y0, t), (x - w * .30, s * y0, -t), (x + w * .30, s * y0, -t), (x - w * .55, s * (y0 + h * .55), t * .8), (x + w * .55, s * (y0 + h * .55), t * .8), (x - w * .55, s * (y0 + h * .55), -t * .8), (x + w * .55, s * (y0 + h * .55), -t * .8)]), 'steel2', A)
    M.add('bitedge', *hull([(x - w * .52, s * (y0 + h * .5), t * .8), (x + w * .52, s * (y0 + h * .5), t * .8), (x - w * .52, s * (y0 + h * .5), -t * .8), (x + w * .52, s * (y0 + h * .5), -t * .8), (x - w, s * (y0 + h * .78), 0), (x + w, s * (y0 + h * .78), 0), (x - w * .5, s * (y0 + h * .97), 0), (x + w * .5, s * (y0 + h * .97), 0), (x, s * (y0 + h * 1.02), 0)]), 'steel', A)
def axe():
    M = kit.Mesh(); rod(M, 'shaft', [-.30, .2, .82], [.0205, .022, .0215], 'wood', 7); disc(M, 'butt', -.33, -.29, .030, 'iron', 6); grip(M, -.10, .12, .0245, 5); disc(M, 'top', .80, .835, .030, 'gold', 6)
    M.add('eye', *hull([(x, y, z) for x in (.58, .75) for y in (-.045, .045) for z in (-.030, .030)] + [(.665, .16, 0)]), 'iron', A); _bit(M, .665, -1, .20, .27)
    return M, dict(kind='axe', tip=.86, base=.45)
def maul():
    """开山双面斧。"""
    M = kit.Mesh(); rod(M, 'shaft', [-.38, .3, 1.0], [.026, .028, .027], 'wood', 8); disc(M, 'butt', -.43, -.37, .040, 'gold', 6); grip(M, -.12, .16, .031, 6)
    M.add('eye', *hull([(x, y, z) for x in (.68, .92) for y in (-.05, .05) for z in (-.040, .040)]), 'iron', A); disc(M, 'c0', .64, .675, .050, 'gold', 7); disc(M, 'c1', .925, .96, .046, 'gold', 7)
    for s in (1, -1): _bit(M, .80, s, .27, .30, .04, .030)
    M.add('spike', *hull(ngon(.99, .030, 5) + [(1.20, 0, 0)]), 'steel', A); return M, dict(kind='maul', tip=1.10, base=.5)
def guandao():
    """偃月刀：长杆，月牙一样的大刀头。"""
    M = kit.Mesh(); rod(M, 'shaft', [-1.0, -.2, .5, .84], [.0205, .022, .0215, .0205], 'wood', 8); M.add('butt', *hull(ngon(-.98, .030, 6) + ngon(-.90, .026, 6) + [(-1.12, 0, 0)]), 'gold', A)
    disc(M, 'c0', .74, .78, .036, 'gold', 8); M.add('mouth', *hull([(.79, y, z) for y in (-.034, .034) for z in (-.026, .026)] + [(.90, y, z) for y in (-.062, .050) for z in (-.020, .020)] + [(.95, -.05, 0), (.95, .03, 0)]), 'gold', A)
    edge(M, [(.89, .040, -.064), (1.05, .046, -.128), (1.27, .064, -.162), (1.46, .110, -.080), (1.60, .175, .150)], .017); M.add('hook', *hull([(1.08, .040, .012), (1.08, .040, -.012), (1.17, .046, .012), (1.17, .046, -.012), (1.13, .120, 0), (1.045, .125, 0)]), 'steel2', A)
    return M, dict(kind='guandao', tip=1.55, base=.95, tassel=[.755, 0, 0])
def staff():
    """拐杖（竖着握）：弯头上挂个葫芦。"""
    M = kit.Mesh(); q = [(-.005, -.84, 0), (.008, -.3, .006), (-.006, .3, -.004), (.0, .66, 0), (.045, .78, .0), (.10, .86, .0), (.155, .845, 0), (.165, .775, 0)]; M.add('wood', *d.loft(q, [.017, .020, .021, .023, .024, .022, .019, .012], n=6, jit=.05, seed=4), 'wood', A)
    M.add('cord', *d.loft([(.155, .79, 0), (.155, .70, 0)], [.005, .005], n=4), 'red', A); g = lambda y, r: [(.155 + r * np.cos(a), y, r * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 8)[:-1]]
    V, F, L = kit.rings([g(.70, .014), g(.675, .042), g(.635, .046), g(.605, .026), g(.57, .060), g(.51, .070), g(.465, .036)]); M.add('gourd', V, F, 'gourd', A); M.add('stop', *hull(g(.715, .013) + g(.69, .015)), 'red', A)
    M.add('gripw', *d.loft([(.004, -.09, 0), (.004, .09, 0)], [.026, .026], n=7), 'grip', A); return M, dict(kind='staff', tip=.6, base=.1)
def bomb():
    M = kit.Mesh(); c = np.array([.02, .055, 0]); V, F, L = kit.rings([[c + [r * np.cos(a), y, r * np.sin(a)] for a in 2 * np.pi * (np.arange(9) + .5 * (i % 2)) / 9] for i, (y, r) in enumerate(((-.118, .035), (-.082, .092), (0, .124), (.078, .096), (.112, .042)))]); M.add('ball', V, F, 'iron', A)
    M.add('cap', *hull([c + [r * np.cos(a), y, r * np.sin(a)] for y, r in ((.105, .040), (.135, .036)) for a in np.linspace(0, 2 * np.pi, 7)[:-1]]), 'gold', A); M.add('fuse', *d.loft([c + (0, .13, 0), c + (.02, .19, .008), c + (-.004, .245, .015)], [.0085, .008, .007], n=4), 'cord', A)
    M.add('spark', *hull([c + (-.004, .245, .015) + np.array(v) * .024 for v in ((1, 0, 0), (-1, 0, 0), (0, 1.5, 0), (0, -.6, 0), (0, 0, 1), (0, 0, -1))]), 'fire', A); return M, dict(kind='bomb', tip=.2, base=.02)
def stick():
    """鼓槌。"""
    M = kit.Mesh(); rod(M, 'rod', [-.07, .30], [.014, .012], 'wood', 6); M.add('knob', *hull(ngon(.28, .020, 7) + ngon(.315, .038, 7) + ngon(.35, .036, 7) + ngon(.375, .015, 7)), 'red', A); return M, dict(kind='stick', tip=.36, base=.1)
