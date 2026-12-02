"""兽人造型第六版：一个角色做成干净的低模（每个部件封闭、布线是定好的），量法还是 specs_views.py 那一套。
用法：python3 build_clean.py tiger     → /tmp/ref/<name>_v6_*.png（着色 / 线框 / 破面检查，几个角度）"""
import sys, os
import numpy as np
from scipy import ndimage as ndi
from PIL import Image
import headlib, specs_views
from views import Sheet, FrontSheet
from lowpoly import build_tube, mirror_part
import build_views, rest, preview3, paw, hand

OUT = '/tmp/ref'


def _to_rig(p, bone, B):
    o, R = B[bone]
    return p @ R.T + o


def _to_local(p, bone, B):
    o, R = B[bone]
    return (p - o) @ R


def _swap_side(b):
    return b[:-1] + {'R': 'L', 'L': 'R'}[b[-1]] if b[-1] in 'RL' else b


def _weights(p, part):
    """每个顶点跟哪两根骨头、各占多少。一个筒默认整个跟自己那根骨头，再按下面几样改（后面的盖前面的）：
      ring_bones=[(到哪个位置为止, 骨头 或 (骨头1, 骨头2, 第二根的比重)), ……]   沿骨头一段一段指定；
      skin=函数(这一圈的位置 s, 这个点是一圈里的第几个 k) → 骨头 / (骨头1, 骨头2, 比重) / None   逐个点指定（下摆的前片后片、胯的左右两半）；
      v0=[一圈 K 个，同上]   第一圈逐个点指定（接在别的部件上的那一圈，位置不是自己量的）；
      w0 / w1=(另一根骨头, 比重)   第一圈 / 最后一圈整圈指定。
    关节那一圈一律整圈跟“转一半”的那根骨头（half…，见 figure.js）：两根骨头各带一半的话，关节弯到九十度这一圈就缩到七成，
    弯得再多就捏扁了；跟着一根只转一半的骨头，这一圈大小不变，正好斜在两段中间。
    返回 (每个三角形顶点的两根骨头的名字 (n,3,2), 第二根骨头的比重 (n,3))。"""
    R, K = p['rings'].shape[:2]
    b1 = np.full((R, K), p['bone'], dtype=object)
    b2 = b1.copy()
    w2 = np.zeros((R, K))

    def put(r, k, v):
        if v is None:
            return
        if isinstance(v, str):
            v = (v, v, 0.0)
        b1[r, k], b2[r, k], w2[r, k] = v

    for r, s_ in enumerate(p['ring_s']):
        if part.get('ring_bones'):
            put(r, slice(None), next(b for upto, b in part['ring_bones'] if s_ <= upto))
        if part.get('skin'):
            for k in range(K):
                put(r, k, part['skin'](float(s_), k))
    for k, v in enumerate(part.get('v0', [])):
        put(0, k, v)
    for key, r in (('w0', 0), ('w1', R - 1)):
        if part.get(key):
            b2[r], w2[r] = part[key]
    # 每个三角形顶点是它那一圈里的第几个点：按位置找最近的
    rid = p['rid']
    ring_pts = p['rings'][rid]                                   # (n,3,K,3)
    kid = np.argmin(((ring_pts - p['tris'][:, :, None, :]) ** 2).sum(axis=-1), axis=-1)
    return np.stack([b1[rid, kid], b2[rid, kid]], axis=-1), w2[rid, kid]


def build_body(name, rings=None):
    """身体的筒状部件，按 spec['mesh'] 里写的顺序搭；后搭的可以接在先搭的上面（after），或者是先搭的镜像（mirror）。
    返回 (spec, sheets, parts, 其它)。每个部件带着 sb / sw（蒙皮：跟哪两根骨头、比重）。"""
    spec = specs_views.SPECS[name]
    back, side = Sheet('back', spec['back']), Sheet('side', spec['side'])
    art, fg, diff, head, built = build_views.load_front(name)
    front = FrontSheet(art, built)
    sheets = dict(back=back, side=side, front=front)
    # 正面图上某个部件多算进去的地方（上衣：下巴底下那块在阴影里的脖子——画里它是露在领口里的，量的时候划给了头）
    for key, polys in spec.get('front_add', {}).items():
        for poly in polys:
            front.source[key] = front.source[key] | headlib.poly_mask(poly, (0, 0, art.shape[1], art.shape[0]))
    # 反过来：正面图上这块范围不算这个部件的（front_cut = {部件: [多边形…]}）——压在它前面的东西量得不够准，边上漏了一圈的时候用
    for key, polys in spec.get('front_cut', {}).items():
        for poly in polys:
            front.source[key] = front.source[key] & ~ndi.binary_dilation(headlib.poly_mask(poly, (0, 0, art.shape[1], art.shape[0])), iterations=2)
    # 背面图、侧面图上同样的事（source_add = {'back': {部件: [多边形…]}, 'side': {…}}）：这块范围里人物身上的像素也算这个部件的。
    # 狼：披在肩膀斜坡上的那几撮鬃毛，量的时候划给了头；坎肩最上面那一段的贴图要把它们取进来——它们就是画在这一段上的。
    for which, adds in spec.get('source_add', {}).items():
        sh = sheets[which]
        for key, polys in adds.items():
            for poly in polys:
                sh.source[key] = sh.source[key] | (headlib.poly_mask(poly, (0, 0, sh.art.shape[1], sh.art.shape[0])) & sh.mask)
    px = back.px
    B = rest.bones(rest.rest_joints(spec), spec.get('feet_yaw', (-20.0, 20.0)))
    done = {}
    for part in spec['mesh']:
        part = dict(part)
        if 'mirror' in part:        # 另一侧那个部件的镜像（骨头的名字、蒙皮也换到这一侧）
            src = done[part['mirror']]
            p = mirror_part(src, part['name'], part['bone'])
            p['sb'] = np.vectorize(_swap_side, otypes=[object])(src['sb'])[:, ::-1]
            p['sw'] = src['sw'][:, ::-1]
            done[p['name']] = p
            continue
        after = part.pop('after', None)
        if after and 'given' in after:      # 第一圈是外面给的（上衣的领口 = 头的脖子那一圈；rings 里是身架坐标）
            if rings:
                part['ring0'] = _to_local(rings[after['given']], part['bone'], B)
        elif after:                 # 第一圈接在别的部件上：那一圈顶点换算到这根骨头的坐标里
            src = done[after['part']]
            if 'hole' in after:
                ring = src['loops'][after['hole']]
            elif 'leg' in after:    # 裆：胯最下面一圈一分为二，中间从前到后补三个点（两条腿共用）
                H = src['rings'][-1]
                drop = after.get('drop', 40.0) / px
                c2 = np.array([(H[3][0] + H[7][0]) / 2, H[3][1] - drop, 0.0])
                c1 = np.array([H[3][0] * 0.6, H[3][1] - drop * 0.6, 0.0])
                c3 = np.array([H[7][0] * 0.6, H[7][1] - drop * 0.6, 0.0])
                ring = np.array([H[0], H[1], H[2], H[3], c1, c2, c3, H[7]] if after['leg'] == 'R' else [c3, c2, c1, H[3], H[4], H[5], H[6], H[7]])
            else:
                ring = src['rings'][after.get('ring', -1)]
            part['ring0'] = _to_local(_to_rig(ring, src['bone'], B), part['bone'], B)
        if 'clamp' in part:
            part['clamp_z'] = (B[part['bone']], *part.pop('clamp'))
        if part.get('kind') == 'paw':   # 脚不是筒：脚踝那一圈往下、往前拐，前头长出四个脚趾（paw.py）
            p = paw.build(part, sheets, ground=-float(B[part['bone']][0][1]) * px)
        elif part.get('kind') == 'hand':    # 手也不是筒：手背、三根卷回来的手指、拇指（hand.py）
            p = hand.build(part, sheets)
        else:
            p = build_tube(part, sheets)
        p['sb'], p['sw'] = _weights(p, part)
        done[p['name']] = p
        i = p['info']
        print(f"  {p['name']:10s} {i['tris']:4d} 面  {i['rings']:2d} 圈  宽 {i['wide']:5.1f} 厚 {i['deep']:5.1f}  截面 {i['stations']}")
    parts = list(done.values())
    helpers = {q['name'] for q in spec['mesh'] if q.get('helper')}      # 只用来给别的部件做镜像的，不进模型
    parts = [q for q in parts if q['name'] not in helpers]
    return spec, sheets, parts, dict(art=art, fg=fg, diff=diff, head=head, front=built, bones=B)


def merge(parts, groups, B):
    """按“件”合起来（上衣 = 身子 + 袖子 + 袖口……）：先把每个部件摆到站直时的位置（身架坐标），再把同一件的拼成一个部件，
    查它是不是一整个封闭的网格。不在 groups 里的部件各自成一件。返回的部件坐标都是身架坐标（space='rig'），带蒙皮。"""
    from lowpoly import check_closed
    placed = {p['name']: p for p in rest.place(parts, B)}
    used = {n for names in groups.values() for n in names}
    out = []
    for gname, names in list(groups.items()) + [(n, [n]) for n in placed if n not in used]:
        ps = [placed[n] for n in names]
        tiles, tile, off = [], [], 0
        for q in ps:
            tiles += list(q['tiles'])
            tile.append(q['tile'] + off)
            off += len(q['tiles'])
        sb = [q['sb'] if 'sb' in q else np.full((len(q['tris']), 3, 2), q['bone'], dtype=object) for q in ps]
        sw = [q['sw'] if 'sw' in q else np.zeros((len(q['tris']), 3)) for q in ps]
        g = dict(name=gname, bone=ps[0]['bone'], space='rig', tris=np.concatenate([q['tris'] for q in ps]), uv=np.concatenate([q['uv'] for q in ps]),
                 tile=np.concatenate(tile), tiles=tiles, shade=np.concatenate([q.get('shade', np.ones(len(q['tris']))) for q in ps]),
                 sb=np.concatenate(sb), sw=np.concatenate(sw), made_of=names)
        check_closed(g['tris'], gname)
        check_skin(g)
        out.append(g)
    return out


def check_skin(g):
    """同一个位置上的顶点（两个部件共用的那一圈）蒙皮必须一样，不然一动起来这一圈就裂开了。"""
    seen = {}
    bad = 0
    for p, (a, b), w in zip(np.round(g['tris'].reshape(-1, 3) * 1e5).astype(np.int64), g['sb'].reshape(-1, 2), g['sw'].reshape(-1)):
        w = round(float(w), 3)
        key = (a, a, 0.0) if w == 0 or a == b else (b, b, 0.0) if w == 1 else ((a, b, w) if a < b else (b, a, round(1 - w, 3)))
        if seen.setdefault(tuple(p), key) != key:
            bad += 1
            if bad <= 4:
                print(f'    ！{g["name"]}：同一个点两种蒙皮 {seen[tuple(p)]} / {key}  位置 {p / 1e5}')
    assert bad == 0, f'{g["name"]}：有 {bad} 处共用的顶点蒙皮对不上'


# 蒙皮用的骨头。fore1–3、palm 是 figure.js 里专门给蒙皮的胳膊加的：拳头（palm）顺着小臂、只绕小臂拧，拧的角度一段一段分摊在小臂上
# half…：关节上“转一半”的骨头（肩、肘、胯、膝、踝）。
# 上衣的下摆整个跟身子，不跟原来袍子用的前片 / 后片（skirtF / skirtB）：试过，那两片是给长袍设计的，腿一迈就掀到腰带，短上衣跟着掀就露出一大截裤子。
BONES = ['body', 'torso', 'head', 'halfHead', 'tail', 'shoulderR', 'shoulderL', 'elbowR', 'elbowL', 'fore1R', 'fore1L', 'fore2R', 'fore2L', 'fore3R', 'fore3L',
         'palmR', 'palmL', 'halfPalmR', 'halfPalmL', 'hipR', 'hipL', 'kneeR', 'kneeL', 'footR', 'footL',
         'halfShoulderR', 'halfShoulderL', 'halfElbowR', 'halfElbowL', 'halfHipR', 'halfHipL', 'halfKneeR', 'halfKneeL', 'halfFootR', 'halfFootL']


def build(name):
    """整个角色。返回的东西和 build_views.build 一样的格式（pack.py 两边都认），不同的是：
    body 里是“一件一件”的东西（上衣、裤子连腿脚、两条胳膊、头、尾巴、带子），坐标是站直时的身架坐标，每个顶点带蒙皮（跟哪两根骨头、比重）。"""
    import relief_side, extras_clean, headmesh, specs
    from loft import build_loft
    spec, sheets, parts, x = build_body(name)
    side = sheets['side']
    J = rest.rest_joints(spec)
    J['tail'] = np.array([spec['fwd']['tail'], spec['reliefs']['tail']['at_height'], 0.0]) / spec['back']['px']
    J['neck'] = build_views.neck_joint(spec, sheets)
    B = rest.bones(J, spec.get('feet_yaw', (-20.0, 20.0)))
    tail = [extras_clean.build_tail(spec, side, spec['back'])]
    # 腰带垂下来的带子：下摆以下贴着裤子垂，所以要知道站直时裤子在上衣那根骨头的坐标里在哪
    host = next(p for p in spec['mesh'] if p['name'] == 'torso')
    legs = np.concatenate([q['tris'] for q in rest.place([p for p in parts if p['name'] in ('hips', 'thighL', 'thighR')], B)])
    below = (legs - J['torso']) * spec['back']['px']
    extra = [extras_clean.build_sash(f, sheets, host, below=below) for f in spec.get('flaps', [])]
    if 'quiver' in spec:        # 背上的箭袋（狐狸）
        extra.append(extras_clean.build_quiver(spec['quiver'], sheets, float(spec['back']['joints']['torso'][1])))
    # 头：后脑勺的放样、喉咙只当“形状的依据”，出来的是 headmesh 重新搭的一个头和两只耳朵
    face = getattr(specs, name.upper())
    fmask = headlib.refine_mask(x['fg'], x['diff'], face['box'], face.get('thr', 5.0))
    old = [build_loft(spec.get('skull6', spec['skull']), sheets)] + relief_side.build_throat(spec, side)
    head = headmesh.build(spec['head_mesh'], face, x['head'], old, sheets['back'], side, x['art'], fmask, spec['back']['px'])
    pieces = dict(spec['pieces'])
    if head[0].get('neck_rings'):
        # 头接在上衣上：上衣最上面一圈就是脖子在领口的那一圈。头搭好了才知道这一圈在哪，所以身体再搭一遍，把这一圈给上衣。
        print('  —— 头接在上衣上：按领口那一圈把身体再搭一遍 ——')
        spec, sheets, parts, x = build_body(name, rings=dict(collar=_to_rig(head[0]['neck_rings']['collar'], 'head', B)))
        pieces['jacket'] = list(pieces['jacket']) + [p['name'] for p in head]
    else:
        pieces['head'] = [p['name'] for p in head]
    for p in tail + extra + head:
        print(f"  {p['name']:10s} {len(p['tris']):4d} 面  {p.get('info', '')}")
    body = merge(parts + tail + extra + head, pieces, B)
    for g in body:
        print(f"  ▸ {g['name']:9s} {len(g['tris']):4d} 面  = {' + '.join(g['made_of'])}")
    return dict(spec=spec, sheets=sheets, body=body, kept=[], head_extra=[], front=x['front'], head=x['head'], J=J,
                art=x['art'], fg=x['fg'], diff=x['diff'], clean_head=True, skin=True, bones=BONES, fist=spec.get('fist', 'L'))


def sheet_of(placed, views, scale=300.0, size=(700, 520), center=(0.0, 0.93, 0.0)):
    """几个角度各三张：着色、线框、破面检查。"""
    rows = [[], [], []]
    stats = []
    for yaw, elev in views:
        a = preview3.render(placed, yaw, elev, scale=scale, size=size, center=center, bg=(233, 226, 207))[0]
        b, _ = preview3.render_check(placed, yaw, elev, scale=scale, size=size, center=center, shaded=False)
        c, st = preview3.render_check(placed, yaw, elev, scale=scale, size=size, center=center, wire=False)
        rows[0].append(a); rows[1].append(b); rows[2].append(c)
        stats.append(st)
    W, H = size[1], size[0]
    out = Image.new('RGB', (len(views) * (W + 4) - 4, 3 * (H + 4) - 4), (30, 30, 30))
    for r in range(3):
        for i, im in enumerate(rows[r]):
            out.paste(im, (i * (W + 4), r * (H + 4)))
    return out, stats


if __name__ == '__main__':
    # 离线检查整个角色（站直）：一圈角度 + 从上、从下各看两眼，每个角度出 着色 / 线框 / 破面检查 三张。
    # 从下往上看的角度游戏里拍不了（地面挡着），下摆、袖口里面、下巴底下有没有破面只能在这里查。
    name = sys.argv[1]
    os.makedirs(OUT, exist_ok=True)
    m = build(name)
    placed = m['body']          # 已经摆在站直时的位置上了
    parts = placed
    views = [(0, 4), (45, 4), (90, 4), (135, 4), (180, 4), (270, 4), (30, 55), (200, 55), (20, -40), (160, -40), (250, -40)]
    im, stats = sheet_of(placed, views)
    im.save(f'{OUT}/{name}_v6_body.png')
    print('面数', sum(len(p['tris']) for p in parts), '（不含兵器）')
    for (yaw, elev), st in zip(views, stats):
        print(f'  绕 {yaw:3d}° 俯仰 {elev:+3d}°  破面像素 {st["inside"]}')
    print('合计破面像素', sum(st['inside'] for st in stats), '→', f'{OUT}/{name}_v6_body.png')
