"""检查做好的模型是不是一个“干净”的网格。读的是游戏里实际用的那份数据（src/view/beast_art/models.json），不是中间结果。

用法：python3 check_mesh.py tiger [wolf fox] [--budget 4500]

每一块（头、身体的每个部件、兵器、缨子）各查：
  面数        三角形个数
  开口        只属于一个三角形的边。封闭的部件应该是 0；不是 0 就是有洞，或者是一张没有厚度的片。
  多面共边    被三个以上三角形共用的边。应该是 0（面叠在一起、或者两块东西粘在一条边上）。
  朝向不一致  一条边两侧的两个面绕向相反。应该是 0（有面翻了）。
  翻面        封闭的部件算体积，正的是面朝外；负的说明整块都翻了。
  退化        面积几乎是 0 的三角形（三个点挤在一条线上）。应该是 0。
  细长        最小的角不到 8° 的三角形。少量可以，多了就是布线有问题。
  重复        顶点完全相同的三角形出现了两次。应该是 0（面叠着，游戏里会闪）。
最后一行是整个角色的面数和预算。有任何一项不过，进程以 1 退出。

这里查不出来的：部件之间互相穿插、从外面能不能看到面的背面——那两样在实验页里看（lab.html?…&wire=1、&inside=1），
tools/model_views.mjs 会把它们拍出来并且数红色的像素。
"""
import sys, os, json, base64
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
PX = 430.0   # 设计稿上 1 米是多少像素（阈值都按“设计稿像素”说，好懂）


def _arr(s, dtype):
    return np.frombuffer(base64.b64decode(s), dtype=dtype)


def _pos(d):
    lo, hi = np.array(d['lo']), np.array(d['hi'])
    return lo + _arr(d['pos'], '<u2').reshape(-1, 3) / 65535.0 * (hi - lo)


def pieces(sp):
    """把一个物种的数据拆成一块一块：[(名字, 顶点 (n,3) 米, 三角形 (m,3) 顶点序号)]。"""
    out = []
    if sp.get('head'):
        out.append(('头', _pos(sp['head']), _arr(sp['head']['idx'], '<u2').reshape(-1, 3).astype(int)))
    for key in ('body', 'skin'):      # skin：蒙皮的那一套（一件一件的：上衣、裤子连腿脚、胳膊……），顶点在站直时的身架坐标里
        if sp.get(key):
            P = _pos(sp[key])
            I = _arr(sp[key]['idx'], '<u2').astype(int)
            for p in sp[key]['parts']:
                out.append((p['name'], P, I[p['start']:p['start'] + p['count']].reshape(-1, 3)))
    if sp.get('arms'):
        out.append(('兵器', _pos(sp['arms']), _arr(sp['arms']['idx'], '<u2').reshape(-1, 3).astype(int)))
        if sp['arms'].get('tassel'):
            t = sp['arms']['tassel']
            out.append(('缨子', _pos(t), _arr(t['idx'], '<u2').reshape(-1, 3).astype(int)))
    return out


def check(P, T):
    """一块网格的各项指标。顶点先按位置焊起来（贴图接缝两边的顶点位置相同、编号不同，不算开口）。"""
    key = np.round(P * PX * 16).astype(np.int64)            # 1/16 像素以内算同一个点
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    W = inv[T]                                               # 焊接之后的三角形
    V = np.zeros((inv.max() + 1, 3))
    V[inv] = P
    a, b, c = V[W[:, 0]] * PX, V[W[:, 1]] * PX, V[W[:, 2]] * PX
    n = np.cross(b - a, c - a)
    area = np.linalg.norm(n, axis=1) / 2
    collapsed = (W[:, 0] == W[:, 1]) | (W[:, 1] == W[:, 2]) | (W[:, 0] == W[:, 2])
    degenerate = collapsed | (area < 0.02)
    # 最小的角
    def ang(u, v):
        cu = np.einsum('ij,ij->i', u, v) / np.maximum(np.linalg.norm(u, axis=1) * np.linalg.norm(v, axis=1), 1e-12)
        return np.degrees(np.arccos(np.clip(cu, -1, 1)))
    mins = np.minimum(np.minimum(ang(b - a, c - a), ang(a - b, c - b)), ang(a - c, b - c))
    sliver = (~degenerate) & (mins < 8.0)
    ok = W[~collapsed]
    # 每条有向边出现几次
    e = np.concatenate([ok[:, [0, 1]], ok[:, [1, 2]], ok[:, [2, 0]]])
    und = np.sort(e, axis=1)
    uniq, idx, cnt = np.unique(und, axis=0, return_inverse=True, return_counts=True)
    idx = idx.reshape(-1)
    fwd = np.bincount(idx, weights=(e[:, 0] < e[:, 1]).astype(float), minlength=len(uniq))   # 这条边按“小号→大号”走了几次
    boundary = int((cnt == 1).sum())
    nonmanifold = int((cnt > 2).sum())
    flipped = int(((cnt == 2) & (fwd != 1)).sum())           # 两个面共一条边，正常是一正一反各走一次
    tri_sorted = np.sort(ok, axis=1)
    dup = len(tri_sorted) - len(np.unique(tri_sorted, axis=0))
    closed = boundary == 0 and nonmanifold == 0
    volume = float(np.einsum('ij,ij->i', a, np.cross(b, c)).sum() / 6.0)   # 像素³；封闭且面朝外时为正
    return dict(tris=len(T), boundary=boundary, nonmanifold=nonmanifold, flipped=flipped, degenerate=int(degenerate.sum()), sliver=int(sliver.sum()),
                dup=int(dup), closed=closed, inside_out=bool(closed and flipped == 0 and volume < 0), min_edge=float(np.sqrt(max(area.min(), 0))))


THIN = ('兵器', '缨子', 'sashEnds', 'sash', 'quiver')      # 箭袋里的箭：箭杆、箭羽天生是细条


def report(name, sp, budget):
    rows, total, bad = [], 0, 0
    for label, P, T in pieces(sp):
        r = check(P, T)
        total += r['tris']
        fails = []
        if r['boundary']: fails.append('有开口')
        if r['nonmanifold']: fails.append('多面共边')
        if r['flipped']: fails.append('朝向不一致')
        if r['inside_out']: fails.append('整块翻了')
        if r['degenerate']: fails.append('有退化面')
        if r['dup']: fails.append('有重复面')
        # 细长面：本身就细长的东西（剑身三百像素长、十几像素宽；腰带垂下来的带子是一块四像素厚的板，侧壁必然是细条）
        # 三角形天生细长，这一项只报数、不判；别的部件超过 5% 就算不过
        if r['sliver'] > 0.05 * r['tris'] and label not in THIN: fails.append('细长面多')
        bad += bool(fails)
        rows.append((label, r, fails))
    w = max(len(l) for l, _, _ in rows) + 2
    print(f'\n{name}')
    print('  ' + '部件'.ljust(w) + '  面数   开口  多面共边  朝向不一致  退化  细长  重复   结论')
    for label, r, fails in rows:
        print('  ' + label.ljust(w) + f"{r['tris']:6d} {r['boundary']:6d} {r['nonmanifold']:8d} {r['flipped']:10d} {r['degenerate']:6d} {r['sliver']:5d} {r['dup']:5d}   "
              + ('、'.join(fails) if fails else '过'))
    over = total > budget
    print(f'  合计 {total} 个三角形（预算 {budget}）' + ('——超了' if over else '') + f'；{len(rows)} 块里有 {bad} 块不过。')
    return bad == 0 and not over


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    budget = int(sys.argv[sys.argv.index('--budget') + 1]) if '--budget' in sys.argv else 4500
    args = [a for a in args if not a.isdigit()]
    data = json.load(open(os.path.join(HERE, '../../src/view/beast_art/models.json')))
    good = all([report(n, data[n], budget) for n in (args or sorted(data))])
    sys.exit(0 if good else 1)
