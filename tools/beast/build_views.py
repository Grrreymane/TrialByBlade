"""第五版的身体：三张图放样。用法：python3 build_views.py tiger  → /tmp/ref/<name>_v5_*.png"""
import sys, time
import numpy as np
from PIL import Image
import headlib, head, body, specs, specs_body, specs_views
from views import Sheet, FrontSheet
from loft import build_loft, build_ball, build_flap, mirror_part
import rest, preview3


def load_front(name):
    art = headlib.load_art()
    fg = np.load(headlib.HERE + '/mask.npy')
    diff = headlib.cached_diff(art, fg)
    H = head.build_head(getattr(specs, name.upper()), art, fg, diff)
    full = np.zeros(fg.shape, bool)
    x0, y0, x1, y1 = H['box']
    full[y0:y1, x0:x1] = H['mask']
    B = body.build_body(getattr(specs_body, name.upper()), art, fg, diff, full)
    return art, fg, diff, H, B


def neck_joint(spec, sheets):
    """脖子根在身架坐标里的位置：侧面图上的位置（head 关节）换算过来。高度要换到背面图的画法上
    （侧面图画得高一点）：借上衣的特征线对齐。"""
    from views import warp
    su, sv = spec['side']['joints']['head']
    so, bo = spec['side']['origin'], spec['back']['origin']
    torso = [p for p in spec['lofts'] if p['name'] == 'torso'][0]
    vb = float(warp(np.array([sv]), [k[1] for k in torso['ks']], [k[1] for k in torso['kb']])[0])
    return np.array([su - so[0], bo[1] - vb, 0.0]) / spec['back']['px']


def build(name):
    """返回：body（挂在各根骨头上的部件：放样的 + 侧面图 / 背面图的浮雕）、kept（留用的正面图浮雕：握兵器的手）、
    head_extra（头上另加的：后脑勺、耳朵的侧面、喉咙）、head（脸）、J（站直时的关节）……"""
    import relief_side
    spec = specs_views.SPECS[name]
    art, fg, diff, H, B = load_front(name)
    sheets = dict(front=FrontSheet(art, B), back=Sheet('back', spec['back']), side=Sheet('side', spec['side']))
    body_parts = []
    for p in spec['lofts']:
        q = build_loft(p, sheets)
        print('  %-9s' % q['name'], q['info'], len(q['tris']), 'tris')
        body_parts.append(q)
    # 另一侧直接镜像的部件（狼：背面图上右臂握着枪、是弯的，用垂着的左臂镜像过去）
    by = {q['name']: q for q in body_parts}
    for name, (src, bone) in spec.get('mirror', {}).items():
        body_parts.append(mirror_part(by[src], name, bone))
    side = sheets['side']
    hosts = {p['name']: p for p in spec['lofts']}
    body_parts += [build_flap(p, sheets, hosts[p['host']]) for p in spec.get('flaps', [])]
    body_parts += [build_ball(p, sheets) for p in spec.get('balls', [])]
    J = rest.rest_joints(spec)
    # 尾巴：狼和狐狸的是放样的（在 lofts 里）；老虎的又细又卷，还是从侧面图取的一条
    tail_relief = 'tail' in spec['reliefs']
    extra = relief_side.build_feet(spec, side) + (relief_side.build_tail(spec, side, spec['back']) if tail_relief else [])
    extra += relief_side.build_back_reliefs(spec, sheets['back'], J)
    for q in extra:
        print('  %-9s' % q['name'], len(q['tris']), 'tris')
    # 留用的正面图浮雕（握兵器的手）：还在“正面图的站姿”下，游戏里摆成那个站姿再挂到骨头上
    kept = []
    for q in B['parts']:
        if q['name'] in spec.get('hands', []):
            kept.append(dict(q, space='sheet', shade=np.ones(len(q['tris']))))
            print('  %-9s' % q['name'], len(q['tris']), 'tris （正面图浮雕）')
    # 头上另外加的部件（头的坐标里）：后脑勺、耳朵的侧面
    head_extra = ([build_loft(spec['skull'], sheets)] if spec.get('skull') else []) + relief_side.build_ears(spec, side) + relief_side.build_throat(spec, side)
    if tail_relief:
        J['tail'] = np.array([spec['fwd']['tail'], spec['reliefs']['tail']['at_height'], 0.0]) / spec['back']['px']
    J['neck'] = neck_joint(spec, sheets)
    return dict(spec=spec, sheets=sheets, body=body_parts + extra, kept=kept, head_extra=head_extra, front=B, head=H, J=J, art=art, fg=fg, diff=diff)


def preview_parts(m):
    """预览用：站直的姿势下能直接摆出来的部件（留用的正面图浮雕要在游戏里才摆得出来，这里没有）。"""
    px = m['sheets']['back'].px
    H = m['head']
    parts = list(m['body']) + list(m['head_extra'])
    parts.append(dict(name='face', bone='head', tris=H['tris'] / px, uv=H['uvA'].copy(), tile=np.zeros(len(H['tris']), int),
                      tiles=[H['atlas']], shade=np.ones(len(H['tris'])), space='bone'))
    return rest.place(parts, rest.bones(m['J'], feet_yaw=m['spec'].get('feet_yaw', (0, 0))))


def compare(m, placed, name, tag='cmp'):
    """和背面图、侧面图并排比（同样大小、对齐到脚下那一点）。右边一格是轮廓叠在一起：红 = 设计稿，青 = 模型。"""
    from scipy import ndimage as ndi
    spec = m['spec']
    out = []
    for which, yaw in (('back', 180), ('side', 90)):
        sh = m['sheets'][which]
        ox, oy = spec[which]['origin']
        ys, xs = np.nonzero(sh.mask)
        lab, n = ndi.label(sh.mask)
        me = lab == lab[int(oy) - 60, :].max() if False else None
        any_shape = np.any([v for v in sh.shape.values()], axis=0)
        ys, xs = np.nonzero(any_shape)
        x0, x1, y0 = int(xs.min()) - 150, int(xs.max()) + 150, max(int(ys.min()) - 190, 0)
        x0, x1 = max(x0, 0), min(x1, sh.mask.shape[1])
        y1 = min(int(oy) + 20, sh.mask.shape[0])
        W, Hh = x1 - x0, y1 - y0
        # 模型：画面中心对着的那一点，要让脚下的原点落在设计稿上 origin 的位置
        cu, cv = x0 + W / 2, y0 + Hh / 2
        if which == 'back':
            center = (0.0, (oy - cv) / sh.px, (cu - ox) / sh.px)
        else:
            center = ((cu - ox) / sh.px, (oy - cv) / sh.px, 0.0)
        img, cover = preview3.render(placed, yaw, 0.0, scale=sh.px, size=(Hh, W), center=center)
        ref = Image.fromarray(sh.art.astype(np.uint8)).crop((x0, y0, x1, y1))
        edge = lambda mk: mk ^ ndi.binary_erosion(mk)
        ov = np.asarray(ref).astype(float) * 0.45 + 60
        e1, e2 = ndi.binary_dilation(edge(sh.mask[y0:y1, x0:x1])), ndi.binary_dilation(edge(cover))
        ov[e1] = (255, 40, 40)
        ov[e2] = (0, 230, 230)
        ov[e1 & e2] = (255, 255, 255)
        row = Image.new('RGB', (W * 3 + 8, Hh), (30, 30, 30))
        row.paste(ref, (0, 0)); row.paste(img, (W + 4, 0)); row.paste(Image.fromarray(ov.astype(np.uint8)), (2 * W + 8, 0))
        out.append(row)
    Wt = max(r.width for r in out)
    sheet = Image.new('RGB', (Wt, sum(r.height for r in out) + 6), (30, 30, 30))
    y = 0
    for r in out:
        sheet.paste(r, (0, y)); y += r.height + 6
    sheet.save('/tmp/ref/%s_v5_%s.png' % (name, tag))
    print('compare', sheet.size)


if __name__ == '__main__':
    name = sys.argv[1]
    t0 = time.time()
    m = build(name)
    J = m['J']
    print({k: np.round(v * 430).astype(int).tolist() for k, v in J.items()})
    placed = preview_parts(m)
    views = [(180, 0), (90, 0), (0, 0), (140, 12), (50, 12)]
    ims = [preview3.render(placed, y, e, size=(880, 640))[0] for y, e in views]
    sheet = Image.new('RGB', (640 * len(ims), 880))
    for i, im in enumerate(ims):
        sheet.paste(im, (640 * i, 0))
    sheet.save('/tmp/ref/%s_v5_views.png' % name)
    print(sheet.size, round(time.time() - t0, 1), 's')
    compare(m, placed, name)
