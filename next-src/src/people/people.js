import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from '../core/core.js';
import { Mesh3, K, S } from '../presentation/mesh.js';
import { M, PEOPLE } from '../presentation/models.js';
import { refinedFigures } from '../presentation/cc0-textures.js';
import { addCarriageShafts } from './kuruma.js';
// 近くで見る人の形：今の版の群衆から書き出した形（n 番目。無ければ新しい土台の形）
export const personNear = (type, n = 0) => (PEOPLE[type]?.length ? PEOPLE[type][n % PEOPLE[type].length] : person(type));
export const personKinds = (type) => Math.max(1, PEOPLE[type]?.length || 0);

/* 人と牛車。a=脚の振り（m に 20/21 を入れて頂点シェーダーが動かす） */
export function person(type, far) {
  const g = new Mesh3(),
    skin = col(0xc99a76),
    wht = col(0xffffff),
    dark = col(0x1d1a1a),
    s = far ? 4 : 9,
    robe = 30; // 30=個体の色で染める
  if (type === '女') {
    g.lathe(
      0,
      0,
      [
        [0.36, 0.02],
        [0.33, 0.4],
        [0.24, 0.95],
        [0.25, 1.25],
        [0.1, 1.42],
      ],
      wht,
      robe,
      s,
    );
    g.lathe(
      0,
      0,
      [
        [0.0, 1.36],
        [0.12, 1.42],
        [0.12, 1.58],
        [0, 1.68],
      ],
      skin,
      0,
      far ? 3 : 7,
    );
    g.lathe(
      0,
      0,
      [
        [0.52, 1.5],
        [0.1, 1.72],
        [0.06, 1.84],
        [0, 1.85],
      ],
      col(0xb79a5e),
      0,
      s,
    );
    // 中景用の笠には body.levels で垂衣を掛ける。
    if (!far) g.box(0, 0.5, -0.16, 0.16, 0.95, 0.08, dark);
  } else {
    const o = type === '官';
    for (const x of [-1, 1]) g.box(x * 0.1, 0, 0, 0.13, 0.78, 0.15, o ? col(0xe5dfd2) : skin, x > 0 ? 20 : 21);
    if (!far) for (const x of [-1, 1]) g.box(x * 0.1, 0, 0.05, 0.13, 0.07, 0.27, dark, x > 0 ? 20 : 21);
    g.lathe(
      0,
      0,
      o
        ? [
            [0.33, 0.3],
            [0.27, 0.9],
            [0.27, 1.25],
            [0.1, 1.42],
          ]
        : [
            [0.27, 0.55],
            [0.21, 0.95],
            [0.23, 1.25],
            [0.1, 1.42],
          ],
      wht,
      robe,
      s,
      0.8,
    );
    if (!far) {
      for (const x of [-1, 1]) {
        const m = x > 0 ? 41 : 40;
        if (o) {
          g.lathe(
            x * 0.27,
            0.04,
            [
              [0.17, 0.62],
              [0.13, 0.95],
              [0.07, 1.33],
            ],
            wht,
            m,
            7,
            1.3,
          );
        } else {
          g.lathe(
            x * 0.255,
            0,
            [
              [0.085, 0.82],
              [0.075, 1.05],
              [0.06, 1.34],
            ],
            wht,
            m,
            6,
          );
          g.lathe(
            x * 0.255,
            0.02,
            [
              [0.03, 0.68],
              [0.045, 0.84],
            ],
            skin,
            m === 41 ? 43 : 42,
            5,
          );
        }
      }
      g.lathe(
        0,
        0,
        [
          [0.225, 0.96],
          [0.225, 1.03],
        ],
        o ? dark : col(0x5b4a38),
        0,
        s,
        0.82,
      );
    }
    g.lathe(
      0,
      0,
      [
        [0, 1.38],
        [0.11, 1.43],
        [0.125, 1.54],
        [0.09, 1.65],
        [0, 1.68],
      ],
      skin,
      0,
      far ? 3 : 8,
    );
    if (type === '僧') g.lathe(0, -0.01, [[0.128, 1.56], [0.1, 1.66], [0, 1.7]], col(0x8a7463), 0, far ? 3 : 8); // 剃った頭
    else
    g.lathe(
      0,
      -0.02,
      o
        ? [
            [0.13, 1.58],
            [0.13, 1.69],
            [0.06, 1.72],
            [0.07, 1.9],
            [0, 1.92],
          ]
        : [
            [0.13, 1.58],
            [0.12, 1.72],
            [0.05, 1.92],
            [0, 1.94],
          ],
      dark,
      0,
      far ? 3 : 8,
    );
    if (o && !far) g.box(0, 1.25, -0.2, 0.1, 0.55, 0.02, dark);
  }
  return g;
}
export function oxcart(far) {
  if (!far && M.oxcart) return M.oxcart; // 近くは今の版から書き出した形（models.js）
  const g = new Mesh3(),
    ox = col(0x2f2722),
    lac = col(0x231a18),
    gold = K.金,
    s = far ? 6 : 14; // 前は +z
  g.lathe(0, 0, [[0, 0]], ox);
  const B = (x, y, z, w, h, d, k, m = 0) => g.box(x, y, z, w, h, d, k, m, 'nsewtb');
  B(0, 0.75, 3.3, 0.72, 0.8, 1.7, ox);
  B(0, 1.05, 4.35, 0.42, 0.5, 0.55, ox);
  B(0, 0.95, 4.72, 0.28, 0.3, 0.3, col(0x4a3c34));
  for (const x of [-1, 1]) {
    B(x * 0.3, 1.5, 4.35, 0.3, 0.07, 0.08, col(0xcfc4ac));
    for (const z of [2.65, 3.95]) B(x * 0.24, 0, z, 0.17, 0.8, 0.2, ox, x > 0 === z > 3 ? 20 : 21);
    if(!refinedFigures) B(x * 0.55, 0.85, 1.9, 0.08, 0.1, 3.6, lac);
  }
  if(refinedFigures) addCarriageShafts(g,false,true);
  B(0, 1.05, 0, 1.55, 0.14, 2.5, lac);
  B(0, 1.15, -0.0, 1.45, 1.45, 2.2, col(0x7a6a45), S.板壁);
  for (const z of [-1.13, 1.13]) B(0, 1.2, z, 1.2, 1.25, 0.04, col(0x6d7c4a), S.垂木);
  g.sheet(
    (u, v) => {
      const a = (u - 0.5) * 2;
      return [[a * 1.05, 2.95 - a * a * 0.42, (0.5 - v) * 3.0], u * 2, v * 3];
    },
    far ? 3 : 8,
    1,
    lac,
    0,
  );
  g.sheet(
    (u, v) => {
      const a = (u - 0.5) * 2;
      return [[a * 1.05, 2.88 - a * a * 0.42, (0.5 - v) * 3.0], u * 2, v * 3];
    },
    far ? 3 : 8,
    1,
    K.朱,
    0,
    true,
  );
  for (const x of [-1, 1])
    for (let i = 0; i < s; i++) {
      const a = (i / s) * 2 * PI,
        b = ((i + 1) / s) * 2 * PI,
        P = (r, t, dx) => [x * 0.95 + dx, 0.92 + r * cos(t), r * sin(t)];
      for (const dx of [0.07, -0.07])
        dx > 0
          ? g.quad(P(0.72, a, dx), P(0.92, a, dx), P(0.92, b, dx), P(0.72, b, dx), lac, 22)
          : g.quad(P(0.92, a, dx), P(0.72, a, dx), P(0.72, b, dx), P(0.92, b, dx), lac, 22);
      g.quad(P(0.92, a, -0.07), P(0.92, b, -0.07), P(0.92, b, 0.07), P(0.92, a, 0.07), lac, 22);
      if (!far && i % 2) {
        const n = [cos(a) * 0.03, -sin(a) * 0.03];
        for (const q of [1, -1])
          g.quad(
            [x * 0.95, 0.92 + n[1] * q + 0.0, n[0] * q],
            [x * 0.95, 0.92 + 0.75 * cos(a) + n[1] * q, 0.75 * sin(a) + n[0] * q],
            [x * 0.95, 0.92 + 0.75 * cos(a) - n[1] * q, 0.75 * sin(a) - n[0] * q],
            [x * 0.95, 0.92 - n[1] * q, -n[0] * q],
            gold,
            22,
          );
      }
    }
  return g;
}

/* かがり火の籠 */
export const brazier = () => {
  const g = new Mesh3();
  for (let i = 0; i < 3; i++) {
    const a = i * 2.09;
    g.quad([sin(a) * 0.5 - 0.06, 0, cos(a) * 0.5], [sin(a) * 0.5 + 0.06, 0, cos(a) * 0.5], [0.03, 1.5, 0], [-0.03, 1.5, 0], K.闇);
  }
  g.lathe(
    0,
    0,
    [
      [0.12, 1.3],
      [0.34, 1.45],
      [0.4, 1.75],
    ],
    K.闇,
    0,
    7,
  );
  return g;
};
