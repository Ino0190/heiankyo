import { hypot, min, max, abs } from '../core/core.js';
/* 指した所へ跳ぶ道のり：屋根から屋根へ、地面から屋根へ、屋根から地面へ。弧を描いて、決まった秒で着く
   鉄の童と鞠の童は tobu.js、土蜘蛛は noboru.js が、この弧に沿って体を運ぶ */
export const REACH = 22, // 届く横の長さ(m)
  RISE = 14; // 届く高さの差(m)
export const reach = (eye, y, p) => hypot(p.x - eye.x, p.z - eye.z) <= REACH && abs(p.y - y) <= RISE;
export function plan(eye, y, p) {
  const d = hypot(p.x - eye.x, p.z - eye.z);
  return { x: eye.x, z: eye.z, y, to: p, t: 0, T: min(1.6, 0.55 + d * 0.035 + abs(p.y - y) * 0.035), h: min(4.5, 1.3 + d * 0.13) + abs(p.y - y) * 0.5 };
}
// 弧の上を dt だけ進む。着いたら true
export function along(L, dt, eye) {
  L.t = min(1, L.t + dt / L.T);
  const u = L.t;
  eye.x = L.x + (L.to.x - L.x) * u;
  eye.z = L.z + (L.to.z - L.z) * u;
  L.now = L.y + (L.to.y - L.y) * u + 4 * L.h * u * (1 - u);
  L.vy = ((L.to.y - L.y) + 4 * L.h * (1 - 2 * u)) / L.T;
  return u >= 1;
}
// 動いている向きへの勢い：跳ぶ時に使う。at が前の場所を覚える
export function pace() {
  let x = null,
    z = null,
    v = [0, 0];
  return {
    tick(eye, dt) {
      if (x != null) {
        const a = (eye.x - x) / max(dt, 0.001),
          b = (eye.z - z) / max(dt, 0.001),
          k = min(1, dt * 14);
        if (hypot(a, b) < 45) v = [v[0] + (a - v[0]) * k, v[1] + (b - v[1]) * k];
      }
      x = eye.x;
      z = eye.z;
    },
    // 止まっていれば [0, 0]。動いていれば、少し勢いを付けた速さ
    push() {
      const s = hypot(...v);
      return s < 0.8 ? [0, 0] : v.map((q) => (q / s) * min(20, max(6, s * 1.2)));
    },
  };
}
