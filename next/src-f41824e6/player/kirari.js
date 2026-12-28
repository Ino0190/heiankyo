import { THREE, sin } from '../core/core.js';
import { U } from '../environment/air.js';
import { scene } from '../presentation/scatter.js';
import * as dou from '../people/dou.js';
/* 童の小さな灯：触角の先の赤い玉と、胸のへこみの奥の計器に、にじむ光を重ねる（井内さん 2026-12-27「まだ光ってない」）
   部品そのものの明るさは people/dou.js。昼は弱く、夜は強い。体の陰に入れば隠れる */
const KIND = { ball: { color: 0xff4a1c, size: 0.62, day: 0.75 }, meter: { color: 0x4dff96, size: 0.66, day: 0.6 }, dial: { color: 0xffbe3c, size: 0.46, day: 0.28, night: 0.5 } }; // dial＝鉄の童の、黄色い計器
let tex = null;
const pool = [],
  P = new THREE.Vector3();
function halo() {
  const c = document.createElement('canvas'),
    g = (c.width = c.height = 64) && c.getContext('2d'),
    r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.16, 'rgba(255,255,255,.62)');
  r.addColorStop(0.42, 'rgba(255,255,255,.17)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
export function off() {
  for (const s of pool) s.visible = false;
}
// body＝いまの体（dou.js）、yaw＝体の向き
export function tick(body, yaw) {
  let n = 0;
  const night = U.uNight.value,
    t = U.uT.value;
  for (const k of ['ball', 'meter'])
    for (const j of body.part[k] || []) {
      const q = k === 'meter' && body.kind === 'tin' ? KIND.dial : KIND[k];
      let s = pool[n];
      if (!s) {
        tex ||= halo();
        s = pool[n] = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
        s.renderOrder = 7;
        scene.add(s);
      }
      n++;
      dou.point(body, j, ...body.mid[j], P);
      if (k === 'meter') (P.x += sin(yaw) * 0.14), (P.z += Math.cos(yaw) * 0.14); // へこみの口まで出す
      s.position.copy(P);
      s.material.color.set(q.color);
      s.material.opacity = (q.day + ((q.night ?? 1) - q.day) * night) * (0.8 + 0.2 * sin(t * 2.4));
      s.scale.setScalar(q.size * (1 + 0.5 * night));
      s.visible = true;
    }
  for (; n < pool.length; n++) pool[n].visible = false;
}
