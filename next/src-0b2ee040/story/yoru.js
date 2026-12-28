import { sin, cos, hypot, abs, min, PI, floor, hash } from '../core/core.js';
import { wallAt } from '../world/solid.js';
import { openAt } from '../world/water.js';
import { lend } from '../presentation/scatter.js';
import { clockOf, standY, indoors, aside } from '../people/body.js';
import { walkAt } from '../people/day.js';
import { variants } from '../people/body.js';
import * as post from './post.js';
/* 寄ってくる人：笛や踊りの音に、近くを歩いていた本人が、輪に加わりに来る（今の版の heianRingJoin と同じ考え）。新しい人は作らない
   道を歩く人の形は、たくさんまとめて描いているので、来る間だけ、その人を描くのをやめて（scatter.js の lend）、同じ衣・同じ姿の1人を歩かせる
   終わると、その人が本来いる所まで歩いて戻り、入れ替わる */
const PACE = 2.3, // 寄ってくる速さ（m/秒）
  REACH = 40, // この中の人が来る
  FAN = [0, 0.24, -0.24, 0.48, -0.48, 0.72, -0.72, 1, -1];
const pool = []; // 使い回す体 { p, look, v, busy }
let ring = [], // いま来ている人 { o, b, x, z, to: [x, z], m: 'come' | 'stay' | 'back' }
  seq = 0;
export const lines = []; // 話しかけた時のひとこと
export const folk = () => ring;
const variantOf = (o, look) => (o.v != null ? o.v : look === '童' ? 0 : floor(hash(o.x, o.z, 9) * variants(look)));
function body(look, v, o, name) {
  let b = pool.find((q) => !q.busy && q.look === look && q.v === v);
  if (!b) pool.push((b = { look, v, p: post.make({ type: look, name, robe: 0xffffff, i: v, lines }) }));
  b.busy = true;
  const a = b.p.m.geometry.attributes;
  a.iC.setXYZ(0, o.tint[0], o.tint[1], o.tint[2]);
  a.iW.setXYZW(0, 0, 1, o.walk[2], 1); // ずらしの値は本人と同じにする（踊るか、手拍子をするかが決まる）
  a.iC.needsUpdate = a.iW.needsUpdate = true;
  Object.assign(b.p, { name, who: name, size: o.s });
  return b;
}
const open = (x, z) => !wallAt(x, z) && !openAt(x, z);
function clear(x, z, a, b) {
  const n = Math.ceil(hypot(a - x, b - z) / 0.5) || 1;
  for (let i = 1; i <= n; i++) if (!open(x + ((a - x) * i) / n, z + ((b - z) * i) / n)) return false;
  return true;
}
// 道を歩いている p（voices.js の人）を、(x, z) のまわりの輪に呼ぶ。r＝輪の半径。来られれば true
export function call(p, x, z, r) {
  const o = p.body;
  if (!o || o.lent || o.who || o.zone || o.cart != null || !o.walk || p.hidden()) return false; // 売り子・整列の官人・車の供は、その場にいる
  const q = walkAt(o, clockOf(o));
  if (hypot(q.x - x, q.z - z) > REACH) return false;
  const a0 = Math.atan2(q.x - x, q.z - z),
    R = r + (seq % 3) * 0.7;
  for (const d of FAN) {
    const a = a0 + d,
      to = [x + sin(a) * R, z + cos(a) * R];
    if (ring.some((k) => k.m !== 'back' && hypot(k.to[0] - to[0], k.to[1] - to[1]) < 1.1)) continue;
    if (!open(...to) || !clear(q.x, q.z, ...to) || abs(standY(...to) - standY(x, z)) > 1) continue;
    if (!lend(o, true)) return false;
    seq++;
    const look = p.key.startsWith('w') ? p.key[1] : '庶',
      b = body(look, variantOf(o, look), o, p.name || p.who);
    ring.push({ o, b, x: q.x, z: q.z, yaw: q.yaw, to, m: 'come', wait: Math.random() * 0.8 });
    return true;
  }
  return false;
}
// 列に並ぶ官人のように、動かない人を、その場で1人分の体に替える（楽器を持たせるため。hayashi.js）
export function stand(p) {
  const o = p.body;
  if (!o || o.lent || o.who || o.cart != null || p.hidden() || !lend(o, true)) return null;
  const q = walkAt(o, clockOf({ ...o, lent: false })),
    look = p.key.startsWith('w') ? p.key[1] : '庶',
    k = { o, b: body(look, variantOf(o, look), o, p.name || p.who), x: q.x, z: q.z, yaw: q.yaw, to: [q.x, q.z], m: 'stay', wait: 0 };
  ring.push(k);
  return k;
}
export const send = () => ring.forEach((k) => k.m !== 'back' && ((k.m = 'back'), (k.wait = 0.8 + Math.random() * 2.4)));
const free = (k) => {
  lend(k.o, false);
  post.show(k.b.p, false);
  k.b.busy = false;
};
export const clearAll = () => (ring.forEach(free), (ring = []));
// 毎フレーム。(x, z)＝音のする所
export function tick(dt, x, z) {
  ring = ring.filter((k) => {
    if (k.wait > 0) k.wait -= dt;
    let to = k.to;
    if (k.m === 'back') {
      const q = walkAt(k.o, clockOf({ ...k.o, lent: false }));
      if (indoors({ ...k.o, lent: false }) || hypot(k.x - x, k.z - z) > 90) return free(k), false;
      to = [q.x, q.z];
      if (hypot(q.x - k.x, q.z - k.z) < 0.35) return free(k), false;
    }
    const dx = to[0] - k.x,
      dz = to[1] - k.z,
      d = hypot(dx, dz),
      go = !(k.wait > 0) && d > 0.05,
      v = go ? min(d, (k.m === 'back' ? PACE * 1.15 : PACE) * dt) : 0;
    if (go) (k.x += (dx / d) * v), (k.z += (dz / d) * v);
    else if (k.m === 'come' && d <= 0.05) k.m = 'stay';
    const want = go ? Math.atan2(dx, dz) : k.m === 'back' ? k.yaw : Math.atan2(x - k.x, z - k.z),
      e = want - k.yaw;
    k.yaw += Math.atan2(sin(e), cos(e)) * min(1, dt * 6);
    post.show(k.b.p, true);
    post.put(k.b.p, k.x, k.z, k.yaw, go ? PACE * 0.6 : 0);
    return true;
  });
}
