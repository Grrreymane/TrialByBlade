"""把设计稿上的身体拆成部件，每个部件从原画“鼓”成一块立体的面片（兽人造型第四版的身体）。

和头不一样，身体的姿势不对称，没法靠左右对称算深度，所以：
  · 骨架：在设计稿上量出各关节的位置，前后位置按“骨头长度固定”推出来（画面里显得短的那段就是朝前或朝后斜）。
  · 部件：每个部件给一个多边形（包含被别的部件挡住的部分），按设计稿里谁压着谁的顺序排。正面贴原画，被挡住的地方
    用自己看得见的颜色往里补；四肢和躯干是管状（横截面是椭圆），手、脚、尾巴按离轮廓的远近鼓起来；
    背面按行取左右两端的颜色横着补过去。前后关系见 layer_parts。
  · 输出的顶点在“身架坐标”（米，x 朝前、y 朝上、z 朝角色右手边，原点在两脚之间的地面），
    游戏里摆出设计稿的姿势后再换算到各根骨头自己的坐标。
"""
import math
import numpy as np
from scipy import ndimage as ndi
from skimage import measure
from headlib import poly_mask, triangulate


def light_mask(fg, diff, box, thr=3.5):
    """浅色的毛压在深色的地面阴影上：只认“比背景亮”的像素。"""
    x0, y0, x1, y1 = box
    lum = ndi.gaussian_filter(diff[y0:y1, x0:x1] @ np.array([0.3, 0.59, 0.11]), 0.8)
    m = ndi.binary_opening(ndi.binary_fill_holes(ndi.binary_closing(lum > thr, iterations=2)), iterations=1)
    lab, n = ndi.label(m)
    if n:
        sz = ndi.sum(m, lab, range(1, n + 1))
        m = lab == (1 + int(np.argmax(sz)))
    return m


class Rig:
    """设计稿画面 ↔ 身架坐标。origin：两脚之间地面在画面上的位置；px：多少像素一米；eps：画面的俯角。"""

    def __init__(self, origin, px, eps=8.0):
        e = math.radians(eps)
        self.o = np.array([origin[0], -origin[1], 0.0])
        self.px = px
        self.up = np.array([0.0, math.cos(e), math.sin(e)])
        self.right = np.array([-1.0, 0.0, 0.0])
        self.fwd = np.cross(self.up, self.right)

    def to_rig(self, cam):
        q = np.asarray(cam, float) - self.o
        return np.stack([q @ self.fwd, q @ self.up, q @ self.right], axis=-1) / self.px

    def cam(self, uv, f):
        """画面上的点 (u, v) + 朝前的偏移 f（像素，按竖直站立的身架算）→ 相机坐标。
        画面有俯角，竖直的一条线在相机坐标里越高越靠前，这里把它折算进去。"""
        uv = np.asarray(uv, float)
        y = -uv[..., 1]
        z = (np.asarray(f, float) + self.fwd[1] * -(y - self.o[1])) / self.fwd[2]
        return np.stack([uv[..., 0], y, np.broadcast_to(z, uv[..., 0].shape)], axis=-1)

    def joint(self, uvz):
        return self.to_rig(self.cam(np.asarray(uvz[:2], float), uvz[2]))

    def f_of(self, uv, z):
        """cam 的反过来：画面上的点 + 相机坐标里的 z → 朝前的偏移 f。"""
        uv = np.asarray(uv, float)
        return np.asarray(z, float) * self.fwd[2] + self.fwd[1] * (-uv[..., 1] - self.o[1])


def _contour(mask, origin):
    soft = ndi.gaussian_filter(np.pad(mask, 3).astype(float), 0.7)
    cs = measure.find_contours(soft, 0.5)
    c = max(cs, key=len)
    pts = np.stack([c[:, 1] - 3 + origin[0] + 0.5, c[:, 0] - 3 + origin[1] + 0.5], axis=1)
    if np.allclose(pts[0], pts[-1]):
        pts = pts[:-1]
    p = measure.approximate_polygon(np.vstack([pts, pts[:1]]), 0.45)[:-1]
    out = []
    for i in range(len(p)):
        a, b = p[i], p[(i + 1) % len(p)]
        n = max(1, int(math.ceil(np.hypot(*(b - a)) / 6.5)))
        for k in range(n):
            out.append(a + (b - a) * k / n)
    return np.asarray(out)


def plan_part(part, shape, box):
    """一个部件的形状：轮廓、三角网、每个点的厚度和“中间那层”的前后位置（都还在画面坐标里，前后用像素）。"""
    x0, y0, x1, y1 = box
    ys, xs = np.nonzero(shape)
    pad = 6
    bx0, by0 = max(xs.min() - pad, 0), max(ys.min() - pad, 0)
    bx1, by1 = min(xs.max() + pad + 1, shape.shape[1]), min(ys.max() + pad + 1, shape.shape[0])
    M = shape[by0:by1, bx0:bx1]
    org = (x0 + bx0, y0 + by0)
    rim = _contour(M, org)
    step = part.get('step') or float(np.clip(math.sqrt(M.sum()) / 11.0, 8.0, 18.0))
    P, T = triangulate(rim, step)
    dist = ndi.distance_transform_edt(np.pad(M, 1))[1:-1, 1:-1]
    smp = lambda g, uv: ndi.map_coordinates(g, [uv[:, 1] - org[1] - 0.5, uv[:, 0] - org[0] - 0.5], order=1, mode='nearest')
    (ua, va, za), (ub, vb, zb) = part['axis']
    ax = np.array([ub - ua, vb - va], float)
    alen = max(float(np.hypot(*ax)), 1e-6)
    au = ax / alen
    gy, gx = np.nonzero(M)
    guv = np.stack([gx + org[0] + 0.5, gy + org[1] + 0.5], axis=1)
    R = min(part.get('round', 40.0), max(dist.max(), 2.0))
    tubular = part.get('shape', 'tube') in ('tube', 'blade')
    if tubular:
        # 管状：沿骨头方向一段一段看，每一段的横截面是个椭圆（宽度取自轮廓，厚度不超过 thick）。
        # 两头不收尖（收尖的话胳膊一转就成了一片刀刃），用一圈侧壁封口。
        def sr(uv):
            q = uv - [ua, va]
            return q @ au, q[:, 0] * au[1] - q[:, 1] * au[0]
        gs_, gr_ = sr(guv)
        s0 = int(math.floor(gs_.min()))
        bins = (gs_ - s0).astype(int)
        nb = bins.max() + 1
        rmin, rmax = np.full(nb, np.inf), np.full(nb, -np.inf)
        np.minimum.at(rmin, bins, gr_)
        np.maximum.at(rmax, bins, gr_)
        ok = np.isfinite(rmin)
        xs_ = np.arange(nb)
        rmin, rmax = np.interp(xs_, xs_[ok], rmin[ok]), np.interp(xs_, xs_[ok], rmax[ok])
        sm = part.get('smooth', 4.0)
        half = ndi.gaussian_filter1d((rmax - rmin) / 2 + 0.5, sm, mode='nearest')
        cen = ndi.gaussian_filter1d((rmax + rmin) / 2, sm, mode='nearest')
        rho = part.get('rho', 1.0)

        def thickness(uv):
            s_, r_ = sr(uv)
            k = np.clip(s_ - s0, 0, nb - 1)
            h = np.interp(k, xs_, half)
            c = np.interp(k, xs_, cen)
            x_ = np.clip(np.abs(r_ - c) / h, 0, 1)
            # 刀刃：横截面是菱形（中间一道脊）；其余是椭圆
            t_ = np.minimum(part['thick'], rho * h) * ((1 - x_) if part.get('shape') == 'blade' else np.sqrt(1 - x_ ** 2))
            if part.get('taper'):  # (收细的长度, 最细处剩几成)：靠近骨头 B 端的那一段
                span, least = part['taper']
                w = np.clip((alen - s_) / span, 0, 1)
                t_ = t_ * (least + (1 - least) * w * w * (3 - 2 * w))
            return t_
    else:
        edge = part.get('edge', 0.0)  # 轮廓边上留几成厚度（拳头这种一块一块的东西，边上不是薄片；握着的兵器才不会从边上露出来）

        def thickness(uv):
            d_ = np.maximum(smp(dist, uv) - 0.5, 0)
            t_ = np.minimum(d_, R) / R
            return part['thick'] * (edge + (1 - edge) * np.sqrt(np.clip(1 - (1 - t_) ** 2, 0, 1)))
    thick = thickness(P)
    if not tubular:
        thick[:len(rim)] = part['thick'] * part.get('edge', 0.0)
    # 中间那层的深度：沿骨头方向在两端关节的深度之间插值
    zs = lambda uv: za + np.clip(((uv - [ua, va]) @ ax) / (alen * alen), -0.4, 1.4) * (zb - za) + part.get('push', 0.0)
    return dict(P=P, T=T, rim=rim, step=step, thick=thick, zmid=zs(P), org=org, M=M, dist=dist, bbox=(bx0, by0, bx1, by1),
                gy=gy + by0, gx=gx + bx0, pix_mid=zs(guv), pix_thick=thickness(guv), lift=0.0, zfront=None)


def finish_part(part, plan, source, art, box, rig):
    """形状定了以后：出三角形（身架坐标）、贴图坐标（相对自己的两张小图）、两张小图（正面、背面）。"""
    x0, y0, x1, y1 = box
    P, T, rim, thick, org, M, dist = (plan[k] for k in ('P', 'T', 'rim', 'thick', 'org', 'M', 'dist'))
    bx0, by0, bx1, by1 = plan['bbox']
    zmid = plan['zmid'] + plan['lift']
    zf = zmid + thick * part.get('front', 1.0) if plan['zfront'] is None else plan['zfront']
    front = rig.to_rig(rig.cam(P, zf))
    back = rig.to_rig(rig.cam(P, zmid - thick * part.get('back', 1.0)))

    def orient(V3, T, sign):
        n = np.cross(V3[T[:, 1]] - V3[T[:, 0]], V3[T[:, 2]] - V3[T[:, 0]])
        flip = ((n @ getattr(rig, 'toward', np.array([1.0, 0.0, 0.0]))) * sign) < 0  # 朝观众的那一面在外（正面图的观众在 +x）
        T = T.copy()
        T[flip] = T[flip][:, ::-1]
        return T

    Tf, Tb = orient(front, T, 1), orient(back, T, -1)
    # 贴图：正面是原画，自己看得见的部分往外、往被挡住的地方补
    crop = art[y0 + by0:y0 + by1, x0 + bx0:x0 + bx1]
    src = source[by0:by1, bx0:bx1]
    valid = ndi.binary_erosion(src, iterations=part.get('erode', 2))
    if valid.sum() < 12:
        valid = src if src.sum() >= 4 else M
    idx = ndi.distance_transform_edt(~valid, return_distances=False, return_indices=True)
    tile_f = crop[idx[0], idx[1]]
    mode = part.get('fill', 'rows')
    if mode == 'rim':
        band = valid & (dist <= part.get('band', 5.0))
        if band.sum() < 8:
            band = valid
        idx = ndi.distance_transform_edt(~band, return_distances=False, return_indices=True)
        tile_b = crop[idx[0], idx[1]]
    else:
        v, c = (valid, crop) if mode == 'rows' else (valid.T, crop.transpose(1, 0, 2))
        tile_b = np.zeros_like(c)
        have = np.zeros(v.shape[0], bool)
        xs_ = np.arange(v.shape[1])
        for r in range(v.shape[0]):
            cols_ = np.nonzero(v[r])[0]
            if len(cols_) < 2:
                continue
            a, b = cols_[0], cols_[-1]
            k = max(1, len(cols_) // 3)
            ca, cb = np.median(c[r, cols_[:k]], axis=0), np.median(c[r, cols_[-k:]], axis=0)
            w = np.clip((xs_ - a) / max(b - a, 1), 0, 1)[:, None]
            tile_b[r] = ca * (1 - w) + cb * w
            have[r] = True
        if have.any():  # 没有可取的行，用最近的有的那行
            near = ndi.distance_transform_edt(~have, return_distances=False, return_indices=True)[0]
            tile_b = tile_b[near]
        else:
            tile_b[:] = np.median(crop[valid], axis=0)
        if mode != 'rows':
            tile_b = tile_b.transpose(1, 0, 2)
    tile_b = ndi.gaussian_filter(tile_b, (1.5, 1.5, 0)) * part.get('back_shade', 0.9)
    if mode == 'same':  # 两面一样（刀刃、枪头、布条）
        tile_b = tile_f.copy()
    if part.get('flat'):
        fu, fv = part['flat']
        flat = np.median(art[int(fv) - 3:int(fv) + 4, int(fu) - 3:int(fu) + 4].reshape(-1, 3), axis=0)
        tile_f = np.broadcast_to(flat, tile_f.shape).copy()
        tile_b = tile_f * part.get('back_shade', 0.9)
    uv = np.stack([P[:, 0] - org[0], P[:, 1] - org[1]], axis=1)
    n = len(rim)
    i0 = np.arange(n)
    i1 = (i0 + 1) % n
    wall = np.maximum(thick[i0], thick[i1]) > 0.4
    i0, i1 = i0[wall], i1[wall]
    wt = np.concatenate([np.stack([front[i0], front[i1], back[i1]], axis=1), np.stack([front[i0], back[i1], back[i0]], axis=1)])
    wuv = np.concatenate([np.stack([uv[i0], uv[i1], uv[i1]], axis=1), np.stack([uv[i0], uv[i1], uv[i0]], axis=1)])
    return {
        'bone': part['bone'], 'name': part['name'],
        'tris': np.vstack([front[Tf], back[Tb], wt]),
        'uv': np.vstack([uv[Tf], uv[Tb], wuv]), 'tile': np.concatenate([np.zeros(len(Tf), int), np.ones(len(Tb), int), np.zeros(len(wt), int)]),
        'tiles': [tile_f, tile_b],
    }


def relief_part(part, shape, source, art, box, rig):
    """单独一块浮雕（兵器上取自设计稿的那些部件用）。"""
    return finish_part(part, plan_part(part, shape, box), source, art, box, rig)


def layer_parts(parts, plans, shape):
    """前后关系。部件是按设计稿里“谁压着谁”排的：后面的部件在画面里重叠的地方必须真的更靠前。分两步：
    1. 后面的部件要是连前面部件的“中间那层”都压不住（关节的前后位置估得太靠后了），整体往前挪到压得住为止。
       只和重叠得够多的部件比，挪多少看重叠处的九成像素。正常情况下不用挪——挪了，这块面片就偏离它的骨头了。
    2. 被压在下面的部件，正面在重叠的地方让到上面那块的后面去（那里本来就看不见）。最多让到自己的中间层。
       这样摆成设计稿的站姿时，每个像素露出来的都是该露的那块；胳膊腿也都还包在各自的骨头外面。"""
    mids = {}
    for part, pl in zip(parts, plans):
        gz = pl['pix_mid'] + pl['pix_thick'] * part.get('front', 1.0)
        lift, why = 0.0, None
        if not part.get('hidden'):
            for name, arr in mids.items():
                b = arr[pl['gy'], pl['gx']]
                over = np.isfinite(b)
                if over.sum() < max(120, 0.03 * len(b)):
                    continue
                need = float(np.percentile(b[over] - gz[over], 90) + 1.0)
                if need > lift:
                    lift, why = need, name
            lift = float(np.clip(lift, 0.0, part.get('max_push', 60.0)))
            arr = np.full(shape, np.nan)
            arr[pl['gy'], pl['gx']] = pl['pix_mid'] + lift
            mids[part['name']] = arr
        pl['lift'] = lift
        part['_lift'], part['_why'] = round(lift, 1), why
    ceiling = np.full(shape, np.inf)
    gap = 2.0
    for part, pl in zip(parts[::-1], plans[::-1]):
        f = part.get('front', 1.0)
        mid, fr = pl['pix_mid'] + pl['lift'], pl['pix_mid'] + pl['lift'] + pl['pix_thick'] * f
        vmid = pl['zmid'] + pl['lift']
        vfr = vmid + pl['thick'] * f
        r = int(math.ceil(pl['step'] * 0.75))
        near = ndi.minimum_filter(ceiling, size=2 * r + 1, mode='nearest')  # 网格比像素粗，让的范围放宽一圈
        x0, y0 = pl['org'][0] - pl['bbox'][0], pl['org'][1] - pl['bbox'][1]
        vy = np.clip((pl['P'][:, 1] - y0).astype(int), 0, shape[0] - 1)
        vx = np.clip((pl['P'][:, 0] - x0).astype(int), 0, shape[1] - 1)
        if part.get('hidden'):  # 关节上补缝的球：整个压扁到后面去也行
            floor_v = vmid - pl['thick'] * part.get('back', 1.0) + 1.0
            pl['zfront'] = np.maximum(np.minimum(vfr, near[vy, vx] - gap), np.minimum(floor_v, vfr))
            continue
        pl['zfront'] = np.maximum(np.minimum(vfr, near[vy, vx] - gap), np.minimum(vmid + 0.5, vfr))
        fr = np.maximum(np.minimum(fr, near[pl['gy'], pl['gx']] - gap), np.minimum(mid + 0.5, fr))
        part['_dent'] = round(float((pl['pix_mid'] + pl['lift'] + pl['pix_thick'] * f - fr).max()), 1)
        ceiling[pl['gy'], pl['gx']] = np.minimum(ceiling[pl['gy'], pl['gx']], fr)
        part['_front'] = (pl['gy'], pl['gx'], fr)


def build_body(spec, art, fg, diff, head_mask_full=None):
    """spec 见 specs_body.py。返回各部件的面片、贴图小图，以及换算成身架坐标的关节。"""
    box = spec['box']
    x0, y0, x1, y1 = box
    mask = fg.copy()
    for b in spec.get('light_fix', []):
        mask[b[1]:b[3], b[0]:b[2]] = light_mask(fg, diff, b)
    for poly in spec.get('mask_cut', []):
        mask[y0:y1, x0:x1] &= ~poly_mask(poly, box)
    for poly in spec.get('mask_add', []):
        mask[y0:y1, x0:x1] |= poly_mask(poly, box)
    for poly in spec.get('weapon', []):  # 兵器压着的地方也算身体的形状（颜色另补），不然会留一道缝
        mask[y0:y1, x0:x1] |= poly_mask(poly, box)
    figure = mask[y0:y1, x0:x1]
    rig = Rig(spec['origin'], spec['px'], spec.get('eps', 8.0))
    spec = dict(spec, parts=[p for p in spec['parts'] if not p.get('skip')])
    shapes = [figure & poly_mask(p['poly'], box) for p in spec['parts']]
    for clip, sh in zip([p.get('clip') for p in spec['parts']], shapes):
        if clip:  # 半平面裁剪：[(点), (保留的方向)]
            (cx, cy), (dx, dy) = clip
            gy, gx = np.mgrid[y0:y1, x0:x1]
            sh &= ((gx + 0.5 - cx) * dx + (gy + 0.5 - cy) * dy) > 0
    shapes = [ndi.binary_opening(sh, iterations=2) for sh in shapes]  # 去掉细条（兵器边上的残片之类）
    taken = np.zeros_like(figure)
    for poly in spec.get('weapon', []):
        taken |= poly_mask(poly, box)
    for name in spec.get('weapon_under', []):  # 这些部件压在兵器前面：它们自己的像素照取
        taken &= ~shapes[[q['name'] for q in spec['parts']].index(name)]
    if head_mask_full is not None:
        taken |= head_mask_full[y0:y1, x0:x1]
    sources = [None] * len(shapes)
    for i in range(len(spec['parts']) - 1, -1, -1):  # 从最前面的部件开始，后面的只能用没被挡住的像素
        sh = shapes[i]
        lab, n = ndi.label(sh)
        if n > 1:
            sz = ndi.sum(sh, lab, range(1, n + 1))
            sh = lab == (1 + int(np.argmax(sz)))
            shapes[i] = sh
        sources[i] = sh & ~taken
        taken |= sh
    plans = [plan_part(p, shapes[i], box) for i, p in enumerate(spec['parts'])]
    layer_parts(spec['parts'], plans, figure.shape)
    parts = [finish_part(p, plans[i], sources[i], art, box, rig) for i, p in enumerate(spec['parts'])]
    joints = {k: rig.joint(v).round(4).tolist() for k, v in spec['joints'].items()}
    return {'parts': parts, 'joints': joints, 'rig': rig, 'shapes': shapes, 'sources': sources, 'figure': figure, 'mask': mask, 'spec': spec}
