"""地面・木・当たり判定を焼く。bake.py のあとに動かす。
使い方: python3 tools/bake_land.py <exp> <data>"""
import sys, os, json, gzip, glob, re, numpy as np, cv2
EXP, OUT = sys.argv[1], sys.argv[2]
save = lambda n, b: open(f'{OUT}/{n}', 'wb').write(gzip.compress(b, 8, mtime=0))
T = json.load(open(f'{EXP}/meta.json')); Y = np.fromfile(f'{EXP}/terrain.bin', '<f4').reshape(T['rows'], T['cols']) / 10
# ---- 高さ：50m格子、5cm単位、差分
h = np.round(Y * 20).astype('<i2'); d = np.diff(h, axis=1, prepend=np.zeros((len(h), 1), '<i2')).astype('<i2').view(np.uint8).reshape(-1, 2); save('terrain.gz', d.T.tobytes()); print('高さ', Y.min(), Y.max())
def load(k):
    H = json.load(open(f'{EXP}/{k}.json')); B = np.memmap(f'{EXP}/{k}.bin', np.uint8, 'r'); G = {x['id']: x for x in H if x['k'] == 'g'}
    def f4(r): return np.frombuffer(B[r[0]:r[0] + r[1] * 4].tobytes(), '<f4')
    def tri(m):
        g = G[m['g']]; p = f4(g['p']).reshape(-1, 3).astype(float); i = np.frombuffer(B[g['i'][0]:g['i'][0] + g['i'][1] * 4].tobytes(), '<u4') if g['i'] else np.arange(len(p)); W = np.array(m['mw']).reshape(4, 4).T; return ((p @ W[:3, :3].T + W[:3, 3]) / 10)[i].reshape(-1, 3, 3)
    return H, f4, tri
# ---- 地面の図。R=道 G=草 B=水や河原（city: 都の中 2.5m/画素、wide: 盆地全体 10m/画素）
def canvas(x0, z0, w, d, px): return dict(o=np.array([x0, z0]), px=px, a=np.zeros((int(d / px), int(w / px), 3), np.uint8))
def fill(c, P, ch, v=255):
    q = np.round((P[:, :, [0, 2]] - c['o']) / c['px'] * 16).astype(np.int32); lay = np.ascontiguousarray(c['a'][:, :, ch])
    ok = ((q > -4e5) & (q < 2e6)).all((1, 2))
    for t in q[ok]: cv2.fillConvexPoly(lay, t, v, cv2.LINE_AA, 4)
    c['a'][:, :, ch] = lay
city, wide = canvas(-2560, -1280, 5120, 6400, 2.5), canvas(-10000, -15000, 20000, 30000, 10)
H, f4, tri = load('bojo')
for m in H:
    if m['k'] != 'm' or m.get('count'): continue
    n = m['name']
    if n in ('条坊街路',) or '北直線路' in n: P = tri(m); fill(city, P, 0); fill(wide, P, 0)
    elif '街道・路面' in n: P = tri(m); fill(wide, P, 0); fill(city, P, 0)
    elif re.search('河川|桂川・単|鴨川・細|巨椋', n): P = tri(m); fill(wide, P, 2, 255); fill(city, P, 2, 255)
    elif '河原' in n: P = tri(m); fill(wide, P, 2, 110); fill(city, P, 2, 110)
G, g4, _ = load('green'); trees = []
for m in G:
    if m['k'] == 'carpet':
        p = g4(m['pts']).reshape(-1, 2) / 10 + np.array([m['mw'][12], m['mw'][14]]) / 10; q = np.round((p - city['o']) / city['px']).astype(int); ok = (q >= 1).all(1) & (q[:, 0] < city['a'].shape[1] - 1) & (q[:, 1] < city['a'].shape[0] - 1); np.maximum.at(city['a'][:, :, 1], (q[ok, 1], q[ok, 0]), 255)
g = city['a'][:, :, 1]; g[:] = cv2.GaussianBlur(cv2.dilate(g, np.ones((2, 2), np.uint8)), (0, 0), .8) & 0xf0
for n, c in (('city', city), ('wide', wide)): cv2.imwrite(f'{OUT}/{n}.png', c['a'][:, :, ::-1], [cv2.IMWRITE_PNG_COMPRESSION, 9]); print(n, c['a'].shape, [round(float((c['a'][:, :, k] > 127).mean()), 3) for k in range(3)])
# ---- 木：位置・高さ・種類だけを取る（形は plants.js が描く）
KIND = [(0, '柳の幹|街路樹・幹'), (1, '桜.*幹'), (2, '松.*幹と枝'), (3, '.*幹と枝'), (4, '^低polyの立体的な藪・林・草原・湿地$|生垣（葉の板）')]
for m in G:
    if m['k'] != 't': continue
    k = next((i for i, r in KIND if re.search(r, m['name'])), None)
    if k is None or not m['count']: continue
    W = np.array(m['mw']).reshape(4, 4).T @ g4(m['im']).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float); s = np.linalg.norm(W[:, :3, 1], axis=1); hgt = (m['bb'][4] - (m['bb'][1] if k == 4 else 0)) * s / 10; x, z = W[:, 0, 3] / 10, W[:, 2, 3] / 10; ok = (hgt > .3) & (abs(x) < 9000) & (abs(z) < 14000); trees.append(np.c_[x, z, hgt, np.full(len(x), k)][ok])
t = np.concatenate(trees); t = np.unique(np.round(t, 2), axis=0); save('trees.gz', t.astype('<f4').tobytes()); print('木', len(t), np.bincount(t[:, 3].astype(int)), [round(float(np.median(t[t[:, 3] == k, 2])), 1) for k in range(5)])
# ---- 歩ける床：0.5mのマスごとに1バイト。255=通れない、それ以外=地面からの床の高さ(1.5cm単位)。建物の形から自動で出る
idx = json.load(open(f'{OUT}/tiles.json')); total = 0; N = 480; BIN = .3
for f in glob.glob(f'{OUT}/w_*.gz'): os.remove(f)
from hashira import Posts; post = Posts(f'{EXP}/hashira.npy') # 門や殿舎の柱は、通り抜けられる
def ground(x, z):
    """地面の高さ（src/world/terrain.js の Y と同じ補間）"""
    G = np.round(Y * 20) / 20; gx, gz = np.clip((x + 10000) / 50, 0, T['cols'] - 1.001), np.clip((z + 15000) / 50, 0, T['rows'] - 1.001); c, r = gx.astype(int), gz.astype(int); u, v = gx - c, gz - r; a, b, d, e = G[r, c], G[r, c + 1], G[r + 1, c], G[r + 1, c + 1]
    return np.where(u + v <= 1, a + (b - a) * u + (d - a) * v, e + (d - e) * (1 - u) + (b - e) * (1 - v))
near = {} # タイル → 地面に近い三角形（世界の座標）。隣のタイルからはみ出した基壇や塀も拾うため、先に全部ほどく
for f in glob.glob(f'{OUT}/0_*.bin.gz'):
    b = gzip.open(f).read(); nv, ni = np.frombuffer(b[:8], '<u4'); o = 16 + 4 * int(np.frombuffer(b[8:12], '<u4')[0]); dl = np.frombuffer(b[o:o + nv * 8], np.uint8).reshape(8, nv).T; o += nv * 15
    v = np.cumsum(np.ascontiguousarray(dl).view('<i2').reshape(-1, 4), axis=0, dtype='<i2'); zz = np.frombuffer(b[o:o + ni * 3], np.uint8).reshape(3, ni).astype(np.int64); zz = zz[0] | zz[1] << 8 | zz[2] << 16; i = np.cumsum((zz >> 1) ^ -(zz & 1)).reshape(-1, 3)
    name = f.split('/')[-1][:-7]; ox, oy, oz, u = idx[name][:4]; hh = v[i, 3] / 100; i, hh = (q[~post((v[i][:, :, :3] * u + idx[name][:3]))] for q in (i, hh)); m = (hh.min(1) < 4.2) & (hh.max(1) > .04); near[tuple(map(int, name.split('_')[1:]))] = ((v[i[m]][:, :, :3] * u + [ox, oy, oz]).astype('f4'), hh[m].astype('f4'))
for (a, b) in sorted(near):
    name = f'0_{a}_{b}'; lo2, hi2 = np.array([a, b]) * 240., np.array([a + 1, b + 1]) * 240.; Ps, Hs = [], []
    for da in (-1, 0, 1):
        for db in (-1, 0, 1):
            if (a + da, b + db) in near: P, hh = near[a + da, b + db]; xz = P[:, :, [0, 2]]; m = ((xz.max(1) >= lo2) & (xz.min(1) <= hi2)).all(1); Ps.append(P[m]); Hs.append(hh[m])
    P, hh = np.concatenate(Ps) - np.array([lo2[0] + 120, 0, lo2[1] + 120], 'f4'), np.concatenate(Hs)
    if not len(P): continue
    slab = (np.ptp(P[:, :, 1], axis=1) < .02) & (np.ptp(hh, axis=1) > .25) # 坂の上に載る大きな水平の板（龍尾壇の上面など）。地面からの高さが場所ごとに違うので、マスごとに測る
    n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); ny = np.abs(n[:, 1]) / (np.linalg.norm(n, axis=1) + 1e-9); q = np.round((P[:, :, [0, 2]] + 120) / .5 * 16).astype(np.int32)
    fl = np.zeros((N, N), np.uint8); hm = hh.mean(1); k = np.flatnonzero((ny > .8) & (hm < 2.4) & ~slab)
    for t in k[np.argsort(hm[k])]: cv2.fillConvexPoly(fl, q[t], int(min(160, round(hm[t] / .015))), cv2.LINE_8, 4) # 低い順に塗る＝いちばん上の床が残る
    if slab.any():
        gy = ground(lo2[0] + (np.arange(N) + .5)[None] * .5 + np.zeros((N, 1)), lo2[1] + (np.arange(N) + .5)[:, None] * .5 + np.zeros((1, N)))
        for t in np.flatnonzero(slab)[np.argsort(P[slab, 0, 1])]:
            lay = np.zeros((N, N), np.uint8); cv2.fillConvexPoly(lay, q[t], 1, cv2.LINE_8, 4); y = P[t, 0, 1] - gy; m = (lay > 0) & (y > 0) & (y < 2.4) & (np.round(y / .015) > fl); fl[m] = np.round(y[m] / .015)
    lo, hi = np.floor(hh.min(1) / BIN).astype(int), np.floor(hh.max(1) / BIN).astype(int); bl = np.zeros((N, N), bool); fb = np.round(fl * .015 / BIN).astype(int)
    for h in range(1, 14): # 高さ30cmごとの輪切り。足もとの床から 0.6〜1.8m に物があれば通れない
        lay = np.zeros((N, N), np.uint8); t = np.flatnonzero((lo <= h) & (hi >= h) & ~slab); cv2.polylines(lay, list(q[t]), True, 1, 1, cv2.LINE_8, 4)
        for j in t[ny[t] > .2]: cv2.fillConvexPoly(lay, q[j], 1, cv2.LINE_8, 4)
        bl |= (lay > 0) & (h >= fb + 2) & (h <= fb + 5)
    fl[bl] = 255
    if fl.any(): z = gzip.compress(fl.tobytes(), 9, mtime=0); open(f'{OUT}/{name.replace("0_", "w_", 1)}.gz', 'wb').write(z); total += len(z); idx[name] = idx[name][:6] + [1]
json.dump(idx, open(f'{OUT}/tiles.json', 'w'), separators=(',', ':')); print('歩ける床', total)
# ---- 地面にあける溝の口（堀川・西堀川・大宮川と御溝水・朱雀大路の側溝）と、道が溝の上を渡る所。src/world/water.js が使う
# 溝の底と法面は建物のデータ（0_・1_）に入っている。地面をくり抜かないと、地面の下に隠れて見えない
def rects(P):
    """四角い面の集まりを、[x0,x1,z0,z1] の一覧にする（同じ幅で続く物はつなぐ）"""
    r = {}
    for t in P: r.setdefault((round(t[:, 0].min(), 1), round(t[:, 0].max(), 1)), []).append((t[:, 2].min(), t[:, 2].max()))
    out = []
    for (x0, x1), v in r.items():
        for a, b in sorted(v):
            if out and out[-1][:2] == [x0, x1] and a <= out[-1][3] + .05: out[-1][3] = max(out[-1][3], b)
            else: out.append([x0, x1, a, b])
    return out
OPEN = {'京内の運河・開渠川底': .72, '大宮川・川底': .26, '朱雀大路側溝・溝底': .42} # 川底の名前 → 法面の口の広がり(m)。地面は法面の上の縁まで切る
road = np.concatenate([tri(m) for m in H if m['k'] == 'm' and not m.get('count') and m['name'] == '条坊街路']); road = np.c_[road[:, :, 0].min(1), road[:, :, 0].max(1), road[:, :, 2].min(1), road[:, :, 2].max(1)]
holes, covers = [], []
for name, w in OPEN.items():
    for x0, x1, a, b in rects(np.concatenate([tri(m) for m in H if m['k'] == 'm' and m['name'] == name])):
        if x1 - x0 < 9: holes.append([x0 - w, x1 + w, a, b])
        else: holes.append([x0, x1, a - w, b + w]) # 東西に流れる短い所
        if '運河' in name: continue # 堀川は橋で渡る
        r = road[(road[:, 0] < x0) & (road[:, 1] > x1) & (road[:, 3] > a) & (road[:, 2] < b)]; run = []
        for z0, z1 in sorted(map(tuple, np.clip(r[:, 2:], a, b))):
            if run and z0 <= run[-1][1] + 1: run[-1][1] = max(run[-1][1], z1)
            else: run.append([z0, z1])
        covers += [[x0 - w - .3, x1 + w + .3, *q] for q in run]
json.dump({'holes': np.round(holes, 2).tolist(), 'covers': np.round(covers, 2).tolist()}, open(f'{OUT}/water.json', 'w'), separators=(',', ':')); print('溝の口', len(holes), '道が渡る所', len(covers))
# ---- 木の根元の高さ：邸の庭は、水平な庭の地面が坂の上に載っている。木（data/trees/trees.json.gz）の y に、地面から庭までの高さを入れる（treeshapes.js が足す）
# 1.0m より高い所（縁・橋・屋根の下）は庭ではないので 0 のまま
W = {}
def niwa(x, z):
    a, b = int(np.floor(x / 240)), int(np.floor(z / 240)); p = f'{OUT}/w_{a}_{b}.gz'
    if (a, b) not in W: W[a, b] = np.frombuffer(gzip.open(p).read(), 'u1').reshape(480, 480) if os.path.exists(p) else np.zeros((480, 480), 'u1')
    q = W[a, b][min(int((z - b * 240) * 2), 479), min(int((x - a * 240) * 2), 479)] * .015; return round(q, 3) if .05 < q < 1 else 0
f = f'{OUT}/trees/trees.json.gz'; R = json.loads(gzip.open(f).read()); up = 0
for l in R['lists']:
    I = l['inst']
    for i in range(0, len(I), 7): I[i + 1] = niwa(I[i], I[i + 2]); up += I[i + 1] > 0
open(f, 'wb').write(gzip.compress(json.dumps(R, ensure_ascii=False, separators=(',', ':')).encode(), 8, mtime=0))
f = f'{OUT}/trees.gz'; t = np.frombuffer(gzip.open(f).read(), '<f4').reshape(-1, 4).copy(); t[:, 3] = np.floor(t[:, 3]) + [niwa(float(x), float(z)) / 2 for x, z in t[:, :2]]; save('trees.gz', t.tobytes()) # 遠い木と茂み：種類の小数に、高さの半分
print('庭の高さに植えた木の部品', up, '　遠い木と茂み', int((t[:, 3] % 1 > 0).sum()))
