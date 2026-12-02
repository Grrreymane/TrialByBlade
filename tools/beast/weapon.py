"""兵器（兽人造型第四版）：照设计稿做。

  · 剑身、护手、剑首、枪头、枪头下面的箍、红缨：直接从设计稿取（和身体部件一样的浮雕，两面贴同一块原画）。
  · 剑柄、枪杆、枪尾的箍、弓臂：设计稿里被手挡住或者就是一根素色的杆，按设计稿量出来的形状和取到的颜色搭。

输出在“兵器坐标”里，约定和游戏里原来的兵器一致：
  剑、枪：x 沿兵器指向（剑尖 / 枪尖），z 是刃的宽度方向，y 是厚度方向；原点在握着它的那只手的手心。
  弓：箭飞出去的方向是 x，弓臂沿 ±y，弦在 -x 一侧；原点在弓把。
另外给出设计稿站姿下兵器的朝向（三根轴在身架坐标里的方向）和手心的位置，游戏里据此把兵器摆回画里的样子。
"""
import math
import numpy as np
from headlib import poly_mask
import body

LIGHT = np.array([-0.5, 0.6, 0.62]) / np.linalg.norm([-0.5, 0.6, 0.62])  # 设计稿里光从左上前方来（相机坐标）


class WeaponSpace:
    """设计稿画面 ↔ 剑/枪的兵器坐标。origin：手心在画面上的位置；a2d：兵器在画面里指向哪；tilt：朝观众翘起多少度。"""

    def __init__(self, origin, a2d, tilt, px):
        a = np.asarray(a2d, float)
        a /= np.linalg.norm(a)
        self.o, self.a, self.n = np.asarray(origin, float), a, np.array([-a[1], a[0]])
        ph = math.radians(tilt)
        self.c, self.px = math.cos(ph), px
        self.X = np.array([a[0] * math.cos(ph), -a[1] * math.cos(ph), math.sin(ph)])  # 相机坐标（x 右, y 上, z 朝观众）
        self.Z = np.array([-a[1], -a[0], 0.0])
        self.Y = np.cross(self.Z, self.X)

    # 下面两个接口是给 body.relief_part 用的（它以为自己在往身架坐标里放东西）
    def cam(self, uv, f):
        uv = np.asarray(uv, float)
        return np.concatenate([uv, np.broadcast_to(np.asarray(f, float), uv[..., 0].shape)[..., None]], axis=-1)

    def to_rig(self, c):
        q = c[..., :2] - self.o
        return np.stack([(q @ self.a) / self.c, c[..., 2], q @ self.n], axis=-1) / self.px

    def along(self, uv):
        """画面上的点在兵器轴上的位置（米）。"""
        return float((np.asarray(uv, float) - self.o) @ self.a) / self.c / self.px

    def light(self):
        return np.array([LIGHT @ self.X, LIGHT @ self.Y, LIGHT @ self.Z])


def _tone(art, uv, r=2):
    u, v = int(round(uv[0])), int(round(uv[1]))
    return np.median(art[v - r:v + r + 1, u - r:u + r + 1].reshape(-1, 3), axis=0) / 255.0


def _shade(tri, light, lit, dark):
    n = np.cross(tri[1] - tri[0], tri[2] - tri[0])
    n /= np.linalg.norm(n) + 1e-12
    w = 0.5 + 0.5 * float(n @ light)
    return np.tile(dark + (lit - dark) * w, (3, 1))


def cylinder(x0, x1, r0, r1, sides, light, lit, dark, flat=(1.0, 1.0), caps=None, turn=0.0):
    """沿 x 的一段棱柱。flat：(y 方向, z 方向) 的压扁比例。侧面逐面按光照在 lit / dark 两色之间取色；
    caps：(朝 -x 那头的颜色, 朝 +x 那头的颜色)，不给就用侧面的两色按朝向取。"""
    tris, cols = [], []
    ring = lambda x, r: [np.array([x, r * flat[0] * math.cos(turn + 2 * math.pi * k / sides), r * flat[1] * math.sin(turn + 2 * math.pi * k / sides)]) for k in range(sides)]
    a, b = ring(x0, r0), ring(x1, r1)
    for k in range(sides):
        k2 = (k + 1) % sides
        for t in (np.array([a[k], b[k], b[k2]]), np.array([a[k], b[k2], a[k2]])):
            c = t.mean(axis=0)
            if np.cross(t[1] - t[0], t[2] - t[0]) @ np.array([0.0, c[1], c[2]]) < 0:
                t = t[::-1]
            tris.append(t)
            cols.append(_shade(t, light, lit, dark))
    for x, rg, sgn, col in ((x0, a, -1, caps[0] if caps else None), (x1, b, 1, caps[1] if caps else None)):
        c = np.array([x, 0.0, 0.0])
        tone = col if col is not None else dark + (lit - dark) * (0.5 + 0.5 * sgn * light[0])
        for k in range(sides):
            t = np.array([c, rg[k], rg[(k + 1) % sides]])
            if np.cross(t[1] - t[0], t[2] - t[0])[0] * sgn < 0:
                t = t[::-1]
            tris.append(t)
            cols.append(np.tile(tone, (3, 1)))
    return np.array(tris), np.array(cols)


# 弓臂的横截面（弓面内朝弦的方向, 垂直弓面朝观众的方向），按半径放大。设计稿里弓臂正面看是一宽一窄两个面：
# 宽的那面朝着弦、颜色亮，窄的那面背着弦、颜色暗，所以正面那道棱不在正中间。
BOW_SECTION = [(1.0, 0.0), (-0.42, 0.62), (-1.0, 0.0), (0.0, -0.62)]


def sweep(points, radii, lit, dark, section=BOW_SECTION):
    """沿 xy 平面里的一条折线扫出一根棱柱（弓臂）。颜色：朝弦的面取 lit，背着弦的面取 dark。"""
    P = np.asarray(points, float)
    tan = np.gradient(P, axis=0)
    tan /= np.linalg.norm(tan, axis=1)[:, None]
    sides = len(section)
    rings, inward = [], []
    for (x, y), (tx, ty), r in zip(P, tan, radii):
        nx, ny = -ty, tx  # 弓面内垂直于弓臂、朝弦的方向（折线是从下往上走的）
        inward.append(np.array([nx, ny, 0.0]))
        rings.append([np.array([x + nx * r * a, y + ny * r * a, r * b]) for a, b in section])
    tris, cols = [], []
    for i in range(len(rings) - 1):
        mid = np.array([(P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2, 0.0])
        for k in range(sides):
            k2 = (k + 1) % sides
            for t in (np.array([rings[i][k], rings[i + 1][k], rings[i + 1][k2]]), np.array([rings[i][k], rings[i + 1][k2], rings[i][k2]])):
                n = np.cross(t[1] - t[0], t[2] - t[0])
                if n @ (t.mean(axis=0) - mid) < 0:
                    t = t[::-1]
                    n = -n
                n /= np.linalg.norm(n) + 1e-12
                wgt = float(np.clip(0.5 + 1.2 * (n @ inward[i]), 0, 1))
                tris.append(t)
                cols.append(np.tile(dark + (lit - dark) * wgt, (3, 1)))
    for rg, c in ((rings[0], P[0]), (rings[-1], P[-1])):
        cc = np.array([c[0], c[1], 0.0])
        for k in range(sides):
            tris.append(np.array([cc, rg[k], rg[(k + 1) % sides]]))
            cols.append(np.tile((lit + dark) / 2, (3, 1)))
    return np.array(tris), np.array(cols)


def _reliefs(pieces, ws, art, mask):
    """一组取自设计稿的浮雕部件 → 三角形（兵器坐标）、贴图坐标、每块用哪张小图、小图。"""
    H, W = mask.shape
    box = (0, 0, W, H)
    out = []
    for p in pieces:
        shape = poly_mask(p['poly'], box)
        if p.get('mask'):
            shape &= mask
        source = shape.copy()
        for poly in p.get('hide', []):
            source &= ~poly_mask(poly, box)
        part = dict(p, bone='weapon', fill=p.get('fill', 'same'))
        part.setdefault('axis', ((ws.o[0], ws.o[1], 0.0), (ws.o[0] + ws.a[0] * 100, ws.o[1] + ws.a[1] * 100, 0.0)))
        out.append(body.relief_part(part, shape, source, art, box, ws))
    return out


def _line_mask(shape, p, q, half):
    """画面上从 p 到 q、半宽 half 的一条带子。"""
    p, q = np.asarray(p, float), np.asarray(q, float)
    d = q - p
    n = np.array([-d[1], d[0]]) / (np.linalg.norm(d) + 1e-9) * half
    return poly_mask([tuple(p + n), tuple(q + n), tuple(q - n), tuple(p - n)], (0, 0, shape[1], shape[0]))


def _slopes(cover, zbody, origin, a2d, z0, gap=28.0, margin=5.0):
    """兵器在画面上盖住身体的那些像素，各自要求兵器朝观众翘多少（相机坐标里 z 对沿轴距离的斜率）。
    返回 (原点前方的像素要求的最小斜率, 原点后方的像素允许的最大斜率)。没有约束的一侧是 None。"""
    ys, xs = np.nonzero(cover & np.isfinite(zbody))
    if not len(ys):
        return None, None
    d = (np.stack([xs + 0.5, ys + 0.5], axis=1) - np.asarray(origin, float)) @ np.asarray(a2d, float)
    need = zbody[ys, xs] + margin - z0
    fwd, back = d > gap, d < -gap
    lo = float((need[fwd] / d[fwd]).max()) if fwd.any() else None
    hi = float((need[back] / d[back]).min()) if back.any() else None
    return lo, hi


def build_weapon(spec, art, mask, rig, joints, depth_of, zbody_of=None):
    """spec 见 specs_body.py 里各角色的 arms。joints：身架坐标里的关节；depth_of(部件名, 画面点)：那个部件在该处的前后位置（像素）；
    zbody_of(不算在内的部件名)：身体正面在相机坐标里的 z（整张图大小，没有身体的地方是 nan）。"""
    px = rig.px
    kind = spec['kind']
    res = {'kind': kind, 'reliefs': [], 'tris': np.zeros((0, 3, 3)), 'cols': np.zeros((0, 3, 3))}
    if kind in ('sword', 'spear'):
        f0 = depth_of(spec['hold'], spec['origin']) + spec.get('front', 6.0)
        z0 = float(rig.cam(np.asarray(spec['origin'], float), f0)[2])
        a2 = np.asarray(spec['dir'], float) / np.linalg.norm(spec['dir'])
        tilt = spec.get('tilt')
        note = {}
        if zbody_of is not None:
            zb = zbody_of(spec.get('over', [spec['hold']] + ([spec['hold2']] if 'hold2' in spec else [])))
            if kind == 'sword':
                cover = np.zeros(zb.shape, bool)
                for pc in spec.get('pieces', []):
                    cover |= poly_mask(pc['poly'], (0, 0, zb.shape[1], zb.shape[0]))
            else:
                cover = _line_mask(zb.shape, spec['butt'], spec['tip'], spec.get('half', 9.0))
            lo, hi = _slopes(cover, zb, spec['origin'], a2, z0)
            note = {'need_min': None if lo is None else round(math.degrees(math.atan(lo)), 1), 'need_max': None if hi is None else round(math.degrees(math.atan(hi)), 1)}
            if tilt is None:
                if kind == 'sword':
                    tilt = max(spec.get('min_tilt', 0.0), note['need_min'] or 0.0)
                else:  # 枪：杆朝前斜多少由两只手的前后位置定，再看够不够把身体让开
                    f1 = depth_of(spec['hold2'], spec['origin2']) + spec.get('front', 6.0)
                    z1 = float(rig.cam(np.asarray(spec['origin2'], float), f1)[2])
                    hands = math.degrees(math.atan2(z1 - z0, np.hypot(*(np.asarray(spec['origin2'], float) - spec['origin']))))
                    tilt = hands
                    if note['need_max'] is not None:
                        tilt = min(tilt, note['need_max'])
                    if note['need_min'] is not None:
                        tilt = max(tilt, note['need_min'])
                    note['hands'] = round(hands, 1)
                    zf = z0 + math.tan(math.radians(tilt)) * float((np.asarray(spec['origin2'], float) - spec['origin']) @ a2)
                    note['front_hand_f'] = (round(f1, 1), round(float(rig.f_of(spec['origin2'], zf)), 1))  # (现在的, 握得住杆需要的)
        res['note'] = note
        ws = WeaponSpace(spec['origin'], spec['dir'], tilt, px)
        L = ws.light()
        res['reliefs'] = _reliefs(spec.get('pieces', []), ws, art, mask)
        T, C = [], []
        for c in spec.get('rods', []):
            lit = _tone(art, c['lit']) if 'lit' in c else np.asarray(c['color'], float)
            dark = _tone(art, c['dark']) if 'dark' in c else lit * c.get('shade', 0.72)
            cap = _tone(art, c['cap']) if 'cap' in c else None
            t, col = cylinder(c['s'][0] / ws.c / px, c['s'][1] / ws.c / px, c['r'][0] / px, c['r'][1] / px, c.get('sides', 7), L, lit, dark,
                              c.get('flat', (1.0, 1.0)), None if cap is None else (cap * 0.85, cap), math.radians(c.get('turn', 0.0)))
            T.append(t); C.append(col)
        if T:
            res['tris'], res['cols'] = np.vstack(T), np.vstack(C)
        X, Y, Z = ws.X, ws.Y, ws.Z
        origin = rig.to_rig(rig.cam(np.asarray(spec['origin'], float), f0))
        res['tip'] = ws.along(spec['tip'])
        res['base'] = ws.along(spec['base_at']) if 'base_at' in spec else 0.1
        res['tilt'] = round(tilt, 1)
        res['origin_cam'] = rig.cam(np.asarray(spec['origin'], float), f0)
        res['space'] = ws
        if kind == 'spear':
            res['back'] = -ws.along(spec['butt'])
            res['grip'] = ws.along(spec['origin2'])
        if 'tassel' in spec:  # 红缨：单独一块，挂在枪头下面，游戏里会垂着晃
            t = spec['tassel']
            hang = np.asarray(t['hang'], float)
            hang /= np.linalg.norm(hang)
            ts = WeaponSpace(t['knot'], hang, 0.0, px)
            r = _reliefs([dict(t, name='tassel')], ts, art, mask)[0]
            # 设计稿站姿下它在身架坐标里的样子（只给预览用；游戏里它是垂着晃的）
            knot = res['origin_cam'] + ws.X * ws.along(t['knot']) * px
            cam = knot + (r['tris'][..., 0:1] * ts.X + r['tris'][..., 1:2] * ts.Y + r['tris'][..., 2:3] * ts.Z) * px
            res['tassel_rig'] = rig.to_rig(cam)
            # 红缨自己的坐标：往下垂的方向是 -y，布面朝 ±x（这样枪竖着拿的时候，布面是冲着人前面的，和设计稿一样）
            r['tris'] = np.stack([r['tris'][..., 1], -r['tris'][..., 0], r['tris'][..., 2]], axis=-1)
            res['tassel'] = r
            res['tassel_at'] = [ws.along(t['knot']), 0.0, 0.0]
    else:  # 弓
        e = np.asarray(spec['string'][1], float) - np.asarray(spec['string'][0], float)
        e /= np.linalg.norm(e)
        m = np.array([-e[1], e[0]])
        if m @ (np.asarray(spec['origin'], float) - spec['string'][0]) < 0:
            m = -m
        f0 = depth_of(spec['hold'], spec['origin']) + spec.get('front', 6.0)
        z0 = float(rig.cam(np.asarray(spec['origin'], float), f0)[2])
        origin = rig.to_rig(rig.cam(np.asarray(spec['origin'], float), f0))
        nock = np.asarray(spec['nock'], float)
        # 设计稿里弦压在躯干前面、两条胳膊后面：弓面就在弓把那么靠前的地方、正对着画面，不用另外倾斜。
        # lean 留着备用（弓面绕“过弓把、平行于弦”的轴往后仰多少度）；下面顺便量一下弦和躯干谁在前。
        note, tau = {}, math.radians(spec.get('lean', 0.0))
        if zbody_of is not None:
            zb = zbody_of(spec.get('over', [spec['hold']]))
            cover = np.zeros(zb.shape, bool)
            for poly in spec.get('cover', []):
                cover |= poly_mask(poly, (0, 0, zb.shape[1], zb.shape[0]))
            ys, xs = np.nonzero(cover & np.isfinite(zb))
            note = {'limb_px_on_body': int(len(ys)), 'body_in_front_of_limb': None if not len(ys) else round(float((zb[ys, xs] - z0).max()), 1)}
            if 'string_seen' in spec:  # 设计稿里弦露在身前的那一段（画面 x 的范围）
                smask = _line_mask(zb.shape, spec['string'][0], spec['string'][1], 1.5) & np.isfinite(zb)
                ys, xs = np.nonzero(smask)
                zall = zbody_of([])
                smask = _line_mask(zall.shape, spec['string'][0], spec['string'][1], 1.5) & np.isfinite(zall)
                ys, xs = np.nonzero(smask)
                seen = (xs >= spec['string_seen'][0]) & (xs <= spec['string_seen'][1])
                if 'lean' not in spec and seen.any():
                    # 弓面绕“过弓把、平行于弦”的轴仰一点，让弦刚好贴在躯干前面（再往前就压到胳膊上去了）。
                    room = np.percentile(z0 - zall[ys, xs][seen] - 4.0, 4)
                    tau = float(np.clip(math.atan2(float(room), abs(nock[1])), math.radians(-30), math.radians(30)))
                zs = z0 - math.tan(tau) * abs(nock[1])
                note['lean'] = round(math.degrees(tau), 1)
                note['string_in_front'] = '%d/%d' % (int((zall[ys, xs][seen] < zs).sum()), int(seen.sum()))
                note['string_behind_arms'] = '%d/%d' % (int((zall[ys, xs][~seen] > zs).sum()), int((~seen).sum()))
        res['note'] = note
        c, s_ = math.cos(tau), math.sin(tau)
        X, Y = np.array([m[0] * c, -m[1] * c, s_]), np.array([e[0], -e[1], 0.0])
        Z = np.cross(X, Y)
        L = np.array([LIGHT @ X, LIGHT @ Y, LIGHT @ Z])
        prof = np.asarray(spec['profile'], float) * [1.0, 1.0 / c] / px  # (离弓把多远, 往弦那边收进多少)，上下对称
        pts = np.vstack([np.stack([prof[::-1, 1], -prof[::-1, 0]], axis=1), np.stack([prof[1:, 1], prof[1:, 0]], axis=1)])
        # 插密一点，弓臂才是顺的
        s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(pts, axis=0).T))])
        q = np.linspace(0, s[-1], 41)
        pts = np.stack([np.interp(q, s, pts[:, 0]), np.interp(q, s, pts[:, 1])], axis=1)
        half = prof[-1, 0]
        rad = np.interp(np.abs(pts[:, 1]), [0, half], [spec['r'][0] / px, spec['r'][1] / px])
        lit, dark = _tone(art, spec['lit']), _tone(art, spec['dark'])
        res['tris'], res['cols'] = sweep(pts, rad, lit, dark)
        res['string'] = _tone(art, spec['string_tone']).round(3).tolist() if 'string_tone' in spec else [0.86, 0.75, 0.69]
        res['nock'] = [float(nock[1] / c / px), float(nock[0] / px)]  # (x, |y|)
        res['tip'], res['base'] = 0.70, 0.12
        # 预览用：弦（细长的一条面片）
        nx, ny = res['nock']
        wd = 1.2 / px
        res['string_tris'] = np.array([[[nx, -ny, 0], [nx, ny, 0], [nx + wd, ny, 0]], [[nx, -ny, 0], [nx + wd, ny, 0], [nx + wd, -ny, 0]]])
    to_rig_dir = lambda v: [float(v @ rig.fwd), float(v @ rig.up), float(v @ rig.right)]
    res['frame'] = [to_rig_dir(X), to_rig_dir(Y), to_rig_dir(Z)]
    R = np.array(res['frame'])  # 行向量是兵器的三根轴（身架坐标）
    res['origin'] = origin
    wrist = np.asarray(joints[spec['wrist']], float)
    res['at'] = (R @ (origin - wrist)).round(4).tolist()
    if kind == 'spear':  # 前手：手心在杆上往前 grip 处；记下它相对前手腕的位置和后手的差，摆姿势时用
        q2 = origin + np.array(to_rig_dir(X)) * res['grip']
        at2 = R @ (q2 - np.asarray(joints[spec['wrist2']], float))
        res['grip_off'] = (np.array(res['at']) - at2).round(4).tolist()
    return res
