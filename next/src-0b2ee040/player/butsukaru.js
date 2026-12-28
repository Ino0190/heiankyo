import { THREE, sin, cos, min, PI } from '../core/core.js';
import * as bus from '../core/bus.js';
import { scene } from '../presentation/scatter.js';
import * as sugata from './sugata.js';
import { move } from '../world/solid.js';
/* ぶつかる：走っていて壁などに正面から当たると、よろけて、頭のまわりを星が回る（今の版の HEIAN_CRASH。2.6秒動けない）
   鞠の童は風船なので、よろけずに、ボヨヨンと弾んで戻る（今の版の HEIAN_BOUNCE）。土蜘蛛は壁を登る。飛んでいる間と、歩いている時は起きない（井内さん 2026-12-27） */
const STUN = 2.6,
  COOL = 1.2;
let t = 99, // ぶつかってからの秒
  stars = null,
  n = 0;
export const dizzy = () => t < STUN;
let B = null; // 弾んでいる間 { t, dur, x, z 戻る向き, dist, done, hop }
bus.on('butsukaru', ({ go }) => {
  if (sugata.mari() && go) {
    const v = Math.hypot(...go) || 1,
      dist = min(7, 1.4 + Math.max(0, v - 2) * 0.3),
      u = (dist - 1.4) / 5.6;
    B = { t: 0, dur: 0.5 + 0.35 * u, x: -go[0] / v, z: -go[1] / v, dist, done: 0, hop: 0.4 + 0.9 * u };
    sugata.boing(0.17 * (0.75 + 0.5 * u), 16, 2.8);
    return bus.emit('sfx', { k: 'mari.ochiru', v: 1 });
  }
  if (t < STUN + COOL || sugata.kumo()) return;
  t = 0;
  n++;
  bus.emit('sfx', { k: 'butsukaru' });
});
function build() {
  const v = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }),
    g = v.getContext('2d');
  g.translate(32, 34);
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 12 : 28,
      a = -PI / 2 + (i * PI) / 5;
    g[i ? 'lineTo' : 'moveTo'](cos(a) * r, sin(a) * r);
  }
  g.closePath();
  g.fillStyle = '#ffe066';
  g.fill();
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.strokeStyle = '#e0a010';
  g.stroke();
  const map = Object.assign(new THREE.CanvasTexture(v), { colorSpace: THREE.SRGBColorSpace });
  stars = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false }));
    s.renderOrder = 6;
    stars.add(s);
  }
  scene.add(stars);
}
// 姿（sugata.js）より先に呼ぶ
export function tick(dt, eye, feet) {
  t += dt;
  eye.pop = 0;
  if (B) {
    const q = min(1, (B.t += min(dt, 0.1)) / B.dur),
      s = B.dist * (1 - (1 - q) ** 3) - B.done;
    if (!eye.walk || eye.room || eye.y != null || q >= 1) B = null;
    else move(eye, B.x * s, B.z * s), (B.done += s), (eye.pop = B.hop * sin(q * PI)), (eye.pose = { yaw: Math.atan2(-B.x, -B.z) });
  }
  eye.dizzy = t < STUN && !!eye.walk && !eye.room;
  if (!eye.dizzy) return stars && (stars.visible = false);
  sugata.act({ clip: 'crash', t, fix: true });
  if (!stars) build();
  stars.visible = sugata.seen();
  if (!stars.visible) return;
  const pop = min(1, t / 0.12),
    fade = min(1, (STUN - t) / 0.5),
    r = 0.62 * (0.6 + 0.4 * pop);
  stars.position.set(eye.x, feet + 2.15, eye.z);
  stars.children.forEach((s, i) => {
    const a = t * 7 + (i * PI * 2) / 5;
    s.position.set(cos(a) * r, sin(a * 2 + i) * 0.05, sin(a) * r * 0.8);
    s.scale.setScalar(0.42 * pop * (0.8 + 0.2 * sin(t * 12 + i * 2)));
    s.material.opacity = fade;
  });
}
export const info = () => ({ t, n, on: t < STUN });
