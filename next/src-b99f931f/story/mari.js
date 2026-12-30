import { saves } from '../core/save.js';
import { THREE, sin, cos, min, max, abs, hypot, PI, floor, col } from '../core/core.js';
import * as bus from '../core/bus.js';
import { scene } from '../presentation/scatter.js';
import { base } from '../presentation/materials.js';
import { dress } from '../environment/air.js';
import { Y } from '../world/terrain.js';
import { floorAt, wallAt } from '../world/solid.js';
import * as yane from '../world/yane.js';
import * as talk from './talk.js';
import * as voices from './voices.js';
import * as sugata from '../player/sugata.js';
/* 風船の鞠：鞠の童が出す（今の版の「鞠を出す」）。蹴ると高く上がって、ゆっくり落ちてくる。地面に落とさずに続けて蹴る。
   歩いて当たると転がる。壁と屋根でははね返り、屋根に乗ることもある。蹴る＝K・ボタン */
const RAD = 0.42,
  REACH = 2.4,
  G = 3.4,
  KEY = 'heian2-mari',
  CHEER = { 5: ['見事！', 'よう蹴った', 'ほう、上手いものだ'], 10: ['十まで続いたぞ', 'まるで鳥じゃのう'], 20: ['二十！　これは珍しい', 'えらい鞠じゃ'] };
let M = null,
  on = false,
  v = new THREE.Vector3(),
  n = 0, // 落とさずに続いた数
  kicked = 9,
  best = +(saves.getItem(KEY) || 0),
  spin = new THREE.Vector3(),
  eyeNow = null,
  feet = 0;
const pick = (a) => a[floor(Math.random() * a.length)];
function build() {
  const g = new THREE.SphereGeometry(RAD, 36, 24).toNonIndexed(),
    p = g.attributes.position,
    c = new Float32Array(p.count * 3),
    C = [col(0xf3dcc0), col(0xe35e31), col(0xf7efe2), col(0xb9c0ca)];
  for (let i = 0; i < p.count; i += 3) {
    // 縦に八つの継ぎ。上と下には小さな丸
    const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3,
      y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3,
      z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3,
      k = floor(((Math.atan2(z, x) / PI + 1) * 4 + 1e-4) % 8),
      q = abs(y) > RAD * 0.94 ? C[3] : k % 2 ? C[1] : k % 4 ? C[2] : C[0];
    for (let j = 0; j < 3; j++) q.toArray(c, (i + j) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('aM', new THREE.BufferAttribute(new Float32Array(p.count), 1));
  M = new THREE.Mesh(g, dress(base(), { paint: 'vec3 v0=normalize(cameraPosition-vW);glow=uSunC*pow(max(dot(wn,normalize(v0+uSun)),0.),60.)*.25+C*vec3(1.,.55,.2)*uNight*.4;' }));
  M.castShadow = true;
  scene.add(M);
}
const ui = document.createElement('div');
ui.innerHTML = `<style>#mariBtn{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(248px + env(safe-area-inset-bottom));min-height:48px;padding:0 24px;background:#a83e1e;border-radius:24px;font-size:18px;box-shadow:0 2px 12px rgba(0,0,0,.35);white-space:nowrap;touch-action:none}#mariBtn[hidden]{display:none}
@media (max-width:600px){#mariBtn{left:calc(50% - 65px);font-size:16px}}</style><button id="mariBtn" hidden></button>`;
document.body.append(ui);
const btn = ui.querySelector('#mariBtn');
btn.onpointerdown = (e) => (e.preventDefault(), kick());
const free = () => eyeNow?.walk && !eyeNow.room && !eyeNow.ride && sugata.mari() && !talk.isOpen() && !document.body.matches('.playing,.riding,.indoors');
addEventListener('keydown', (e) => {
  if (e.code !== 'KeyK' || e.repeat || e.target.tagName === 'INPUT' || !free()) return;
  if (!on || !near()) out();
  else kick();
});
export const active = () => on;
export function out() {
  if (!free()) return;
  if (!M) build();
  const a = eyeNow.yaw + PI,
    x = eyeNow.x + sin(a) * 1.5,
    z = eyeNow.z + cos(a) * 1.5,
    ok = !wallAt(x, z);
  M.position.set(ok ? x : eyeNow.x, feet + 1.5, ok ? z : eyeNow.z);
  v.set(0, 1.4, 0);
  on = M.visible = true;
  n = 0;
  bus.emit('sfx', { k: 'mari.fuku' });
  bus.emit('deed', { k: 'mariball' });
}
export function away() {
  on = false;
  if (M) M.visible = false;
  btn.hidden = true;
}
const near = () => on && hypot(M.position.x - eyeNow.x, M.position.z - eyeNow.z) < REACH && M.position.y > feet - 0.5 && M.position.y < feet + 2.6;
export function kick() {
  if (!near() || kicked < 0.35) return;
  const P = M.position,
    a = eyeNow.yaw + PI,
    dx = eyeNow.x + sin(a) * 1.6 - P.x, // 少し前に落ちてくるように蹴る
    dz = eyeNow.z + cos(a) * 1.6 - P.z,
    up = 7 + Math.random() * 0.9 + min(2, n * 0.08),
    fly = (2 * up) / G;
  v.set((dx / fly) * 1.5 + (Math.random() - 0.5) * 0.5, up, (dz / fly) * 1.5 + (Math.random() - 0.5) * 0.5);
  spin.set(Math.random() - 0.5, 0, Math.random() - 0.5).normalize().multiplyScalar(5);
  kicked = 0;
  n++;
  if (n > best) (best = n), saves.setItem(KEY, String(best));
  bus.emit('sfx', { k: 'mari.keru' });
  bus.emit('deed', { k: 'mari', top: n });
  if (CHEER[n]) {
    const p = voices.around().find((q) => q.d < 14 && !q.hidden());
    if (p) talk.bubble(p, pick(CHEER[n]));
  }
}
export const kicking = () => (kicked < 0.62 ? kicked : null);
function drop() {
  if (n >= 5) bus.emit('note', { t: `風船の鞠を蹴って、${n}度続いた。` });
  n = 0;
}
const Q = new THREE.Quaternion(),
  AX = new THREE.Vector3();
export function tick(dt, eye, foot) {
  eyeNow = eye;
  feet = foot;
  kicked += dt;
  if (!on) return;
  if (!sugata.mari() || eye.fly) return drop(), away();
  const P = M.position;
  if (hypot(P.x - eye.x, P.z - eye.z) > 90) return drop(), away();
  dt = min(dt, 0.1);
  // 体に当たると、押されて転がる
  const dx = P.x - eye.x,
    dz = P.z - eye.z,
    d = hypot(dx, dz) || 1;
  if (d < RAD + 0.5 && P.y > feet - 0.3 && P.y < feet + 2 && kicked > 0.4) {
    const s = max(1.6, hypot(v.x, v.z));
    v.x = (dx / d) * s * 1.1;
    v.z = (dz / d) * s * 1.1;
  }
  for (let left = dt; left > 0; left -= 1 / 60) {
    const h = min(left, 1 / 60);
    v.y -= G * h;
    const f = Math.exp(-h * (v.y < 0 ? 0.55 : 0.18));
    v.multiplyScalar(f);
    const x = P.x + v.x * h,
      z = P.z + v.z * h;
    if (yane.solid(x + Math.sign(v.x) * RAD, P.z, P.y - 0.2, P.y + 0.2)) v.x *= -0.7;
    else P.x = x;
    if (yane.solid(P.x, z + Math.sign(v.z) * RAD, P.y - 0.2, P.y + 0.2)) v.z *= -0.7;
    else P.z = z;
    P.y += v.y * h;
    const u = yane.under(P.x, P.z);
    if (v.y > 0 && u != null && P.y + RAD > u && P.y < u) (P.y = u - RAD), (v.y *= -0.6);
    const t = yane.top(P.x, P.z),
      g = (t != null && P.y > t - 0.1 ? t : Y(P.x, P.z) + (wallAt(P.x, P.z) ? 0 : floorAt(P.x, P.z))) + RAD;
    if (P.y < g) {
      P.y = g;
      if (v.y < -1.2) bus.emit('sfx', { k: 'mari.hazumu', x: P.x, z: P.z, v: min(1, -v.y / 6) });
      v.y = v.y < -0.5 ? -v.y * 0.62 : 0;
      const r = Math.exp(-h * 1.1);
      (v.x *= r), (v.z *= r);
      if (n) drop();
    }
  }
  // 転がる・回る
  if (v.y === 0) spin.set(v.z, 0, -v.x).multiplyScalar(1 / RAD);
  const w = spin.length();
  if (w > 0.05) M.quaternion.premultiply(Q.setFromAxisAngle(AX.copy(spin).divideScalar(w), w * dt));
  const s = 1 + max(0, 0.14 - kicked) * 1.6;
  M.scale.set(s, 2 - s, s);
  btn.hidden = !free() || !near();
  if (!btn.hidden) btn.textContent = n ? `蹴る　${n}` : '蹴る';
}
export const info = () => ({ on, n, best, p: M && M.position.toArray().map((q) => +q.toFixed(2)), v: v.toArray().map((q) => +q.toFixed(2)) });
