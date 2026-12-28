"""空の旅のカメラの道筋を引く。使い方: python3 tools/plan_tabi.py <data> tools/tabi_moto.json.gz（今の版から tools/export_tabi.mjs で書き出した元の動き。説明の文を使う）  → data/tabi.json.gz
行き先・回る半径・高さ・見る所・説明は、今の版の「都をめぐる」のまま。変えるのは、名所と名所のつなぎ方だけ：
  名所のまわりの円と、次の名所の円を、両方に接する直線でつなぐ。だから、進入路の延長でそのまま旋回に入り、逆へ回り返すことが無い（井内さん 2026-12-26）
  回る向き（右・左）は、旋回の長さがちょうどよく、門や御殿を正面（南）から見られる組み合わせを、一周ぶんまとめて選ぶ
  通り道の下の屋根より低くならないように、高さを持ち上げる。最後に、場所・速さ・向きをなめらかにならす"""
import sys, json, gzip, math, os, functools
import numpy as np
OUT, MOTO = sys.argv[1], sys.argv[2]
STEP = .1 # 1コマの秒
TAU = 2 * math.pi
wrap = lambda a: (a + math.pi) % TAU - math.pi
# ---- 地面と屋根の高さ
h = np.frombuffer(gzip.open(f'{OUT}/terrain.gz').read(), 'u1'); n = 401 * 601; H = (np.cumsum((h[:n].astype('i4') | (h[n:2 * n].astype('i4') << 8)).reshape(601, 401), 1) + 32768 & 65535) - 32768; H = H / 20
def Y(x, z):
    gx = min(max((x + 10000) / 50, 0), 399.99); gz = min(max((z + 15000) / 50, 0), 599.99); c, r = int(gx), int(gz); u, v = gx - c, gz - r; a, b, d, e = H[r, c], H[r, c + 1], H[r + 1, c], H[r + 1, c + 1]
    return a + (b - a) * u + (d - a) * v if u + v <= 1 else e + (d - e) * (1 - u) + (b - e) * (1 - v)
TI = json.load(open(f'{OUT}/tiles.json')); maps = {}
def roof(x, z, r=0): # まわり r m の、いちばん高い屋根
    best = -1e9
    for X in ([x] if not r else (x - r, x - r / 2, x, x + r / 2, x + r)):
        for Z in ([z] if not r else (z - r, z - r / 2, z, z + r / 2, z + r)):
            a, b = math.floor(X / 240), math.floor(Z / 240); f = f'{OUT}/y_{a}_{b}.gz'
            if (a, b) not in maps:
                m = None
                if os.path.exists(f): q = np.frombuffer(gzip.open(f).read(), 'u1'); k = 480 * 480 * 2; m = (np.cumsum((q[:k].astype('i4') | (q[k:2 * k].astype('i4') << 8)).reshape(960, 480), 1) & 65535)[:480], TI[f'0_{a}_{b}'][4] - 50
                maps[a, b] = m
            m = maps[a, b]
            if m is not None:
                v = m[0][int((Z - b * 240) * 2), int((X - a * 240) * 2)]
                if v: best = max(best, m[1] + v / 10)
    return best
# ---- 名所 [名, 中心x, z, 回る半径, 見る所からの高さ, 見る所の高さ, 南から見るか]。数は今の版の HEIAN_DRONE_ROUTE（m）
STOPS = [
    ('平安京全景', 0, 2200, 2500, 4300, 0, 0), ('羅城門', 0, 4543.2, 98, 23, 3.5, 1), ('東寺', 436.3, 4415.5, 148, 21.6, 11, 1), ('東鴻臚館', 98.2, 3299.4, 104.4, 25.2, 2.8, 1), ('東市', 714.2, 3299.4, 253.8, 76.5, 4.5, 1),
    ('右京の湿地帯', -1800, 3800, 377, 63, .5, 0), ('庶民街区', 369.6, 2686.9, 130.5, 27, 2.2, 0), ('公卿の屋敷', 1206, 929.9, 125, 30, 4.5, 1), ('朱雀院', -169.7, 1438, 246.5, 32.4, 3.8, 1), ('朱雀大路', 0, 1300, 130.5, 45, 2.8, 0),
    ('神泉苑', 436.3, 815.2, 118.9, 28.8, 4, 1), ('穀倉院', -169.7, 863.9, 98.6, 25.2, 2, 1), ('朱雀門', 0, 686, 110.2, 32.4, 5.5, 1), ('応天門', 2.25, 555.3, 60, 0, 5.5, 0), ('大極殿', .66, 138.3, 69.6, 5.5, 13, 1),
    ('豊楽院', -197.6, 224.4, 110.2, 18, 7, 1), ('内裏（紫宸殿）', 172.5, -93.7, 118.9, 32.4, 6, 1), ('後宮', 172.5, -190, 92.8, 27, 4.5, 0), ('船岡山山頂', 0, 400, 170, 0, 7, 0)]
GATE_Z, GATE_END, GATE_Y = 770, 455, 3.8 # 応天門：中軸には柱が立っているので、東どなりの柱の間（x 2.25m）を通る。朱雀門の南のこの所で中軸に乗り、門の下（地面から GATE_Y m）を通って、この所まで真っすぐ北へ
SIZE = (.7, .85, 1, 1.2, 1.45) # 半径を、今の版の何倍まで選んでよいか
def circle(i, o, west): # 名所 i を回り方 o＝(向き。+1＝上から見て右回り, 半径の倍率) で回る円の中心と半径。全景と船岡山は、見る所と回る円の中心が別
    s, k = o; n, x, z, r, *_ = STOPS[i]
    if n == '平安京全景': return 5300 * math.sin(.8), z + 5300 * math.cos(.8), r
    if n == '船岡山山頂': return 0, -2076 + 24 - 40, r
    if n == '応天門': return x + s * r, GATE_Z, r
    if n == '東市' and west: x = -x
    return x, z, r * k
# 角 a は南が 0 で、東が +90度。円の上の点 (cx + sin a r, cz + cos a r)。s=+1 で a が減る向き（上から見て右回り：南→西→北→東）
pt = lambda c, a: np.array([c[0] + math.sin(a) * c[2], c[1] + math.cos(a) * c[2]])
head = lambda a, s: np.array([math.cos(a), -math.sin(a)]) * -s # 進む向き
def ways(i): return [(s, k) for s in (1, -1) for k in (SIZE if STOPS[i][0] not in ('平安京全景', '応天門', '船岡山山頂', '大極殿') else (1,))]
def tangent(c1, s1, c2, s2): # 円1を s1 で回って離れ、円2へ s2 で入る接線 → (離れる角, 入る角, 長さ)
    d = math.hypot(c2[0] - c1[0], c2[1] - c1[1]); r1, r2 = c1[2] * s1, c2[2] * s2
    if d <= abs(r1 - r2) + 1: return None
    base = math.atan2(c2[0] - c1[0], c2[1] - c1[1]); q = math.acos((r1 - r2) / d)
    for sg in (1, -1): # 接点の法線の向き。離れる向きと線の向きが合うほう
        a = base + sg * q; u = np.array([math.sin(a), math.cos(a)]); p, w = np.array(c1[:2]) + u * r1, np.array(c2[:2]) + u * r2; L = w - p; l = np.linalg.norm(L)
        if l < 1: continue
        a1 = a if r1 > 0 else a + math.pi; a2 = a if r2 > 0 else a + math.pi
        if head(a1, s1) @ L / l > .99 and head(a2, s2) @ L / l > .99: return a1, a2, l
    return None
sweep = lambda a, b, s: (a - b if s > 0 else b - a) % TAU
def plan(west):
    N = len(STOPS); G = next(i for i, q in enumerate(STOPS) if q[0] == '応天門')
    def edge(i, si, sj): # 名所 i→i+1 のつなぎ
        j = (i + 1) % N; c1, c2 = circle(i, si, west), circle(j, sj, west)
        if i == G: c1 = (c1[0], GATE_END, c1[2]) # 門を抜けた所から、同じ大きさの弧で離れる
        return tangent(c1, si[0], c2, sj[0])
    def cost(i, s, a_in, a_out): # 名所 i を a_in から a_out まで回る時の具合
        w = sweep(a_in, a_out, s); want, most = (1.0, 2.6) if i not in (0, ) else (.25, 1.2)
        n = STOPS[i][0]
        if n in ('大極殿', '豊楽院', '内裏（紫宸殿）'): want, most = 2.4, 4.4
        c = abs(w - want) * (.8 if w < want else 1) + max(0, w - most) * 3 + (1.5 if w < .35 and i else 0)
        if STOPS[i][6]: c += .9 * abs(wrap(a_in - s * w / 2)) # 南から見る
        return c
    best = None; edge = functools.cache(edge); axis = lambda o: math.pi / 2 if o[0] < 0 else -math.pi / 2
    # 一周ぶんの回り方の組み合わせ。状態＝(いまの回り方, 次の回り方)。入る角も出る角も、前後の回り方だけで決まる
    for o0 in ways(0):
        for o1 in ways(1):
            e0 = edge(0, o0, o1)
            if not e0: continue
            S = {(o0, o1): (0, [o0, o1])}
            for i in range(1, N):
                T = {}
                for (op, oi), (c, path) in S.items():
                    ein = edge(i - 1, op, oi)
                    for oj in (ways(i + 1) if i < N - 1 else [o0]):
                        out = edge(i, oi, oj)
                        if not ein or not out: continue
                        k = c + 1.2 * abs(math.log(oi[1])) + .0006 * out[2] / (1 if i not in (0, N - 1, N - 2) else 10)
                        k += .8 * (sweep(ein[1], axis(oi), oi[0]) + sweep(axis(oi), out[0], oi[0])) if i == G else cost(i, oi[0], ein[1], out[0])
                        if (oi, oj) not in T or k < T[oi, oj][0]: T[oi, oj] = (k, path + [oj])
                S = T
            for (ol, of), (c, path) in S.items():
                k = c + cost(0, o0[0], edge(N - 1, ol, o0)[1], e0[0])
                if best is None or k < best[0]: best = (k, path[:-1])
    return best[1], edge, G
# ---- 道を細かい点の並びにする：[x, z, 名所の番号, 0 旋回・1 移動]
def fly(west):
    dirs, edge, G = plan(west); N = len(STOPS); E = [edge(i, dirs[i], dirs[(i + 1) % N]) for i in range(N)]; seg = []
    for i in range(N):
        s, c = dirs[i][0], circle(i, dirs[i], west); a0, a1 = E[i - 1][1], E[i][0]
        if i == G:
            axis = math.pi / 2 if s < 0 else -math.pi / 2; w0, w1 = sweep(a0, axis, s), sweep(axis, a1, s); c2 = (c[0], GATE_END, c[2])
            if w1 > 5.5: w1 = 0; 
            P = [pt(c, a0 - s * w0 * k) for k in np.linspace(0, 1, max(2, int(w0 * c[2] / 2)))] + [np.array([STOPS[i][1], z]) for z in np.arange(GATE_Z, GATE_END, -2.)] + [pt(c2, axis - s * w1 * k) for k in np.linspace(0, 1, max(2, int(w1 * c[2] / 2)))]
        else:
            w = sweep(a0, a1, s); P = [pt(c, a0 - s * w * k) for k in np.linspace(0, 1, max(3, int(w * c[2] / max(1, c[2] / 60))))]
        seg.append((i, 0, np.array(P))); p, q = P[-1], pt(circle((i + 1) % N, dirs[(i + 1) % N], west), E[i][1]); L = np.linalg.norm(q - p); seg.append((i, 1, np.array([p + (q - p) * k for k in np.linspace(0, 1, max(3, int(L / max(2, L / 200))))])))
    return dirs, seg
def pace(west):
    dirs, seg = fly(west); N = len(STOPS); T, pos = [], []; at = 0; marks = []; V = {}
    length = lambda P: np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    for i, k, P in seg: # 旋回の速さ：見る所のまわりを、1秒に約10度
        if not k: r = STOPS[i][3]; V[i] = 24 if STOPS[i][0] == '応天門' else 26 if STOPS[i][0] == '船岡山山頂' else min(max(r * dirs[i][1] * .23, 19), 80) if r < 1000 else 420; V[i] = max(13, min(V[i], length(P)[-1] / 4.5)) # 短い旋回は、ゆっくり通る
    for i, k, P in seg:
        s = length(P); L = s[-1]
        if not k: dur = L / V[i]; t = s / V[i]; f = lambda u: np.interp(u * L / V[i], t, s)
        else:
            v0, v1 = V[i], V[(i + 1) % N]; dur = min(max(2.8 + L / 260, L / (.8 * (v0 + v1))), 15) if L > 60 else 2 * L / (v0 + v1)
            m0, m1 = v0 * dur / L, v1 * dur / L; r = .4; vc = (1 - 2 * r * (m0 + m1) / 3) / (1 - 4 * r / 3)
            if vc <= 0: dur = L * 2 / (v0 + v1); m0, m1 = v0 * dur / L, v1 * dur / L; vc = (1 - 2 * r * (m0 + m1) / 3) / (1 - 4 * r / 3)
            A = r * (2 * m0 + vc) / 3
            f = lambda u, m0=m0, m1=m1, vc=vc, A=A: L * np.where(u < r, m0 * u + (vc - m0) * u ** 3 / (3 * r * r), np.where(u < 1 - r, A + vc * (u - r), 1 - (m1 * (1 - u) + (vc - m1) * (1 - u) ** 3 / (3 * r * r))))
        marks.append((at, i, k, dur)); u = np.arange(math.ceil(at / STEP - 1e-9) * STEP, at + dur - 1e-9, STEP); q = f((u - at) / dur); pos.append(np.c_[np.interp(q, s, P[:, 0]), np.interp(q, s, P[:, 1])]); at += dur
    n = sum(map(len, pos)); return dirs, seg, np.concatenate(pos), marks, at
def smooth(a, sec, axis=0): # 一周がつながっている並びを、前後 sec 秒でならす
    k = int(sec * 3.2 / STEP); w = np.exp(-.5 * (np.arange(-k, k + 1) * STEP / sec) ** 2); w /= w.sum(); p = np.concatenate([a[-k:], a, a[:k]]); return np.apply_along_axis(lambda v: np.convolve(v, w, 'valid'), 0, p)
def tour(west):
    dirs, seg, P, marks, total = pace(west); n = len(P); t = np.arange(n) * STEP; N = len(STOPS); P = smooth(P, .45)
    look = np.array([[-q[1] if q[0] == '東市' and west else q[1], Y(-q[1] if q[0] == '東市' and west else q[1], q[2]) + q[5], q[2]] for q in STOPS])
    alt = np.array([look[i][1] + q[4] for i, q in enumerate(STOPS)]); gate = next(i for i, q in enumerate(STOPS) if q[0] == '応天門'); hill = next(i for i, q in enumerate(STOPS) if q[0] == '船岡山山頂'); c = circle(hill, dirs[hill], west); alt[hill] = max(Y(*pt(c, a)) for a in np.linspace(0, TAU, 60)) + 13
    alt[gate] = look[gate][1] + 38
    y = np.zeros(n); E = lambda u: np.clip(u, 0, 1) ** 2 * (3 - 2 * np.clip(u, 0, 1))
    for a, i, k, d in marks:
        m = (t >= a) & (t < a + d); u = (t[m] - a) / d; j = (i + 1) % N
        y[m] = alt[i] if not k else alt[i] + (alt[j] - alt[i]) * E(u)
    # 応天門：朱雀門の屋根を越えてから下り、門の下をくぐり、会昌門も抜けてから上がる
    a, i, k, d = next(m for m in marks if m[1] == gate and not m[2]); m = (t >= a - 3) & (t < a + d + 6); z = P[:, 1]; on = m & (abs(P[:, 0] - STOPS[gate][1]) < 4); low = np.array([Y(*p) for p in P]) + GATE_Y
    dn = E((655 - z) / 70); y = np.where(on, y + (low - y) * dn, y); after = (t >= a + d) & (t < a + d + 12) | m & ~on & (z < 480)
    k0 = np.flatnonzero(on)[-1]; da = marks[marks.index((a, i, k, d)) + 1]; e = da[0] + da[3]; r = (t > t[k0]) & (t < e); y[r] = low[k0] + (alt[gate + 1] - low[k0]) * E((t[r] - t[k0]) / (e - t[k0]))
    y = smooth(y, .5)
    # 屋根より低い所は、前もって上がっておく（門をくぐる所のほか）
    free = np.array([max(roof(*p, 6) + 5, Y(*p) + 9) if y[q] < 200 else -1e9 for q, p in enumerate(P)]); ga = np.flatnonzero(on & (z < 660)); free[ga[0]:ga[-1] + 12] = -1e9
    need = np.maximum(0, free - y); lift = need.copy()
    for w in range(1, 32): lift = np.maximum(lift, np.maximum(np.roll(need, w), np.roll(need, -w)) * E(1 - w / 32))
    y += smooth(lift, .7); short = free - y
    # 向き：旋回の間は名所を見る。移る間は、まず進む方向を向き、近づいたら次の名所へ目を移す（井内さん 2026-12-27「次の地点に移動するときその方向を見て欲しい」）
    def aim(i): d = look[i] - np.c_[P[:, 0], y, P[:, 1]]; return np.arctan2(-d[:, 0], -d[:, 2]), np.arctan2(d[:, 1], np.hypot(d[:, 0], d[:, 2]))
    A = [aim(i) for i in range(N)]; v = np.roll(P, -1, 0) - np.roll(P, 1, 0); fw = np.arctan2(-v[:, 0], -v[:, 1]); yaw, pit = np.zeros(n), np.zeros(n); last = None
    for a, i, k, d in marks:
        idx = np.flatnonzero((t >= a) & (t < a + d)); j = (i + 1) % N
        if not len(idx): continue
        if not k:
            q = A[i][0][idx]; p = A[i][1][idx]
            if i == gate: # 門をくぐる前に、奥の大極殿へ目を移す
                u = E((640 - P[idx, 1]) / 60); q = q + wrap(A[j][0][idx] - q) * u; p = p + (A[j][1][idx] - p) * u; f = fw[idx]; far = P[idx, 1] > 1e9
        else:
            u = (t[idx] - a) / d; y0, y1 = np.unwrap(A[i][0][idx]) if i != gate else np.unwrap(A[j][0][idx]), np.unwrap(A[j][0][idx]); p0 = A[i][1][idx] if i != gate else A[j][1][idx]; f = fw[idx[0]]
            y1 += (y0[0] + wrap(f - y0[0]) + wrap(y1[0] - f)) - y1[0]; w = E(u / .45); q = y0 + (y0[0] + wrap(f - y0[0]) - y0) * E(u / .32); q = q + (y1 - q) * E((u - .6) / .4); p = p0 + (A[j][1][idx] - p0) * w; p = np.maximum(p, np.minimum(-.75, A[j][1][idx]))
        q = np.unwrap(q); 
        if last is not None: q += last + wrap(q[0] - last) - q[0]
        yaw[idx], pit[idx] = q, p; last = q[-1]
    turn = round((yaw[-1] - yaw[0]) / TAU) * TAU; ramp = np.arange(n) / n * (yaw[-1] + wrap(yaw[0] - yaw[-1]) - yaw[0]); yaw = smooth(yaw - ramp, 1.5) + ramp; pit = smooth(pit, 1.3)
    return dirs, P, y, yaw, pit, marks, short, seg
# ---- 旅の終わり：船岡山の祠（src/world/hokora.js）を東から北へ回りこんで画面に収め、そこから真上へ上がって、都を北から見下ろす。そのあと、都を見たまま、東の空を通って全景へつなぐ
# （井内さん 2026-12-28「最後、船岡山山頂の祠をちゃんと画角に入れて、そこから上昇し、平安京を北から俯瞰したい」）
def finale(P, y, yaw, pit, marks):
    from scipy.interpolate import PchipInterpolator
    N = len(STOPS); a = next(m for m in marks if m[1] == N - 2 and m[2])[0]; i0 = int(a / STEP); i0 += int(np.flatnonzero(P[i0:, 1] < -600)[0]); sx, sz = 0, -2100; sy = Y(sx, sz); v = (P[i0, 1] - P[i0 - 1, 1]) / STEP
    K = [(3, 74, 46, -1260), (6, 78, 40, -1720), (8.5, 72, 30, -1960), (11, 56, 19, -2072), (13.5, 37, 12, -2116), (16, 18, 9.6, -2130), (18.5, 5, 9, -2132), (21, 0, 9.2, -2132), (23.5, 0, 14, -2133), (26, 0, 42, -2142), (29.5, 0, 180, -2200), (34, 0, 620, -2430), (39.5, 0, 1400, -2820), (45, 0, 2100, -3120), (49, 60, 2420, -3200), (55, 1500, 2950, -2750), (61, 3500, 3500, -1050), (67, 5080, 3980, 1900)]
    T = 71.5; h = [(k * STEP, *P[i0 + k], y[i0 + k]) for k in range(-8, 1)]; e = [(T + k * STEP, *P[k], y[k]) for k in range(0, 9)]
    Q = np.array([(t, x, z, h_) for t, x, z, h_ in h] + [(t, sx + x, z, sy + u) for t, x, u, z in K] + e); tt = np.arange(0, T - 1e-9, STEP); f = PchipInterpolator(Q[:, 0], Q[:, 1:]); long = f(np.arange(-.8, T + .8, STEP)); g = np.exp(-.5 * (np.arange(-24, 25) * STEP / .8) ** 2); g /= g.sum()
    pad = np.r_[np.c_[P[i0 - 40:i0], y[i0 - 40:i0]], f(tt), np.c_[P[:40], y[:40]]]; S = np.stack([np.convolve(pad[:, c], g, 'same') for c in range(3)], 1)[40:40 + len(tt)]; w = np.clip(np.minimum(tt, T - tt) / 1.5, 0, 1)[:, None]; S = f(tt) * (1 - w) + S * w
    def aim(x, h_, z): d = np.c_[x - S[:, 0], h_ - S[:, 2], z - S[:, 1]]; return np.arctan2(-d[:, 0], -d[:, 2]), np.arctan2(d[:, 1], np.hypot(d[:, 0], d[:, 2]))
    E = lambda u: np.clip(u, 0, 1) ** 2 * (3 - 2 * np.clip(u, 0, 1)); sh, city = aim(sx, sy + 2.6, sz), aim(0, Y(0, 2200), 2200)
    yw = np.unwrap(sh[0]); yw += yaw[i0] + wrap(yw[0] - yaw[i0]) - yw[0]; yw = yaw[i0] + (yw - yaw[i0]) * E(tt / 5); cy = np.unwrap(city[0]); k = int(22 / STEP); cy += yw[k] + wrap(cy[k] - yw[k]) - cy[k]; yw = yw + (cy - yw) * E((tt - 20) / 4)
    near = sh[1] * .45; pt_ = pit[i0] + (near - pit[i0]) * E((tt - 3) / 7); mid = np.maximum(city[1], -.62); pt_ = pt_ + (mid - pt_) * E((tt - 23) / 13) # 祠は画面の下寄りに置き、その向こうに宮と都が見えるようにする
    ye = yaw[0] + wrap(yw[-1] - yaw[0]); n = len(tt); u = E((tt - (T - 5)) / 5); yw = yw + (yaw[0] + round((yw[-1] - yaw[0]) / TAU) * TAU - yw[-1]) * u; pt_ = pt_ + (pit[0] - pt_[-1]) * u
    P2 = np.r_[P[:i0], S[:, :2]]; y2 = np.r_[y[:i0], S[:, 2]]; yaw2 = np.r_[yaw[:i0], yw]; pit2 = np.r_[pit[:i0], pt_]; t0 = i0 * STEP
    low = [(round(float(q[2] - Y(q[0], q[1])), 1), round(float(t), 1)) for q, t in zip(S, tt)]; print('  船岡山: 地面からの高さの最小', min(low))
    M = [m for m in marks if m[0] < a + .01][:-1] + [(a, N - 2, 1, t0 + 9 - a), (t0 + 9, N - 1, 0, 39), (t0 + 48, N - 1, 1, T - 48)]; return P2, y2, yaw2, pit2, M
moto = json.load(gzip.open(MOTO)); res = dict(step=STEP)
for key, west in (('east', False), ('west', True)):
    dirs, P, y, yaw, pit, marks, short, seg = tour(west); P, y, yaw, pit, marks = finale(P, y, yaw, pit, marks); n = len(P); text = {c[1]: c[2] for c in moto[key]['cues']}; name = lambda i: '西市' if west and STOPS[i][0] == '東市' else STOPS[i][0]; cues = []
    for a, i, k, d in marks: q = name((i + 1) % len(STOPS)) + 'へ' if k else name(i); cues.append([round(a, 2), q, text[q]])
    # 応天門の説明は、手前に立つ朱雀門が画面の下へ抜けてから出す。それまでは朱雀門の説明のまま（井内さん 2026-12-28「まだ朱雀門が見えてるのに応天門の説明が出る」）
    # 4つ目の 'gate' は、門へ向き直してくぐる間の印。src/story/tabi.js が、ここでは急がない
    g = next(m for m in marks if m[2] == 0 and STOPS[m[1]][0] == '応天門'); f = np.arange(int(g[0] / STEP), int((g[0] + g[3]) / STEP)); su = next(q for q in STOPS if q[0] == '朱雀門')
    top = max(roof(su[1], su[2] + d) for d in range(-8, 13, 2)); down = np.arctan2(y[f] - top, P[f, 1] - (su[2] - 6)); out = (P[f, 1] < su[2] + 60) & ((down > 24 * math.pi / 180 - pit[f]) | (P[f, 1] < su[2] - 6)); at = f[np.flatnonzero(out)[0]] * STEP
    i0 = next(i for i, c in enumerate(cues) if c[1] == '応天門へ'); cues[i0:i0 + 2] = [[cues[i0][0], '朱雀門', text['朱雀門'], 'gate'], [round(at, 2), '応天門', text['応天門'], 'gate']]; print('応天門の説明を出す所', round(at, 1), P[int(at / STEP)].round(), round(float(y[int(at / STEP)]), 1), '棟', round(top, 1))
    res[key] = dict(sec=round(n * STEP, 2), fov=48, cues=cues, cam=[round(float(v), k) for r in zip(P[:, 0], y, P[:, 1], yaw, pit) for v, k in zip(r, (2, 2, 2, 5, 5))])
    # ---- 検査：回り返し・速さ・向きの変わり方・屋根との間
    v = (np.roll(P, -1, 0) - P) / STEP; sp = np.linalg.norm(v, axis=1); hd = np.unwrap(np.arctan2(v[:, 0], -v[:, 1])); w = np.gradient(hd) / STEP; rate = np.degrees(np.hypot(np.gradient(yaw) * np.cos(pit), np.gradient(pit)) / STEP); bad = []
    for a, i, k, d in marks:
        if k: continue
        m = int(a / STEP); b, c = np.degrees(w[m - 12:m - 4].mean()), np.degrees(w[m + 6:m + 16].mean())
        if b * c < 0 and min(abs(b), abs(c)) > 1.5: bad.append((name(i), round(b, 1), round(c, 1)))
    print(key, '一周', round(n * STEP, 1), '秒\n  逆に回り返す所', bad, '\n  旋回の秒と角度', ' '.join(f"{name(i)}{'右' if dirs[i][0] > 0 else '左'}{d:.0f}秒{np.degrees(d * abs(w[int((a + d / 2) / STEP) % n])):.0f}°" for a, i, k, d in marks if not k))
    print('  向きの最も速い所', [(float(rate[q].round()), round(q * STEP, 1), cues[[c[0] <= q * STEP for c in cues].count(True) - 1][1]) for q in sorted(range(2, n - 2), key=lambda q: -rate[q])[:200:40]], '速さの変わり方', round(float((abs(np.gradient(sp)) / (sp + 5)).max()), 3), '屋根まで足りない', round(float(short.max()), 1), round(int(short.argmax()) * STEP, 1), '低い所', round(float(min(y[q] - Y(*P[q]) for q in range(n))), 1))
gzip.GzipFile(f'{OUT}/tabi.json.gz', 'wb', 9, mtime=0).write(json.dumps(res, separators=(',', ':'), ensure_ascii=False).encode())
