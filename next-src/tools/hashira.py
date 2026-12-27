"""柱の三角形を見分ける。bake.py が書いた柱の箱の中に、すっかり入っている三角形を柱とみなす（bake_land.py・bake_yane.py が使う）"""
import numpy as np
from scipy.spatial import cKDTree
class Posts:
    def __init__(self, f):
        q = np.load(f); self.lo, self.hi = q[:, :3] - .04, q[:, 3:] + .04; self.lo[:, 1] -= 2.2; self.T = cKDTree((q[:, [0, 2]] + q[:, [3, 5]]) / 2) # 足もとは地面まで伸ばしてある
    def __call__(self, P): # P: (n, 3, 3) 世界の座標 → 柱なら True
        out = np.zeros(len(P), bool); c = (P[:, :, [0, 2]].min(1) + P[:, :, [0, 2]].max(1)) / 2; small = np.flatnonzero((np.ptp(P[:, :, 0], axis=1) < 1.2) & (np.ptp(P[:, :, 2], axis=1) < 1.2))
        if not len(small): return out
        d, k = self.T.query(c[small], k=3, distance_upper_bound=.8)
        for j in range(3):
            ok = np.isfinite(d[:, j]); s, q = small[ok], k[ok, j]; out[s] |= ((P[s] >= self.lo[q][:, None]) & (P[s] <= self.hi[q][:, None])).all((1, 2))
        return out
