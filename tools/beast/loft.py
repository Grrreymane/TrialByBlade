"""放样：把一个部件沿着它那根骨头一圈一圈搭起来（兽人造型第五版的躯干、裤子、袖子、胳膊、腿）。

第四版只有一张正面图，每个部件是从正面“鼓”出来的一块，前后多厚是估的，从侧面看是瘪的。现在三张图各管一面：
  · 左右多宽：背面图上这个部件的轮廓（沿骨头方向每一截的左右两端）；
  · 前后多厚：侧面图上这个部件的轮廓（每一截的前后两端）；
  · 每一截的横截面是一个“方圆形”（超椭圆 |x/a|^n + |z/b|^n = 1，n 越大越方），正好卡在这四个端点里；
  · 贴图：朝后的那一面贴背面图，朝两侧的贴侧面图（左侧是镜像），朝前的贴正面图。背面图、侧面图是直接投上去的
    （形状就是照它们的轮廓搭的，一个像素不差）；正面图的姿势不一样，按“沿骨头的位置 + 左右方向上的比例”对上去。
    哪一面归哪张图：按那一处的朝向分，更朝前后就归正面 / 背面图，更朝两侧就归侧面图。
  · 三张图画得不一样高的地方（比如腰带），各部件按自己的特征线对齐（knots）。
出来的顶点直接在骨头自己的坐标里（米）：x 朝前、y 朝上（骨头顺着 -y 往下长）、z 朝角色右手边。"""
import math
import numpy as np
from scipy import ndimage as ndi
from views import Profile, warp, fill_tile


def _knots(prof, pts, default):
    if pts is None:
        return np.asarray(default, float)
    return np.array([prof.along(p) for p in pts], float)


def build_loft(part, sheets):
    back, side, front = sheets['back'], sheets['side'], sheets.get('front')
    name = part['name']
    px = back.px
    bn, sn, fn = part.get('back', name), part.get('side', name.rstrip('RL')), part.get('front', name)
    ja, jb = part['ax']

    def axis(sheet):
        A = sheet.joint(ja)
        if jb:
            return A, sheet.joint(jb)
        if part.get('dir'):       # 轴线的方向另外给（拳头：从手腕出发，顺着小臂的方向——手那根骨头就是这么长的）
            d = sheet.joint(part['dir'][1]) - sheet.joint(part['dir'][0])
            return A, A + d / float(np.hypot(*d)) * 100.0
        return A, A + np.array([0.0, 100.0])

    Ab, Bb = axis(back)
    As, Bs = axis(side)
    pb = Profile('back', back.shape[bn], Ab, Bb, part.get('smooth', 2.0))
    ps = Profile('side', side.shape[sn], As, Bs, part.get('smooth', 2.0))
    Lb, Ls = float(np.hypot(*(Bb - Ab))), float(np.hypot(*(Bs - As)))
    limb = jb is not None
    kb = _knots(pb, part.get('kb'), [0.0, Lb] if limb else [0.0])
    ks = _knots(ps, part.get('ks'), [0.0, Ls] if limb else [0.0])
    if part.get('fit_end'):       # 特征线取“关节那里”和“这块形状的尽头”（拳头：两张图上画得不一样长，从手腕到指节各自对上）
        kb, ks = np.array([0.0, float(pb.s1)]), np.array([0.0, float(ps.s1)])
    use_front = front is not None and fn and part.get('face_front', 'F') == 'F'
    if use_front:
        if part.get('fax'):
            front.set_axis(fn, *part['fax'])
        Af, Bf = front.axis[fn]
        pf = Profile('front', front.shape[fn], Af, Bf, part.get('smooth', 2.0))
        kf = _knots(pf, part.get('kf'), [0.0, float(np.hypot(*(Bf - Af)))] if limb else [0.0])
        assert len(kf) == len(kb), name + ': 正面图和背面图的特征线要一样多'
        # 左右的正负是按“轴线从上往下”定的。第四版里躯干的轴线是从胯往上量的（倒着的），这时左右要反过来，不然正面的贴图就是镜像的
        # （领口、斜挎的带子会反到另一边去）。front_flip 是另一回事：借用另一侧那条胳膊的贴图。
        f_sign = (-1.0 if (not limb and pf.a[1] < 0) else 1.0) * (-1.0 if part.get('front_flip') else 1.0)
    assert len(ks) == len(kb), name + ': 侧面图和背面图的特征线要一样多'

    # —— 一圈一圈 ——
    # 高度（沿骨头的位置）以哪张图为准：身体以背面图为准；后脑勺以侧面图为准（脸是照侧面图校过的）
    by_side = part.get('master') == 'side'
    pm, Lm = (ps, Ls) if by_side else (pb, Lb)
    lo, hi = part.get('range', (None, None))
    if 'since' in part:
        lo = part['since']
    if 'upto' in part:
        hi = Lm + part['upto']
    s_from = pm.s0 + 1.0 if lo is None else max(pm.s0 + 1.0, lo)
    s_to = pm.s1 - 1.0 if hi is None else min(pm.s1 - 1.0, hi)
    # 两头再往外接一截（脖子：后脑勺下面藏在领子里的那一段，画里看不见）：横截面照最后一圈的，可以收小一点
    ext0, ext1 = part.get('extend', (0.0, 0.0))
    edge0, edge1 = s_from, s_to
    s_from, s_to = s_from - ext0, s_to + ext1
    step = part.get('step', 6.0)
    nr = max(2, int(round((s_to - s_from) / step)) + 1)
    sm = np.linspace(s_from, s_to, nr)
    sb, ss = (warp(sm, ks, kb), sm) if by_side else (sm, warp(sm, kb, ks))
    blo, bhi = pb.at(sb)
    slo, shi = ps.at(ss)
    kx = part.get('kx', 1.0)           # 左右方向整体放大多少（后脑勺：背面图上的头比正面图立起来的窄一点）
    cx, hx = (blo + bhi) / 2, np.maximum((bhi - blo) / 2, 1.5)
    cz, hz = (slo + shi) / 2, np.maximum((shi - slo) / 2, 1.5)
    if ext0 or ext1:
        t0, t1 = part.get('extend_to', (1.0, 1.0))
        for ext, edge, to, out_ in ((ext0, edge0, t0, sm < edge0), (ext1, edge1, t1, sm > edge1)):
            if ext:
                i = int(np.argmin(np.abs(sm - edge)))
                w = np.clip(np.abs(sm - edge) / ext, 0, 1)
                k = 1 + (to - 1) * w
                cx[out_], cz[out_] = cx[i], cz[i]
                hx[out_], hz[out_] = hx[i] * k[out_], hz[i] * k[out_]
    n = part.get('n', 2.4)
    m = part.get('seg', 3)
    e = 2.0 / n
    tc = np.arctan((hz / (hx * kx)) ** (1.0 / (2.0 - e)))       # 朝向正好在“前后”和“两侧”中间的那一点
    faces = {'right': (-tc, tc), 'front': (tc, math.pi - tc), 'left': (math.pi - tc, math.pi + tc), 'back': (math.pi + tc, 2 * math.pi - tc)}
    tiles_of = {'front': 0, 'back': 1, 'right': 2, 'left': 2}
    if use_front:
        sf = warp(sb, kb, kf)
        flo, fhi = pf.at(sf)
        cf, hf = (flo + fhi) / 2, (fhi - flo) / 2

    P, UV, ring = {}, {}, []
    for f, (ta, tb) in faces.items():
        th = ta[:, None] + (tb - ta)[:, None] * np.linspace(0, 1, m + 1)[None]          # (圈, 点)
        c, s_ = np.cos(th), np.sin(th)
        x = cx[:, None] + hx[:, None] * np.sign(c) * np.abs(c) ** e
        z = cz[:, None] + hz[:, None] * np.sign(s_) * np.abs(s_) ** e
        P[f] = np.stack([z, -np.broadcast_to(sm[:, None], x.shape), x * kx], axis=-1) / px
        if f == 'back':
            UV[f] = pb.pixel(np.broadcast_to(sb[:, None], x.shape), x)
        elif f == 'front' and use_front:
            UV[f] = pf.pixel(np.broadcast_to(sf[:, None], x.shape), cf[:, None] + f_sign * (x - cx[:, None]) / hx[:, None] * hf[:, None])
        elif f == 'front':     # 正面图上看不到这个部件（或者缩得太厉害）：把背面图镜像过来用
            UV[f] = pb.pixel(np.broadcast_to(sb[:, None], x.shape), 2 * cx[:, None] - x)
        else:
            UV[f] = ps.pixel(np.broadcast_to(ss[:, None], z.shape), z)
    if not use_front:
        tiles_of['front'] = 1
    tris, uvs, tix, shade = [], [], [], []
    for f in faces:
        p, u = P[f], UV[f]
        a, b, c, d = p[:-1, :-1], p[:-1, 1:], p[1:, 1:], p[1:, :-1]
        ua, ub, uc, ud = u[:-1, :-1], u[:-1, 1:], u[1:, 1:], u[1:, :-1]
        # 往下一圈、角度增加：a→d 是 -y，a→b 是逆时针（从上往下看 x 前 z 右）……朝外的绕向统一在最后按法向校正
        tris += [np.stack([a, b, c], axis=-2).reshape(-1, 3, 3), np.stack([a, c, d], axis=-2).reshape(-1, 3, 3)]
        uvs += [np.stack([ua, ub, uc], axis=-2).reshape(-1, 3, 2), np.stack([ua, uc, ud], axis=-2).reshape(-1, 3, 2)]
        k = (nr - 1) * m
        tix += [np.full(2 * k, tiles_of[f])]
        shade += [np.ones(2 * k)]
    # 封口：两头各一个扇面，平涂（颜色取侧面图上那一截中间的一点，压暗——袖口、裤脚里面是暗的）
    caps = part.get('caps', (True, True))
    cap_shade = part.get('cap_shade', (0.6, 0.6))
    order = ['right', 'front', 'left', 'back']
    for end, i in ((0, 0), (1, nr - 1)):
        if not caps[end]:
            continue
        loop = np.concatenate([P[f][i, :-1] for f in order])
        cen = np.array([cz[i], -sm[i], cx[i] * kx]) / px
        nxt = np.roll(loop, -1, axis=0)
        tris.append(np.stack([np.broadcast_to(cen, loop.shape), loop, nxt], axis=1))
        at = ps.pixel(np.array([ss[i] + (3.0 if end == 0 else -3.0)]), np.array([cz[i]]))[0]
        uvs.append(np.broadcast_to(at, (len(loop), 3, 2)).copy())
        tix.append(np.full(len(loop), 2))
        shade.append(np.full(len(loop), cap_shade[end]))
    tris, uvs, tix, shade = np.concatenate(tris), np.concatenate(uvs), np.concatenate(tix), np.concatenate(shade)
    # 绕向：法向朝外（离开这一截的中心）
    nrm = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
    cen3 = tris.mean(axis=1)
    k = np.clip(np.searchsorted(sm, -cen3[:, 1] * px), 0, nr - 1)
    out = cen3 - np.stack([cz[k], -sm[k] + 0 * cz[k], cx[k] * kx], axis=1) / px
    capn = np.zeros(len(tris), bool)
    ncap = len(tris) - 8 * (nr - 1) * m
    if ncap:
        capn[-ncap:] = True
        mid = (sm[0] + sm[-1]) / 2
        out[capn] = np.stack([0 * cen3[capn, 0], np.sign(-cen3[capn, 1] * px - mid) * -1.0, 0 * cen3[capn, 0]], axis=1)
    flip = np.einsum('ij,ij->i', nrm, out) < 0
    tris[flip] = tris[flip][:, ::-1]
    uvs[flip] = uvs[flip][:, ::-1]

    # —— 小图：每张图上裁出这个部件的那一块，被挡住的地方用自己的颜色补 ——
    tiles = [None, None, None]
    origin = [None, None, None]
    srcs = [(front, fn, pf.a if use_front else None), (back, bn, pb.a), (side, sn, ps.a)]
    for t in (1, 2, 0):          # 正面那张放最后：它被挡住的地方要借背面那张
        sheet, key, a = srcs[t]
        sel = tix == t
        if not sel.any():
            tiles[t] = np.full((4, 4, 3), 128.0)
            continue
        u = uvs[sel].reshape(-1, 2)
        H, W = sheet.art.shape[:2]
        x0, y0 = max(int(math.floor(u[:, 0].min())) - 3, 0), max(int(math.floor(u[:, 1].min())) - 3, 0)
        x1, y1 = min(int(math.ceil(u[:, 0].max())) + 4, W), min(int(math.ceil(u[:, 1].max())) + 4, H)
        crop = sheet.art[y0:y1, x0:x1]
        valid = ndi.binary_erosion(sheet.source[key][y0:y1, x0:x1], iterations=part.get('erode', 2))
        origin[t] = (x0, y0)
        if t == 0 and tiles[1].shape[0] > 8 and part.get('borrow', True):
            # 正面图上被手、兵器、别的部件挡住的地方：不拿旁边的颜色横着抹（会抹出一道道的），而是借背面图上同一个位置的颜色
            # （同样高度、同样左右位置；衣服前后是一个颜色）。两张图的明暗不一样，按两边都看得见的地方的比例调一下。
            gy, gx = np.mgrid[y0:y1, x0:x1]
            q = np.stack([gx + 0.5, gy + 0.5], axis=-1) - pf.A
            s_f, r_f = q @ pf.a, q @ pf.n
            flo_, fhi_ = pf.at(s_f)
            xn = np.clip((r_f - (flo_ + fhi_) / 2) / np.maximum((fhi_ - flo_) / 2, 1.0), -1.0, 1.0) * f_sign
            s_b = np.clip(warp(s_f, kf, kb), sb.min(), sb.max())
            blo_, bhi_ = pb.at(s_b)
            pix = pb.pixel(s_b, (blo_ + bhi_) / 2 + xn * (bhi_ - blo_) / 2 * 0.78)      # 0.78：背面那张小图只取了中间那一段
            bx0, by0 = origin[1]
            fall = np.stack([ndi.map_coordinates(tiles[1][..., c], [pix[..., 1] - by0 - 0.5, pix[..., 0] - bx0 - 0.5], order=1, mode='nearest')
                             for c in range(3)], axis=-1)
            if valid.sum() > 50:
                gain = np.clip(np.median(crop[valid], axis=0) / np.maximum(np.median(fall[valid], axis=0), 1.0), 0.75, 1.33)
                fall = fall * gain
            tiles[t] = np.where(valid[..., None], crop, fall)
            keep = ndi.binary_dilation(valid, iterations=2) & ~valid      # 交界处抹一下，不留硬边
            soft = ndi.gaussian_filter(tiles[t], (1.2, 1.2, 0))
            tiles[t][keep] = soft[keep]
        else:
            tiles[t] = fill_tile(crop, valid, a)
        uvs[sel] -= [x0, y0]
    return {'name': name, 'bone': part['bone'], 'tris': tris, 'uv': uvs, 'tile': tix, 'tiles': tiles, 'shade': shade, 'space': 'bone',
            'info': dict(rings=nr, s=(round(float(sm[0]), 1), round(float(sm[-1]), 1)), wide=round(float((2 * hx * kx).max()), 1), deep=round(float((2 * hz).max()), 1))}


def build_ball(part, sheets):
    """关节里垫的一个球（椭球）：胳膊腿弯起来时，上下两截之间会张开一道口子，用它堵上。平涂一个颜色（取自某张图上的一点）。
    part: name, bone, r=(前后, 上下, 左右) 半径（像素）, at=(前, 上, 右) 相对骨头原点的偏移（像素）, color=(哪张图, (u, v))。"""
    px = sheets['back'].px
    rx, ry, rz = part['r']
    cx, cy, cz = part.get('at', (0.0, 0.0, 0.0))
    M, N = part.get('seg', 10), part.get('rings', 6)
    lat = np.linspace(-math.pi / 2, math.pi / 2, N + 1)
    lon = np.linspace(0, 2 * math.pi, M + 1)
    P = np.stack([np.stack([cx + rx * math.cos(a) * np.cos(lon), np.full(M + 1, cy + ry * math.sin(a)), cz + rz * math.cos(a) * np.sin(lon)], axis=1) for a in lat]) / px
    a, b, c, d = P[:-1, :-1], P[:-1, 1:], P[1:, 1:], P[1:, :-1]
    tris = np.concatenate([np.stack([a, c, b], axis=-2).reshape(-1, 3, 3), np.stack([a, d, c], axis=-2).reshape(-1, 3, 3)])
    area = np.linalg.norm(np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0]), axis=1)
    tris = tris[area > 1e-10]
    nrm = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
    out = tris.mean(axis=1) - np.array([cx, cy, cz]) / px
    flip = np.einsum('ij,ij->i', nrm, out) < 0
    tris[flip] = tris[flip][:, ::-1]
    which, (u, v) = part['color']
    art = sheets[which].art
    col = np.median(art[int(v) - 3:int(v) + 4, int(u) - 3:int(u) + 4].reshape(-1, 3), axis=0)
    tile = np.broadcast_to(col, (6, 6, 3)).copy()
    return {'name': part['name'], 'bone': part['bone'], 'tris': tris, 'uv': np.full((len(tris), 3, 2), 3.0), 'tile': np.zeros(len(tris), int),
            'tiles': [tile], 'shade': np.full(len(tris), part.get('shade', 0.92)), 'space': 'bone'}


def mirror_part(p, name, bone):
    """左右镜像出另一侧的部件（贴图坐标不变，所以贴图也是镜像的）。"""
    t = p['tris'].copy()
    t[..., 2] *= -1
    return dict(p, name=name, bone=bone, tris=t[:, ::-1], uv=p['uv'][:, ::-1])


def build_flap(part, sheets, host):
    """挂在衣服前面的一片布（老虎腰带垂下来的两条带子）：形状和颜色取自正面图，贴在 host（上衣那个放样部件的说明）的正面外面一点，
    下摆以下的部分顺着往下垂。part: name, poly（正面图上的范围）, red=True（只取偏红的像素，把带子从衣服、裤子里分出来）, gap（离衣服表面多远，像素）。"""
    import body as body_mod
    from headlib import poly_mask, triangulate
    front, back, side = sheets['front'], sheets['back'], sheets['side']
    px = back.px
    name, hn = part['name'], host['name']
    fn, bn, sn = host.get('front', hn), host.get('back', hn), host.get('side', hn.rstrip('RL'))
    ja, jb = host['ax']
    assert jb is None, '只做了竖着量的部件（上衣）'
    Ab, As = back.joint(ja), side.joint(ja)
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
    region = ndi.binary_opening(ndi.binary_closing(region, iterations=2), iterations=1)
    lab, n = ndi.label(region)
    if n > 1:
        region = lab == (1 + int(np.argmax(ndi.sum(region, lab, range(1, n + 1)))))
    ys, xs = np.nonzero(region)
    x0, y0, x1, y1 = xs.min() - 4, ys.min() - 4, xs.max() + 5, ys.max() + 5
    rim = body_mod._contour(region[y0:y1, x0:x1], (x0, y0))
    P, T = triangulate(rim, part.get('step', 9.0))
    q = P - pf.A
    s_f, r_f = q @ pf.a, q @ pf.n
    s_in = np.clip(s_f, min(kf), max(kf))                 # 下摆以下：左右位置、前后位置都照下摆那一圈的算
    flo, fhi = pf.at(s_in)
    xn = np.clip((r_f - (flo + fhi) / 2) / np.maximum((fhi - flo) / 2, 1.0), -1.0, 1.0) * f_sign
    s_b = warp(s_f, kf, kb)
    s_bin = np.clip(s_b, min(kb), max(kb))
    blo, bhi = pb.at(s_bin)
    slo, shi = ps.at(warp(s_bin, kb, ks))
    nn = host.get('n', 2.4)
    x_lat = (blo + bhi) / 2 + xn * (bhi - blo) / 2
    z = (slo + shi) / 2 + (shi - slo) / 2 * np.clip(1 - np.abs(xn) ** nn, 0, 1) ** (1 / nn) + part.get('gap', 4.0)
    V = np.stack([z, -s_b, x_lat], axis=1) / px
    tri = V[T]
    nrm = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    T = T.copy()
    T[nrm[:, 0] < 0] = T[nrm[:, 0] < 0][:, ::-1]
    valid = ndi.binary_erosion(region[y0:y1, x0:x1], iterations=1)
    tile = fill_tile(art[y0:y1, x0:x1], valid, pf.a)
    uv = (P - [x0, y0])[T]
    return {'name': name, 'bone': host['bone'], 'tris': V[T], 'uv': uv, 'tile': np.zeros(len(T), int), 'tiles': [tile],
            'shade': np.ones(len(T)), 'space': 'bone'}
