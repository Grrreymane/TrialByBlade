"""对稿：把捏好的东西按原画的镜头画出来（正、侧、背），和原画并排、叠着看。只管形状和颜色，不管好不好看。"""
import numpy as np, kit
from PIL import Image
ART = '/home/claude/trialbyblade/assets/design/'
def raster(V2, Z, F, C, N, W, H, light):
    """V2 屏幕坐标，Z 越大越近。"""
    img = np.zeros((H, W, 3)); img[:] = (.64, .575, .54); zb = np.full((H, W), -1e9); edge = np.zeros((H, W), int) - 1
    for k, (f, c, n) in enumerate(zip(F, C, N)):
        p = V2[f]; x0, y0 = np.floor(p.min(0)).astype(int); x1, y1 = np.ceil(p.max(0)).astype(int); x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, W - 1), min(y1, H - 1)
        if x1 < x0 or y1 < y0: continue
        a, b, d = p; den = (b[1] - d[1]) * (a[0] - d[0]) + (d[0] - b[0]) * (a[1] - d[1])
        if abs(den) < 1e-9: continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5); w0 = ((b[1] - d[1]) * (X - d[0]) + (d[0] - b[0]) * (Y - d[1])) / den; w1 = ((d[1] - a[1]) * (X - d[0]) + (a[0] - d[0]) * (Y - d[1])) / den; w2 = 1 - w0 - w1
        m = (w0 >= -1e-6) & (w1 >= -1e-6) & (w2 >= -1e-6); z = w0 * Z[f[0]] + w1 * Z[f[1]] + w2 * Z[f[2]]; sl = (slice(y0, y1 + 1), slice(x0, x1 + 1)); m &= z > zb[sl]
        if m.any(): zb[sl][m] = z[m]; s = .80 + .24 * max(0, n @ light) + .06 * n[1]; img[sl][m] = np.clip(c * s, 0, 1); edge[sl][m] = k
    return img, edge
def view(parts, pal, cam, box, k=4, light=(.35, .75, .55)):
    """cam(P 米) → (u, v 原画像素, 深度)。box：原画里的一块 (x0, y0, x1, y1)。"""
    x0, y0, x1, y1 = box; W, H = int((x1 - x0) * k), int((y1 - y0) * k); V, F, C, n = [], [], [], 0
    for p in kit.expand(parts): V.append(p['V']); F.append(p['F'] + n); n += len(p['V']); C += [pal[c] for c in p['C']]
    V, F = np.vstack(V), np.vstack(F); C = np.array([[(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255] for c in C]); N = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N /= np.maximum(np.linalg.norm(N, axis=1), 1e-12)[:, None]
    u, v, z = cam(V); L = np.array(light, float); L /= np.linalg.norm(L); return raster(np.stack([(u - x0) * k, (v - y0) * k], 1), z, F, C, N, W, H, L)
def compare(parts, pal, views, out, k=4):
    """views: [(原画文件, 镜头, 哪一块, 光)…]：每行三张——原画、捏的、捏的棱线压在原画上。"""
    rows = []
    for art, cam, box, light in views:
        im = Image.open(ART + art + '.png').convert('RGB').crop(box).resize((int((box[2] - box[0]) * k), int((box[3] - box[1]) * k)), Image.LANCZOS); g, e = view(parts, pal, cam, box, k, light); a = np.asarray(im) / 255.
        ed = np.zeros(e.shape, bool); ed[:, 1:] |= e[:, 1:] != e[:, :-1]; ed[1:] |= e[1:] != e[:-1]; o = a.copy(); o[ed] = (1, .1, .1); rows.append(np.hstack([a, g, o]))
    W = max(r.shape[1] for r in rows); rows = [np.pad(r, ((0, 6), (0, W - r.shape[1]), (0, 0)), constant_values=1) for r in rows]; Image.fromarray((np.vstack(rows) * 255).astype('u1')).save(out)
