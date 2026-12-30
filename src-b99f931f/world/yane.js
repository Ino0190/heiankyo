import { floor, gunzip } from '../core/core.js';
import { has } from './tiles.js';
import { wallAt } from './solid.js';
/* 屋根の高さ：0.5mのマスごとに、いちばん高い面と、頭の上でいちばん低い面（軒裏・天井）の表（data/y_*.gz。tools/bake_yane.py が作る）。
   鞠の童が屋根に降りる所（player/tobu.js）と、うしろから見る目の置き場所（player/sugata.js）が使う。使う時だけ、いる所のまわりを読む */
const N = 480,
  maps = new Map();
let info = null;
const get = (a, b) => {
  const k = a + '_' + b;
  if (!maps.has(k)) {
    maps.set(k, null);
    if (has('0_' + k))
      Promise.all([gunzip('y_' + k + '.gz'), (info ??= fetch('data/tiles.json').then((r) => r.json()))])
        .then(([z, t]) => {
          const q = new Uint16Array(N * N * 2),
            n = q.length;
          for (let r = 0, i = 0; r < N * 2; r++) for (let c = 0, v = 0; c < N; c++, i++) q[i] = v = (v + (z[i] | (z[n + i] << 8))) & 65535;
          maps.set(k, { q, y: t['0_' + k][4] - 50 });
        })
        .catch(() => maps.set(k, false)); // 表の無い区画（建物の無い所）
    else maps.set(k, false);
  }
  return maps.get(k);
};
const at = (x, z, low) => {
  const a = floor(x / 240),
    b = floor(z / 240),
    m = get(a, b);
  if (!m) return null;
  const v = m.q[(low ? N * N : 0) + floor((z - b * 240) * 2) * N + floor((x - a * 240) * 2)];
  return v ? m.y + v / 10 : null;
};
export const top = (x, z) => at(x, z, false); // いちばん高い面（世界の高さ）。無ければ null
export const under = (x, z) => at(x, z, true); // 頭の上でいちばん低い面
export const ready = (x, z) => get(floor(x / 240), floor(z / 240)) !== null;
// まわりの区画を先に読んでおく
export function warm(x, z, r = 90) {
  for (const i of [-r, r]) for (const j of [-r, r]) get(floor((x + i) / 240), floor((z + j) / 240));
}
// 高さ y0〜y1 の間に、壁か屋根があるか
export function solid(x, z, y0, y1) {
  const t = top(x, z);
  if (t == null) return wallAt(x, z) && !ready(x, z); // 表がまだ届いていない所は、歩く時の壁と同じに扱う
  if (y0 >= t) return false;
  if (wallAt(x, z)) return true;
  const u = under(x, z);
  return u != null && y1 > u;
}
