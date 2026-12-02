"""按 headlib 的办法，把一份“头部说明”（特征点坐标等）变成网格、贴图和几张预览。"""
import math
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.interpolate import RBFInterpolator
from scipy.spatial import cKDTree
from skimage import measure
from matplotlib.path import Path
from headlib import Frame, poly_mask, resample, triangulate, raster, view_matrix, refine_mask


def _contour_arc(mask_pad, pad_origin, a, b, hint):
    """人物轮廓线上从 a 到 b、经过 hint 附近的那一段。"""
    soft = ndi.gaussian_filter(mask_pad.astype(float), 0.7)
    best = None
    for c in measure.find_contours(soft, 0.5):
        pts = np.stack([c[:, 1] + pad_origin[0] + 0.5, c[:, 0] + pad_origin[1] + 0.5], axis=1)
        d = np.hypot(*(pts - a).T).min()
        if best is None or d < best[0]:
            best = (d, pts)
    pts = best[1]
    ia = int(np.hypot(*(pts - a).T).argmin())
    ib = int(np.hypot(*(pts - b).T).argmin())
    closed = np.allclose(pts[0], pts[-1])
    arcs = []
    if ia <= ib:
        arcs.append(pts[ia:ib + 1])
        if closed:
            arcs.append(np.vstack([pts[ib:], pts[1:ia + 1]])[::-1])
    else:
        arcs.append(pts[ib:ia + 1][::-1])
        if closed:
            arcs.append(np.vstack([pts[ia:], pts[1:ib + 1]]))
    arcs.sort(key=lambda arc: np.hypot(*(arc - np.asarray(hint)).T).min())
    return arcs[0]


def _densify(poly, tol, maxlen):
    p = measure.approximate_polygon(np.asarray(poly), tol)
    out = [p[0]]
    for q in p[1:]:
        n = max(1, int(math.ceil(np.hypot(*(q - out[-1])) / maxlen)))
        prev = out[-1]
        for k in range(1, n + 1):
            out.append(prev + (q - prev) * k / n)
    return np.asarray(out)


def build_head(spec, art, fg, diff):
    box = spec['box']
    x0, y0, x1, y1 = box
    Wb, Hb = x1 - x0, y1 - y0
    F = Frame(spec['origin'], spec['theta'], spec.get('tilt', 0.0), spec.get('eps', 8.0), spec.get('pitch', 0.0))
    mask = refine_mask(fg, diff, box, spec.get('thr', 5.0))
    for poly in spec.get('mask_add', []):
        mask[y0:y1, x0:x1] |= poly_mask(poly, box)
    for poly in spec.get('mask_cut', []):
        mask[y0:y1, x0:x1] &= ~poly_mask(poly, box)
    cut_near, cut_far = [np.asarray(c, float) for c in (spec['cut_near'], spec['cut_far'])]
    cut = np.vstack([cut_near, cut_far[1:]])
    region = [(x0, y0), (x1, y0), (x1, cut[-1][1])] + [tuple(p) for p in cut[::-1]] + [(x0, cut[0][1])]
    head_mask = mask[y0:y1, x0:x1] & poly_mask(region, box)

    # —— 近侧的轮廓线（从头顶中线到切口左端） ——
    mid = np.asarray(spec['mid'], float)
    pad = 6
    mp = mask[y0 - pad:y1 + pad, x0 - pad:x1 + pad]
    rim = _contour_arc(mp, (x0 - pad, y0 - pad), mid[0], cut_near[0], spec['rim_hint'])
    rim = _densify(rim, 0.3, 2.6)
    mid[0] = rim[0]
    cut_near[0] = rim[-1]
    assert np.allclose(mid[-1], cut_near[-1]), '中线的最后一点要落在切口上'
    midline = resample(mid, 2.5)
    cutn = resample(cut_near, 3.0)

    # —— 深度已知的点 ——
    marks = {}
    for name, (near, far) in spec['pairs'].items():
        marks[name] = (np.asarray(near, float), F.pair_z(near, far))
    for name, (uv, xh) in spec.get('side', {}).items():
        marks[name] = (np.asarray(uv, float), float(F.plane_z(uv) + xh / F.n[2]))
    seg = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(rim, axis=0).T))])
    known = [(0.0, float(F.plane_z(rim[0])))]
    for name in spec['rim']:
        uv, z = marks[name]
        i = int(np.hypot(*(rim - uv).T).argmin())
        known.append((seg[i], z))
    known.sort()
    rim_z = np.interp(seg, [k[0] for k in known], [k[1] for k in known])

    pts = [rim, midline[1:]] + [m[0][None] for m in marks.values()]
    vals = [rim_z, F.plane_z(midline[1:])] + [np.array([m[1]]) for m in marks.values()]
    for uv, z in spec.get('free', []):
        pts.append(np.asarray(uv, float)[None])
        vals.append(np.array([float(z)]))
    front = RBFInterpolator(np.vstack(pts), np.concatenate(vals), kernel='thin_plate_spline', smoothing=spec.get('smooth', 0.5))

    # —— 毛边和耳朵的背面：贴着正面往后退一层（越靠轮廓越薄），颜色用轮廓边上的往里延伸 ——
    tree = cKDTree(rim)
    ear = np.zeros((Hb, Wb))
    for poly in spec.get('ears', []):
        ear = np.maximum(ear, poly_mask(poly, box).astype(float))
    ear = ndi.gaussian_filter(ear, 1.5)

    def sample(grid, uv):
        return ndi.map_coordinates(grid, [uv[:, 1] - y0 - 0.5, uv[:, 0] - x0 - 0.5], order=1, mode='nearest')

    thick, thin = spec.get('thick', 13.0), spec.get('ear_thick', 5.0)

    def back(uv):
        d, _ = tree.query(uv)
        w = sample(ear, uv)
        return front(uv) - ((1 - w) * thick + w * thin) * (1 - np.exp(-d / 7.0))

    extra = np.array([m[0] for m in marks.values()])
    fb = np.vstack([rim, cutn[1:], midline[::-1][1:-1]])
    Pf, Tf = triangulate(fb, spec.get('step', 5.0), extra)
    zf = front(Pf)
    zf[:len(rim)] = rim_z
    k = len(rim) + len(cutn) - 1
    zf[k:k + len(midline) - 2] = F.plane_z(Pf[k:k + len(midline) - 2])
    zf[k - 1] = F.plane_z(Pf[k - 1])
    Pb, Tb = triangulate(fb, spec.get('step', 5.0) * 1.5)
    zb = back(Pb)
    zb[:len(rim)] = rim_z
    Cf, Cb = F.cam(Pf, zf), F.cam(Pb, zb)

    def orient(C, T, sign):
        nz = np.cross(C[T[:, 1]] - C[T[:, 0]], C[T[:, 2]] - C[T[:, 0]])[:, 2]
        T = T.copy()
        flip = (nz * sign) < 0
        T[flip] = T[flip][:, ::-1]
        return T

    Tf, Tb = orient(Cf, Tf, 1), orient(Cb, Tb, -1)
    Mf, Mb = F.mirror(Cf), F.mirror(Cb)

    # —— 贴图：正面一张（原画，边缘往外补），背面一张（轮廓边上的颜色往里延伸），再加一小块纯白（给纯色的面用） ——
    crop = art[y0:y1, x0:x1]
    py, px = min(40, y0), min(40, x0)
    sil = ndi.distance_transform_edt(mask[y0 - py:y1 + 40, x0 - px:x1 + 40])[py:py + Hb, px:px + Wb]
    valid = head_mask & (sil > 1.6)
    idx = ndi.distance_transform_edt(~valid, return_distances=False, return_indices=True)
    tile_f = crop[idx[0], idx[1]]
    band = valid & (sil <= spec.get('band', 5.0))
    idx = ndi.distance_transform_edt(~band, return_distances=False, return_indices=True)
    tile_b = ndi.gaussian_filter(crop[idx[0], idx[1]], (1.0, 1.0, 0)) * spec.get('back_shade', 0.93)
    tile_w = np.full((Hb, 32, 3), 255.0)
    atlas = np.concatenate([tile_f, tile_b, tile_w], axis=1)
    white_uv = np.array([2 * Wb + 16.0, 16.0])

    uv_f = np.stack([Pf[:, 0] - x0, Pf[:, 1] - y0], axis=1)
    uv_m = np.stack([Mf[:, 0] - x0, -Mf[:, 1] - y0], axis=1)
    uv_b = np.stack([Pb[:, 0] - x0 + Wb, Pb[:, 1] - y0], axis=1)
    Tm = Tf[:, ::-1]
    lat = -((Mf - F.o) @ F.n)                       # 远侧每个点离中线多远
    ramp = np.clip((lat - 4.0) / 18.0, 0, 1)
    ramp = ramp * ramp * (3 - 2 * ramp)

    # 画里的远侧比近侧暗多少（远侧在背光面）：拿两边对应的位置比一比
    def texel(uv):
        return np.stack([ndi.map_coordinates(tile_f[..., c], [uv[:, 1] - 0.5, uv[:, 0] - 0.5], order=1, mode='nearest') for c in range(3)], axis=1)
    ok = (lat > 14) & (sample(ndi.binary_erosion(head_mask, iterations=3).astype(float), np.stack([Mf[:, 0], -Mf[:, 1]], axis=1)) > 0.5)
    ok &= np.cross(Mf[Tm][:, 1] - Mf[Tm][:, 0], Mf[Tm][:, 2] - Mf[Tm][:, 0])[:, 2].mean() * 0 == 0
    ratio = np.median(texel(uv_m[ok]) / np.maximum(texel(uv_f[ok]), 1), axis=0) if ok.sum() > 20 else np.ones(3)

    # —— 两套贴法，看的人在哪一侧就用哪一套 ——
    # A：每个点直接取它自己在画里的位置（画里看得见才行）；B：取它的镜像点在画里的位置。
    # 相机和设计稿在同一侧时用 A（近侧是原画，远侧画里看得见的地方也是原画）；绕到另一侧时用 B（整张脸是原画的镜像）。
    # 画里看不见、只能借另一套的地方，按画里“背光面比受光面暗多少”压暗。
    sc = 2.0
    scr = lambda C: np.stack([(C[:, 0] - x0) * sc, (-C[:, 1] - y0) * sc, C[:, 2]], axis=1)
    V = np.vstack([scr(Cf), scr(Mf)])
    T_all = np.vstack([Tf, Tm + len(Cf)])
    _, _, ids = raster(V, T_all, (int(Hb * sc), int(Wb * sc)))
    seen = np.bincount(ids[ids >= 0], minlength=len(T_all))
    far = np.arange(len(Tf), 2 * len(Tf))
    tri = V[T_all[far]]
    e1, e2 = tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]
    area = 0.5 * np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0])
    C3 = Mf[Tm]
    nrm = np.cross(C3[:, 1] - C3[:, 0], C3[:, 2] - C3[:, 0])
    nrm /= np.linalg.norm(nrm, axis=1)[:, None] + 1e-12
    cen = C3.mean(axis=1)
    inside = sample(ndi.binary_erosion(head_mask, iterations=2).astype(float), np.stack([cen[:, 0], -cen[:, 1]], axis=1)) > 0.5
    direct = (nrm[:, 2] > spec.get('facing', 0.12)) & (seen[far] >= 0.55 * area) & inside
    edges = {}
    for t, (i, j, k) in enumerate(Tf):
        for e in ((i, j), (j, k), (k, i)):
            edges.setdefault((min(e), max(e)), []).append(t)
    nb = [[] for _ in Tf]
    for ts in edges.values():
        if len(ts) == 2:
            nb[ts[0]].append(ts[1]); nb[ts[1]].append(ts[0])
    for _ in range(3):  # 相邻三角形投票，去掉零星的小块
        vote = np.array([direct[t] + sum(direct[n] for n in nb[t]) for t in range(len(Tf))])
        direct = vote * 2 > np.array([1 + len(nb[t]) for t in range(len(Tf))])
    ndirect = int(direct.sum())
    one = lambda n: np.ones(n)
    tris = [Cf[Tf], Mf[Tm], Cb[Tb], Mb[Tb[:, ::-1]]]
    uvA = [uv_f[Tf], uv_m[Tm], uv_b[Tb], uv_b[Tb[:, ::-1]]]
    uvB = [uv_m[Tf], uv_f[Tm], uv_b[Tb], uv_b[Tb[:, ::-1]]]
    okA = [one(len(Tf)), direct.astype(float), one(len(Tb)), one(len(Tb))]
    okB = [direct.astype(float), one(len(Tf)), one(len(Tb)), one(len(Tb))]
    rmp = [ramp[Tf], ramp[Tm], np.zeros((len(Tb), 3)), np.zeros((len(Tb), 3))]
    tris, uvA, uvB, okA, okB, rmp = [np.concatenate(x) for x in (tris, uvA, uvB, okA, okB, rmp)]
    cols = np.ones((len(tris), 3, 3))

    pv = spec.get('pivot', (-40.0, -62.0))
    pivot = F.o + F.x * pv[0] + F.y * pv[1]
    head = F.to_head(tris.reshape(-1, 3), pivot).reshape(-1, 3, 3)

    # —— 后脑勺和脖子：原画里没有，按头的大小补一个圆顶，平涂毛色加几道纹 ——
    lum = crop @ np.array([0.3, 0.59, 0.11])
    pal = spec.get('palette') or {}
    fur = np.asarray(pal.get('fur') or np.median(crop[valid & (lum > np.percentile(lum[valid], 62))], axis=0))
    stripe = np.asarray(pal.get('stripe') or np.median(crop[valid & (lum < np.percentile(lum[valid], 9))], axis=0))
    light = np.array([F.x @ [-0.5, 0.6, 0.62], F.y @ [-0.5, 0.6, 0.62], F.n @ [-0.5, 0.6, 0.62]])
    light /= np.linalg.norm(light)
    dspec = dict(spec.get('dome') or {})
    figure = ndi.binary_dilation(mask[y0:y1, x0:x1], iterations=1).astype(float)
    for shrink in (() if spec.get('dome') is False else (1.0, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6)):
        dspec['shrink'] = shrink
        dt, dc = _dome(dspec, pv, fur / 255.0, stripe / 255.0, light)
        P = pivot + dt.reshape(-1, 3) @ np.stack([F.x, F.y, F.n])
        uv = np.stack([P[:, 0], -P[:, 1]], axis=1)
        inbox = (uv[:, 0] > x0 + 1) & (uv[:, 0] < x1 - 1) & (uv[:, 1] > y0 + 1) & (uv[:, 1] < y1 - 1)
        if (sample(figure, uv[inbox]) > 0.5).mean() > 0.992:
            break
    if spec.get('dome') is not False:
        head = np.vstack([head, dt])
        wuv = np.broadcast_to(white_uv, (len(dt), 3, 2))
        uvA, uvB = np.vstack([uvA, wuv]), np.vstack([uvB, wuv])
        okA, okB = np.concatenate([okA, one(len(dt))]), np.concatenate([okB, one(len(dt))])
        rmp = np.vstack([rmp, np.zeros((len(dt), 3))])
        cols = np.vstack([cols, dc])
    else:
        dspec['shrink'] = None

    info = {
        'art_yaw': math.degrees(math.atan2(F.n[2], F.x[2])), 'art_elev': math.degrees(math.asin(F.y[2])),
        'tris': len(head), 'front': len(Tf), 'back': len(Tb), 'direct': ndirect, 'far_ratio': ratio.round(3).tolist(),
        'fur': fur.round().tolist(), 'stripe': stripe.round().tolist(), 'dome_shrink': dspec['shrink'],
        'marks': {k: (v[0].round(1).tolist(), round(v[1], 1)) for k, v in marks.items()},
        'mid_z': F.plane_z(mid).round(1).tolist(),
    }
    return {'tris': head, 'uvA': uvA, 'uvB': uvB, 'okA': okA, 'okB': okB, 'ramp': rmp, 'shade': ratio, 'cols': cols, 'atlas': atlas, 'info': info, 'box': box, 'frame': F, 'mask': head_mask, 'pivot': pivot}


def _dome(d, pv, fur, stripe, light):
    """后脑勺（半个椭球，开口朝前藏在脸后面）和脖子。坐标是头部系、以鼻梁顶为原点的像素，最后挪到以 pivot 为原点。
    条纹：rings 里相邻两圈之间是一条带子，stripes 列出哪几格涂深色（左右对称）。"""
    cx, cy = d.get('center', (-45.0, 5.0))
    rx, ry, rz = (np.asarray(d.get('radii', (52.0, 51.0, 60.0))) * d.get('shrink', 1.0)).tolist()
    phis = np.radians(d.get('rings', [-6, 12, 19, 33, 40, 54, 61, 76]))
    M = d.get('segments', 14)
    dark = set(map(tuple, d.get('stripes', [])))
    amb, sky = d.get('ambient', 0.74), d.get('sky', 0.16)
    tris, cols = [], []

    def add(a, b, c, base):
        t = np.array([a, b, c])
        n = np.cross(t[1] - t[0], t[2] - t[0])
        n /= np.linalg.norm(n) + 1e-12
        sh = amb + sky * (0.5 + 0.5 * n[1]) + (1 - amb - sky) * max(0.0, float(n @ light))
        tris.append(t)
        cols.append(np.tile(base * sh, (3, 1)))

    ring = lambda ph: [np.array([cx - rx * math.sin(ph), cy + ry * math.cos(ph) * math.cos(2 * math.pi * k / M), rz * math.cos(ph) * math.sin(2 * math.pi * k / M)]) for k in range(M)]
    rings = [ring(ph) for ph in phis]
    apex = np.array([cx - rx, cy, 0.0])
    for i in range(len(rings) - 1):
        for k in range(M):
            a, b, c, e = rings[i][k], rings[i][(k + 1) % M], rings[i + 1][(k + 1) % M], rings[i + 1][k]
            base = stripe if (i, k) in dark or (i, M - 1 - k) in dark else fur
            add(a, e, c, base)
            add(a, c, b, base)
    for k in range(M):
        add(rings[-1][k], apex, rings[-1][(k + 1) % M], fur)
    # 脖子：只做后半圈，前面是原画里的喉部
    nk = dict(x=-50.0, top=-18.0, bottom=-94.0, rx=26.0, rz=36.0, shade=0.8)
    nk.update(d.get('neck', {}))
    N = 9
    p = lambda a, y, g=1.0: np.array([nk['x'] + nk['rx'] * g * math.cos(a), y, nk['rz'] * g * math.sin(a)])
    for i in range(N - 1):
        a0, a1 = math.pi * (0.42 + 1.16 * i / (N - 1)), math.pi * (0.42 + 1.16 * (i + 1) / (N - 1))
        add(p(a0, nk['top']), p(a0, nk['bottom'], 1.1), p(a1, nk['bottom'], 1.1), fur * nk['shade'])
        add(p(a0, nk['top']), p(a1, nk['bottom'], 1.1), p(a1, nk['top']), fur * nk['shade'])
    tris = np.array(tris) - np.array([pv[0], pv[1], 0.0])
    return tris, np.array(cols)


def shade_view(res, V, T, size, side):
    """和游戏里的着色一致：side 是相机方向在头部左右轴上的分量（和设计稿同侧为正）。"""
    w = np.clip((side + 0.18) / 0.36, 0, 1)
    w = w * w * (3 - 2 * w)
    sh = 1 - res['ramp'].mean(axis=1)[:, None] * (1 - res['shade'][None])
    c0 = res['cols'][:, 0]
    okA, okB = res['okA'][:, None] > 0.5, res['okB'][:, None] > 0.5
    uA = np.where(okA[:, :, None], res['uvA'], res['uvB'])
    uB = np.where(okB[:, :, None], res['uvB'], res['uvA'])
    imgA, zb, ids = raster(V, T, size, UV=uA, tex=res['atlas'], tint=c0 * np.where(okA, 1.0, sh))
    if w >= 0.999:
        return imgA, ids
    imgB, _, _ = raster(V, T, size, UV=uB, tex=res['atlas'], tint=c0 * np.where(okB, 1.0, sh))
    return imgA * w + imgB * (1 - w), ids


def preview(res, views, scale=2.0, size=(360, 440), bg=(162, 146, 138), clay=False):
    """从几个角度把头画出来（和游戏里一样不打光，只有贴图）。clay=True 时不贴图，只看形状。"""
    T = np.arange(len(res['tris']) * 3).reshape(-1, 3)
    P = res['tris'].reshape(-1, 3)
    c = (P.max(axis=0) + P.min(axis=0)) / 2
    out = []
    for yaw, elev in views:
        R = view_matrix(yaw, elev)
        Q = (P - c) @ R.T
        V = np.stack([Q[:, 0] * scale + size[1] / 2, Q[:, 1] * scale + size[0] / 2, Q[:, 2]], axis=1)
        if clay:
            tri = Q.reshape(-1, 3, 3)
            n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
            n /= np.linalg.norm(n, axis=1)[:, None] + 1e-12
            n[n[:, 2] < 0] *= -1
            l = np.array([-0.45, -0.55, 0.7]); l /= np.linalg.norm(l)
            sh = 70 + 170 * np.clip(n @ l, 0, 1)
            img, zb, ids = raster(V, T, size, flat=np.stack([sh, sh * 0.97, sh * 0.92], axis=1))
        else:
            img, ids = shade_view(res, V, T, size, R[2][2])
        img[ids < 0] = bg
        out.append(Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)))
    return out
