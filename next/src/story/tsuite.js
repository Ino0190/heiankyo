import { sin, cos, abs, hypot, min } from '../core/core.js';
import * as bus from '../core/bus.js';
import { U } from '../environment/air.js';
import { move } from '../world/solid.js';
import { carts } from '../people/life.js';
import { walkAt } from '../people/day.js';
import { clockOf } from '../people/body.js';
import * as street from '../people/street.js';
import * as talk from './talk.js';
/* ついていく：近くを行く牛車・荷車・検非違使・行商の、8m後ろを歩く。歩く・話す・もう一度押すと、やめる。今の版の HEIAN_FOLLOW と同じ決まり（はじめる距離だけ、見える近さの40mにした） */
const REACH = 40,
  KEEP = 8,
  LOSE = 90;
let F = null, // { name, pos(), x, z（前のコマで自分がいた所）, yaw, free（目を動かしてからの秒）, stuck }
  list = [];
const label = (n) => (/検非違使/.test(n) ? '検非違使' : /牛車/.test(n) && !/荷/.test(n) ? '牛車' : /荷|往来/.test(n) ? '荷車' : /行商/.test(n) ? '行商' : null);
function look(eye) {
  const T = U.uT.value,
    out = [];
  for (const t of street.all()) {
    if (!t.seen || t.form !== 'm' || !t.v || t.still || t.px == null) continue;
    const n = label(t.name);
    if (n) out.push({ name: n, d: hypot(t.px - eye.x, t.pz - eye.z), pos: () => (t.seen && t.form === 'm' ? { x: t.px, z: t.pz } : null) });
  }
  for (const c of carts) if (hypot(c.x - eye.x, c.z - eye.z) < 90) {
    const p = walkAt(c, clockOf(c));
    out.push({ name: '牛車', d: hypot(p.x - eye.x, p.z - eye.z), pos: () => walkAt(c, clockOf(c)) });
  }
  return out.filter((o) => o.d < REACH).sort((a, b) => a.d - b.d);
}
export const on = () => !!F;
export const seen = () => list; // いま近くにいる、ついていける物（player/omakase.js）
export const can = () => list[0]?.name || null;
export function start(eye, who) {
  const o = who || look(eye)[0]; // who＝話して決めた相手（hakobu.js）
  if (!o) return false;
  F = { ...o, x: eye.x, z: eye.z, yaw: eye.yaw, free: 9, stuck: 0, went: 0 };
  bus.emit('notice', { t: o.name + 'についていく' });
  return true;
}
export function stop(why) {
  if (!F) return;
  if (why) bus.emit('notice', { t: why });
  if (F.went > 30) bus.emit('note', { t: `${F.name}のあとを、${Math.round(F.went / 10) * 10}mほどついていった。` });
  F = null;
}
let at = 0;
export function tick(now, dt, eye) {
  if (now > at) (at = now + 500), (list = eye.walk && !eye.room && !eye.ride ? look(eye) : []);
  if (!F) return;
  dt = min(dt, 0.1);
  if (!eye.walk || eye.room || eye.ride || talk.isOpen() || document.body.classList.contains('playing')) return stop();
  if (hypot(eye.x - F.x, eye.z - F.z) > 0.02) return stop('ついていくのをやめた'); // 自分で歩いた
  const p = F.pos();
  if (!p) return stop(F.name + 'が見えなくなった');
  const dx = p.x - eye.x,
    dz = p.z - eye.z,
    d = hypot(dx, dz);
  if (d > LOSE) return stop(F.name + 'を見失った');
  if (d > KEEP) {
    const v = min(3.2, 1.1 + (d - KEEP) * 0.5) * dt,
      x = eye.x,
      z = eye.z;
    move(eye, (dx / d) * v, (dz / d) * v);
    const got = hypot(eye.x - x, eye.z - z);
    if (F.went < 20 && F.went + got >= 20) bus.emit('deed', { k: 'follow' });
    F.went += got;
    F.stuck = got < v * 0.2 ? F.stuck + dt : 0;
    if (F.stuck > 4) return stop('道がふさがれて、ついていけない');
  }
  (F.x = eye.x), (F.z = eye.z);
  // 目は、相手のほうへゆっくり向ける。自分で見回したら、3秒待つ
  F.free = abs(eye.yaw - F.yaw) > 0.002 ? 0 : F.free + dt;
  if (F.free > 3) {
    const a = Math.atan2(-dx, -dz) - eye.yaw,
      t = Math.atan2(sin(a), cos(a));
    if (abs(t) > 0.08) eye.yaw += t * min(1, dt * 1.4);
  }
  F.yaw = eye.yaw;
}
export const info = () => ({ on: F && { name: F.name, went: +F.went.toFixed(1) }, list: list.map((o) => [o.name, +o.d.toFixed(1)]) });
