"""拿游戏里的样子对稿：主角转到原画的角度、原画的大小，和原画并排。先 python3 make.py，再 node tools/build.mjs --dev，然后 python3 match.py → /tmp/sculpt/对照.png"""
import importlib, math, os, subprocess, sys
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '../..'); sys.path.insert(0, HERE); OUT = '/tmp/sculpt'; W, FOV = 640, 5
SCALE = dict(tiger=1.28, wolf=1.24, fox=1.3)  # 场上放大几倍，和 src/view/cast.js 的 LOOKS 一样
BOX = dict(tiger=((340, 60, 535, 255), (330, 25, 545, 240)), wolf=((840, 20, 1030, 210), (850, 0, 1060, 210)), fox=((1392, 130, 1572, 310), (1370, 75, 1570, 275)))  # 正面图、侧面图各取哪一块
def snap(who, turn, down, x, y, h, out):
    """从正面偏 turn 度、往下 down 度，看着 (x, y)，画面高 h 米。"""
    k = SCALE[who]; q = f'who={who}&rest=1&art=1&a={270 + turn:.2f}&pitch={down:.2f}&fov={FOV}&dist={h * k / 2 / math.tan(math.radians(FOV / 2)):.3f}&x={x * k:.4f}&y={y * k:.4f}'
    subprocess.run(['node', 'tools/shot.mjs', f'lab.html?{q}', out, f'{W}x{W}', '200'], cwd=ROOT, check=True); return Image.open(out).convert('RGB')
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); rows = []
    for who in sys.argv[1:] or SCALE:
        P = importlib.import_module(who + '_head').P; u0, x0, a, b, v0, y0, c, d, e = P.f; z = math.hypot(a, b); (l, t, r, m), (l2, t2, r2, m2) = BOX[who]; g = []
        front = snap(who, math.degrees(math.atan2(a, b)), math.degrees(math.acos(min(1, c / z))), ((l + r) / 2 - u0 + a * (x0 - P.ox)) / z / P.S, (P.oy - y0 - ((t + m) / 2 - v0 - d * (P.ox - x0)) / c) / P.S, (m - t) / z / P.S, f'{OUT}/{who}-front.png')
        side = snap(who, 90, 0, ((l2 + r2) / 2 - P.ox) / P.S, (P.oy - (t2 + m2) / 2) / P.S, (m2 - t2) / P.S, f'{OUT}/{who}-side.png')
        art = [Image.open(f'{ROOT}/assets/design/{n}.png').convert('RGB').crop(q).resize((W, W), Image.LANCZOS) for n, q in (('sheet', BOX[who][0]), ('side', BOX[who][1]))]
        rows.append(np.hstack([np.pad(np.asarray(i), ((0, 6), (0, 6), (0, 0)), constant_values=255) for i in (art[0], front, art[1], side)]))
    Image.fromarray(np.vstack(rows)).save(f'{OUT}/对照.png'); print(f'{OUT}/对照.png')
