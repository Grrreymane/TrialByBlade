"""脚（爪子）。不是竖着的筒：脚踝那一圈（接着小腿的最后一圈）往下到脚跟、往前拐成脚背和脚掌，前头长出几个脚趾，趾尖是爪子。
整只脚是一个连着的网格，和小腿共用脚踝那一圈。

为什么单独写：筒是“一圈一圈往下摞”的，脚却是往前伸的——拿筒来做，脚背就成了从脚踝一直斜到趾尖的一块坡，趾头分不出来；
贴图也只能把侧面图那一小块抻到四个面上，抻出来全是竖道。设计稿上的脚本身没有花纹，只有一种毛色、几个小面的明暗和深色的爪子，
所以这里不贴图：毛色从侧面图的脚上取，每个小面的明暗按它朝哪边算（朝上亮、朝下暗），趾缝里再压暗一点，爪子是深色。

尺寸都在 specs_views.py 的 paw 里（像素，430 像素 = 1 米）；坐标是脚那根骨头自己的：x 朝脚尖、y 朝上、z 朝角色右手边，原点在脚踝。"""
import math
import numpy as np


SIDE = 0.93     # 竖着的面的明暗（朝上的面是 1）


def fur_color(sheets, key='foot'):
    """脚的毛色：侧面图上脚那一块里偏亮的那部分的平均色（最亮的高光和暗面、爪子都不算）。"""
    side = sheets['side']
    c = side.art[side.source[key]]
    lum = c @ np.array([0.299, 0.587, 0.114])
    lo, hi = np.percentile(lum, [55, 92])
    return c[(lum >= lo) & (lum <= hi)].mean(axis=0)


def build(part, sheets, ground):
    """part['ring0']：脚踝那一圈 8 个点（米，脚的坐标；顺序：右后角、右中、右前角、前中、左前角、左中、左后角、后中）。
    ground：地面在脚的坐标里的 y（像素，负的）。返回的部件和 lowpoly.build_tube 的一个格式。"""
    cfg = part['paw']
    px = sheets['back'].px
    R0 = np.asarray(part['ring0'], float) * px
    zc = float(R0[:, 2].mean())
    V = [list(v) for v in R0]
    r0 = list(range(8))

    def add(x, h, z):
        V.append([x, ground + h, zc + z])
        return len(V) - 1

    hx, hw = cfg['heel']            # 脚跟：最后面的 x、半宽
    mx, mh, mw = cfg['mid']         # 脚侧面中间的点：x、离地高、半宽
    ix, ih, iw = cfg['instep']      # 脚背上的三个点：x、离地高、半宽
    r1 = [add(hx + 4, 0, hw), add(mx, mh, mw), add(ix, ih, iw), add(ix + 2, ih + 3, 0), add(ix, ih, -iw), add(mx, mh, -mw), add(hx + 4, 0, -hw), add(hx, 0, 0)]
    n = cfg['toes']
    assert n % 2 == 0, '脚趾的个数要是双数（脚背正中那个点左右各带一半）'
    kx, kh = cfg['knuckle']         # 趾根：x、顶上离地多高
    tw = cfg['toe_half']            # 趾根处整只脚的半宽
    zs = np.linspace(tw, -tw, n + 1)                 # 从右到左 n+1 条分界
    edge = lambda i: 1.0 if i in (0, n) else 0.0     # 最外面两条：低一点、靠后一点
    T = [add(kx - 4 * edge(i), kh - 7 * edge(i) + (1 if i == n // 2 else 0), zs[i]) for i in range(n + 1)]
    Bt = [add(kx - 4, 0, zs[i]) for i in range(n + 1)]

    faces = []          # (三个顶点, 朝外的参照点, 这个面的明暗要另乘多少, 是不是爪子)
    body_ref = np.array([(hx + kx) / 2, ground + mh, zc])

    def quad(a, b, c, d, ref, k=1.0, claw=False):
        P = np.array([V[a], V[b], V[c], V[d]])
        if np.linalg.norm(P[0] - P[2]) <= np.linalg.norm(P[1] - P[3]):       # 沿短的那条对角线切
            faces.extend([((a, b, c), ref, k, claw), ((a, c, d), ref, k, claw)])
        else:
            faces.extend([((a, b, d), ref, k, claw), ((b, c, d), ref, k, claw)])

    def tri(a, b, c, ref, k=1.0, claw=False):
        faces.append(((a, b, c), ref, k, claw))

    # 脚踝 → 脚跟 / 脚背那一圈
    for k in range(8):
        quad(r0[k], r0[(k + 1) % 8], r1[(k + 1) % 8], r1[k], body_ref)
    # 那一圈 → 趾根（上面一排 n+1 个点，下面一排 n+1 个点）。左右对称着连。
    h = n // 2
    for (c, m, c2, row) in ((r1[2], r1[3], r1[4], T), (r1[0], r1[7], r1[6], Bt)):       # 上面（脚背）、下面（脚底）
        tri(c, row[0], row[1], body_ref)
        tri(c, row[1], m, body_ref)
        for i in range(1, h):
            tri(m, row[i], row[i + 1], body_ref)
        tri(c2, row[n], row[n - 1], body_ref)
        tri(c2, row[n - 1], m, body_ref)
        for i in range(n - 1, h, -1):
            tri(m, row[i], row[i - 1], body_ref)
    for (lo, mid, hi, t, b) in ((r1[0], r1[1], r1[2], T[0], Bt[0]), (r1[6], r1[5], r1[4], T[n], Bt[n])):   # 右侧、左侧
        tri(lo, mid, b, body_ref)
        tri(mid, t, b, body_ref)
        tri(mid, hi, t, body_ref)
    n_body = len(faces)             # 前面这些面是脚掌、脚背、脚跟；后面的是脚趾
    # 脚趾：从趾根的每一格往前长——趾肚、趾尖、爪根三圈，最后收到爪尖一个点
    L, gap = cfg['toe_len'], cfg.get('gap', 3.0)
    for i in range(n):
        outer = 1.0 if i in (0, n - 1) else 0.0
        zm, half = (zs[i] + zs[i + 1]) / 2, (zs[i] - zs[i + 1]) / 2
        phi = math.radians(cfg.get('splay', 8.0) * ((n - 1) / 2 - i) / ((n - 1) / 2))
        d, lat = np.array([math.cos(phi), math.sin(phi)]), np.array([-math.sin(phi), math.cos(phi)])
        ln = L * (1 - 0.14 * outer)

        def loop(dist, w, top, bot):
            c = np.array([kx - 2, zm]) + dist * d
            a, b = c + w * lat, c - w * lat
            return [add(a[0], top, a[1]), add(b[0], top, b[1]), add(b[0], bot, b[1]), add(a[0], bot, a[1])]     # 右上、左上、左下、右下

        base = [T[i], T[i + 1], Bt[i + 1], Bt[i]]
        M = loop(0.42 * ln, half - gap / 2, kh - 3 - 4 * outer, 0.0)
        F = loop(0.80 * ln, half * 0.62, kh * 0.5 - 2 * outer, 0.0)
        C = loop(0.84 * ln, half * 0.24, 9.0, 1.5)
        tip_c = np.array([kx - 2, zm]) + (ln + 2.0) * d
        tip = add(tip_c[0], 1.0, tip_c[1])
        ref = np.mean([V[v] for v in M], axis=0)
        for A, B_ in ((base, M), (M, F), (F, C)):
            for k in range(4):
                groove = (k == 1 and i < n - 1) or (k == 3 and i > 0)        # 朝着旁边那个脚趾的面：趾缝
                quad(A[k], A[(k + 1) % 4], B_[(k + 1) % 4], B_[k], ref, 0.82 if groove else 1.0)
        for k in range(4):
            tri(C[k], C[(k + 1) % 4], tip, ref, claw=True)

    P = np.array(V)
    tris, shade = [], []
    body_k = cfg.get('body', 1.0)   # 脚掌、脚背比脚趾暗多少（狼：设计稿上脚趾是浅一号的灰）
    for fi, ((a, b, c), ref, k, claw) in enumerate(faces):
        if fi < n_body:
            k = k * body_k
        t = P[[a, b, c]]
        nrm = np.cross(t[1] - t[0], t[2] - t[0])
        if nrm @ (t.mean(axis=0) - ref) < 0:
            a, b, c = a, c, b
            nrm = -nrm
        nrm = nrm / max(np.linalg.norm(nrm), 1e-9)
        tris.append((a, b, c))
        shade.append(cfg.get('claw', 0.4) if claw else float(np.clip(SIDE + (1 - SIDE) * nrm[1] + 0.03 * nrm[0], 0.70, 1.0)) * k)
    idx = np.array(tris)
    # 竖着的面正好是量出来的毛色（和上面小腿的颜色接得上），朝上的面比它亮一点
    fur = np.minimum((np.asarray(cfg['fur'], float) if 'fur' in cfg else fur_color(sheets, part.get('side', 'foot'))) / SIDE, 255.0)     # fur：毛色直接给
    grey = np.full((4, 4, 3), 128.0)
    return {'name': part['name'], 'bone': part['bone'], 'tris': P[idx] / px, 'uv': np.full((len(idx), 3, 2), 4.0), 'tile': np.zeros(len(idx), int),
            'tiles': [np.tile(fur, (8, 8, 1)), grey, grey], 'shade': np.array(shade), 'space': 'bone',
            'rings': np.stack([R0 / px, np.full((8, 3), 1e6)]), 'ring_s': np.array([0.0, 1.0]), 'rid': (idx >= 8).astype(int), 'loops': {},
            'info': dict(rings=2, tris=len(idx), s=(0, 0), wide=round(2.0 * tw, 1), deep=round(float(P[:, 0].max() - P[:, 0].min()), 1), stations=[])}
