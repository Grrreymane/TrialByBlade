"""捏好写进游戏：python3 make.py [只做哪几个]。没点名的用上一次的结果。"""
import sys, pickle, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import look; look.reset()
import export, arms, people, kit
ARMS = 'sword spear tassel bow saber broad dagger mace axe maul guandao staff bomb stick'.split(); CACHE = '/tmp/sculpt-cache.pkl'
old = pickle.load(open(CACHE, 'rb')) if os.path.exists(CACHE) else {}
only = sys.argv[1:]; items, rig, pal = {}, {}, {}
for a in ARMS:
    if only and a not in only and a in old: items[a] = old[a]
    else: M, info = getattr(arms, a)(); items[a] = export.pack(a, M.parts, bones=False, info=info)
for w in people.WHO:
    m = people.load(w)
    if only and w not in only and w in old: items[w] = old[w]
    else:
        M = m.build(); [kit.stitch(p) for p in M.parts]; items[w] = export.pack(w, M.parts)
    # 要用的颜色：身上的，加上兵器、红缨、弓弦的
    use = {*items[w][0]['pal']}; arm = m.RIG['arms']
    if arm in items: use |= {*items[arm][0]['pal'], *(items['tassel'][0]['pal'] if 'tassel' in items[arm][0] else ()), *(('cord',) if arm == 'bow' else ())}
    if use - set(m.PAL): print(w, '缺颜色', use - set(m.PAL))
    rig[w] = dict(rest={k: [round(float(x), 4) for x in v] for k, v in m.J.items()}, **m.RIG); pal[w] = {k: '%06x' % m.PAL[k] for k in sorted(use) if k in m.PAL}
pickle.dump({**old, **items}, open(CACHE, 'wb')); export.save(items, dict(rig=rig, pal=pal))
