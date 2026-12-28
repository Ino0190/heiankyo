"""右京の南西の湿地（家が1軒も無い町が続く所）を、120mのます目で選ぶ → data/numa.json（{ size, wet 湿地, edge 湿地のふち }。src/people/life.js が、人をごく少なくする所として読む）
使い方: python3 tools/bake_numa.py data   （tools/bake_props.mjs のあと）
家の無います目のうち、右京の湿地帯（空から巡る時の見る所）とひと続きの物だけを使う。市・寺・大内裏も家は無いが、そこは減らさない"""
import gzip, json, sys, os, glob, math
D, SIZE = sys.argv[1], 120
S = json.loads(gzip.open(f'{D}/props.json.gz').read())['shapes']; home = {i for i, s in enumerate(S) if s['name'].startswith('暮らしの小道具')}
lived = set()
for f in glob.glob(f'{D}/q_*.gz'):
    a, b = map(int, os.path.basename(f)[2:-3].split('_')); u = gzip.open(f).read()
    for o in range(0, len(u), 20):
        if u[o + 19] in home: lived.add((math.floor((a + int.from_bytes(u[o:o + 2], 'little') / 65535) * 240 / SIZE), math.floor((b + int.from_bytes(u[o + 2:o + 4], 'little') / 65535) * 240 / SIZE)))
inside = lambda c: -20 <= c[0] < -8 and 6 <= c[1] < 38 # 右京の西寄り。西寺・西市・朱雀大路の側へは広げない
todo, wet = [(math.floor(-1800 / SIZE), math.floor(3800 / SIZE))], set()
while todo:
    c = todo.pop()
    if c in wet or c in lived or not inside(c): continue
    wet.add(c); todo += [(c[0] + 1, c[1]), (c[0] - 1, c[1]), (c[0], c[1] + 1), (c[0], c[1] - 1)]
edge = {(i + p, j + q) for i, j in wet for p in (-1, 0, 1) for q in (-1, 0, 1)} - wet
edge = {c for c in edge if inside(c)}
json.dump(dict(size=SIZE, wet=sorted(wet), edge=sorted(edge)), open(f'{D}/numa.json', 'w'), separators=(',', ':'))
print('湿地', len(wet), 'ます ふち', len(edge), 'ます')
for j in range(18, 39): print(j * SIZE, ''.join('■' if (i, j) in wet else '・' if (i, j) in edge else '　' for i in range(-20, 0)))
