"""看看捏得怎么样：python3 view.py lou tu …。正、侧、背、斜四面，存成 /tmp/sculpt/名字.png。"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import look, people, dress
os.makedirs('/tmp/sculpt', exist_ok=True)
for n in sys.argv[1:] or people.WHO:
    look.reset(); m = people.load(n); M = m.build(); h = m.RIG['height'] * 1.12; print(n, M.count(), '个三角形')
    dress.show(M, m.PAL, f'/tmp/sculpt/{n}.png', size=(1500, 560), height=h * 1.08, center=h * .5, gap=1.25 * max(1, h / 1.95), samples=8)
