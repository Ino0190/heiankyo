"""公開用の一式を作る。区画ごとの小さなファイルを束ねて、ファイルの数を減らす（GitHub の画面から上げやすくする）。

  python3 tools/pack.py <一式の出力先>
  python3 tools/pack.py <差分の出力先> --changes-from <公開済みのnextディレクトリ または GitHubの再帰ツリーJSON>
  差分は 01/next、02/next … に入る。各回の next をリポジトリの一番上にアップロードする。
  同じ内容のファイルは省く。各回はフォルダ込みで99項目まで。入口の index.html は最後。

- 区画（240m）ごとの 0_・1_（建物と地面）、w_（歩ける床）、e_・r_（瓦）を、960m四方ごとに data/p_A_B.bin へ並べる
- 屋根の高さ y_ は、鞠の童で飛ぶ時などにしか読まないので、別の束 data/y_A_B.bin に分ける
- 遠景の 2_ は起動時に全部読むので、data/far.bin に1つにまとめる
- data/packs.json に「元の名前 -> [束, 始まり, 長さ]」を書く。中身は元の gzip のまま（作り直さない）
- index.html は <html data-packs> にして、src/core.js の bytes() が束から切り出すようにする
- 公開用のコードは既存の src-a0a1aaff/ を固定して使う。--kari は従来どおり src/。
- それ以外（src・vendor・data の設定・人と木の形）はそのまま写す。tools・baseline などは入れない
手元の data/ は変えない。"""
import argparse
import hashlib
import json
import os
import re
import sys
from pathlib import Path

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
args.add_argument('output', type=Path)
args.add_argument('--changes-from', type=Path, metavar='PUBLISHED')
args.add_argument('--kari', action='store_true')
options = args.parse_args()
out = options.output.resolve()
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
# This directory is already deployed. Its suffix is retained as a permanent name.
SRC = 'src' if options.kari else 'src-a0a1aaff'
baseline = options.changes_from
blobs = None
if baseline is not None:
    if baseline.is_file():
        tree = json.loads(baseline.read_text(encoding='utf-8'))
        if tree.get('truncated') is not False:
            sys.exit('比較用の GitHub ツリーは recursive=1 の完全な一覧を指定してください')
        blobs = {e['path']: e['sha'] for e in tree['tree'] if e['type'] == 'blob'}
        if 'next/index.html' not in blobs:
            sys.exit('比較用ツリーに next/index.html がありません')
    elif not (baseline / 'data/packs.json').is_file() or not (baseline / 'index.html').is_file():
        sys.exit('比較元には公開済みの next ディレクトリを指定してください')


def unchanged(name, content):
    if baseline is None:
        return False
    if blobs is not None:
        header = f'blob {len(content)}\0'.encode()
        return blobs.get('next/' + name) == hashlib.sha1(header + content).hexdigest()
    previous = baseline / name
    return previous.is_file() and previous.stat().st_size == len(content) and previous.read_bytes() == content


def packed_files():
    index = {}
    for pack, members in sorted(groups.items()):
        content = bytearray()
        for member in members:
            data = (Path(root) / member).read_bytes()
            index[member[5:]] = [pack, len(content), len(data)]
            content.extend(data)
        yield 'data/' + pack, bytes(content)
    yield 'data/packs.json', json.dumps(index, separators=(',', ':')).encode()
    for name in loose:
        if name == 'index.html':
            continue
        dest = SRC + name[3:] if name.startswith('src/') else name
        yield dest, (Path(root) / name).read_bytes()
    html = (Path(root) / 'index.html').read_text(encoding='utf-8')
    assert html.count('<html lang="ja">') == 1 and html.count('"src/main.js"') == 1
    html = html.replace('<html lang="ja">', '<html lang="ja" data-packs>')
    yield 'index.html', html.replace('"src/main.js"', f'"{SRC}/main.js"').encode()


# The same relative names are used for a full build and every overlay.
out.mkdir(parents=True, exist_ok=True)
count, batch = 0, 1
entries = set()
for name, content in packed_files():
    if len(content) > LIMIT:
        sys.exit(f'8MB を超えています: {name}')
    if unchanged(name, content):
        continue
    relative = Path(name)
    if baseline is not None:
        relative = Path('next') / relative
        needed = {relative, *(p for p in relative.parents if p != Path('.'))}
        if len(entries | needed) > 99:
            batch += 1
            entries.clear()
        entries.update(needed)
        relative = Path(f'{batch:02d}') / relative
    dest = out / relative
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(content)
    count += 1
print(f'{count} ファイルを出力しました。' + (f' アップロード {batch if count else 0} 回。' if baseline is not None else ''))
