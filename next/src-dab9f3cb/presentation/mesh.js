import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from '../core/core.js';

/* ───────── 4. 形を作る道具 ───────── */
export class Mesh3 {
  // 頂点を積んでいくだけの箱。m は表面の種類（下の SURFACE が描き分ける）
  constructor() {
    this.p = [];
    this.n = [];
    this.c = [];
    this.q = [];
    this.m = [];
  }
  tri(a, b, c, k, m, ua = [0, 0], ub = [1, 0], uc = [0, 1], ns) {
    const e = b.map((v, i) => v - a[i]),
      f = c.map((v, i) => v - a[i]);
    let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const l = hypot(...n) || 1;
    n = n.map((v) => v / l);
    this.p.push(...a, ...b, ...c);
    ns ? this.n.push(...ns[0], ...ns[1], ...ns[2]) : this.n.push(...n, ...n, ...n);
    for (const o of [ua, ub, uc]) {
      this.q.push(...o);
      this.c.push(k.r, k.g, k.b);
      this.m.push(m);
    }
  }
  quad(a, b, c, d, k, m = 0, w = 1, h = 1) {
    this.tri(a, b, c, k, m, [0, 0], [w, 0], [w, h]);
    this.tri(a, c, d, k, m, [0, 0], [w, h], [0, h]);
  }
  box(x, y, z, w, h, d, k, m = 0, faces = 'nsewt') {
    // y は底
    const X = x - w / 2,
      x2 = x + w / 2,
      Z = z - d / 2,
      z2 = z + d / 2,
      y2 = y + h;
    if (faces.includes('s')) this.quad([X, y, z2], [x2, y, z2], [x2, y2, z2], [X, y2, z2], k, m, w, h);
    if (faces.includes('n')) this.quad([x2, y, Z], [X, y, Z], [X, y2, Z], [x2, y2, Z], k, m, w, h);
    if (faces.includes('e')) this.quad([x2, y, z2], [x2, y, Z], [x2, y2, Z], [x2, y2, z2], k, m, d, h);
    if (faces.includes('w')) this.quad([X, y, Z], [X, y, z2], [X, y2, z2], [X, y2, Z], k, m, d, h);
    if (faces.includes('t')) this.quad([X, y2, z2], [x2, y2, z2], [x2, y2, Z], [X, y2, Z], k, m >= 20 ? m : 0, w, d);
    if (faces.includes('b')) this.quad([X, y, Z], [x2, y, Z], [x2, y, z2], [X, y, z2], k, 0, w, d);
  }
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
