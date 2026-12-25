"""歩ける道の表を焼く。bake_land.py のあとに動かす。
使い方: python3 tools/bake_michi.py <data>  → data/michi.gz・data/michi.json
「おまかせ」（src/player/omakase.js）が、行き先までの道を探すのに使う。都を3m のマスに分け、1マス1バイトで持つ。
1＝人が立てる 2＝東の隣へ行ける 4＝南の隣へ行ける 8＝道の上。壁と床の高さは w_*.gz（歩く時の当たり判定）、溝の口は water.json、道は city.png から取る"""
import sys, json, gzip, os, numpy as np, cv2
OUT = sys.argv[1]; X0, Z0, X1, Z1 = -2400, -1200, 2400, 4800; S = 3; W, H = (X1 - X0) * 2, (Z1 - Z0) * 2
idx = json.load(open(f'{OUT}/tiles.json')); fl = np.zeros((H, W), np.uint8); wall = np.zeros((H, W), np.uint8)
for a in range(X0 // 240, X1 // 240):
    for b in range(Z0 // 240, Z1 // 240):
        f = f'{OUT}/w_{a}_{b}.gz'
        if not os.path.exists(f): continue
        m = np.frombuffer(gzip.open(f).read(), np.uint8).reshape(480, 480); j, i = (b * 240 - Z0) * 2, (a * 240 - X0) * 2
        fl[j:j + 480, i:i + 480] = m; wall[j:j + 480, i:i + 480] = m == 255
w = json.load(open(f'{OUT}/water.json')); hole = np.zeros_like(wall)
def box(r, v): x0, x1, z0, z1 = r; hole[max(0, round((z0 - Z0) * 2)):max(0, round((z1 - Z0) * 2)), max(0, round((x0 - X0) * 2)):max(0, round((x1 - X0) * 2))] = v
for r in w['holes']: box(r, 1)
for r in w['covers']: box(r, 0)
wall |= hole & (fl == 0); fl[fl == 255] = 0
free = cv2.erode(1 - wall, np.ones((3, 3), np.uint8)) # 体の幅のぶん、壁から離す
n = S * 2; c = n // 2; nz, nx = H // n, W // n; h = fl.astype(np.int16)
def run(dz, dx): # マスの真ん中から隣の真ん中まで、途切れずに歩けるか
    ok = np.ones((nz, nx), bool)
    for k in range(n):
        p = np.zeros((nz, nx), bool); a = free[c + dz * k::n, c + dx * k::n][:nz, :nx]; b = free[c + dz * (k + 1)::n, c + dx * (k + 1)::n][:nz, :nx]
        g = h[c + dz * k::n, c + dx * k::n][:nz, :nx]; q = h[c + dz * (k + 1)::n, c + dx * (k + 1)::n][:nz, :nx]; e, f = b.shape
        p[:e, :f] = (a[:e, :f] > 0) & (b > 0) & (np.abs(g[:e, :f] - q) <= 48); ok &= p # 0.72m（登れる段）
    return ok
city = cv2.imread(f'{OUT}/city.png')[:, :, 2] # R＝道
zz = (Z0 + (np.arange(nz) + .5) * S + 1280) / 2.5; xx = (X0 + (np.arange(nx) + .5) * S + 2560) / 2.5; road = city[zz.astype(int)][:, xx.astype(int)] > 110
G = (free[c::n, c::n] > 0) * 1 + run(0, 1) * 2 + run(1, 0) * 4 + road * 8; z = gzip.compress(G.astype(np.uint8).tobytes(), 9, mtime=0); open(f'{OUT}/michi.gz', 'wb').write(z)
json.dump({'x': X0, 'z': Z0, 's': S, 'nx': nx, 'nz': nz}, open(f'{OUT}/michi.json', 'w'))
# 確かめ：朱雀大路から、名所の立つ所へ行けるか
lab, L = cv2.connectedComponents((G & 1).astype(np.uint8)); print('大きさ', len(z) / 1e6, 'MB', '歩ける', round((G & 1).mean(), 3), '道', round(road.mean(), 3))
from collections import deque
s = (int((3000 - Z0) / S), int((0 - X0) / S)); seen = np.zeros((nz, nx), bool); q = deque([s]); seen[s] = 1
while q:
    j, i = q.popleft(); g = G[j, i]
    for ok, a, b in ((g & 2, j, i + 1), (g & 4, j + 1, i), (i and G[j, i - 1] & 2, j, i - 1), (j and G[j - 1, i] & 4, j - 1, i)):
        if ok and not seen[a, b]: seen[a, b] = 1; q.append((a, b))
P = json.load(open(f'{OUT}/places.json')); print('つながっているマス', round(seen.mean(), 3)); bad = []
for p in (P.values() if isinstance(P, dict) else P):
    x, z = p.get('spawn') or (p['x'], p['z']); j, i = int((z - Z0) / S), int((x - X0) / S)
    if not (3 <= j < nz - 3 and 3 <= i < nx - 3) or not seen[j - 3:j + 4, i - 3:i + 4].any(): bad.append(p['name'])
print('行ける名所', len(P) - len(bad), '行けない', bad)
