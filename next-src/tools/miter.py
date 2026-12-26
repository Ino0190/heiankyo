"""回廊の角を、斜めに切って継ぐ（井内さん 2026-12-24「回廊の縦と横で交点、角ができる時、直角で交わるわけだから斜めに切って繋ぐべき」）。
今の版は、縦と横の回廊の屋根を角の中心で切りっぱなしにし、その上に小さな宝形の角屋根をかぶせて隠している。
ここでは、角屋根を外し、両方の屋根を角の外の端まで延ばして、角の対角線で切って突き合わせる（外側は隅棟、内側は谷になる）。
屋根の断面は長さ方向に同じなので、端の近くの一切れを外へずらして写せば、延ばした屋根になる。
bake.py から、瓦の屋根の部品（1つの合成メッシュ）ごとに呼ばれる。"""
import numpy as np
from roof import parts

def _clip(P, A, s):
    """三角形を、s(点)>=0 の側だけ残すように切る。A は頂点ごとの値の並び（法線・色）。→ (P, A の並び, もとの三角形の番号)"""
    d = s(P.reshape(-1, 3)).reshape(-1, 3); inside = d >= -1e-6; n = inside.sum(1)
    keepP, keepA, src = [P[n == 3]], [[a[n == 3] for a in A]], [np.flatnonzero(n == 3)]
    for t in np.flatnonzero((n == 1) | (n == 2)):
        poly, vals = [], []
        for i in range(3):
            j = (i + 1) % 3; a, b = d[t, i], d[t, j]
            if a >= -1e-6: poly.append(P[t, i]); vals.append([x[t, i] for x in A])
            if (a >= -1e-6) != (b >= -1e-6):
                w = a / (a - b); poly.append(P[t, i] + (P[t, j] - P[t, i]) * w); vals.append([x[t, i] + (x[t, j] - x[t, i]) * w for x in A])
        for k in range(1, len(poly) - 1):
            keepP.append(np.array([[poly[0], poly[k], poly[k + 1]]])); keepA.append([np.array([[vals[0][q], vals[k][q], vals[k + 1][q]]]) for q in range(len(A))]); src.append(np.array([t]))
    P2 = np.concatenate(keepP); A2 = [np.concatenate([g[q] for g in keepA]) for q in range(len(A))]; return P2, A2, np.concatenate(src)

def _once(P, A, why=None):
    """P: 瓦の屋根の三角形 (t,3,3) m、A: 頂点ごとの値の並び [(t,3,k), ...] → (P, A, 三角形ごとのもとの番号, 角の一覧 [中心, 外の隅の向き, 幅])
    縦と横の回廊の屋根は、角でつながって1つの部品になっていることがある。なので部品ではなく、角屋根の位置と、まわりの三角形の向きで分ける"""
    if len(P) < 20: return P, A, np.arange(len(P)), [], False
    _, lab = parts(P); v = P.reshape(-1, 3); L = np.repeat(lab, 3); m = lab.max() + 1
    lo = np.full((m, 3), 1e9); hi = np.full((m, 3), -1e9); np.minimum.at(lo, L, v); np.maximum.at(hi, L, v); cnt = np.bincount(lab, minlength=m); d = hi - lo
    caps = np.flatnonzero((d[:, 0] > 3) & (d[:, 0] < 7) & (abs(d[:, 0] - d[:, 2]) < .4) & (cnt <= 200))
    n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); n /= np.linalg.norm(n, axis=1)[:, None] + 1e-12; ctr = P.mean(1); bl, bh = P.min(1), P.max(1) # 回廊の三角形は長い（1枚が回廊の端から端まで）ので、重なりは外接箱で見る
    gone = np.zeros(len(P), bool); add = []; corners = []; tees = []
    def surf(x, z, mask): # 点の真上の、屋根の面のいちばん高い所（長い三角形は端の高さが違うので、頂点の高さでなく、その点で測る）
        k = np.flatnonzero(mask & (bl[:, 0] <= x) & (bh[:, 0] >= x) & (bl[:, 2] <= z) & (bh[:, 2] >= z) & (n[:, 1] > .3)); best = None
        for t in P[k]:
            a_, M_ = t[0][[0, 2]], np.array([t[1][[0, 2]] - t[0][[0, 2]], t[2][[0, 2]] - t[0][[0, 2]]]).T
            if abs(np.linalg.det(M_)) < 1e-9: continue
            w_ = np.linalg.solve(M_, np.array([x, z]) - a_)
            if w_.min() >= -1e-4 and w_.sum() <= 1 + 1e-4: y_ = t[0][1] + w_[0] * (t[1][1] - t[0][1]) + w_[1] * (t[2][1] - t[0][1]); best = y_ if best is None else max(best, y_)
        return best
    for c in caps:
        cx, cz = (lo[c, [0, 2]] + hi[c, [0, 2]]) / 2; rx, rz = ctr[:, 0] - cx, ctr[:, 2] - cz; other = lab != c
        has, top, ridge, own = {}, {}, {}, {}
        for ax, sg in ((0, 1), (0, -1), (2, 1), (2, -1)):
            pa, pp = (0, 2) if ax == 0 else (2, 0); c0, c1 = (cx, cz) if ax == 0 else (cz, cx)
            a0, a1 = (c0 + 3, c0 + 7) if sg > 0 else (c0 - 7, c0 - 3)
            b = other & (bl[:, pa] < a1) & (bh[:, pa] > a0) & (abs(ctr[:, pp] - c1) < 2.5) & (abs(n[:, 1]) > .3)
            if b.sum() > 3:
                has[(ax, sg)] = np.ptp(P[b][..., pp].ravel()); top[(ax, sg)] = P[b][..., 1].max(); own[(ax, sg)] = set(np.unique(lab[b]).tolist())
                q = P[b].reshape(-1, 3); hi_ = q[q[:, 1] > top[(ax, sg)] - .05]; ridge[(ax, sg)] = abs(hi_[:, pp].mean() - c1) # 棟の線が角の中心からどれだけずれているか
        xs = [k for k in has if k[0] == 0]; zs = [k for k in has if k[0] == 2]
        ht = {k: surf(*((cx + 5 * k[1], cz) if k[0] == 0 else (cx, cz + 5 * k[1])), other) for k in has} # 角の中心から5mの所の棟の高さ
        if sorted(map(len, (xs, zs))) == [1, 2] and None not in ht.values() and max(ht.values()) - min(ht.values()) < .15:
            # T字：通っている回廊に、枝の回廊がつき当たる。枝はもう通っている回廊の棟の線まで来ているので、角屋根を外すだけで、2つの屋根の面の交わりが谷になる
            W = max(has.values()); bb = other & (abs(ctr[:, 0] - cx) < W / 2 + 3) & (abs(ctr[:, 2] - cz) < W / 2 + 3); ylo_ = float(P[bb][..., 1].min()) if bb.any() else -1e9
            inside = (abs(P[..., [0, 2]] - [cx, cz]) < W / 2 - .2).all(-1).all(1)
            gone |= other & inside & (abs(n[:, 1]) < .3) & (P[..., 1].min(1) > ylo_ + .3) # 通っている回廊の、角で終わっていた妻の板（屋根の中に立つ）
            gone[lab == c] = True; tees.append((cx, cz)); corners.append((np.array([cx, cz]), np.zeros(2), W, ylo_)); break # T字は外の隅が無いので、向きは 0
        if len(xs) != 1 or len(zs) != 1:
            if why is not None: why.append((cx, cz, '向き ' + str(sorted(has)), {k: round(float(v), 2) for k, v in top.items()}))
            continue # L の角だけ（T字・十字・つながっていない角は今のまま）
        dx, dz = xs[0][1], zs[0][1]; W = max(has[xs[0]], has[zs[0]]); L0 = W / 2 + .5; R = W / 2 + L0 + .6
        mine = np.isin(lab, list(own[xs[0]] | own[zs[0]])) # 2つの回廊の屋根の部品だけ（隣の建物の屋根は触らない）
        near = other & mine & ~gone & (bl[:, 0] < cx + R) & (bh[:, 0] > cx - R) & (bl[:, 2] < cz + R) & (bh[:, 2] > cz - R); idx = np.flatnonzero(near)
        if not len(idx): continue
        # 角の近くの三角形を、どちらの回廊の物か分ける。横（x）の回廊の屋根は z の向きに傾き、縦（z）の回廊は x の向きに傾く。外れの帯にある物は位置で決める
        nx, nz = abs(n[idx, 0]), abs(n[idx, 2]); bx = abs(rz[idx]) < W / 2 + .6; bz = abs(rx[idx]) < W / 2 + .6
        isx = np.where(bx & ~bz, True, np.where(bz & ~bx, False, nz >= nx))
        end = (abs(n[idx, 1]) < .3) & (np.where(isx, abs(rx[idx]), abs(rz[idx])) < .08) # 角の中心で切りっぱなしの切り口
        if abs(top[xs[0]] - top[zs[0]]) > .15:
            if why is not None: why.append((cx, cz, '高さ', {k: round(float(v), 2) for k, v in top.items()}))
            continue
        def past(ax, sg): # 角の向こうへ、同じ向きの屋根が少しでも突き出ているか（T字や、妻を出して通り抜ける回廊）
            pa, pp = (0, 2) if ax == 0 else (2, 0); c0, c1 = (cx, cz) if ax == 0 else (cz, cx); a0, a1 = (c0 - 3.2, c0 - .9) if sg > 0 else (c0 + .9, c0 + 3.2)
            same = abs(n[:, pp]) > abs(n[:, pa]) # その回廊の屋根の傾き
            h = top[(ax, -sg)] if (ax, -sg) in top else top[(ax, sg)] # 同じ高さの屋根だけ（隣の建物の屋根は数えない）
            return (other & same & (bl[:, pa] < a1) & (bh[:, pa] > a0) & (abs(ctr[:, pp] - c1) < 2.5) & (abs(n[:, 1]) > .3) & (abs(bh[:, 1] - top[(ax, sg)]) < .3)).sum() > 0
        if ridge[xs[0]] > .4 or ridge[zs[0]] > .4:
            if why is not None: why.append((cx, cz, '棟のずれ', {k: round(float(v), 2) for k, v in ridge.items()}))
            continue # 棟が角の中心を通っていない（ずれて取り付く角）は今のまま
        if past(0, xs[0][1]) or past(2, zs[0][1]):
            if why is not None: why.append((cx, cz, '通り抜け', {k: round(float(v), 2) for k, v in top.items()}))
            continue # 高さの違う回廊どうし（片方が門や楼へ上る所）は斜めに継げないので、今のまま
        ylo_ = float(P[idx][..., 1].min()); inside = (abs(P[..., [0, 2]] - [cx, cz]) < W / 2 - .2).all(-1).all(1)
        gone |= other & inside & (abs(n[:, 1]) < .3) & (P[..., 1].min(1) > ylo_ + .3) # 角の四角の中に立つ縦の板（回廊の屋根が終わっていた所の妻の板。別の部品なので、上の仕分けに入らない）
        gone[c == lab] = True; gone[idx] = True; corners.append((np.array([cx, cz]), np.array([-dx, -dz]), W, float(P[idx][..., 1].min())))
        for arm, ax, sg in ((isx, 0, dx), (~isx, 2, dz)):
            k = idx[arm & ~end & ~((abs(ctr[idx][:, [0, 2]] - [cx, cz]) < W / 2 - .2).all(1) & (abs(n[idx, 1]) < .3))]; c0 = cx if ax == 0 else cz # 角の四角の中に立つ縦の面（妻の板）は写さない。軒の板は四角の縁にある
            sl = k[abs(n[k, 1]) > .3] # 屋根の面だけで見る（軒の縦の板は、角の外の端まで通っていることがある）
            e0 = float(((P[sl][..., ax] - c0) * sg).min()) if len(sl) else 0. # 回廊の屋根の面が実際に終わっている所（角の中心より手前で終わることも、妻を出して角の外の端まで通っていることもある）
            s = e0 + W / 2 + .5; through = s < .3 # 角の外の端まで足りない長さ。もう端まで通っていれば延ばさず、斜めに切るだけ
            k = k[~((abs(n[k, 1]) < .3) & (abs(n[k, ax]) > .9) & (abs((ctr[k, ax] - c0) * sg - e0) < .1))] # 屋根が終わっていた所の縦の切り口（延ばすと屋根の中に残る）
            L0 = max(W / 2 + .5, e0 + s) # ここより遠い側はそのまま（角の四角の外なので、斜めに切らなくてよい）
            # 長い三角形を、角の端から L0 の所で2つに切る。近い側は斜めに切る。屋根が終わっている所から s の幅の一切れを、外へ s ずらして写す＝角の外の端まで延ばす（重ならない）
            far_ = _clip(P[k], [x[k] for x in A], lambda q: (q[:, ax] - c0) * sg - L0); add.append(far_ + (k,))
            nP, nA, ns = _clip(P[k], [x[k] for x in A], lambda q: L0 - (q[:, ax] - c0) * sg)
            if through: QQ, AA, SS = nP, nA, k[ns]
            else:
                cP, cA, cs_ = _clip(nP, nA, lambda q: e0 + s - (q[:, ax] - c0) * sg); sh = cP.copy(); sh[..., ax] -= sg * (s - .02) # 2cm 重ねて、継ぎ目の細いすき間をふさぐ
                QQ = np.concatenate([nP, sh]); AA = [np.concatenate([nA[q], cA[q]]) for q in range(len(A))]; SS = np.r_[k[ns], k[ns][cs_]]
            f = (lambda p, dx=dx, dz=dz: dx * (p[:, 0] - cx) - dz * (p[:, 2] - cz)) if ax == 0 else (lambda p, dx=dx, dz=dz: dz * (p[:, 2] - cz) - dx * (p[:, 0] - cx))
            add.append(_clip(QQ, AA, f) + (SS,))
        break # 角を1つ継いだら、作り直した屋根で次の角を調べる（2つの角が同じ長い三角形を分けあっていることがある）
    if not corners and not tees: return P, A, np.arange(len(P)), [], False
    keep = ~gone; outP, outA, outS = [P[keep]], [[a[keep] for a in A]], [np.flatnonzero(keep)]
    for p2, a2, s2, SS in add: outP.append(p2); outA.append(a2); outS.append(SS[s2])
    P2 = np.concatenate(outP); A2 = [np.concatenate([g[q] for g in outA]) for q in range(len(A))]; return P2, A2, np.concatenate(outS), corners, True

def miter(P, A, why=None):
    """P: 瓦の屋根の三角形 (t,3,3) m、A: 頂点ごとの値の並び → (P, A, 三角形ごとのもとの番号, 角の一覧 [中心, 外の隅の向き, 幅, 軒の高さ])。
    角を1つずつ継ぎ、そのたびに作り直した屋根で次の角を調べる"""
    src = np.arange(len(P)); out = []
    while True:
        P, A, s, cs, did = _once(P, A)
        if not did: break
        src = src[s]; out += cs
    if why is not None: _once(P, A, why)
    return P, A, src, out

def hip_line(P, corner, step=.25):
    """角の中心から外の隅へ向かう隅棟の下端の線（屋根の面の高さをたどる）"""
    (c, o, W, _) = corner; o = o / np.linalg.norm(o); n = int((W / 2 + .9) * 1.4142 / step) + 1; pts = []
    up = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])[:, 1] > 0
    T = P[up]; ctr = T[:, :, [0, 2]].mean(1); near = np.linalg.norm(ctr - c, axis=1) < W + 3; T = T[near]
    for i in range(n):
        q = c + o * step * i; best = None
        for t in T: # 縦に下ろした線と三角形の交わり
            a, b, e = t[0][[0, 2]], t[1][[0, 2]], t[2][[0, 2]]; M = np.array([b - a, e - a]).T
            if abs(np.linalg.det(M)) < 1e-9: continue
            w = np.linalg.solve(M, q - a)
            if w[0] >= -1e-4 and w[1] >= -1e-4 and w.sum() <= 1 + 1e-4: y = t[0][1] + w[0] * (t[1][1] - t[0][1]) + w[1] * (t[2][1] - t[0][1]); best = y if best is None else max(best, y)
        if best is None: break
        pts.append([q[0], best, q[1]])
    return np.array(pts) if len(pts) > 2 else None

OUT = 2.2 # 妻の板が突き出している長さ(m)。これより先は、角の延長線の上にある別の建物（限りを付けずにいて、五重塔の相輪・翼廊の柱・町の家の壁まで消していた。井内さん 2026-12-26）
def beyond(P, corners):
    """斜めに継いだ角の外へ突き出た物（通り抜けていた回廊の妻の板・破風など、瓦でない部品）→ 外す三角形の印。
    角の外の隅の側で、回廊の外の軒より外にあり、軒より上にある物だけ"""
    out = np.zeros(len(P), bool)
    for c, o, W, ylo in corners:
        for ax in (0, 2):
            pa, pp = (0, 2) if ax == 0 else (2, 0); sg = o[0] if ax == 0 else o[1] # 外の隅の向き
            u = (P[..., pa] - c[0 if ax == 0 else 1]) * sg; w = abs(P[..., pp] - c[1 if ax == 0 else 0])
            out |= ((u > W / 2 - .2) & (u < W / 2 + OUT) & (w < W / 2 + .6) & (P[..., 1] > ylo - .3) & (P[..., 1] < ylo + 5)).all(1)
        # 角の四角の中で、軒より上にある物＝回廊の屋根が終わっていた所の妻の壁と破風（屋根を延ばしたので、谷の側で屋根を突き抜ける）
        out |= ((abs(P[..., [0, 2]] - c) < W / 2 + .6).all(-1) & (P[..., 1] > ylo + .4)).all(1)
        out |= (abs(P.mean(1)[:, [0, 2]] - c) < W / 2 - .15).all(1) & (P[..., 1].min(1) > ylo + .3) # 軒のすぐ内側に残った、終わっていた降り棟の端の飾り（軒の茅負は四角の縁にあるので残る）
    return out
