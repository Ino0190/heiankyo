import { THREE, sin, cos, hypot, min, abs } from '../core/core.js';
import { scene } from '../presentation/scatter.js';
import { Y } from '../world/terrain.js';
import { floorAt, wallAt, move } from '../world/solid.js';
import * as yane from '../world/yane.js';
import { eye, view } from './controls.js';
import * as omakase from './omakase.js';
import * as talk from '../story/talk.js';
import * as hoshi from '../environment/hoshi.js';
/* 指した所へ歩く：地面を押すと、そこへ歩いていく。歩いている間にもう一度押すと走る（今の版の heianClickRoute）
   まっすぐ行ける所は自分で歩き、途中に壁がある遠い所は、道をさがす仕組み（omakase.js）に渡す。自分で動けば、そこで終わる */
const WALK = 4.2,
  RUN = 9,
  FAR = 160;
let cam = null,
  G = null, // { x, z, run, left 止まっていた秒 }
  at = null; // 光る印
export const cam_ = (c) => (cam = c);
export const going = () => !!G;
export const stop = () => (G = null);
const busy = () => !(eye.walk || eye.room) || eye.ride || eye.tour || eye.fly || eye.step || eye.hover || (eye.y != null && !eye.room) || view.zoom > 0.1 || talk.isOpen() || document.body.matches('.playing,.riding,.hajimari,.meguri');
const D = new THREE.Vector3();
// 画面の点が指している地面。建物に当たったら、その足もと
function ground(px, py) {
  D.set((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2, 0.5).unproject(cam).sub(cam.position).normalize();
  const o = cam.position;
  if (eye.room) {
    const t = (o.y - eye.room.y) / -D.y;
    return D.y < -0.02 && t < 60 ? { x: o.x + D.x * t, z: o.z + D.z * t } : null;
  }
  yane.warm(o.x, o.z);
  for (let t = 0.6; t < FAR; t += 0.3 + t * 0.012) {
    const x = o.x + D.x * t,
      y = o.y + D.y * t,
      z = o.z + D.z * t,
      g = Y(x, z) + floorAt(x, z);
    if (y <= g + 0.05) return { x, z };
    if (yane.solid(x, z, y - 0.15, y + 0.15)) return y - g < 14 ? { x: x - D.x * 0.8, z: z - D.z * 0.8 } : null;
  }
  return null;
}
const clear = (p) => {
  const d = hypot(p.x - eye.x, p.z - eye.z);
  for (let r = 0.6; r < d - 0.6; r += 0.4) if (wallAt(eye.x + ((p.x - eye.x) * r) / d, eye.z + ((p.z - eye.z) * r) / d)) return false;
  return true;
};
export function to(p, run = false) {
  if (busy()) return;
  if (omakase.on()) omakase.stop();
  const d = eye.room ? 0 : hypot(p.x - eye.x, p.z - eye.z);
  G = null;
  if (!eye.room && d > 8 && !clear(p)) return omakase.to(eye, { name: p.name || '指した所', spawn: [p.x, p.z] });
  G = { x: p.x, z: p.z, run, left: 0, px: null, yaw: eye.yaw, free: !!eye.room, near: p.near || 0.35 };
  if (!eye.room) shine(p);
}
function shine(p) {
  if (!at) {
    at = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.55, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    at.renderOrder = 6;
    scene.add(at);
  }
  at.position.set(p.x, Y(p.x, p.z) + floorAt(p.x, p.z) + 0.06, p.z);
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
    if (!q || q.bad || e.button || !cam || hypot(e.clientX - q.x, e.clientY - q.y) > 9 || performance.now() - q.t > 380 || busy()) return;
    const p = ground(e.clientX, e.clientY);
    if (p) to(p, !!G);
    else hoshi.point(e.clientX, e.clientY, cam); // 空：星の名
  });
}
export function tick(dt) {
  if (at?.visible) {
    const t = (at.userData.t += dt);
    at.material.opacity = Math.max(0, 0.9 - t * 0.7);
    at.scale.setScalar(1 + t * 0.6);
    if (t > 1.3) at.visible = false;
  }
  if (!G) return;
  const p = eye.room || eye;
  if (busy() || (G.px != null && hypot(p.x - G.px, p.z - G.pz) > 0.03)) return stop(); // 自分で動いた
  const dx = G.x - p.x,
    dz = G.z - p.z,
    d = hypot(dx, dz);
  if (d < G.near) return stop();
  if (abs(eye.yaw - G.yaw) > 0.002) G.free = true; // 自分で見回している間は、向きを直さない
  if (!G.free && d > 1.5) {
    const a = Math.atan2(-dx, -dz) - eye.yaw;
    eye.yaw += Math.atan2(sin(a), cos(a)) * min(1, dt * 1.8);
  }
  G.yaw = eye.yaw;
  const v = min(d, (G.run ? RUN : WALK) * min(dt, 0.1) * (eye.room ? 0.7 : 1)),
    [x, z] = [p.x, p.z];
  if (eye.room) eye.room.move((dx / d) * v, (dz / d) * v);
  else move(eye, (dx / d) * v, (dz / d) * v);
  G.left = hypot(p.x - x, p.z - z) < v * 0.25 ? G.left + dt : 0;
  if (G.left > 0.4) {
    const q = { ...G };
    stop();
    if (!eye.room && d > 6) omakase.to(eye, { name: '指した所', spawn: [q.x, q.z] });
    return;
  }
  G.px = p.x;
  G.pz = p.z;
}
