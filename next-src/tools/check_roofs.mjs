// 丸瓦の列が、屋根の面からはみ出していないかを数で調べる（隅棟・降り棟を越えて隣の面へ入る・棟を越えて裏へ下りる）。
// 列は軒から棟へ上る折れ線なので、途中で 5cm より下がる列は、棟か隅棟を越えている。地点ごとの数を出す。
// 使い方: node tools/check_roofs.mjs [data のフォルダ]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
const D = path.resolve(process.argv[2] || 'data'),
  SIZE = 240, PITCH = 0.3,
  UNIT = SIZE / 20000, // src/world/rows.js と同じ
  places = JSON.parse(fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data', 'places.json'), 'utf8'));
const P = Object.values(places).map((p) => ({ name: p.name, x: p.x, z: p.z })); // 地点（m）
let rows = 0, bad = 0, drop = 0, flat = 0, flatMax = 0;
const flatAt = {}, lieAt = {};
let lie = 0;
const at = {};
for (const f of fs.readdirSync(D).filter((f) => /^r_-?\d+_-?\d+\.gz$/.test(f))) {
  const [a0, b0] = f.slice(2, -3).split('_').map(Number), b = zlib.gunzipSync(fs.readFileSync(path.join(D, f))), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const nr = v.getUint32(0, true), np = v.getUint32(4, true), y0 = v.getFloat32(8, true);
  let o = 12;
  const dir = b.subarray(o, (o += nr)); o += nr; const len = b.subarray(o, (o += nr));
  const wide = (n) => { const r = new Int32Array(n); for (let i = 0; i < n; i++) r[i] = b[o + i] | (b[o + n + i] << 8) | (b[o + n * 2 + i] << 16) | (b[o + n * 3 + i] << 24); o += n * 4; return r; };
  const dk = wide(nr), dv = wide(np), dy = wide(np), cx = (a0 + 0.5) * SIZE, cz = (b0 + 0.5) * SIZE;
  for (let r = 0, i = 0, k = 0, v0 = 0, h0 = 0; r < nr; r++) {
    k += dk[r];
    const u = k * PITCH + PITCH / 2, z = dir[r] < 2, pts = [];
    let vv = 0, hh = 0;
    for (let j = 0; j < len[r]; j++, i++) {
      if (j) (vv += dv[i]), (hh += dy[i]);
      else (vv = v0 += dv[i]), (hh = h0 += dy[i]);
      pts.push(z ? [u, y0 + hh * UNIT, cz + vv * UNIT] : [cx + vv * UNIT, y0 + hh * UNIT, u]);
    }
    rows++;
    // 隅棟を越えて隣の面に入ると、その面では列の向きが軒と平行になり、上らずに横へ進む（平らな尻尾）
    {
      let run = 0, rise = 0, tail = 0;
      for (let q = 1; q < pts.length; q++) {
        const d = Math.hypot(pts[q][0] - pts[q - 1][0], pts[q][2] - pts[q - 1][2]), h = pts[q][1] - pts[q - 1][1];
        if (d < 1e-3) continue;
        if (h / d > 0.25) (rise += d), (tail = 0);
        else if (Math.abs(h / d) < 0.08 && rise > 1) tail += d;
        run += d;
      }
      if (tail > 0.6) { flat++; flatMax = Math.max(flatMax, tail); const m = pts[pts.length - 1], near = P.reduce((q, p) => (Math.hypot(p.x - m[0], p.z - m[2]) < Math.hypot(q.x - m[0], q.z - m[2]) ? p : q)); (flatAt[near.name] ??= { n: 0, x: m[0], y: m[1], z: m[2], t: 0 }).n++; if (tail > flatAt[near.name].t) Object.assign(flatAt[near.name], { x: m[0], y: m[1], z: m[2], t: tail }); }
    }
    { // 一度も上らない列（谷や隅で、向きの違う面に横たわった列）
      let run = 0; for (let q = 1; q < pts.length; q++) run += Math.hypot(pts[q][0] - pts[q - 1][0], pts[q][2] - pts[q - 1][2]);
      const rise = pts[pts.length - 1][1] - pts[0][1];
      if (run > 0.6 && Math.abs(rise) < 0.08 * run) { lie++; const m = pts[pts.length >> 1], near = P.reduce((q, p) => (Math.hypot(p.x - m[0], p.z - m[2]) < Math.hypot(q.x - m[0], q.z - m[2]) ? p : q)); (lieAt[near.name] ??= { n: 0, x: m[0], y: m[1], z: m[2] }).n++; }
    }
    let top = -1e9, worst = 0;
    // 終わりの1点だけの 14cm までの下がりは、壁ぎわで面の下へ沈めた物（rows.py の tuck）なので数えない
    pts.forEach((p, q) => { top = Math.max(top, p[1]); const d = top - p[1]; if (!(q === pts.length - 1 && d <= 0.14)) worst = Math.max(worst, d); });
    if (worst > 0.05) {
      bad++; drop = Math.max(drop, worst);
      const m = pts[pts.length >> 1], near = P.reduce((q, p) => (Math.hypot(p.x - m[0], p.z - m[2]) < Math.hypot(q.x - m[0], q.z - m[2]) ? p : q));
      const key = near.name + '（' + Math.round(Math.hypot(near.x - m[0], near.z - m[2])) + 'm内）';
      (at[near.name] ??= { n: 0, x: m[0], z: m[2], worst: 0 }).n++;
      if (process.env.SHOW && worst > +process.env.SHOW) console.log(near.name, z ? "南北" : "東西", worst.toFixed(2), pts.map((p) => p.map((v) => v.toFixed(2)).join(",")).join(" → "));
      at[near.name].worst = Math.max(at[near.name].worst, worst);
    }
  }
}
console.log(`丸瓦の列 ${rows} 本のうち、棟か隅棟を越えて 5cm 以上下がる列 ${bad} 本（いちばん大きい下がり ${drop.toFixed(2)}m）`);
for (const [n, e] of Object.entries(at).sort((a, b) => b[1].n - a[1].n).slice(0, 15)) console.log(String(e.n).padStart(6), n, `例 x=${e.x.toFixed(1)} z=${e.z.toFixed(1)}`, `最大 ${e.worst.toFixed(2)}m`);
console.log(`上ったあと平らに 0.6m 以上横へ進む列（隅棟を越えて隣の面に入った疑い） ${flat} 本（いちばん長い ${flatMax.toFixed(2)}m）`);
for (const [n, e] of Object.entries(flatAt).sort((a, b) => b[1].n - a[1].n).slice(0, 15)) console.log(String(e.n).padStart(6), n, `例 x=${e.x.toFixed(1)} y=${e.y.toFixed(1)} z=${e.z.toFixed(1)}`, `最長 ${e.t.toFixed(2)}m`);
console.log(`上らずに横たわる 0.6m 以上の列（谷・隅で向きの違う面に乗った疑い） ${lie} 本`);
for (const [n, e] of Object.entries(lieAt).sort((a, b) => b[1].n - a[1].n).slice(0, 12)) console.log(String(e.n).padStart(6), n, `例 x=${e.x.toFixed(1)} y=${e.y.toFixed(1)} z=${e.z.toFixed(1)}`);
