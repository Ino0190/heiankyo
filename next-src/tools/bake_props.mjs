// 暮らしの小物（箱・筒・球・籠・円錐）と牛舎の牛を、240m のタイルごとに「種類・位置・向き・大きさ・色」だけ書く。形は数種類なので焼かない
// 道端のごみ・小石、祠、繋いだ牛、薪炭の荷車、市の品などは exp/ochi.json（tools/export_ochi.mjs）から読む
// 使い方: node tools/bake_props.mjs <exp> <data>   （bake.py のあと。床の高さを読む。exp は tools/export.mjs が書き出した物。jutaku.json と jutaku.bin、terrain.bin と meta.json を読む）
// 出す物: data/props.json.gz（形の表）、data/q_a_b.gz（タイルごとの並び。1つ 20 バイト）。src/world/props.js が読む
// 高さは今の版の地面からの高さ（dy）で持ち、新しい土台の地面 Y(x,z) に足す（地面の作り方が違い、そのままだと浮いたり沈んだりする）
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
const [EXP, OUT] = process.argv.slice(2).map((p) => path.resolve(p));
let B; // いま読んでいる .bin
let dolls = 0;
const loose = []; // 足もとを地面に合わせ直す物
const f32 = (r) => new Float32Array(B.buffer.slice(B.byteOffset + r[0], B.byteOffset + r[0] + r[1] * 4)),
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
// 形の表。far＝この距離(m)より遠いと描かない。flat＝影を落とさない小さな物。when＝その市が開いている間だけ
const KIND = [
  [/鳥羽津/, null], // 津の荷車と牛は tools/bake_tsu.py
  [/東市小型露店・品/, 'shina', 160, { when: 'eastMarket' }],
  [/西市小型露店・品/, 'shina', 160, { when: 'westMarket' }],
  [/薪炭の荷車・/, 'niguruma', 120],
  [/道端の小石|道端のごみ|塵の山のくず/, 'gomi', 28, { flat: 1 }],
  [/塵の山|牛の糞/, 'gomi', 45, { flat: 1 }],
  [/小さな社|岐神/, 'hokora', 160],
  [/^祠|高御座/, 'hokora', 200],
  [/大岩/, 'iwa', 200],
  [/^戸口の間/, 'tana', 90],
  [/木の人形/, 'ningyo', 120],
  [/機屋/, 'hokora', 300],
  [/暮らしの小道具・box|小規模用途・box/, 'box', 90],
  [/暮らしの小道具・cyl/, 'cyl', 90],
  [/暮らしの小道具・sphere|小規模用途・sphere/, 'sphere', 90],
  [/暮らしの小道具・basket/, 'basket', 90],
  [/小規模用途・cone/, 'cone', 90],
  [/牛舎の牛|繋いだ牛|荷車の牛/, 'cow', 60],
];
const shapes = [],
  shapeOf = new Map(),
  tiles = new Map(),
  stat = {};
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
for (const file of ['jutaku', 'ochi']) {
const H = JSON.parse(fs.readFileSync(path.join(EXP, file + '.json'), 'utf8')),
  G = new Map(H.filter((h) => h.k === 'g').map((h) => [h.id, h]));
B = fs.readFileSync(path.join(EXP, file + '.bin'));
for (const m of H) {
  if (m.k !== 'm' || !m.vis) continue;
  const kind = KIND.find((k) => k[0].test(m.name));
  if (!kind?.[1]) continue;
  const g = G.get(m.g),
    id = file + m.g + JSON.stringify(kind.slice(1)),
    paint = file === 'ochi' && m.col != null ? [16, 8, 0].map((s) => lin(((m.col >> s) & 255) / 255)) : [1, 1, 1]; // 形そのものの色
  if (/機屋/.test(m.name) && !g.moved) {
    // 機屋は、都のどこにあるかごと1つの形になっている。真ん中の足もとを原点に直す
    const P = f32(g.p).slice(), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    P.forEach((v, i) => ((lo[i % 3] = Math.min(lo[i % 3], v)), (hi[i % 3] = Math.max(hi[i % 3], v))));
    g.moved = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2];
    g.P = P.map((v, i) => v - g.moved[i % 3]);
    m.mw = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...g.moved, 1];
  }
  if (!shapeOf.has(id)) {
    // 形は今の版の単位のまま（置くときの倍率で m にする）
    shapeOf.set(id, shapes.length);
    shapes.push({ name: m.name.replace(/[0-9]+$/, ''), kind: kind[1], far: kind[2], ...kind[3], p: [...(g.P || f32(g.p))].map((v) => +v.toFixed(3)), n: g.n ? [...f32(g.n)].map((v) => +v.toFixed(3)) : null, c: g.c ? [...f32(g.c)].map((v) => +v.toFixed(3)) : null, i: g.i ? [...u32(g.i)] : null });
  }
  const si = shapeOf.get(id),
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
    const rgb = (IC ? [...IC.subarray(k * 3, k * 3 + 3)] : [1, 1, 1]).map((v, c) => v * paint[c]);
    const row = [(x - a * 240) / 240, (z - b * 240) / 240, dy, q, s.map((v) => v / 10), rgb, si];
    tiles.get(key).push(row);
    if (file === 'ochi') loose.push({ row, x, z, kind: kind[1], name: m.name, FY: m.FY, g: ground(ux, uz), no: kind[1] === 'ningyo' ? dolls++ : 0 });
    stat[kind[1]] = (stat[kind[1]] || 0) + 1;
  }
}
}
// 今の版の道と敷地は、地形より数十cm高く盛ってある。新しい土台の地面に置くと浮くので、足もとを地面に合わせ直す
const floors = new Map(),
  floor = (x, z) => {
    // まわりの歩ける床の高さ（w_*.gz。0.5m のマス、255 は壁）
    const v = [];
    for (let i = -4; i <= 4; i++)
      for (let j = -4; j <= 4; j++) {
        const X = x + i / 2, Z = z + j / 2, a = Math.floor(X / 240), b = Math.floor(Z / 240), k = a + '_' + b, f = path.join(OUT, 'w_' + k + '.gz');
        if (!floors.has(k)) floors.set(k, fs.existsSync(f) ? zlib.gunzipSync(fs.readFileSync(f)) : null);
        const c = floors.get(k)?.[Math.floor((Z - b * 240) * 2) * 480 + Math.floor((X - a * 240) * 2)] ?? 0;
        if (c < 255) v.push(c * 0.015);
      }
    return v.length ? v.sort((a, b) => a - b)[v.length >> 1] : 0;
  };
// 機屋の床（地面から0.5m）と、北・南・東の板壁を、歩ける床の図に書き足す。西は開いていて、上がれる
function yuka(cx, cz) {
  for (let i = -9; i <= 9; i++)
    for (let j = -20; j <= 20; j++) {
      const X = cx + i / 2 + 0.01, Z = cz + j / 2 + 0.01, a = Math.floor(X / 240), b = Math.floor(Z / 240), k = a + '_' + b;
      floor(X, Z);
      const f = floors.get(k);
      if (f) f[Math.floor((Z - b * 240) * 2) * 480 + Math.floor((X - a * 240) * 2)] = i === 9 || Math.abs(j) === 20 ? 255 : 34;
      wrote.add(k);
    }
}
const wrote = new Set();
const low = ({ row: [, , , q, s, , si] }) => {
    // 回して大きさを掛けた後の、いちばん低い点
    const P = shapes[si].p,
      [X, Y, Z, w] = q;
    let y = 1e9;
    for (let i = 0; i < P.length; i += 3) y = Math.min(y, 2 * (X * Y + w * Z) * P[i] * s[0] + (1 - 2 * (X * X + Z * Z)) * P[i + 1] * s[1] + 2 * (Y * Z - w * X) * P[i + 2] * s[2]);
    return y;
  },
  near = new Map(),
  cell = (x, z) => Math.floor(x / 4) + '_' + Math.floor(z / 4),
  heaps = loose.filter((o) => /塵の山（/.test(o.name));
for (const o of heaps) near.set(cell(o.x, o.z), [...(near.get(cell(o.x, o.z)) || []), o]);
for (const o of heaps) o.was = o.row[2];
for (const o of loose) {
  if (/塵の山のくず/.test(o.name)) {
    // 塵の山に散らしたくずは、山との上下を保つ
    let best = null, d = 9;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const h of near.get(cell(o.x + i * 4, o.z + j * 4)) || []) { const e = Math.hypot(h.x - o.x, h.z - o.z); if (e < d) (d = e), (best = h); }
    if (best) o.row[2] -= best.was;
  } else if (o.kind === 'gomi') o.row[2] = /塵の山（/.test(o.name) ? 0 : -low(o) - 0.004;
  else if (o.kind === 'cow') o.row[2] = 0;
  else if (/小さな社|岐神/.test(o.name)) o.row[2] = floor(o.x, o.z); // 形の原点が足もと。邸の庭は一段高い
  else if (o.kind === 'iwa') o.row[2] = o.row[4][1] * 0.35;
  else if (o.kind === 'tana') o.row[2] += floor(o.x, o.z) - (o.FY - o.g) / 10; // 殿舎の床に置く
  else if (o.kind === 'ningyo') o.row[2] = [0.75, 1.05, 1.22, 1.56][o.no >> 6]; // 柱・胴の藁・腕木・頭の藁の順に64体ずつ
  else if (/機屋/.test(o.name)) (o.row[2] = 0), yuka(o.x, o.z);
  else if (/^祠/.test(o.name)) o.row[2] -= 0.4; // 山頂の土の盛り上がりが、新しい土台では低い
}
for (const k of wrote) if (floors.get(k)) fs.writeFileSync(path.join(OUT, 'w_' + k + '.gz'), zlib.gzipSync(floors.get(k), { level: 9 }));
// 荷車は、1台ぶん（つながった所）ごとに下ろす
const carts = loose.filter((o) => o.kind === 'niguruma'),
  seen = new Set();
for (const o of carts) {
  if (seen.has(o)) continue;
  const set = [o];
  seen.add(o);
  for (let i = 0; i < set.length; i++) for (const p of carts) if (!seen.has(p) && Math.hypot(p.x - set[i].x, p.z - set[i].z) < 5) seen.add(p), set.push(p);
  const d = Math.min(...set.map((p) => p.row[2] + low(p)));
  for (const p of set) p.row[2] -= d;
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
