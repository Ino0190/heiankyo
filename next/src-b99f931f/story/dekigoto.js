import { THREE, hypot, min, max, sin, cos, PI } from '../core/core.js';
import * as quest from './quest.js';
import * as clock from '../environment/clock.js';
import { standY } from '../people/body.js';
import { wallAt } from '../world/solid.js';
import * as talk from './talk.js';
import * as town from './town.js';
import * as street from '../people/street.js';
/* 町の出来事：頼みごとのあとで町が変わった所へ初めて近づくと、目がそこへ寄って、何が変わったかを一度だけ見せる（今の版の heianTownMoment。文と間合いはそのまま）
   直った一条の橋、客の戻った西市など、台詞の束 L.town の moment の5つ。見たしるしは、頼みごとの進み具合と同じ所（mo_名前） */
const H = { r: 70, inK: 2.6, outK: 3.2, sec: 3.4, dist: 19, up: 7, side: 0.35 },
  D = 0.1;
let list = [],
  cur = null, // { M, at, dir, t, end }
  k = 0;
const cap = document.createElement('div');
cap.id = 'dekigoto';
cap.setAttribute('role', 'status');
document.head.insertAdjacentHTML(
  'beforeend',
  `<style>#dekigoto{position:fixed;left:50%;bottom:9%;transform:translateX(-50%);width:max-content;max-width:min(78vw,40em);padding:10px 22px;border-radius:8px;background:rgba(18,22,26,.8);color:#fff;font:600 19px/1.6 "Hiragino Mincho ProN","Yu Mincho",serif;letter-spacing:.06em;text-align:center;text-wrap:balance;pointer-events:none;z-index:6;opacity:0;transition:opacity .5s}#dekigoto.on{opacity:1}
body.dekigoto :is(header,footer,button.snd,#mapBtn,#menuBtn,#qBtn,#talkBtn,#bubbles,#stick,#sugataBtn,#actBtn,#actMenu,#jumpBtn){opacity:0!important;pointer-events:none;transition:opacity .4s}</style>`,
);
document.body.append(cap);
const inHours = (r, h) => !r || (r[0] <= r[1] ? h >= r[0] && h < r[1] : h >= r[0] || h < r[1]);
const on = (e, h) =>
  (!e.showIf || quest.cond(e.showIf, { hour: h }) === true) && (!e.moment.if || quest.cond(e.moment.if, { hour: h }) === true) && inHours(e.hours, h) && inHours(e.moment.hours, h) && (!e.market || !!clock.on(e.market === 'westMarket' ? 'west' : 'east'));
// どこを見せるか。y は地面からの高さ
function where(e, eye) {
  const M = e.moment;
  if (Number.isFinite(M.x)) return { x: M.x * D, z: M.z * D, y: standY(M.x * D, M.z * D) + (M.y ?? 8) * D };
  const near = (l) => l.sort((a, b) => hypot(a.x - eye.x, a.z - eye.z) - hypot(b.x - eye.x, b.z - eye.z))[0];
  let l = town.of(e.id).filter((o) => !M.who || o.who === M.who);
  // 西市の売り子は、市の人（street.js）が受け持っている
  if (!l.length && M.who) l = street.sellers(e.market).map((o) => ({ x: o.x, z: o.z, face: o.r }));
  if (!l.length) return null;
  if (M.pick === 'near' || l.length === 1) {
    const o = near(l);
    return { x: o.x, z: o.z, y: standY(o.x, o.z) + (M.y ?? 10) * D, face: o.face ?? o.data?.face };
  }
  const x = l.reduce((s, o) => s + o.x, 0) / l.length,
    z = l.reduce((s, o) => s + o.z, 0) / l.length;
  return { x, z, y: standY(x, z) + (M.y ?? 10) * D };
}
// 目を置く向き：こちら側（front は相手の正面）から始めて、間に壁の無い向きをさがす
function facing(a, M, eye) {
  let x = eye.x - a.x,
    z = eye.z - a.z;
  if (M.front && Number.isFinite(a.face)) (x = sin(a.face) * (M.front < 0 ? -1 : 1)), (z = cos(a.face) * (M.front < 0 ? -1 : 1));
  const l = hypot(x, z) || 1,
    full = (M.dist ?? H.dist * 10) * D,
    up = (M.up ?? H.up * 10) * D;
  // 正面寄りを、近づいてでも先に試す
  for (const [n, near] of [...[0, 1, -1].flatMap((n) => [1, 0.72, 0.5].map((f) => [n, f])), [2, 1], [-2, 1], [3, 1], [-3, 1], [4, 1]]) {
    const dist = full * near;
    const c = cos((n * PI) / 4),
      s = sin((n * PI) / 4),
      dx = (x * c - z * s) / l,
      dz = (x * s + z * c) / l;
    let hit = false;
    for (let i = 3; i <= 10 && !hit; i++) { // 相手のすぐ前の売り台は、低いので気にしない
      const u = i / 10;
      if (a.y - standY(a.x, a.z) + up * u < 5) hit = [0, 0.4, -0.4].some((w) => wallAt(a.x + (dx - dz * H.side) * dist * u - dz * w, a.z + (dz + dx * H.side) * dist * u + dx * w)); // 柱で隠れないよう、左右40cmも見る
    }
    if (!hit) return [dx, dz, near];
  }
  return [x / l, z / l, 0.5];
}
export function load(L) {
  list = (L.town || []).filter((e) => e.moment);
}
let wait = 0;
export function tick(dt, eye) {
  const free = eye.walk && !eye.room && !eye.fly && !eye.ride && !eye.tour && !talk.isOpen() && !document.body.classList.contains('playing');
  if (cur) {
    cur.t += dt;
    if (cur.t > (cur.M.sec || H.sec) || !free) cur.end = true;
    if (cur.end) cap.classList.remove('on'), document.body.classList.remove('dekigoto');
    k += ((cur.end ? 0 : 1) - k) * min(1, dt * (cur.end ? H.outK : H.inK));
    if (cur.end && k < 0.003) (cur = null), (k = 0);
    return;
  }
  if (!free || (wait += dt) < 0.5) return;
  wait = 0;
  const h = clock.now().hour;
  for (const e of list) {
    const key = 'mo_' + e.id;
    if (quest.get(key) || !on(e, h)) continue;
    const at = where(e, eye);
    if (!at || hypot(at.x - eye.x, at.z - eye.z) > (e.moment.r ?? H.r * 10) * D) continue;
    quest.set(key + '=1');
    cur = { id: e.id, M: e.moment, at, dir: facing(at, e.moment, eye), t: 0, end: false };
    cap.textContent = e.moment.t;
    cap.classList.add('on');
    document.body.classList.add('dekigoto');
    return;
  }
}
const P = new THREE.Vector3(),
  A = new THREE.Vector3(),
  Q = new THREE.Quaternion();
export function camera(cam) {
  if (!cur || k <= 0) return false;
  const { at, dir, M } = cur,
    d = (M.dist ?? H.dist * 10) * D * dir[2],
    u = k * k * (3 - 2 * k);
  Q.copy(cam.quaternion);
  P.set(at.x + (dir[0] - dir[1] * H.side) * d, at.y + (M.up ?? H.up * 10) * D, at.z + (dir[1] + dir[0] * H.side) * d);
  P.y = max(P.y, standY(P.x, P.z) + 1);
  const from = cam.position.clone();
  cam.position.copy(P);
  cam.lookAt(A.set(at.x, at.y, at.z));
  P.copy(cam.position);
  cam.position.lerpVectors(from, P, u);
  cam.quaternion.slerpQuaternions(Q, cam.quaternion.clone(), u);
  cam.updateMatrixWorld();
  return true;
}
export const info = () => ({ all: list.map((e) => e.id), now: cur && { id: cur.id, k, t: cur.t, at: cur.at, dir: cur.dir } });
