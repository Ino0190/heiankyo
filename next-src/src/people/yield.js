import { sin, cos, hypot } from '../core/core.js';
import { U } from '../environment/air.js';
import { carts } from './life.js';
import { walkAt } from './day.js';
import * as street from './street.js';
/* 道を譲る：近くを行く車を4台まで選び、場所と向きを U.uCar に書く。よける動きは、素材「人」の頂点シェーダーと body.js の yieldTo() */
export function tick(eye) {
  const T = U.uT.value,
    near = [];
  const add = (x, z, yaw) => {
    const d = hypot(x - eye.x, z - eye.z);
    if (d < 90) near.push([d, x, z, sin(yaw), cos(yaw)]);
  };
  if (eye.walk) {
    for (const c of carts) if (hypot(c.x - eye.x, c.z - eye.z) < 140) {
      const p = walkAt(c, T);
      add(p.x, p.z, p.yaw);
    }
    for (const t of street.moving()) add(t.px, t.pz, t.yaw);
  }
  near.sort((a, b) => a[0] - b[0]);
  U.uCar.value.forEach((v, i) => (near[i] ? v.set(near[i][1], near[i][2], near[i][3], near[i][4]) : v.set(1e9, 1e9, 0, 0)));
}
