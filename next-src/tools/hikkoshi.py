"""行き先（places.json）の場所を直した後、そこに立つ名前のある人だけを、新しい場所へ移す。道のりも引き直す。
使い方: python3 tools/hikkoshi.py <data> <地点の印>…   （例: nobles rokakudo inabado）
export_people.mjs を動かし直すと20分以上かかるので、その代わり。立てる場所と道の決め方は bake_people.py のまま"""
import sys, json, gzip, os, re
OUT, KEYS = sys.argv[1], sys.argv[2:]
src = open(os.path.join(os.path.dirname(__file__), 'bake_people.py'), encoding='utf8').read().split('# ---- その日の予定')[0]
src = re.sub(r'^EXP, OUT = .*$', '', src, flags=re.M).replace("json.load(open(f'{EXP}/people_raw.json'))", "dict(where=json.loads(gzip.open(f'{OUT}/where.gz').read()))")
exec(src)
P = json.load(open(f'{OUT}/people.json')); R = P['routes']; FIX = json.loads(os.environ.get('FIX', '{}'))
moved = {}
for p in P['people']:
    for d in p['plan']:
        if d[4] in KEYS: moved.setdefault((p['id'], d[2]), d[4])
taken += [tuple(s) for p in P['people'] for i, s in enumerate(p['spots']) if (p['id'], i) not in moved]
for p in P['people']:
    hit = [i for i in range(len(p['spots'])) if (p['id'], i) in moved]
    for i in hit:
        q = PL[moved[p['id'], i]]; x, z = FIX.get(p['id']) or spot(q['x'], q['z'], p['id'] + moved[p['id'], i])
        print(p['name'], p['spots'][i], '→', [round(x, 1), round(z, 1)]); p['spots'][i] = [round(float(x), 1), round(float(z), 1)]
    for k, r in p['ways'].items():
        a, b = map(int, k.split('>'))
        if a not in hit and b not in hit: continue
        g = route(tuple(p['spots'][a]), tuple(p['spots'][b]))
        if g is None: print('  道が見つからない', p['name'], k); R[r] = [p['spots'][a], p['spots'][b]]; continue
        R[r] = [[round(float(c), 1) for c in q] for q in g]; print('  ', k, len(g), '点', round(float(np.hypot(*np.diff(g, axis=0).T).sum())), 'm')
json.dump(P, open(f'{OUT}/people.json', 'w'), ensure_ascii=False, separators=(',', ':'))
