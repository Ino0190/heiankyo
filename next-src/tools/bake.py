"""書き出した都（exp/）を、描画用のタイル（data/）へ焼く。
配置と形は変えない。やることは3つだけ：
  1. メートルに直して、240m四方のタイルに分ける
  2. 近・中・遠の3段を作る（中・遠は、画面で見えなくなる細い部品を丸ごと省く。残す部品の形は変えない）
  3. 詰めて gzip する
使い方: python3 tools/bake.py <exp> <data>"""
import cv2
import ctypes, sys, json, gzip, os, re, collections
import numpy as np
import meshoptimizer as mo
import roof, rows, ornaments, miter
from scipy.spatial import cKDTree
from meshoptimizer import simplifier as _ms
_F, _U, _Z = ctypes.POINTER(ctypes.c_float), ctypes.POINTER(ctypes.c_uint), ctypes.c_size_t # 配布版は引数の型が未設定なので、ここで決める
_fn = _ms.lib.meshopt_simplify; _fn.restype = _Z; _fn.argtypes = [_U, _U, _Z, _F, _Z, _Z, _Z, ctypes.c_float, ctypes.c_uint, _F]
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
EXP, OUT = sys.argv[1], sys.argv[2]; HOME = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../data')
TILE = 240.0           # 近・中のタイル(m)
FAR = 960.0            # 遠のタイル(m)
ERR = {1: .04, 2: .40}    # 中・遠で許す形のずれ(m)。曲がった屋根の三角形を減らすのに使う
os.makedirs(OUT, exist_ok=True)

# ---- 地面の高さ（今の版の terrainMeshYAt と同じ補間）
T = json.load(open(f'{EXP}/meta.json')); YS = np.fromfile(f'{EXP}/terrain.bin', '<f4').reshape(T['rows'], T['cols']) / 10
ST, HX, HZ = T['step'] / 10, T['halfX'] / 10, T['halfZ'] / 10
def ground(x, z):
    gx = np.clip((x + HX) / ST, 0, T['cols'] - 1.001); gz = np.clip((z + HZ) / ST, 0, T['rows'] - 1.001)
    c = gx.astype(int); r = gz.astype(int); u = gx - c; v = gz - r
    a, b, d, e = YS[r, c], YS[r, c + 1], YS[r + 1, c], YS[r + 1, c + 1]
    return np.where(u + v <= 1, a + (b - a) * u + (d - a) * v, e + (d - e) * (1 - u) + (b - e) * (1 - v))

# ---- 素材の対応表：今の版の「色・模様・名前」→ 新しい表面の種類と色
S = dict(無地=0, 瓦=1, 檜皮=2, 板葺=3, 垂木=4, 土壁=5, 板壁=6, 石=7, 水=8, 地=9, 棟=10, 焼き物=11, 茅負=12, 瓦x=13, 瓦z=14, 町家壁=15, 乱石=16)
def hexrgb(h): return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255], float) / 255
def lin(c): return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def srgb(c): c = np.clip(c, 0, 1); return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)
def surface(name, tex, col):
    """→ (表面, 置き換える色 or None)"""
    if tex == 'tile96-v2': return S['瓦'], {0x7cffc2: 0x3f6b58}.get(col, 0x5b636a)
    if tex == 'hiwada96-v1': return S['檜皮'], 0x6a5543
    if tex == 'heian-stone-rubble': return S['乱石'], 0x8f897b # 堀・大宮川・朱雀大路の側溝の法面。大きさも形も不ぞろいな石（今の版の heianStoneRubbleTextureCanvas）
    if tex == 'heian-stone-wall': return S['石'], 0xa39c8d # 道の側溝の縁石。名前の「縁」で板と取り違えないように、先に見る
    if 'roof' in name or '板葺屋根' in name: return S['板葺'], None
    if name == 'row body': return S['町家壁'], None # 庶民の長屋：下から土台の石・下見板・土壁（今の版の heianRowWallPatch。模様は src/presentation/materials.js）
    if name == 'official body' or '塀体' in name or '壁体' in name or name == 'fence body' or col in (0xb69a70, 0xe8e1d2): return S['土壁'], {0xffffff: None}.get(col, col)
    if 'board' in name or '板扉' in name or '縁' in name or 'shutter' in name or col in (0xc9a977, 0x7a5c3e): return S['板壁'], None
    if col == 0xaaa18d: return S['石'], 0xa39c8d
    if col == 0x4b9fbe or 'water' in name or '水面' in name: return S['水'], 0x35585c
    if 'ground' in name: return S['地'], None
    return S['無地'], None
mitres = [] # 斜めに継いだ回廊の角の隅棟（下端の線, 色）
trims, lanes, bars, loose, found = [], [], [], [], []   # 軒先と妻の瓦、丸瓦の列、棟、棟の芯の箱、鬼瓦と鴟尾
CLAY = {0x535857: 0x565e65, 0x3f674f: 0x3b6552} # 棟・鬼瓦・鴟尾の色。屋根の瓦と同じ土で焼いた色にそろえる
clay = lambda c: [(CLAY.get(int(c), int(c)) >> s) & 255 for s in (16, 8, 0)]
SKIP = re.compile('竜尾壇の旗|露店・品（|小道具|小規模用途|牛舎の牛|洗濯物|条坊跡|町（40丈|浅瀬|グロー|灯|煙|草の敷き|条坊街路$|周辺街道|河川|桂川|鴨川|巨椋')
GOLD = np.array([0x8f, 0x7b, 0x55])
TIMBER = {0xa64032, 0x8f7b55} # 朱塗りの柱・梁・組物と、塔の相輪。細くても、省くと離れた時に塔や門の色が変わる（井内さん 2026-12-26）
BOXBOTTOM = True
GROUNDED = re.compile('row body|official body|壁体|売台') # 下の面が地面に付いていて、見えない物だけ。屋根の下の面は、軒下から見える（井内さん 2026-12-26「寝殿づくりの建物がおかしい」）

# 地面に敷いてあるだけの物（敷地の土・白砂・池の水・影の絵）。少し離れると地面との前後が見分けられず、ちらつく。近い形（0）にだけ残し、離れた所では、同じ範囲を地面に塗る（data/shikichi.gz。src/world/land.js。井内さん 2026-12-27「オブジェクトではなくエリアでの塗り分けに」）
LYING = re.compile('敷地盛土台|・ground・|・shadow・|ベイク影|・water・|苑池|湿地と池|白砂')
paint = np.zeros((2, 12800, 10240), 'u1') # [土・白砂, 水]。0.5m のマス、西の端 x=-2560・北の端 z=-1280
def lying(m, kind): return kind != 'jutaku' and bool(LYING.search(m['name'])) or kind == 'shisetsu' and m['col'] in (0x4b9fbe, 0xd8c9a5)
def daub(m, P, N): # 平らな面の範囲を塗る
    if re.search('shadow|影', m['name']): return
    q = P[(abs(N[..., 1]).mean(1) > .9)][:, :, [0, 2]]; water = m['col'] == 0x4b9fbe or 'water' in m['name']; sand = 255 if m['col'] in (0xd8c9a5,) or '白砂' in m['name'] else 128
    for t in np.round((q + [2560, 1280]) * 2).astype('i4'): cv2.fillConvexPoly(paint[int(water)], t, 255 if water else sand)

tiles = {0: collections.defaultdict(list), 1: collections.defaultdict(list), 2: collections.defaultdict(list)}
def emit(lod, P, N, C, surf):
    """P: (t,3,3) m, N 同, C: (t,3,3) 0..255, surf: (t,)"""
    if not len(P): return
    size = TILE; c = P.mean(1); k = np.floor(c[:, [0, 2]] / size).astype(int)
    key = (k[:, 0] + 512) * 1024 + (k[:, 1] + 512); o = np.argsort(key, kind='stable'); key = key[o]; cut = np.flatnonzero(np.diff(key)) + 1
    for idx in np.split(o, cut):
        a = k[idx[0]]; tiles[lod][(a[0], a[1])].append((P[idx].astype('f4'), N[idx].astype('f4'), C[idx].astype('u1'), surf[idx].astype('u1')))
def thickness(P):
    """つながった部品ごとの寸法（x,y,z の3辺）を、三角形ごとに返す"""
    q = np.round(P.reshape(-1, 3) * 20).astype(np.int64); _, inv = np.unique(q[:, 0] * 73856093 ^ q[:, 1] * 19349663 ^ q[:, 2] * 83492791, return_inverse=True); inv = inv.reshape(-1, 3)
    n = inv.max() + 1; g = coo_matrix((np.ones(len(inv) * 2), (np.r_[inv[:, 0], inv[:, 1]], np.r_[inv[:, 1], inv[:, 2]])), shape=(n, n)); m, lab = connected_components(g, directed=False)
    t = lab[inv[:, 0]]; lo = np.full((m, 3), 1e9); hi = np.full((m, 3), -1e9)
    for a in range(3): np.minimum.at(lo, t, P[:, a]); np.maximum.at(hi, t, P[:, a])
    return (hi - lo)[t]

def pieces(P): # つながった部品の番号（三角形ごと）と、部品の数
    q = np.round(P.reshape(-1, 3) * 20).astype(np.int64); _, inv = np.unique(q[:, 0] * 73856093 ^ q[:, 1] * 19349663 ^ q[:, 2] * 83492791, return_inverse=True); inv = inv.reshape(-1, 3); n = inv.max() + 1
    m, lab = connected_components(coo_matrix((np.ones(len(inv) * 2), (np.r_[inv[:, 0], inv[:, 1]], np.r_[inv[:, 1], inv[:, 2]])), shape=(n, n)), directed=False); return lab[inv[:, 0]], m
def crease(f, P, cos=.76): # 40度より緩い角はなめらかに、きつい角は折れたままに
    n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); L = np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; d = np.repeat(n / L, 3, 0); a = np.repeat(n, 3, 0); g = f.reshape(-1); o = np.argsort(g, kind='stable'); g, d, a = g[o], d[o], a[o]; s = a.copy()
    for k in range(1, 14):
        same = (g[k:] == g[:-k]) & ((d[k:] * d[:-k]).sum(1) > cos); i = np.flatnonzero(same); s[i] += a[i + k]; s[i + k] += a[i]
    out = np.empty_like(s); out[o] = s / (np.linalg.norm(s, axis=1, keepdims=True) + 1e-12); return out

def thin(P, err): # 形のずれを err（元の単位）以内に保って、三角形を減らす
    u, inv = np.unique(np.round(P.reshape(-1, 3), 3).astype('f4'), axis=0, return_inverse=True); src = np.ascontiguousarray(inv.reshape(-1).astype('u4')); dst = np.empty_like(src); u = np.ascontiguousarray(u)
    k = mo.simplify(dst, src, u, target_index_count=0, target_error=err, options=mo.SIMPLIFY_ERROR_ABSOLUTE); return u[dst[:k]].reshape(-1, 3, 3).astype(float)
# ---- 柱の足もと。都の地面は水平でないので、短い柱は宙に浮く。立つ床が無い柱は、実際の地面まで伸ばす（井内さん 2026-12-26）
feet = [0, 0]
PLANT = re.compile('row body|official body|fence|wall・|壁|塀|築地|垣') # 地面から立っている壁。床より上の壁（plaster・shutter）は入れない
pillars = [] # 門・回廊・殿舎の柱 [x0, y0, z0, x1, y1, z1]。歩く時も跳ぶ時もぶつからないよう、当たりの表から外す（bake_land.py・bake_yane.py。井内さん 2026-12-27「柱は当たり判定から除外」）
def plant(P, lab, m, kind=None, marked=False): # P: (置く数, 三角形, 3, 3)、lab: 三角形ごとの部品の番号、kind: '石'＝基壇・石段、'壁'＝土の壁や塀
    I, T = P.shape[:2]; g = (np.arange(I)[:, None] * m + lab[None]).reshape(-1); V = P.reshape(-1, 3, 3); k = I * m; lo = np.full((k, 3), 1e9); hi = -lo
    for a in range(3): np.minimum.at(lo[:, a], g, V[:, :, a].min(1)); np.maximum.at(hi[:, a], g, V[:, :, a].max(1))
    d = hi - lo; c = (lo + hi) / 2; full = hi[:, 0] > -1e8; post = full & (d[:, 0] < 1.1) & (d[:, 2] < 1.1) & (d[:, 0] > .08) & (d[:, 2] > .08) & (d[:, 1] > 1.2) & (d[:, 1] < 30)
    if marked: pillars.append(np.c_[lo, hi][post & (d[:, 1] > 1.8)])
    # 基壇・石段・土の壁・塀は、下の端を地面に刺さるまで伸ばす。敷地の土台の板が無い遠い形でも、土台が宙に見えないように（井内さん 2026-12-27「基礎を地面に刺さるくらい伸ばすといい」）
    base = full & (np.maximum(d[:, 0], d[:, 2]) >= 1.1) & (d[:, 1] > (.1 if kind == '石' else .9)) if kind else np.zeros(k, bool); i = np.flatnonzero(post | base)
    if not len(i): return P
    e = np.array([0, .25, .5, .75, 1]); X = lo[i, 0][:, None, None] + d[i, 0][:, None, None] * e[:, None]; Z = lo[i, 2][:, None, None] + d[i, 2][:, None, None] * e; X, Z = np.broadcast_arrays(X, Z); G = ground(X.reshape(len(i), -1), Z.reshape(len(i), -1)); deep = np.zeros(k); deep[i] = G.min(1); gap = np.full(k, 9.); gap[i] = lo[i, 1] - G.min(1)
    ok = (gap > .02) & (post & (gap < 1.9) | base & (gap < (2.6 if kind == '石' else 1.1))); feet[0] += int(((gap > .02) & (gap < 1.9)).sum()); feet[1] += int(ok.sum())
    if not ok.any(): return P
    low = ok[g][:, None] & (V[:, :, 1] < lo[g, 1][:, None] + .07); V[low, 1] = np.repeat(deep[g][:, None], 3, 1)[low] - .25; return V.reshape(P.shape)
stats = collections.Counter(); solids = []; water = []
def run(kind):
    H = json.load(open(f'{EXP}/{kind}.json')); B = np.memmap(f'{EXP}/{kind}.bin', np.uint8, 'r'); G = {h['id']: h for h in H if h['k'] == 'g'}
    f4 = lambda r: np.frombuffer(B[r[0]:r[0] + r[1] * 4].tobytes(), '<f4'); u4 = lambda r: np.frombuffer(B[r[0]:r[0] + r[1] * 4].tobytes(), '<u4'); cache = {}
    for m in H:
        if m['k'] != 'm' or not m['vis'] and kind in ('shisetsu', 'bojo') or SKIP.search(m['name']) or m['op'] < .5 and 'water' not in m['name']: continue
        g = G[m['g']]
        if m['g'] not in cache:
            p = f4(g['p']).reshape(-1, 3); i = u4(g['i']) if g['i'] else np.arange(len(p)); i = i[:len(i) // 3 * 3]
            n = f4(g['n']).reshape(-1, 3)[i].reshape(-1, 3, 3) if g['n'] else None; c = f4(g['c']).reshape(-1, 3)[i].reshape(-1, 3, 3) if g['c'] else None
            p = p[i].reshape(-1, 3, 3).astype(float); good = np.isfinite(p).all((1, 2)); p = p[good]; n = n[good] if n is not None else None; c = c[good] if c is not None else None
            if kind == 'kizoku' and c is None and len(p) > 3000: # 邸の檜皮葺き。平らな所まで細かく分かれているので、形が 1cm より変わらない範囲で三角形を減らす
                was = len(p); p = thin(p, .1); n = None; print('  減らした', m['name'], was, '→', len(p))
                n = crease(roof.weld(p), p).reshape(-1, 3, 3)
            cache[m['g']] = (p, n, c, thickness(p) if len(p) else None, pieces(p) if len(p) and kind != 'bojo' else None)
        p, n, c, dims, piece = cache[m['g']]
        if not len(p): continue
        sf, col = surface(m['name'], m['tex'], m['col'] or 0); base = lin(hexrgb(col if col is not None else (m['col'] if m['col'] is not None else 0xffffff)))
        W = np.array(m['mw']).reshape(4, 4).T; cnt = m.get('count', 0); IM = f4(m['im']).reshape(-1, 4, 4).transpose(0, 2, 1) if cnt else np.eye(4)[None]
        IC = f4(m['ic']).reshape(-1, 3) if cnt and m.get('ic') else np.ones((len(IM), 3)); M = W @ IM.astype(float)
        ok = np.abs(np.linalg.det(M[:, :3, :3])) > 1e-9; M = M[ok]; IC = IC[ok]
        if not len(M): continue
        if n is None: n = np.repeat(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])[:, None], 3, 1)
        for s in range(0, len(M), 4000):
            Q = M[s:s + 4000]; R = Q[:, :3, :3]; P = (np.einsum('iab,tvb->itva', R, p) + Q[:, None, None, :3, 3]) / 10; Ni = np.linalg.inv(R).transpose(0, 2, 1); N = np.einsum('iab,tvb->itva', Ni, n); N /= np.linalg.norm(N, axis=-1, keepdims=True) + 1e-9
            flip = np.linalg.det(R) < 0; P[flip] = P[flip][:, :, ::-1]; N[flip] = N[flip][:, :, ::-1]
            if piece is not None and sf not in (S['瓦'], S['檜皮'], S['板葺'], S['水'], S['地']) and not lying(m, kind): P = plant(P, *piece, '石' if sf == S['石'] or re.search('基壇|石段|礎石', m['name']) else '壁' if sf == S['土壁'] or PLANT.search(m['name']) else None, kind in ('shisetsu', 'kizoku'))
            C = (base * IC[s:s + 4000])[:, None, None] * (c[None] if c is not None else 1.0); C = np.broadcast_to(C, P.shape); C8 = np.round(srgb(C) * 255)
            th = np.sort(dims[None] * np.linalg.norm(R, axis=1)[:, None] / 10, -1).reshape(-1, 3) # 部品の寸法 × 置くときの倍率
            P, N, C8 = (a.reshape(-1, 3, 3) for a in (P, N, C8)); sv = np.full(len(P), sf)
            down = (N[..., 1].mean(1) < -.95) if BOXBOTTOM and cnt and GROUNDED.search(m['name']) else np.zeros(len(P), bool); keep = ~down
            if sf != S['瓦'] and not cnt and CORN.get(kind): keep &= ~miter.beyond(P, CORN[kind]) # 斜めに継いだ角の外へ突き出た板
            cs = []
            if sf == S['瓦'] and not cnt: # 回廊の L の角は、角屋根を外して斜めに切って継ぐ（tools/miter.py）
                P2, (N2, C2), src, cs = miter.miter(P, [N, C8])
                if cs:
                    P, N, C8 = P2, N2, np.round(C2); th = th[src]; sv = sv[src]; keep = keep[src]; mitres.extend((miter.hip_line(P, k), 0x3f674f if m['col'] == 0x7cffc2 else 0x535857) for k in cs if k[1].any()) # T字（向き 0）には隅棟が無い
            if sf == S['瓦']: 
                edge = roof.outline(P); side, rim = roof.rims(P, edge); sv[side] = S['棟']; sv[rim] = S['茅負']
                if edge:
                    tr = roof.tiles_for(edge, col); trims.extend(tr); tr = np.concatenate(tr) if tr else np.zeros((0, 8)); lane, (ti, ta) = rows.rows_for(P, edge, col, tr[tr[:, 6] == roof.VERGE][:, :3]); sv[ti] = np.where(ta == 0, S['瓦x'], S['瓦z'])
                    if cs: # 斜めに継いだ角の中では、瓦の筋の向きを面の傾きで決める（隅のねじれた面の扱いで、谷のそばの面に隣の回廊の向きが付き、筋が直角に走っていた）
                        cc_ = P.mean(1)[:, [0, 2]]; inq = np.zeros(len(P), bool)
                        for k_ in cs: inq |= (abs(cc_ - k_[0]) < k_[2] / 2 + .6).all(1)
                        sv[inq & np.isin(sv, [S['瓦x'], S['瓦z']])] = S['瓦']
                    if lane: lanes.append(lane)
            if m['col'] in roof.RIDGE and not m['tex']:
                kp, br, fd = roof.ridges(P); keep &= kp; bars.extend([*x, m['col']] for x in br); found.extend((*x, m['col']) for x in fd); C8 = np.broadcast_to(np.array(clay(m['col']), float), C8.shape); sv[:] = S['焼き物']
            if sf == S['瓦']: box = keep & (th[:, 1] <= 1.1) & (th[:, 0] >= .2) & (th[:, 2] >= 1.5); loose.append((P[box], N[box], C8[box], th[box])); keep &= ~box # 棟の芯かもしれない箱は、棟が出そろってから決める
            if lying(m, kind): daub(m, P[keep], N[keep]); emit(0, P[keep], N[keep], C8[keep], sv[keep]); stats[kind, 0] += keep.sum(); continue
            timber = m['col'] in TIMBER and kind in ('shisetsu', 'kizoku')
            emit(0, P[keep], N[keep], C8[keep], sv[keep]); k1 = keep & ((th[:, 1] >= .28) & (th[:, 2] >= 2) | (th[:, 1] >= .7) | timber & (th[:, 1] >= .18) & (th[:, 2] >= .7)); emit(1, P[k1], N[k1], C8[k1], sv[k1])
            if m['name'] in ('row body', 'official body'): # 家の遠い形：壁4面だけ（屋根はそのまま）
                e = p.reshape(-1, 3); lo, hi = e.min(0), e.max(0); X = [(lo[0], hi[2], hi[0], hi[2]), (hi[0], lo[2], lo[0], lo[2]), (hi[0], hi[2], hi[0], lo[2]), (lo[0], lo[2], lo[0], hi[2])]
                bp = np.array([[(a, lo[1], b), (d, lo[1], e2), (d, hi[1], e2), (a, lo[1], b), (d, hi[1], e2), (a, hi[1], b)] for a, b, d, e2 in X]).reshape(-1, 3, 3)
                bP = (np.einsum('iab,tvb->itva', R, bp) + Q[:, None, None, :3, 3]) / 10; bP = plant(bP, np.zeros(bp.shape[0], int), 1, '壁'); bN = np.cross(bP[:, :, 1] - bP[:, :, 0], bP[:, :, 2] - bP[:, :, 0]); bN /= np.linalg.norm(bN, axis=-1, keepdims=True); mc = C.reshape(len(Q), -1, 3).mean(1); bC = np.round(srgb(mc) * 255)[:, None, None]
                emit(2, bP.reshape(-1, 3, 3), np.repeat(bN.reshape(-1, 3)[:, None], 3, 1), np.broadcast_to(bC, bP.shape).reshape(-1, 3, 3), np.full(len(bP) * 8, sf))
            elif '側溝' not in m['name']: k2 = keep & (th[:, 2] >= 2.2) & (th[:, 1] >= (.28 if timber else 1.2)); emit(2, P[k2], N[k2], C8[k2], sv[k2])
            stats[kind, 0] += keep.sum(); stats[kind, 1] += k1.sum()
# 斜めに継ぐ回廊の角を先に調べる（瓦でない部品のうち、角の外へ突き出た物を外すため）
CORN = {}
for kind in ('shisetsu', 'kizoku'):
    H0 = json.load(open(f'{EXP}/{kind}.json')); B0 = np.memmap(f'{EXP}/{kind}.bin', np.uint8, 'r'); G0 = {h['id']: h for h in H0 if h['k'] == 'g'}
    for m0 in H0:
        if m0['k'] != 'm' or m0.get('count') or m0.get('tex') != 'tile96-v2' or not m0['vis']: continue
        g0 = G0[m0['g']]; p0 = np.frombuffer(B0[g0['p'][0]:g0['p'][0] + g0['p'][1] * 4].tobytes(), '<f4').reshape(-1, 3)
        if not len(p0): continue
        i0 = np.frombuffer(B0[g0['i'][0]:g0['i'][0] + g0['i'][1] * 4].tobytes(), '<u4') if g0['i'] else np.arange(len(p0)); W0 = np.array(m0['mw']).reshape(4, 4).T
        P0 = ((p0[i0[:len(i0) // 3 * 3]] @ W0[:3, :3].T) + W0[:3, 3]).reshape(-1, 3, 3) / 10; cs0 = miter.miter(P0, [P0])[3]
        if cs0: CORN.setdefault(kind, []).extend(cs0)
print('斜めに継ぐ角', {k: len(v) for k, v in CORN.items()})
for k in ('shisetsu', 'jutaku', 'kizoku', 'bojo'): run(k); print(k, dict(stats), flush=True)

small = np.stack([cv2.resize(p, (2560, 3200), interpolation=cv2.INTER_AREA) for p in paint], -1); gzip.GzipFile(f'{OUT}/shikichi.gz', 'wb', 9, mtime=0).write(small.tobytes()); print('地面に塗った広さ', [(int((p > 0).sum() / 4), 'm2') for p in paint])
# 竜尾壇の旗は、風になびかせるので別に描く（src/world/hata.js）
H = json.load(open(f'{EXP}/shisetsu.json')); B = np.memmap(f'{EXP}/shisetsu.bin', np.uint8, 'r'); m = next(m for m in H if '竜尾壇の旗' in (m.get('name') or '')); g = next(q for q in H if q['k'] == 'g' and q['id'] == m['g'])
p, c = [np.frombuffer(B[g[k][0]:g[k][0] + g[k][1] * 4].tobytes(), '<f4').reshape(-1, 91, 3) for k in 'pc']; lo, hi = p.min(1) / 10, p.max(1) / 10
json.dump([[round(float(v), 4) for v in (*lo[i, :2], *hi[i, :2], lo[i, 2], *c[i, 0])] for i in range(len(p))], open(f'{OUT}/hata.json', 'w')); print('旗', len(p))
Q = np.concatenate(pillars).astype('f4'); np.save(f'{EXP}/hashira.npy', Q); print('当たりから外す柱', len(Q))
print('地面から浮いていた部品', feet[0], '　地面まで伸ばした', feet[1])
# ---- 棟・鴟尾・鬼瓦。全部の施設の部品が出そろってから、端の納まりを決める
def add(lod, q, c, sf, flat=False, dark=None):
    n = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]); g = np.linalg.norm(n, axis=1); ok = g > 1e-9; q = q[ok]; N = np.repeat((n[ok] / g[ok][:, None])[:, None], 3, 1) if flat else crease(roof.weld(q), q).reshape(-1, 3, 3); C = np.array(clay(c), float) * np.ones(q.shape)
    emit(lod, q, N, np.round(C if dark is None else C * dark[ok][:, None, None]), np.full(len(q), S[sf]))
def trim_at_corners(bars, found, corners):
    """斜めに継いだ角で、角の外の端まで通っていた回廊の大棟を角の中心で止め、外の端にあった鬼瓦を外す（東寺・西寺の南の角は、横の回廊が妻を出して通っていた）"""
    cut = drop = 0
    for cc, o, W, _ in corners:
        gone = set()
        for bi, b in enumerate(bars):
            mid = b[0]; r = abs(mid[:, [0, 2]] - cc)
            if (r < W / 2 + .6).all() and (r[:, int(np.ptp(mid[:, 0]) > np.ptp(mid[:, 2]))].max() > .3 or np.ptp(mid[:, 1]) > .3 or np.linalg.norm(mid[-1] - mid[0]) < 2 and np.ptp(mid[:, 1]) > .05): gone.add(bi); cut += 1; continue # 角の四角の中だけにある棟＝回廊の屋根が終わっていた所の妻の降り棟（屋根を延ばして継いだので、屋根の中に埋もれる）
            for ax, pp, oa in ((0, 2, o[0]), (2, 0, o[1])):
                if np.ptp(mid[:, ax]) < 1 or abs(mid[:, pp] - cc[1 if ax == 0 else 0]).max() > .5: continue
                c_ = cc[0 if ax == 0 else 1]
                if mid[:, ax].min() > c_ + W / 2 + .6 or mid[:, ax].max() < c_ - W / 2 - .6: continue # この角に届かない棟（同じ線の上にある、遠くの回廊の棟）
                u = (mid[:, ax] - cc[0 if ax == 0 else 1]) * oa
                if u.max() <= .05:
                    if u.max() > -(W / 2 + .6) and u.max() < -.05: # 角の手前で止まっていた棟（屋根が角の中心まで来ていなかった回廊）は、角の中心まで延ばす
                        o_ = np.argsort(u); mid = mid[o_]; e = mid[-1].copy(); e[ax] -= u.max() * oa; b[0] = np.r_[mid, [e]]; cut += 1
                    continue
                if u.min() > -.5: gone.add(bi); cut += 1; break
                o_ = np.argsort(u); mid, u = mid[o_], u[o_]; i = np.searchsorted(u, 0); w = -u[i - 1] / (u[i] - u[i - 1]); b[0] = np.r_[mid[:i], [mid[i - 1] + (mid[i] - mid[i - 1]) * w]]; cut += 1; break
        bars[:] = [b for bi, b in enumerate(bars) if bi not in gone]
        r = np.array([f[1][[0, 2]] - cc for f in found]).reshape(-1, 2); bad = (np.linalg.norm(r, axis=1) < W / 2 + 1.5) & (r @ o > 0) if o.any() else (abs(r) < W / 2 + .5).all(1) # T字では、角で終わっていた回廊の妻の鬼瓦
        drop += bad.sum(); found[:] = [f for f, x in zip(found, bad) if not x]
    print('斜めに継いだ角で止めた棟', cut, '外した鬼瓦', drop)
trim_at_corners(bars, found, [k for v in CORN.values() for k in v])
near_only = set() # 斜めに継いだ角の隅棟は近くの段だけに描く（遠くでは見えず、三角形の上限ちょうどの場面があった）
for ln, c in mitres: # 斜めに継いだ角の外側に、隅棟を載せる
    if ln is not None: near_only.add(len(bars)); bars.append([ln, .26, .40, c])
print('回廊の角を斜めに継いだ', len(mitres), [tuple(np.round(ln[0, [0, 2]], 1)) for ln, c in mitres if ln is not None])
roof.unbend(bars); sb = ornaments.stand(found, bars, roof.shorten); lines = []
for bi, (mid, h, w, c) in enumerate(bars):
    lat = mid[-1] - mid[0]; lat = np.array([-lat[2], lat[0]]) / np.hypot(lat[0], lat[2]); lines.append(roof.dots(mid[:-1], mid[1:], .5) + [0, h / 2, 0])
    for l in ((0,) if bi in near_only else (0, 1, 2)): q, dark = roof.ridge(mid, h, w, lat, l); add(l, q, c, '棟', l > 0, dark)
rows.tuck(lanes, np.concatenate([roof.dots(b[0][:-1], b[0][1:], .1) + [0, b[1] * .3, 0] for b in bars])); tips = [(*p, *t, b[1], b[2], b[3]) for b in bars for p, t in roof.ends(b)]; oni = ornaments.seat(found, tips, rows.ground(lanes, [t[:3] for t in tips]))
for b, t, w, h, d, c in oni:
    q = ornaments.slab(b, t, w, h, d); add(0, q, c, '焼き物')
    if h > .7: add(1, q, c, '焼き物')
for b, f, L, h, w, c in sb: add(0, ornaments.shibi(b, f, L, h, w, True), c, '焼き物'); q = ornaments.shibi(b, f, L, h, w, False); add(1, q, c, '焼き物'); add(2, q, c, '焼き物')

# ---- 葺き替えた棟の中に埋まっていた箱は捨て、そうでない瓦の箱は元どおり置く
ridge_at = cKDTree(np.concatenate(lines)); P, N, C8, th = (np.concatenate(x) for x in zip(*loose)); k = ridge_at.query(P.mean(1))[0] > .8
for cc, o, W, ylo in (x for v in CORN.values() for x in v): k &= ~((abs(P.mean(1)[:, [0, 2]] - cc) < W / 2 + .6).all(1) & (P.mean(1)[:, 1] > ylo - .3)) # 斜めに継いだ角で外した棟の芯
print('瓦の箱', len(k), '残す', k.sum()); P, N, C8, th = P[k], N[k], C8[k], th[k]; sv = np.full(len(P), S['瓦'])
emit(0, P, N, C8, sv); k = (th[:, 1] >= .28) & (th[:, 2] >= 2); emit(1, P[k], N[k], C8[k], sv[k])

# ---- 軒先と妻の瓦。1枚ずつの形は焼かず、置き場所だけを240mごとに書く（1枚12バイト）
def write_trims(Z):
    k = np.floor(Z[:, [0, 2]] / TILE).astype(int); n = 0
    for a, b in np.unique(k, axis=0):
        z = Z[(k == [a, b]).all(1)]; y0 = float(np.floor(z[:, 1].min())) + 200; d = np.zeros(len(z), np.dtype([('p', '<i2', 3), ('yaw', 'u1'), ('tilt', 'i1'), ('roll', 'i1'), ('kind', 'u1'), ('c', '<u2')])); z = z[np.argsort(z[:, 6], kind='stable')]
        d['p'] = np.round((z[:, :3] - [(a + .5) * TILE, y0, (b + .5) * TILE]) / (TILE / 20000)); d['yaw'] = np.round(z[:, 3] / (2 * np.pi) * 256).astype(int) & 255; d['tilt'] = np.clip(np.round(z[:, 4] / np.pi * 180), -120, 120); d['roll'] = np.clip(np.round(z[:, 5] / np.pi * 180), -120, 120); d['kind'] = z[:, 6]
        d['c'] = [tint.setdefault(CLAY.get(int(c), int(c)), len(tint)) for c in z[:, 7]]; raw = np.array([y0], '<f4').tobytes() + d.tobytes(); open(f'{OUT}/e_{a}_{b}.gz', 'wb').write(gzip.compress(raw, 7, mtime=0)); edges.append(f'{a}_{b}'); n += len(z)
    print('軒先・妻の瓦', n, np.bincount(Z[:, 6].astype(int)))
edges, tint = [], {}; Z = np.concatenate(trims); at = cKDTree([b + [0, h / 2, 0] for b, t, w, h, d, c in oni]); fish = cKDTree([b + f * L / 2 + [0, h / 2, 0] for b, f, L, h, w, c in sb])
E = np.array(tips); C = np.c_[roof.caps(E[:, :8]), E[:, 8]]; C = C[(at.query(C[:, :3])[0] > .9) & (fish.query(C[:, :3])[0] > 2.4) & (cKDTree(E[:, :3]).query(E[:, :3], k=2)[0][:, 1] > .8)] # 鬼瓦も鴟尾も無く、次の棟へも続かない端だけ、丸い瓦当を見せる
# 軒先・妻の瓦のうち、外側にもう屋根の面が続いている物は置かない＝屋根どうしの継ぎ目に並んだ瓦（回廊の角で、梯子のように突き出た。井内さん 2026-12-24）
# 本当の軒先なら、40cm 外側は空（下の屋根はずっと下）。外側 40cm に、高さ −15〜+60cm の面があれば継ぎ目
out = Z[:, :3] + np.c_[np.sin(Z[:, 3]), np.zeros(len(Z)), np.cos(Z[:, 3])] * .4; top = rows.ground(lanes, out.tolist())
seam = np.array([(lambda h: h is not None and h - z[1] > -.15)(top(q, .6)) for q, z in zip(out, Z[:, :3])]); print('軒先・妻の瓦　屋根の継ぎ目で外した', int(seam.sum()), '／', len(Z)); Z = Z[~seam]
inner = np.zeros(len(Z), bool)
for cc, o, W, _ in (x for v in CORN.values() for x in v): inner |= (abs(Z[:, [0, 2]] - cc) < W / 2 - .3).all(1) # 斜めに継いだ角の四角の中＝屋根が終わっていた所の妻の瓦
print('斜めに継いだ角の中の軒先・妻の瓦', int(inner.sum())); Z = Z[~inner]
write_trims(np.r_[Z[at.query(Z[:, :3])[0] > .55], C]) # 鬼瓦に突き刺さる瓦は置かない
ornaments.write(oni, OUT, lambda c: tint.setdefault(CLAY.get(c, c), len(tint)))
lane_cells = rows.write(lanes, OUT, TILE, lambda c: tint.setdefault(CLAY.get(c, c), len(tint)))
json.dump(dict(cells=edges, rows=lane_cells, tint=list(tint)), open(f'{OUT}/edges.json', 'w'), separators=(',', ':'))

# ---- 詰める：1頂点16バイト（位置2×3＋地面からの高さ2、向き1×3＋表面1、色1×3＋空き1）
index = {}; total = collections.Counter()
VT = np.dtype([('p', '<i2', 3), ('h', '<i2'), ('n', 'i1', 3), ('s', 'u1'), ('c', 'u1', 3), ('_', 'u1')])
def reduce(parts, lod, ox, oy, oz, unit): # → 三角形の角ごとの頂点（詰めた形）
    if lod == 2: # 朱の柱と相輪は細いので、ほかと同じずれを許すと消えてしまう。別に、細かく減らす
        fine = [((c := p[2][:, 0].astype(int))[:, 0] > 125) & (c[:, 1] < 95) | (abs(c - GOLD).max(1) < 4) for p in parts]; cut = lambda k: [tuple(a[m if k else ~m] for a in p) for p, m in zip(parts, fine) if (m if k else ~m).any()]
        return np.concatenate([reduce_(q, 2, ox, oy, oz, unit, e) for q, e in ((cut(0), ERR[2]), (cut(1), .06)) if q])
    return reduce_(parts, lod, ox, oy, oz, unit, ERR.get(lod))
def reduce_(parts, lod, ox, oy, oz, unit, err):
    P, N, C, s = (np.concatenate([p[i] for p in parts]) for i in range(4)); v = np.zeros(len(P) * 3, VT); q = P.reshape(-1, 3)
    v['p'] = np.clip(np.round((q - [ox, oy, oz]) / unit), -32767, 32767); v['s'] = np.repeat(s, 3); v['c'] = C.reshape(-1, 3); v['_'] = 255
    if not lod: v['n'] = np.round(N.reshape(-1, 3) * 127)
    else: # 形のずれを ERR 以内に保って三角形を減らし、向きを付け直す
        u, inv = np.unique(v.view('V16'), return_inverse=True); u = u.reshape(-1).view(VT); src = np.ascontiguousarray(inv.reshape(-1).astype('u4')); dst = np.empty_like(src); pos = np.ascontiguousarray(u['p'].astype('f4') * unit)
        k = mo.simplify(dst, src, pos, target_index_count=0, target_error=err, options=mo.SIMPLIFY_ERROR_ABSOLUTE); f = dst[:k].astype(np.int64); v = u[f].copy(); q = pos[f] + [ox, oy, oz]
        if k: v['n'] = np.round(crease(f.reshape(-1, 3), pos[f].reshape(-1, 3, 3)) * 127)
    v['h'] = np.clip(np.round((q[:, 1] - ground(q[:, 0], q[:, 2])) * 100), -32767, 32767) if len(v) else 0
    return v
def pack(v, ranges): # 同じ頂点をまとめ、使う順に並べ、要素ごとの差分にして gzip
    u, inv = np.unique(v.view('V16'), return_inverse=True); seq = inv.reshape(-1); _, first = np.unique(seq, return_index=True); o = seq[np.sort(first)]; order = np.empty(len(u), np.int64); order[o] = np.arange(len(o)); f = order[seq]; u = u.reshape(-1)[o]
    pk = u.view(np.uint8).reshape(-1, 16); sh = np.frombuffer(pk[:, :8].tobytes(), '<i2').reshape(-1, 4); dl = np.diff(sh, axis=0, prepend=np.zeros((1, 4), '<i2')).astype('<i2').view(np.uint8).reshape(-1, 8); db = np.diff(pk[:, 8:15], axis=0, prepend=np.zeros((1, 7), 'u1')).astype('u1')
    di = np.diff(f, prepend=0); zz = ((di << 1) ^ (di >> 63)).astype('<u4').view(np.uint8).reshape(-1, 4)
    return gzip.compress(np.array([len(u), len(f), len(ranges), 0, *ranges], '<u4').tobytes() + dl.T.tobytes() + db.T.tobytes() + zz[:, :3].T.tobytes(), 7, mtime=0), len(u), len(f)
def write(name, v, ranges, origin, ys):
    z, nu, nf = pack(v, ranges); open(f'{OUT}/{name}.bin.gz', 'wb').write(z); index[name] = [*origin, *ys]; l = name[0]
    total[l + ' 三角形'] += nf // 3; total[l + ' gz'] += len(z); total[l + ' GPU'] += nu * 16 + nf * 4; total[l + ' 枚'] += 1
low = lambda parts: float(np.floor(min(p[0][..., 1].min() for p in parts))) + 200; high = lambda parts: round(float(max(p[0][..., 1].max() for p in parts)), 1)
for lod in (0, 1):
    for (a, b), parts in sorted(tiles[lod].items()):
        o = ((a + .5) * TILE, low(parts), (b + .5) * TILE, TILE / 20000); v = reduce(parts, lod, *o)
        if len(v): write(f'{lod}_{a}_{b}', v, [], o, [o[1] - 200, high(parts)])
big = collections.defaultdict(list); n = int(FAR / TILE)
for (a, b), parts in tiles[2].items(): big[a // n, b // n].append(((b % n) * n + a % n, parts))
for (a, b), subs in sorted(big.items()): # 遠は960mで1枚。中身を240mのマス16個の順に並べ、近づいたマスだけ抜けるようにする
    al = [p for _, ps in subs for p in ps]; o = ((a + .5) * FAR, low(al), (b + .5) * FAR, FAR / 60000); D = dict(subs); vs, ranges, at = [], [], 0
    for i in range(n * n):
        v = reduce(D[i], 2, *o) if i in D else np.zeros(0, VT); vs.append(v); ranges += [at, len(v)]; at += len(v)
    v = np.concatenate(vs)
    if len(v): write(f'2_{a}_{b}', v, ranges, o, [o[1] - 200, high(al)])
print({k: int(v) for k, v in total.items()})
json.dump(index, open(f'{OUT}/tiles.json', 'w'), separators=(',', ':'))
