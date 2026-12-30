import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from '../core/core.js';

/* ───────── 4. 形を作る道具 ───────── */
import { Faces } from './faces.js';
export class Mesh3 extends Faces {
  lathe(x, z, ring, k, m = 0, seg = 8, sz = 1) {
    // ring: [半径, 高さ]…
    for (let j = 0; j < ring.length - 1; j++)
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * 2 * PI,
          b = ((i + 1) / seg) * 2 * PI,
          [r0, y0] = ring[j],
          [r1, y1] = ring[j + 1],
          P = (r, y, t) => [x + r * sin(t), y, z + r * cos(t) * sz];
        const s = (r0 - r1) / (hypot(r0 - r1, y1 - y0) || 1),
          h = Math.sqrt(1 - s * s),
          N = (t) => [sin(t) * h, s, cos(t) * h];
        const A = P(r0, y0, a),
          B = P(r0, y0, b),
          C = P(r1, y1, b),
          D = P(r1, y1, a);
        if (r0 > 1e-4) this.tri(A, B, C, k, m, [a, 0], [b, 0], [b, 1], [N(a), N(b), N(b)]);
        if (r1 > 1e-4) this.tri(A, C, D, k, m, [a, 0], [b, 1], [a, 1], [N(a), N(b), N(a)]);
      }
  }
  sheet(f, nu, nv, k, m, flip) {
    // f(u,v) → [位置, 横の長さ, 縦の長さ] の曲面
    const at = (u, v) => f(u, v)[0],
      N = (u, v) => {
        const e = 0.01,
          a = at(u - e, v),
          b = at(u + e, v),
          c = at(u, v - e),
          d = at(u, v + e),
          s = b.map((q, i) => q - a[i]),
          t = d.map((q, i) => q - c[i]);
        const n = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]],
          l = (hypot(...n) || 1) * (flip ? -1 : 1);
        return n.map((q) => q / l);
      };
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const g = [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j + 1],
        ].map(([a, b]) => {
          const u = a / nu,
            v = b / nv,
            r = f(u, v);
          return [r[0], [r[1], r[2]], N(clamp(u, 0.02, 0.98), clamp(v, 0.02, 0.98))];
        });
        for (const t of flip
          ? [
              [0, 2, 1],
              [0, 3, 2],
            ]
          : [
              [0, 1, 2],
              [0, 2, 3],
            ])
          this.tri(
            ...t.map((o) => g[o][0]),
            k,
            m,
            ...t.map((o) => g[o][1]),
            t.map((o) => g[o][2]),
          );
      }
  }
  geo() {
    const g = new THREE.BufferGeometry(),
      A = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
    A('position', this.p, 3);
    A('normal', this.n, 3);
    A('color', this.c, 3);
    A('uv', this.q, 2);
    A('aM', this.m, 1);
    return g;
  }
}
export const K = {
  朱: col(0xb4492c),
  白: col(0xe6dcc6),
  瓦: col(0x59626a),
  緑瓦: col(0x3f6b58),
  檜皮: col(0x6a5543),
  板: col(0x8a7862),
  木: col(0x6e5640),
  土: col(0xbfa27c),
  石: col(0xa39c8d),
  金: col(0xc9a24a),
  闇: col(0x2a201a),
};
// 0-9 は data/ のタイルと共通の番号（tools/bake.py の S と同じ）。植物の「葉」だけ別の素材なので番号が重なってよい
export const S = { 無地: 0, 瓦: 1, 檜皮: 2, 板葺: 3, 垂木: 4, 土壁: 5, 板壁: 6, 石: 7, 葉: 8 };
