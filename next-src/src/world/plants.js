import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from '../core/core.js';
import { Mesh3, K, S } from '../presentation/mesh.js';

/* 草木 */
export function willow(n, seg, wd) {
  // 幹 → 大枝 → 大枝から垂れる枝。遠い形は、枝の数を減らして幅を広げるだけ。いちばん遠い形（n が30以下）は、葉に隠れる大枝を省く
  const g = new Mesh3(),
    t = col(0x4f4032),
    limb = (A, B, ra, rb, s) => {
      for (let j = 0; j < s; j++) {
        const q = [j, j + 1].map((e) => (e / s) * 2 * PI),
          P = (C, r, a) => [C[0] + r * sin(a), C[1], C[2] + r * cos(a)];
        g.quad(P(A, ra, q[0]), P(A, ra, q[1]), P(B, rb, q[1]), P(B, rb, q[0]), t, S.板壁, 0.4, 1);
      }
    };
  limb([0, -0.5, 0], [0.22, 1.7, 0.1], 0.42, 0.3, 7);
  limb([0.22, 1.7, 0.1], [0.1, 3.7, -0.12], 0.3, 0.24, 7);
  const B = 10,
    bough = (i, v) => {
      const a = i * 2.39996 + 0.5,
        R = 1.5 + 2.5 * hash(i, 11),
        up = 2.6 + 2.6 * hash(i, 12) + (i < 3 ? 1.1 : 0);
      return [0.1 + sin(a) * R * v, 3.5 + up * (1.55 * v - 0.85 * v * v), -0.12 + cos(a) * R * v, a];
    };
  for (let i = 0; i < B && n > 30; i++) {
    const e = [0, 0.3, 0.65, 1].map((v) => bough(i, v));
    for (let j = 0; j < 3; j++) if (n > 60 || j < 1) limb(e[j], e[j + 1], 0.15 - j * 0.045, 0.105 - j * 0.04, n > 150 ? 4 : 3);
  }
  for (let i = 0; i < n; i++) {
    const b = i % B,
      v = 0.28 + 0.74 * Math.sqrt(hash(i, 1)),
      p = bough(b, v),
      a = p[3] + (hash(i, 2) - 0.5) * 2.4,
      o = hash(i, 3) * 0.75,
      x = p[0] + sin(a) * o,
      z = p[2] + cos(a) * o,
      end = 1.0 + 2.7 * hash(i, 4) ** 1.5 + (b % 3) * 0.35,
      len = max(0.8, p[1] - end),
      w = wd * (0.7 + hash(i, 5) * 0.6),
      ta = hash(i, 6) * PI;
    const k = col(0x8c9f3e)
        .lerp(col(0xc3cc68), hash(i, 7))
        .lerp(col(0x56702f), v < 0.55 ? 0.55 : hash(b, 8) * 0.3),
      f = (q) => [
        x + sin(a) * (o * 0.3 + 0.55 * Math.sqrt(q)),
        p[1] + 0.22 * sin(min(1, q * 5) * PI) - len * q,
        z + cos(a) * (o * 0.3 + 0.55 * Math.sqrt(q)),
      ];
    for (let j = 0; j < seg; j++) {
      const A = f(j / seg),
        C = f((j + 1) / seg),
        tw = (q) => ((1 - 0.55 * q) * w) / 2,
        wa = tw(j / seg),
        wc = tw((j + 1) / seg),
        cx = sin(ta),
        cz = cos(ta),
        N = [sin(a) * 0.75, 0.55, cos(a) * 0.75],
        L = len / seg,
        q = [
          [A[0] - cx * wa, A[1], A[2] - cz * wa],
          [A[0] + cx * wa, A[1], A[2] + cz * wa],
          [C[0] + cx * wc, C[1], C[2] + cz * wc],
          [C[0] - cx * wc, C[1], C[2] - cz * wc],
        ],
        uv = [
          [0, j * L],
          [1, j * L],
          [1, (j + 1) * L],
          [0, (j + 1) * L],
        ];
      for (const o of [
        [0, 1, 2],
        [0, 2, 3],
      ])
        g.tri(...o.map((e) => q[e]), k, S.葉, ...o.map((e) => uv[e]), [N, N, N]);
    }
  }
  return g;
}
export function crown(det, n, hue, tall) {
  // 桜・松・雑木：ふくらみの集まり。輪郭は SURFACE 側で葉のように欠く。det が -1 のときは、数画素にしか見えない所の形（ふくらみは同じ場所の八面体、幹は無し）
  const g = new Mesh3(),
    dot = det < 0;
  if (!dot) g.lathe(
    0,
    0,
    [
      [0.3, -0.4],
      [0.2, 2.6],
      [0.1, 4],
    ],
    col(0x4c3d30),
    S.板壁,
    5,
  );
  for (let i = 0; i < n; i++) {
    const a = i * 2.4,
      r = i ? 1.2 + hash(i, 7) * 1.4 : 0,
      R = ((tall ? 1.5 : 1.75) + hash(i, 8) * 0.7) * (dot ? 1.22 : 1), // 八面体は玉より痩せて見えるので、見える広さをそろえる
      cy = 4.1 + (i ? hash(i, 9) * 2.0 * (tall ? 1.6 : 1) : 1.2),
      ic = (dot ? new THREE.OctahedronGeometry(1, 0) : new THREE.IcosahedronGeometry(1, det)).attributes.position,
      k = hue(hash(i, 6));
    for (let j = 0; j < ic.count; j += 3) {
      const v = [0, 1, 2].map((e) => [ic.getX(j + e), ic.getY(j + e), ic.getZ(j + e)]),
        P = v.map((o) => {
          const b = 1 + 0.22 * sin(o[0] * 5 + i) * sin(o[1] * 6) * sin(o[2] * 5 + i * 2);
          return [sin(a) * r + o[0] * R * b, cy + o[1] * R * 0.72 * b, cos(a) * r + o[2] * R * b];
        });
      g.tri(...P, k, S.葉 + 1, [0, 0], [1, 0], [0, 1], v);
    }
  }
  return g;
}
/* 草の株・低い茂み */
export const tuft = (n) => {
  const g = new Mesh3();
  for (let i = 0; i < n; i++) {
    const a = i * 2.4,
      h = 0.16 + hash(i) * 0.26,
      x = sin(a) * 0.16 * hash(i, 2),
      z = cos(a) * 0.16 * hash(i, 3);
    g.tri(
      [x - cos(a) * 0.022, -0.02, z + sin(a) * 0.022],
      [x + cos(a) * 0.022, -0.02, z - sin(a) * 0.022],
      [x + sin(a) * h * 0.5, h, z + cos(a) * h * 0.5],
      col(0x7d8a3c).lerp(col(0x9aa552), hash(i, 4)),
      0,
      [0, 0],
      [1, 0],
      [0, 1],
      [
        [0, 1, 0],
        [0, 1, 0],
        [0, 1, 0],
      ],
    );
  }
  return g;
};
export const bush = (det, n) => {
  const g = new Mesh3();
  for (let i = 0; i < n; i++) {
    const a = i * 2.4,
      r = i ? 0.55 : 0,
      ic = new THREE.IcosahedronGeometry(1, det).attributes.position,
      k = col(0x55703a).lerp(col(0x8a9a4e), hash(i, 6));
    for (let j = 0; j < ic.count; j += 3) {
      const v = [0, 1, 2].map((e) => [ic.getX(j + e), ic.getY(j + e), ic.getZ(j + e)]);
      g.tri(
        ...v.map((o) => {
          const b = 0.62 + 0.16 * sin(o[0] * 5 + i) * sin(o[1] * 6);
          return [sin(a) * r + o[0] * b, 0.42 + o[1] * b * 0.8, cos(a) * r + o[2] * b];
        }),
        k,
        S.葉 + 1,
        [0, 0],
        [1, 0],
        [0, 1],
        v,
      );
    }
  }
  return g;
};
