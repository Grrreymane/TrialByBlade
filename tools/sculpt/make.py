"""全做一遍，写进游戏：python3 make.py [只做哪几个]"""
import sys, time, pickle, os, importlib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import look; look.reset()
import export, arms
WHO = dict(tiger='tiger', wolf='wolf', fox='fox', **{n: f for f, g in (('folk1', 'lou qiang gong dun'), ('folk2', 'huo chui ci yi jia zei gu'), ('folk3', 'tu ye shan zhou lu liu shopman')) for n in g.split()})
ARMS = 'sword spear tassel bow saber broad dagger mace axe maul guandao staff bomb stick'.split(); CACHE = '/tmp/sculpt-cache.pkl'
old = pickle.load(open(CACHE, 'rb')) if os.path.exists(CACHE) else {}
only = sys.argv[1:]; items, rig, pal = {}, {}, {}
for w, f in WHO.items():
    m = importlib.import_module(f); m = m if f == w else m.WHO[w]
    if only and w not in only and w in old: items[w] = old[w]
    else: items[w] = export.pack(w, m.build().parts)
    rig[w] = dict(rest={k: [round(float(x), 4) for x in v] for k, v in m.J.items()}, **m.RIG); pal[w] = {k: '%06x' % v for k, v in m.PAL.items() if k in items[w][0]['pal']}
for a in ARMS:
    if only and a not in only and a in old: items[a] = old[a]
    else: S, info = getattr(arms, a)(); items[a] = export.pack(a, S.parts, bones=False, info=info)
for w, r in rig.items():        # 兵器、红缨、弓弦要用的颜色
    m = importlib.import_module(WHO[w]); m = m if WHO[w] == w else m.WHO[w]
    for k in {*items.get(r['arms'], ({'pal': []},))[0]['pal'], *(items['tassel'][0]['pal'] if r['arms'] in ('spear', 'guandao') else ()), *(('cord',) if r['arms'] == 'bow' else ())}:
        if k not in m.PAL: print(w, '缺兵器的颜色', k)
        else: pal[w][k] = '%06x' % m.PAL[k]
pickle.dump({**old, **items}, open(CACHE, 'wb')); export.save(items, dict(rig=rig, pal=pal))
