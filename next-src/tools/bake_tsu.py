"""鳥羽津の港と南の村の船着場の形を小さくする。 python3 tools/bake_tsu.py <export_fune.mjs の出力先> <data>
1点＝場所 int16×3（cm。原点からのずれ）＋向き int8×3＋色 uint8×3（2乗すると明るさ）。村の船着場を先に並べる → data/tsu.gz。壁と床の範囲は data/tsu.json"""
import gzip, json, sys, numpy as np
src, out = sys.argv[1:3]
v = np.fromfile(src + '/tsu.bin', '<f4').reshape(-1, 9)
mura = v[:, 2] < 7000
J = json.load(open(src + '/tsu.json'))
bufs, parts = [], []
for name, w in (('mura', v[mura]), ('tsu', v[~mura])):
    o = np.round((w[:, :3].min(0) + w[:, :3].max(0)) / 2)
    n = w[:, 3:6] / np.maximum(1e-6, np.linalg.norm(w[:, 3:6], axis=1, keepdims=True))
    bufs += [np.round((w[:, :3] - o) * 100).astype('<i2').tobytes(), np.round(n * 127).astype('i1').tobytes(), np.round(np.sqrt(np.clip(w[:, 6:9], 0, 1)) * 255).astype('u1').tobytes()]
    parts.append({'name': name, 'at': o.tolist(), 'n': len(w)})
raw = b''.join(bufs)
open(out + '/tsu.gz', 'wb').write(gzip.compress(raw, 9, mtime=0))
json.dump({'parts': parts, **J}, open(out + '/tsu.json', 'w'), ensure_ascii=False)
print(parts, len(raw), len(gzip.compress(raw, 9)))
