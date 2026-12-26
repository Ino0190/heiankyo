"""町の小物（桶・箱・甕・薪など。data/q_*.gz）の足もとを、地面に着ける。
今の版の町の地面は、新しい土台より 7〜13cm 高い。そのため、写した小物がみな少し宙に浮いていた（井内さん 2026-12-26）。
触れ合っている小物を1組にして、組のいちばん低い所が地面から 2〜13cm の時だけ、組ごと下げる。棚や軒に掛けた物は動かない。何度動かしても同じ結果になる。
使い方: python3 tools/bake_ashi.py <data>（bake_land.py のあと）"""
import sys, os, json, gzip, numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
D = sys.argv[1]; J = json.load(gzip.open(f'{D}/props.json.gz')); S = [np.array(s['p']).reshape(-1, 3) for s in J['shapes']]; LO = np.array([s.min(0) for s in S]); HI = np.array([s.max(0) for s in S])
U, R = [], []
for k in J['tiles']:
    a, b = map(int, k.split('_')); u = np.frombuffer(gzip.open(f'{D}/q_{k}.gz').read(), 'u1').reshape(-1, 20).copy(); U.append(u); s = u[:, 19]
    x, z = (u[:, :4].copy().view('<u2') / 65535 * 240).T; y = u[:, 4:6].copy().view('<i2')[:, 0] / 1000; q = u[:, 6:10].copy().view('i1') / 127; q /= np.linalg.norm(q, axis=1)[:, None]; w = q.T[3]; X, Y, Z = q.T[:3]; c = u[:, 10:16].copy().view('<i2') / 1000
    a0, a1 = LO[s] * c, HI[s] * c; row = np.stack([2 * (X * Y + w * Z), 1 - 2 * (X * X + Z * Z), 2 * (Y * Z - w * X)], 1); lo = np.minimum(a0 * row, a1 * row).sum(1); hi = np.maximum(a0 * row, a1 * row).sum(1); e = np.maximum(abs(a0), abs(a1))[:, [0, 2]].max(1)
    f = f'{D}/w_{a}_{b}.gz'; W = np.frombuffer(gzip.open(f).read(), 'u1').reshape(480, 480) if os.path.exists(f) else np.zeros((480, 480), 'u1'); v = W[(z * 2).astype(int).clip(0, 479), (x * 2).astype(int).clip(0, 479)].astype(float); v[v == 255] = 0
    R.append(np.stack([x + a * 240, z + b * 240, y + lo - v * .015, y + hi - v * .015, e], 1))
n = np.cumsum([0] + [len(u) for u in U]); R = np.concatenate(R); P = cKDTree(R[:, :2]).query_pairs(2.2, output_type='ndarray'); i, j = P.T
ok = (np.hypot(*(R[i, :2] - R[j, :2]).T) < R[i, 4] + R[j, 4] + .05) & (R[i, 2] < R[j, 3] + .06) & (R[j, 2] < R[i, 3] + .06); i, j = i[ok], j[ok]
m, g = connected_components(coo_matrix((np.ones(len(i)), (i, j)), shape=(len(R),) * 2), directed=False); low = np.full(m, 9.); np.minimum.at(low, g, R[:, 2]); low = low[g]; down = np.where((low > .02) & (low < .13), low, 0)
print('小物', len(R), '組', m, '下げた物', int((down > 0).sum()), '下げた高さの中央', round(float(np.median(down[down > 0])) if (down > 0).any() else 0, 3))
for t, k in enumerate(J['tiles']):
    u = U[t]; y = u[:, 4:6].copy().view('<i2')[:, 0] - np.round(down[n[t]:n[t + 1]] * 1000).astype('<i2'); u[:, 4:6] = y.astype('<i2').view('u1').reshape(-1, 2); open(f'{D}/q_{k}.gz', 'wb').write(gzip.compress(u.tobytes(), 8, mtime=0))
