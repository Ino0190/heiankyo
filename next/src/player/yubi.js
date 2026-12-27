import { THREE, sin, cos, hypot, min, abs } from '../core/core.js';
import { scene } from '../presentation/scatter.js';
import { Y } from '../world/terrain.js';
import { floorAt, wallAt, move } from '../world/solid.js';
import * as yane from '../world/yane.js';
import { eye, view } from './controls.js';
import * as omakase from './omakase.js';
import * as sugata from './sugata.js';
import * as tobu from './tobu.js';
import * as noboru from './noboru.js';
import * as rou from './rou.js';
import * as leap from './leap.js';
import * as talk from '../story/talk.js';
import * as hoshi from '../environment/hoshi.js';
/* 指した所へ行く：地面を押すと、そこへ向かう。向かっている間にもう一度押すたびに、歩く → 走る → 浮いて走る → もっと速く、と加速する
   屋根を押すと、跳び乗る（遠ければ、届く所まで近づいてから）。屋根の上から地面を押すと、跳び降りる
   まっすぐ行ける所は自分で進み、途中に壁がある遠い所は、道をさがす仕組み（omakase.js）に渡す。自分で動けば、そこで終わる */
const GEAR = [4.2, 8, 12, 20], // 押すたびの速さ（m/秒）
  WHEEL = [5.2, 14.4, 25.6, 32], // 土蜘蛛
  FAR = 160;
let cam = null,
  G = null, // { x, z, y と roof（屋根の時）, gear, v いまの速さ, left 止まっていた秒 }
  later = null, // 道をたどって近づいてから、跳び乗る屋根
  at = null; // 光る印
const kumo = () => sugata.kumo(),
  legs = () => (kumo() ? noboru : tobu);
export const cam_ = (c) => (cam = c);
export const going = () => !!G;
export const stop = () => ((G = null), (eye.rushTo = false));
const busy = () => !(eye.walk || eye.room) || eye.ride || eye.tour || eye.fly || eye.dizzy || rou.on() || view.zoom > 0.1 || talk.isOpen() || document.body.matches('.playing,.riding,.hajimari,.meguri');
const aloft = () => (kumo() ? noboru.state()?.m === 'air' || noboru.state()?.m === 'drop' : !!tobu.air());
const feet = () => (eye.room ? 0 : kumo() ? noboru.footY(eye) : (tobu.footY() ?? Y(eye.x, eye.z) + floorAt(eye.x, eye.z)));
const D = new THREE.Vector3();
// 画面の点が指している所。屋根の上なら { roof: true, y }。壁に当たったら、その足もと
function ground(px, py) {
  D.set((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2, 0.5).unproject(cam).sub(cam.position).normalize();
  const o = cam.position;
  if (eye.room) {
    const t = (o.y - eye.room.y) / -D.y;
    return D.y < -0.02 && t < 60 ? { x: o.x + D.x * t, z: o.z + D.z * t } : null;
  }
  yane.warm(o.x, o.z);
  const skip = sugata.out() ? hypot(o.x - eye.x, o.z - eye.z) * 0.9 : 0; // うしろの目と体の間にある物は、透けているので指せない
  for (let t = 0.6; t < FAR; t += 0.3 + t * 0.012) {
    const x = o.x + D.x * t,
      y = o.y + D.y * t,
      z = o.z + D.z * t,
      g = Y(x, z) + floorAt(x, z);
    if (y <= g + 0.05) return { x, z, y: g };
    if (t < skip || !yane.solid(x, z, y - 0.15, y + 0.15)) continue;
    const top = yane.top(x, z);
    if (top != null && y > top - 0.8 - t * 0.012 && top - g > 1.2) {
      // 屋根の縁なら、少し奥へ
      const f = hypot(D.x, D.z) || 1,
        a = x + (D.x / f) * 0.6,
        b = z + (D.z / f) * 0.6,
        q = yane.top(a, b);
      return q != null && abs(q - top) < 1.5 ? { x: a, z: b, y: q, roof: true } : { x, z, y: top, roof: true };
    }
    return y - g < 14 ? { x: x - D.x * 0.8, z: z - D.z * 0.8, y: g } : null;
  }
  return null;
}
const clear = (p) => {
  const d = hypot(p.x - eye.x, p.z - eye.z);
  for (let r = 0.6; r < d - 0.6; r += 0.4) if (wallAt(eye.x + ((p.x - eye.x) * r) / d, eye.z + ((p.z - eye.z) * r) / d)) return false;
  return true;
};
// 屋根の上を、段なしに歩いて行けるか
const roofWay = (p) => {
  const d = hypot(p.x - eye.x, p.z - eye.z);
  let h = feet();
  for (let r = 0.5; r < d; r += 0.5) {
    const t = yane.top(eye.x + ((p.x - eye.x) * r) / d, eye.z + ((p.z - eye.z) * r) / d);
    if (t == null || abs(t - h) > 0.7) return false;
    h = t;
  }
  return true;
};
export function to(p, fast = 0) {
  if (busy()) return;
  const gear = min(GEAR.length - 1, typeof fast === 'number' ? fast : fast ? 1 : 0);
  if (omakase.on()) omakase.stop();
  const d = eye.room ? 0 : hypot(p.x - eye.x, p.z - eye.z),
    up = !eye.room && feet() - (Y(eye.x, eye.z) + floorAt(eye.x, eye.z)) > 1.2, // いま屋根の上か
    v = G?.v;
  stop();
  later = null;
  if (!eye.room) shine(p);
  if (p.roof || up) {
    if (up && p.roof && roofWay(p)) p = { ...p, walk: true };
    else if (!aloft() && legs().jumpTo(eye, p)) return;
    else if (p.roof && d > leap.REACH && !clear(p)) return (later = { ...p, gear }), omakase.to(eye, { name: '指した所', spawn: [p.x, p.z] }, gear);
  } else if (!eye.room && d > 8 && !clear(p)) return omakase.to(eye, { name: p.name || '指した所', spawn: [p.x, p.z] }, gear);
  G = { x: p.x, z: p.z, y: p.y, roof: p.roof && !p.walk, gear, v: v || 0, left: 0, px: null, yaw: eye.yaw, free: !!eye.room, near: p.near || 0.35 };
}
function shine(p) {
  if (!at) {
    at = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.55, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    at.renderOrder = 6;
    scene.add(at);
  }
  at.position.set(p.x, (p.roof ? p.y + 0.12 : Y(p.x, p.z) + floorAt(p.x, p.z) + 0.06), p.z);
  at.userData.t = 0;
  at.visible = true;
}
{
  const c = document.getElementById('view');
  let d = null;
  c.addEventListener('pointerdown', (e) => (d = d ? { bad: true } : { x: e.clientX, y: e.clientY, t: performance.now() }));
  c.addEventListener('pointercancel', () => (d = null));
  c.addEventListener('pointerup', (e) => {
    const q = d;
    d = null;
    if (!q || q.bad || e.button || !cam || hypot(e.clientX - q.x, e.clientY - q.y) > 9 || performance.now() - q.t > 450 || busy()) return;
    const p = ground(e.clientX, e.clientY);
    if (p) to(p, G ? G.gear + 1 : omakase.one() ? omakase.gait() + 1 : 0);
    else hoshi.point(e.clientX, e.clientY, cam); // 空：星の名
  });
}
export const info = () => G && { gear: G.gear, v: +G.v.toFixed(1), roof: !!G.roof };
export function tick(dt) {
  if (at?.visible) {
    const t = (at.userData.t += dt);
    at.material.opacity = Math.max(0, 0.9 - t * 0.7);
    at.scale.setScalar(1 + t * 0.6);
    if (t > 1.3) at.visible = false;
  }
  if (later && !omakase.one()) {
    // 道をたどって近づいた。届けば跳び乗る
    const p = later;
    later = null;
    if (!busy() && hypot(p.x - eye.x, p.z - eye.z) < leap.REACH + 6) to(p, p.gear);
  } else if (later && !busy() && !aloft() && leap.reach(eye, feet(), later)) {
    const p = later;
    later = null;
    omakase.stop();
    if (!legs().jumpTo(eye, p)) to(p, p.gear);
  }
  if (!G) return;
  const p = eye.room || eye;
  if (busy()) return stop();
  const dx = G.x - p.x,
    dz = G.z - p.z,
    d = hypot(dx, dz);
  if (aloft()) return (G.px = null), void (G.air = [dx, dz]); // 跳んでいる間は、勢いにまかせる
  if (G.air) {
    if (G.air[0] * dx + G.air[1] * dz <= 0) return stop(); // 跳び越した
    G.air = null;
  }
  if (G.px != null && hypot(p.x - G.px, p.z - G.pz) > 0.03) return stop(); // 自分で動いた
  if (d < G.near) return stop();
  if (G.roof && legs().jumpTo(eye, G)) return stop();
  if (abs(eye.yaw - G.yaw) > 0.002) G.free = true; // 自分で見回している間は、向きを直さない
  if (!G.free && d > 1.5) {
    const a = Math.atan2(-dx, -dz) - eye.yaw;
    eye.yaw += Math.atan2(sin(a), cos(a)) * min(1, dt * 1.8);
  }
  G.yaw = eye.yaw;
  dt = min(dt, 0.1);
  eye.rushTo = !eye.room && G.gear > 1;
  G.v += (min((kumo() ? WHEEL : GEAR)[G.gear], 2.4 + d * 2.2) - G.v) * min(1, dt * 4); // なめらかに速くなり、着く前にゆるめる
  const v = min(d, G.v * dt * (eye.room ? 0.7 : 1)),
    [x, z] = [p.x, p.z];
  if (eye.room) eye.room.move((dx / d) * v, (dz / d) * v);
  else if (eye.step) eye.step(eye, (dx / d) * v, (dz / d) * v);
  else move(eye, (dx / d) * v, (dz / d) * v);
  const climbing = kumo() && /wall|eave/.test(noboru.state()?.m || '');
  G.left = hypot(p.x - x, p.z - z) < v * 0.25 && !climbing ? G.left + dt : 0;
  if (G.left > (kumo() ? 0.9 : 0.4)) {
    const q = { ...G };
    stop();
    if (!eye.room && d > 6 && eye.y == null) omakase.to(eye, { name: '指した所', spawn: [q.x, q.z] }, q.gear), q.roof && (later = q);
    return;
  }
  G.px = p.x;
  G.pz = p.z;
}
