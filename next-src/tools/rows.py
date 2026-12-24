"""丸瓦の列。屋根の面を 30cm おきに縦に切り、軒から棟までの折れ線にする。形は src/rows.js が作る。
bake.py から呼ばれる。"""
import gzip
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from roof import PITCH, weld, dots
TOL = .012 # 折れ線と屋根の面のずれの上限(m)

def flow(P, r):
    """屋根の上面の三角形と、水の流れる向き → (番号, 列が並ぶ軸 0=x 2=z, 向き ±1, 模様の軸を焼き込む三角形, その軸)
    隅の反り上がりでは面がねじれるので、いちばん近い軒の向きに合わせる。隅棟をまたぐ三角形は、両方の向きに切って棟の下まで届かせる"""
    n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); L = np.linalg.norm(n, axis=1); n = n / (L[:, None] + 1e-12); T = np.flatnonzero((n[:, 1] > .35) & (L > 1e-7) & (np.hypot(n[:, 0], n[:, 2]) > .03 * n[:, 1])); n = n[T]
    plain = np.where(abs(n[:, 0]) > abs(n[:, 2]), 2, 0); ax = plain.copy(); sg = np.sign(n[np.arange(len(T)), 2 - ax]); A, B, o, _ = r[0]; none = np.zeros(0, int)
    if not len(T) or not len(A): return T, ax, sg, none, none
    k = np.repeat(np.arange(len(A)), np.ceil(np.linalg.norm(B - A, axis=1) / .12).astype(int) + 1); p, e = dots(A, B) * [1, .5, 1], o[k]; c = P[T].mean(1) * [1, .5, 1]; ways = [(2, 1), (2, -1), (0, 1), (0, -1)]; D = np.full((len(T), 4), 1e9)
    for j, (a, s) in enumerate(ways):
        m = e[:, 2 - a] * s > .9
        if m.any(): D[:, j] = cKDTree(p[m]).query(c)[0]
        D[n[:, 2 - a] * s < -.02, j] = 1e9 # その向きには下がっていない
    q = np.argsort(D, 1); i = np.arange(len(T)); d1, d2 = D[i, q[:, 0]], D[i, q[:, 1]]; lo, hi = np.sort(abs(n[:, [0, 2]]), 1).T; near = ((lo > .15 * hi) | (d1 < 1.)) & (d1 < 6); W = np.array(ways); ax[near] = W[q[near, 0], 0]; sg[near] = W[q[near, 0], 1]; both = near & (d2 - d1 < .6); turned = ax != plain
    return np.r_[T, T[both]], np.r_[ax, W[q[both, 1], 0]], np.r_[sg, W[q[both, 1], 1]], T[turned], ax[turned]

def cut(P, T, ax, sg):
    """面を切る → 折れ線の点 [軸, 向き, 何本目, 流れにそう位置, 高さ]、折れ線の番号。点は軒から棟の順"""
    f = weld(P)[T]; V = P[T]; i = np.arange(len(T)); u = V[i, :, ax]; lo, hi = u.min(1), u.max(1); off = PITCH / 2 + 1.37e-4 # 頂点の真上を切らないよう、わずかにずらす
    k0 = np.ceil((lo - off) / PITCH).astype(int); m = np.maximum(0, np.floor((hi - off) / PITCH).astype(int) - k0 + 1); t = np.repeat(i, m)
    if not len(t): return np.zeros((0, 5)), np.zeros(0, int)
    k = np.arange(m.sum()) - np.repeat(np.cumsum(m) - m, m) + k0[t]; c = k * PITCH + off; ps, key = [], []; big = int(f.max()) + 1
    for a, b in ((0, 1), (1, 2), (2, 0)):
        ua, ub = u[t, a] - c, u[t, b] - c; hit = ua * ub < 0; w = np.where(hit, ua / np.where(hit, ua - ub, 1), 0); va, vb = V[t, a], V[t, b]; q = va + (vb - va) * w[:, None]; fa, fb = f[t, a], f[t, b]
        ps.append(np.c_[q[np.arange(len(t)), 2 - ax[t]], q[:, 1], hit]); key.append(np.minimum(fa, fb).astype(np.int64) * big + np.maximum(fa, fb))
    ps, key = np.stack(ps, 1), np.stack(key, 1); ok = ps[:, :, 2].sum(1) == 2; ps, key, t, k = ps[ok], key[ok], t[ok], k[ok]; o = np.argsort(-ps[:, :, 2], 1, kind='stable')[:, :2]; j = np.arange(len(t))[:, None]; ps, key = ps[j, o][:, :, :2], key[j, o]
    _, e = np.unique(key, return_inverse=True); e = e.reshape(-1, 2).astype(np.int64); tag = (k - k.min()).astype(np.int64) * 4 + (ax[t] == 2) * 2 + (sg[t] > 0); _, node = np.unique(e * (tag.max() + 1) + tag[:, None], return_inverse=True); node = node.reshape(-1, 2) # 同じ辺を同じ列が切る点は、隣の三角形と共有する
    N = node.max() + 1; _, lab = connected_components(coo_matrix((np.ones(len(node)), (node[:, 0], node[:, 1])), shape=(N, N)), directed=False); D = np.zeros((N, 5)); fl = node.reshape(-1); D[fl] = np.c_[np.repeat(np.c_[ax[t], sg[t], k], 2, 0), ps.reshape(-1, 2)]
    o = np.lexsort((-D[:, 3] * D[:, 1], lab)); return D[o], lab[o]

def thin(D, lab):
    """まっすぐな所の点を省く。全部の折れ線をまとめて、いちばん外れた点を足していく"""
    s = np.r_[True, lab[1:] != lab[:-1]]; keep = s | np.r_[s[1:], True]
    for _ in range(12):
        g = np.cumsum(keep) - 1; at = np.flatnonzero(keep); nx = np.r_[at[1:], at[-1]]; a, b = at[g], nx[g]; w = (D[:, 3] - D[a, 3]) / np.where(abs(D[b, 3] - D[a, 3]) < 1e-9, 1, D[b, 3] - D[a, 3]); dev = abs(D[:, 4] - (D[a, 4] + (D[b, 4] - D[a, 4]) * w)); dev[keep] = 0
        top = np.maximum.reduceat(dev, at); add = (dev >= top[g]) & (dev > TOL); add &= ~np.r_[False, add[:-1] & (g[1:] == g[:-1])]
        if not add.any(): break
        keep |= add
    return D[keep], lab[keep]

HIP = .10 # 隅棟の線（直交する2つの軒から等しく離れた線）を越えてよい長さ(m)。隅棟の瓦がかぶる幅の内
def hip(D, lab, r):
    """隅棟を越えた所で列を止める（井内さん 2026-12-24「くだり棟を超えていっていないか」）。
    flow() は隅棟をまたぐ三角形を両方の向きに切るので、そのままだと隅棟の両側で列が重なり、格子のように見えた。
    点ごとに、自分の軒までの距離と、直交する軒までの距離を比べ、直交する軒の方が HIP より近くなった所から先を捨てる"""
    A, B, o, _ = r[0]
    if not len(A): return D, lab
    k = np.repeat(np.arange(len(A)), np.ceil(np.linalg.norm(B - A, axis=1) / .12).astype(int) + 1); p, e = dots(A, B) * [1, .5, 1], o[k]
    u = D[:, 2] * PITCH + PITCH / 2; x = np.where(D[:, 0] == 0, u, D[:, 3]); z = np.where(D[:, 0] == 0, D[:, 3], u); q = np.c_[x, D[:, 4] * .5, z]
    own = np.full(len(D), 1e9); other = np.full(len(D), 1e9)
    for a, s in ((2, 1), (2, -1), (0, 1), (0, -1)):
        m = e[:, 2 - a] * s > .9
        if not m.any(): continue
        d = cKDTree(p[m]).query(q)[0]; mine = (D[:, 0] == a) & (D[:, 1] == s)
        own = np.where(mine, d, own); other = np.where(D[:, 0] != a, np.minimum(other, d), other) # 直交する軒だけと比べる（棟の向こうの軒とは比べない）
    over = own - other > HIP
    first = np.r_[True, lab[1:] != lab[:-1]]; g = np.cumsum(first) - 1
    top = np.maximum.accumulate(D[:, 4] + g * 1e4) - g * 1e4; over |= top - D[:, 4] > .02 # 棟を越えて裏へ下りる所からも先を捨てる（列は軒から棟へ上るだけ）
    if not over.any(): return D, lab
    gone = np.maximum.accumulate(np.where(over, 1, 0) + g * 2) - g * 2 > 0 # その列で、越えた点から先は全部
    keep = ~gone; return D[keep], lab[keep]

def flat_tail(D, lab):
    """1m 以上上ったあと、0.6m 以上平らに進む所から先を捨てる。棟や、上の屋根の下の平らな面に乗り上げた列（応天門の翼廊の取り付きで、梯子のように見えた）。
    tools/check_roofs.mjs の「上ったあと平らに横へ進む列」と同じ見方"""
    if len(D) < 3: return D, lab
    dv = np.diff(D[:, 3]); dh = np.diff(D[:, 4]); same = lab[1:] == lab[:-1]; d = abs(dv); flat = same & (d > 1e-3) & (abs(dh) < .08 * np.maximum(d, 1e-9))
    rows = np.unique(lab[1:][flat])
    if not len(rows): return D, lab
    drop = np.zeros(len(D), bool); st = np.r_[0, np.flatnonzero(~same) + 1]; en = np.r_[st[1:], len(D)]; first = dict(zip(lab[st].tolist(), zip(st.tolist(), en.tolist()))) # 列の点は続いて並んでいる
    for r_ in rows.tolist():
        idx = np.arange(*first[r_]); rise = tail = 0.; t0 = None
        for i in range(len(idx) - 1):
            j, k = idx[i], idx[i + 1]; s_ = abs(D[k, 3] - D[j, 3]); h_ = D[k, 4] - D[j, 4]
            if s_ < 1e-3: continue
            if h_ / s_ > .25: rise += s_; tail = 0.; t0 = None
            elif abs(h_) < .08 * s_ and rise > 1:
                if t0 is None: t0 = i
                tail += s_
                if tail > .6: drop[idx[t0 + 1:]] = True; break
    return D[~drop], lab[~drop]

def rows_for(P, r, col, verge):
    """1つの屋根 → (点, 番号)。verge=妻の瓦の置き場所。そこは向きの違う瓦が載るので、列を通さない"""
    T, ax, sg, ti, ta = flow(P, r); D, lab = cut(P, T, ax, sg); turned = (ti, ta)
    if not len(D): return None, turned
    D, lab = hip(D, lab, r)
    if not len(D): return None, turned
    D, lab = thin(D, lab); D, lab = flat_tail(D, lab); _, lab = np.unique(lab, return_inverse=True); n = np.bincount(lab); a = np.cumsum(n) - n; b = a + n - 1; L = abs(D[b, 3] - D[a, 3]); ok = (L > .25) & (n > 1) & (D[b, 4] - D[a, 4] > .12 * L) # 上らない列は、谷や隅で向きの違う面に横たわった物（梯子のように見えた）なので捨てる
    if len(verge):
        M = (D[a] + D[b]) / 2; u = M[:, 2] * PITCH + PITCH / 2; p = np.where(M[:, :1] == 0, np.c_[u, M[:, 4], M[:, 3]], np.c_[M[:, 3], M[:, 4], u]); t = cKDTree(verge * [1, .6, 1]); ok &= t.query(p * [1, .6, 1])[0] > .40
    m = ok[lab]; _, l2 = np.unique(lab[m], return_inverse=True); return (np.c_[D[m], np.full(m.sum(), col)], l2), turned

def tuck(all_rows, ridges):
    """列の上の端の始末。棟の手前で止まっていたら、棟の真下まで伸ばす。棟が無い所（上の階の壁に当たる屋根）では、終わりの1mで（塀の小さな屋根は別）面の下へ沈め、縁の床から突き出ないようにする。ridges=棟の線の上の点"""
    T = cKDTree(ridges * [1, .5, 1]); n = w = 0
    for j, (D, lab) in enumerate(all_rows):
        e = np.flatnonzero(np.r_[lab[1:] != lab[:-1], True]); u = D[e, 2] * PITCH + PITCH / 2; z = D[e, 0] == 0; p = np.where(z[:, None], np.c_[u, D[e, 4], D[e, 3]], np.c_[D[e, 3], D[e, 4], u]); d, i = T.query(p * [1, .5, 1]); g = ridges[i] - p; up = -D[e, 1]
        s = np.where(z, g[:, 2], g[:, 0]) * up; wall = e[(d > 1.) & (abs(D[e, 3] - D[np.r_[0, e[:-1] + 1], 3]) > 1.6)]; k = (d < .7) & (s > .04) & (s < .6); s, e, up = s[k], e[k], up[k]; dv = D[e, 3] - D[e - 1, 3]; rise = np.clip((D[e, 4] - D[e - 1, 4]) / np.where(abs(dv) < 1e-6, 1, abs(dv)), 0, 1.2); D[e, 3] += up * s; D[e, 4] += rise * s; n += len(e)
        if len(wall): a, b = D[wall - 1], D[wall]; L = abs(b[:, 3] - a[:, 3]); f = np.clip(1 - 1. / np.maximum(L, 1e-6), .3, 1)[:, None]; mid = a + (b - a) * f; D[wall, 4] -= .13; all_rows[j] = np.insert(D, wall, mid, 0), np.insert(lab, wall, lab[wall]); w += len(wall)
    print('丸瓦の列　棟まで伸ばした', n, '　壁ぎわで沈めた', w)

def ground(all_rows, points):
    """屋根の面の高さを答える関数。点の近くを通る列だけを、細かく打ち直して調べる"""
    pts = np.array(points); cell = lambda x, z: np.floor(x / 4).astype(np.int64) * 100003 + np.floor(z / 4).astype(np.int64); want = np.unique(np.concatenate([cell(pts[:, 0] + a, pts[:, 2] + b) for a in (-.6, .6) for b in (-.6, .6)])); got = []
    for D, lab in all_rows:
        u = D[:, 2] * PITCH + PITCH / 2; p = np.where(D[:, :1] == 0, np.c_[u, D[:, 4], D[:, 3]], np.c_[D[:, 3], D[:, 4], u]); s = lab[1:] == lab[:-1]; q = dots(p[:-1][s], p[1:][s], .1); got.append(q[np.isin(cell(q[:, 0], q[:, 2]), want)])
    G = np.concatenate(got); T = cKDTree(G[:, [0, 2]])
    def f(p, h):
        i = [k for k in T.query_ball_point(p[[0, 2]], .32) if -.3 < G[k, 1] - p[1] < h]; return max(G[i, 1]) if i else None
    return f

def write(all_rows, OUT, TILE, color):
    """240mごとに data/r_a_b.gz へ。1本＝向き1・色1・点の数1・何本目2 と、点ごとに位置2・高さ2（差分）"""
    D, lab, base = [], [], 0
    for d, l in all_rows: D.append(d); lab.append(l + base); base += l.max() + 1
    D, lab = np.concatenate(D), np.concatenate(lab); n = np.bincount(lab); a = np.cumsum(n) - n; F = D[a]; u = F[:, 2] * PITCH + PITCH / 2; x = np.where(F[:, 0] == 0, u, F[:, 3]); z = np.where(F[:, 0] == 0, F[:, 3], u); cx, cz = np.floor(x / TILE).astype(int), np.floor(z / TILE).astype(int); U = TILE / 20000; names = []; total = 0
    o = np.lexsort((F[:, 2], np.round(F[:, 3], 1), F[:, 1], F[:, 0], cz, cx)); cuts = np.flatnonzero(np.diff(cx[o]) | np.diff(cz[o])) + 1
    for q in np.split(o, cuts):
        A, B = cx[q[0]], cz[q[0]]; m = n[q]; pt = np.repeat(a[q], m) + np.arange(m.sum()) - np.repeat(np.cumsum(m) - m, m); h = F[q]; mid = np.where(h[:, 0] == 0, (B + .5) * TILE, (A + .5) * TILE); y0 = float(np.floor(D[pt, 4].min())) + 200
        v = np.round((D[pt, 3] - np.repeat(mid, m)) / U).astype(np.int32); y = np.round((D[pt, 4] - y0) / U).astype(np.int32); first = np.cumsum(m) - m; du, dy = np.diff(v, prepend=0), np.diff(y, prepend=0); du[first] = np.diff(v[first], prepend=0); dy[first] = np.diff(y[first], prepend=0) # 1点目は前の列の1点目と、続きは手前の点との差
        kk = np.diff(h[:, 2].astype(np.int32), prepend=0); wide = lambda s: s.astype('<i4').view('u1').reshape(-1, 4).T.tobytes(); raw = np.array([len(q), len(pt)], '<u4').tobytes() + np.array([y0], '<f4').tobytes() + ((h[:, 0] == 2) * 2 + (h[:, 1] > 0)).astype('u1').tobytes() + np.array([color(int(c)) for c in h[:, 5]], 'u1').tobytes() + m.astype('u1').tobytes() + wide(kk) + wide(du) + wide(dy)
        open(f'{OUT}/r_{A}_{B}.gz', 'wb').write(gzip.compress(raw, 7, mtime=0)); names.append(f'{A}_{B}'); total += len(q)
    print('丸瓦の列', total, '本　線分', len(D) - len(n), '　長さ km', round(float(np.hypot(*(D[1:, 3:5] - D[:-1, 3:5])[lab[1:] == lab[:-1]].T).sum() / 1000)))
    return names
