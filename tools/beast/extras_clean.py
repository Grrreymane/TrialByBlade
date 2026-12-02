"""干净的低模小件（兽人造型第六版）：尾巴、腰带垂下来的带子、剑、握剑的手。
要求和身体、头一样：每一件都是封闭的、面朝外、没有退化的面（做完用 lowpoly.check_closed 查，不过就报错）。"""
import math
import numpy as np
from scipy import ndimage as ndi
from skimage import measure, morphology
from lowpoly import simplify, check_closed, mirror_part
from views import fill_tile
import rest


def _crop(art, valid, pad=4, cover=None):
    """一张图上 valid 那一块的小图（别处用自己的颜色补）。cover：还要盖住的取色位置（贴图坐标不许落到小图外面，
    不然取到的是贴图集里旁边那张小图的颜色）。返回 (小图, 左上角)。"""
    ys, xs = np.nonzero(valid)
    H, W = valid.shape
    if cover is not None:
        xs = np.concatenate([xs, np.floor(cover[:, 0]).astype(int), np.ceil(cover[:, 0]).astype(int)])
        ys = np.concatenate([ys, np.floor(cover[:, 1]).astype(int), np.ceil(cover[:, 1]).astype(int)])
    x0, y0, x1, y1 = max(xs.min() - pad, 0), max(ys.min() - pad, 0), min(xs.max() + pad + 1, W), min(ys.max() + pad + 1, H)
    v = valid[y0:y1, x0:x1]
    idx = ndi.distance_transform_edt(~v, return_distances=False, return_indices=True)
    return art[y0:y1, x0:x1][idx[0], idx[1]], (x0, y0)


# ————————————————————————— 尾巴 —————————————————————————

def _centerline(mask, start):
    """一条弯弯的带子的中线：骨架上离 start 最近的那一头出发、到最远的那一头的路径（像素坐标，(x, y)）。"""
    sk = morphology.skeletonize(mask)
    ys, xs = np.nonzero(sk)
    pts = np.stack([xs, ys], axis=1)
    index = {(int(x), int(y)): i for i, (x, y) in enumerate(pts)}
    nb = [[] for _ in pts]
    for i, (x, y) in enumerate(pts):
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                j = index.get((int(x) + dx, int(y) + dy))
                if j is not None and j != i:
                    nb[i].append(j)

    def far(src):
        dist = np.full(len(pts), -1)
        prev = np.full(len(pts), -1)
        dist[src] = 0
        queue = [src]
        for i in queue:
            for j in nb[i]:
                if dist[j] < 0:
                    dist[j], prev[j] = dist[i] + 1, i
                    queue.append(j)
        return dist, prev

    s0 = int(np.hypot(*(pts - np.asarray(start)).T).argmin())
    d0, _ = far(s0)
    a = int(d0.argmax())                    # 离根最远的骨架点 = 尾巴尖
    d1, prev = far(a)
    ends = [i for i in range(len(pts)) if len(nb[i]) == 1 and i != a]
    b = min(ends, key=lambda i: np.hypot(*(pts[i] - np.asarray(start)))) if ends else s0     # 靠根的那一头
    path = [b]
    while path[-1] != a and prev[path[-1]] >= 0:
        path.append(int(prev[path[-1]]))
    return pts[path].astype(float) + 0.5


def build_tail(spec, side, back_spec, name='tail', bone='tail'):
    """尾巴：一根弯管。中线和粗细取自侧面图（那块形状的骨架、骨架上每一点离轮廓多远）；往左右甩多少取自背面图上尾巴的中线（sway）。
    沿中线只在拐弯、变粗细的地方放截面（sides 边形，默认 6），根上往身体里多伸一截，尖上收成一个点。
    贴图只用侧面图：尾巴上是一圈一圈的环纹，从侧面投上去，绕到哪一面都对得上（左面是镜像）。"""
    r = spec['reliefs']['tail']
    c = spec.get('tail_mesh', {})
    px = side.px
    mask = ndi.binary_fill_holes(side.shape['tail'])
    root = np.asarray(r['root'], float)
    path = _centerline(mask, root)
    edt = ndi.distance_transform_edt(mask)
    path = ndi.gaussian_filter1d(path, c.get('smooth', 6.0), axis=0, mode='nearest')
    seg = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(path, axis=0).T))])
    fine = np.arange(0.0, seg[-1], 1.0)
    cx, cy = np.interp(fine, seg, path[:, 0]), np.interp(fine, seg, path[:, 1])
    rad = ndi.map_coordinates(edt, [cy - 0.5, cx - 0.5], order=1, mode='nearest')
    # 粗细：图上尾巴根被衣服下摆斜着挡住一截、中间有一处被描边吃掉一点，量出来的半径在这些地方是偏小的——
    # 根上那一段取“后面第一处长足了的粗细”，整条再抹匀（尾巴本来就是粗细均匀、到尖上才收的）
    full = float(np.median(rad))
    k0 = int(np.argmax(rad >= 0.9 * full))
    rad[:k0] = rad[k0]
    body_part = np.arange(len(rad)) < len(rad) - 30
    rad = np.where(body_part, np.maximum(rad, 0.88 * full), rad)
    rad = ndi.gaussian_filter1d(rad, c.get('radius_smooth', 9.0), mode='nearest')
    # 骨架靠根的那一小段是歪的（那一头被衣服下摆斜着切掉，骨架会拐向切口的尖角）：去掉头上一个半径那么长，
    # 根上的方向取再往后一段的走向（下面“往身体里伸一截”就顺着它）
    cut = int(min(0.9 * full, len(cx) // 4))
    cx, cy, rad = cx[cut:], cy[cut:], rad[cut:]
    # 骨架到不了两头（离轮廓一个半径就停了）：尖上顺着方向补到轮廓为止
    t_end = np.array([cx[-1] - cx[-8], cy[-1] - cy[-8]])
    t_end /= np.hypot(*t_end)
    ext = np.arange(1.0, rad[-1] + 1.0)
    cx, cy = np.concatenate([cx, cx[-1] + t_end[0] * ext]), np.concatenate([cy, cy[-1] + t_end[1] * ext])
    rad = np.concatenate([rad, rad[-1] * np.sqrt(np.clip(1.0 - (ext / (rad[-1] + 1.0)) ** 2, 0.02, 1.0))])
    fine = np.arange(len(cx), dtype=float)
    pick = simplify(fine, np.stack([cx, cy, rad * 2], axis=1), c.get('tol', 3.0), [], c.get('max_gap', 60.0), c.get('min_gap', 12.0))
    X, Y, Rr = cx[pick], cy[pick], rad[pick] * c.get('fat', 1.0)
    # 根上往身体里伸一截：朝着“尾巴根往前、往上”的方向（into：图上的像素，默认往前 60、往上 30）。
    # 不能顺着尾巴自己的走向往上接——老虎的尾巴是贴着上衣后摆垂下来的，顺着接上去就从后摆外面冒出一截来。
    into = np.asarray(c.get('into', (60.0, -30.0)))
    t0 = root + into - np.array([cx[0], cy[0]])
    g = float(np.hypot(*t0))
    t0 /= g
    X, Y, Rr = np.concatenate([[X[0] + t0[0] * g], X]), np.concatenate([[Y[0] + t0[1] * g], Y]), np.concatenate([[Rr[0]], Rr])
    # 往左右甩：背面图上“离尾巴根往下多远”→“往角色右手边偏多少”（两张图上尾巴垂下去的长度不一样，按比例对）
    sw = np.asarray(r['sway'], float)
    drop_b, lat_b = sw[:, 1] - sw[0, 1], sw[:, 0] - sw[0, 0]
    drop = Y - root[1]
    k = drop_b[-1] / max(float(drop.max()), 1e-6)
    Z = np.interp(drop * k, drop_b, lat_b)
    Cn = np.stack([X - root[0], -(Y - root[1]), Z], axis=1)          # 尾巴根那根骨头的坐标（像素）：x 朝前、y 朝上、z 朝右
    n = len(Cn)
    T = np.gradient(Cn, axis=0)
    T /= np.linalg.norm(T, axis=1)[:, None]
    N1 = np.array([0.0, 0.0, 1.0]) - T[:, 2:3] * T
    N1 /= np.linalg.norm(N1, axis=1)[:, None]
    N2 = np.cross(T, N1)
    sides = c.get('sides', 6)
    th = (np.arange(sides) + 0.5) * 2 * math.pi / sides
    wide = c.get('wide', 1.0)       # 左右方向比前后方向宽多少倍（狼、狐狸的大尾巴从背后看比从侧面看宽）
    off = Rr[:, None, None] * (np.cos(th)[None, :, None] * N2[:, None, :] + wide * np.sin(th)[None, :, None] * N1[:, None, :])
    P = Cn[:, None, :] + off                                         # (截面, 边, 3)
    tip = Cn[-1] + T[-1] * Rr[-1] * 0.6
    P[-1] = Cn[-1][None] + off[-1] * 0.55
    foot = Cn[0]
    inset = c.get('inset', 0.82)                                     # 取色的位置往中线收一点，免得取到轮廓外面

    def uv_of(i, p):
        q = Cn[i] + (p - Cn[i]) * inset
        return np.stack([root[0] + q[..., 0], root[1] - q[..., 1]], axis=-1)

    U = np.stack([uv_of(i, P[i]) for i in range(n)])
    tris, uvs = [], []
    for i in range(n - 1):
        for k_ in range(sides):
            a, b, c_, d = P[i, k_], P[i, (k_ + 1) % sides], P[i + 1, (k_ + 1) % sides], P[i + 1, k_]
            ua, ub, uc, ud = U[i, k_], U[i, (k_ + 1) % sides], U[i + 1, (k_ + 1) % sides], U[i + 1, k_]
            tris += [[a, b, c_], [a, c_, d]]; uvs += [[ua, ub, uc], [ua, uc, ud]]
    ut, uf = uv_of(n - 1, tip), uv_of(0, foot)
    for k_ in range(sides):
        tris.append([P[-1, k_], P[-1, (k_ + 1) % sides], tip]); uvs.append([U[-1, k_], U[-1, (k_ + 1) % sides], ut])
        tris.append([P[0, (k_ + 1) % sides], P[0, k_], foot]); uvs.append([U[0, (k_ + 1) % sides], U[0, k_], uf])
    tris, uvs = np.array(tris, float), np.array(uvs, float)
    mid = Cn.mean(axis=0)
    a, b, c_ = tris[:, 0] - mid, tris[:, 1] - mid, tris[:, 2] - mid
    if np.einsum('ij,ij->i', a, np.cross(b, c_)).sum() < 0:
        tris, uvs = tris[:, ::-1].copy(), uvs[:, ::-1].copy()
    check_closed(tris / px, name)
    valid = ndi.binary_erosion(side.source['tail'], iterations=c.get('erode', 2))
    if c.get('not_bg'):         # (背景色, 容差)：抠图时带进来的背景色的像素不取（狐狸：尾巴根、尾巴尖旁边带进来几块灰）
        col, tol = c['not_bg']
        valid &= ~ndi.binary_dilation((np.abs(side.art - np.asarray(col, float)) < tol).all(axis=-1), iterations=2)
    tile, (x0, y0) = _crop(side.art, valid, cover=uvs.reshape(-1, 2))
    uvs -= [x0, y0]
    return {'name': name, 'bone': bone, 'tris': tris / px, 'uv': uvs, 'tile': np.zeros(len(tris), int), 'tiles': [tile], 'shade': np.ones(len(tris)),
            'space': 'bone', 'info': dict(tris=len(tris), rings=n, length=round(float(seg[-1])), radius=[round(float(v), 1) for v in Rr])}


# ————————————————————————— 腰带垂下来的带子 —————————————————————————

def _ear_clip(poly):
    """简单多边形（逆时针或顺时针都行）切成三角形，返回顶点序号的三元组。"""
    P = np.asarray(poly, float)
    n = len(P)
    area = 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])
    idx = list(range(n)) if area > 0 else list(range(n))[::-1]
    cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    out = []
    guard = 0
    while len(idx) > 3 and guard < 10000:
        guard += 1
        m = len(idx)
        best = None
        for k in range(m):
            i, j, l = idx[k - 1], idx[k], idx[(k + 1) % m]
            if cross(P[i], P[j], P[l]) <= 1e-9:
                continue
            if any(cross(P[i], P[j], P[q]) > 1e-9 and cross(P[j], P[l], P[q]) > 1e-9 and cross(P[l], P[i], P[q]) > 1e-9 for q in idx if q not in (i, j, l)):
                continue
            # 挑最“胖”的那只耳朵切，出来的三角形不那么细长
            e = sorted([np.hypot(*(P[i] - P[j])), np.hypot(*(P[j] - P[l])), np.hypot(*(P[l] - P[i]))])
            score = cross(P[i], P[j], P[l]) / (e[2] ** 2)
            if best is None or score > best[0]:
                best = (score, k)
        if best is None:
            break
        k = best[1]
        out.append((idx[k - 1], idx[k], idx[(k + 1) % len(idx)]))
        idx.pop(k)
    out.append(tuple(idx))
    return out


def build_sash(part, sheets, host, name=None, below=None):
    """腰带打结垂下来的两条带子：正面图上那一块红色的轮廓，简化成十来个点的多边形，做成一块有厚度的板（正面、背面、一圈侧壁，封闭），
    挂在上衣正面外面一点；下摆以下顺着往下垂。位置的算法和第五版一样（左右按上衣正面的宽度对到背面图的宽度上，前后贴着上衣的正面）。
    part: name, poly（正面图上的范围）, red（只取偏红的像素）, gap（离衣服表面多远）, thick（板多厚）, tol（轮廓简化的容差）,
    cut（这块范围里被别的东西压着、不能取色的地方）, not_red（偏红的像素不取色：红比绿、蓝高出多少算偏红）,
    hang（下摆以下不直接贴回裤子，斜着往后收：每往下 1 个像素往后收多少；见下面用到的地方）。"""
    from headlib import poly_mask
    from views import Profile, warp
    from lowpoly import _knots
    front, back, side = sheets['front'], sheets['back'], sheets['side']
    px = back.px
    hn = host['name']
    fn, bn, sn = host.get('front', hn), host.get('back', hn), host.get('side', hn.rstrip('RL'))
    Ab, As = back.joint(host['ax'][0]), side.joint(host['ax'][0])
    down = np.array([0.0, 100.0])
    pb = Profile('back', back.shape[bn], Ab, Ab + down, host.get('smooth', 2.0))
    ps = Profile('side', side.shape[sn], As, As + down, host.get('smooth', 2.0))
    Af, Bf = front.axis[fn]
    pf = Profile('front', front.shape[fn], Af, Bf, host.get('smooth', 2.0))
    kb, ks, kf = _knots(pb, host.get('kb'), [0.0]), _knots(ps, host.get('ks'), [0.0]), _knots(pf, host.get('kf'), [0.0])
    f_sign = -1.0 if pf.a[1] < 0 else 1.0
    art = front.art
    H, W = art.shape[:2]
    region = poly_mask(part['poly'], (0, 0, W, H))
    if part.get('red'):
        region &= (art[..., 0] > art[..., 1] + 22) & (art[..., 0] > art[..., 2] + 22)
    region = ndi.binary_fill_holes(ndi.binary_opening(ndi.binary_closing(region, iterations=2), iterations=1))
    lab, n = ndi.label(region)
    if n > 1:
        region = lab == (1 + int(np.argmax(ndi.sum(region, lab, range(1, n + 1)))))
    con = max(measure.find_contours(np.pad(region, 1).astype(float), 0.5), key=len)[:, ::-1] - 0.5      # (x, y)，闭合
    outline = measure.approximate_polygon(con, part.get('tol', 3.0))[:-1]
    # 每个点放到上衣正面外面
    q = outline - pf.A
    s_f, r_f = q @ pf.a, q @ pf.n
    s_in = np.clip(s_f, min(kf), max(kf))                 # 下摆以下：左右位置、前后位置都照下摆那一圈的算
    flo, fhi = pf.at(s_in)
    xn = np.clip((r_f - (flo + fhi) / 2) / np.maximum((fhi - flo) / 2, 1.0), -1.0, 1.0) * f_sign
    s_b = warp(s_f, kf, kb)
    s_bin = np.clip(s_b, min(kb), max(kb))
    blo, bhi = pb.at(s_bin)
    slo, shi = ps.at(warp(s_bin, kb, ks))
    x_lat = (blo + bhi) / 2 + xn * (bhi - blo) / 2
    from lowpoly import front_true
    ft = front_true(host.get('front_true'), pf)
    if ft:      # 上衣正面的贴图是按“身子正面的中线”取的（见 lowpoly.front_true）：带子也按同一个办法放，才压在贴图上腰带的结上
        x_lat = f_sign * (r_f - ft[0](s_in)) / ft[1](s_in)
        xn = np.clip(x_lat / np.maximum((bhi - blo) / 2, 1.0), -1.0, 1.0)
    # 前后：这一高度上，带子这一段宽度里上衣正面最鼓的地方再往外 gap（整块板只顺着上下弯，不会有哪一处陷进衣服里）
    nn = host.get('n', 2.4)
    span = np.linspace(xn.min(), xn.max(), 9)
    bulge = np.clip(1 - np.abs(span) ** nn, 0, 1).max() ** (1 / nn)
    z = (slo + shi) / 2 + (shi - slo) / 2 * bulge + part.get('gap', 4.0)
    # 下摆以下：垂在裤子前面。below 是站直时裤子（胯、大腿）在上衣那根骨头坐标里的三角形（像素）；
    # 每个点从正前方往后看，碰到裤子的地方再往外 gap；看不到裤子的（两腿之间）照旁边的算。不许比下摆那一圈更靠前。
    if below is not None:
        import headmesh
        low = s_b > max(kb) + 2.0
        if low.any():
            O = np.stack([np.full(low.sum(), 600.0), -s_b[low], x_lat[low]], axis=1)
            t, _, _, _ = headmesh.hits(O, np.broadcast_to(np.array([-1.0, 0.0, 0.0]), O.shape).copy(), below, nearest=True)
            hit = t > 0
            zl = np.where(hit, 600.0 - t + part.get('gap', 4.0), np.nan)
            if hit.any():
                zl = np.where(hit, zl, np.nanmax(zl))
                if part.get('hang'):
                    # 下摆往外撇得多的衣服：带子不直接贴回裤子（那样要从下摆里面穿过去），从下摆的边上斜着往后收，
                    # 每往下 1 个像素往后收 hang 个像素，收到贴着裤子为止——从侧面看是搭在下摆上再垂到腿前，不是悬在身前的一块板
                    lean = z[low] - float(part['hang']) * (s_b[low] - max(kb))
                    z[low] = np.minimum(z[low], np.maximum(zl, lean))
                else:
                    z[low] = np.minimum(z[low], zl)
    th = part.get('thick', 4.0)
    Fv = np.stack([z + th, -s_b, x_lat], axis=1)
    Bv = np.stack([z, -s_b, x_lat], axis=1)
    tri = _ear_clip(np.stack([x_lat, -s_b], axis=1))
    tris, uvs, shade = [], [], []
    for i, j, l in tri:
        tris.append([Fv[i], Fv[j], Fv[l]]); uvs.append([outline[i], outline[j], outline[l]]); shade.append(1.0)
        tris.append([Bv[i], Bv[l], Bv[j]]); uvs.append([outline[i], outline[l], outline[j]]); shade.append(part.get('back_shade', 0.7))
    m = len(outline)
    cen = outline.mean(axis=0)
    inner = cen + (outline - cen) * 0.9                    # 侧壁取轮廓里面一点的颜色
    for i in range(m):
        j = (i + 1) % m
        tris += [[Fv[i], Bv[i], Bv[j]], [Fv[i], Bv[j], Fv[j]]]
        uvs += [[inner[i], inner[i], inner[j]], [inner[i], inner[j], inner[j]]]
        shade += [part.get('edge_shade', 0.8)] * 2
    tris, uvs, shade = np.array(tris, float), np.array(uvs, float), np.array(shade)
    mid = (Fv.mean(axis=0) + Bv.mean(axis=0)) / 2
    a, b, c = tris[:, 0] - mid, tris[:, 1] - mid, tris[:, 2] - mid
    if np.einsum('ij,ij->i', a, np.cross(b, c)).sum() < 0:
        tris, uvs = tris[:, ::-1].copy(), uvs[:, ::-1].copy()
    nm = name or part['name']
    check_closed(tris / px, nm)
    # 取色：这块范围里被别的东西压着的地方（cut：握在前面的手、枪杆）和两边压进来的衣服（not_red：偏红的像素）不取，拿旁边的颜色补
    valid = ndi.binary_erosion(region, iterations=1)
    for poly in part.get('cut', []):
        valid &= ~ndi.binary_dilation(poly_mask(poly, (0, 0, W, H)), iterations=3)
    if part.get('not_red'):        # 数值：红比绿、蓝各高出多少算“偏红”（坎肩在阴影里的边只偏十几，带子自己的灰偏不到十）
        k = float(part['not_red'])
        valid &= ~ndi.binary_dilation((art[..., 0] > art[..., 1] + k) & (art[..., 0] > art[..., 2] + k), iterations=1)
    tile, (x0, y0) = _crop(art, valid, cover=uvs.reshape(-1, 2))
    uvs -= [x0, y0]
    return {'name': nm, 'bone': host['bone'], 'tris': tris / px, 'uv': uvs, 'tile': np.zeros(len(tris), int), 'tiles': [tile], 'shade': shade,
            'space': 'bone', 'info': dict(tris=len(tris), outline=m)}


# ————————————————————————— 剑 —————————————————————————

def _prism(x0, x1, r, sides, turn, light, lit, dark, cap=None):
    """沿兵器的轴（x）的一根棱柱，两头封口。坐标是兵器自己的（米）。返回 (三角形, 每个顶点的颜色)。"""
    import weapon
    ang = turn + np.arange(sides) * 2 * math.pi / sides
    ring = lambda x: np.stack([np.full(sides, x), r * np.cos(ang), r * np.sin(ang)], axis=1)
    A, B = ring(x0), ring(x1)
    tris, cols = [], []

    def add(t, a, b):
        t = np.array(t)
        tris.append(t)
        cols.append(weapon._shade(t, light, a, b))

    for k in range(sides):
        j = (k + 1) % sides
        add([A[k], A[j], B[j]], lit, dark)
        add([A[k], B[j], B[k]], lit, dark)
    c0, c1 = (cap if cap is not None else (dark, lit))
    for k in range(1, sides - 1):
        add([A[0], A[k + 1], A[k]], c0, c0 * 0.9)
        add([B[0], B[k], B[k + 1]], c1, c1 * 0.9)
    tris, cols = np.array(tris), np.array(cols)
    a, b, c = tris[:, 0], tris[:, 1], tris[:, 2]
    mid = np.array([(x0 + x1) / 2, 0, 0])
    if np.einsum('ij,ij->i', a - mid, np.cross(b - mid, c - mid)).sum() < 0:
        tris, cols = tris[:, ::-1].copy(), cols[:, ::-1].copy()
    return tris, cols


def clean_sword(spec, W, art, mask):
    """剑重新搭一遍（第四版的剑身是一片浮雕、剑柄几段棱柱不封口，查出来一百多条开口的边、几百个面绕向不对）。
    尺寸、颜色的取法不变（specs_body.py 的 arms：rods 是剑首、剑柄、护手三段棱柱；剑身的轮廓、贴图取自正面图），握的位置、斜多少也不变。
      · 三段棱柱两头都封上；
      · 剑身：菱形截面（两条刃、中间一道脊），从护手里面起，到刃开始收的地方一圈，再收到剑尖——14 个面。"""
    import weapon
    from headlib import poly_mask
    ws = W['space']
    px, c = ws.px, ws.c
    L = ws.light()
    T, C = [], []
    for rod in spec.get('rods', []):
        lit = weapon._tone(art, rod['lit']) if 'lit' in rod else np.asarray(rod['color'], float)
        dark = weapon._tone(art, rod['dark']) if 'dark' in rod else lit * rod.get('shade', 0.72)
        cap = weapon._tone(art, rod['cap']) if 'cap' in rod else None
        t, col = _prism(rod['s'][0] / c / px, rod['s'][1] / c / px, rod['r'][0] / px, rod.get('sides', 6), math.radians(rod.get('turn', 0.0)), L, lit, dark,
                        None if cap is None else (cap * 0.85, cap))
        check_closed(t, 'sword rod')
        T.append(t); C.append(col)
    blade = next(p for p in spec['pieces'] if p['name'] == 'blade')
    poly = np.asarray(blade['poly'], float)
    sr = lambda p: np.array([(np.asarray(p, float) - ws.o) @ ws.a, (np.asarray(p, float) - ws.o) @ ws.n])
    S = np.array([sr(p) for p in poly])
    tip = int(S[:, 0].argmax())
    top, bot = S[:tip + 1], S[tip:][::-1]                  # 两条刃：各自从根到尖
    guard = max((r['s'] for r in spec['rods']), key=lambda s: s[1])
    s_base = (guard[0] + guard[1]) / 2                      # 剑身从护手中间起
    th = blade.get('thick', 5.0)

    def P(s, r, y=0.0):
        return np.array([s / c, y, r]) / px

    def uv(s, r):
        return ws.o + ws.a * s + ws.n * r

    # 刃开始往剑尖收的地方：两条刃各自倒数第二个点
    (st, rt), (sb, rb) = top[-2], bot[-2]
    r0t, r0b = top[0][1], bot[0][1]
    sm, rm0, rm1 = (st + sb) / 2, (r0t + r0b) / 2, (rt + rb) / 2
    v = dict(Bt=(s_base, r0t, 0), Bb=(s_base, r0b, 0), Bf=(s_base, rm0, th / 2), Bk=(s_base, rm0, -th / 2),
             St=(st, rt, 0), Sb=(sb, rb, 0), Sf=(sm, rm1, th / 2), Sk=(sm, rm1, -th / 2), Tp=(S[tip][0], S[tip][1], 0))
    faces = [('Bt', 'St', 'Sf'), ('Bt', 'Sf', 'Bf'), ('Bf', 'Sf', 'Sb'), ('Bf', 'Sb', 'Bb'), ('Bb', 'Sb', 'Sk'), ('Bb', 'Sk', 'Bk'), ('Bk', 'Sk', 'St'), ('Bk', 'St', 'Bt'),
             ('St', 'Tp', 'Sf'), ('Sf', 'Tp', 'Sb'), ('Sb', 'Tp', 'Sk'), ('Sk', 'Tp', 'St'), ('Bt', 'Bf', 'Bb'), ('Bt', 'Bb', 'Bk')]
    bt = np.array([[P(v[k][0], v[k][1], v[k][2]) for k in f] for f in faces])
    bu = np.array([[uv(v[k][0], v[k][1]) for k in f] for f in faces])
    mid = bt.reshape(-1, 3).mean(axis=0)
    a, b, c_ = bt[:, 0] - mid, bt[:, 1] - mid, bt[:, 2] - mid
    if np.einsum('ij,ij->i', a, np.cross(b, c_)).sum() < 0:
        bt, bu = bt[:, ::-1].copy(), bu[:, ::-1].copy()
    check_closed(bt, 'sword blade')
    H, Wd = mask.shape
    valid = poly_mask(blade['poly'], (0, 0, Wd, H))
    for h in blade.get('hide', []):
        valid &= ~poly_mask(h, (0, 0, Wd, H))
    tile, (x0, y0) = _crop(art, ndi.binary_erosion(valid, iterations=1), cover=bu.reshape(-1, 2))
    bu -= [x0, y0]
    out = dict(W, reliefs=[dict(name='blade', tris=bt, uv=bu, tiles=[tile])], tris=np.vstack(T), cols=np.vstack(C))
    out['clean'] = dict(rods=sum(len(t) for t in T), blade=len(bt))
    return out


def _orient(tris, *attrs):
    """把一个封闭网格的面绕向理顺（相邻的面绕向一致、整体朝外）。attrs：跟着一起翻的每个顶点的属性（贴图坐标、颜色）。
    第四版的枪头、弓臂是一段一段各自判断朝向的，两头的封口没有判断——单面画的时候封口是看不见的。"""
    key = np.round(tris.reshape(-1, 3) * 430.0 * 64).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    Wd = inv.reshape(-1, 3)
    edges = {}
    for f, (a, b, c) in enumerate(Wd):
        for u, v in ((a, b), (b, c), (c, a)):
            edges.setdefault((min(u, v), max(u, v)), []).append((f, u < v))
    flip = np.zeros(len(Wd), bool)
    seen = np.zeros(len(Wd), bool)
    for start in range(len(Wd)):
        if seen[start]:
            continue
        seen[start] = True
        stack = [start]
        while stack:
            f = stack.pop()
            a, b, c = Wd[f]
            for u, v in ((a, b), (b, c), (c, a)):
                for g, fwd in edges[(min(u, v), max(u, v))]:
                    if g == f or seen[g]:
                        continue
                    mine = (u < v) != flip[f]
                    flip[g] = (fwd == mine)          # 邻面在这条边上要反着走；走成同向的就翻过来
                    seen[g] = True
                    stack.append(g)
    out = [np.where(flip[:, None, None], x[:, ::-1], x) for x in (tris,) + attrs]
    t = out[0]
    if np.einsum('ij,ij->i', t[:, 0], np.cross(t[:, 1], t[:, 2])).sum() < 0:
        out = [x[:, ::-1].copy() for x in out]
    return out if attrs else out[0]


def _blade(ws, top, bot, tip, s_base, th):
    """一片两面开刃的刃（剑身、枪头）：菱形截面，从 s_base 起，到刃开始收的地方一圈，再收到尖——14 个面，封闭。
    top / bot：两条刃各自从根到“开始收”的那两个点 (s, r)（正面图上沿兵器的轴、垂直于轴的位置，像素）；tip：尖。返回 (三角形 米, 贴图坐标)。"""
    px, c = ws.px, ws.c
    P = lambda s_, r, y=0.0: np.array([s_ / c, y, r]) / px
    uv = lambda s_, r: ws.o + ws.a * s_ + ws.n * r
    (r0t, (st, rt)), (r0b, (sb, rb)) = top, bot
    sm, rm0, rm1 = (st + sb) / 2, (r0t + r0b) / 2, (rt + rb) / 2
    v = dict(Bt=(s_base, r0t, 0), Bb=(s_base, r0b, 0), Bf=(s_base, rm0, th / 2), Bk=(s_base, rm0, -th / 2),
             St=(st, rt, 0), Sb=(sb, rb, 0), Sf=(sm, rm1, th / 2), Sk=(sm, rm1, -th / 2), Tp=(tip[0], tip[1], 0))
    faces = [('Bt', 'St', 'Sf'), ('Bt', 'Sf', 'Bf'), ('Bf', 'Sf', 'Sb'), ('Bf', 'Sb', 'Bb'), ('Bb', 'Sb', 'Sk'), ('Bb', 'Sk', 'Bk'), ('Bk', 'Sk', 'St'), ('Bk', 'St', 'Bt'),
             ('St', 'Tp', 'Sf'), ('Sf', 'Tp', 'Sb'), ('Sb', 'Tp', 'Sk'), ('Sk', 'Tp', 'St'), ('Bt', 'Bf', 'Bb'), ('Bt', 'Bb', 'Bk')]
    bt = np.array([[P(v[k][0], v[k][1], v[k][2]) for k in f] for f in faces])
    bu = np.array([[uv(v[k][0], v[k][1]) for k in f] for f in faces])
    mid = bt.reshape(-1, 3).mean(axis=0)
    a, b, c_ = bt[:, 0] - mid, bt[:, 1] - mid, bt[:, 2] - mid
    if np.einsum('ij,ij->i', a, np.cross(b, c_)).sum() < 0:
        bt, bu = bt[:, ::-1].copy(), bu[:, ::-1].copy()
    return bt, bu


def clean_spear(spec, W, art, mask):
    """枪重新搭成封闭的（握的位置、斜多少、尺寸和颜色的取法照旧）：
      · 枪杆、枪尾的铁箍：棱柱，两头封口；
      · 枪头下面的箍（socket）：一小段棱柱，粗细、颜色取自正面图上它那一块；
      · 枪头：和剑身一样的菱形截面，贴正面图；
      · 红缨：正面图上那一块的轮廓做成一片有厚度的布（正面、背面、一圈侧壁），单独一件，游戏里挂在枪头下面垂着晃。"""
    import weapon
    from headlib import poly_mask
    from skimage import measure
    ws = W['space']
    px, c = ws.px, ws.c
    L = ws.light()
    H, Wd = mask.shape
    full = (0, 0, Wd, H)
    sr = lambda p: np.array([(np.asarray(p, float) - ws.o) @ ws.a, (np.asarray(p, float) - ws.o) @ ws.n])
    T, C = [], []
    for rod in spec.get('rods', []):
        lit = weapon._tone(art, rod['lit']) if 'lit' in rod else np.asarray(rod['color'], float)
        dark = weapon._tone(art, rod['dark']) if 'dark' in rod else lit * rod.get('shade', 0.72)
        t, col = _prism(rod['s'][0] / c / px, rod['s'][1] / c / px, rod['r'][0] / px, rod.get('sides', 6), math.radians(rod.get('turn', 0.0)), L, lit, dark)
        check_closed(t, 'spear rod')
        T.append(t); C.append(col)
    by = {q['name']: q for q in spec['pieces']}
    # 箍：从它在轴上最靠后的地方到最靠前的地方，粗细取这一块垂直于轴的宽度
    sock = by['socket']
    S = np.array([sr(q) for q in sock['poly']])
    m_ = poly_mask(sock['poly'], full)
    for h in sock.get('hide', []):
        m_ &= ~poly_mask(h, full)
    tone = art[ndi.binary_erosion(m_, iterations=1)]
    lum = tone @ np.array([0.299, 0.587, 0.114])
    lit, dark = tone[lum >= np.median(lum)].mean(axis=0) / 255.0, tone[lum < np.median(lum)].mean(axis=0) / 255.0
    head = by['head']
    Sh = np.array([sr(q) for q in head['poly']])
    s1 = float(Sh[:, 0].min()) + 3.0                         # 箍的前头伸进枪头根里一点
    t, col = _prism(float(S[:, 0].min()) / c / px, s1 / c / px, float(np.abs(S[:, 1]).max()) * 0.86 / px, 6, 0.0, L, lit, dark)
    check_closed(t, 'spear socket')
    T.append(t); C.append(col)
    # 枪头
    tip = int(Sh[:, 0].argmax())
    n = len(Sh)
    order = [(tip + k) % n for k in range(n)]                # 从尖出发绕一圈
    half_a = Sh[order[1:n // 2 + 1]]                          # 尖一侧的一条刃（从尖往根）
    half_b = Sh[order[:n // 2:-1]]                            # 另一条
    wide = lambda e: e[int(np.abs(e[:, 1]).argmax())]         # 这条刃上最宽的那个点：刃从这里开始往尖收
    base = lambda e: e[int(e[:, 0].argmin())]
    a_, b_ = (half_a, half_b) if wide(half_a)[1] > wide(half_b)[1] else (half_b, half_a)
    s_base = float(Sh[:, 0].min())
    bt, bu = _blade(ws, (float(base(a_)[1]), tuple(wide(a_))), (float(base(b_)[1]), tuple(wide(b_))), tuple(Sh[tip]), s_base, head.get('thick', 6.0))
    check_closed(bt, 'spear head')
    tile, (x0, y0) = _crop(art, ndi.binary_erosion(poly_mask(head['poly'], full), iterations=1), cover=bu.reshape(-1, 2))
    bu -= [x0, y0]
    out = dict(W, reliefs=[dict(name='head', tris=bt, uv=bu, tiles=[tile])], tris=np.vstack(T), cols=np.vstack(C))
    # 红缨
    tz = spec['tassel']
    hang = np.asarray(tz['hang'], float)
    hang /= np.linalg.norm(hang)
    nrm = np.array([-hang[1], hang[0]])
    knot = np.asarray(tz['knot'], float)
    region = poly_mask(tz['poly'], full) & mask
    region = ndi.binary_fill_holes(ndi.binary_opening(region, iterations=1))
    lab, k = ndi.label(region)
    if k > 1:
        region = lab == (1 + int(np.argmax(ndi.sum(region, lab, range(1, k + 1)))))
    con = max(measure.find_contours(np.pad(region, 1).astype(float), 0.5), key=len)[:, ::-1] - 0.5
    outline = measure.approximate_polygon(con, tz.get('tol', 2.0))[:-1]
    q = outline - knot
    X, Y = q @ nrm / px, -(q @ hang) / px                    # 红缨自己的坐标：往下垂是 -y，布面朝 ±z……
    th = tz.get('thick', 5.0) / px
    Fv, Bv = np.stack([X, Y, np.full(len(X), th / 2)], axis=1), np.stack([X, Y, np.full(len(X), -th / 2)], axis=1)
    tri = _ear_clip(np.stack([X, Y], axis=1))
    tt, tu = [], []
    for i, j, l in tri:
        tt.append([Fv[i], Fv[j], Fv[l]]); tu.append([outline[i], outline[j], outline[l]])
        tt.append([Bv[i], Bv[l], Bv[j]]); tu.append([outline[i], outline[l], outline[j]])
    m2 = len(outline)
    cen = outline.mean(axis=0)
    inner = cen + (outline - cen) * 0.9
    for i in range(m2):
        j = (i + 1) % m2
        tt += [[Fv[i], Bv[i], Bv[j]], [Fv[i], Bv[j], Fv[j]]]
        tu += [[inner[i], inner[i], inner[j]], [inner[i], inner[j], inner[j]]]
    tt, tu = _orient(np.array(tt, float), np.array(tu, float))
    check_closed(tt, 'spear tassel')
    # ……游戏里红缨的布面要朝 ±x（枪竖着拿的时候冲着人前面，和设计稿一样）：把上面的 x、z 对调
    tt = np.stack([tt[..., 2], tt[..., 1], -tt[..., 0]], axis=-1)
    ttile, (x0, y0) = _crop(art, ndi.binary_erosion(region, iterations=1), cover=tu.reshape(-1, 2))
    tu -= [x0, y0]
    out['tassel'] = dict(name='tassel', tris=tt, uv=tu, tiles=[ttile])
    out['clean'] = dict(rods=sum(len(t) for t in T), head=len(bt), tassel=len(tt))
    return out


def clean_bow(spec, W, art, mask):
    """弓：弓臂本来就是一根两头封口的棱柱，只是封口的面没判断朝向——理顺就行。"""
    t, col = _orient(W['tris'], W['cols'])
    check_closed(t, 'bow')
    return dict(W, tris=t, cols=col, clean=dict(limbs=len(t)))


def build_quiver(q, sheets, torso_v):
    """背上的箭袋：袋身、袋口的箍（都是棱柱）、几支箭（细棱柱 + 十字交叉的两片箭羽），每一样都是封闭的；合成一件，跟着身子。
    尺寸取自背面图（q：见 specs_views.py 里狐狸的 quiver；像素）；颜色平涂，取背面图上各自那一块的颜色，每个面的明暗按朝向算。
    torso_v：背面图上躯干那根骨头的原点在哪一行。坐标：躯干骨头自己的（x 朝前、y 朝上、z 朝角色右手边，米）。"""
    back = sheets['back']
    px, art = back.px, back.art
    cu = back.spec['origin'][0]
    # 颜色：给两个数是背面图上取色的位置，给三个数就是颜色本身（箭羽又细又浅，在图上取不准）
    tone = lambda p_: np.asarray(p_, float) if len(p_) == 3 else art[int(p_[1]) - 2:int(p_[1]) + 3, int(p_[0]) - 2:int(p_[0]) + 3].reshape(-1, 3).mean(axis=0)
    P3 = lambda uv, x: np.array([x, torso_v - uv[1], uv[0] - cu], float)       # 背面图上的点 + 前后位置 → 躯干坐标（像素）
    b0, b1 = P3(q['bottom'], -q['behind'][0]), P3(q['top'], -q['behind'][1])
    e = (b1 - b0) / np.linalg.norm(b1 - b0)
    lat = np.cross([1.0, 0.0, 0.0], e)
    lat /= np.linalg.norm(lat)                 # 横着（背面图的画面里垂直于袋身）
    dep = np.cross(e, lat)                     # 前后
    palette = [tone(q['body_lit']), tone(q['body_dark']), tone(q['rim_tone']), tone(q['shaft_tone']), tone(q['fletch_tone'])]
    T, TI, SH = [], [], []

    def solid(c0, c1, hw, hd, sides, tile, tile_dark=None, turn=0.0):
        """从 c0 到 c1 的一根棱柱（横着半宽 hw、前后半厚 hd），两头封口。"""
        ang = turn + np.arange(sides) * 2 * math.pi / sides
        off = np.cos(ang)[:, None] * hw * lat + np.sin(ang)[:, None] * hd * dep
        A, B = c0 + off, c1 + off
        t = []
        for k in range(sides):
            j = (k + 1) % sides
            t += [[A[k], A[j], B[j]], [A[k], B[j], B[k]]]
        for k in range(1, sides - 1):
            t += [[A[0], A[k + 1], A[k]], [B[0], B[k], B[k + 1]]]
        t = _orient(np.array(t, float) / px)
        check_closed(t, 'quiver')
        n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
        n /= np.linalg.norm(n, axis=1)[:, None] + 1e-12
        T.append(t)
        # 朝后、朝上的面亮，朝前（贴着后背）、朝下的面暗；暗面另用一个颜色的话（袋身）朝两侧的面用它
        SH.append(np.clip(0.86 + 0.14 * n[:, 1] - 0.10 * n[:, 0], 0.7, 1.0))
        TI.append(np.where(np.abs(n @ lat) > 0.7, tile if tile_dark is None else tile_dark, tile))

    r0, r1, rh = q['rim']                      # 箍：离袋口多远开始、半宽、多高
    solid(b0, b1, q['half'], q['depth'], 6, 0, 1, math.pi / 6)
    solid(b1 - e * r0, b1 + e * (rh - r0), r1, q['depth'] + 3.0, 6, 2, None, math.pi / 6)
    fw, fl, f0 = q['fletch']                   # 箭羽：宽、长、从箭尾往回多远是箭羽的末端
    for off_, fan, ln in q['arrows']:          # 每支箭：在袋口横着偏多少、往外散开多少度、露出来多长
        a = math.radians(fan)
        d = e * math.cos(a) + lat * math.sin(a)
        c0 = b1 + lat * off_ - e * 6.0
        c1 = c0 + d * (ln + 6.0)
        solid(c0, c1, 2.6, 2.6, 4, 3)
        f1 = c1 - d * 3.0
        f0_ = f1 - d * fl
        side = np.cross(d, dep)
        side /= np.linalg.norm(side)
        for wv, tv in ((side, dep), (dep, side)):          # 十字交叉的两片
            box = []
            for cc in (f0_, f1):
                box.append([cc + wv * (fw / 2) + tv * 1.2, cc - wv * (fw / 2) + tv * 1.2, cc - wv * (fw / 2) - tv * 1.2, cc + wv * (fw / 2) - tv * 1.2])
            A, B = np.array(box[0]), np.array(box[1])
            t = []
            for k in range(4):
                j = (k + 1) % 4
                t += [[A[k], A[j], B[j]], [A[k], B[j], B[k]]]
            t += [[A[0], A[2], A[1]], [A[0], A[3], A[2]], [B[0], B[1], B[2]], [B[0], B[2], B[3]]]
            t = _orient(np.array(t, float) / px)
            check_closed(t, 'fletching')
            n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
            n /= np.linalg.norm(n, axis=1)[:, None] + 1e-12
            T.append(t); TI.append(np.full(len(t), 4)); SH.append(np.clip(0.9 + 0.1 * n[:, 1] - 0.08 * n[:, 0], 0.75, 1.0))
    tris = np.concatenate(T)
    return {'name': 'quiver', 'bone': 'torso', 'tris': tris, 'uv': np.full((len(tris), 3, 2), 4.0), 'tile': np.concatenate(TI).astype(int),
            'tiles': [np.tile(np.asarray(c, float), (8, 8, 1)) for c in palette], 'shade': np.concatenate(SH), 'space': 'bone',
            'info': dict(tris=len(tris), arrows=len(q['arrows']))}


# ————————————————————————— 握兵器的手 —————————————————————————

def weapon_fist(fist, name, bone, joints, elbow, wrist):
    """握兵器的那只手：把空着的那只拳头镜像过来，摆到“正面图的站姿”下那只手腕上、顺着那时小臂的方向（space='sheet'）。
    游戏里先摆成那个站姿、把它换算到手那根骨头上，以后它就跟着手（手跟着兵器）转——和第五版留用的那只浮雕手是同一个挂法。"""
    p = mirror_part(fist, name, bone)
    a, b = np.asarray(joints[elbow], float), np.asarray(joints[wrist], float)
    R = rest._arc(rest.DOWN, b - a)
    return dict(p, tris=(p['tris'].reshape(-1, 3) @ R.T + b).reshape(-1, 3, 3), space='sheet', rest=p)
