import { sin, min, hypot } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as talk from './talk.js';
import * as quest from './quest.js';
import { kind } from '../core/yobina.js';
/* 浮いて走る：鉄の童の足の裏から風を吹き、地面から少し浮いて、歩くより速く進む（今の版のホバー）。門や塀は、歩く時と同じに通れない */
const LIFT = 0.42;
let on = false,
  k = 0, // 浮いている高さ（0〜1）
  t = 0,
  v = 0,
  hum = 0,
  last = null;
export const active = () => on;
quest.word('hover', active);
export function toggle(eye) {
  on = !on && !!eye?.walk && !eye.room && !eye.ride;
  bus.emit('sfx', { k: kind() === 'kumo' ? (on ? 'kumo.on' : 'kumo.ochiru') : on ? 'uku.on' : 'uku.off' });
}
export function tick(dt, eye) {
  if (on && (!eye.walk || eye.room || eye.ride || talk.isOpen() || document.body.classList.contains('playing'))) on = false;
  eye.hover = on;
  if (!on && k < 0.001) {
    if (last) (last = null), (eye.lift = 0), eye.walk && (eye.fov = 58);
    return;
  }
  dt = min(dt, 0.1);
  t += dt;
  k += ((on ? 1 : 0) - k) * min(1, dt * 4);
  const wheel = kind() === 'kumo'; // 土蜘蛛は浮かず、六輪で突っ走る
  const now = last ? hypot(eye.x - last[0], eye.z - last[1]) / Math.max(dt, 0.001) : 0;
  last = [eye.x, eye.z];
  v += (min(1, now / (wheel ? 25 : 12)) - v) * min(1, dt * 3);
  eye.lift = wheel ? 0 : k * (LIFT + sin(t * 2.1) * 0.035 + sin(t * 3.7) * 0.015);
  if (eye.walk && !eye.room) eye.fov = 58 + (wheel ? 14 : 9) * v * k; // 速い時は、少し広く見える
  if (on && (hum -= dt) < 0) (hum = 0.32), bus.emit('sfx', { k: wheel ? 'kumo.hashiru' : 'uku', v: 0.35 + v * 0.65 });
}
export const info = () => ({ on, k: +k.toFixed(2), v: +v.toFixed(2) });
