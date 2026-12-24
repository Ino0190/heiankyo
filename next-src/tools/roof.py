"""瓦屋根の仕上げ。屋根の面と棟の「場所・長さ・太さ・高さ」は今の版のまま使い、瓦の納まりだけを細かくする。
  軒先 … 軒丸瓦（丸い端）と軒平瓦（間の平たい端）を 30cm おきに並べる
  妻側 … 屋根の流れと直角に、外を向く掛瓦を並べる
  棟　 … かまぼこ形の棒を、熨斗瓦を積んで丸瓦を伏せた形に置き換える。端は、棟の傾きに直角に切る
鬼瓦と鴟尾は ornaments.py、丸瓦の列は rows.py。bake.py から呼ばれる。"""
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from ornaments import sort_out
PITCH = .30          # 瓦の列の間隔(m)。src/materials.js の瓦の模様と同じ値
RIDGE = {0x535857, 0x3f674f} # 棟・鬼瓦・鴟尾に使われている色（灰・緑釉）
ROUND, FLAT, VERGE, END = 0, 1, 2, 3 # 部品の番号。src/eaves.js の KINDS と同じ順

def weld(P):
    _, inv = np.unique(np.round(P.reshape(-1, 3) * 200).astype(np.int64), axis=0, return_inverse=True); return inv.reshape(-1, 3)
def parts(P):
    f = weld(P); n = f.max() + 1; g = coo_matrix((np.ones(len(f) * 2), (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])), shape=(n, n)); m, l = connected_components(g, directed=False); return m, l[f[:, 0]]

def outline(P):
    """屋根の上面の輪郭線を、軒と妻に分ける → (点a, 点b, 外向き, 外への傾き) を3組。3つめは反り上がった隅の先で、板の色を決めるときだけ使う"""
    f = weld(P); n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); L = np.linalg.norm(n, axis=1); n = n / (L[:, None] + 1e-12); top = (n[:, 1] > .35) & (L > 1e-7); T = np.flatnonzero(top)
    if not len(T): return None
    a = np.concatenate([f[T][:, [0, 1]], f[T][:, [1, 2]], f[T][:, [2, 0]]]); tri = np.tile(T, 3); k = np.repeat([0, 1, 2], len(T)); key = np.sort(a, 1); key = key[:, 0].astype(np.int64) * (f.max() + 1) + key[:, 1]
    u, inv, cnt = np.unique(key, return_inverse=True, return_counts=True); one = cnt[inv] == 1; tri, k = tri[one], k[one] # 上面どうしが接していない辺＝輪郭
    A, B = P[tri, k], P[tri, (k + 1) % 3]; d = B - A; ln = np.linalg.norm(d, axis=1); ok = ln > .01; A, B, tri, d = A[ok], B[ok], tri[ok], d[ok]; o = np.c_[-d[:, 2], np.zeros(len(d)), d[:, 0]]; o /= np.linalg.norm(o, axis=1, keepdims=True) + 1e-12
    o *= np.sign(((A + B) / 2 - P[tri].mean(1))[:, [0, 2]][:, None, :] @ o[:, [0, 2]][:, :, None])[:, 0]; fall = (o * n[tri]).sum(1) / n[tri][:, 1]; climb = abs(d[:, 1]) / (np.hypot(d[:, 0], d[:, 2]) + 1e-9) # 外へどれだけ下がるか／辺そのものの傾き
    slope = np.hypot(n[tri][:, 0], n[tri][:, 2]) / n[tri][:, 1]; eave = (fall > .05) & (fall > .15 * climb); verge = ~eave & (abs(fall) < .35 * slope) & (climb > .15) # 隅の反り上がりは辺が傾くが、外へ下がるので軒
    return [(A[m], B[m], o[m], np.arctan(fall[m])) for m in (eave, verge, ~eave & ~verge & (slope > .03) & (fall > -.6 * slope))]

def lean(A, B, o, j): d = (B - A)[j]; e = d[:, 0] * o[j][:, 2] - d[:, 2] * o[j][:, 0]; return np.arctan(d[:, 1] / np.where(abs(e) < 1e-6, 1e-6, e)) # 辺にそう傾き
def along(A, B, step, off):
    """世界の座標の目盛り（step おき）が辺を横切る点。目盛りを都全体で共通にするので、模様の列と必ずそろう"""
    ax = np.where(abs(B[:, 0] - A[:, 0]) > abs(B[:, 2] - A[:, 2]), 0, 2); i = np.arange(len(A)); a, b = A[i, ax], B[i, ax]; lo, hi = np.minimum(a, b), np.maximum(a, b); k0 = np.ceil((lo - off) / step).astype(int); n = np.maximum(0, np.floor((hi - off) / step).astype(int) - k0 + 1)
    j = np.repeat(i, n); k = np.concatenate([np.arange(c) for c in n]) + k0[j] if n.sum() else np.zeros(0, int); t = ((k * step + off) - a[j]) / np.where(abs(b[j] - a[j]) < 1e-9, 1, b[j] - a[j]); return A[j] + (B[j] - A[j]) * t[:, None], j
def once(p, o): # 同じ場所に重ねない
    _, i = np.unique(np.c_[np.round(p / [.14, .30, .14]).astype(int), np.round(o[:, [0, 2]]).astype(int)], axis=0, return_index=True); return i

def dots(a, b, step=.12): # 辺の上に step おきの点を打つ
    n = np.ceil(np.linalg.norm(b - a, axis=1) / step).astype(int) + 1; k = np.repeat(np.arange(len(a)), n); t = (np.arange(n.sum()) - np.repeat(np.cumsum(n) - n, n)) / np.repeat(np.maximum(n - 1, 1), n); return a[k] + (b - a)[k] * t[:, None]

def rims(P, r):
    """縦の面のうち、軒と妻のすぐ下の板（茅負）の印"""
    up = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); side = abs(up[:, 1]) < .35 * (np.linalg.norm(up, axis=1) + 1e-12); out = np.zeros(len(P), bool); e = [dots(a, b) for a, b, _, _ in r] if r else []
    if not e or not sum(map(len, e)) or not side.any(): return side, out
    i = np.flatnonzero(side); t = np.take_along_axis(P[i], np.argsort(-P[i, :, 1], 1)[:, :2, None], 1).mean(1); flat = np.array([1, .2, 1]); out[i] = cKDTree(np.concatenate(e) * flat).query(t * flat)[0] < .14; return side, out # 厚み 40cm ほどの板なので、上下は甘く見る

def tiles_for(r, col):
    """outline() の結果 → 瓦の置き場所 [x,y,z,向き,前後の傾き,左右の傾き,番号,色]"""
    out = []
    if r is None: return out
    def put(p, o, tilt, roll, kind): out.append(np.c_[p, np.arctan2(o[:, 0], o[:, 2]), tilt, roll, np.full(len(p), kind), np.full(len(p), col)])
    A, B, o, s = r[0]
    if len(A):
        for off, kind, up in ((PITCH / 2, ROUND, .035), (0., FLAT, .0)):
            p, j = along(A, B, PITCH, off)
            if len(p): q = o[j]; i = once(p, q); put(p[i] + q[i] * .03 + [0, up, 0], q[i], s[j][i], lean(A, B, o, j)[i], kind)
    A, B, o, s = r[1]
    if len(A):
        p, j = along(A, B, PITCH * .87, 0.); q = o[j]
        if len(p):
            i = once(p, q); p, q = p[i], q[i]; t = cKDTree(p); pr = t.query_ball_point(p + q * .15, .42); keep = np.array([not any((q[a] * q[b]).sum() < -.7 for b in bs) for a, bs in enumerate(pr)]) # 隣の屋根と続いている妻には葺かない
            if keep.any(): w = lean(A, B, o, j)[i][keep]; q = q[keep]; put(p[keep] + q * .05 + [0, .05, 0], q, w * 0, w, VERGE)
    return out

def section(P, ax, s):
    """棒を、長さ方向の位置 s で輪切り → (横の真ん中, 横幅, 下端, 上端)"""
    e = np.concatenate([P[:, [0, 1]], P[:, [1, 2]], P[:, [2, 0]]]); a, b = e[:, 0], e[:, 1]; sa, sb = a[:, [0, 2]] @ ax - s, b[:, [0, 2]] @ ax - s; m = (sa * sb <= 0) & (abs(sa - sb) > 1e-9)
    if m.sum() < 3: return None
    t = sa[m] / (sa[m] - sb[m]); q = a[m] + (b[m] - a[m]) * t[:, None]; l = q[:, [0, 2]] @ np.array([-ax[1], ax[0]]); return (l.min() + l.max()) / 2, l.max() - l.min(), q[:, 1].min(), q[:, 1].max()

def ridges(P):
    """棟の色の部品を調べる → (残す三角形の印, 棟の一覧 [下端の線, 高さ, 幅], 鬼瓦と鴟尾の一覧)"""
    m, lab = parts(P); keep = np.ones(len(P), bool); bars, found = [], []
    order = np.argsort(lab, kind='stable'); cut = np.r_[0, np.flatnonzero(np.diff(lab[order])) + 1, len(P)]
    for a in range(m):
        idx = order[cut[a]:cut[a + 1]]; Q = P[idx]; v = Q.reshape(-1, 3); lo, hi = v.min(0), v.max(0); d = hi - lo
        k = sort_out(Q)
        if k: keep[idx] = False; found.append(k); continue
        if max(d[0], d[2]) < .45: continue
        h = v[:, [0, 2]] - v[:, [0, 2]].mean(0); w, e = np.linalg.eigh(h.T @ h); ax = e[:, 1]; s = v[:, [0, 2]] @ ax; s0, s1 = s.min(), s.max(); L = s1 - s0; K = max(3, int(np.ceil(L / .9)) + 1); rise = max(0, d[1] - .4) / L; cutoff = min(L * .22, .03 + .5 * rise); T = np.linspace(s0 + cutoff, s1 - cutoff, K); sec = [section(Q, ax, x) for x in T] # 棒の両端は斜めに切れているので、少し内側で測る
        if any(x is None for x in sec): continue
        C = np.array(sec); wid, hgt = np.median(C[:, 1]), np.median(C[:, 3] - C[:, 2])
        if L < 1.3 * wid or not .2 < wid < 1.3: continue
        if hgt < .22: keep[idx] = False if wid > .3 and L > 2 else True; continue # 妻に沿う平たい帯。掛瓦に替わるので外す
        if hgt > 1.6 or hgt > .9 * L: continue
        keep[idx] = False; lat = np.array([-ax[1], ax[0]]); S = np.r_[s0, T, s1]; low = np.r_[C[0, 2] - (C[1, 2] - C[0, 2]) / (T[1] - T[0]) * cutoff, C[:, 2], C[-1, 2] + (C[-1, 2] - C[-2, 2]) / (T[-1] - T[-2]) * cutoff]; mid = np.c_[S[:, None] * ax + np.r_[C[0, 0], C[:, 0], C[-1, 0]][:, None] * lat, low][:, [0, 2, 1]]
        for e, i, z in ((0, 1, 1), (-1, -2, -1)): # 坂の下の端は、棒の斜めの切り口に合わせて引っこめる（前に鬼瓦が付く）
            t = mid[i] - mid[e]; g = t[1] / (np.hypot(t[0], t[2]) + 1e-9)
            if g > .15: c = min(hgt * g * .8, .7 * abs(S[i] - S[e]) + .3); mid[e] += np.array([ax[0], g, ax[1]]) * [z, 1, z] * c; S[e] += z * c
        o = np.argsort(S); S, mid = S[o], mid[o]
        if L < 1.2: k = np.polyfit(S, mid[:, 1], 1); mid = np.stack([mid[0], mid[-1]]); mid[:, 1] = np.polyval(k, S[[0, -1]]) # 短い棟はまっすぐ
        bars.append([mid, hgt, np.clip(wid, .34, .8)])
    return keep, bars, found

def unbend(bars):
    """隅棟の先の短い棟（稚児棟）は、隅棟とまっすぐ続くはず。今の版では向きがずれている所があるので、付け根を中心に回してそろえる"""
    if len(bars) < 2: return
    low = [(m, *((0, 1) if m[0, 1] < m[-1, 1] else (-1, -2))) for m, *_ in bars]; T = cKDTree([m[i] for m, i, _ in low]); L = [np.linalg.norm(m[-1] - m[0]) for m, *_ in bars]
    for b, (m, *_) in enumerate(bars):
        if L[b] > 2.2: continue
        for e, o in ((0, -1), (-1, 0)):
            near = [a for a in T.query_ball_point(m[e], .8) if L[a] > 1.2 * L[b] and abs(low[a][0][-1, 1] - low[a][0][0, 1]) > .15]
            if not near: continue
            a = min(near, key=lambda k: np.linalg.norm(T.data[k] - m[e])); q, i, j = low[a]; u, v = (q[i] - q[j])[[0, 2]], (m[o] - m[e])[[0, 2]]; u, v = u / np.linalg.norm(u), v / np.linalg.norm(v); c, s = u @ v, v[0] * u[1] - v[1] * u[0]
            if .2 < c < .995: d = m - m[e]; m[:, 0], m[:, 2] = m[e, 0] + d[:, 0] * c - d[:, 2] * s, m[e, 2] + d[:, 0] * s + d[:, 2] * c
            if c > .2: break

def ends(bar):
    """棟の両端 → [端の点, 外への向き]"""
    m = bar[0]; return [(m[i], (m[i] - m[j]) / np.linalg.norm(m[i] - m[j])) for i, j in ((0, 1), (-1, -2))]
def shorten(m, e, d):
    """端 e を d だけ縮める（短くしすぎない）"""
    j = 1 if e == 0 else -2; v = m[j] - m[e]; L = np.linalg.norm(v); m[e] += v / L * min(d, L * .8)

def caps(tips):
    """鬼瓦も鴟尾も無い棟の端 → 丸瓦の瓦当の置き場所"""
    T = np.array(tips); t = T[:, 3:6]; p = T[:, :3] + t * .04 + ([0, 1, 0] - t * t[:, 1:2]) * (T[:, 6:7] - .10); return np.c_[p, np.arctan2(t[:, 0], t[:, 2]), np.arctan2(-t[:, 1], np.hypot(t[:, 0], t[:, 2])), np.zeros(len(T)), np.full(len(T), END)]

def straight(mid, tol=.015):
    """まっすぐな所の途中の点を省く"""
    if len(mid) < 3: return mid
    a, b = mid[0], mid[-1]; u = (b - a) / (np.linalg.norm(b - a) + 1e-9); d = np.linalg.norm(mid - a - ((mid - a) @ u)[:, None] * u, axis=1); i = int(d.argmax())
    return np.stack([a, b]) if d[i] < tol else np.concatenate([straight(mid[:i + 1], tol)[:-1], straight(mid[i:], tol)])

def ridge(mid, h, w, lat, lod):
    """熨斗瓦を積み、いちばん上に丸瓦を伏せた棟。mid=下端の線、h=高さ"""
    mid = straight(mid, .015 if lod == 0 else .05); r = min(.115, w * .28); body = max(.10, h - r * 1.1); n = max(2, min(9, int(round(body / .075)))); prof = []
    if lod == 2: prof = [(w / 2, 0), (w / 2 * .8, h * .85), (0, h)]
    else:
        for i in range(n): # 1段ごとに少し引っこむ。段の境目が影になる
            x = w / 2 * (1 - .22 * i / max(1, n - 1)); y0, y1 = body * i / n, body * (i + 1) / n
            prof += [(x, y0), (x, y0 + (y1 - y0) * .62), (x - .045, y0 + (y1 - y0) * .66), (x - .045, y1)] if lod == 0 else [(x, y0), (x, y1)]
        prof += [(r * 1.35, body)] + [(r * np.cos(t), body + r * 1.1 * np.sin(t)) for t in np.linspace(0, np.pi / 2, 3)]
    dark = np.ones(len(prof)); dark[:n * 4 if lod == 0 else 0] = np.tile([1, .7, .45, .45], n) if lod == 0 else 1 # 段のすき間は暗い
    dark = np.r_[dark, dark[::-1][1:]] if lod == 0 else np.ones(2 * len(prof) - 1); prof = np.array(prof); prof = np.r_[prof, (prof * [-1, 1])[::-1]]; L3 = np.array([lat[0], 0, lat[1]]); out = []; sh = []
    t = np.diff(mid, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9; t = np.r_[t[:1], t[:-1] + t[1:], t[-1:]]; t /= np.linalg.norm(t, axis=1, keepdims=True); Up = [0, 1, 0] - t * t[:, 1:2] # 断面は、棟の傾きに直角に立てる
    put = lambda p, pr, up: p + pr[:, :1] * L3 + pr[:, 1:] * up
    def tube(a, b, pr0, pr1, u0, u1):
        A, B = put(a, pr0, u0), put(b, pr1, u1); return np.concatenate([np.stack([A[:-1], B[:-1], B[1:]], 1), np.stack([A[:-1], B[1:], A[1:]], 1)])
    for i in range(len(mid) - 1): out.append(tube(mid[i], mid[i + 1], prof, prof, Up[i], Up[i + 1])); sh.append(np.tile(dark, 2))
    for e, z in ((0, 1), (-1, -1)): A = put(mid[e], prof, Up[e]); c = np.repeat((mid[e] + [0, body * .5, 0])[None], len(A) - 1, 0); out.append(np.stack([c, A[:-1], A[1:]], 1) if z > 0 else np.stack([c, A[1:], A[:-1]], 1))
    if lod == 0: # 伏せた丸瓦の継ぎ目：36cm ごとに、手前が少し太い
        T = np.r_[0, np.cumsum(np.linalg.norm(np.diff(mid, axis=0), axis=1))]; m = max(1, int(round(T[-1] / .36))); at = lambda t, X=mid: np.array([np.interp(t, T, X[:, k]) for k in range(3)]); th = np.linspace(0, np.pi, 6); arc = lambda q: np.c_[q * np.cos(th), body + q * 1.12 * np.sin(th)]
        for j in range(m): s0, s1 = T[-1] * j / m, T[-1] * (j + 1) / m; out.append(tube(at(s0), at(s1), arc(r * 1.22), arc(r * 1.05), at(s0, Up), at(s1, Up))); A, B = (put(at(s0), arc(q), at(s0, Up)) for q in (r, r * 1.22)); out.append(np.concatenate([np.stack([A[:-1], B[:-1], B[1:]], 1), np.stack([A[:-1], B[1:], A[1:]], 1)]))
    out = np.concatenate(out); sh = np.concatenate(sh); return out, np.r_[sh, np.ones(len(out) - len(sh))]
