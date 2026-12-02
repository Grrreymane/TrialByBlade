"""把做好的角色写成游戏能直接读的数据：src/view/beast_art/models.json + 每个物种一张贴图。
用法：python3 export.py tiger [wolf fox]"""
from specs_views import SPECS as SPECS_VIEWS
import sys, os, json, base64
import numpy as np
from PIL import Image
import headlib, specs, specs_body, specs_views
from pack import assemble, assemble_v5

OUT = os.path.join(headlib.HERE, '../../src/view/beast_art')
os.makedirs(OUT, exist_ok=True)
art = headlib.load_art()
fg = np.load(os.path.join(headlib.HERE, 'mask.npy'))
diff = headlib.background_diff(art, fg)
path = os.path.join(OUT, 'models.json')
data = json.load(open(path)) if os.path.exists(path) else {}
b64 = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
q16 = lambda a, s: np.clip(np.round(a / s * 65535), 0, 65535).astype('<u2')
def pack_mesh(p, u, c, px, Wa, Ha, gray=False):
    """三角形散着的顶点 → 去重后的顶点表 + 索引。c：每个顶点的颜色（gray=True 时只存一个明暗值）。"""
    key = np.round(np.hstack([p * px * 16, u * 16, c * 255])).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return p[first], u[first], c[first], inv.reshape(-1)


def export_v5(name):
    """第五版的格式：头和第四版一样；身体的每个部件多一个 space（'bone'：已经在骨头自己的坐标里；'sheet'：还在正面图的站姿下），
    顶点多一个明暗值；多了 rest（站直时的关节，骨架的尺寸取它）。"""
    m = assemble_v5(name)
    px = m['px']
    Ha, Wa, _ = m['atlas'].shape
    H = m['head']
    pos = H['tris'].reshape(-1, 3) / px
    uvA, uvB = H['uvA'].reshape(-1, 2), H['uvB'].reshape(-1, 2)
    col, ramp = H['cols'].reshape(-1, 3), H['ramp'].reshape(-1)
    okA, okB = np.repeat(H['okA'], 3), np.repeat(H['okB'], 3)
    key = np.round(np.hstack([pos * px * 16, uvA * 16, uvB * 16, col * 255, ramp[:, None] * 255])).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1)
    cnt = np.bincount(inv)
    okA, okB = np.bincount(inv, okA) / cnt, np.bincount(inv, okB) / cnt
    pos, uvA, uvB, col, ramp = pos[first], uvA[first], uvB[first], col[first], ramp[first]
    assert len(pos) < 65536
    if len(pos):
        lo, hi = pos.min(axis=0), pos.max(axis=0)
        head = {
            'lo': lo.round(5).tolist(), 'hi': hi.round(5).tolist(), 'pos': b64(q16(pos - lo, hi - lo)),
            'uvA': b64(q16(uvA, [Wa, Ha])), 'uvB': b64(q16(uvB, [Wa, Ha])),
            'aux': b64(np.clip(np.round(np.stack([okA, okB, ramp], axis=1) * 255), 0, 255).astype(np.uint8)),
            'col': b64(np.clip(np.round(col * 255), 0, 255).astype(np.uint8)), 'idx': b64(inv.astype('<u2')),
        }
        head_top = float(pos[:, 1].max())
    else:      # 第六版：头是 body 里的一件
        head = None
        head_top = max(float(b['tris'][..., 1].max()) for b in m['body']) - m['rest']['neck'][1]     # 整个模型最高的地方就是头顶（头现在和上衣是一件）
    skin = None
    if m.get('skin'):
        # 蒙皮的网格：顶点在站直时的身架坐标里；每个顶点两根骨头（bi：在 bones 里的序号）和第二根的比重（bw，0–255）
        bidx = {n: i for i, n in enumerate(m['bones'])}
        P, U, C, BI, BW, I, parts = [], [], [], [], [], [], []
        base = 0
        for b in m['body']:
            p, u = b['tris'].reshape(-1, 3), b['uv'].reshape(-1, 2)
            c = np.repeat(b['shade'], 3)[:, None]
            bi = np.array([[bidx[a], bidx[b_]] for a, b_ in b['sb'].reshape(-1, 2)])
            bw = np.round(b['sw'].reshape(-1, 1) * 255)
            key = np.round(np.hstack([p * px * 16, u * 16, c * 255, bi, bw])).astype(np.int64)
            _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
            parts.append({'name': b['name'], 'start': int(sum(len(i) for i in I)), 'count': int(inv.size)})
            P.append(p[first]); U.append(u[first]); C.append(c[first]); BI.append(bi[first]); BW.append(bw[first]); I.append(inv.reshape(-1) + base)
            base += len(first)
        P, U, C, BI, BW, I = np.vstack(P), np.vstack(U), np.vstack(C), np.vstack(BI), np.vstack(BW), np.concatenate(I)
        assert len(P) < 65536
        lo, hi = P.min(axis=0), P.max(axis=0)
        skin = {'lo': lo.round(5).tolist(), 'hi': hi.round(5).tolist(), 'pos': b64(q16(P - lo, hi - lo)), 'uv': b64(q16(U, [Wa, Ha])),
                'shade': b64(np.clip(np.round(C[:, 0] * 255), 0, 255).astype(np.uint8)), 'bi': b64(BI.astype(np.uint8)), 'bw': b64(BW[:, 0].astype(np.uint8)),
                'idx': b64(I.astype('<u2')), 'parts': parts, 'bones': m['bones'],
                'gripDiag': float(SPECS_VIEWS[name].get('hand', {}).get('diag', 0.0))}      # 手心的空当斜多少度（figure.js 摆手的时候要用）
        hc = SPECS_VIEWS[name].get('hand', {})
        # 后做的角色另外带的几样（老虎没有，游戏里用老虎验收时的默认值，见 beast_art.js 的 bindSkin）：
        #   gripYaw 站直时兵器比手心的空当往外偏多少度；gripReach 手心的空当离手腕多远（米）；foreTwist 手绕小臂拧的角度怎么分给小臂上的三圈
        if 'yaw' in hc:
            skin['gripYaw'] = float(hc['yaw'])
        if 'reach' in hc:
            skin['gripReach'] = round(float(hc['reach']) / px, 4)
        if 'fore_twist' in SPECS_VIEWS[name]:
            skin['foreTwist'] = [float(v) for v in SPECS_VIEWS[name]['fore_twist']]
        m = dict(m, body=[])
    P, U, C, I, parts = [], [], [], [], []
    base = 0
    for b in m['body']:
        p, u = b['tris'].reshape(-1, 3), b['uv'].reshape(-1, 2)
        c = np.repeat(b['shade'], 3)[:, None]
        p, u, c, inv = pack_mesh(p, u, c, px, Wa, Ha)
        parts.append({'name': b['name'], 'bone': b['bone'], 'space': b['space'], 'start': int(sum(len(i) for i in I)), 'count': int(inv.size)})
        P.append(p); U.append(u); C.append(c); I.append(inv + base)
        base += len(p)
    bodyd = None
    if P:
        P, U, C, I = np.vstack(P), np.vstack(U), np.vstack(C), np.concatenate(I)
        assert len(P) < 65536
        lo, hi = P.min(axis=0), P.max(axis=0)
        bodyd = {'lo': lo.round(5).tolist(), 'hi': hi.round(5).tolist(), 'pos': b64(q16(P - lo, hi - lo)), 'uv': b64(q16(U, [Wa, Ha])),
                 'shade': b64(np.clip(np.round(C[:, 0] * 255), 0, 255).astype(np.uint8)), 'idx': b64(I.astype('<u2')), 'parts': parts}
    bs, vs, A = m['spec'], m['vspec'], m['arms']

    def pack3(tris, uv, cols=None):
        p, u = tris.reshape(-1, 3), uv.reshape(-1, 2)
        c = np.ones((len(p), 3)) if cols is None else cols.reshape(-1, 3)
        p, u, c, inv = pack_mesh(p, u, c, px, Wa, Ha)
        lo, hi = p.min(axis=0), p.max(axis=0)
        hi = np.maximum(hi, lo + 1e-6)
        return {'lo': lo.round(5).tolist(), 'hi': hi.round(5).tolist(), 'pos': b64(q16(p - lo, hi - lo)), 'uv': b64(q16(u, [Wa, Ha])),
                'col': b64(np.clip(np.round(c * 255), 0, 255).astype(np.uint8)), 'idx': b64(inv.astype('<u2'))}

    arms = pack3(A['tris'], A['uv'], A['cols'])
    arms.update(kind=A['kind'], frame=np.round(A['frame'], 5).tolist(), at=A['at'], tip=round(A['tip'], 4), base=round(A['base'], 4))
    if A['kind'] == 'spear':
        arms.update(back=round(A['back'], 4), grip=round(A['grip'], 4), gripOff=A['grip_off'])
        arms['tassel'] = dict(pack3(A['tassel']['tris'], A['tassel']['uv']), at=np.round(A['tassel_at'], 4).tolist())
    if A['kind'] == 'bow':
        arms.update(nock=np.round(A['nock'], 4).tolist(), string=A['string'])
    Image.fromarray(np.clip(m['atlas'], 0, 255).astype(np.uint8)).save(os.path.join(OUT, name + '.webp'), quality=90, method=6)
    fy = vs.get('feet_yaw', (-20, 20))
    data[name] = {
        'head': head, 'body': bodyd, 'joints': m['joints'], 'rest': m['rest'], 'shade': np.round(m['shade'], 3).tolist(), 'arms': arms,
        'sheet': {'head': [m['head_yaw'], m['head_pitch']], 'feet': bs.get('feet', {'R': -15, 'L': 15}), 'restFeet': {'R': fy[0], 'L': fy[1]}},
        'fist': m['fist'], 'height': round(m['rest']['neck'][1] + head_top, 3),
    }
    if head is None:
        data[name]['closed'] = True       # 每个部件都是封闭的、面朝外：游戏里只画正面（beast_art.js 的 artMaterial）
    if skin:
        data[name]['skin'] = skin
    print(name, '（第六版）' if head is None else '（第五版）', 'head verts', len(pos), 'body verts', len(P) if bodyd else (len(BW) if skin else 0), 'weapon tris', len(A['tris']), 'tris', m['info']['tris'], 'atlas', (Wa, Ha),
          os.path.getsize(os.path.join(OUT, name + '.webp')) // 1024, 'KB')


for name in sys.argv[1:]:
    if name in specs_views.SPECS:
        export_v5(name)
        continue
    m = assemble(name, art, fg, diff)
    H = m['head']
    nH = len(H['tris'])
    Ha, Wa, _ = m['atlas'].shape
    px = m['px']
    # —— 头（头部坐标，原点在脖子根）——
    pos = H['tris'].reshape(-1, 3) / px
    uvA, uvB = m['uvA'][:nH].reshape(-1, 2), m['uvB'][:nH].reshape(-1, 2)
    col, ramp = H['cols'].reshape(-1, 3), H['ramp'].reshape(-1)
    okA, okB = np.repeat(H['okA'], 3), np.repeat(H['okB'], 3)
    key = np.round(np.hstack([pos * px * 16, uvA * 16, uvB * 16, col * 255, ramp[:, None] * 255])).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1)
    cnt = np.bincount(inv)
    okA, okB = np.bincount(inv, okA) / cnt, np.bincount(inv, okB) / cnt
    pos, uvA, uvB, col, ramp = pos[first], uvA[first], uvB[first], col[first], ramp[first]
    lo, hi = pos.min(axis=0), pos.max(axis=0)
    head = {
        'lo': lo.round(5).tolist(), 'hi': hi.round(5).tolist(), 'pos': b64(q16(pos - lo, hi - lo)),
        'uvA': b64(q16(uvA, [Wa, Ha])), 'uvB': b64(q16(uvB, [Wa, Ha])),
        'aux': b64(np.clip(np.round(np.stack([okA, okB, ramp], axis=1) * 255), 0, 255).astype(np.uint8)),
        'col': b64(np.clip(np.round(col * 255), 0, 255).astype(np.uint8)), 'idx': b64(inv.astype('<u2')),
    }
    # —— 身体（身架坐标，设计稿的站姿）——
    bt, buv, bk = m['tris'][nH:], m['uvA'][nH:], m['bones'][nH:]
    P, U, I, parts = [], [], [], []
    base = 0
    for k, (pname, bone) in enumerate(m['parts']):
        sel = bk == k
        p, u = bt[sel].reshape(-1, 3), buv[sel].reshape(-1, 2)
        key = np.round(np.hstack([p * px * 16, u * 16])).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        parts.append({'name': pname, 'bone': bone, 'start': int(sum(len(i) for i in I)), 'count': int(inv.size)})
        P.append(p[first]); U.append(u[first]); I.append(inv.reshape(-1) + base)
        base += len(first)
    P, U, I = np.vstack(P), np.vstack(U), np.concatenate(I)
    assert len(P) < 65536
    lo, hi = P.min(axis=0), P.max(axis=0)
    bodyd = {'lo': lo.round(5).tolist(), 'hi': hi.round(5).tolist(), 'pos': b64(q16(P - lo, hi - lo)), 'uv': b64(q16(U, [Wa, Ha])),
             'idx': b64(I.astype('<u2')), 'parts': parts}
    bs = m['spec']
    # —— 兵器（兵器坐标：剑、枪的 x 指向剑尖/枪尖，原点在握着它的手心；弓的 x 是箭飞出去的方向，原点在弓把）——
    A = m['arms']

    def pack3(tris, uv, cols=None):
        p, u = tris.reshape(-1, 3), uv.reshape(-1, 2)
        c = np.ones((len(p), 3)) if cols is None else cols.reshape(-1, 3)
        key = np.round(np.hstack([p * px * 16, u * 16, c * 255])).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        p, u, c = p[first], u[first], c[first]
        lo, hi = p.min(axis=0), p.max(axis=0)
        hi = np.maximum(hi, lo + 1e-6)
        return {'lo': lo.round(5).tolist(), 'hi': hi.round(5).tolist(), 'pos': b64(q16(p - lo, hi - lo)), 'uv': b64(q16(u, [Wa, Ha])),
                'col': b64(np.clip(np.round(c * 255), 0, 255).astype(np.uint8)), 'idx': b64(inv.reshape(-1).astype('<u2'))}

    arms = pack3(A['tris'], A['uv'], A['cols'])
    arms.update(kind=A['kind'], frame=np.round(A['frame'], 5).tolist(), at=A['at'], tip=round(A['tip'], 4), base=round(A['base'], 4))
    if A['kind'] == 'spear':
        arms.update(back=round(A['back'], 4), grip=round(A['grip'], 4), gripOff=A['grip_off'])
        arms['tassel'] = dict(pack3(A['tassel']['tris'], A['tassel']['uv']), at=np.round(A['tassel_at'], 4).tolist())
    if A['kind'] == 'bow':
        arms.update(nock=np.round(A['nock'], 4).tolist(), string=A['string'])
    Image.fromarray(np.clip(m['atlas'], 0, 255).astype(np.uint8)).save(os.path.join(OUT, name + '.webp'), quality=90, method=6)
    data[name] = {
        'head': head, 'body': bodyd, 'joints': {**m['joints'], 'neck': m['neck']}, 'shade': np.round(m['shade'], 3).tolist(),
        'arms': arms,
        'sheet': {'head': [m['head_yaw'], m['head_pitch']], 'feet': bs.get('feet', {'R': -15, 'L': 15})},
        'height': round(float(max(hi[1], (H['tris'][..., 1].max() / px) + m['neck'][1])), 3),
    }
    print(name, 'head verts', len(pos), 'body verts', len(P), 'weapon tris', len(A['tris']), 'tris', nH + len(bt), 'atlas', (Wa, Ha), os.path.getsize(os.path.join(OUT, name + '.webp')) // 1024, 'KB')
json.dump(data, open(path, 'w'))
print('models.json', os.path.getsize(path) // 1024, 'KB')
