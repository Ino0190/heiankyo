"""名前のある人の「1日」を焼く。位置も道も先に決めておき、ゲーム中は時刻から引くだけにする。
使い方: python3 tools/bake_people.py <exp> <data>   （exp/people_raw.json は tools/export_people.mjs が作る。bake_land.py のあとに動かす）
出すもの: data/people.json、data/where.gz"""
import sys, json, gzip, heapq, collections, numpy as np, cv2
EXP, OUT = sys.argv[1], sys.argv[2]
RAW = json.load(open(f'{EXP}/people_raw.json')); PL = json.load(open(f'{OUT}/places.json')); W = RAW['where']
SPEED = 1.3 * 20 * 60 # 都の1時間（実時間20分）に歩ける距離(m)
ALIAS = {'suzakuGateApron': 'suzakumon', '施薬院': 'seyakuin', '式部省': 'shikibu'}; SPOT = {'kemari': (-39., 526.)}
REST = {'寝る', '家', '宿', '宿所', '長屋', '寮', '坊'} # 家に入っている間は姿を出さない
LOOK = {'官': '官人 家司 検非違使 火長 車副 暦生 衛士'.split(), '女': '女 女房 母 老女 北の方 乳母 姫君 介添えの女'.split()} # 形は3つだけ。ほかは「庶」

# ---- 歩ける床（0.5m）と道（2.5m）
maps = {}
def floor_ok(x, z):
    a, b = int(np.floor(x / 240)), int(np.floor(z / 240)); k = (a, b)
    if k not in maps:
        try: maps[k] = np.frombuffer(gzip.open(f'{OUT}/w_{a}_{b}.gz').read(), np.uint8).reshape(480, 480)
        except FileNotFoundError: maps[k] = None
    m = maps[k]; return m is None or m[int((z - b * 240) * 2), int((x - a * 240) * 2)] != 255
def roomy(x, z, r=.5): return all(floor_ok(x + i, z + j) for i in (-r, 0, r) for j in (-r, 0, r))
road = cv2.imread(f'{OUT}/city.png')[:, :, 2] > 128
def on_road(x, z): i, j = int((z + 1280) / 2.5), int((x + 2560) / 2.5); return 0 <= i < road.shape[0] and 0 <= j < road.shape[1] and road[i, j]
seed = lambda s: np.random.default_rng(int.from_bytes(s.encode()[-7:], 'little'))
def reach_road(x, z):
    """囲いの中に閉じこめられていないか：歩いて道まで出られるか"""
    s = (int(round(x / 2)), int(round(z / 2))); q, got = collections.deque([s]), {s}
    while q and len(got) < 6000:
        c = q.popleft()
        if on_road(c[0] * 2, c[1] * 2): return True
        for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            d = (c[0] + dx, c[1] + dz)
            if d not in got and floor_ok(d[0] * 2, d[1] * 2) and floor_ok(d[0] * 2 - dx, d[1] * 2 - dz): got.add(d); q.append(d)
    return False
taken = []
def spot(cx, cz, who, near=3., far=30.):
    """cx,cz のそばの、立てる場所。人どうしは1.5m以上あける"""
    g = seed(who)
    for reach in (far, far * 2, far * 4):
        for _ in range(400):
            r, t = g.uniform(near, reach), g.uniform(0, 2 * np.pi); x, z = cx + r * np.cos(t), cz + r * np.sin(t)
            if roomy(x, z) and all((x - a) ** 2 + (z - b) ** 2 > 2.25 for a, b in taken) and reach_road(x, z): taken.append((x, z)); return x, z
    return cx, cz

# ---- ここはどこか（20mのマスごとの印）
cell = np.array(W['cell']).reshape(W['h'], W['w']); has = collections.defaultdict(list)
for i, names in enumerate(W['names']):
    for n in names: has[n].append(i)
def tags(x, z): i, j = int((z - W['z0']) / W['size']), int((x - W['x0']) / W['size']); return W['names'][cell[i, j]] if 0 <= i < W['h'] and 0 <= j < W['w'] else []
def nearest(tag, x, z):
    q = np.argwhere(np.isin(cell, has[tag])); p = np.c_[W['x0'] + (q[:, 1] + .5) * W['size'], W['z0'] + (q[:, 0] + .5) * W['size']]; return p[np.hypot(p[:, 0] - x, p[:, 1] - z).argmin()]

# ---- 道のり。2mのマスを、道は安く・空き地は高く・壁は通れない、で探す
def route(a, b):
    G = 2.; q = lambda p: (int(round(p[0] / G)), int(round(p[1] / G))); s, t = q(a), q(b); best, back, heap = {s: 0.}, {}, [(0., s)]; done = set(); n = 0
    while heap:
        _, c = heapq.heappop(heap)
        if c in done: continue
        if c == t: break
        done.add(c); n += 1
        if n > 3000000: return None
        for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            d = (c[0] + dx, c[1] + dz)
            if d in done: continue
            x, z = d[0] * G, d[1] * G
            if d != t and not (floor_ok(x, z) and floor_ok(x - dx * .7, z - dz * .7) and floor_ok(x - dx * 1.3, z - dz * 1.3)): continue
            g = best[c] + G * np.hypot(dx, dz) * (1 if on_road(x, z) else 2.5)
            if g < best.get(d, 1e18): best[d] = g; back[d] = c; heapq.heappush(heap, (g + G * np.hypot(d[0] - t[0], d[1] - t[1]), d))
    else: return None
    p = [t]
    while p[-1] != s: p.append(back[p[-1]])
    p = np.array(p[::-1], float) * G; p[0], p[-1] = a, b; keep = np.zeros(len(p), bool); keep[[0, -1]] = True; st = [(0, len(p) - 1)]
    while st: # まっすぐな所の点を省く
        i, j = st.pop()
        if j - i < 2: continue
        v = p[j] - p[i]; d = abs((p[i + 1:j] - p[i]) @ np.array([-v[1], v[0]])) / (np.hypot(*v) + 1e-9); k = i + 1 + int(d.argmax())
        if d.max() > 1.2: keep[k] = True; st += [(i, k), (k, j)]
    return p[keep]

# ---- その日の予定。段の5つめは条件（east=東市の日、west=西市の日、rain、cloudy、fullMoon、serial:話の進み）。時刻が入る段のうち、条件の合う最初の段を使う
# 元の marketDay・offDay は「段の場所から見た」書き方が混ざっているので、どちらの市の日かに直してそろえる
market = lambda c, place: ('west' if place == 'westMarket' or c == 'offDay' else 'east') if c in ('marketDay', 'offDay') else c
def day_of(plan, on):
    ok = [d for d in plan if not d[6] or d[6] in on]; cuts = sorted({h % 24 for d in ok for h in d[:2]}); inside = lambda d, h: d[0] <= h < d[1] if d[0] < d[1] else h >= d[0] or h < d[1]
    return [next((d for d in ok if inside(d, h + 1e-3)), None) for h in cuts]
DAYS = [{m, *w, *f} for m in ('east', 'west') for w in ((), ('rain',), ('cloudy',)) for f in ((), ('fullMoon',))]
out, stat, bad, unknown, routes, seen, trips, holes = [], collections.Counter(), [], [], [], {}, {}, 0
for p in RAW['people']:
    b = p['bind'] or {}; old = next((RAW['old'][h][p['id']] for h in ('10', '14', '6', '18', '22') if p['id'] in RAW['old'].get(h, {})), None)
    if old: home, how = old, '今の版の実際の位置'
    elif b.get('x') is not None: home, how = (b['x'] / 10, b['z'] / 10), '台帳の座標'
    elif b.get('at') in PL: q = PL[b['at']]; home, how = (q['x'], q['z']), '台帳の地点のそば'
    else:
        k = next((k for k in (ALIAS.get(d[2], d[2]) for d in p['day']) if k in SPOT or k in PL or has.get(k)), None); q = PL.get(k)
        if k is None: unknown.append(f"{p['name']}（{b.get('interior') or b.get('key') or '?'}）"); continue # 室内の人と、牛車のお供。室内と車列ができてから
        home, how = SPOT.get(k) or (q and ((q['x'], q['z']))) or tuple(nearest(k, 0, 1500)), '予定の場所のそば'
    if how in ('今の版の実際の位置', '台帳の座標') and roomy(*home): taken.append(tuple(home))
    else: home = spot(*home, p['id'], 0 if how == '台帳の座標' else 2)
    stat[how] += 1; at = {}; spots = []; plan = []
    for f, t, place, doing, *cond in p['day']:
        k = ALIAS.get(place, place)
        if k not in at:
            if k in ('any', 'street') or k in tags(*home): at[k] = home
            elif k in SPOT: at[k] = spot(*SPOT[k], p['id'] + k)
            elif k in PL: q = PL[k]; at[k] = spot(*((q['x'], q['z'])), p['id'] + k)
            elif has.get(k): at[k] = spot(*nearest(k, *home), p['id'] + k)
            else: bad.append((p['id'], place)); at[k] = home
        xz = [round(float(v), 1) for v in at[k]]
        if xz not in spots: spots.append(xz)
        plan.append([f, t, spots.index(xz), doing, k, 1 if doing in REST else 0, market(cond[0], place) if cond else ''])
    ways = {}; serial = {d[6] for d in plan if d[6].startswith('serial:')} or {''}
    for on in DAYS:
        for v in serial:
            day = day_of(plan, on | {v}); holes += None in day
            for a, c in zip(day, day[1:] + day[:1]):
                if not a or not c or a[2] == c[2]: continue
                A, B = tuple(spots[a[2]]), tuple(spots[c[2]])
                if (A, B) not in seen:
                    if seen.get((B, A), -1) >= 0: g = routes[seen[B, A]][::-1]
                    else:
                        g = route(A, B)
                        if g is None: bad.append((p['id'], a[4] + '→' + c[4] + ' 道が見つからない')); seen[A, B] = -1; continue # 囲いの中などで道が無い。歩く姿は出さず、時刻が来たら向こうに居る
                    seen[A, B] = len(routes); routes.append(np.asarray(g))
                if seen[A, B] < 0: continue
                ways[f'{a[2]}>{c[2]}'] = seen[A, B]; trips[p['id'], a[2], c[2]] = ((a[1] - a[0]) % 24, seen[A, B])
    out.append(dict(id=p['id'], name=p['name'], who=p['who'], age=p.get('age'), look=next((k for k, v in LOOK.items() if p['who'] in v), '庶'), spots=spots, plan=plan, ways=ways, **({'appear': p['appear']['from']} if p.get('appear') else {})))
L = [float(np.hypot(*np.diff(r, axis=0).T).sum()) for r in routes]; late = [(k[0], round(L[r]), h) for k, (h, r) in trips.items() if L[r] / SPEED > h]
json.dump(dict(speed=1.3, hourSeconds=1200, people=out, routes=[[[round(float(c), 1) for c in p] for p in r] for r in routes]), open(f'{OUT}/people.json', 'w'), ensure_ascii=False, separators=(',', ':'))
# 暦と天気は tools/export_calendar.mjs が data/calendar.json.gz に書き出す（days.json は使わない）
open(f'{OUT}/where.gz', 'wb').write(gzip.compress(json.dumps(W, ensure_ascii=False, separators=(',', ':')).encode(), 9, mtime=0))
print('人', len(out), dict(stat), '\n動く人', sum(bool(q['ways']) for q in out), '　道', len(routes), '本　長さm 中央', round(np.median(L)), '最長', round(max(L)), '\n前の予定の時間より長くかかる移動', late, '\n予定の空き', holes, '\n形', dict(collections.Counter(q['look'] for q in out)), '\n決められなかった', bad, '\nまだ置けない人', unknown)
