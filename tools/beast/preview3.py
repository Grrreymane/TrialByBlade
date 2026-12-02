"""离线预览：把做好的部件从任意角度画出来（不打光，只有贴图），和三张设计稿并排比。"""
import math
import numpy as np
from PIL import Image
import headlib


def atlas_of(parts):
    """预览用的贴图：所有小图竖着摞起来。返回 (贴图, 每个三角形的贴图坐标, 顶点, 每个三角形的明暗)。"""
    tiles, offs, y = [], [], 0
    for p in parts:
        o = []
        for t in p['tiles']:
            o.append(y + 2)
            tiles.append(np.pad(t, ((2, 2), (2, 2), (0, 0)), mode='edge'))
            y += t.shape[0] + 4
        offs.append(o)
    W = max(t.shape[1] for t in tiles)
    A = np.zeros((y, W, 3))
    yy = 0
    for t in tiles:
        A[yy:yy + t.shape[0], :t.shape[1]] = t
        A[yy:yy + t.shape[0], t.shape[1]:] = t[:, -1:]
        yy += t.shape[0]
    V, UV, SH = [], [], []
    for p, o in zip(parts, offs):
        uv = p['uv'].copy()
        uv[..., 0] += 2
        uv[..., 1] += np.asarray(o)[p['tile']][:, None]
        V.append(p['tris'])
        UV.append(uv)
        SH.append(p.get('shade', np.ones(len(p['tris']))))
    return A, np.concatenate(UV), np.concatenate(V), np.concatenate(SH)


def render(parts, yaw, elev=0.0, scale=430.0, size=(900, 700), center=(0.0, 0.95, 0.0), bg=(162, 146, 138), cull=True):
    """yaw：相机绕到角色右手边的角度（0 正前方，90 右侧，180 正后方）。center：画面中心对着身架坐标里的哪一点。"""
    A, UV, T3, SH = atlas_of(parts)
    R = headlib.view_matrix(yaw, elev)
    Q = (T3.reshape(-1, 3) - np.asarray(center)) @ R.T
    V = np.stack([Q[:, 0] * scale + size[1] / 2, Q[:, 1] * scale + size[0] / 2, Q[:, 2]], axis=1)
    T = np.arange(len(V)).reshape(-1, 3)
    if cull:   # 背对镜头的面不画（和游戏里不一样——游戏里两面都画——但这样能看出绕向有没有错）
        tri = V[T]
        n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])[:, 2]
        keep = n < 0
        T, UV, SH = T[keep], UV[keep], SH[keep]
    img, zb, ids = headlib.raster(V, T, size, UV=UV, tex=A, tint=SH[:, None] * np.ones(3))
    img[ids < 0] = bg
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)), ids >= 0


def render_check(parts, yaw, elev=0.0, scale=430.0, size=(900, 700), center=(0.0, 0.95, 0.0), bg=(233, 226, 207), wire=True, shaded=True):
    """检查网格用的预览：把所有面都画出来（不剔除背面），再
      · 把“最前面是一个背面”的像素涂红——封闭、面朝外的模型一个红点都不该有（有就是破面：有洞、面翻了、能看进里面）；
      · 叠上线框（只画看得见的边）。shaded=False 时面涂成纸色，只看线怎么走。
    返回 (图, {'covered': 模型占的像素数, 'inside': 红色的像素数, 'tris': 三角形数})。"""
    A, UV, T3, SH = atlas_of(parts)
    R = headlib.view_matrix(yaw, elev)
    Q = (T3.reshape(-1, 3) - np.asarray(center)) @ R.T
    V = np.stack([Q[:, 0] * scale + size[1] / 2, Q[:, 1] * scale + size[0] / 2, Q[:, 2]], axis=1)
    T = np.arange(len(V)).reshape(-1, 3)
    tri = V[T]
    front = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])[:, 2] < 0
    img, zb, ids = headlib.raster(V, T, size, UV=UV, tex=A, tint=SH[:, None] * np.ones(3))
    hit = ids >= 0
    if not shaded:
        img[hit] = (236, 230, 214)
    img[~hit] = bg
    inside = hit & ~front[np.clip(ids, 0, None)]
    img[inside] = (255, 32, 32)
    if wire:
        H, W = size
        e = np.concatenate([tri[front][:, [0, 1]], tri[front][:, [1, 2]], tri[front][:, [2, 0]]])      # (边, 2, 3)
        key = np.round(np.sort(e.reshape(len(e), -1).reshape(len(e), 2, 3), axis=1) * 8).astype(np.int64).reshape(len(e), -1)
        _, first = np.unique(key, axis=0, return_index=True)
        for a, b in e[first]:
            n = max(2, int(np.hypot(*(b[:2] - a[:2])) / 0.6))
            t = np.linspace(0, 1, n)[:, None]
            p = a + t * (b - a)
            x, y = np.floor(p[:, 0]).astype(int), np.floor(p[:, 1]).astype(int)
            ok = (x >= 0) & (x < W) & (y >= 0) & (y < H)
            x, y, z = x[ok], y[ok], p[ok, 2]
            vis = z >= zb[y, x] - 0.006
            img[y[vis], x[vis]] = img[y[vis], x[vis]] * 0.25 + np.array([20.0, 20.0, 20.0]) * 0.75
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)), dict(covered=int(hit.sum()), inside=int(inside.sum()), tris=len(T))
