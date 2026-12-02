"""三张设计稿各管一面（兽人造型第五版）。这里放和“哪张图”有关的公共部分：
  · 每张图的抠图掩膜、各部件在图上占哪一块（region）、哪些像素是它自己露在外面的（source）；
  · 一个部件沿自己的轴线量出来的“宽度曲线”（profile）；
  · 三张图画得不完全一样高，同一个部件在各张图上按特征线对齐（warp）。
正面图沿用第四版的量法（specs_body.py + body.build_body），这里只是把它的结果换成同样的格式。"""
import math
import numpy as np
from scipy import ndimage as ndi
import headlib
from headlib import poly_mask


class Sheet:
    """一张设计稿：原画、掩膜、各部件的形状和露在外面的像素（整张图大小的布尔数组）。"""

    def __init__(self, which, spec):
        self.which = which
        self.spec = spec
        self.art, fg = headlib.load_sheet(which)
        H, W = fg.shape
        full = (0, 0, W, H)
        mask = fg.copy()
        for poly in spec.get('mask_add', []):
            mask |= poly_mask(poly, full)
        for poly in spec.get('mask_cut', []):
            mask &= ~poly_mask(poly, full)
        self.mask = mask
        self.joints = spec['joints']
        self.px = spec['px']
        self.shape, self.source = {}, {}
        hidden = np.zeros_like(mask)
        for poly in spec.get('hide', []):
            hidden |= poly_mask(poly, full)
        shapes = {}
        for name in spec['order']:
            sh = mask & poly_mask(spec['polys'][name], full)
            split = spec.get('splits', {}).get(name)
            if split:  # 同一个多边形在关节处分成两段（大腿 / 小腿、袖子 / 袖口）：(上端关节, 分界的关节, 要上半段吗)，两段各多留一点好接上
                ja, jb, upper = split
                A, B = np.asarray(self.joints[ja], float), np.asarray(self.joints[jb], float)
                d = (B - A) / np.hypot(*(B - A))
                mg = spec.get('margin', 14.0)
                (cx, cy), (dx, dy) = ((B + mg * d), -d) if upper else ((B - mg * d), d)
                gy, gx = np.mgrid[0:H, 0:W]
                sh &= ((gx + 0.5 - cx) * dx + (gy + 0.5 - cy) * dy) > 0
            sh = ndi.binary_opening(sh, iterations=1)
            lab, n = ndi.label(sh)
            if n > 1:
                sz = ndi.sum(sh, lab, range(1, n + 1))
                sh = lab == (1 + int(np.argmax(sz)))
            shapes[name] = sh
        order = spec['order']
        allow = spec.get('allow', {})   # 同一件衣服的两块（裤子的上半截和两条裤腿）互相不算遮挡，颜色可以通用
        grow = spec.get('grow', {})     # 轮廓是毛茸茸的部件（尾巴）：多边形描不了那么准，它压着别人的范围放宽几个像素
        for i, name in enumerate(order):  # 排在后面的部件压着前面的：只能用没被压住的像素
            taken = hidden.copy()
            for other in order[i + 1:]:
                if other not in allow.get(name, ()):
                    taken |= ndi.binary_dilation(shapes[other], iterations=grow[other]) if other in grow else shapes[other]
            # 压着它的部件边上有一圈描边（画里的勾线、抗锯齿），也不要
            src = shapes[name] & ~ndi.binary_dilation(taken, iterations=2)
            # 被它压着的部件露在外面的那部分，和它交界的地方同样有一圈混色（多边形也描不了那么准）：让开几个像素
            behind = np.zeros_like(mask)
            for other in order[:i]:
                if other not in allow.get(name, ()) and name not in allow.get(other, ()):
                    behind |= shapes[other] & ~shapes[name]
            self.source[name] = src & ~ndi.binary_dilation(behind, iterations=spec.get('seam', 5))
            self.shape[name] = shapes[name]

    def joint(self, name):
        j = self.joints
        if name in j:
            return np.asarray(j[name], float)
        return np.asarray(j[name.rstrip('RL')], float)   # 侧面图左右共用


class FrontSheet:
    """正面图：部件的形状、露出来的像素、轴线都取自第四版的 body.build_body 的结果。"""

    which = 'front'

    def __init__(self, art, built):
        self.art = art
        self.px = built['rig'].px
        spec = built['spec']
        x0, y0, x1, y1 = spec['box']
        H, W = art.shape[:2]
        self.shape, self.source, self.axis = {}, {}, {}
        weapon = np.zeros((H, W), bool)
        for poly in spec.get('weapon', []):
            weapon |= poly_mask(poly, (0, 0, W, H))
        weapon = ndi.binary_dilation(weapon, iterations=4)
        under = set(spec.get('weapon_under', []))
        for part, sh, src in zip(spec['parts'], built['shapes'], built['sources']):
            for store, m in ((self.shape, sh), (self.source, src)):
                full = np.zeros((H, W), bool)
                full[y0:y1, x0:x1] = m
                store[part['name']] = full
            if part['name'] not in under:
                self.source[part['name']] &= ~weapon
            (ua, va, _), (ub, vb, _) = part['axis']
            self.axis[part['name']] = (np.array([ua, va], float), np.array([ub, vb], float))
        self.joints = {k: v[:2] for k, v in spec['joints'].items()}

    def joint(self, name):
        return np.asarray(self.joints[name], float)

    def set_axis(self, name, ja, jb):
        """换一根轴线量（袖口在第四版里是顺着上臂量的，放样时它挂在小臂上，要顺着小臂量）。"""
        self.axis[name] = (self.joint(ja), self.joint(jb))


def normal_of(which, a):
    """轴线方向 a（从父关节指向子关节）的法向，指向“正”的那一侧：
    背面图、正面图量的是左右，正的一侧是角色的右手边；侧面图量的是前后，正的一侧是角色的前面。"""
    if which == 'front':   # 正面图上角色的右手边在画面左边
        return np.array([-a[1], a[0]])
    return np.array([a[1], -a[0]])


class Profile:
    """一块形状沿轴线量出来的宽度曲线。s：沿轴线离 A 多远（像素）；lo/hi：这一截轮廓在法向上的两端。"""

    def __init__(self, which, shape, A, B, smooth=2.0):
        self.which = which
        self.A = np.asarray(A, float)
        d = np.asarray(B, float) - self.A
        self.a = d / max(float(np.hypot(*d)), 1e-9)
        self.n = normal_of(which, self.a)
        ys, xs = np.nonzero(shape)
        q = np.stack([xs + 0.5, ys + 0.5], axis=1) - self.A
        s, r = q @ self.a, q @ self.n
        self.s0 = int(math.floor(s.min()))
        b = (s - self.s0).astype(int)
        nb = int(b.max()) + 1
        lo, hi = np.full(nb, np.inf), np.full(nb, -np.inf)
        np.minimum.at(lo, b, r)
        np.maximum.at(hi, b, r)
        cnt = np.bincount(b, minlength=nb)
        ok = cnt >= 2
        k = np.arange(nb)
        lo, hi = np.interp(k, k[ok], lo[ok] - 0.5), np.interp(k, k[ok], hi[ok] + 0.5)
        if smooth:
            lo, hi = ndi.gaussian_filter1d(lo, smooth, mode='nearest'), ndi.gaussian_filter1d(hi, smooth, mode='nearest')
        self.lo, self.hi = lo, hi
        self.s1 = self.s0 + nb - 1

    def at(self, s):
        k = np.clip(np.asarray(s, float) - self.s0, 0, len(self.lo) - 1)
        i = np.arange(len(self.lo))
        return np.interp(k, i, self.lo), np.interp(k, i, self.hi)

    def pixel(self, s, r):
        """轴线坐标 → 这张图上的像素位置。"""
        s, r = np.asarray(s, float), np.asarray(r, float)
        return self.A + s[..., None] * self.a + r[..., None] * self.n

    def along(self, p):
        return float((np.asarray(p, float) - self.A) @ self.a)


def warp(s, k_from, k_to):
    """把一张图上沿轴线的位置换到另一张图上：特征线（knots）对特征线，中间按比例，两头照最近一段的比例延伸。
    只给一条特征线时不缩放，只对齐。"""
    s = np.asarray(s, float)
    kf, kt = np.asarray(k_from, float), np.asarray(k_to, float)
    if len(kf) == 1:
        return s - kf[0] + kt[0]
    if kf[0] > kf[-1]:      # 这张图上的轴线是倒着量的（第四版里躯干从胯往上量）：倒过来再插值
        kf, kt = kf[::-1], kt[::-1]
    out = np.interp(s, kf, kt)
    lo = s < kf[0]
    hi = s > kf[-1]
    out = np.where(lo, kt[0] + (s - kf[0]) * (kt[1] - kt[0]) / (kf[1] - kf[0]), out)
    out = np.where(hi, kt[-1] + (s - kf[-1]) * (kt[-1] - kt[-2]) / (kf[-1] - kf[-2]), out)
    return out


def fill_tile(crop, valid, a):
    """一个部件的小图：自己露在外面的像素照取，别的地方（被挡住的、轮廓以外的）用自己的颜色补。
    先顺着“垂直于轴线”的方向补（腰带这种横着的一道才能绕过去），补不到的再取最近的。"""
    if valid.sum() < 12:
        return crop.copy()
    ang = abs(math.degrees(math.atan2(a[0], a[1])))      # 轴线偏离竖直多少度
    samp = (3.0, 1.0) if min(ang, 180 - ang) < 32 else ((1.0, 3.0) if abs(ang - 90) < 32 else (1.0, 1.0))
    idx = ndi.distance_transform_edt(~valid, sampling=samp, return_distances=False, return_indices=True)
    return crop[idx[0], idx[1]]


class SideRig:
    """侧面图的画面 ↔ 身架坐标（浮雕部件用：脚、尾巴）。画面右边是角色的前面，朝观众的方向是角色的右手边。没有俯角。"""

    toward = np.array([0.0, 0.0, 1.0])   # 观众在身架坐标的哪个方向

    def __init__(self, origin, px):
        self.o = np.array([origin[0], -origin[1], 0.0])
        self.px = px

    def cam(self, uv, w):
        """画面上的点 + 朝观众（角色右手边）多少像素 → 相机坐标。"""
        uv = np.asarray(uv, float)
        return np.stack([uv[..., 0], -uv[..., 1], np.broadcast_to(np.asarray(w, float), uv[..., 0].shape)], axis=-1)

    def to_rig(self, cam):
        return (np.asarray(cam, float) - self.o) / self.px     # 相机的 x、y、z 正好就是 前、上、右

    def joint(self, uv):
        return self.to_rig(self.cam(np.asarray(uv, float), 0.0))


class BackRig:
    """背面图的画面 ↔ 身架坐标（浮雕部件用：背上的箭袋）。画面右边是角色的右手边，朝观众的方向是角色的背后。没有俯角。"""

    toward = np.array([-1.0, 0.0, 0.0])

    def __init__(self, origin, px):
        self.o = np.array([origin[0], -origin[1], 0.0])
        self.px = px

    def cam(self, uv, w):
        """画面上的点 + 朝观众（角色背后）多少像素 → 相机坐标。"""
        uv = np.asarray(uv, float)
        return np.stack([uv[..., 0], -uv[..., 1], np.broadcast_to(np.asarray(w, float), uv[..., 0].shape)], axis=-1)

    def to_rig(self, cam):
        q = (np.asarray(cam, float) - self.o) / self.px
        return np.stack([-q[..., 2], q[..., 1], q[..., 0]], axis=-1)

    def joint(self, uv):
        return self.to_rig(self.cam(np.asarray(uv, float), 0.0))
