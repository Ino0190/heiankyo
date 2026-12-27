"""屋根の高さの表を焼く。bake.py と bake_land.py のあとに動かす（gcc が要る）。
使い方: python3 tools/bake_yane.py <data> <exp>  → data/y_A_B.gz
鞠の童が屋根に降りるのと、うしろから見る目が建物にめり込まないために使う（src/world/yane.js）。
0.5m のマスごとに、いちばん高い面と、床から1.9m より上でいちばん低い面（軒裏・天井）を、10cm 単位の16ビットで持つ（低い面は、軽くするため20cm刻みに丸める）。
数は、区画のいちばん低い所（tiles.json の5つ目）より50m下を0とし、0＝何も無い。横の差分にして、上位と下位のバイトを分ける"""
import sys, os, json, gzip, glob, subprocess, tempfile, numpy as np
from multiprocessing import Pool
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hashira import Posts
OUT = sys.argv[1]; POST = Posts(f'{sys.argv[2]}/hashira.npy'); HERE = os.path.dirname(os.path.abspath(__file__)); N = 480
IDX = json.load(open(f'{OUT}/tiles.json')); EXE = os.path.join(tempfile.gettempdir(), 'bake_yane')
def tile(k):
    f = f'{OUT}/0_{k[0]}_{k[1]}.bin.gz'
    if not os.path.exists(f): return None
    b = gzip.open(f).read(); nv, ni = np.frombuffer(b[:8], '<u4'); o = 16 + 4 * int(np.frombuffer(b[8:12], '<u4')[0]); dl = np.frombuffer(b[o:o + nv * 8], np.uint8).reshape(8, nv).T; o += nv * 15
    v = np.cumsum(np.ascontiguousarray(dl).view('<i2').reshape(-1, 4), axis=0, dtype='<i2'); z = np.frombuffer(b[o:o + ni * 3], np.uint8).reshape(3, ni).astype(np.int64); z = z[0] | z[1] << 8 | z[2] << 16
    i = np.cumsum((z >> 1) ^ -(z & 1)).reshape(-1, 3); ox, oy, oz, u = IDX[f'0_{k[0]}_{k[1]}'][:4]; w = v.astype('f4'); w[:, :3] *= u; w[:, :3] += np.array([ox, oy, oz], 'f4'); w[:, 3] /= 100
    return w[i][~POST(w[i][:, :, :3])]
def one(k):
    lo = np.array([k[0], k[1]]) * 240.; P = []
    for da in (-1, 0, 1): # 隣の区画からはみ出した軒も拾う
        for db in (-1, 0, 1):
            T = tile((k[0] + da, k[1] + db))
            if T is None: continue
            m = (T[:, :, 0].max(1) >= lo[0]) & (T[:, :, 0].min(1) <= lo[0] + 240) & (T[:, :, 2].max(1) >= lo[1]) & (T[:, :, 2].min(1) <= lo[1] + 240); P.append(T[m])
    P = np.concatenate(P); P[:, :, 0] -= lo[0]; P[:, :, 2] -= lo[1]
    w = f'{OUT}/w_{k[0]}_{k[1]}.gz'; fl = np.frombuffer(gzip.open(w).read(), np.uint8).astype('f4') * .015 if os.path.exists(w) else np.zeros(N * N, 'f4'); fl = np.where(fl > 3.8, 0, fl).astype('<f4')
    r = np.frombuffer(subprocess.run([EXE], input=np.int32(len(P)).tobytes() + fl.tobytes() + P.astype('<f4').tobytes(), capture_output=True, check=True).stdout, '<f4').reshape(2, N, N)
    oy = IDX[f'0_{k[0]}_{k[1]}'][4] - 50; q = np.where(np.abs(r) > 1e8, 0, np.clip(np.round((r - oy) * 10), 1, 65535)).astype('<u2'); q[1] &= 0xfffe
    if not q.any(): return k, 0, 0
    d = np.diff(q, axis=2, prepend=np.zeros((2, N, 1), '<u2')).astype('<u2'); s = np.concatenate([(d & 255).astype(np.uint8).ravel(), (d >> 8).astype(np.uint8).ravel()]).tobytes(); z = gzip.compress(s, 9, mtime=0); open(f'{OUT}/y_{k[0]}_{k[1]}.gz', 'wb').write(z)
    return k, len(z), float((r[0] - IDX[f'0_{k[0]}_{k[1]}'][4]).max())
if __name__ == '__main__':
    subprocess.run(['gcc', '-O3', '-march=native', '-ffast-math', '-o', EXE, f'{HERE}/bake_yane.c', '-lm'], check=True)
    for f in glob.glob(f'{OUT}/y_*.gz'): os.remove(f)
    ks = sorted(tuple(map(int, os.path.basename(f)[2:-7].split('_'))) for f in glob.glob(f'{OUT}/0_*.bin.gz'))
    with Pool(2) as p: R = p.map(one, ks, 4)
    print('屋根の表', len([r for r in R if r[1]]), '枚', sum(r[1] for r in R) / 1e6, 'MB', 'いちばん大きい', max(R, key=lambda r: r[1])[:2], '高い所', sorted(R, key=lambda r: -r[2])[:5])
