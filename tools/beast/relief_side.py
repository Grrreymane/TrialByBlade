"""直接取自侧面图的浮雕部件：脚、老虎的尾巴、喉咙、耳朵的侧面（第五版）；另有取自背面图的箭袋。
做法和第四版的浮雕一样（body.plan_part / finish_part），只是换成从侧面图取：两面都贴侧面图（左面是镜像），厚度朝左右两边长。
出来的顶点在骨头自己的坐标里。（狼和狐狸的尾巴、空着的拳头原来也在这里，从背后看是一块板，后来改成放样了，见 loft.py。）"""
import numpy as np
import body
from views import SideRig, BackRig


def _relief(part, side, key, rig, wall_blur=4.0):
    H, W = side.mask.shape
    box = (0, 0, W, H)
    plan = body.plan_part(part, side.shape[key], box)
    p = body.finish_part(part, plan, side.source[key], side.art, box, rig)
    # 两面之间那一圈侧壁（从前后看到的就是它）：颜色取轮廓边上的，横着抹过去。直接取的话，轮廓上的勾线、指缝会被抹成一道道横纹，
    # 所以侧壁单用一张抹匀了的小图（大块的颜色——比如尾巴上的环纹——还在，细线没了）。
    from scipy import ndimage as ndi
    last_back = int(np.nonzero(p['tile'] == 1)[0].max())
    p['tile'] = p['tile'].copy()
    p['tile'][last_back + 1:] = 2
    p['tiles'] = list(p['tiles']) + [ndi.gaussian_filter(p['tiles'][0], (wall_blur, wall_blur, 0))]
    return p


def _mirror(p, name, bone):
    t = p['tris'].copy()
    t[..., 2] *= -1
    return dict(p, name=name, bone=bone, tris=t[:, ::-1], uv=p['uv'][:, ::-1])


def build_feet(spec, side):
    r = spec['reliefs']['foot']
    rig = SideRig(spec['side']['origin'], side.px)
    u, v = r['ankle']
    part = dict(name='pawR', bone='footR', shape='pillow', thick=r['half'], round=r['round'], edge=r['edge'], fill='same', erode=3,
                axis=((u, v, 0.0), (u, v + 1.0, 0.0)), step=r.get('step', 9.0))
    p = _relief(part, side, 'foot', rig)
    p['tris'] = p['tris'] - rig.joint((u, v))
    p.update(space='bone', shade=np.ones(len(p['tris'])))
    return [p, _mirror(p, 'pawL', 'footL')]


def build_tail(spec, side, back_spec):
    r = spec['reliefs']['tail']
    rig = SideRig(spec['side']['origin'], side.px)
    u, v = r['root']
    part = dict(name='tail', bone='tail', shape='pillow', thick=r['thick'], round=r['round'], fill='same', erode=3,
                axis=((u, v, 0.0), (u, v + 1.0, 0.0)), step=r.get('step', 8.0))
    p = _relief(part, side, 'tail', rig)
    root = rig.joint((u, v))
    T = p['tris'] - root
    # 背面图上尾巴往一边甩：按“离尾巴根往下多远”把每个点往那边带（两张图上尾巴垂下去的长度不一样，按比例对）
    ox, oy = back_spec['origin']
    sw = np.asarray(r['sway'], float)
    drop_b = (sw[:, 1] - sw[0, 1]) / back_spec['px']          # 背面图：往下多远
    lat_b = (sw[:, 0] - sw[0, 0]) / back_spec['px']           # 往角色右手边偏多少（负的是左）
    drop = -T[..., 1]
    k = drop_b[-1] / max(float(drop.max()), 1e-6)
    T[..., 2] += np.interp(drop * k, drop_b, lat_b)
    p['tris'] = T
    p.update(space='bone', shade=np.ones(len(T)))
    return [p]


def build_throat(spec, side):
    """下巴底下到领口之间的那一块（喉咙）。脸是从正面图上立起来的一层壳，后脑勺下面接的那截脖子只到耳朵后面为止，
    下巴底下原来是空的：从侧面看，头像是悬在脖子前面。这里从侧面图上取那一块，朝左右两边长出半个脖子宽。出来的顶点在头的坐标里。"""
    r = spec['reliefs'].get('throat')
    if not r:
        return []
    rig = SideRig(spec['side']['origin'], side.px)
    u, v = spec['side']['joints']['head']
    part = dict(name='throat', bone='head', shape='pillow', thick=r['half'], round=r['round'], edge=r.get('edge', 0.45), fill='same',
                erode=r.get('erode', 1), axis=((u, v, 0.0), (u, v + 1.0, 0.0)), step=r.get('step', 7.0))
    p = _relief(part, side, 'throat', rig, wall_blur=3.0)
    p['tris'] = p['tris'] - rig.joint((u, v))
    p.update(space='bone', shade=np.ones(len(p['tris'])))
    return [p]


def build_back_reliefs(spec, back, J):
    """直接取自背面图的浮雕（狐狸背上的箭袋）：两面都贴背面图。behind：它的中间那层在胯正上方那条竖线后面多少像素
    （侧面图上量的后背的位置，再加上它自己的半个厚度）。出来的顶点在它那根骨头自己的坐标里。"""
    out = []
    rig = BackRig(spec['back']['origin'], back.px)
    for r in spec.get('reliefs_back', []):
        u, v = r.get('at', (0.0, 0.0))
        part = dict(name=r['name'], bone=r['bone'], shape='pillow', thick=r['thick'], round=r['round'], edge=r.get('edge', 0.4), fill='same',
                    erode=r.get('erode', 2), axis=((u, v, r['behind']), (u, v + 1.0, r['behind'])), step=r.get('step', 8.0))
        p = _relief(part, back, r['key'], rig)
        p['tris'] = p['tris'] - J[r['bone']]
        p.update(space='bone', shade=np.ones(len(p['tris'])))
        out.append(p)
    return out


def build_ears(spec, side):
    """耳朵的侧面。正面图立起来的耳朵是一片朝前的薄片，从正侧面看只剩一条线（狼和狐狸的耳朵又大又尖，很显眼）。
    这里从侧面图上再取一片朝两侧的薄片，立在那片耳朵的外沿上：两片拼成一个角，从正面、侧面看都是耳朵。
    base / tip：耳根、耳尖处这片薄片离中线多远（像素；取正面图立起来的那片耳朵外沿的位置）。出来的顶点在头的坐标里。"""
    r = spec['reliefs'].get('ear')
    if not r:
        return []
    rig = SideRig(spec['side']['origin'], side.px)
    u, v = spec['side']['joints']['head']
    part = dict(name='earR', bone='head', shape='pillow', thick=r.get('thick', 4.0), round=r.get('round', 6.0), edge=r.get('edge', 0.6), fill='same',
                erode=1, axis=((u, v, 0.0), (u, v + 1.0, 0.0)), step=r.get('step', 7.0))
    p = _relief(part, side, 'ear', rig)
    T = p['tris'] - rig.joint((u, v))
    y = T[..., 1]
    w = (y - y.min()) / max(float(y.max() - y.min()), 1e-6)
    T[..., 2] += (r['base'] + (r['tip'] - r['base']) * w) / side.px
    p['tris'] = T
    p.update(space='bone', shade=np.ones(len(T)))
    return [p, _mirror(p, 'earL', 'head')]
