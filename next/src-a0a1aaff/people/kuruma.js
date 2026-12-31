import { THREE, sin, cos, PI, hash } from '../core/core.js';
/* 牛車の格を見分けるための部品。今の版の牛車（street.bin の 網代車・網代車空）に重ねて使う。今の版に無い形なので、ここで作る（井内さん 2026-12-25「今の形を参考につくっていい」）
   - 女車の簾：女が乗る車は簾を下ろし、男が乗る車は上げる。内側には絹の帳（下簾）を下げ、物見の戸も閉める
   - 出衣：簾の下から、重ねた衣の裾をこぼす（出車）。はっきり分かる作法書は『満佐須計装束抄』（12世紀）で、昌泰三年にもあったかは推定
   - 八葉の文（大きい丸を8つの小さい丸が囲む）は、形でなく street.js の素材で描く
   長さは今の版と同じ 0.1m 単位、前が -z。1頂点 12 個の並びも street.bin と同じ（位置3・法線3・色3・番号・uv2） */
const FLOOR = 12.7, // 床の上
  TOP = 27.2, // 壁の上
  BLIND = 8.3, // 簾の奥行き
  HALF = 8; // 簾の幅の半分
const lin = (h) => new THREE.Color(h);
// 重ねの色。外（いちばん下にこぼれる衣）から内へ
export const KASANE = {
  紅の薄様: [0xb3202c, 0xcf4a55, 0xe08a8c, 0xf0c4bf, 0xf6efe4],
  松重: [0x3f6b35, 0x6d8f4a, 0xa9b56a, 0xb77a8c, 0x8c3f63],
};
const out = [];
const tri = (a, b, c, col) => {
  const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
  // street.bin と同じく、前を +z・単位を m に直す
  for (const p of [a, b, c]) out.push(-p.x * 0.1, p.y * 0.1, -p.z * 0.1, -n.x, n.y, -n.z, col.r, col.g, col.b, 0, 0, 0);
};
const box = (x, y, z, w, h, d, hex) => {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y, z).attributes.position,
    v = (i) => new THREE.Vector3().fromBufferAttribute(g, i);
  for (let i = 0; i < g.count; i += 3) tri(v(i), v(i + 1), v(i + 2), lin(hex));
};
function closed(lod) {
  for (const s of [-1, 1]) {
    const from = FLOOR + 0.5,
      to = s < 0 ? FLOOR + 4.2 : FLOOR + 1.3; // この上は、今の版の簾がもう掛かっている
    if (lod) box(0, (from + to) / 2, s * BLIND, HALF * 2, to - from, 0.24, 0x4a5540);
    else {
      for (let y = from; y < to; y += 0.55) box(0, y, s * BLIND, HALF * 2, 0.14, 0.24, 0x536044);
      for (const x of [-3, 0, 3]) box(x, (from + to) / 2, s * BLIND, 0.14, to - from, 0.3, 0x3f2d22);
    }
    box(0, (FLOOR + TOP) / 2, s * (BLIND - 0.6), HALF * 2, TOP - FLOOR - 0.6, 0.1, 0x9c4a5c); // 下簾
    box(s * 8.9, 24.1, 0, 0.35, 5, 7.2, 0x2b211b); // 物見の戸
  }
}
// 簾の下から踏板をこえて垂れる裾。左右に2人ぶん、前と後ろ
const PATH = [[7.6, 14.1], [10.6, 13.7], [13.6, 13.2], [15.6, 12.6], [16.5, 11.2], [16.8, 9.4], [16.9, 8.2]];
function hems(name, lod) {
  const nu = [12, 4, 1][lod],
    rows = [PATH, PATH.filter((_, i) => i % 2 === 0), [PATH[1], PATH[3], PATH[6]]][lod];
  KASANE[name].forEach((hex, k) => {
    if ((lod === 1 && k % 2) || (lod === 2 && k % 4)) return;
    const c = lin(hex);
    for (const s of [-1, 1])
      for (const side of [-1, 1]) {
        const at = (u, j) => {
          const [z, y] = rows[j],
            t = j / (rows.length - 1),
            fold = sin(u * PI * 8 + k + side) * 0.16 * t, // 襞
            droop = (1 - k * 0.17) * t; // 外の衣ほど長くこぼれる
          return new THREE.Vector3(side * 3.4 + (u - 0.5) * (6.1 + 0.5 * t), y + k * 0.2 + (1 - droop) * t * 2.2 - t * t * 0.5 * cos((u - 0.5) * PI) + fold * 0.4 * hash(k, side + 2), s * (z - k * 0.12 * t + fold));
        };
        for (let j = 0; j < rows.length - 1; j++)
          for (let i = 0; i < nu; i++) {
            const a = at(i / nu, j),
              b = at((i + 1) / nu, j),
              d = at(i / nu, j + 1),
              e = at((i + 1) / nu, j + 1);
            tri(a, d, b, c);
            tri(b, d, e, c);
          }
      }
  });
}
// 部品の表へ足す。戻り値は、後ろに足した頂点の並び
export function addParts(parts, A) {
  out.length = 0;
  const base = A.length / 12,
    make = (name, f) => {
      parts[name] = [0, 1, 2].map((lod) => {
        const at = out.length / 12;
        f(lod);
        return { at: base + at, n: out.length / 12 - at, legs: [] };
      });
    };
  make('女車の簾', closed);
  for (const k in KASANE) make('出衣' + k, (lod) => hems(k, lod));
  const all = new Float32Array(A.length + out.length);
  all.set(A);
  all.set(out, A.length);
  return all;
}
