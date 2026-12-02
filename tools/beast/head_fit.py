"""按侧面图校正脸的深度：正面图上的脸是 3/4 侧面，转过去多少度（theta）原来是估的；估大了，立起来的脸就瘪。
侧面图上能直接量出鼻尖、眼睛、耳尖……的前后位置。这里扫一遍 theta，看取多少度时这些点（相对鼻尖）和侧面图最对得上。
允许头整体有一个俯仰角和一个大小比例（两张图上头抬得不一样高、画得不一样大）。
用法：python3 head_fit.py wolf   —— 侧面图上的量法写在下面的 SIDE 里。"""
import sys, math
import numpy as np
import specs
from headlib import Frame

# 侧面图上的特征点（像素）。键和 specs.py 里 pairs / mid 的名字对应；'nose' 是鼻尖（正面图上取中线最靠前的一点）。
SIDE = {
    'tiger': dict(nose=(532.5, 122.5), iris=(482.5, 94.7), ear_it=(413, 38), brow=(497, 81), chin_s=(508, 163)),
    'wolf': dict(nose=(1044.8, 115.6), eye=(978.4, 90.4), ear_tip=(930.8, 8.8)),
    'fox': dict(nose=(1557.6, 200.4), eye=(1493.6, 175.6), ear_tip=(1435.6, 86.8)),
}


def landmarks(sp, theta, pitch=0.0):
    F = Frame(sp['origin'], theta, sp.get('tilt', 0.0), 8.0, pitch)
    out = {}
    mid = np.asarray(sp['mid'], float)
    P = F.cam(mid, F.plane_z(mid)) - F.o
    x, y = P @ F.x, P @ F.y
    i = int(x.argmax())
    out['nose'] = np.array([x[i], y[i], 0.0])
    for k, (near, far) in sp['pairs'].items():
        Q = F.cam(np.asarray(near, float), F.pair_z(near, far)) - F.o
        out[k] = np.array([Q @ F.x, Q @ F.y, Q @ F.n])
    for k, (uv, xh) in sp.get('side', {}).items():
        Q = F.cam(np.asarray(uv, float), F.plane_z(uv) + xh / F.n[2]) - F.o
        out[k] = np.array([Q @ F.x, Q @ F.y, Q @ F.n])
    return out


def fit(name, thetas):
    sp = getattr(specs, name.upper())
    S = SIDE[name]
    keys = [k for k in S if k != 'nose']
    target = np.array([[S[k][0] - S['nose'][0], -(S[k][1] - S['nose'][1])] for k in keys])   # (前, 上)，相对鼻尖
    rows = []
    for th in thetas:
        L = landmarks(sp, th)
        src = np.array([(L[k] - L['nose'])[:2] for k in keys])
        # 最小二乘的相似变换（旋转 + 缩放）：target ≈ k R src
        a = (src * target).sum()
        b = (src[:, 0] * target[:, 1] - src[:, 1] * target[:, 0]).sum()
        n = (src ** 2).sum()
        c, s_ = a / n, b / n
        k, phi = math.hypot(c, s_), math.degrees(math.atan2(s_, c))
        pred = src @ np.array([[c, s_], [-s_, c]])
        err = float(np.sqrt(((pred - target) ** 2).sum(axis=1).mean()))
        half = max(abs(v[2]) for v in L.values())
        rows.append((th, err, k, phi, half))
    return rows


if __name__ == '__main__':
    name = sys.argv[1]
    for th, err, k, phi, half in fit(name, range(8, 61, 2)):
        print('theta %2d  rms %5.1f px   scale(侧面/正面) %.3f   pitch %+5.1f°   半宽 %5.1f' % (th, err, k, phi, half))
