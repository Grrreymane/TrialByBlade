"""站直时的骨架（背面图 + 侧面图量出来的），以及把挂在各根骨头上的部件摆回身架坐标的办法（离线预览用；
游戏里是 figure.js 的 setPose 在做同一件事，两段骨头的转法——从“朝下”沿最短的弧转到骨头的方向——要和它保持一致）。
身架坐标：x 朝前、y 朝上、z 朝角色右手边，原点在两脚之间的地面，单位米。"""
import math
import numpy as np

LIFT = 0.06   # 躯干那根骨头比胯高多少（poses.js 的 RIG.waist - RIG.hip）


def rest_joints(spec):
    b = spec['back']
    ox, oy = b['origin']
    px = b['px']
    J = {}
    for k, (u, v) in b['joints'].items():
        if k.rstrip('RL') not in spec['fwd']:
            continue
        f = spec['fwd'][k.rstrip('RL')]
        J[k] = np.array([f, oy - v, u - ox], float) / px
    # 左右对称：取两边的平均（背面图上两边画得略有出入）
    for k in ('shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle'):
        r, l = J[k + 'R'], J[k + 'L']
        y, z = (r[1] + l[1]) / 2, (r[2] - l[2]) / 2
        J[k + 'R'], J[k + 'L'] = np.array([r[0], y, z]), np.array([r[0], y, -z])
    J['torso'] = J['body'] + [0, LIFT, 0]
    return J


def _arc(a, b):
    """把单位向量 a 沿最短的弧转到 b 的旋转矩阵。"""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v = np.cross(a, b)
    c = float(a @ b)
    if c < -1 + 1e-9:
        return np.diag([1.0, -1.0, -1.0])
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


DOWN = np.array([0.0, -1.0, 0.0])


def bones(J, feet_yaw=(0.0, 0.0), straight=False):
    """每根骨头在身架坐标里的位置和朝向 {名字: (原点, 旋转矩阵)}。straight=True：四肢都笔直朝下（骨架本来的样子）。"""
    I = np.eye(3)
    B = {'body': (J['body'], I), 'torso': (J['torso'], I), 'head': (J['neck'], I), 'tail': (J['tail'], I)}
    for i, sd in enumerate('RL'):
        for top, mid, end, names in ((('shoulder', 'elbow', 'wrist', ('shoulder', 'elbow', 'hand'))), ('hip', 'knee', 'ankle', ('hip', 'knee', 'foot'))):
            o, m, e = J[top + sd], J[mid + sd], J[end + sd]
            if straight:
                l1, l2 = np.linalg.norm(m - o), np.linalg.norm(e - m)
                B[names[0] + sd] = (o, I)
                B[names[1] + sd] = (o + DOWN * l1, I)
                B[names[2] + sd] = (o + DOWN * (l1 + l2), I)
                continue
            R1 = _arc(DOWN, m - o)
            R2 = R1 @ _arc(DOWN, R1.T @ (e - m))
            B[names[0] + sd] = (o, R1)
            B[names[1] + sd] = (m, R2)
            if names[2] == 'foot':
                a = math.radians(feet_yaw[i])
                B['foot' + sd] = (e, np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]]))
            else:
                B['hand' + sd] = (e, R2)
                # 拳头跟的骨头（palm）和小臂上分摊“拧”的三根（fore1–3）：站直时都在手腕、朝向和小臂一样（见 figure.js 的 arm）
                for k in ('palm', 'halfPalm', 'fore1', 'fore2', 'fore3'):
                    B[k + sd] = (e, R2)
    return B


def place(parts, B):
    """部件（骨头自己的坐标）→ 身架坐标。"""
    out = []
    for p in parts:
        o, R = B[p['bone']]
        out.append(dict(p, tris=(p['tris'].reshape(-1, 3) @ R.T + o).reshape(-1, 3, 3)))
    return out
