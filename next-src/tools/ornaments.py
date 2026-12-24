"""鬼瓦と鴟尾。置き場所と大きさは今の版のまま、形と据え方だけを直す。bake.py から呼ばれる。
  鬼瓦 … 平安時代の物にならい、上が丸い板に浅い浮き彫り。棟の端をふさぐ瓦なので、棟の傾きに直角に据える。
         板はここで焼き、鬼の顔は近くでだけ src/oni.js が前に付ける
  鴟尾 … 胴・縦の帯・段のある鰭。大棟の端に立つ。同じ端にあった大きな板は、鴟尾が代わりをするので外す"""
import gzip
import numpy as np
from scipy.spatial import cKDTree
UP = np.array([0., 1, 0])

def sort_out(Q):
    """棟の色の部品が、鬼瓦の板か鴟尾なら、その寸法を返す → ('鬼瓦'|'鴟尾', 真ん中, 正面の向き, 幅, 高さ, 厚さ) か None"""
    if not 20 <= len(Q) <= 60: return None
    v = np.unique(np.round(Q.reshape(-1, 3), 3), axis=0); c = (v.min(0) + v.max(0)) / 2; h = np.ptp(v[:, 1]); q = v[:, [0, 2]] - v[:, [0, 2]].mean(0); w, e = np.linalg.eigh(q.T @ q); a, b = np.ptp(q @ e[:, 0]), np.ptp(q @ e[:, 1])
    if not .3 < h < 4 or b > 1.7 * h: return None
    if a < .3 * min(b, h): return '鬼瓦', c, np.array([e[0, 0], 0, e[1, 0]]), b, h, a
    if h > 1 and a < .65 * b: return '鴟尾', c, np.array([e[0, 1], 0, e[1, 1]]), a, h, b # 向きは胴の長いほう

def arch(n=7):
    """鬼瓦の輪郭。幅2（-1..1）、高さ1。側面から上へ丸くつながる"""
    t = np.linspace(0, np.pi, n * 2 + 1); return np.r_[[[1, 0]], np.c_[np.cos(t), .52 + .48 * np.sin(t)], [[-1, 0], [1, 0]]]

def slab(base, t, w, h, d):
    """棟の端 base に、棟の向き t と直角に立つ板"""
    f = np.array([t[0], 0, t[2]]); f /= np.linalg.norm(f); side = np.array([f[2], 0, -f[0]]); up = np.cross(t, side); up /= np.linalg.norm(up); up *= np.sign(up[1]); p = arch(); p = np.c_[p[:, 0] * w / 2, p[:, 1] * (h + .10) - .10]; q = base + p[:, :1] * side + p[:, 1:] * up; A, B = q + t * d, q; m = base + up * h * .4
    front = np.stack([np.repeat((m + t * d)[None], len(q) - 1, 0), A[:-1], A[1:]], 1); back = np.stack([np.repeat(m[None], len(q) - 1, 0), B[1:], B[:-1]], 1); T = np.concatenate([front, back, np.stack([A[:-1], B[:-1], B[1:]], 1), np.stack([A[:-1], B[1:], A[1:]], 1)])
    n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); s = np.sign((n * (T.mean(1) - (m + t * d / 2))).sum(1)); T[s < 0] = T[s < 0][:, ::-1]; return T

def shibi(base, f, L, H, W, fine):
    """鴟尾。base=内側の足もと、f=外向き、L=奥行き、H=高さ、W=厚さ"""
    N = 11; t = np.r_[(np.arange(N)[:, None] + ([0, .3, .65, .97] if fine else [0])).ravel() / N, 1.][:, None]; q = (np.r_[0, .02, .10, .12, np.linspace(.16, .54, 9), .56, .575, .665, .68, .8, .97, 1] if fine else np.array([0, .12, .35, .6, .68, 1.]))[None]
    P = lambda k, pts: np.stack([np.interp(k, np.linspace(0, 1, len(pts)), [p[i] for p in pts]) for i in (0, 1)], -1)
    smooth = lambda a: np.stack([np.convolve(np.pad(a[:, i], 3 if fine else 1, 'reflect', reflect_type='odd'), np.ones(7 if fine else 3) / (7 if fine else 3), 'valid') for i in (0, 1)], -1)
    inner = smooth(P(t[:, 0], [(0, 0), (-.02, .16), (.0, .32), (.14, .44), (.27, .56), (.33, .68), (.32, .80), (.24, .90), (.10, .97)])); outer = smooth(P(t[:, 0], [(1, 0), (1.03, .16), (1.05, .32), (1.03, .48), (.97, .63), (.86, .77), (.68, .89), (.42, .97), (.10, 1.0)]))
    X = inner[:, None] + (outer - inner)[:, None] * q[..., None]; step = (t * N) % 1 if fine else .4; body = .50 + .50 * np.sqrt(np.clip(1 - ((q - .34) / .27) ** 2, 0, 1)); belt = lambda a, b: (q >= a) & (q <= b) # 鰭の段は、上へ行くほど厚くなって次の段でへこむ
    z = np.where(belt(.68, 1), .34 + .30 * step, body * np.ones_like(t)); z = np.where(belt(.575, .665), .80, z); z = np.where(belt(.02, .10), .74, z); z = z * (1 - .6 * t ** 2); z[:, -1] *= .6; z[:, 0] *= .85
    side = np.array([f[2], 0, -f[0]]); C = base + X[..., :1] * L * f + X[..., 1:] * H * UP; out = []
    for s in (1, -1):
        G = C + s * (z * W / 2)[..., None] * side; a, b, c, d = G[:-1, :-1], G[:-1, 1:], G[1:, 1:], G[1:, :-1]; Q = np.concatenate([np.stack([a, b, c], 2).reshape(-1, 3, 3), np.stack([a, c, d], 2).reshape(-1, 3, 3)]); n = np.cross(Q[:, 1] - Q[:, 0], Q[:, 2] - Q[:, 0]); r = (n @ side) * s < 0; Q[r] = Q[r][:, ::-1]; out.append(Q)
    E = [C + s * (z * W / 2)[..., None] * side for s in (1, -1)] # 内と外のへり、てっぺんをふさぐ
    for i in (0, -1): a, b = E[0][:, i], E[1][:, i]; Q = np.concatenate([np.stack([a[:-1], b[:-1], b[1:]], 1), np.stack([a[:-1], b[1:], a[1:]], 1)]); n = np.cross(Q[:, 1] - Q[:, 0], Q[:, 2] - Q[:, 0]); r = (n @ f) * (1 if i else -1) < 0; Q[r] = Q[r][:, ::-1]; out.append(Q)
    a, b = E[0][-1], E[1][-1]; out.append(np.concatenate([np.stack([a[:-1], b[:-1], b[1:]], 1), np.stack([a[:-1], b[1:], a[1:]], 1)])); return np.concatenate(out)

def stand(found, bars, shorten):
    """鴟尾を大棟の端に立てる → [(足もと, 外向き, 奥行き, 高さ, 厚さ, 色)]。鴟尾の中を通る棟は手前で切り、同じ端の大きな板は found から外す"""
    fish = [x for x in found if x[0] == '鴟尾']; out, gone = [], set(); E = np.array([b[0][e] for b in bars for e in (0, -1)]); T = cKDTree(E)
    for _, c, n, w, h, L, col in fish:
        foot = c - UP * h / 2; near = [k for k in T.query_ball_point(foot, 2.6) if abs(np.ptp(bars[k // 2][0][:, 1])) < .1 * np.linalg.norm(bars[k // 2][0][-1] - bars[k // 2][0][0]) and np.linalg.norm(bars[k // 2][0][-1] - bars[k // 2][0][0]) > 2]; f = n; L = max(L, h * .62)
        if near: k = min(near, key=lambda k: np.linalg.norm(E[k] - foot)); m, e = bars[k // 2][0], -(k % 2); f = (m[e] - m[-1 - e]) * [1, 0, 1]; f = f / np.linalg.norm(f); w = max(w, bars[k // 2][2] * 1.12)
        o = c @ f + L / 2
        for i, x in enumerate(found):
            if x[0] == '鬼瓦' and x[3] > .8 and np.linalg.norm(x[1] - c) < 2.2 and abs(x[2] @ f) > .8: gone.add(i); o = max(o, x[1] @ f)
        b = c + f * (o - L - c @ f); b[1] = foot[1]; out.append((b, f, L, h * 1.04, w, col))
        if near: shorten(m, e, max(0, m[e] @ f - b @ f - .12))
    print('鴟尾', len(out), '　鴟尾に替わった板', len(gone)); found[:] = [x for i, x in enumerate(found) if i not in gone and x[0] == '鬼瓦']; return out

def seat(found, tips, ground):
    """鬼瓦を棟の端に据える → [(足もと, 正面の向き, 幅, 高さ, 厚さ, 色)]。ground(点) は屋根の面の高さ。足もとは屋根の面に合わせる"""
    T = np.array([t[:8] for t in tips]); tree = cKDTree(T[:, :3] + T[:, 6:7] * .5 * UP); out, plain = [], 0
    for _, c, n, w, h, d, col in found:
        i = [k for k in tree.query_ball_point(c, 1.4) if abs(T[k, 3:6] @ n) > .75 * np.hypot(T[k, 3], T[k, 5]) and T[k, 4] < .3]
        if not i: out.append((c - UP * h / 2 - n * d / 2, n, w, h, d, col)); plain += 1; continue
        i = min(i, key=lambda k: np.linalg.norm(tree.data[k] - c)); b, t, rh, rw = T[i, :3], T[i, 3:6], T[i, 6], T[i, 7]; cs = np.hypot(t[0], t[2]); y = ground(b, rh); s = 0. if y is None else np.clip((y - b[1]) * cs, 0, rh * cs * .6); w = max(w, rw * 1.18)
        out.append((b - t * .01 + (UP - t * t[1]) / cs * s, t, w, np.clip(max((rh * cs - s) * 1.16 + .05, w * 1.05), 0, 1.9), np.clip(.17 * w, .07, .16), col))
    print('鬼瓦', len(out), '（棟が見つからず鉛直のまま', plain, '）'); return out

def write(oni, OUT, color):
    """data/oni.gz：1枚10個の数 [足もと3, 正面の向き3, 幅, 高さ, 厚さ, 色]"""
    open(f'{OUT}/oni.gz', 'wb').write(gzip.compress(np.array([[*b, *t, w, h, d, color(c)] for b, t, w, h, d, c in oni], '<f4').tobytes(), 7, mtime=0))
