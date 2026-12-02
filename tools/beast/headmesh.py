"""干净的低模头（兽人造型第六版）。

第五版的头是三层东西叠起来的：脸（按正面图上左右成对的特征点立起来的一张曲面，镜像出另一半）、后脑勺（照背面图和侧面图放样的一个筒）、
喉咙（侧面图上取的一块）。形状是照着量出来的，但网格不行：脸是按 5 个像素一格铺的两千多个小三角形，边上不封口；三层互相穿插，
从外面能看到里面那层的背面；耳朵是两片薄壳。
这里把这三层只当成“形状的依据”，重新搭一个网格：
  · 一根竖直的轴穿过头的中间。从轴上往外打射线，取最外面的那一层——得到“这个方向上头的表面离轴多远”；
    里面垫一个“芯”（脖子，一直垫到下巴里面），三层之间的空当就不会漏；
  · 外形另外守一条硬约束：从正面图那个角度看过去，不许超出画里头的轮廓（Shape.limit）；
  · 横的一圈一圈（取在轮廓转折的高度上），竖的一条一条（左右对称，哪里转折哪里密），每一圈的点数一样；
    顶上收成一个圆顶，底下（藏在领口里）平着封上——一整个封闭的网格，脖子和头是连着的；
  · 贴图重新烘一张：三张设计稿各管一面，直接投到新网格上（bake），按面的朝向过渡；只烘右半边，左半边是镜像；
  · 耳朵单独做（build_ear：两个封闭的小台子）。
坐标：头那根骨头自己的坐标——原点在脖子根，x 朝前、y 朝上、z 朝角色右手边；这里一律用设计稿的像素，最后除以 430 换成米。"""
import math
import numpy as np
from scipy import ndimage as ndi


def hits(O, Dr, tris, eps=1e-9, nearest=False):
    """射线（起点 O、方向 Dr，各 N 条）和一堆三角形求交。返回每条射线上最远的那个交点（nearest=True 时是最近的）：
    (距离, 三角形编号, 重心坐标 u, v)；没打中的距离是 -1。方向不必是单位长（距离以方向的长度为单位）。"""
    if nearest:
        return _nearest(O, Dr, tris, eps)
    N, T = len(O), len(tris)
    best_t = np.full(N, -1.0)
    best_i = np.full(N, -1, np.int64)
    best_u = np.zeros(N)
    best_v = np.zeros(N)
    if T == 0 or N == 0:
        return best_t, best_i, best_u, best_v
    a = tris[:, 0]
    e1, e2 = tris[:, 1] - a, tris[:, 2] - a
    step = max(1, int(4e6 // max(T, 1)))
    for s in range(0, N, step):
        o, d = O[s:s + step, None, :], Dr[s:s + step, None, :]
        p = np.cross(d, e2[None])
        det = np.einsum('ntk,tk->nt', p, e1)
        ok = np.abs(det) > eps
        inv = np.where(ok, 1.0 / np.where(ok, det, 1.0), 0.0)
        tv = o - a[None]
        u = np.einsum('ntk,ntk->nt', tv, p) * inv
        q = np.cross(tv, e1[None])
        v = np.einsum('ntk,ntk->nt', np.broadcast_to(d, q.shape), q) * inv
        t = np.einsum('ntk,tk->nt', q, e2) * inv
        good = ok & (u >= -1e-7) & (v >= -1e-7) & (u + v <= 1 + 1e-7) & (t > 1e-6)
        t = np.where(good, t, -1.0)
        i = t.argmax(axis=1)
        r = np.arange(len(i))
        sel = t[r, i] > best_t[s:s + step]
        best_t[s:s + step] = np.where(sel, t[r, i], best_t[s:s + step])
        best_i[s:s + step] = np.where(sel, i, best_i[s:s + step])
        best_u[s:s + step] = np.where(sel, u[r, i], best_u[s:s + step])
        best_v[s:s + step] = np.where(sel, v[r, i], best_v[s:s + step])
    return best_t, best_i, best_u, best_v


def _nearest(O, Dr, tris, eps=1e-9):
    N = len(O)
    a = tris[:, 0]
    e1, e2 = tris[:, 1] - a, tris[:, 2] - a
    o, d = O[:, None, :], Dr[:, None, :]
    p = np.cross(d, e2[None])
    det = np.einsum('ntk,tk->nt', p, e1)
    ok = np.abs(det) > eps
    inv = np.where(ok, 1.0 / np.where(ok, det, 1.0), 0.0)
    tv = o - a[None]
    u = np.einsum('ntk,ntk->nt', tv, p) * inv
    q = np.cross(tv, e1[None])
    v = np.einsum('ntk,ntk->nt', np.broadcast_to(d, q.shape), q) * inv
    t = np.einsum('ntk,tk->nt', q, e2) * inv
    good = ok & (u >= -1e-7) & (v >= -1e-7) & (u + v <= 1 + 1e-7) & (t > 1e-6)
    t = np.where(good, t, np.inf)
    i = t.argmin(axis=1)
    r = np.arange(N)
    tt = t[r, i]
    return np.where(np.isfinite(tt), tt, -1.0), np.where(np.isfinite(tt), i, -1), u[r, i], v[r, i]


class Layer:
    """旧模型的一层：一堆三角形（头的坐标，像素）。只用它的形状。"""

    def __init__(self, name, tris):
        self.name, self.tris = name, np.asarray(tris, float)


def old_layers(H, extras, px, ear_polys=()):
    """第五版的头拆成几层。H：head.build_head 的结果；extras：后脑勺、喉咙（loft / relief 的部件，米）。
    脸只要正面那一层（近侧和它的镜像）；耳朵那几块三角形不要（ear_polys：正面图上耳朵的范围）。"""
    from matplotlib.path import Path
    nf = H['info']['front']
    x0, y0 = H['box'][0], H['box'][1]
    cen = H['uvA'][:nf].mean(axis=1) + [x0, y0]           # 近侧每个三角形在正面图上的位置
    keep = np.ones(nf, bool)
    for poly in ear_polys:
        keep &= ~Path(np.asarray(poly, float)).contains_points(cen)
    T = H['tris']
    out = [Layer('faceN', T[:nf][keep]), Layer('faceF', T[nf:2 * nf][keep])]
    for e in extras:
        out.append(Layer(e['name'], e['tris'] * px))
    return out


def fit_skull(layer, fit):
    """后脑勺是照背面图、侧面图放样的，脸是照正面图立起来的——三张图上头顶画得不一样：正面图的头顶比侧面图高十来个像素，
    额角比背面图宽得多（背面图上头顶窄、耳朵往两边支出去；正面图上额头宽、耳朵长在上面）。两层直接叠在一起，脸的上沿就比后脑勺高出一截、
    宽出一圈，像扣了个面具。以正面图为准：后脑勺从 from_y 这个高度往上逐渐加宽（到顶是 1 + widen 倍）、加高（到顶多 raise 个像素）。
    放样时在领口里面凑出来的那一截（below 以下）不要。"""
    keep = layer.tris[..., 1].min(axis=1) > fit.get('below', -3.0)
    t = layer.tris[keep].copy()
    y = t[..., 1]
    k = np.clip((y - fit['from_y']) / (fit['top'] - fit['from_y']), 0.0, None)
    t[..., 2] *= 1.0 + fit.get('widen', 0.0) * np.clip((y - fit['from_y']) / fit.get('widen_over', 24.0), 0.0, 1.0)
    t[..., 1] = y + fit.get('raise', 0.0) * k
    layer.tris = t
    return layer


def directions(phi, elev=0.0):
    c = np.cos(elev)
    return np.stack([c * np.cos(phi), np.sin(elev) * np.ones_like(phi), c * np.sin(phi)], axis=-1)


def envelope(layers, O, Dr):
    """每条射线上最外面的交点离起点多远（没打中任何一层是 -1）。"""
    return np.max(np.stack([hits(O, Dr, L.tris)[0] for L in layers]), axis=0)


def superellipse_r(phi, xa, front, back, half, n):
    """从 (xa, 0) 往 phi 方向打到一个“方圆形”（前到 front、后到 back、半宽 half、指数 n）的边上有多远。"""
    cx, a = (front + back) / 2.0, (front - back) / 2.0
    c, s = np.cos(phi), np.sin(phi)
    lo, hi = np.zeros_like(phi), np.full_like(phi, 4.0 * (a + half))
    for _ in range(40):      # 二分：点在形状里面就往外走
        mid = (lo + hi) / 2
        inside = (np.abs((xa + mid * c - cx) / a) ** n + np.abs(mid * s / half) ** n) < 1.0
        lo, hi = np.where(inside, mid, lo), np.where(inside, hi, mid)
    return (lo + hi) / 2


class Shape:
    """头的外形：从轴上任何一点、往任何方向，表面离多远。由旧模型的几层 + 里面垫的一个“芯”（脖子，一直垫到下巴里面）一起定。"""

    def __init__(self, layers, spec):
        self.layers, self.spec = layers, spec
        self.xa = spec.get('axis', 0.0)
        self.yc = spec['cap_from']                 # 这个高度以上是圆顶：射线改从 (xa, yc, 0) 这一点往上方各个方向打
        self.core = spec['core']                   # dict(front, back, half, n, top)：芯的大小，到 top 这个高度为止

    def origin(self, y):
        y = np.asarray(y, float)
        return np.stack([np.full(y.shape, self.xa), np.minimum(y, self.yc), np.zeros(y.shape)], axis=-1)

    def cast(self, O, Dr):
        """最外面的交点（距离）。芯只对水平的射线算（它是一根竖直的柱子）。"""
        t = envelope(self.layers, O, Dr)
        c = self.core
        flat = (np.abs(Dr[:, 1]) < 1e-9) & (O[:, 1] <= c['top'])
        tc = np.full(len(O), -1.0)
        if flat.any():
            tc[flat] = superellipse_r(np.arctan2(Dr[flat, 2], Dr[flat, 0]), self.xa, c['front'], c['back'], c['half'], c['n'])
        return np.maximum(t, tc)

    def limit(self, O, Dr, R):
        """正面图的轮廓是一道硬约束：从正面图那个角度看过去，头不能长到画里的轮廓外面去。
        （脸的边缘就是画里的轮廓线，但它后面的后脑勺是照另外两张图放样的，比脸的边缘还宽——从正面图的角度看，近侧就多出一圈。）
        沿每条射线往外走，走出正面图上头的范围（耳朵不算，耳朵另做）就停。O、Dr：射线（Dr 是单位长）；R：原来的距离。返回收过的距离。"""
        c = self.spec.get('carve')
        if c is None:
            return R
        mask, F, pivot = c['mask'], c['F'], c['pivot']
        H, W = mask.shape
        n = int(math.ceil(R.max())) + 2
        t = np.arange(0.0, n, c.get('step', 1.0))
        P = O[:, None, :] + t[None, :, None] * Dr[:, None, :]
        cam = pivot + P[..., :1] * F.x + P[..., 1:2] * F.y + P[..., 2:3] * F.n
        iu = np.clip(np.floor(cam[..., 0]).astype(int), 0, W - 1)
        iv = np.clip(np.floor(-cam[..., 1]).astype(int), 0, H - 1)
        inside = mask[iv, iu]
        inside |= ~inside[:, :1]                       # 起点就在外面的射线（不该有）不管
        out = ~inside
        first = np.where(out.any(axis=1), out.argmax(axis=1), len(t) - 1)
        return np.minimum(R, t[first] + c.get('margin', 0.0))

    def radius_map(self, ys, phis):
        """水平射线：高度 ys × 方向 phis 的一张“半径图”。"""
        Y, P = np.meshgrid(ys, phis, indexing='ij')
        O = self.origin(Y.ravel())
        return self.cast(O, directions(P.ravel())).reshape(Y.shape)

    def cap_map(self, elevs, phis):
        """圆顶上的射线：仰角 elevs × 方向 phis。"""
        E, P = np.meshgrid(elevs, phis, indexing='ij')
        O = np.broadcast_to(np.array([self.xa, self.yc, 0.0]), (E.size, 3))
        return self.cast(O, directions(P.ravel(), E.ravel())).reshape(E.shape)


def _fill_missing(R):
    """没打中的格子（<= 0）用最近的打中的格子补。"""
    bad = R <= 0
    if not bad.any():
        return R
    idx = ndi.distance_transform_edt(bad, return_distances=False, return_indices=True)
    return R[idx[0], idx[1]]


def plan_grid(shape, spec):
    """定布线：哪些高度上有一圈（rows）、哪些方向上有一条（cols，只列右半边 0°…180°，左边是镜像）、圆顶上再加几圈（caps，仰角）。
    做法和身体的筒一样——先细细地量一遍，再把这些轮廓线一起简化，转折的地方留、平直的地方省。"""
    from lowpoly import simplify
    y0, yc = spec['bottom'], shape.yc
    ys = np.arange(y0, yc + 0.01, 1.0)
    deg = np.arange(0.0, 180.01, 2.5)
    half = np.radians(deg)
    R = (_fill_missing(shape.radius_map(ys, half)) + _fill_missing(shape.radius_map(ys, -half))) / 2      # 左右取平均：出来的头是对称的
    R = ndi.maximum_filter(R, size=(3, 3), mode='nearest')      # 采样点正好落在一条小缝里的话，取旁边高的
    R = ndi.gaussian_filter(R, spec.get('soften', (1.5, 1.2)), mode='nearest')     # 旧模型两层交界处有几个像素的小台阶，抹掉
    # 正面图的轮廓：左右两边都要守（头是对称的，从镜像的那个角度看也一样）
    Y, P_ = np.meshgrid(ys, half, indexing='ij')
    O = shape.origin(Y.ravel())
    for sgn in (1.0, -1.0):
        R = shape.limit(O, directions(sgn * P_.ravel()), R.ravel()).reshape(Y.shape)
    # 行：看几个方向上的轮廓线；列：看几个高度上的横截面（换成 x、z 两条曲线，误差才是像素）
    cols0 = [int(round(d / 2.5)) for d in spec.get('watch_dirs', (0, 10, 20, 30, 45, 60, 75, 90, 110, 130, 150, 180))]
    rows = simplify(ys, R[:, cols0], spec.get('row_tol', 3.0), spec.get('rows_at', []), spec.get('row_gap', 40.0), spec.get('row_min', 8.0))
    sect = R[rows]
    curves = np.concatenate([sect.T * np.cos(half)[:, None], sect.T * np.sin(half)[:, None]], axis=1)
    # 耳朵从头上哪一格长出来：(前面那条竖线的角度, 后面那条的角度)；也可以占前后两格：(前, 中, 后)——耳根宽、又要在正侧面（90°）留一条竖线的时候用
    cell = spec.get('ear_cell')
    cols = simplify(deg, curves, spec.get('col_tol', 3.5), list(spec.get('cols_at', [])) + list(cell or []), spec.get('col_gap', 40.0), spec.get('col_min', 9.0))
    if cell:      # 耳根占的那一格（或两格）里面不许再有竖线
        cols = np.array([c for c in cols if not any(a < deg[c] < b for a, b in zip(cell[:-1], cell[1:]))])
    return dict(ys=ys[rows], deg=deg[cols], R=R[np.ix_(rows, cols)], dense=(ys, deg, R))


def build_head(shape, spec, px, sources, name='head', bone='head'):
    """按 plan_grid 定的布线搭网格，再烘贴图（sources：给出三张图怎么投到网格上，见 make_sources）。
    返回和身体部件一样格式的一个部件（坐标是米）。"""
    g = plan_grid(shape, spec)
    ys, deg, Rh = g['ys'], g['deg'], g['R']
    nh = len(deg)
    K = 2 * (nh - 1)
    # 整圈的方向：-180°（背后的接缝）… 0°（正前）… +180°；第 0 条和第 K 条是同一条（贴图在这里接缝）
    full = np.concatenate([-deg[::-1], deg[1:]])
    idx = np.concatenate([np.arange(nh - 1, -1, -1), np.arange(1, nh)])          # 第 k 条用右半边的第几条
    phi = np.radians(full)
    J = len(ys)
    C = np.array([shape.xa, shape.yc, 0.0])
    # —— 圆顶上的几圈 ——
    elevs = np.radians(spec.get('cap_rows', (24.0, 48.0, 70.0)))
    half = np.radians(deg)
    dense = np.radians(np.arange(0.0, 180.01, 5.0))
    fine_e = np.radians(np.arange(0.0, 90.01, 6.0))
    Rc = shape.cap_map(fine_e, dense)
    Rc2 = shape.cap_map(fine_e, -dense)
    both = (Rc > 0) & (Rc2 > 0)
    Rc = _fill_missing(np.where(both, (Rc + Rc2) / 2, np.maximum(Rc, Rc2)))
    # 抹匀：头顶上是脸的上沿、后脑勺、耳根几样东西凑在一起的地方，高高低低的小台阶不要（左右方向按镜像延拓，前后两头按原值延拓）
    Rc = ndi.gaussian_filter(np.concatenate([Rc[:, :0:-1], Rc, Rc[:, -2::-1]], axis=1), spec.get('cap_soften', (1.0, 2.5)), mode='nearest')[:, len(dense) - 1:2 * len(dense) - 1]
    E_, P_ = np.meshgrid(fine_e, dense, indexing='ij')
    Oc = np.broadcast_to(C, (E_.size, 3))
    for sgn in (1.0, -1.0):
        Rc = shape.limit(Oc, directions(sgn * P_.ravel(), E_.ravel()), Rc.ravel()).reshape(E_.shape)
    ra = float(Rc[-1].mean())
    Rc = np.stack([np.array([np.interp(e, fine_e, [np.interp(d, dense, Rc[i]) for i in range(len(fine_e))]) for d in np.radians(deg)]) for e in elevs])
    rows = []       # 每一圈 K+1 个点（首尾是同一点）
    for j in range(J):
        r = Rh[j][idx]
        rows.append(np.stack([shape.xa + r * np.cos(phi), np.full(K + 1, ys[j]), r * np.sin(phi)], axis=1))
    for m in range(len(elevs)):
        r = Rc[m][idx]
        rows.append(C + r[:, None] * directions(phi, np.full(K + 1, elevs[m])))
    P = np.stack(rows)                         # (圈, K+1, 3)
    P[:, -1] = P[:, 0]
    P[:, nh - 1, 2] = 0.0                       # 正前、正后那两条正好在对称面上
    P[:, 0, 2] = P[:, -1, 2] = 0.0
    apex = C + np.array([0.0, ra, 0.0])
    foot = np.array([P[0, :-1, 0].mean(), ys[0], 0.0])
    Rn = len(P)

    # —— 贴图怎么摊开：一张“圆筒展开图”，横着是方向（每条竖线之间的宽度取各圈弧长的平均），竖着是从上到下一圈一圈 ——
    ts = spec.get('texel', 1.25)
    wcol = np.linalg.norm(P[:, 1:] - P[:, :-1], axis=2).mean(axis=0) * ts
    wcol = (wcol + wcol[::-1]) / 2
    wcol *= 2 * round(wcol.sum() / 2) / wcol.sum()            # 总宽取偶数个像素：贴图左右正好对称，中线落在两个像素之间
    hrow = np.linalg.norm(P[1:] - P[:-1], axis=2).mean(axis=1) * ts
    fan_top = float(np.linalg.norm(P[-1, :-1] - apex, axis=1).mean() * ts)
    fan_bot = 8.0
    M = 3.0
    U = M + np.concatenate([[0.0], np.cumsum(wcol)])
    Vr = M + fan_top + np.concatenate([[0.0], np.cumsum(hrow[::-1])])[::-1]      # 第 0 圈（最底下）在贴图最下面
    Wt, Ht = int(round(U[-1] + M)), int(math.ceil(Vr[0] + fan_bot + M))
    uv = np.stack(np.broadcast_arrays(U[None, :], Vr[:, None]), axis=-1)       # (圈, K+1, 2)

    # 耳朵：头顶两侧各空出上下两格（圆顶的头两圈、ear_cell 那两条竖线之间），耳朵从这一圈六个点上长出来
    cell = spec.get('ear_cell')
    holes, ear_loop = set(), None
    if cell:
        kk = [int(np.argmin(np.abs(full - c))) for c in cell]
        assert all(b == a + 1 for a, b in zip(kk[:-1], kk[1:])), '耳根那一格（两格）的竖线要挨着'
        mm = [int(np.argmin(np.abs(full + c))) for c in cell[::-1]]
        holes = {(j, k) for j in (J - 1, J) for k in kk[:-1] + mm[:-1]}
        kA, kB = kk[0], kk[-1]
        # 右耳那一圈（顺着被拿掉的面的绕向）：前下、前中、前上、后上、后中、后下
        ear_loop = [P[J - 1, kA], P[J, kA], P[J + 1, kA], P[J + 1, kB], P[J, kB], P[J - 1, kB]]
        if len(cell) == 3:      # 占两格：上沿、下沿正中各多一个点 → 前下、前中、前上、上中、后上、后中、后下、下中（两格正中间那个点用不着了）
            ear_loop = ear_loop[:3] + [P[J + 1, kk[1]]] + ear_loop[3:] + [P[J - 1, kk[1]]]
        ear_loop = np.array(ear_loop)
    # 领口（collar）：脖子不再往下多做一截插进上衣里，而是在领口那一圈截断、和上衣共用这一圈顶点。
    # row = 最下面留哪一圈（整圈 K 个点）；它下面那一圈只取 8 个点（上衣一圈就是 8 个：四角、四边的中点），中间用一圈三角形过渡。
    collar = spec.get('collar')
    # 领口那一圈可以按高度给（y：头的坐标，像素；要配合 rows_at 让那个高度上正好有一圈），也可以直接给“从第几圈起留着”（row）
    # 领口那一圈另外给的时候（collar.ring）：只说头最下面留哪一圈（above：高度），它下面那一圈的 8 个点换成另外给的位置
    j0 = (int(np.argmin(np.abs(ys - collar['above']))) if 'above' in collar else
          int(np.argmin(np.abs(ys - collar['y']))) + 1 if 'y' in collar else collar['row']) if collar else 0
    assert j0 >= 1 or not collar, '领口那一圈上面要留的那一圈不能是最底下一圈'
    tris, uvs, kind = [], [], []
    picks = None
    if collar:
        js = j0 - 1
        # 领口那 8 个点取在哪 8 条竖线上：正后、正前，两侧各三条（离 45°、90°、135° 最近的；左右取同一条——
        # 两条一样近的时候各自去挑会挑成一边一条，领口就不对称了，上衣是对称的，接不上）
        side_ = [int(np.argmin(np.abs(deg - a))) for a in (45.0, 90.0, 135.0)]
        picks = [0] + [nh - 1 - h for h in side_[::-1]] + [nh - 1] + [nh - 1 + h for h in side_] + [K]
        assert all(b > a for a, b in zip(picks[:-1], picks[1:])), '领口那 8 个点要取在 8 条不同的竖线上'
        rs = collar.get('ring')
        if rs:
            # 领口那一圈不取头自己的轮廓，另外给（脖子的粗细）：狼的鬃毛是一圈蓬出来的毛，比脖子粗一大圈，罩在肩膀上面——
            # 头最下面一圈是鬃毛的下沿，从这里往里、往下收到脖子那一圈（这几个面是鬃毛朝下的那一面），上衣从脖子那一圈接出去。
            # ring = dict(front, back, half, n：脖子的横截面（方圆形；front、back 是最前、最后的 x，back 是负的；像素）; y：各个方向上这一圈有多高——一个数，或者 [(方位角, 高度), …]）
            ry = rs['y']
            for i in range(9):
                a = float(full[picks[i]])
                r = float(superellipse_r(np.array([math.radians(a)]), shape.xa, rs['front'], rs['back'], rs['half'], rs.get('n', 2.4))[0])
                y = float(ry) if np.isscalar(ry) else float(np.interp(abs(a), [q[0] for q in ry], [q[1] for q in ry]))
                P[js, picks[i]] = [shape.xa + r * math.cos(math.radians(a)), y, r * math.sin(math.radians(a))]
            P[js, picks[4], 2] = 0.0
            P[js, picks[0]] = P[js, picks[8]] = [P[js, picks[0], 0], P[js, picks[0], 1], 0.0]
        fr = collar.get('fringe')
        if fr:
            # 头最下面那一圈（毛的下沿）不是齐的：一撮一撮垂下来，有长有短。fringe = [(方位角, 往下多少), …]，左右对称。
            # 齐着切的话从背后看头底下是一条笔直的横线，像搁在一个筒上。
            dy = np.interp(np.abs(full), [q[0] for q in fr], [q[1] for q in fr])
            P[j0, :, 1] += dy
        for i in range(8):
            a, b = picks[i], picks[i + 1]
            m = (a + b + 1) // 2
            for k in range(a, m):
                tris.append([P[js, a], P[j0, k], P[j0, k + 1]]); uvs.append([uv[js, a], uv[j0, k], uv[j0, k + 1]]); kind.append(0)
            tris.append([P[js, a], P[j0, m], P[js, b]]); uvs.append([uv[js, a], uv[j0, m], uv[js, b]]); kind.append(0)
            for k in range(m, b):
                tris.append([P[js, b], P[j0, k], P[j0, k + 1]]); uvs.append([uv[js, b], uv[j0, k], uv[j0, k + 1]]); kind.append(0)
    n_under = len(tris)          # 前面这些是领口那一圈和头最下面一圈之间的面
    for j in range(j0, Rn - 1):
        for k in range(K):
            if (j, k) in holes:
                continue
            a, b, c, d = P[j, k], P[j, k + 1], P[j + 1, k + 1], P[j + 1, k]
            ua, ub, uc, ud = uv[j, k], uv[j, k + 1], uv[j + 1, k + 1], uv[j + 1, k]
            if full[k] + full[k + 1] < 0:      # 左半边的对角线和右半边成镜像
                tris += [[a, d, b], [b, d, c]]; uvs += [[ua, ud, ub], [ub, ud, uc]]
            else:
                tris += [[a, c, b], [a, d, c]]; uvs += [[ua, uc, ub], [ua, ud, uc]]
            kind += [0, 0]
    for k in range(K):
        um = (U[k] + U[k + 1]) / 2
        tris.append([P[-1, k], apex, P[-1, k + 1]]); uvs.append([uv[-1, k], [um, Vr[-1] - fan_top], uv[-1, k + 1]]); kind.append(0)
        if not collar:              # 脖子底下封口（接到上衣上的话这里是敞着的）
            tris.append([P[0, k + 1], foot, P[0, k]]); uvs.append([uv[0, k + 1], [um, Vr[0] + fan_bot], uv[0, k]]); kind.append(1)
    tris, uvs, kind = np.array(tris, float), np.array(uvs, float), np.array(kind)
    a, b, c = tris[:, 0], tris[:, 1], tris[:, 2]
    flipped = np.einsum('ij,ij->i', a, np.cross(b, c)).sum() < 0
    if flipped:
        tris, uvs = tris[:, ::-1].copy(), uvs[:, ::-1].copy()
        if ear_loop is not None:
            ear_loop = ear_loop[::-1].copy()
    from lowpoly import check_closed
    if not holes and not collar:
        check_closed(tris / px, name)
    ring = None
    if collar:      # 领口那一圈，按筒的顺序给上衣：右后角、右中、右前角、前中、左前角、左中、左后角、后中
        ring = dict(collar=P[j0 - 1][[picks[7], picks[6], picks[5], picks[4], picks[3], picks[2], picks[1], picks[0]]] / px, above=P[j0, :K] / px)

    tile, cover = bake(tris, uvs, kind, (Ht, Wt), spec, sources(tris))
    info = dict(rows=J, cap_rows=len(elevs), cols=K, tris=len(tris), tile=(Wt, Ht), ys=[round(float(v)) for v in ys], deg=[float(v) for v in deg],
                top=round(float(apex[1]), 1), cover=cover)
    return {'name': name, 'bone': bone, 'tris': tris / px, 'uv': uvs, 'tile': np.zeros(len(tris), int), 'tiles': [tile], 'shade': np.ones(len(tris)),
            'space': 'bone', 'info': info, 'ear_loop': ear_loop, 'ear_flipped': bool(flipped), 'neck_rings': ring, 'n_under': n_under}


class Source:
    """一张设计稿当贴图用：valid 是能用的像素（这个部件自己的毛，不含背景、衣服、耳朵）；不能用的地方先用最近的能用的像素补上，
    免得取样时带进背景色。"""

    def __init__(self, art, valid):
        self.valid = valid
        idx = ndi.distance_transform_edt(~valid, return_distances=False, return_indices=True)
        self.img = art[idx[0], idx[1]]
        self.near = ndi.distance_transform_edt(~valid) <= 6.0        # 离能用的像素不远（补出来的颜色还靠得住）

    def sample(self, uv):
        H, W = self.valid.shape
        tx = np.clip(uv[:, 0] - 0.5, 0, W - 1.001)
        ty = np.clip(uv[:, 1] - 0.5, 0, H - 1.001)
        ix, iy = tx.astype(int), ty.astype(int)
        fx, fy = (tx - ix)[:, None], (ty - iy)[:, None]
        t = self.img
        c = (t[iy, ix] * (1 - fx) + t[iy, ix + 1] * fx) * (1 - fy) + (t[iy + 1, ix] * (1 - fx) + t[iy + 1, ix + 1] * fx) * fy
        inb = (uv[:, 0] >= 0) & (uv[:, 0] < W) & (uv[:, 1] >= 0) & (uv[:, 1] < H)
        return c, inb & self.near[np.clip(np.floor(uv[:, 1]).astype(int), 0, H - 1), np.clip(np.floor(uv[:, 0]).astype(int), 0, W - 1)]


def _smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def bake(tris, uvs, kind, size, spec, src):
    """烘贴图：三张设计稿各管一面，直接投到新网格上。
      · 正面图：按它的真实角度投影（网格上的点 → 画里的那个像素）。所以从正面图那个角度看过去，脸和画里是一样的。
        只用在“朝着画的方向、而且没被别处挡住”的地方；面越是侧对着画，占的比重越小。
      · 侧面图：管朝两侧的面；背面图：管朝后的面（横向按“这一高度上头有多宽”对齐到图上那一行的宽度）。这两张图上头顶比正面图矮，
        往上的那一段按比例压回去（unraise）。
      · 三张图之间按面的朝向过渡，没有一刀切的接缝；哪张图上都取不到的地方（下巴底下、脖子）用旁边的颜色补。
    只烘角色右手边那一半（正面图上看得全的那一侧，侧面图画的也是这一侧），左半边是镜像。kind=1 的面（底下的封口）涂暗的毛色。
    src: dict(front=(Source, 投影函数, 朝画的方向), side=(Source, 投影函数), back=(Source, 投影函数))"""
    Ht, Wt = size
    Q = np.zeros((Ht, Wt, 3))
    Nn = np.zeros((Ht, Wt, 3))
    got = np.zeros((Ht, Wt), bool)
    flatc = np.zeros((Ht, Wt), bool)
    # 顶点法线（面法线按面积加权平均），算朝向用——直接用面法线的话，三张图的分界会跟着三角形一块一块地跳
    fn = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
    key = np.round(tris.reshape(-1, 3) * 64).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    vn = np.zeros((inv.max() + 1, 3))
    np.add.at(vn, inv, np.repeat(fn * (kind != 1)[:, None], 3, axis=0))
    vn /= np.linalg.norm(vn, axis=1)[:, None] + 1e-12
    vn = vn[inv].reshape(-1, 3, 3)
    for t in range(len(tris)):
        p = uvs[t]
        x0, x1 = max(int(math.floor(p[:, 0].min() - 1)), 0), min(int(math.ceil(p[:, 0].max() + 1)), Wt - 1)
        y0, y1 = max(int(math.floor(p[:, 1].min() - 1)), 0), min(int(math.ceil(p[:, 1].max() + 1)), Ht - 1)
        d = (p[1, 1] - p[2, 1]) * (p[0, 0] - p[2, 0]) + (p[2, 0] - p[1, 0]) * (p[0, 1] - p[2, 1])
        if abs(d) < 1e-9:
            continue
        xs, ys_ = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        a = ((p[1, 1] - p[2, 1]) * (xs - p[2, 0]) + (p[2, 0] - p[1, 0]) * (ys_ - p[2, 1])) / d
        b = ((p[2, 1] - p[0, 1]) * (xs - p[2, 0]) + (p[0, 0] - p[2, 0]) * (ys_ - p[2, 1])) / d
        c = 1 - a - b
        e = 0.75 / max(1.0, math.sqrt(abs(d)))        # 边上多烘出去一点，免得取样时取到没烘的地方
        m = (a >= -e) & (b >= -e) & (c >= -e) & ~got[y0:y1 + 1, x0:x1 + 1]
        if not m.any():
            continue
        Q[y0:y1 + 1, x0:x1 + 1][m] = (a[..., None] * tris[t, 0] + b[..., None] * tris[t, 1] + c[..., None] * tris[t, 2])[m]
        Nn[y0:y1 + 1, x0:x1 + 1][m] = (a[..., None] * vn[t, 0] + b[..., None] * vn[t, 1] + c[..., None] * vn[t, 2])[m]
        got[y0:y1 + 1, x0:x1 + 1][m] = True
        if kind[t] == 1:
            flatc[y0:y1 + 1, x0:x1 + 1][m] = True
    half = Wt // 2
    right = np.zeros((Ht, Wt), bool)
    right[:, half:] = True
    sel = got & ~flatc & right
    q, n = Q[sel], Nn[sel]
    n = n / (np.linalg.norm(n, axis=1)[:, None] + 1e-12)
    q = q * [1, 1, 1]
    q[:, 2] = np.maximum(q[:, 2], 0.0)
    # —— 正面图 ——
    fs, fproj, fdir = src['front']
    uva, depth = fproj(q)
    ca, oka = fs.sample(uva)
    # 有没有被网格自己挡住：从画的方向渲一张深度图比一比
    allp = tris.reshape(-1, 3)
    uvall, dall = fproj(allp)
    ox, oy = int(math.floor(uvall[:, 0].min())) - 2, int(math.floor(uvall[:, 1].min())) - 2
    zs = (int(math.ceil(uvall[:, 1].max())) - oy + 3, int(math.ceil(uvall[:, 0].max())) - ox + 3)
    import headlib
    _, zb, _ = headlib.raster(np.stack([uvall[:, 0] - ox, uvall[:, 1] - oy, dall], axis=1), np.arange(len(allp)).reshape(-1, 3), zs, flat=np.ones((len(tris), 3)))
    zq = zb[np.clip(np.floor(uva[:, 1] - oy).astype(int), 0, zs[0] - 1), np.clip(np.floor(uva[:, 0] - ox).astype(int), 0, zs[1] - 1)]
    seen = depth >= zq - spec.get('occl', 3.0)
    face = n @ np.asarray(fdir)
    wa = _smooth(face, *spec.get('front_facing', (0.12, 0.38))) * oka * seen
    # —— 侧面图、背面图 ——
    ss, sproj = src['side']
    bs, bproj = src['back']
    cs, oks = ss.sample(sproj(q))
    cb, okb = bs.sample(bproj(q))
    sb, sside = np.maximum(-n[:, 0], 0.0) ** 2, np.maximum(n[:, 2], 0.0) ** 2
    rb = _smooth(sb / (sb + sside + 1e-9), *spec.get('back_share', (0.35, 0.65)))
    rb = np.where(okb & ~oks, 1.0, np.where(oks & ~okb, 0.0, rb))
    # 比重在贴图上抹一下再用：朝向、遮挡都是一个点一个点判的，不抹的话交界处是一粒一粒的噪点
    def soft(w):
        img, cnt = np.zeros((Ht, Wt)), np.zeros((Ht, Wt))
        img[sel], cnt[sel] = w, 1.0
        k = spec.get('blend_soften', 2.0)
        return (ndi.gaussian_filter(img, k) / np.maximum(ndi.gaussian_filter(cnt, k), 1e-6))[sel]
    wa = np.minimum(soft(wa), oka * 1.0)
    rb = soft(rb)
    rest = 1.0 - wa
    wb, ws = rest * rb * okb, rest * (1 - rb) * oks
    # 头最下面那一圈带子（领口那一圈以上、下颌以下，高 4～5 厘米）是什么：
    #   · 后面、两侧：衣服上立着的那一圈领子——背面图上后脑勺底下那一条浅色的带子（y 166～186）正好就是这个高度，
    #     正面图上两条领子也是一直立到腮帮子底下的。所以这里平涂领子的颜色，不是露着的一圈脖子；
    #   · 正前面（领口的 V 字里）：喉咙，在下巴的阴影里。往下接上衣正面贴图上那块脖子的毛。
    # 之前把这一整圈都当成“露出来的脖子”涂成毛色（后来又整圈压暗），头底下就多出一圈设计稿上没有的东西，像是搁在一个筒上。
    # neck = dict(color 毛色, shadow 喉咙在阴影里乘多少, band 领子的颜色, band_shade, v_az, v_from, from, to, front_from, front_to, front_az)
    neck = spec.get('neck')
    cn = np.zeros_like(ca)
    wn = np.zeros(len(q))
    if neck:
        az = np.degrees(np.arctan2(np.abs(q[:, 2]), q[:, 0] - spec.get('axis', 0.0)))
        # V 字的边（领子的里沿）：在领口那一圈（高度 v_from）上是方位角 v_az[0]——上衣正面贴图上 V 字的两条边就落在这个角度上；
        # 往上张开，到高度 v_az[2] 张到 v_az[1]。领子的里沿是斜的，从胸前交叉的地方一路斜上来，到这里接着往外斜。
        a0, a1, y1 = neck['v_az']
        edge = a0 + (a1 - a0) * np.clip((q[:, 1] - neck['v_from']) / (y1 - neck['v_from']), 0.0, 1.0)
        inside = 1.0 - _smooth(az, edge - 1.0, edge + 1.0)     # V 字里面是 1，外面是 0（硬边）
        # 平涂从多高开始。一般：这一圈带子的上沿，一条硬边（from / to）。正前面下巴底下（front_az 以内）：带子最上面一小截不平涂，
        # 留着设计稿投上来的颜色（front_from / front_to）——下巴的毛梢是参差不齐地垂下来压在脖子上的，一刀切平的话下巴底下又是一条笔直的横线。
        # 只留下巴这一段：再往两边，正面图投上来的是那条领子的上端（设计稿上头是歪着的，领子的位置和这里对不上），会在喉咙两边各留一块浅色。
        side = _smooth(az, *neck['front_az'])
        f0 = neck['front_from'] + (neck['from'] - neck['front_from']) * side
        f1 = neck['front_to'] + (neck['to'] - neck['front_to']) * side
        frac = _smooth(-q[:, 1], -f0, -f1)
        throat = np.asarray(neck['color'], float) * neck['shadow']
        band = np.asarray(neck['band'], float)[None] * np.ones((len(q), 1))
        bs = neck.get('band_shade')     # 领子最上面一段在腮毛底下，暗一些：(最暗处乘多少, 从多高开始暗, 到多高最暗)
        if bs:
            band = band * (1.0 - (1.0 - bs[0]) * _smooth(q[:, 1], bs[1], bs[2]))[:, None]
        cn = inside[:, None] * throat[None] + (1.0 - inside)[:, None] * band
        # 平涂盖掉三张图投上来的（侧面图、背面图上这里是衣服或者领子的一部分，正面图投上来落在下巴的浅色毛上，都不能用）
        wn = frac
        wa, wb, ws = wa * (1 - frac), wb * (1 - frac), ws * (1 - frac)
    wsum = wa + wb + ws + wn
    col = (wa[:, None] * ca + wb[:, None] * cb + ws[:, None] * cs + wn[:, None] * cn) / np.maximum(wsum, 1e-6)[:, None]
    ok = wsum > 0.5
    tile = np.zeros((Ht, Wt, 3))
    valid = np.zeros((Ht, Wt), bool)
    tile[sel] = col
    valid[sel] = ok
    dark = np.asarray(spec.get('core_color', (172.0, 152.0, 141.0)))
    valid_r = valid.copy()
    valid_r[:, :half] = True                       # 左半边不参与补色（等下整个换成镜像）
    idx = ndi.distance_transform_edt(~valid_r, return_distances=False, return_indices=True)
    tile = tile[idx[0], idx[1]]
    tile[flatc] = dark * 0.8
    tile[:, :half] = tile[:, :Wt - half - 1:-1] if Wt % 2 else tile[:, :half - 1:-1]
    share = dict(front=round(float(wa.sum() / max(wsum.sum(), 1)), 3), side=round(float(ws.sum() / max(wsum.sum(), 1)), 3), back=round(float(wb.sum() / max(wsum.sum(), 1)), 3))
    return tile, dict(texels=int(sel.sum()), missed=int((~ok).sum()), share=share)


def _crop_tile(art, valid, box, pad=3):
    """从一张图上裁一块，不能用的像素（valid 为假：背景、别的部件）用最近的能用的像素补。返回 (小图, 左上角)。"""
    H, W = valid.shape
    x0, y0 = max(int(math.floor(box[0])) - pad, 0), max(int(math.floor(box[1])) - pad, 0)
    x1, y1 = min(int(math.ceil(box[2])) + pad, W), min(int(math.ceil(box[3])) + pad, H)
    crop, ok = art[y0:y1, x0:x1], valid[y0:y1, x0:x1]
    if ok.any() and not ok.all():
        idx = ndi.distance_transform_edt(~ok, return_distances=False, return_indices=True)
        crop = crop[idx[0], idx[1]]
    return crop.copy(), (x0, y0)


def build_ear(spec, marks, loop, project_front, front, back, side, px):
    """一只耳朵（角色右手边那只）：从头上空出来的那一圈六个点（loop：前下、前中、前上、后上、后中、后下）往上长两圈、封顶。
    没有底——它和头是连着的。四个角的位置取自正面图上耳朵轮廓的四个特征点（marks：外下 ob、外上 ot、内上 it、内下 ib，头的坐标）；
    前后多厚是定的（thick：中间一圈、顶上一圈）。
    贴图：朝前的面贴正面图（按真实位置投影）；朝后的贴背面图上的耳朵，朝外、朝里的贴侧面图上的耳朵（后两张图上耳朵的位置和正面图
    对不上，所以是把图上耳朵那一块整个铺到这个面上）。返回 (三角形 像素, 贴图坐标, 用第几张小图 0 正 / 1 背 / 2 侧, [三张小图])。"""
    ob, ot, it, ib = [np.asarray(marks[k], float) for k in ('ob', 'ot', 'it', 'ib')]
    Bm = (ob + ib) / 2
    w = (ob - ib) * [0, 1, 1]
    w /= np.linalg.norm(w)
    up = np.array([0.0, w[2], -w[1]])                  # 垂直于耳根那条线、朝上
    if up[1] < 0:
        up = -up
    fwd = np.array([1.0, 0.0, 0.0])
    t1, t2 = spec.get('thick', (28.0, 22.0))
    sh = spec.get('shoulder', 0.55)
    so = ob + sh * (ot - ob) + spec.get('bulge', 4.0) * w        # 外侧的“肩”：耳朵外沿先直着上去一截再往里收
    si = ib + sh * (it - ib)
    ring = lambda o_, i_, t: np.array([o_, (o_ + i_) / 2, i_, i_ - t * fwd, (o_ + i_) / 2 - t * fwd, o_ - t * fwd])     # 和 loop 一一对上
    wide = len(loop) == 8          # 耳根占两格：一圈八个点（前下、前中、前上、上中、后上、后中、后下、下中），往上还是六个点一圈
    L6 = np.asarray(loop)[[0, 1, 2, 4, 5, 6]] if wide else np.asarray(loop)
    P = np.array([L6, ring(so, si, t1), ring(ot, it, t2)])
    Pf = P.copy()                  # 朝前的面取色用的位置：照正面图量出来的那几个点（下面改的只是形状）
    prof = spec.get('profile')
    if prof:
        # 耳朵前后的位置照侧面图给：profile = dict(mid=(前沿, 后沿), top=(前沿, 后沿))，头的坐标里的 x（像素）。
        # 正面图是斜着看的，从它上面两只耳朵的位置倒推“耳尖靠前多少”很不准（狼：推出来耳尖比耳根靠前二十多个像素，整只耳朵往前栽；
        # 侧面图上耳朵是直着立的）。左右、高低还是照正面图；朝前那一面的贴图也还是按正面图量的位置取，画上的耳朵原样贴上来。
        for r, key in ((1, 'mid'), (2, 'top')):
            P[r, :3, 0], P[r, 3:, 0] = prof[key][0], prof[key][1]
    faces = ('front', 'front', 'inner', 'back', 'back', 'outer')      # 第 k 个点到第 k+1 个点之间是哪一面
    allp = np.concatenate([P.reshape(-1, 3), np.asarray(loop, float)])
    hmin, hmax = float(((allp - Bm) @ up).min()), float(((allp - Bm) @ up).max())
    xmin, xmax = float(allp[:, 0].min()), float(allp[:, 0].max())
    wmin, wmax = float(((allp - Bm) @ w).min()), float(((allp - Bm) @ w).max())
    bb, sb = spec['back_box'], spec['side_box']

    def uv_of(face, p):
        fh = ((p - Bm) @ up - hmin) / (hmax - hmin)
        if face == 'front':
            return project_front(p)
        if face == 'back':
            fw = ((p - Bm) @ w - wmin) / (wmax - wmin)
            return np.stack([bb[0] + fw * (bb[2] - bb[0]), bb[3] - fh * (bb[3] - bb[1])], axis=-1)
        fx = (p[..., 0] - xmin) / (xmax - xmin)
        return np.stack([sb[0] + fx * (sb[2] - sb[0]), sb[3] - fh * (sb[3] - sb[1])], axis=-1)

    tile_of = {'front': 0, 'back': 1, 'outer': 2, 'inner': 2}
    tris, uvs, tix = [], [], []
    for r in range(2):
        for k, face in enumerate(faces):
            k2 = (k + 1) % 6
            (a, b, c, d), (fa, fb, fc, fd) = (P[r, k], P[r, k2], P[r + 1, k2], P[r + 1, k]), (Pf[r, k], Pf[r, k2], Pf[r + 1, k2], Pf[r + 1, k])
            if wide and r == 0 and face in ('inner', 'outer'):
                # 耳根这一边中间多一个点 m：三个三角形（两头各一个、中间一个）
                m = np.asarray(loop)[3 if face == 'inner' else 7]
                for t in ((a, m, d), (m, c, d), (m, b, c)):
                    tris.append(t); uvs.append([uv_of(face, q) for q in t]); tix.append(tile_of[face])
                continue
            for t, f in (((a, b, c), (fa, fb, fc)), ((a, c, d), (fa, fc, fd))):
                tris.append(t); uvs.append([uv_of(face, q) for q in (f if face == 'front' else t)]); tix.append(tile_of[face])
    top = P[-1]
    # 顶上（贴侧面图耳朵最上沿那一条）。第 1、4 个点在前后两条边的正中间，三角形要绕着它们切，不然会切出一条线一样的面
    for i0, i1, i2 in ((0, 1, 5), (1, 4, 5), (1, 2, 4), (2, 3, 4)):
        t = (top[i0], top[i1], top[i2])
        tris.append(t); uvs.append([uv_of('outer', q) * [1, 0] + [0, sb[1] + 2.0] for q in t]); tix.append(2)
    tris, uvs, tix = np.array(tris, float), np.array(uvs, float), np.array(tix)
    from headlib import poly_mask
    fa, fv = front
    Hh, Ww = fv.shape
    near = ndi.binary_dilation(poly_mask(spec['front_poly'], (0, 0, Ww, Hh)), iterations=2)
    u0 = uvs[tix == 0].reshape(-1, 2)
    t_front, o_front = _crop_tile(fa, fv & near, (u0[:, 0].min(), u0[:, 1].min(), u0[:, 0].max(), u0[:, 1].max()))
    t_back, o_back = _crop_tile(back[0], back[1], bb)
    t_side, o_side = _crop_tile(side[0], side[1], sb)
    for t, o in ((0, o_front), (1, o_back), (2, o_side)):
        uvs[tix == t] -= o
    return tris, uvs, tix, [t_front, t_back, t_side]


def _edge_conflicts(tris):
    """有多少条边两侧的面绕向相反（封闭、绕向一致的网格是 0）。"""
    key = np.round(tris.reshape(-1, 3) * 64).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    W = inv.reshape(-1, 3)
    e = np.concatenate([W[:, [0, 1]], W[:, [1, 2]], W[:, [2, 0]]])
    und = np.sort(e, axis=1)
    uniq, idx, cnt = np.unique(und, axis=0, return_inverse=True, return_counts=True)
    fwd = np.bincount(idx.reshape(-1), weights=(e[:, 0] < e[:, 1]).astype(float), minlength=len(uniq))
    return int(((cnt == 2) & (fwd != 1)).sum()), int((cnt != 2).sum())


def make_sources(front, side, back, F, pivot, fit, side_joint, back_center, ks, kb, kx):
    """三张图怎么投到头上。front / side / back：Source。fit：fit_skull 用的那一组数（头顶按正面图加高过，取另外两张图时要压回去）。
    返回一个函数：给它新网格的三角形（像素），它给出 bake 要的 src。"""
    from views import warp
    view = np.array([F.x[2], F.y[2], F.n[2]])        # 头的坐标里“朝着正面图的镜头”的方向

    def fproj(q):
        cam = pivot + q[:, :1] * F.x + q[:, 1:2] * F.y + q[:, 2:3] * F.n
        return np.stack([cam[:, 0], -cam[:, 1]], axis=1), cam[:, 2]

    def unraise(y):
        top = fit['top'] + fit.get('raise', 0.0)
        return np.where(y > fit['from_y'], fit['from_y'] + (y - fit['from_y']) * (fit['top'] - fit['from_y']) / (top - fit['from_y']), y)

    def sproj(q):
        return np.stack([side_joint[0] + q[:, 0], side_joint[1] - unraise(q[:, 1])], axis=1)

    # 背面图上每一行头有多宽（只看毛，不含耳朵、衣服）
    rows = np.arange(back.valid.shape[0])
    lo = np.array([np.nonzero(r)[0][0] if r.any() else -1 for r in back.valid])
    hi = np.array([np.nonzero(r)[0][-1] if r.any() else -1 for r in back.valid])
    have = lo >= 0
    v_ok = rows[have]
    cen = ndi.gaussian_filter1d(((lo + hi) / 2.0)[have], 2.0)
    hw = ndi.gaussian_filter1d(((hi - lo) / 2.0)[have], 1.0)

    def make(tris):
        P = tris.reshape(-1, 3)
        # 新网格在每个高度上（从背后看）有多宽
        ybin = np.round(P[:, 1] / 4.0).astype(int)
        ys = np.unique(ybin)
        wmod = np.array([np.abs(P[ybin == b, 2]).max() for b in ys])
        wmod = np.maximum.accumulate(wmod[::-1])[::-1] if False else wmod
        ycen = ys * 4.0

        def bproj(q):
            v = warp(side_joint[1] - unraise(q[:, 1]), ks, kb)
            v = np.clip(v, v_ok[0] + 1, v_ok[-1] - 1)
            c, w = np.interp(v, v_ok, cen), np.interp(v, v_ok, hw)
            wm = np.maximum(np.interp(q[:, 1], ycen, wmod), 1.0)
            return np.stack([c + np.clip(q[:, 2] / wm, -1.0, 1.0) * (w - 1.5), v], axis=1)

        return dict(front=(front, fproj, view), side=(side, sproj), back=(back, bproj))

    return make


CLOTH = {      # 怎么认出衣服的颜色（头的贴图只取毛，不取衣服）
    'blue': lambda a: (a[..., 2] - a[..., 0]) >= 2.0,                                    # 老虎的藏青上衣：蓝比红多
    'red': lambda a: (a[..., 0] - a[..., 1]) > 42.0,                                     # 狼的红坎肩：红比绿多得多（米色的毛只多二十来）
    'green': lambda a: (a[..., 1] - a[..., 0]) > 4.0,                                    # 狐狸的绿上衣：绿比红多（毛是橙的、白的）
}


def fur_source(art, mask, box, exclude=(), erode=1, cloth='blue', dark_below=None, not_bg=None, protect=None):
    """一张图上“头上的毛”：人物的掩膜里、box 范围内、不是衣服（按颜色认，见 CLOTH）、不在 exclude 那几个多边形里（耳朵）。
    dark_below：只要比这个亮度暗的像素（狼的侧面图：只取灰的鬃毛，脸上浅色的那一块不要——脸是照正面图贴的，
    侧面图上的脸比模型的大一圈、位置对不上，取进来的话腮帮子后面的鬃毛上会多出几块浅色）。"""
    from headlib import poly_mask
    H, W = mask.shape
    m = np.zeros_like(mask)
    x0, y0, x1, y1 = box
    m[y0:y1, x0:x1] = mask[y0:y1, x0:x1]
    m &= ~CLOTH[cloth](art)
    if dark_below is not None:
        m &= ~ndi.binary_dilation((art @ np.array([0.299, 0.587, 0.114])) >= dark_below, iterations=2)
    if not_bg is not None:      # (背景色, 容差)：抠图时毛边上带进来的背景色的像素不要（狐狸：侧面图、背面图上耳根、腮毛旁边带进来几块灰）
        col, tol = not_bg[:2]
        grow = not_bg[2] if len(not_bg) > 2 else 1        # 往外再让开几个像素（毛边上和背景混了色的那一圈）
        like = (np.abs(art - np.asarray(col, float)) < tol).all(axis=-1)
        if protect:             # [(x, y, 半径), …]：这些地方不算背景（正面图上的眼睛：眼白、眼皮的灰和背景色很近，排掉的话眼睛就没了）
            gy, gx = np.mgrid[0:H, 0:W]
            for x_, y_, r_ in protect:
                like &= (gx - x_) ** 2 + (gy - y_) ** 2 > r_ * r_
        m &= ~ndi.binary_dilation(like, iterations=grow)
    for poly in exclude:
        m &= ~ndi.binary_dilation(poly_mask(poly, (0, 0, W, H)), iterations=2)
    if erode:
        m = ndi.binary_erosion(m, iterations=erode)
    return Source(art, m)


def build(hs, face, H, extras, back, side, art, fmask, px):
    """整个头：一个头（连脖子）+ 两只耳朵，都是封闭的小件，挂在头那根骨头上。
    hs：specs_views 里的 head_mesh；face：specs.py 里这张脸的量法（特征点）；H：head.build_head 的结果（只用它立起来的形状和坐标系）；
    extras：[后脑勺的放样, 喉咙]；back / side：Sheet；art / fmask：正面图和它的掩膜（脸周围的浅色毛边补过的）。"""
    from headlib import poly_mask
    F, pivot = H['frame'], H['pivot']
    layers = old_layers(H, extras, px, face.get('ears', ()))
    fit = hs['skull_fit']
    fit_skull(next(L for L in layers if L.name == 'skull'), fit)
    # 正面图上“头”的范围（不含耳朵）：外形不许超出它
    pairs = dict(face['pairs'])
    if 'ear_ot' not in pairs:
        # 尖耳朵（狼、狐狸）：量的是耳尖、内下、外下三个点。耳朵的做法要四个角（外下、外上、内上、内下）——
        # 外上、内上取在耳尖两边各一点点（离耳尖是到耳根的 tip_cut 那么远），顶上是窄窄的一条，不是一个点（一个点的话顶上那几个面就退化了）
        cut = hs['ear'].get('tip_cut', 0.12)
        tip, ob_, ib_ = [np.asarray(pairs[k], float) for k in ('ear_tip', 'ear_ob', 'ear_ib')]
        pairs['ear_ot'] = tuple(map(tuple, tip + cut * (ob_ - tip)))
        pairs['ear_it'] = tuple(map(tuple, tip + cut * (ib_ - tip)))
    far_ear = [pairs[k][1] for k in ('ear_ob', 'ear_ot', 'ear_it', 'ear_ib')]
    ear_polys = list(face.get('ears', ())) + [far_ear]
    mask = fmask.copy()
    full = (0, 0, mask.shape[1], mask.shape[0])
    for poly in ear_polys:
        mask &= ~ndi.binary_dilation(poly_mask(poly, full), iterations=1)
    spec = dict(hs, carve=dict(mask=ndi.binary_dilation(mask, iterations=1), F=F, pivot=pivot))
    shape = Shape(layers, spec)
    mirror = lambda poly: [(2 * hs['back_center'] - u, v) for u, v in poly]
    cloth = hs.get('cloth', 'blue')
    eyes = [(pt[0], pt[1], 15.0) for k in ('eye', 'eye_in') if k in pairs for pt in pairs[k]]
    fsrc = fur_source(art, fmask, hs['front_box'], ear_polys, cloth=cloth, erode=hs.get('front_erode', 1), not_bg=hs.get('not_bg'), protect=eyes)
    ssrc = fur_source(side.art, side.mask, hs['side_box'], [hs['side_ear']], cloth=cloth, dark_below=hs.get('side_dark_below'), not_bg=hs.get('not_bg'))
    bsrc = fur_source(back.art, back.mask, hs['back_box'], [hs['back_ear'], mirror(hs['back_ear'])], cloth=cloth, not_bg=hs.get('not_bg'))
    mk = make_sources(fsrc, ssrc, bsrc, F, pivot, fit, side.spec['joints']['head'], hs['back_center'], hs['ks'], hs['kb'], hs.get('kx', 1.0))
    head = build_head(shape, spec, px, mk)
    marks = {}
    for k in ('ob', 'ot', 'it', 'ib'):
        near, far = pairs['ear_' + k]
        marks[k] = F.to_head(F.cam(np.asarray(near, float), F.pair_z(near, far)), pivot)

    def project_front(q):
        cam = pivot + q[..., :1] * F.x + q[..., 1:2] * F.y + q[..., 2:3] * F.n
        return np.stack([cam[..., 0], -cam[..., 1]], axis=-1)

    # 耳朵：从头上空出来的那一圈长出来，和头合成一件（一个封闭的网格）
    et, eu, ex, etiles = build_ear(dict(hs['ear'], front_poly=face['ears'][0]), marks, head['ear_loop'], project_front, (art, fmask),
                                   (back.art, back.mask), (side.art, side.mask), px)
    ht = head['tris'] * px
    n_side = len(et) - 4                                   # 最后 4 个面是顶
    for part in (slice(0, n_side), slice(n_side, None)):   # 侧面、顶各自对一下绕向：接上去以后不许有哪条边两侧的面是反的
        if _edge_conflicts(np.concatenate([ht, et]))[0]:
            et[part], eu[part] = et[part][:, ::-1].copy(), eu[part][:, ::-1].copy()
    assert _edge_conflicts(np.concatenate([ht, et]))[0] == 0, '耳朵接到头上以后绕向对不上'
    ml = et.copy()
    ml[..., 2] *= -1
    tris = np.concatenate([ht, et, ml[:, ::-1]])
    uv = np.concatenate([head['uv'], eu, eu[:, ::-1]])
    tile = np.concatenate([head['tile'], ex + 1, ex + 1])
    from lowpoly import check_closed
    part = dict(head, tris=tris / px, uv=uv, tile=tile, tiles=list(head['tiles']) + etiles, shade=np.ones(len(tris)),
                info=dict(head['info'], tris=len(tris), ears=2 * len(et)))
    if hs.get('collar') and 'under_shade' in hs['collar']:
        # 鬃毛朝下的那一面（头最下面一圈到领口那一圈之间）在阴影里：(乘多少, 从哪个方位角开始暗, 到哪个方位角最暗)。
        # 正前面不压暗——那里是下巴底下垂到领口里的那撮毛，不是朝下的面。
        k_, a0_, a1_ = hs['collar']['under_shade']
        n_ = head['n_under']
        cen = tris[:n_].mean(axis=1)
        az = np.degrees(np.arctan2(np.abs(cen[:, 2]), cen[:, 0] - hs.get('axis', 0.0)))
        part['shade'][:n_] = 1.0 - (1.0 - k_) * _smooth(az, a0_, a1_)
    nr = head.get('neck_rings')
    if nr is None:
        check_closed(tris / px, 'head')
    else:
        # 接到上衣上的头：领口那一圈跟身子；往上一圈跟“头转一半”（halfHead）；其余跟头。头一转，脖子这一段就在这两圈之间拉开。
        T = part['tris']
        near = lambda pts: np.linalg.norm(T[:, :, None, :] - pts[None, None], axis=-1).min(axis=-1) < 1e-6
        sb = np.full(T.shape[:2] + (2,), 'head', dtype=object)
        sb[near(nr['above'])] = 'halfHead'
        sb[near(nr['collar'])] = 'torso'
        part['sb'], part['sw'] = sb, np.zeros(T.shape[:2])
    return [part]
