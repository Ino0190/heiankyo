"""庶民の家のまわりの、人が行き来できる空き地を選ぶ → data/roji.json（[x, z, 向き(0＝南北・1＝東西), 長さ] の並び。src/people/life.js と src/world/ikimono.js が読む）
使い方: python3 tools/bake_roji.py data   （tools/bake_props.mjs と tools/bake_yane.py のあと）
庶民の家の竈まわりの小物（data/q_*.gz の「暮らしの小道具」）のそばで、平らで、壁も物も溝も無い細長い所だけを使う"""
import gzip, json, sys, os, glob, random, numpy as np, cv2
D = sys.argv[1]; X0, Z0, X1, Z1 = -2400, 480, 2400, 4560; W, H = (X1 - X0) * 2, (Z1 - Z0) * 2
ok = np.zeros((H, W), np.uint8)
for a in range(X0 // 240, X1 // 240):
    for b in range(Z0 // 240, Z1 // 240):
        f = f'{D}/w_{a}_{b}.gz'
        if os.path.exists(f): ok[(b * 240 - Z0) * 2:(b * 240 - Z0) * 2 + 480, (a * 240 - X0) * 2:(a * 240 - X0) * 2 + 480] = np.frombuffer(gzip.open(f).read(), np.uint8).reshape(480, 480) == 0
# 屋根の下（家の中・軒下）は使わない。外から見えない所に人を置かないため
for a in range(X0 // 240, X1 // 240):
    for b in range(Z0 // 240, Z1 // 240):
        f = f'{D}/y_{a}_{b}.gz'
        if not os.path.exists(f): continue
        u = np.frombuffer(gzip.open(f).read(), np.uint8).reshape(2, 2, 480, 480); q = np.cumsum(u[0].astype('u2') | u[1].astype('u2') << 8, axis=2, dtype='u2')
        ok[(b * 240 - Z0) * 2:(b * 240 - Z0) * 2 + 480, (a * 240 - X0) * 2:(a * 240 - X0) * 2 + 480][q[1] > 0] = 0
w = json.load(open(f'{D}/water.json'))
for x0, x1, z0, z1 in w['holes']: ok[max(0, int((z0 - Z0) * 2)):max(0, int((z1 - Z0) * 2) + 1), max(0, int((x0 - X0) * 2)):max(0, int((x1 - X0) * 2) + 1)] = 0
S = json.loads(gzip.open(f'{D}/props.json.gz').read())['shapes']; home = {i for i, s in enumerate(S) if s['name'].startswith('暮らしの小道具')}
near = np.zeros((H, W), np.uint8)
for f in glob.glob(f'{D}/q_*.gz'):
    a, b = map(int, os.path.basename(f)[2:-3].split('_')); u = np.frombuffer(gzip.open(f).read(), np.uint8).reshape(-1, 20)
    x = (a + (u[:, 0] + u[:, 1] * 256.) / 65535) * 240; z = (b + (u[:, 2] + u[:, 3] * 256.) / 65535) * 240
    i, j = ((x - X0) * 2).astype(int), ((z - Z0) * 2).astype(int); q = (i >= 0) & (j >= 0) & (i < W) & (j < H)
    ok[j[q], i[q]] = 0 # 小物の上は歩かせない
    q &= np.isin(u[:, 19], list(home)); near[j[q], i[q]] = 1
near = cv2.dilate(near, np.ones((37, 37), np.uint8)) # 9m まで
city = cv2.imread(f'{D}/city.png')[:, :, 2]
road = cv2.warpAffine(city, np.float32([[.2, 0, (X0 + 2560) / 2.5], [0, .2, (Z0 + 1280) / 2.5]]), (W, H), flags=cv2.INTER_NEAREST | cv2.WARP_INVERSE_MAP) > 110
I = cv2.integral(1 - ok); R = random.Random(27); out = []; used = {}
js, is_ = np.nonzero(near & ok & (~road)); order = R.sample(range(len(js)), min(len(js), 900000))
for n in order:
    j, i = int(js[n]), int(is_[n]); x, z = X0 + i / 2, Z0 + j / 2; c = (int(x // 14), int(z // 14))
    if used.get(c, 0) >= 1: continue
    best = None
    for ew in (0, 1):
        for L in (16, 11, 7, 4):
            a, b = int(L + 3), 3 # 半分の長さ（0.5m マス）と、半分の幅 1.5m
            u, v = (a, b) if ew else (b, a)
            if j - v < 0 or i - u < 0 or j + v + 1 > H or i + u + 1 > W: continue
            if I[j + v + 1, i + u + 1] - I[j - v, i + u + 1] - I[j + v + 1, i - u] + I[j - v, i - u] == 0:
                if not best or L > best[1]: best = (ew, L)
                break
    if best: used[c] = 1; out.append([round(x, 1), round(z, 1), best[0], best[1]])
R.shuffle(out); out = out[:13000]; json.dump(out, open(f'{D}/roji.json', 'w'), separators=(',', ':'))
print(len(out), 'か所', os.path.getsize(f'{D}/roji.json') // 1000, 'KB', '左京', sum(o[0] > 0 for o in out), [sum(o[3] == L for o in out) for L in (4, 7, 11, 16)], 'まわり60m', [sum(np.hypot(o[0] - a, o[1] - b) < 60 for o in out) for a, b in ((303, 2687), (372, 2690), (560, 2000), (1300, 2900), (-600, 2700))])
