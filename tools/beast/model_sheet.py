"""把 tools/model_views.mjs 拍的图拼成一张（每个角度一列：着色 / 线框 / 破面检查），并数破面检查里红色的像素。
用法：python3 model_sheet.py <目录> [输出图=<目录>/sheet.png] [--views front,side,back,front34]
红色像素数不为 0 就以 1 退出（封闭、面朝外的模型从外面看不到任何背面）。"""
import sys, os, glob
import numpy as np
from PIL import Image

ORDER = ['front', 'front34', 'side', 'back34', 'back', 'back34b', 'side_b', 'front34b', 'top_front', 'top_back']


def red_pixels(path):
    a = np.asarray(Image.open(path).convert('RGB')).astype(int)
    # 背面涂的是纯红 (255, 0, 0)。门槛收紧到“红 > 215、绿蓝 < 70”：狐狸的橙色毛在暗处是 (201, 88, 59) 上下，放宽了会把它也数进来
    return int(((a[..., 0] > 215) & (a[..., 1] < 70) & (a[..., 2] < 70)).sum())


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    d = args[0]
    out = args[1] if len(args) > 1 else os.path.join(d, 'sheet.png')
    views = sys.argv[sys.argv.index('--views') + 1].split(',') if '--views' in sys.argv else [v for v in ORDER if os.path.exists(f'{d}/shade_{v}.png')]
    box = (60, 70, 640, 890)
    W, H = box[2] - box[0], box[3] - box[1]
    modes = ['shade', 'wire', 'inside'] if '--no-inside' not in sys.argv else ['shade', 'wire']
    sheet = Image.new('RGB', (len(views) * (W + 6) - 6, len(modes) * (H + 6) - 6), (30, 30, 30))
    bad = 0
    for i, v in enumerate(views):
        for j, m in enumerate(modes):
            sheet.paste(Image.open(f'{d}/{m}_{v}.png').convert('RGB').crop(box), (i * (W + 6), j * (H + 6)))
        n = red_pixels(f'{d}/inside_{v}.png')
        bad += n
        print(f'  {v:10s} 破面像素 {n}')
    sheet.save(out)
    print('合计破面像素', bad, '→', out, sheet.size)
    sys.exit(1 if bad else 0)
