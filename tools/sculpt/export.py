"""把做好的人写成游戏用的数据：藏在里头看不见的面去掉、算环境光遮蔽、量化、打包。"""
import numpy as np, json, os, kit
from mathutils import Vector
from mathutils.bvhtree import BVHTree
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../src/view/cast')

STEPS = 8191    # 位置分多少档（src/view/body.js 照着换回来）：两米高的人一档 0.25 毫米

def inside(tree, P, n=3):
    """点在不在封闭的形状里：往几个方向射线，数穿过几次。"""
    dirs = [Vector((.31, .87, .38)), Vector((-.62, .21, .75)), Vector((.11, -.55, -.83))][:n]; out = np.zeros(len(P), bool)
    for i, p in enumerate(P):
        v = 0
        for d in dirs:
            o = Vector(p); k = 0
            for _ in range(24):
                h = tree.ray_cast(o, d)
                if h[0] is None: break
                k += 1; o = h[0] + d * 1e-5
            v += k % 2
        out[i] = v * 2 > len(dirs)
    return out

def cull(parts, all_one=False):
    """一根骨头上的几件互相穿插：整个埋在别的件里头的三角形不要。"""
    for g in ({None} if all_one else {p['bone'] for p in parts if isinstance(p['bone'], str)}):
        G = [p for p in parts if g is None or p['bone'] == g]; G += [dict(kit.twin(p), twin=True) for p in G if p['mirror']]; trees = [BVHTree.FromPolygons(p['V'].tolist(), p['F'].tolist()) for p in G]; B = [(p['V'].min(0), p['V'].max(0)) for p in G]
        for i, p in enumerate(G):
            if p.get('twin'): continue
            T = p['V'][p['F']]; n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); n /= np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]
            # 三个角都往里收一点、中心，四个点全在别的件里头才算埋住了
            Q = [T.mean(1) + n * 5e-4] + [T[:, k] * .94 + T.mean(1) * .06 + n * 5e-4 for k in range(3)]; hid = np.zeros(len(T), bool)
            for j, t in enumerate(trees):
                if j == i or G[j].get('open'): continue
                near = ((T.max(1) >= B[j][0]) & (T.min(1) <= B[j][1])).all(1) & ~hid
                if not near.any(): continue
                idx = np.where(near)[0]; ok = np.ones(len(idx), bool)
                for q in Q: ok &= inside(t, q[idx])
                hid[idx[ok]] = True
            p['keep'] = ~hid
    for p in parts:
        k = p.pop('keep', None)
        if k is not None: p['F'], p['C'] = p['F'][k], p['C'][k]

def ao(parts, rays=56, reach=.34, skip=None):
    """每个顶点四周有多空旷（0 全堵着，1 全空着）。离得远的挡得轻。"""
    V, F, n = [], [], 0; own = len(parts); parts = parts + [kit.twin(p) for p in parts if p['mirror']]; m0 = sum(len(p['V']) for p in parts[:own])
    for p in parts: V.append(p['V']); F.append(p['F'] + n); n += len(p['V'])
    V, F = np.vstack(V), np.vstack(F); t = BVHTree.FromPolygons(V.tolist(), F.tolist())
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N = np.zeros_like(V)
    for k in range(3): np.add.at(N, F[:, k], fn)
    N /= np.maximum(np.linalg.norm(N, axis=1), 1e-12)[:, None]
    i = np.arange(rays) + .5; ph = np.pi * (1 + 5 ** .5) * i; z = 1 - i / rays * .97; r = np.sqrt(1 - z * z); D = np.stack([r * np.cos(ph), r * np.sin(ph), z], 1)
    A = np.empty(m0)
    for k, (v, m) in enumerate(zip(V[:m0], N[:m0])):
        if not m.any(): A[k] = 1; continue
        a = np.array([1, 0, 0]) if abs(m[0]) < .8 else np.array([0, 1, 0]); x = np.cross(m, a); x /= np.linalg.norm(x); y = np.cross(m, x); o = Vector(v + m * .004); s = w = 0.0
        for d in D:
            q = d[0] * x + d[1] * y + d[2] * m; h = t.ray_cast(o, Vector(q), reach); w += d[2]
            if h[0] is not None: s += d[2] * (1 - h[3] / reach) ** .7
        A[k] = 1 - s / w
    out, n = [], 0
    for p in parts[:own]: out.append(A[n:n + len(p['V'])]); n += len(p['V'])
    return out

def pack(name, parts, bones=None, info=None):
    parts = sorted((dict(p) for p in parts), key=lambda p: p['mirror']); cull(parts, bones is False); A = ao(parts); mv = mf = None; pal = sorted({c for p in parts for c in p['C']}); V, C, O, W, F = [], [], [], [], []; n = 0
    for p, a in zip(parts, A):
        if p['mirror'] and mv is None: mv, mf = n, len(F)
        w = p['bone'](p['V']) if callable(p['bone']) else [{p['bone']: 1.}] * len(p['V']); seen = {}
        for f, c in zip(p['F'], p['C']):
            t = []
            for i in f:
                k = (i, c)
                if k not in seen: seen[k] = n; n += 1; V.append(p['V'][i]); C.append(pal.index(c)); O.append(a[i]); W.append(w[i])
                t.append(seen[k])
            F.append(t)
    V, F = np.array(V), np.array(F); names = bones or sorted({x for w in W for b in w for x in (b, kit.flip_name(b))}); lo, hi = V.min(0), V.max(0)
    q = np.round((V - lo) / np.maximum(hi - lo, 1e-9) * STEPS).astype('<u2'); BI = np.zeros((n, 4), 'u1'); BW = np.zeros((n, 4), 'u1')
    for i, w in enumerate(W):
        s = sorted(w.items(), key=lambda x: -x[1])[:4]; t = sum(v for _, v in s); u = [int(round(v / t * 255)) for _, v in s]; u[0] += 255 - sum(u)
        for k, ((b, _), x) in enumerate(zip(s, u)): BI[i, k] = names.index(b); BW[i, k] = x
    assert n < 65536
    # 字节一面一面地放：压缩得更小
    pos = np.diff(np.concatenate([np.zeros((1, 3), 'i4'), q.astype('i4')]), axis=0).astype('<i2').view('u2'); idx = np.diff(np.concatenate([[0], F.ravel()])).astype('<i2').view('u2')
    planes = lambda a: np.concatenate([(a & 255).astype('u1').T.ravel(), (a >> 8).astype('u1').T.ravel()])
    blob = [planes(pos), np.array(C, 'u1'), np.round(np.clip(O, 0, 1) * 63).astype('u1')]
    if bones is not False: blob += [BI.T.ravel(), BW.T.ravel()]
    blob.append(planes(idx[None]).ravel()); data = np.concatenate(blob).tobytes()
    meta = dict(n=n, f=len(F), **({} if mv is None else dict(mv=mv, mf=mf)), lo=[round(float(x), 5) for x in lo], hi=[round(float(x), 5) for x in hi], pal=pal, **({'bones': names} if bones is not False else {}), **(info or {}))
    print(f'{name}: 三角形 {len(F) * 2 - mf if mf is not None else len(F)}（存 {len(F)}）  顶点 {n}  {len(data) // 1024} KB'); return meta, data

def save(items, extra):
    """items: {名字: (meta, data)}。写 cast.json 和 cast.bin。"""
    os.makedirs(OUT, exist_ok=True); at = 0; m = {}; blob = b''
    for k, (meta, data) in items.items(): m[k] = dict(meta, at=at, len=len(data)); at += len(data); blob += data
    open(OUT + '/cast.bin', 'wb').write(blob); json.dump(dict(extra, mesh=m), open(OUT + '/cast.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    import gzip; print('共', len(blob) // 1024, 'KB，压缩后', len(gzip.compress(blob, 9)) // 1024, 'KB')
