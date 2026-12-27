import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from '../core/core.js';
import { gunzip } from '../core/core.js';
import { AVENUE, TREES } from '../core/ledger.js';
import { willow, crown, tuft, bush } from './plants.js';
import { MAT, farTree } from '../presentation/materials.js';
import { scatter } from '../presentation/scatter.js';
import { openAt } from './water.js';
import { Y } from './terrain.js';
/* 草木：場所・高さ・種類は data/trees.gz（今の版の配置のまま）。柳・藪・草は新しい土台の形。
   桜・松・雑木は、TREES.near より近い1本だけ treeshapes.js が今の版の形（葉の板）で描き、ここの丸い塊はそこで潰す（MAT.遠木） */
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
  const T = (hue, tall) => [
    [crown(2, 7, hue, tall), 60],
    [crown(1, 6, hue, tall), 420],
    [crown(0, 3, hue, tall), TREES.dot],
    [crown(-1, 3, hue, tall), 1e9],
  ];
  scatter(
    kinds[0],
    [
      [willow(330, 4, 0.24), 40],
      [willow(130, 3, 0.36), 150],
      [willow(54, 2, 0.6), TREES.dot],
      [willow(27, 1, 1.05), 1e9],
    ],
    MAT.柳,
    { cell: 93, wide: 600, join: 1800 },
  );
  scatter(
    kinds[1],
    T((t) => col(0xf0c4cc).lerp(col(0xfbe9e6), t)),
    farTree('sakura'), // 花・葉桜・紅葉（environment/season.js）
    { cell: 300, wide: 900, join: 1800 },
  );
  scatter(
    kinds[2],
    T((t) => col(0x2f4c2c).lerp(col(0x47633a), t), true),
    MAT.遠木, // 松は季節で変えない
    { cell: 300, wide: 700, join: 2100 },
  );
  scatter(
    kinds[3],
    T((t) => col(0x55722f).lerp(col(0x7f9444), t)),
    farTree('deciduous'),
    { cell: 300, wide: 700, join: 2100 },
  );
  scatter(
    kinds[4],
    [
      [bush(1, 3), 160],
      [bush(0, 1), 1500],
    ],
    MAT.木,
    { cell: 300, wide: 700 },
  );
  const grass = [];
  for (let i = 0; i < 15000; i++) {
    const s = i % 2 ? 1 : -1,
      q = hash(i, 61);
    grass.push({ x: s * (38 - q * q * 12), z: AVENUE.from + 16 + hash(i, 62) * 3800, s: 0.7 + hash(i, 63) * 1.1, r: i });
  }
  scatter(grass.filter((g) => !openAt(g.x, g.z)), [[tuft(9), 75]], MAT.草, { cell: 62, shadow: false });
}
