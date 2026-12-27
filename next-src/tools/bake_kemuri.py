"""炊煙の上がる所を選ぶ → data/kemuri.json（[x, z] の並び。src/people/life.js が読む）
使い方: python3 tools/bake_kemuri.py data   （tools/bake_props.mjs のあと）
煙は、人が煮炊きをしている家からだけ上げる。庶民の家の竈まわりの小物（data/q_*.gz の「暮らしの小道具」）が集まっている所を家とみなす。
大内裏・官の施設・市・寺・大きな池や湿地には置かない"""
import gzip, json, sys, glob, os, math, random
from collections import defaultdict
D = sys.argv[1]
S = json.loads(gzip.open(f'{D}/props.json.gz').read())['shapes']
home = {i for i, s in enumerate(S) if s['name'].startswith('暮らしの小道具')}
P = json.load(open(f'{D}/places.json'))
# 煙を上げない所：官の施設・市・寺・鴻臚館・湿地（名所の真ん中から、この距離(m)まで）
OFF = {'shinsenen': 260, 'academicDistrict': 260, 'eastMarket': 190, 'westMarket': 190, 'toji': 330, 'saiji': 330, 'suzakuin': 300, 'eastKorokan': 150, 'westKorokan': 150, 'mokumachi': 90, 'shurishikimachi': 90, 'takumimachi': 90, 'zushomachi': 90, 'kamiyain': 90, 'ukyoNorth': 160}
off = [(P[k]['x'], P[k]['z'], r) for k, r in OFF.items()]
cell = defaultdict(list)
for f in glob.glob(f'{D}/q_*.gz'):
    a, b = map(int, os.path.basename(f)[2:-3].split('_'))
    u = gzip.open(f).read()
    for o in range(0, len(u), 20):
        if u[o + 19] in home:
            x = (a + int.from_bytes(u[o:o + 2], 'little') / 65535) * 240
            z = (b + int.from_bytes(u[o + 2:o + 4], 'little') / 65535) * 240
            cell[(math.floor(x / 60), math.floor(z / 60))].append((x, z))
n = sorted(len(v) for v in cell.values())
many = n[len(n) // 2]
R = random.Random(9)
out = []
keys = sorted(k for k, v in cell.items() if len(v) >= many)
R.shuffle(keys)
for k in keys:
    v = cell[k]
    x, z = R.choice(v)
    if z < 700 and abs(x) < 640: continue  # 大内裏
    if any(math.hypot(x - a, z - b) < r for a, b, r in off): continue
    # 右京の南と西は、湿地で家がまばら（『池亭記』）。まわりも家で埋まっている所だけ
    near = sum(len(cell.get((k[0] + i, k[1] + j), ())) >= many for i in (-1, 0, 1) for j in (-1, 0, 1))
    if x < 0 and near < 7: continue
    if any(math.hypot(x - a, z - b) < 110 for a, b in out): continue
    out.append((round(x, 1), round(z, 1)))
    if len(out) == 150: break
json.dump(out, open(f'{D}/kemuri.json', 'w'))
print('煙', len(out), '左京', sum(x > 0 for x, _ in out), '右京', sum(x < 0 for x, _ in out), 'マスの中ほどの数', many)
