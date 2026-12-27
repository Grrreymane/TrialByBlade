"""有哪些人、各写在哪个文件里。"""
import importlib
WHO = dict(tiger='tiger', wolf='wolf', fox='fox', **{n: f for f, g in (('folk1', 'lou qiang gong dun'), ('folk2', 'huo chui ci yi jia zei gu'), ('folk3', 'tu ye shan zhou lu liu shopman')) for n in g.split()})
def load(n):
    """一个人：J 骨架，PAL 颜色，RIG 兵器和多出来的骨头，build() 捏出来。"""
    m = importlib.import_module(WHO[n]); return m if WHO[n] == n else m.WHO[n]
