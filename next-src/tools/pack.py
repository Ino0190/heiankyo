"""公開用の一式を作る。区画ごとの小さなファイルを束ねて、ファイルの数を減らす（GitHub の画面から上げやすくする）。

  python3 tools/pack.py <出力先>

- 区画（240m）ごとの 0_・1_（建物と地面）、w_（歩ける床）、e_・r_（瓦）を、960m四方ごとに data/p_A_B.bin へ並べる
- 屋根の高さ y_ は、鞠の童で飛ぶ時などにしか読まないので、別の束 data/y_A_B.bin に分ける
- 遠景の 2_ は起動時に全部読むので、data/far.bin に1つにまとめる
- data/packs.json に「元の名前 -> [束, 始まり, 長さ]」を書く。中身は元の gzip のまま（作り直さない）
- index.html は <html data-packs> にして、src/core.js の bytes() が束から切り出すようにする
- src は src-<中身の印>/ に置く（公開した版ごとに名前が変わる）
- それ以外（src・vendor・data の設定・人と木の形）はそのまま写す。tools・baseline などは入れない
手元の data/ は変えない。"""
import hashlib
import json
import os
import re
import shutil
import sys

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
out = os.path.abspath(sys.argv[1])
if os.path.exists(out) and os.listdir(out):
    sys.exit('出力先が空ではありません: ' + out)
# 区画ごとのデータは大きいので git に入れていない（.gitignore）。そのため git の一覧ではなく、フォルダの中を直接見る
files = ['index.html']
for top in ('src', 'vendor', 'data'):
    for d, _, fs in os.walk(os.path.join(root, top)):
        files += [os.path.relpath(os.path.join(d, f), root).replace(os.sep, '/') for f in fs if not f.startswith('.')]
files = sorted(f for f in files if f != 'data/packs.json')
# 歩ける床（w_）があるのに tiles.json に印が無いと、壁を通り抜け、橋も渡れなくなる。bake.py のあとに bake_land.py を忘れた時に起きる
mark = {n for n, v in json.load(open(os.path.join(root, 'data/tiles.json'))).items() if len(v) > 6 and v[6]}
if not mark or mark != {'0_' + f[7:-3] for f in files if f.startswith('data/w_')}:
    sys.exit('歩ける床の印が tiles.json と合いません。bake.py のあとに bake_land.py を動かしてください')
cell = re.compile(r'data/([012werqy])_(-?\d+)_(-?\d+)(\.bin)?\.gz$')
groups, loose = {}, []
for f in files:
    m = cell.match(f)
    if not m:
        loose.append(f)
        continue
    k, a, b = m.group(1), int(m.group(2)), int(m.group(3))
    groups.setdefault('far.bin' if k == '2' else f"{'y' if k == 'y' else 'p'}_{a // 4}_{b // 4}.bin", []).append(f)
LIMIT = 8_000_000  # GitHub の画面から上げると、8.5MB を超えるファイルはエラーになる（井内さん 2026-12-23）
split = {}
for pack, fs in groups.items():
    part, size, n = [], 0, 1
    for f in fs:
        z = os.path.getsize(os.path.join(root, f))
        assert z <= LIMIT, f
        if part and size + z > LIMIT:
            split[pack if n == 1 else pack.replace('.bin', f'-{n}.bin')] = part
            part, size, n = [], 0, n + 1
        part.append(f)
        size += z
    split[pack if n == 1 else pack.replace('.bin', f'-{n}.bin')] = part
groups = split
for f in loose:
    assert os.path.getsize(os.path.join(root, f)) <= LIMIT, f
# 公開のたびに src の置き場所の名前を変える。ブラウザに残った前の版と新しい版の部品が混ざって、直した所が出ないのを防ぐ（--kari を付けると、確かめ用に src のまま）
if '--kari' in sys.argv:
    SRC = 'src'
else:
    h = hashlib.sha1()
    for f in loose:
        if f.startswith('src/'):
            h.update(f.encode() + open(os.path.join(root, f), 'rb').read())
    SRC = 'src-' + h.hexdigest()[:8]
index = {}
os.makedirs(os.path.join(out, 'data'))
for pack, fs in sorted(groups.items()):
    o = 0
    with open(os.path.join(out, 'data', pack), 'wb') as w:
        for f in fs:
            b = open(os.path.join(root, f), 'rb').read()
            w.write(b)
            index[f[5:]] = [pack, o, len(b)]
            o += len(b)
for f in loose:
    d = os.path.join(out, SRC + f[3:] if f.startswith('src/') else f)
    os.makedirs(os.path.dirname(d), exist_ok=True)
    if f == 'index.html':
        s = open(os.path.join(root, f), encoding='utf-8').read()
        assert s.count('<html lang="ja">') == 1
        open(d, 'w', encoding='utf-8').write(s.replace('<html lang="ja">', '<html lang="ja" data-packs>').replace('"src/main.js"', f'"{SRC}/main.js"'))
    else:
        shutil.copy2(os.path.join(root, f), d)
json.dump(index, open(os.path.join(out, 'data', 'packs.json'), 'w'), separators=(',', ':'))
n = sum(len(fs) for fs in groups.values())
big = max(os.path.getsize(os.path.join(out, 'data', p)) for p in groups)
print(f'{len(files)} ファイル -> {len(loose) + len(groups) + 1} ファイル（{n} 個を {len(groups)} 個の束に。いちばん大きい束 {big / 1e6:.1f}MB）')
