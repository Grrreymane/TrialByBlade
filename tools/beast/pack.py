"""把头和身体拼成一个角色：统一到身架坐标，所有小图拼成一张贴图。"""
import math
import numpy as np
from PIL import Image
import headlib, head, body, weapon, specs, specs_body


def _shelf(sizes, width):
    """简单的分层排布。sizes: [(w, h)]，返回每块的左上角和总高。"""
    order = sorted(range(len(sizes)), key=lambda i: -sizes[i][1])
    pos = [None] * len(sizes)
    x = y = row = 0
    for i in order:
        w, h = sizes[i]
        if x + w > width:
            x, y, row = 0, y + row, 0
        pos[i] = (x, y)
        x += w
        row = max(row, h)
    return pos, y + row


def assemble(name, art, fg, diff):
    hs = getattr(specs, name.upper())
    bs = getattr(specs_body, name.upper())
    H = head.build_head(hs, art, fg, diff)
    full = np.zeros(fg.shape, bool)
    x0, y0, x1, y1 = H['box']
    full[y0:y1, x0:x1] = H['mask']
    B = body.build_body(bs, art, fg, diff, full)
    rig = B['rig']
    F = H['frame']
    # 头：头部坐标（像素）→ 身架坐标（米）。头的前后位置：脖子根放在身体正面那层稍靠前一点
    axes = np.stack([[F.x @ rig.fwd, F.x @ rig.up, F.x @ rig.right], [F.y @ rig.fwd, F.y @ rig.up, F.y @ rig.right], [F.n @ rig.fwd, F.n @ rig.up, F.n @ rig.right]])
    pv = H['pivot']
    neck = rig.to_rig(rig.cam(np.array([pv[0], -pv[1]]), bs.get('neck_z', 10.0)))
    # 兵器（照设计稿做的；浮雕部件的小图和身体的一起拼进贴图）
    W = None
    if bs.get('arms'):
        by = {q['name']: q for q in B['spec']['parts']}

        def depth_of(name, uv):
            q = by[name]
            (ua, va, za), (ub, vb, zb) = q['axis']
            ax = np.array([ub - ua, vb - va], float)
            t = float(np.clip(((np.asarray(uv, float) - [ua, va]) @ ax) / max(ax @ ax, 1e-6), -0.4, 1.4))
            return za + t * (zb - za) + q.get('push', 0.0) + q.get('_lift', 0.0)

        def zbody_of(exclude):
            x0, y0, x1, y1 = bs['box']
            f = np.full(B['figure'].shape, -np.inf)
            for q in B['spec']['parts']:
                if q['name'] in exclude or '_front' not in q:
                    continue
                ys, xs, val = q['_front']
                np.maximum.at(f, (ys, xs), val)
            z = np.full(fg.shape, np.nan)
            gy, gx = np.nonzero(np.isfinite(f))
            z[gy + y0, gx + x0] = rig.cam(np.stack([gx + x0 + 0.5, gy + y0 + 0.5], axis=1), f[gy, gx])[:, 2]
            return z

        W = weapon.build_weapon(bs['arms'], art, B['mask'], rig, B['joints'], depth_of, zbody_of)
        print('  weapon', W['kind'], W.get('note'), 'tilt', W.get('tilt'))
    wrel = (W['reliefs'] + ([W['tassel']] if W and 'tassel' in W else [])) if W else []
    # 贴图：头的三连张原样放进去；身体每个部件两张（背面那张缩一半）；兵器的浮雕每块一张
    tiles = [H['atlas']]
    scale = [1.0]
    for p in B['parts']:
        tiles += [p['tiles'][0], np.asarray(Image.fromarray(np.clip(p['tiles'][1], 0, 255).astype(np.uint8)).resize(
            (max(2, p['tiles'][1].shape[1] // 2), max(2, p['tiles'][1].shape[0] // 2)), Image.BILINEAR)).astype(float)]
        scale += [1.0, 0.5]
    nbody = len(tiles)
    tiles += [r['tiles'][0] for r in wrel]
    scale += [1.0] * len(wrel)
    G = 3  # 每块四周留一圈（把边上的颜色往外复制），免得缩小时串色
    padded = [np.pad(t, ((G, G), (G, G), (0, 0)), mode='edge') for t in tiles]
    sizes = [(t.shape[1], t.shape[0]) for t in padded]
    width = 1024
    pos, height = _shelf(sizes, width)
    atlas = np.zeros((height, width, 3))
    for t, (x, y) in zip(padded, pos):
        atlas[y:y + t.shape[0], x:x + t.shape[1]] = t
    off = [np.array([x + G, y + G], float) for x, y in pos]
    tris = [(H['tris'].reshape(-1, 3) @ axes / rig.px + neck).reshape(-1, 3, 3)]
    uvA, uvB = [H['uvA'] + off[0]], [H['uvB'] + off[0]]
    okA, okB, ramp, cols = [H['okA']], [H['okB']], [H['ramp']], [H['cols']]
    bones = [np.full(len(H['tris']), -1)]
    names = []
    for k, p in enumerate(B['parts']):
        n = len(p['tris'])
        uv = np.where((p['tile'] == 0)[:, None, None], p['uv'] * scale[1 + 2 * k] + off[1 + 2 * k], p['uv'] * scale[2 + 2 * k] + off[2 + 2 * k])
        tris.append(p['tris']); uvA.append(uv); uvB.append(uv)
        okA.append(np.ones(n)); okB.append(np.ones(n)); ramp.append(np.zeros((n, 3))); cols.append(np.ones((n, 3, 3)))
        bones.append(np.full(n, k)); names.append((p['name'], p['bone']))
    cat = lambda x: np.concatenate(x)
    white = off[0] + np.array([H['atlas'].shape[1] - 16.0, 16.0])
    arms = None
    if W:
        # 兵器坐标里的面片：浮雕（贴图）+ 杆子之类（纯色，贴图取那一小块白，颜色写在顶点上）
        wt, wu, wc = [], [], []
        for k, r in enumerate(W['reliefs']):
            wt.append(r['tris']); wu.append(r['uv'] + off[nbody + k]); wc.append(np.ones((len(r['tris']), 3, 3)))
        if len(W['tris']):
            wt.append(W['tris']); wu.append(np.broadcast_to(white, (len(W['tris']), 3, 2))); wc.append(W['cols'])
        arms = dict(W, tris=cat(wt), uv=cat(wu), cols=cat(wc))
        if 'tassel' in W:
            arms['tassel'] = dict(tris=W['tassel']['tris'], uv=W['tassel']['uv'] + off[nbody + len(W['reliefs'])])
        # 预览用：设计稿站姿下兵器在身架坐标里的位置
        R = np.array(W['frame'])
        rigt = [arms['tris'].reshape(-1, 3) @ R + W['origin']]
        rigu, rigc = [arms['uv']], [arms['cols']]
        if 'tassel' in W:
            rigt.append(W['tassel_rig'].reshape(-1, 3)); rigu.append(arms['tassel']['uv']); rigc.append(np.ones((len(W['tassel_rig']), 3, 3)))
        if 'string_tris' in W:
            st = W['string_tris']
            rigt.append(st.reshape(-1, 3) @ R + W['origin']); rigu.append(np.broadcast_to(white, (len(st), 3, 2)))
            rigc.append(np.broadcast_to(np.asarray(W['string'], float), (len(st), 3, 3)))
        n = sum(len(u) for u in rigu)
        tris.append(np.vstack(rigt).reshape(-1, 3, 3)); uvA.append(cat(rigu)); uvB.append(cat(rigu))
        okA.append(np.ones(n)); okB.append(np.ones(n)); ramp.append(np.zeros((n, 3))); cols.append(cat(rigc)); bones.append(np.full(n, -2))
    yaw = math.degrees(math.atan2(-axes[0][2], axes[0][0]))
    pitch = -math.degrees(math.asin(max(-1, min(1, axes[0][1]))))
    return dict(
        tris=cat(tris), uvA=cat(uvA), uvB=cat(uvB), okA=cat(okA), okB=cat(okB), ramp=cat(ramp), cols=cat(cols), bones=cat(bones),
        atlas=atlas, shade=H['shade'], parts=names, joints=B['joints'], neck=neck.round(4).tolist(), head_yaw=round(yaw, 2), head_pitch=round(pitch, 2),
        head_right=axes[2], px=rig.px, eps=bs.get('eps', 8.0), box=bs['box'], spec=bs, head=H, arms=arms, white=white,
        info=dict(tris=int(sum(len(t) for t in tris)), atlas=atlas.shape[:2], head_yaw=round(yaw, 1), head_pitch=round(pitch, 1), neck=neck.round(3).tolist()),
    )


def assemble_v5(name):
    """第五版：身体是三张图放样的（build_views.py），脸照侧面图校过深度，后脑勺照背面图 + 侧面图；兵器和握兵器的手沿用第四版。
    返回的东西和 assemble 一样的格式，多了 rest（站直时的关节）、每个部件在哪个坐标里（space）、每个三角形的明暗（body_shade）。"""
    import build_views, build_clean, specs_views
    # 有 mesh 的角色（第六版：干净的低模）走 build_clean，其余的还是第五版的放样
    m = (build_clean if 'mesh' in specs_views.SPECS[name] else build_views).build(name)
    H, B, spec = m['head'], m['front'], m['spec']
    bs, rig, art, fg = B['spec'], B['rig'], m['art'], m['fg']
    px = rig.px
    F = H['frame']
    axes = np.stack([[F.x @ rig.fwd, F.x @ rig.up, F.x @ rig.right], [F.y @ rig.fwd, F.y @ rig.up, F.y @ rig.right], [F.n @ rig.fwd, F.n @ rig.up, F.n @ rig.right]])
    clean_head = m.get('clean_head', False)       # 第六版：头是普通部件（在 body 里），第四版那张“脸”不出了
    # —— 兵器：和第四版一模一样（握的位置、斜多少都是照正面图的站姿算的）——
    W = None
    if bs.get('arms'):
        by = {q['name']: q for q in bs['parts']}

        def depth_of(pname, uv):
            q = by[pname]
            (ua, va, za), (ub, vb, zb) = q['axis']
            ax = np.array([ub - ua, vb - va], float)
            t = float(np.clip(((np.asarray(uv, float) - [ua, va]) @ ax) / max(ax @ ax, 1e-6), -0.4, 1.4))
            return za + t * (zb - za) + q.get('push', 0.0) + q.get('_lift', 0.0)

        def zbody_of(exclude):
            x0, y0, x1, y1 = bs['box']
            f = np.full(B['figure'].shape, -np.inf)
            for q in bs['parts']:
                if q['name'] in exclude or '_front' not in q:
                    continue
                ys, xs, val = q['_front']
                np.maximum.at(f, (ys, xs), val)
            z = np.full(fg.shape, np.nan)
            gy, gx = np.nonzero(np.isfinite(f))
            z[gy + y0, gx + x0] = rig.cam(np.stack([gx + x0 + 0.5, gy + y0 + 0.5], axis=1), f[gy, gx])[:, 2]
            return z

        W = weapon.build_weapon(bs['arms'], art, B['mask'], rig, B['joints'], depth_of, zbody_of)
        if clean_head:      # 第六版：兵器重新搭成封闭的（握的位置、角度照旧）
            import extras_clean
            W = getattr(extras_clean, 'clean_' + W['kind'])(bs['arms'], W, art, B['mask'])
        print('  weapon', W['kind'], W.get('note'), 'tilt', W.get('tilt'))
    wrel = (W['reliefs'] + ([W['tassel']] if W and 'tassel' in W else [])) if W else []
    # 留用的正面图浮雕（握兵器的手）：背面那张小图用正面那张抹匀了的（大块的明暗还在，指缝、勾线没了）。
    # 最早是把正面的颜色横着抹过去，从背后看是花的；后来换成一块平涂的毛色，又成了一块没有起伏的板。
    # 背面图上这几只手被兵器挡着大半，姿势也和正面图不一样，对不上，所以没有取背面图。
    from scipy import ndimage as ndi
    for p in m['kept']:
        tf = p['tiles'][0]
        soft = ndi.gaussian_filter(tf, (5.0, 5.0, 0), mode='nearest')
        p['tiles'] = [tf, soft * 0.5 + np.median(tf.reshape(-1, 3), axis=0) * 0.47]
    parts = m['body'] + m['kept']
    extras = m['head_extra']
    # —— 贴图：头的三连张 + 每个部件的小图（一到三张）+ 后脑勺、耳朵的 + 兵器浮雕的 ——
    # 第六版第一张小图换成一小块纯白（给兵器上纯色的面用）
    tiles, owner = [np.full((32, 32, 3), 255.0) if clean_head else H['atlas']], []
    for p in parts + extras + wrel:
        ids = []
        for t in (p['tiles'] if 'tile' in p else p['tiles'][:1]):
            ids.append(len(tiles))
            tiles.append(t)
        owner.append(ids)
    G = 3
    padded = [np.pad(t, ((G, G), (G, G), (0, 0)), mode='edge') for t in tiles]
    width = 1024
    pos, height = _shelf([(t.shape[1], t.shape[0]) for t in padded], width)
    atlas = np.zeros((height, width, 3))
    for t, (x, y) in zip(padded, pos):
        atlas[y:y + t.shape[0], x:x + t.shape[1]] = t
    off = np.array([[x + G, y + G] for x, y in pos], float)

    def place_uv(p, ids):
        if 'tile' not in p:
            return p['uv'] + off[ids[0]]
        return p['uv'] + off[np.asarray(ids)[p['tile']]][:, None, :]

    # —— 身体 ——
    body = []
    for p, ids in zip(parts, owner[:len(parts)]):
        body.append(dict(name=p['name'], bone=p['bone'], space=p.get('space', 'sheet'), tris=p['tris'], uv=place_uv(p, ids),
                         shade=p.get('shade', np.ones(len(p['tris']))), sb=p.get('sb'), sw=p.get('sw')))
    # —— 头：脸（头部坐标，像素）+ 后脑勺（放样出来的是米，换成像素接在后面；它只有一套贴法）——
    head = dict(tris=H['tris'], uvA=H['uvA'] + off[0], uvB=H['uvB'] + off[0], okA=H['okA'], okB=H['okB'], ramp=H['ramp'], cols=H['cols'])
    if clean_head:
        head = dict(tris=np.zeros((0, 3, 3)), uvA=np.zeros((0, 3, 2)), uvB=np.zeros((0, 3, 2)), okA=np.zeros(0), okB=np.zeros(0), ramp=np.zeros((0, 3)), cols=np.zeros((0, 3, 3)))
    for k, e in enumerate(extras):
        n = len(e['tris'])
        uv = place_uv(e, owner[len(parts) + k])
        sh = e['shade'][:, None, None] * np.ones((n, 3, 3))
        head = dict(tris=np.vstack([head['tris'], e['tris'] * px]), uvA=np.vstack([head['uvA'], uv]), uvB=np.vstack([head['uvB'], uv]),
                    okA=np.concatenate([head['okA'], np.ones(n)]), okB=np.concatenate([head['okB'], np.ones(n)]),
                    ramp=np.vstack([head['ramp'], np.zeros((n, 3))]), cols=np.vstack([head['cols'], sh]))
    white = off[0] + (np.array([16.0, 16.0]) if clean_head else np.array([H['atlas'].shape[1] - 16.0, 16.0]))
    arms = None
    if W:
        nb = len(parts) + len(extras)
        wt, wu, wc = [], [], []
        for k, r in enumerate(W['reliefs']):
            wt.append(r['tris']); wu.append(r['uv'] + off[owner[nb + k][0]]); wc.append(np.ones((len(r['tris']), 3, 3)))
        if len(W['tris']):
            wt.append(W['tris']); wu.append(np.broadcast_to(white, (len(W['tris']), 3, 2))); wc.append(W['cols'])
        arms = dict(W, tris=np.concatenate(wt), uv=np.concatenate(wu), cols=np.concatenate(wc))
        if 'tassel' in W:
            arms['tassel'] = dict(tris=W['tassel']['tris'], uv=W['tassel']['uv'] + off[owner[nb + len(W['reliefs'])][0]])
    yaw = math.degrees(math.atan2(-axes[0][2], axes[0][0]))
    pitch = -math.degrees(math.asin(max(-1, min(1, axes[0][1]))))
    J = {k: v.round(4).tolist() for k, v in m['J'].items()}
    ntri = len(head['tris']) + sum(len(b['tris']) for b in body) + (len(arms['tris']) if arms else 0)
    return dict(v5=True, atlas=atlas, shade=H['shade'], head=head, body=body, joints=B['joints'], rest=J, head_yaw=round(yaw, 2), head_pitch=round(pitch, 2),
                px=px, spec=bs, vspec=spec, arms=arms, white=white,
                # 哪只手是空着的拳头（它相对小臂的样子一直不变）
                fist=m.get('fist') or ''.join(sd for sd in 'RL' if any(b['bone'] == 'hand' + sd and b['space'] == 'bone' for b in body)),
                skin=m.get('skin', False), bones=m.get('bones'),
                info=dict(tris=int(ntri), atlas=atlas.shape[:2], head_yaw=round(yaw, 1), head_pitch=round(pitch, 1), neck=J['neck']))
