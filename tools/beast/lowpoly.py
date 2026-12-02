"""干净的低模部件（兽人造型第六版的身体）：和 loft.py 用的是同一套量法（左右照背面图、前后照侧面图、三张图各贴一面），
但出来的是一个“设计过布线”的封闭网格，而不是按像素行切出来的几百圈薄片。

loft.py 的毛病（用户看线框指出来的）：
  · 每 6 个像素一圈，每圈的宽窄直接取那一行像素的轮廓——轮廓是抖的，面数是需要的五六倍，三角形又细又长；
  · 哪一面贴哪张图的分界每一圈都不一样，接缝是歪的；
  · 两头有的不封口，关节里另外垫球，部件之间互相穿插——从外面能看到面的背面（破面）。
这里的做法：
  · 截面只取在轮廓的转折处（把四条边线——左、右、前、后——一起简化到误差不超过 tol 个像素），特征线（腰带、下摆……）处一定有一圈；
  · 每一圈固定 4×cols 个点，前、后、左、右各 cols 段；四个角固定在横截面的斜对角上，所以接缝是四条笔直的棱；
  · 两头一定封上：'cap' 平的；'round' 收成一个圆头（关节——圆头藏在相邻部件里面，弯起来不会露缝，不用另外垫球）；
    'open' 衣服的开口（袖口、下摆、裤脚）：往里折一道边，再往里是暗的；
  · 做完自己查一遍：必须封闭、面朝外、没有退化的面（查不过直接报错，不会带着破面往下走）。
出来的顶点直接在骨头自己的坐标里（米）：x 朝前、y 朝上（骨头顺着 -y 往下长）、z 朝角色右手边。"""
import math
import numpy as np
from scipy import ndimage as ndi
from views import Profile, warp, fill_tile

FACES = ('right', 'front', 'left', 'back')        # 每一圈上点的顺序：从右后角开始，逆时针（从上往下看）


def _knots(prof, pts, default):
    if pts is None:
        return np.asarray(default, float)
    return np.array([p if np.isscalar(p) else prof.along(p) for p in pts], float)


def simplify(s, curves, tol, forced=(), max_gap=1e9, min_gap=3.0):
    """在细采样的位置 s 上挑出一组截面：相邻两个截面之间，每条边线（curves 的每一列）和“直接连直线”相差都不超过 tol。
    forced 里的位置一定留；两个截面之间不超过 max_gap；非强制的截面离上一个太近（< min_gap）就不要。返回挑中的下标。"""
    n = len(s)
    keep = np.zeros(n, bool)
    must = np.zeros(n, bool)
    for f in list(forced) + [s[0], s[-1]]:
        must[int(np.argmin(np.abs(s - f)))] = True
    keep |= must
    idx = np.nonzero(keep)[0]
    stack = list(zip(idx[:-1], idx[1:]))
    while stack:
        i, j = stack.pop()
        if j - i < 2:
            continue
        t = (s[i + 1:j] - s[i]) / (s[j] - s[i])
        err = np.abs(curves[i + 1:j] - (curves[i] + t[:, None] * (curves[j] - curves[i]))).max(axis=1)
        k = int(np.argmax(err))
        if err[k] > tol:
            m = i + 1 + k
        elif s[j] - s[i] > max_gap:
            m = (i + j) // 2
        else:
            continue
        keep[m] = True
        stack += [(i, m), (m, j)]
    idx = list(np.nonzero(keep)[0])
    out = [idx[0]]
    for a in idx[1:]:
        if s[a] - s[out[-1]] < min_gap and not must[a]:
            continue
        if s[a] - s[out[-1]] < min_gap and not must[out[-1]]:
            out[-1] = a
            continue
        out.append(a)
    return np.array(out)


def check_closed(tris, name):
    """部件做完自查：封闭（每条边正好两个面）、相邻的面绕向一致、面朝外（体积为正）、没有退化的面。不过就报错。"""
    key = np.round(tris.reshape(-1, 3) * 430.0 * 64).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    W = inv.reshape(-1, 3)
    assert not ((W[:, 0] == W[:, 1]) | (W[:, 1] == W[:, 2]) | (W[:, 0] == W[:, 2])).any(), name + '：有退化的面（两个顶点重合）'
    e = np.concatenate([W[:, [0, 1]], W[:, [1, 2]], W[:, [2, 0]]])
    und = np.sort(e, axis=1)
    uniq, idx, cnt = np.unique(und, axis=0, return_inverse=True, return_counts=True)
    assert (cnt == 2).all(), f'{name}：不封闭（{int((cnt == 1).sum())} 条开口的边，{int((cnt > 2).sum())} 条多面共用的边）'
    fwd = np.bincount(idx.reshape(-1), weights=(e[:, 0] < e[:, 1]).astype(float), minlength=len(uniq))
    assert (fwd == 1).all(), f'{name}：有 {int((fwd != 1).sum())} 条边两侧的面绕向相反'
    a, b, c = tris[:, 0], tris[:, 1], tris[:, 2]
    assert np.einsum('ij,ij->i', a, np.cross(b, c)).sum() > 0, name + '：面朝里了'
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2 * 430.0 ** 2
    assert area.min() > 0.02, f'{name}：有面积几乎是 0 的面（{area.min():.4f} 像素²）'


def front_true(spec, pf):
    """正面图是斜着画的（四分之三侧面），身子正面的中线不在掩膜的正中间——近的那一侧多露出一截侧面，远的那一侧被头、胳膊挡掉一截。
    按掩膜的左右边去对，领口的 V 字、两条领子交叉的地方、腰带的结就都偏到一边去了（偏 5～15 厘米，越靠近领口越多）。
    spec = dict(center=[(x, y, 比例), …])：正面图上“身子正面的中线”经过的几个点（取画上左右对称的东西的中点：领口 V 字的中点、
    领子交叉的点、腰带的结），每个点带一个比例（模型上左右 1 个像素对图上几个像素）。
    返回 (中线在轴线坐标里的位置 r(s), 比例(s))；没有这一项返回 None。上衣的身子和挂在它前面的腰带都用这个（extras_clean.build_sash）。"""
    if not spec:
        return None
    pts = np.asarray([c[:2] for c in spec['center']], float) - pf.A
    s_, r_ = pts @ pf.a, pts @ pf.n
    k_ = np.asarray([c[2] if len(c) > 2 else spec.get('scale', 1.0) for c in spec['center']], float)
    o = np.argsort(s_)
    s_, r_, k_ = s_[o], r_[o], k_[o]
    return (lambda q: np.interp(q, s_, r_)), (lambda q: np.interp(q, s_, k_))


def build_tube(part, sheets):
    """一个筒状的部件。part 里和 loft.py 一样的项：name, bone, ax, dir, back / side / front（各张图上的区域名）, kb / ks / kf（特征线）,
    range / since / upto, master, fit_end, face_front（'F' 正面图 / 'B' 背面图镜像 / 'S' 侧面图）, front_flip, fax, n, kx, smooth, erode, borrow。
    新的项：
      cols      前、后、左、右每一面分几段（默认 2，一圈 8 个点；上衣这种大件用 3）
      tol       截面简化的容差（像素，默认 3.5）
      max_gap   两个截面最多隔多远（像素，默认 70）
      at        另外一定要有截面的位置（主图上的点，比如腰带的上下沿）
      ends      两头怎么封：('cap' | 'round' | 'open', 同左)，默认 ('cap', 'cap')
      bulge     'round' 的圆头鼓出去多少（相对那一圈的半径，默认 0.7）
      lip, recess  'open' 的开口往里收多少、凹多深（像素，默认 7、10）
      grow      (上, 下) 两头照最后一圈的样子再接多长（像素）——图上被挡住、没画出来的那一段
      trim      False：不要自动去掉两头没画全的那一小段
      end_shade (上, 下) 封口那一面压暗多少（'cap' 默认 0.6；'open' 里面默认 0.45）
      inset     整体往里收到原来的多少（默认 1）
      pad       (左, 右, 到哪为止, 从哪开始收)：左右两侧各多长出几个像素（沿骨头从头到“从哪开始收”是足量，到“到哪为止”收成 0）
    把几个筒连成一件（上衣 = 身子 + 袖子；裤子 = 胯 + 腿 + 脚；胳膊 = 小臂 + 拳头）用的项：
      ends 里的 'join'  这一头不封口，留着一圈给相邻的部件接
      ring0 / ring1     第一圈 / 最后一圈的位置直接给定（K×3，这根骨头自己的坐标，米）——和相邻部件共用同一圈顶点
      stations          截面的位置直接给定（主图上沿骨头的位置），不自动挑
      holes             在某一面上挖掉几格（袖窿）：[dict(face='right' | 'left', s=(上沿, 下沿))]，上下沿要正好落在截面上
      faces='S'         四个面都贴侧面图（小腿的裹腿、脚：一圈横纹要接得上，就不能前后左右各取一张图）
      front_true=dict(center=[(x, y, 比例), …])   正面图是斜着画的（四分之三侧面）：正面那一面的贴图不按掩膜的左右边取，按“身子正面的中线”取——
                        center 是正面图上这条中线经过的几个点，每个点带一个比例（模型上左右 1 个像素对图上几个像素，斜着看是压扁的，约 0.96）
      front_fill=[dict(poly=[(x, y), …], color=)]   正面贴图上平涂一块多边形（正面图的像素）
      swatch=[dict(tri=[(圈, 点), (圈, 点), (圈, 点)], color=)]   网格上的某一个三角形整个平涂一个颜色（上衣领口旁边：立着的领子搭在肩上的那一角）
      front_top=dict(color=, depth=, left=, right=)   正面贴图最上面 depth 行、V 字的两条边之间，过渡到一个给定的颜色（领口那一圈：和头那一侧的喉咙同一个颜色，接缝上没有横线）
      front_up=True     正面图上这个部件上面被挡住的那一截，贴图直着往上接（上衣的领口被下巴挡着；默认是拿背面图补）
      sym=True          左右对称：每一圈的中心放在骨头上（身子、胯——角色是对称的，另一侧的袖子、腿直接用镜像）
      twist=(t0, t1)    每一圈绕自己的中心转一个角度（度），从第一圈的 t0 匀到最后一圈的 t1（小腿：脚尖往外撇，脚踝那一圈要正对着脚）
      slant=[每个截面一个数]   这一圈是斜的：角色右手边那一侧沿骨头往下多少像素、左手边那一侧往上多少（狼的短袖：袖口从肩头外侧斜到腋下，
                        里侧那一边几乎就贴着袖窿的下沿；一圈一圈都垂直于胳膊的话，里侧要先往上折再下来，腋下叠成一团）
      ring0_true=True   外面给的第一圈，贴图也按它实际的位置取（见下面用到的地方）
    返回的部件里多了 rings（每一圈每个点的位置，(圈, K, 3)）、ring_s（每一圈沿骨头的位置）、rid（每个三角形的每个顶点属于第几圈）、
    loops（每个洞一圈 8 个点的位置，顺序和袖子那一圈的点一一对上）。"""
    back, side, front = sheets['back'], sheets['side'], sheets.get('front')
    name = part['name']
    px = back.px
    bn, sn, fn = part.get('back', name), part.get('side', name.rstrip('RL')), part.get('front', name)
    ja, jb = part['ax']

    def axis(sheet):
        A = sheet.joint(ja)
        if jb:
            return A, sheet.joint(jb)
        if part.get('dir'):
            d = sheet.joint(part['dir'][1]) - sheet.joint(part['dir'][0])
            return A, A + d / float(np.hypot(*d)) * 100.0
        return A, A + np.array([0.0, 100.0])

    Ab, Bb = axis(back)
    As, Bs = axis(side)
    smooth = part.get('smooth', 2.5)
    pb = Profile('back', back.shape[bn], Ab, Bb, smooth)
    ps = Profile('side', side.shape[sn], As, Bs, smooth)
    Lb, Ls = float(np.hypot(*(Bb - Ab))), float(np.hypot(*(Bs - As)))
    limb = jb is not None
    kb = _knots(pb, part.get('kb'), [0.0, Lb] if limb else [0.0])
    ks = _knots(ps, part.get('ks'), [0.0, Ls] if limb else [0.0])
    if part.get('fit_end'):
        kb, ks = np.array([0.0, float(pb.s1)]), np.array([0.0, float(ps.s1)])
    use_front = front is not None and fn and part.get('face_front', 'F') == 'F' and part.get('faces') != 'S'
    if use_front:
        if part.get('fax'):
            front.set_axis(fn, *part['fax'])
        Af, Bf = front.axis[fn]
        pf = Profile('front', front.shape[fn], Af, Bf, smooth)
        kf = _knots(pf, part.get('kf'), [0.0, float(np.hypot(*(Bf - Af)))] if limb else [0.0])
        assert len(kf) == len(kb), name + ': 正面图和背面图的特征线要一样多'
        f_sign = (-1.0 if (not limb and pf.a[1] < 0) else 1.0) * (-1.0 if part.get('front_flip') else 1.0)
    assert len(ks) == len(kb), name + ': 侧面图和背面图的特征线要一样多'

    # —— 截面取在哪 ——
    by_side = part.get('master') == 'side'
    pm, Lm, km = (ps, Ls, ks) if by_side else (pb, Lb, kb)
    lo, hi = part.get('range', (None, None))
    if 'since' in part:
        lo = part['since']
    if 'upto' in part:
        hi = Lm + part['upto']
    s_from = pm.s0 + 1.0 if lo is None else max(pm.s0 + 1.0, lo)
    s_to = pm.s1 - 1.0 if hi is None else min(pm.s1 - 1.0, hi)
    fine = np.arange(s_from, s_to + 0.25, 1.0)
    to_b = (lambda s: warp(s, ks, kb)) if by_side else (lambda s: s)
    to_s = (lambda s: s) if by_side else (lambda s: warp(s, kb, ks))
    blo, bhi = pb.at(to_b(fine))
    slo, shi = ps.at(to_s(fine))
    if part.get('pad'):      # (左边多长几个像素, 右边多长几个像素, 到哪为止, 从哪开始收)：袖子朝身体那一侧多长出一截，插进上衣里（不然腋下漏缝）
        p_lo, p_hi, s_end, s_fade = part['pad']
        w = np.clip((s_end - fine) / max(s_end - s_fade, 1e-6), 0.0, 1.0)
        blo, bhi = blo - p_lo * w, bhi + p_hi * w
    # 两头“没画全”的那一小段不要：图上这个部件的边界多半是斜的（袖口压着小臂、下摆压着大腿），最头上那几行只有一个角，
    # 量出来的截面又扁又歪，拿它做一圈就是一堆针一样的三角形。往里走到截面长全了（宽和厚都到了再往里 15 像素处的七成五）为止。
    if part.get('trim', True) and len(fine) > 40:
        wb, ws = bhi - blo, shi - slo
        n_ = len(fine)
        full = lambda i, j: wb[i] >= 0.75 * wb[j] and ws[i] >= 0.75 * ws[j]
        i0 = next((i for i in range(0, int(n_ * 0.4)) if full(i, min(i + 15, n_ - 1))), 0)
        i1 = next((i for i in range(n_ - 1, int(n_ * 0.6), -1) if full(i, max(i - 15, 0))), n_ - 1)
        fine, blo, bhi, slo, shi = fine[i0:i1 + 1], blo[i0:i1 + 1], bhi[i0:i1 + 1], slo[i0:i1 + 1], shi[i0:i1 + 1]
        s_from, s_to = float(fine[0]), float(fine[-1])
    gap = part.get('min_gap', 9.0)
    forced = [k for k in km if s_from + gap < k < s_to - gap] + [pm.along(p) for p in part.get('at', [])]
    pick = simplify(fine, np.stack([blo, bhi, slo, shi], axis=1), part.get('tol', 3.5), forced, part.get('max_gap', 70.0), gap)
    if part.get('stations') is not None:
        pick = np.array(sorted({int(np.argmin(np.abs(fine - v))) for v in part['stations']}))
    sm = fine[pick]
    kx = part.get('kx', 1.0)
    inset = part.get('inset', 1.0)         # 整体往里收多少（胯：要藏在裤腿里面）
    cx, hx = (blo[pick] + bhi[pick]) / 2, np.maximum((bhi[pick] - blo[pick]) / 2, 2.0) * inset
    if part.get('slant') is not None:      # 斜着的一圈：左、右两边各在自己那个高度上量宽度
        sl_ = np.full(len(sm), float(part['slant'])) if np.isscalar(part['slant']) else np.asarray(part['slant'], float)
        lo_, hi_ = np.interp(sm - sl_, fine, blo), np.interp(sm + sl_, fine, bhi)
        cx, hx = (lo_ + hi_) / 2, np.maximum((hi_ - lo_) / 2, 2.0) * inset
    if part.get('sym'):                    # 左右对称（身子、胯）：每一圈的中心都放在骨头上，宽度不变
        cx = np.zeros_like(cx)
    cz, hz = (slo[pick] + shi[pick]) / 2, np.maximum((shi[pick] - slo[pick]) / 2, 2.0) * inset

    # —— 每一圈：位置 s（主图上沿骨头的位置）、贴图取哪个位置 us、中心、半宽半厚、明暗 ——
    sl = part.get('slant', 0.0)
    sl = np.full(len(sm), float(sl)) if np.isscalar(sl) else np.asarray(sl, float)
    assert len(sl) == len(sm), name + '：slant 要和截面一样多'
    rings = [dict(s=s, us=s, cx=a, cz=b, hx=c, hz=d, shade=1.0, sl=e) for s, a, b, c, d, e in zip(sm, cx, cz, hx, hz, sl)]
    g0, g1 = part.get('grow', (0.0, 0.0))
    if g0:
        rings.insert(0, dict(rings[0], s=rings[0]['s'] - g0, us=rings[0]['s'] - g0))
    if g1:
        rings.append(dict(rings[-1], s=rings[-1]['s'] + g1, us=rings[-1]['s'] + g1))
    ends = part.get('ends', ('cap', 'cap'))
    end_shade = part.get('end_shade', (None, None))
    fans = [None, None]                      # 两头最后各用一个点收口：(位置 s, 贴图位置, 中心 cx, cz, 明暗)
    for end, kind in enumerate(ends):
        e = rings[0] if end == 0 else rings[-1]
        d = -1.0 if end == 0 else 1.0
        extra = []
        if kind == 'round':
            r = min(e['hx'], e['hz']) * part.get('bulge', 0.7)
            for off, k in ((0.5, 0.87), (0.87, 0.5)):
                extra.append(dict(e, s=e['s'] + d * off * r, us=e['s'] + d * off * r, hx=e['hx'] * k, hz=e['hz'] * k))
            fan = (e['s'] + d * r, e['s'] + d * r, e['cx'], e['cz'], 1.0)
        elif kind == 'open':
            lip, rec = part.get('lip', 7.0), part.get('recess', 10.0)
            k = max(0.5, 1.0 - lip / min(e['hx'], e['hz']))
            dark = end_shade[end] or 0.45
            extra.append(dict(e, s=e['s'] - d * rec, hx=e['hx'] * k, hz=e['hz'] * k, shade=dark))
            fan = (e['s'] - d * rec, e['us'], e['cx'], e['cz'], dark)
        elif kind == 'join':
            fan = None
        else:
            fan = (e['s'], e['us'], e['cx'], e['cz'], end_shade[end] or 0.6)
        fans[end] = fan
        rings = (extra[::-1] + rings) if end == 0 else (rings + extra)
    R = len(rings)
    g = lambda key: np.array([r[key] for r in rings])
    S, US, CX, CZ, HX, HZ, SH, SL = g('s'), g('us'), g('cx'), g('cz'), g('hx'), g('hz'), g('shade'), g('sl')
    USb, USs = to_b(US), to_s(US)
    ft = None
    if use_front:
        USf = warp(USb, kb, kf)
        flo, fhi = pf.at(np.clip(USf, pf.s0, pf.s1))
        CF, HF = (flo + fhi) / 2, (fhi - flo) / 2
        ft = front_true(part.get('front_true'), pf)
        if ft:
            CF = ft[0](USf)

    n = part.get('n', 2.6)
    m = part.get('cols', 2)
    ex = 2.0 / n
    K = 4 * m
    th = -math.pi / 4 + np.arange(K) * (2 * math.pi / K)            # 第 0 个点在右后角；每一面正好占 90° 的参数
    c, s_ = np.cos(th), np.sin(th)
    c[np.abs(c) < 1e-12] = 0.0
    s_[np.abs(s_) < 1e-12] = 0.0
    ux, uz = np.sign(c) * np.abs(c) ** ex, np.sign(s_) * np.abs(s_) ** ex       # 单位“方圆形”上的点：左右、前后
    X = CX[:, None] + HX[:, None] * ux[None]            # (圈, 点) 左右（背面图上垂直于骨头的坐标）
    Z = CZ[:, None] + HZ[:, None] * uz[None]            # 前后（侧面图上垂直于骨头的坐标）
    Sv = np.broadcast_to(S[:, None], X.shape) + SL[:, None] * ux[None]      # 每个点沿骨头的位置：斜着的一圈（slant）右手边那一侧低、左手边高
    P = np.stack([Z, -Sv, X * kx], axis=-1) / px
    if part.get('twist'):                  # 每一圈绕自己的中心转一个角度，从第一圈的 t0 匀到最后一圈的 t1（贴图跟着一起转）
        t0, t1 = part['twist']
        ang = np.radians(t0 + (t1 - t0) * (S - S[0]) / max(float(S[-1] - S[0]), 1e-6))
        ca, sa = np.cos(ang)[:, None], np.sin(ang)[:, None]
        dx, dz = Z - CZ[:, None], (X - CX[:, None]) * kx
        P = np.stack([CZ[:, None] + dx * ca + dz * sa, -Sv, CX[:, None] * kx - dx * sa + dz * ca], axis=-1) / px
    if part.get('clamp_z') is not None:      # (这根骨头站直时的位置 o、朝向 R, 哪一侧 ±1, 离中线留几个像素)
        (o_, R_), sgn, gap_ = part['clamp_z']
        Q = P @ R_.T + o_
        Q[..., 2] = np.maximum(Q[..., 2] * sgn, gap_ / px) * sgn
        P = (Q - o_) @ R_
    if part.get('ring0') is not None:
        P[0] = part['ring0']
    if part.get('ring1') is not None:
        P[-1] = part['ring1']
    # ring0_true：外面给的第一圈，贴图也按它实际的位置取（每个点各自在骨头上多高、左右前后在哪）。
    # 不设的话第一圈的贴图还是按“原来那一圈”（stations 里的第一个位置、那里的宽窄）取的——给的一圈和原来那一圈差不多大、差不多高时没有分别
    # （老虎的领口）；差得多的时候（狼：脖子那一圈比肩头那一圈小一半、高出一截），这一段贴图就是从别处搬来再压扁的。
    US2 = None
    true0 = part.get('ring0') is not None and part.get('ring0_true')
    if true0 or np.any(SL != 0):          # 斜着的一圈也一样：每个点各自在骨头上多高，贴图就取多高
        USv = US[:, None] + SL[:, None] * ux[None]
        if true0:
            X, Z = X.copy(), Z.copy()
            X[0], Z[0] = P[0, :, 2] * px / kx, P[0, :, 0] * px
            USv[0] = -P[0, :, 1] * px
        US2 = dict(b=to_b(USv), s=to_s(USv))
        if use_front:
            US2['f'] = warp(US2['b'], kb, kf)
            US2['cf'] = ft[0](US2['f']) if ft else np.broadcast_to(CF[:, None], USv.shape)
    holes = []
    for h in part.get('holes', []):
        i0, i1 = int(np.argmin(np.abs(S - h['s'][0]))), int(np.argmin(np.abs(S - h['s'][1])))
        assert i1 - i0 == 2 and m == 2, name + '：袖窿要正好占两格高、两格宽（中间一圈、每面两段）'
        holes.append((h['face'], i0, i1))

    all_side = part.get('faces') == 'S'
    front_side = part.get('face_front') == 'S' or all_side     # 朝前的面也贴侧面图（拳头：背面图上画的是手心那一面，镜像到正面是一团指缝的阴影）
    cz_all, hz_all = float(np.mean(CZ)), float(np.mean(HZ))

    def uv_of(face, us_b, us_s, us_f, x, z, cx_, hx_, cf_, hf_):
        if face == 'back' and all_side:     # 朝后的面：从右后角往左，接着右侧那一面往后走
            return ps.pixel(us_s, cz_all - (x - cx_) / hx_ * hz_all)
        if face == 'back':
            return pb.pixel(us_b, x)
        if face == 'front' and use_front:
            return pf.pixel(us_f, cf_ + f_sign * (x - cx_) / hx_ * hf_)
        if face == 'front' and front_side:  # 左右位置换成侧面图上的前后位置（这一面从左到右 = 侧面图上从后到前）
            return ps.pixel(us_s, cz_all + (x - cx_) / hx_ * hz_all)
        if face == 'front':                 # 正面图上看不到这个部件：把背面图镜像过来用
            return pb.pixel(us_b, 2 * cx_ - x)
        return ps.pixel(us_s, z)

    tiles_of = {'front': 0 if use_front else (2 if front_side else 1), 'back': 2 if all_side else 1, 'right': 2, 'left': 2}
    tris, uvs, tix, shade, rid = [], [], [], [], []
    for fi, face in enumerate(FACES):
        cols = (fi * m + np.arange(m + 1)) % K
        x, z = X[:, cols], Z[:, cols]
        bro = lambda v: np.broadcast_to(v[:, None], x.shape)
        p = P[:, cols]
        if US2 is None:
            U = uv_of(face, bro(USb), bro(USs), bro(USf) if use_front else None, x, z, bro(CX), bro(HX), bro(CF) if use_front else None, bro(HF) if use_front else None)
            if face == 'front' and use_front and ft:
                # 这一面上每个点“实际在身子的左右哪个位置”（这根骨头的坐标，像素）→ 正面图上离身子正面中线多远
                U = pf.pixel(bro(USf), bro(CF) + f_sign * p[..., 2] * px * bro(ft[1](USf)))
        else:
            usf = US2['f'][:, cols] if use_front else None
            U = uv_of(face, US2['b'][:, cols], US2['s'][:, cols], usf, x, z, bro(CX), bro(HX), US2['cf'][:, cols] if use_front else None, bro(HF) if use_front else None)
            if face == 'front' and use_front and ft:
                U = pf.pixel(usf, US2['cf'][:, cols] + f_sign * p[..., 2] * px * ft[1](usf))
        a, b, c_, d = p[:-1, :-1], p[:-1, 1:], p[1:, 1:], p[1:, :-1]
        ua, ub, uc, ud = U[:-1, :-1], U[:-1, 1:], U[1:, 1:], U[1:, :-1]
        # 四边形 a-b-c-d 切成两个三角形。右半边沿 a–c 切，左半边沿 b–d 切：这样线框左右是镜像的，不是一顺边斜过去
        lefty = (ux[cols[:-1]] + ux[cols[1:]]) < 0
        t1 = np.where(lefty[None, :, None, None], np.stack([a, d, b], axis=-2), np.stack([a, c_, b], axis=-2))
        t2 = np.where(lefty[None, :, None, None], np.stack([b, d, c_], axis=-2), np.stack([a, d, c_], axis=-2))
        u1 = np.where(lefty[None, :, None, None], np.stack([ua, ud, ub], axis=-2), np.stack([ua, uc, ub], axis=-2))
        u2 = np.where(lefty[None, :, None, None], np.stack([ub, ud, uc], axis=-2), np.stack([ua, ud, uc], axis=-2))
        ri = np.broadcast_to(np.arange(R)[:, None], (R, m + 1))
        ra, rb, rc, rd = ri[:-1, :-1], ri[:-1, 1:], ri[1:, 1:], ri[1:, :-1]
        r1 = np.where(lefty[None, :, None], np.stack([ra, rd, rb], axis=-1), np.stack([ra, rc, rb], axis=-1))
        r2 = np.where(lefty[None, :, None], np.stack([rb, rd, rc], axis=-1), np.stack([ra, rd, rc], axis=-1))
        keep = np.ones((R - 1, m), bool)
        for hf, i0, i1 in holes:
            if hf == face:
                keep[i0:i1] = False
        tris += [t1[keep], t2[keep]]
        uvs += [u1[keep], u2[keep]]
        rid += [r1[keep], r2[keep]]
        row = np.broadcast_to(np.minimum(SH[:-1], SH[1:])[:, None], (R - 1, m))[keep]
        tix += [np.full(2 * int(keep.sum()), tiles_of[face])]
        shade += [row, row]
        # 两头的收口：这一面的 m 个小三角形
        for end, ri in ((0, 0), (1, R - 1)):
            if fans[end] is None:
                continue
            rid.append(np.full((m, 3), ri))
            fs, fus, fcx, fcz, fsh = fans[end]
            cen = np.array([fcz, -fs, fcx * kx]) / px
            one = lambda v: np.array([v])
            ucen = uv_of(face, to_b(one(fus)), to_s(one(fus)), warp(to_b(one(fus)), kb, kf) if use_front else None, one(fcx), one(fcz), one(fcx), one(1.0),
                         one(CF[ri]) if use_front else None, one(0.0) if use_front else None)[0]
            q, uq = p[ri], U[ri]
            first, second = (q[:-1], q[1:]) if end == 0 else (q[1:], q[:-1])
            ufirst, usecond = (uq[:-1], uq[1:]) if end == 0 else (uq[1:], uq[:-1])
            tris.append(np.stack([np.broadcast_to(cen, first.shape), first, second], axis=1))
            uvs.append(np.stack([np.broadcast_to(ucen, ufirst.shape), ufirst, usecond], axis=1))
            tix.append(np.full(m, tiles_of[face]))
            shade.append(np.full(m, fsh if ends[end] != 'round' else 1.0))
    tris, uvs, tix, shade, rid = np.concatenate(tris), np.concatenate(uvs), np.concatenate(tix), np.concatenate(shade), np.concatenate(rid)
    if 'join' not in ends and not holes:
        check_closed(tris, name)        # 留着口子给别的部件接的，等连成一件以后再查（build_clean.py）
    # 每个洞一圈 8 个点：上沿三个（后角、中、前角），前边中间一个，下沿三个（前角、中、后角），后边中间一个——
    # 和袖子那一圈的点一一对上（右袖：外后角、外中、外前角、前中、里前角、里中、里后角、后中；左袖镜像着数）
    loops = {}
    for hf, i0, i1 in holes:
        fi = FACES.index(hf)
        c0, c1, c2 = (fi * m) % K, (fi * m + 1) % K, (fi * m + 2) % K      # 这一面上的三个点：从这一面的起点角到终点角
        if hf == 'right':           # 右面：c0 右后角, c1 右中, c2 右前角
            loops[hf] = np.array([P[i0, c0], P[i0, c1], P[i0, c2], P[i0 + 1, c2], P[i1, c2], P[i1, c1], P[i1, c0], P[i0 + 1, c0]])
        else:                        # 左面：c0 左前角, c1 左中, c2 左后角。左袖一圈的点从“里后角”数起
            loops[hf] = np.array([P[i1, c2], P[i1, c1], P[i1, c0], P[i0 + 1, c0], P[i0, c0], P[i0, c1], P[i0, c2], P[i0 + 1, c2]])

    # —— 小图：每张图上裁出这个部件的那一块，被挡住的地方用自己的颜色补（和 loft.py 一样）——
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
        if t == 0 and part.get('front_up'):
            # 正面图上这个部件最上面被别的东西挡住的那一截（上衣：领口被下巴挡着）：每一列从上往下找到第一个看得见的像素，
            # 它上面的都接成它的颜色（下巴底下是脖子的毛，两边是领子）。不这样的话这一截是拿背面图补的——背面是一整片布，
            # 于是下巴底下横着一条布，头像是搁在上面的。
            seen = valid
            top = np.argmax(seen, axis=0)
            above = seen.any(axis=0)[None, :] & (np.arange(crop.shape[0])[:, None] < top[None, :])
            crop = np.where(above[..., None], crop[top, np.arange(crop.shape[1])][None], crop)
            soft = ndi.gaussian_filter(crop, (1.0, 1.0, 0))      # 一列一列接上去的，抹匀一点
            crop = np.where(above[..., None], soft, crop)
            valid = seen | above
        if t == 0 and tiles[1].shape[0] > 8 and part.get('borrow', True):
            gy, gx = np.mgrid[y0:y1, x0:x1]
            q = np.stack([gx + 0.5, gy + 0.5], axis=-1) - pf.A
            s_f, r_f = q @ pf.a, q @ pf.n
            flo_, fhi_ = pf.at(s_f)
            xn = np.clip((r_f - (flo_ + fhi_) / 2) / np.maximum((fhi_ - flo_) / 2, 1.0), -1.0, 1.0) * f_sign
            s_b = np.clip(warp(s_f, kf, kb), to_b(sm).min(), to_b(sm).max())
            blo_, bhi_ = pb.at(s_b)
            pix = pb.pixel(s_b, (blo_ + bhi_) / 2 + xn * (bhi_ - blo_) / 2 * 0.76)      # 背面那张小图只取了中间那一段（到斜对角为止）
            if ft:      # 按真实位置对：正面这个像素在身子左右的哪个位置，就取背面图上同一个左右位置的布
                o_ = np.argsort(USf)
                half = np.interp(s_f, USf[o_], (HX * kx)[o_])
                xn = np.clip(f_sign * (r_f - ft[0](s_f)) / ft[1](s_f) / np.maximum(half, 1.0), -0.78, 0.78)
                pix = pb.pixel(s_b, (blo_ + bhi_) / 2 + xn * (bhi_ - blo_) / 2)
            bx0, by0 = origin[1]
            fall = np.stack([ndi.map_coordinates(tiles[1][..., ch], [pix[..., 1] - by0 - 0.5, pix[..., 0] - bx0 - 0.5], order=1, mode='nearest')
                             for ch in range(3)], axis=-1)
            if valid.sum() > 50:
                gain = np.clip(np.median(crop[valid], axis=0) / np.maximum(np.median(fall[valid], axis=0), 1.0), 0.75, 1.33)
                fall = fall * gain
            tiles[t] = np.where(valid[..., None], crop, fall)
            keep = ndi.binary_dilation(valid, iterations=2) & ~valid
            soft = ndi.gaussian_filter(tiles[t], (1.2, 1.2, 0))
            tiles[t][keep] = soft[keep]
        else:
            tiles[t] = fill_tile(crop, valid, a)
            # 补出来的地方（这张图上被别的部件挡住的）是顺着一个方向抹的，会有一道一道的细纹：只在补出来的地方过一遍中值滤波
            # （细纹没了，腰带这种成片的颜色和它的边还在）
            med = np.stack([ndi.median_filter(tiles[t][..., ch], size=part.get('despeckle', 9)) for ch in range(3)], axis=-1)
            tiles[t] = np.where(valid[..., None], tiles[t], med)
        uvs[sel] -= [x0, y0]
        if t == 0 and part.get('front_top'):
            # 正面贴图最上面几行（领口那一圈往下）、V 字里面：过渡到一个给定的颜色。这一圈的上面是头那一侧的喉咙（平涂的阴影色），
            # 两边在这一圈上颜色一样，接缝上就没有一条亮暗分明的横线；往下 depth 个像素渐渐回到设计稿自己的颜色。
            # left / right：V 字的两条边（领子的里沿）各给两个点（正面图的像素），只动两条边之间的部分，领子不动。
            ft_ = part['front_top']
            row0 = float(uvs[sel][..., 1].min())
            h_, w_ = tiles[t].shape[:2]
            gy, gx = np.mgrid[0:h_, 0:w_]
            X_, Y_ = gx + 0.5 + x0, gy + 0.5 + y0
            line = lambda two: two[0][0] + (Y_ - two[0][1]) * (two[1][0] - two[0][0]) / (two[1][1] - two[0][1])
            soft = ft_.get('soft', 3.0)
            inside = np.clip((X_ - line(ft_['left'])) / soft, 0.0, 1.0) * np.clip((line(ft_['right']) - X_) / soft, 0.0, 1.0)
            ty = np.clip(1.0 - (gy + 0.5 - row0) / ft_['depth'], 0.0, 1.0)
            w = (ty * ty * (3 - 2 * ty)) * inside
            tiles[t] = tiles[t] * (1.0 - w[..., None]) + np.asarray(ft_['color'], float) * w[..., None]
    for ff in part.get('front_fill', []):
        # 正面贴图上平涂一块多边形（poly：正面图的像素）。边按覆盖率过渡。
        from headlib import poly_mask
        h_, w_ = tiles[0].shape[:2]
        ox, oy = origin[0]
        cov = poly_mask([(x_ - ox, y_ - oy) for x_, y_ in ff['poly']], (0, 0, w_, h_), 4).astype(float).reshape(h_, 4, w_, 4).mean(axis=(1, 3))
        tiles[0] = tiles[0] * (1.0 - cov[..., None]) + np.asarray(ff['color'], float) * cov[..., None]
    for sw in part.get('swatch', []):
        # 某一个三角形整个平涂一个颜色：它的贴图坐标指到这张小图底下加出来的一小条色块上。颜色的边界就是网格的棱，
        # 不受贴图分辨率影响（这一带贴图在模型上是拉大了用的，在贴图上画斜边会看出一格一格的锯齿）。
        # tri：三个顶点 [(第几圈, 一圈里第几个点), …]，必须正好是网格上的一个三角形。
        pts = np.array([P[r_, k_] for r_, k_ in sw['tri']])
        hit = [i_ for i_ in range(len(tris)) if all(np.abs(tris[i_] - q_).sum(axis=1).min() < 1e-9 for q_ in pts)]
        assert len(hit) == 1, name + '：swatch 给的三个点不是网格上的一个三角形 ' + str(sw['tri'])
        t = int(tix[hit[0]])
        h_, w_ = tiles[t].shape[:2]
        tiles[t] = np.concatenate([tiles[t], np.tile(np.asarray(sw['color'], float), (8, w_, 1))], axis=0)
        uvs[hit[0]] = [[w_ / 2 - 1.0, h_ + 3.0], [w_ / 2 + 1.0, h_ + 3.0], [w_ / 2, h_ + 5.0]]
    return {'name': name, 'bone': part['bone'], 'tris': tris, 'uv': uvs, 'tile': tix, 'tiles': tiles, 'shade': shade, 'space': 'bone',
            'rings': P.copy(), 'ring_s': S.copy(), 'rid': rid, 'loops': loops,
            'info': dict(rings=len(sm), tris=len(tris), s=(round(float(sm[0]), 1), round(float(sm[-1]), 1)),
                         wide=round(float((2 * hx * kx).max()), 1), deep=round(float((2 * hz).max()), 1), stations=[round(float(v)) for v in sm])}


def mirror_part(p, name, bone):
    """左右镜像出另一侧的部件（贴图坐标不变，所以贴图也是镜像的）。每一圈上点的顺序也跟着换成另一侧的数法
    （第 k 个点 ↔ 第 (3K/4 - k) mod K 个点：右后角 ↔ 左后角……），这样镜像出来的部件还能照常和别的部件接。"""
    t = p['tris'].copy()
    t[..., 2] *= -1
    q = dict(p, name=name, bone=bone, tris=t[:, ::-1], uv=p['uv'][:, ::-1])
    if 'rid' in p:
        q['rid'] = p['rid'][:, ::-1]
    if 'rings' in p:
        r = p['rings'].copy()
        r[..., 2] *= -1
        K = r.shape[1]
        q['rings'] = r[:, (3 * K // 4 - np.arange(K)) % K]
    return q
