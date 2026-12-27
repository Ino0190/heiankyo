import { hypot, min, max, abs } from '../core/core.js';
/* 指した所へ跳ぶ道のり：屋根から屋根へ、地面から屋根へ、屋根から地面へ。弧を描いて、決まった秒で着く
   鉄の童と鞠の童は tobu.js、土蜘蛛は noboru.js が、この弧に沿って体を運ぶ */
export const REACH = 22, // 届く横の長さ(m)
  RISE = 14; // 届く高さの差(m)
export const reach = (eye, y, p) => hypot(p.x - eye.x, p.z - eye.z) <= REACH && abs(p.y - y) <= RISE;
// 土蜘蛛が一跳びで上がれる屋根か。途中の軒を越える弧が、重い体には高すぎる時は、壁を伝う
export function heavy(eye, y, p, tops) {
  if (hypot(p.x - eye.x, p.z - eye.z) > 18 || p.y - y > 8 || y - p.y > RISE) return null;
  const L = arc(eye, y, p, tops, HEAVY);
  return L.h <= 7.5 ? L : null;
}
export function plan(eye, y, p) {
  const d = hypot(p.x - eye.x, p.z - eye.z);
  return { x: eye.x, z: eye.z, y, to: p, t: 0, T: min(1.6, 0.55 + d * 0.035 + abs(p.y - y) * 0.035), h: min(4.5, 1.3 + d * 0.13) + abs(p.y - y) * 0.5 };
}
// 鞠の童の弧：背のロケットで、途中にある物（tops＝[進んだ割合 u, 越える高さ y] の並び）を越える、いちばん低い放物線。
// 落ちる速さ GRAV を一定にして、高く跳ぶほど長く、遠いほど高くする（どの弧も、同じ重さの物が飛ぶ形になる）
const GRAV = 9,
  FAST = 17; // 横の速さの上限（m/秒）
// 土蜘蛛は重い：ぐっと沈んでから、低く速い弧で跳び、どすんと降りる（井内さん 2026-12-27「浮遊感はなく重たい物体がジャンプする放物線」）
export const HEAVY = { g: 26, fast: 24, up: 0.7, wait: 0.11 };
export function arc(eye, y, p, tops = [], { g = GRAV, fast = FAST, up = 1.3, wait = 0 } = {}) {
  const d = hypot(p.x - eye.x, p.z - eye.z),
    slow = (g * (d / fast) ** 2) / 8;
  let h = max(up + abs(p.y - y) * 0.62, slow);
  for (const [u, t] of tops) h = max(h, (t - y - (p.y - y) * u) / (4 * u * (1 - u)));
  return { x: eye.x, z: eye.z, y, to: p, t: 0, T: Math.sqrt((8 * h) / g), h, wait };
}
// 弧の上を dt だけ進む。着いたら true
export function along(L, dt, eye) {
  if (L.wait > 0) return (L.wait -= dt), (L.now = L.y), (L.vy = 0), false; // 踏み切る前の沈み込み
  L.t = min(1, L.t + dt / L.T);
  const u = L.t;
  eye.x = L.x + (L.to.x - L.x) * u;
  eye.z = L.z + (L.to.z - L.z) * u;
  L.now = L.y + (L.to.y - L.y) * u + 4 * L.h * u * (1 - u);
  L.vy = ((L.to.y - L.y) + 4 * L.h * (1 - 2 * u)) / L.T;
  return u >= 1;
}
// 空を行く：屋根より高い所まで上がり、行き先の手前から降りる。着いたら true。topAt＝屋根の高さ、groundAt＝地面の高さ
export function cruise(L, dt, eye, topAt, groundAt) {
  const dx = L.to.x - eye.x,
    dz = L.to.z - eye.z,
    d = hypot(dx, dz),
    ux = d ? dx / d : 0,
    uz = d ? dz / d : 0;
  L.v += (min(24, Math.sqrt(9 * d)) - L.v) * min(1, dt * 1.6);
  const v = min(d, L.v * dt);
  eye.x += ux * v;
  eye.z += uz * v;
  L.go = [ux * L.v, uz * L.v];
  let want = L.to.y + max(0, d - 3) * 0.55; // 行き先へ降りる坂
  const g = groundAt(eye.x, eye.z);
  if (d > 40) want = max(min(want, g + 26), g + 13);
  for (let r = 0; r < min(d - 2, 44); r += 2) {
    const t = topAt(eye.x + ux * r, eye.z + uz * r);
    if (t != null) want = max(want, t + 1.6 + min(4, (d - r) * 0.2));
  }
  if (d < 0.6) want = L.to.y - 1;
  L.vy += (max(-7, min(9, (want - L.now) * 1.5)) - L.vy) * min(1, dt * 3.5);
  L.now += L.vy * dt;
  return d < 0.6 && L.now <= L.to.y + 0.05;
}
// 弧の途中でやめる：いまの勢い { vy, go: [x, z] }
export const loose = (L) => (L.sky ? { vy: L.vy, go: L.go } : { vy: L.vy ?? 0, go: [(L.to.x - L.x) / L.T, (L.to.z - L.z) / L.T] });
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
