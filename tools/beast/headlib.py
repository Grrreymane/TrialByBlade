"""把设计稿上的一个头变成立体网格 + 贴图（兽人造型第四版）。

做法：脸左右对称，所以 3/4 侧面图里每一对左右对应的点都能算出确切的前后位置；
中线上的点落在对称面上，同样能算。近侧半个头按这些点插值出一张“从画面看过去的高度图”，
再对着对称面镜像出另一半。表面直接贴设计稿：画里看得见的地方就是原画，看不见的一侧用镜像，
后脑勺用轮廓边上的颜色往里延伸。

坐标：画面 (u 右, v 下)，像素中心在 +0.5；相机系 X=u, Y=-v, Z 朝观众。
头部系：x 朝前（鼻尖方向）, y 朝上, z 朝角色右手边 —— 和游戏里人物骨架的约定一致。"""
import os, math
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from scipy.interpolate import RBFInterpolator
from scipy.spatial import Delaunay, cKDTree
from skimage import measure
from matplotlib.path import Path

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(HERE, '../../assets/design/sheet.png')
ART_BACK = os.path.join(HERE, '../../assets/design/back.png')   # 用户后来给的背面设计稿（同样大小、同样比例）


def load_art(path=None):
    return np.asarray(Image.open(path or ART).convert('RGB')).astype(np.float64)


ART_SIDE = os.path.join(HERE, '../../assets/design/side.png')   # 侧面设计稿（角色朝画面右边，看到的是右侧身）
SHEETS = {'front': ART, 'back': ART_BACK, 'side': ART_SIDE}


def load_sheet(which):
    """一张设计稿和它的抠图掩膜。which: front / back / side。（背面、侧面的掩膜由 make_mask_sheet.py 生成。）"""
    return load_art(SHEETS[which]), np.load(os.path.join(HERE, 'mask.npy' if which == 'front' else 'mask_%s.npy' % which))


def load_back():
    return load_sheet('back')


def background_diff(a, fg):
    """每个像素和“平滑背景”的差。背景是带一点明暗变化的灰褐色，用二维多项式拟合。"""
    H, W, _ = a.shape
    sure = ~ndi.binary_dilation(fg, iterations=12)
    ys, xs = np.nonzero(sure)
    sel = np.random.RandomState(1).choice(len(ys), 60000, replace=False)
    basis = lambda x, y: np.stack([x**i * y**j for i in range(5) for j in range(5 - i)], axis=-1)
    B = basis(xs[sel] / W * 2 - 1, ys[sel] / H * 2 - 1)
    gx, gy = np.meshgrid(np.arange(W) / W * 2 - 1, np.arange(H) / H * 2 - 1)
    BB = basis(gx, gy)
    return np.stack([a[..., c] - BB @ np.linalg.lstsq(B, a[ys[sel], xs[sel], c], rcond=None)[0] for c in range(3)], axis=-1)


def refine_mask(fg, diff, box, thr=5.0):
    """浅色的毛边和背景几乎一个颜色，灌水法会漏掉；在 box 里按“和背景的差”补回来。"""
    x0, y0, x1, y1 = box
    d = np.abs(ndi.gaussian_filter(diff, (0.8, 0.8, 0))).max(axis=2)
    m = (d[y0:y1, x0:x1] > thr) | fg[y0:y1, x0:x1]
    m = ndi.binary_opening(ndi.binary_fill_holes(ndi.binary_closing(m, iterations=2)), iterations=1)
    lab, n = ndi.label(m)
    sz = ndi.sum(m, lab, range(1, n + 1))
    out = fg.copy()
    out[y0:y1, x0:x1] = lab == (1 + int(np.argmax(sz)))
    return out


def poly_mask(poly, box, scale=1):
    x0, y0, x1, y1 = box
    im = Image.new('L', (int((x1 - x0) * scale), int((y1 - y0) * scale)), 0)
    ImageDraw.Draw(im).polygon([((x - x0) * scale, (y - y0) * scale) for x, y in poly], fill=255)
    return np.asarray(im) > 0


def resample(poly, step):
    """沿折线按固定步长取点（保留首尾）。"""
    p = np.asarray(poly, float)
    seg = np.hypot(*np.diff(p, axis=0).T)
    s = np.concatenate([[0], np.cumsum(seg)])
    n = max(2, int(round(s[-1] / step)) + 1)
    t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])], axis=1)


class Frame:
    """对称面和头部坐标系。theta：头朝画面右侧转过去的角度；tilt：左右对应点连线在画面里的斜率。"""

    def __init__(self, origin, theta, tilt=0.0, eps=8.0, pitch=0.0):
        th = math.radians(theta)
        c, s = 1 / math.hypot(1, tilt), tilt / math.hypot(1, tilt)
        self.n = np.array([-math.cos(th) * c, math.cos(th) * s, math.sin(th)])
        self.o = np.array([origin[0], -origin[1], 0.0])
        e = math.radians(eps)
        up = np.array([0, math.cos(e), math.sin(e)])
        y = up - up.dot(self.n) * self.n
        y /= np.linalg.norm(y)
        x = np.cross(y, self.n)
        ph = math.radians(pitch)
        self.x = math.cos(ph) * x + math.sin(ph) * y
        self.y = -math.sin(ph) * x + math.cos(ph) * y
        self.theta = th

    def plane_z(self, uv):
        uv = np.asarray(uv, float)
        return (self.n.dot(self.o) - self.n[0] * uv[..., 0] + self.n[1] * uv[..., 1]) / self.n[2]

    def pair_z(self, near, far):
        """左右一对点里近侧那个点的深度。"""
        near, far = np.asarray(near, float), np.asarray(far, float)
        mid = (near + far) / 2
        d = np.array([near[0] - far[0], -(near[1] - far[1])])
        nxy = self.n[:2] / np.linalg.norm(self.n[:2])
        half = d.dot(nxy) / (2 * np.linalg.norm(self.n[:2]))
        return float(self.plane_z(mid) + half * self.n[2])

    def cam(self, uv, z):
        uv = np.asarray(uv, float)
        return np.stack([uv[..., 0], -uv[..., 1], np.asarray(z, float)], axis=-1)

    def mirror(self, P):
        return P - 2 * ((P - self.o) @ self.n)[..., None] * self.n

    def to_head(self, P, pivot):
        Q = P - pivot
        return np.stack([Q @ self.x, Q @ self.y, Q @ self.n], axis=-1)


def triangulate(boundary, step, extra=None):
    """闭合多边形内部铺点再三角化。边界点原样保留（两片面要共用边上的点）。"""
    b = np.asarray(boundary, float)
    path = Path(np.vstack([b, b[:1]]))
    x0, y0 = b.min(axis=0)
    x1, y1 = b.max(axis=0)
    pts = []
    row = 0
    y = y0 + step * 0.5
    while y < y1:
        xs = np.arange(x0 + (step * 0.5 if row % 2 else 0), x1, step)
        pts.append(np.stack([xs, np.full_like(xs, y)], axis=1))
        y += step * 0.866
        row += 1
    g = np.vstack(pts)
    g = g[path.contains_points(g)]
    g = g[cKDTree(b).query(g)[0] > step * 0.55]
    if extra is not None and len(extra):
        e = np.asarray(extra, float)
        e = e[path.contains_points(e)]
        e = e[cKDTree(b).query(e)[0] > step * 0.4]
        if len(e):
            g = g[cKDTree(e).query(g)[0] > step * 0.5]
            g = np.vstack([g, e])
    P = np.vstack([b, g])
    tri = Delaunay(P).simplices
    cen = P[tri].mean(axis=1)
    keep = path.contains_points(cen)
    # 凹进去的地方：三条边的中点也得在里面（留一点容差，边界上的边本身算在里面）
    for i, j in ((0, 1), (1, 2), (2, 0)):
        mid = (P[tri[:, i]] + P[tri[:, j]]) / 2
        on_edge = (np.abs(tri[:, i] - tri[:, j]) == 1) | (np.abs(tri[:, i] - tri[:, j]) == len(b) - 1)
        on_edge &= (tri[:, i] < len(b)) & (tri[:, j] < len(b))
        keep &= on_edge | path.contains_points(mid)
    return P, tri[keep]


def raster(V, T, size, UV=None, tex=None, flat=None, tint=None):
    """简单的 z 缓冲光栅化。V: (n,3) 屏幕坐标（x 右, y 下, z 越大越近）。返回 (图, 深度, 三角形编号)。"""
    H, W = size
    zb = np.full((H, W), -1e9)
    ids = np.full((H, W), -1, np.int32)
    img = np.zeros((H, W, 3), np.float64)
    for t in range(len(T)):
        p = V[T[t]]
        x0 = max(int(math.floor(p[:, 0].min())), 0)
        x1 = min(int(math.ceil(p[:, 0].max())), W - 1)
        y0 = max(int(math.floor(p[:, 1].min())), 0)
        y1 = min(int(math.ceil(p[:, 1].max())), H - 1)
        if x1 < x0 or y1 < y0:
            continue
        d = (p[1, 1] - p[2, 1]) * (p[0, 0] - p[2, 0]) + (p[2, 0] - p[1, 0]) * (p[0, 1] - p[2, 1])
        if abs(d) < 1e-9:
            continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        a = ((p[1, 1] - p[2, 1]) * (xs - p[2, 0]) + (p[2, 0] - p[1, 0]) * (ys - p[2, 1])) / d
        b = ((p[2, 1] - p[0, 1]) * (xs - p[2, 0]) + (p[0, 0] - p[2, 0]) * (ys - p[2, 1])) / d
        c = 1 - a - b
        z = a * p[0, 2] + b * p[1, 2] + c * p[2, 2]
        m = (a >= -1e-6) & (b >= -1e-6) & (c >= -1e-6) & (z > zb[y0:y1 + 1, x0:x1 + 1])
        if not m.any():
            continue
        zb[y0:y1 + 1, x0:x1 + 1][m] = z[m]
        ids[y0:y1 + 1, x0:x1 + 1][m] = t
        if tex is not None:
            uv = a[..., None] * UV[t, 0] + b[..., None] * UV[t, 1] + c[..., None] * UV[t, 2]
            tx = np.clip(uv[..., 0] - 0.5, 0, tex.shape[1] - 1.001)
            ty = np.clip(uv[..., 1] - 0.5, 0, tex.shape[0] - 1.001)
            ix, iy = tx.astype(int), ty.astype(int)
            fx, fy = (tx - ix)[..., None], (ty - iy)[..., None]
            col = (tex[iy, ix] * (1 - fx) + tex[iy, ix + 1] * fx) * (1 - fy) + (tex[iy + 1, ix] * (1 - fx) + tex[iy + 1, ix + 1] * fx) * fy
            img[y0:y1 + 1, x0:x1 + 1][m] = col[m] * (tint[t] if tint is not None else 1.0)
        elif flat is not None:
            img[y0:y1 + 1, x0:x1 + 1][m] = flat[t]
    return img, zb, ids


def view_matrix(yaw, elev=0.0):
    """头部系 → 屏幕。yaw：相机绕到角色右手边的角度（0 是正前方），elev：相机抬高的角度。"""
    a, e = math.radians(yaw), math.radians(elev)
    d = np.array([math.cos(e) * math.cos(a), math.sin(e), math.cos(e) * math.sin(a)])
    r = np.cross([0, 1, 0], d)
    r /= np.linalg.norm(r)
    u = np.cross(d, r)
    return np.stack([r, -u, d])


def cached_diff(art, fg, path='/tmp/ref/bgdiff.npy'):
    """background_diff 算一次要几秒，预览脚本反复跑，存一份在临时目录里。"""
    if os.path.exists(path):
        return np.load(path)
    d = background_diff(art, fg).astype(np.float32)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    np.save(path, d)
    return d
