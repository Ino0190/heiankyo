"""都の地図の絵を焼く。bake_yane.py のあとに動かす。
使い方: python3 tools/bake_chizu.py <data>  → data/chizu.webp・data/chizu.json
地図（src/story/chizu.js）の下絵。3m を1画素で描く。屋根は y_*.gz、道・草・水は city.png と wide.png、溝は water.json、山の陰影は terrain.gz から取るので、都の建物を焼き直したら、これも焼き直す"""
import sys, json, gzip, os, numpy as np, cv2
OUT = sys.argv[1]; X0, Z0, X1, Z1, S = -2700, -2100, 2700, 7500, 3; W, H = (X1 - X0) // S, (Z1 - Z0) // S
f32 = np.float32; mix = lambda a, b, k: a + (b - a) * k[..., None]
C = lambda r, g, b: np.array([b, g, r], f32)
gx, gz = np.meshgrid(X0 + (np.arange(W) + .5) * S, Z0 + (np.arange(H) + .5) * S); gx, gz = gx.astype(f32), gz.astype(f32)
step = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
# 地面の高さ
b = np.frombuffer(gzip.open(f'{OUT}/terrain.gz').read(), np.uint8); n = 401 * 601
T = np.cumsum((b[:n].astype(np.int32) | b[n:2 * n].astype(np.int32) << 8).reshape(601, 401), axis=1).astype(np.int16).astype(f32) / 20
hgt = cv2.remap(T, (gx + 10000) / 50, (gz + 15000) / 50, cv2.INTER_CUBIC)
dx, dz = cv2.Sobel(hgt, cv2.CV_32F, 1, 0, scale=1 / 8 / S), cv2.Sobel(hgt, cv2.CV_32F, 0, 1, scale=1 / 8 / S); slope = np.hypot(dx, dz); light = np.clip((dx + dz) * 1.6, -.5, .5) # 左上から光
wide = cv2.remap(cv2.imread(f'{OUT}/wide.png'), (gx + 10000) / 10 - .5, (gz + 15000) / 10 - .5, cv2.INTER_LINEAR).astype(f32) / 255
city = cv2.remap(cv2.GaussianBlur(cv2.imread(f'{OUT}/city.png'), (3, 3), 0), (gx + 2560) / 2.5 - .5, (gz + 1280) / 2.5 - .5, cv2.INTER_LINEAR).astype(f32) / 255
rng = np.random.default_rng(9); paper = cv2.resize(rng.normal(0, 1, (H // 6, W // 6)).astype(f32), (W, H), interpolation=cv2.INTER_CUBIC) * 1.6 + rng.normal(0, 1.4, (H, W)).astype(f32)
I = np.tile(C(222, 208, 172), (H, W, 1))
I = mix(I, C(188, 190, 140), step(.05, .3, slope) * .9) # 山
I = mix(I, C(236, 226, 196), step(.35, .65, wide[..., 2]) * .8); I = mix(I, C(206, 196, 164), step(.2, .4, wide[..., 0]) * .6); I = mix(I, C(134, 160, 168), step(.55, .8, wide[..., 0]))
inn = ((np.abs(gx) < 2275) & (gz < 4568) & (gz > -720)).astype(f32)
J = np.tile(C(216, 200, 160), (H, W, 1)); J = mix(J, C(190, 190, 138), step(.35, .65, city[..., 1]) * .75); J = mix(J, C(246, 238, 216), step(.3, .6, city[..., 2]))
J = mix(J, C(246, 238, 216), ((np.abs(gx) < 37) & (gz > 700) & (gz < 4540)).astype(f32)); J = mix(J, C(134, 160, 168), step(.55, .8, city[..., 0])); I = mix(I, J, inn)
I *= (1 + light * (1 - inn * .8))[..., None]
# 溝と川
w = json.load(open(f'{OUT}/water.json'))
def box(r, c): x0, x1, z0, z1 = r; I[max(0, round((z0 - Z0) / S)):max(0, round((z1 - Z0) / S)), max(0, round((x0 - X0) / S)):max(1, round((x0 - X0) / S) + 1, round((x1 - X0) / S))] = c
for r in w['holes']:
    if min(r[1] - r[0], r[3] - r[2]) > 3: box(r, C(134, 160, 168))
for r in w['covers']:
    if min(r[1] - r[0], r[3] - r[2]) > 3: box(r, C(238, 228, 202))
# 屋根：0.5m の表を 3m にならし、棟の向きで明るさを変える
IDX = json.load(open(f'{OUT}/tiles.json')); k = S * 2; n = 480
for f in os.listdir(OUT):
    if not f.startswith('y_'): continue
    a, c = map(int, f[2:-3].split('_')); x, z = a * 240, c * 240
    if x < X0 or z < Z0 or x + 240 > X1 or z + 240 > Z1: continue
    d = np.frombuffer(gzip.open(f'{OUT}/{f}').read(), np.uint8); q = np.cumsum((d[:2 * n * n].astype(np.uint32) | d[2 * n * n:].astype(np.uint32) << 8).reshape(2, n, n), axis=2) & 65535
    top, low = q[0].astype(f32) / 10, q[1].astype(f32) / 10; g = cv2.remap(hgt, np.tile((x + (np.arange(n, dtype=f32) + .5) / 2 - X0) / S - .5, (n, 1)), np.tile((z + (np.arange(n, dtype=f32) + .5) / 2 - Z0) / S - .5, (n, 1)).T.copy(), cv2.INTER_LINEAR)
    base = IDX['0_' + f[2:-3]][4] - 50; up = np.where(q[0] > 0, top + base - g, 0); roof = ((up > 1.6) & (q[0] > 0)).astype(f32)
    sh = np.clip((cv2.Sobel(top, cv2.CV_32F, 1, 0) + cv2.Sobel(top, cv2.CV_32F, 0, 1)) * .12, -1, 1) * roof
    m = lambda v: v.reshape(n // k, k, n // k, k).mean((1, 3)); R, L, U = m(roof), m(sh) / np.maximum(m(roof), .01), m(up * roof) / np.maximum(m(roof), .01)
    i, j = (x - X0) // S, (z - Z0) // S; s = I[j:j + 80, i:i + 80]
    col = C(128, 106, 84) + (C(92, 82, 78) - C(128, 106, 84)) * np.clip((U - 4) / 8, 0, 1)[..., None] # 高い建物ほど、瓦の色に
    I[j:j + 80, i:i + 80] = mix(s, col * (1 + L * .38)[..., None], np.clip(R * 1.15, 0, 1))
I = np.clip(I + paper[..., None], 0, 255).astype(np.uint8); cv2.imwrite(f'{OUT}/chizu.webp', I, [cv2.IMWRITE_WEBP_QUALITY, 82])
json.dump({'x': X0, 'z': Z0, 's': S, 'w': W, 'h': H}, open(f'{OUT}/chizu.json', 'w')); print(W, H, os.path.getsize(f'{OUT}/chizu.webp') / 1e6, 'MB')
