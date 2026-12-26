import { sin, cos, hypot, min, max, clamp } from '../core/core.js';
import { U } from '../environment/air.js';
import { carts } from './life.js';
import { walkAt } from './day.js';
import { clockOf } from './body.js';
import { Y } from '../world/terrain.js';
import * as bus from '../core/bus.js';
import * as street from './street.js';
/* 道を譲る：近くを行く車を4台まで選び、場所と向きを U.uCar に書く。よける動きは、素材「人」の頂点シェーダーと body.js の yieldTo() */
export function tick(eye, dt) {
  halt(eye, min(dt, 0.1));
  const near = [];
  const add = (x, z, yaw) => {
    const d = hypot(x - eye.x, z - eye.z);
    if (d < 90) near.push([d, x, z, sin(yaw), cos(yaw)]);
  };
  if (eye.walk) {
    for (const c of carts) if (hypot(c.x - eye.x, c.z - eye.z) < 140) {
      const p = walkAt(c, clockOf(c));
      add(p.x, p.z, p.yaw);
    }
    for (const t of street.moving()) add(t.px, t.pz, t.yaw);
  }
  near.sort((a, b) => a[0] - b[0]);
  U.uCar.value.forEach((v, i) => (near[i] ? v.set(near[i][1], near[i][2], near[i][3], near[i][4]) : v.set(1e9, 1e9, 0, 0)));
}

/* 土蜘蛛が近づくと、牛車と荷車はその場で止まり、離れるとまた動き出す。脇へは逃げない。
   朱雀大路の16台（life.js）は、止まっていた秒を U.uHalt に、歩みを U.uPace に書く。お供も同じ番号を持つので、一緒に止まる。
   ほかの車（street.js）は、t.pace を読んで進む */
const NEAR = 11, // 牛の鼻先から車のうしろまでの、どこかからこの近さで止まる
  FAR = 15; // ここまで離れたら動き出す
const spider = (o, x, z, yaw, eye) => {
  let d = 1e9;
  if (U.uKumo.value > 0.5 && eye.walk && !eye.room) {
    const dx = eye.x - x,
      dz = eye.z - z,
      a = clamp(dx * sin(yaw) + dz * cos(yaw), -3, 6.5);
    d = hypot(dx - a * sin(yaw), dz - a * cos(yaw), eye.y == null ? 0 : max(0, eye.y - Y(eye.x, eye.z)));
  }
  const was = !!o.afraid;
  o.afraid = d < (was ? FAR : NEAR);
  if (o.afraid !== was) bus.emit('kowai', { x, z, on: o.afraid });
};
const ease = (o, dt) => (o.pace = clamp((o.pace ?? 1) + (o.afraid ? -dt / 0.7 : dt / 1.4), 0, 1));
function halt(eye, dt) {
  carts.forEach((c, i) => {
    if (!c.afraid && (c.pace ?? 1) === 1 && (U.uKumo.value < 0.5 || hypot(c.x - eye.x, c.z - eye.z) > 70)) return;
    const p = walkAt(c, clockOf(c));
    spider(c, p.x, p.z, p.yaw, eye);
    ease(c, dt);
    const h = U.uHalt.value[i >> 2];
    h.setComponent(i & 3, h.getComponent(i & 3) + dt * (1 - c.pace));
    U.uPace.value[i >> 2].setComponent(i & 3, c.pace);
  });
  for (const t of street.wheeled()) (spider(t, t.px, t.pz, t.yaw, eye), ease(t, dt));
}
export const info = () => ({ halted: carts.filter((c) => c.afraid).length, street: street.wheeled().filter((t) => t.afraid).map((t) => t.name) });
