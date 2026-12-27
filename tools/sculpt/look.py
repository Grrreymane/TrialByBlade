"""离线看模型：Blender 的 Cycles 画正、侧、背、斜几面。身架坐标 x 前 y 上 z 右 → Blender (-z, -x, y)。"""
import bpy, math, numpy as np, time
from mathutils import Vector

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = 24; s.cycles.use_denoising = True
    s.render.threads_mode = 'AUTO'
    s.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.36, 0.33, 0.33, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    return s

def srgb(c): c = np.asarray(c, float); return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)

def add(name, V, F, C, offset=(0, 0, 0)):
    """V (n,3) 身架坐标；F 三角形；C 每个三角形的 sRGB 颜色 0..1"""
    V = np.asarray(V, float) + np.asarray(offset, float)
    me = bpy.data.meshes.new(name)
    P = np.stack([-V[:, 2], -V[:, 0], V[:, 1]], 1)
    me.from_pydata(P.tolist(), [], np.asarray(F).tolist()); me.update()
    at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    col = np.repeat(srgb(np.asarray(C, float))[:, None, :], 3, 1).reshape(-1, 3)
    at.data.foreach_set('color', np.concatenate([col, np.ones((len(col), 1))], 1).ravel().astype('f4'))
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 0.85
    a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
    me.materials.append(m)
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    return o

def lights():
    for d, e, size, col in (((-3.2, -4.5, 5.2), 330, 2.2, (1, .96, .9)), ((4.5, -3, 3), 60, 4, (.8, .88, 1)), ((2, 5, 4), 120, 2, (1, .95, .9))):
        l = bpy.data.lights.new('l', 'AREA'); l.energy = e; l.size = size; l.color = col
        o = bpy.data.objects.new('l', l); o.location = d; o.rotation_euler = (Vector((0, 0, 1)) - Vector(d)).to_track_quat('-Z', 'Y').to_euler(); bpy.context.collection.objects.link(o)
    me = bpy.data.meshes.new('g'); me.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)]); m = bpy.data.materials.new('g'); m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.33, .27, .25, 1); me.materials.append(m); bpy.context.collection.objects.link(bpy.data.objects.new('g', me))

def shoot(path, w, h, yaw=0, pitch=4, center=(0, 1, 0), height=2.2, persp=False):
    """yaw 0 正面，90 从角色右手边看（脸朝画面右），180 背面。height：画面竖着装下几米（正交）。"""
    s = bpy.context.scene
    c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); bpy.context.collection.objects.link(o)
    c.type = 'ORTHO'; c.ortho_scale = height * max(1, w / h)
    a, p = math.radians(yaw), math.radians(pitch)
    T = Vector((-center[2], -center[0], center[1]))
    D = Vector((-math.sin(a) * math.cos(p), -math.cos(a) * math.cos(p), math.sin(p)))
    o.location = T + D * 12; o.rotation_euler = (-D).to_track_quat('-Z', 'Y').to_euler(); c.clip_end = 60
    s.camera = o; s.render.resolution_x = w; s.render.resolution_y = h; s.render.filepath = path
    t = time.time(); bpy.ops.render.render(write_still=True); print(path, round(time.time() - t, 1), 's')
