// 暮らしの小物（箱・筒・球・籠・円錐）と牛舎の牛を、240m のタイルごとに「種類・位置・向き・大きさ・色」だけ書く。形は数種類なので焼かない
// 使い方: node tools/bake_props.mjs <exp> <data>   （exp は tools/export.mjs が書き出した物。jutaku.json と jutaku.bin、terrain.bin と meta.json を読む）
// 出す物: data/props.json.gz（形の表）、data/q_a_b.gz（タイルごとの並び。1つ 20 バイト）。src/world/props.js が読む
// 高さは今の版の地面からの高さ（dy）で持ち、新しい土台の地面 Y(x,z) に足す（地面の作り方が違い、そのままだと浮いたり沈んだりする）
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
const [EXP, OUT] = process.argv.slice(2).map((p) => path.resolve(p));
const H = JSON.parse(fs.readFileSync(path.join(EXP, 'jutaku.json'), 'utf8')),
  B = fs.readFileSync(path.join(EXP, 'jutaku.bin')),
  G = new Map(H.filter((h) => h.k === 'g').map((h) => [h.id, h])),
  f32 = (r) => new Float32Array(B.buffer.slice(B.byteOffset + r[0], B.byteOffset + r[0] + r[1] * 4)),
  u32 = (r) => new Uint32Array(B.buffer.slice(B.byteOffset + r[0], B.byteOffset + r[0] + r[1] * 4));
// 今の版の地面（1単位＝0.1m）
const meta = JSON.parse(fs.readFileSync(path.join(EXP, 'meta.json'), 'utf8')),
  TB = fs.readFileSync(path.join(EXP, 'terrain.bin')),
  ys = new Float32Array(TB.buffer.slice(TB.byteOffset, TB.byteOffset + TB.length)),
  ground = (x, z) => {
    const c = Math.min(meta.cols - 1.001, Math.max(0, (x + meta.halfX) / meta.step)),
      r = Math.min(meta.rows - 1.001, Math.max(0, (z + meta.halfZ) / meta.step)),
      c0 = Math.floor(c),
      r0 = Math.floor(r),
      fc = c - c0,
      fr = r - r0,
      y = (i, j) => ys[j * meta.cols + i];
    return (y(c0, r0) * (1 - fc) + y(c0 + 1, r0) * fc) * (1 - fr) + (y(c0, r0 + 1) * (1 - fc) + y(c0 + 1, r0 + 1) * fc) * fr;
  };
// 形の表。far＝この距離(m)より遠いと描かない
const KIND = [
  [/暮らしの小道具・box|小規模用途・box/, 'box', 90],
  [/暮らしの小道具・cyl/, 'cyl', 90],
  [/暮らしの小道具・sphere|小規模用途・sphere/, 'sphere', 90],
  [/暮らしの小道具・basket/, 'basket', 90],
  [/小規模用途・cone/, 'cone', 90],
  [/牛舎の牛/, 'cow', 60],
];
const shapes = [],
  shapeOf = new Map(),
  tiles = new Map(),
  stat = {};
for (const m of H) {
  if (m.k !== 'm' || !m.vis) continue;
  const kind = KIND.find((k) => k[0].test(m.name));
  if (!kind) continue;
  const g = G.get(m.g);
  if (!shapeOf.has(m.g)) {
    // 形は今の版の単位のまま（置くときの倍率で m にする）
    shapeOf.set(m.g, shapes.length);
    shapes.push({ name: m.name.replace(/[0-9]+$/, ''), kind: kind[1], far: kind[2], p: [...f32(g.p)].map((v) => +v.toFixed(3)), n: g.n ? [...f32(g.n)].map((v) => +v.toFixed(3)) : null, c: g.c ? [...f32(g.c)].map((v) => +v.toFixed(3)) : null, i: g.i ? [...u32(g.i)] : null });
  }
  const si = shapeOf.get(m.g),
    W = m.mw,
    n = m.count || 1,
    IM = m.count ? f32(m.im) : new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
    IC = m.count && m.ic ? f32(m.ic) : null;
  for (let k = 0; k < n; k++) {
    const A = IM.subarray(k * 16, k * 16 + 16),
      M = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let e = 0; e < 4; e++) M[c * 4 + r] += W[e * 4 + r] * A[c * 4 + e]; // 列が先の並び（three と同じ）
    const col = [0, 1, 2].map((c) => [M[c * 4], M[c * 4 + 1], M[c * 4 + 2]]),
      s = col.map((v) => Math.hypot(...v));
    if (s.some((v) => v < 1e-6)) continue;
    let R = col.map((v, c) => v.map((x) => x / s[c]));
    const det = R[0][0] * (R[1][1] * R[2][2] - R[2][1] * R[1][2]) - R[1][0] * (R[0][1] * R[2][2] - R[2][1] * R[0][2]) + R[2][0] * (R[0][1] * R[1][2] - R[1][1] * R[0][2]);
    if (det < 0) (s[0] = -s[0]), (R[0] = R[0].map((x) => -x));
    // 回転 → 四元数（R[c][r] は c 列目 r 行目）
    const m00 = R[0][0], m11 = R[1][1], m22 = R[2][2], tr = m00 + m11 + m22;
    let q;
    if (tr > 0) { const S = Math.sqrt(tr + 1) * 2; q = [(R[1][2] - R[2][1]) / S, (R[2][0] - R[0][2]) / S, (R[0][1] - R[1][0]) / S, 0.25 * S]; }
    else if (m00 > m11 && m00 > m22) { const S = Math.sqrt(1 + m00 - m11 - m22) * 2; q = [0.25 * S, (R[1][0] + R[0][1]) / S, (R[2][0] + R[0][2]) / S, (R[1][2] - R[2][1]) / S]; }
    else if (m11 > m22) { const S = Math.sqrt(1 + m11 - m00 - m22) * 2; q = [(R[1][0] + R[0][1]) / S, 0.25 * S, (R[2][1] + R[1][2]) / S, (R[2][0] - R[0][2]) / S]; }
    else { const S = Math.sqrt(1 + m22 - m00 - m11) * 2; q = [(R[2][0] + R[0][2]) / S, (R[2][1] + R[1][2]) / S, 0.25 * S, (R[0][1] - R[1][0]) / S]; }
    const ux = M[12], uy = M[13], uz = M[14],
      x = ux / 10, z = uz / 10, dy = (uy - ground(ux, uz)) / 10,
      a = Math.floor(x / 240), b = Math.floor(z / 240), key = a + '_' + b;
    if (!tiles.has(key)) tiles.set(key, []);
    const rgb = IC ? [...IC.subarray(k * 3, k * 3 + 3)] : [1, 1, 1];
    tiles.get(key).push([(x - a * 240) / 240, (z - b * 240) / 240, dy, q, s.map((v) => v / 10), rgb, si]);
    stat[kind[1]] = (stat[kind[1]] || 0) + 1;
  }
}
// タイルごとに書く。1つ 20 バイト: x・z（タイルの中の位置 0〜65535）、dy（mm）、四元数（−127〜127 ×4）、大きさ（mm ×3。負は左右反転）、色（sRGB ×3）、形の番号
const cl = (v, a, b) => Math.max(a, Math.min(b, Math.round(v)));
let bytes = 0;
for (const [key, list] of tiles) {
  const buf = Buffer.alloc(list.length * 20);
  list.forEach(([x, z, dy, q, s, rgb, si], i) => {
    const o = i * 20;
    buf.writeUInt16LE(cl(x * 65535, 0, 65535), o);
    buf.writeUInt16LE(cl(z * 65535, 0, 65535), o + 2);
    buf.writeInt16LE(cl(dy * 1000, -32767, 32767), o + 4);
    q.forEach((v, j) => buf.writeInt8(cl(v * 127, -127, 127), o + 6 + j));
    s.forEach((v, j) => buf.writeInt16LE(cl(v * 1000, -32767, 32767), o + 10 + j * 2));
    rgb.forEach((v, j) => buf.writeUInt8(cl(Math.pow(Math.max(0, v), 1 / 2.2) * 255, 0, 255), o + 16 + j));
    buf.writeUInt8(si, o + 19);
  });
  const z = zlib.gzipSync(buf, { level: 9 });
  fs.writeFileSync(path.join(OUT, 'q_' + key + '.gz'), z);
  bytes += z.length;
}
const sj = zlib.gzipSync(JSON.stringify({ shapes, tiles: [...tiles.keys()] }), { level: 9 });
fs.writeFileSync(path.join(OUT, 'props.json.gz'), sj);
console.log('書きました', stat, 'タイル', tiles.size, '並び', (bytes / 1e6).toFixed(1) + 'MB', '形', shapes.length, (sj.length / 1e6).toFixed(2) + 'MB');
