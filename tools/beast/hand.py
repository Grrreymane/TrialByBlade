"""手。虚握着的：一块手背 / 手掌，尽头一排指根，几根手指各卷两道弯回到掌心一侧，中间留一个空心（剑柄从这里穿过去；空着的手也是这样松松地握着），
拇指从掌心一侧搭在卷回来的指尖上。整只手是一个连着的网格，和小臂共用手腕那一圈。

设计稿（正面那张）上是三根手指加一根拇指；侧面图、背面图画成了四根加拇指，用户定的：照设计稿，三根加拇指。
手上没有花纹也没有爪子，所以和脚一样不贴图：毛色从侧面图的手上取，每个小面的明暗按朝向算，指缝和空心里面压暗。
手指不单独动，整只手跟 palm 那根骨头（手腕那一圈跟 halfPalm，见 figure.js）。

尺寸都在 specs_views.py 的 hand 里（像素，430 像素 = 1 米）。坐标是 palm 那根骨头自己的（站直时和小臂一个朝向）：x 朝前（虎口那边）、
y 朝上（朝手肘；下面用 s = 离手腕往下多远）、z 朝角色右手边（右手的手背那一面）。这里搭的是右手，左手是镜像。"""
import numpy as np
from paw import SIDE, fur_color


def build(part, sheets):
    """part['ring0']：手腕那一圈 8 个点（米，palm 的坐标；顺序和筒的一圈一样：右后角、右中、右前角、前中、左前角、左中、左后角、后中）。"""
    cfg = part['hand']
    px = sheets['back'].px
    R0 = np.asarray(part['ring0'], float) * px
    xc, zc = float((R0[:, 0].min() + R0[:, 0].max()) / 2), float((R0[:, 2].min() + R0[:, 2].max()) / 2)
    V = [list(v) for v in R0]
    r0 = list(range(8))

    def add(x, s, z):
        V.append([xc + x, -s, zc + z])
        return len(V) - 1

    faces = []          # (三个顶点, 朝外的参照点, 明暗另乘多少)

    def quad(a, b, c, d, ref, k=1.0):
        P = np.array([V[a], V[b], V[c], V[d]])
        if np.linalg.norm(P[0] - P[2]) <= np.linalg.norm(P[1] - P[3]):
            faces.extend([((a, b, c), ref, k), ((a, c, d), ref, k)])
        else:
            faces.extend([((a, b, d), ref, k), ((b, c, d), ref, k)])

    def tri(a, b, c, ref, k=1.0):
        faces.append(((a, b, c), ref, k))

    def center(ids):
        return np.mean([V[i] for i in ids], axis=0)

    # —— 手背 / 手掌 ——
    ms, mx, mb, mp = cfg['mid']                 # 中间一圈：离手腕多远、半宽（x）、手背在 z 多少、掌心在 z 多少
    r1 = [add(-mx + 5, ms, mb - 3), add(0, ms, mb), add(mx - 5, ms, mb - 3), add(mx, ms, (mb + mp) / 2),
          add(mx - 5, ms, mp + 3), add(0, ms, mp), add(-mx + 5, ms, mp + 3), add(-mx, ms, (mb + mp) / 2)]
    n = cfg['fingers']
    assert n == 3, '指根那一排和手掌的连法是按三根手指写的'
    ks, hw = cfg['knuckle']                     # 指根：离手腕多远、半宽
    zb, zi, zh = cfg['back'], cfg['inner'], cfg['heel']      # 手背、手指朝空心的那一面、掌根边上 各在 z 多少
    xs = np.linspace(hw, -hw, n + 1)            # 从虎口那边到小指那边 n+1 条分界
    bump = [-2.0, 1.0, 1.0, -3.0]               # 指根这一排中间鼓、两头收
    T = [add(xs[i], ks + bump[i], zb) for i in range(n + 1)]
    M = [add(xs[i], ks + bump[i], zi) for i in range(n + 1)]
    H0, Hm, H3 = add(hw, ks - 2, zh), add(hw * 0.25, ks - 2, zh - 1), add(-hw, ks - 2, zh)
    palm = center(r0 + r1)
    for k in range(8):
        quad(r0[k], r0[(k + 1) % 8], r1[(k + 1) % 8], r1[k], palm)
    palm2 = center(r1 + T + M + [H0, Hm, H3])
    v = r1
    for t in ((v[0], T[3], T[2]), (v[0], T[2], v[1]), (v[1], T[2], T[1]), (v[1], T[1], v[2]), (v[2], T[1], T[0])):       # 手背
        tri(*t, palm2)
    quad(v[2], v[3], M[0], T[0], palm2)          # 虎口那一侧
    quad(v[3], v[4], H0, M[0], palm2)
    tri(v[5], H3, Hm, palm2)                     # 掌心那一面（靠虎口的那一格留给拇指）
    tri(v[5], v[6], H3, palm2)
    quad(v[6], v[7], M[3], H3, palm2)            # 小指那一侧
    quad(v[7], v[0], T[3], M[3], palm2)
    for t in ((M[0], M[1], H0), (M[1], Hm, H0), (M[1], M[2], Hm), (M[2], H3, Hm), (M[2], M[3], H3)):                       # 尽头朝着空心的那一面
        tri(*t, palm2, cfg.get('hollow', 0.76))

    # —— 手指：从指根的每一格长出来，往下、往掌心卷两道弯，指尖回到掌根下面 ——
    gap = cfg.get('gap', 3.0)
    zo, zt = cfg['front'], cfg['tip_in']         # 卷回来的那一段：朝外的一面、朝空心的一面 各在 z 多少
    for i in range(n):
        k = cfg['lengths'][i]
        # 手心的空当是斜的（diag 度）：靠虎口的手指卷得低、靠小指的卷得高——握着的东西自然是从掌根斜到食指的，不是和指根那一排平行
        off = (xs[i] + xs[i + 1]) / 2 * np.tan(np.radians(cfg.get('diag', 0.0)))
        xa = xs[i] - (gap / 2 if i > 0 else 1.0)
        xb = xs[i + 1] + (gap / 2 if i < n - 1 else 1.0)

        def loop(so, zo_, si, zi_):               # 朝外的两个点（虎口侧、小指侧）、朝空心的两个点（小指侧、虎口侧）
            return [add(xa, so, zo_), add(xb, so, zo_), add(xb, si, zi_), add(xa, si, zi_)]

        d1, d1i, d2, d2i, dt = cfg['bends']       # 第一道弯：外角、内角 离指根多远；第二道弯：外角、内角；指尖那一小节多长
        c = cfg.get('chamfer', 0.0)               # 两道弯的外角各削一刀（45°），拳头的底不是方的
        # 空着的手：中间那根手指卷得紧（朝空心的两面几乎贴上），从虎口或小指那头看进去是一个暗的窝，不是一个看得穿的洞
        tight = cfg.get('tight', (False,) * n)[i]
        zi_, zt_ = cfg['tight_in'] if tight else (zi, zt)
        s1, s1i, s2, s2i = ks + d1 * k + off, ks + d1i * k + off, ks + d2 * k + off, ks + d2i * k + off
        tip = s2i - 3 - dt                        # 指尖：卷回来以后再往上走 dt 这么长就到头——不卷到掌根，掌心那一面留一道口子，看得见里面
        loops = [[T[i], T[i + 1], M[i + 1], M[i]],
                 loop(s1 - c, zb, s1i - 3, zi_), loop(s1, zb - c, s1i, zi_ - 3),
                 loop(s2, zo + c, s2i, zt_ + 3), loop(s2 - c, zo, s2i - 3, zt_),
                 loop(tip, zo, tip, zt_)]
        for L, N in zip(loops[:-1], loops[1:]):
            ref = center(L + N)
            for q in range(4):
                groove = (q == 1 and i < n - 1) or (q == 3 and i > 0)
                quad(L[q], L[(q + 1) % 4], N[(q + 1) % 4], N[q], ref, 0.82 if groove else cfg.get('hollow', 0.76) if q == 2 else 1.0)
        D = loops[-1]
        quad(D[0], D[1], D[2], D[3], center(loops[-2] + D))

    # —— 拇指：从掌心靠虎口的那一格长出来，搭在卷回来的指尖外面 ——
    U0 = [v[4], v[5], Hm, H0]
    U1 = [add(*p) for p in cfg['thumb'][0]]
    U2 = [add(*p) for p in cfg['thumb'][1]]
    for L, N in ((U0, U1), (U1, U2)):
        ref = center(L + N)
        for q in range(4):
            quad(L[q], L[(q + 1) % 4], N[(q + 1) % 4], N[q], ref)
    quad(U2[0], U2[1], U2[2], U2[3], center(U1 + U2))

    P = np.array(V)
    tris, shade = [], []
    for (a, b, c), ref, k in faces:
        t = P[[a, b, c]]
        nrm = np.cross(t[1] - t[0], t[2] - t[0])
        if nrm @ (t.mean(axis=0) - ref) < 0:
            a, b, c = a, c, b
            nrm = -nrm
        nrm = nrm / max(np.linalg.norm(nrm), 1e-9)
        tris.append((a, b, c))
        shade.append(float(np.clip(SIDE + (1 - SIDE) * nrm[1] + 0.03 * nrm[0], 0.70, 1.0)) * k)
    idx = np.array(tris)
    fur = np.minimum(fur_color(sheets, part.get('side', 'hand')) / SIDE, 255.0)
    grey = np.full((4, 4, 3), 128.0)
    return {'name': part['name'], 'bone': part['bone'], 'tris': P[idx] / px, 'uv': np.full((len(idx), 3, 2), 4.0), 'tile': np.zeros(len(idx), int),
            'tiles': [np.tile(fur, (8, 8, 1)), grey, grey], 'shade': np.array(shade), 'space': 'bone',
            'rings': np.stack([R0 / px, np.full((8, 3), 1e6)]), 'ring_s': np.array([0.0, 1.0]), 'rid': (idx >= 8).astype(int), 'loops': {},
            'info': dict(rings=2, tris=len(idx), s=(0, 0), wide=round(2.0 * hw, 1), deep=round(float(P[:, 2].max() - P[:, 2].min()), 1), stations=[])}
