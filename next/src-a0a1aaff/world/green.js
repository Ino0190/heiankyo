import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from '../core/core.js';
import { gunzip } from '../core/core.js';
import { AVENUE, TREES } from '../core/ledger.js';
import { willow, tuft } from './plants.js';
import { MAT } from '../presentation/materials.js';
import { scatter } from '../presentation/scatter.js';
import { openAt } from './water.js';
import { Y } from './terrain.js';
/* 草木：場所・高さ・種類は data/trees.gz（今の版の配置のまま）。ここが描くのは、遠くの柳と草。桜・松・雑木・藪は treeshapes.js が今の版の形で描く */
export let yabu = []; // 藪・低い茂みの場所。形は treeshapes.js が葉の板で描く
export async function load() {
  const b = await gunzip('trees.gz'),
    t = new Float32Array(b.buffer, 0, b.length / 4),
    kinds = [[], [], [], [], []],
    H = [7.6, 7.0, 7.4, 7.0, 1.0]; // H=形のもとの高さ
  for (let i = 0; i < t.length; i += 4) {
    const k = floor(t[i + 3]), // 小数の2倍＝地面から庭までの高さ（bake_land.py）
      up = (t[i + 3] - k) * 2;
    kinds[k].push({ x: t[i], z: t[i + 1], y: Y(t[i], t[i + 1]) + up, s: t[i + 2] / H[k], r: hash(t[i], t[i + 1]) * 6.28 });
  }
  scatter(
    kinds[0],
    [
      [willow(330, 4, 0.24), 40],
      [willow(130, 3, 0.36), 150],
      [willow(54, 2, 0.6), TREES.dot],
      [willow(27, 1, 1.05), 1e9],
    ],
    MAT.柳,
    { cell: 93, wide: 600, join: 1800, sky: [0, 380, TREES.dot, 1e9] },
  );
  yabu = kinds[4];
  const grass = [];
  for (let i = 0; i < 15000; i++) {
    const s = i % 2 ? 1 : -1,
      q = hash(i, 61);
    grass.push({ x: s * (38 - q * q * 12), z: AVENUE.from + 16 + hash(i, 62) * 3800, s: 0.7 + hash(i, 63) * 1.1, r: i });
  }
  scatter(grass.filter((g) => !openAt(g.x, g.z)), [[tuft(9), 75]], MAT.草, { cell: 62, shadow: false });
}
