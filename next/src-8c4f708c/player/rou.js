import { sin, cos, min, max, hypot, clamp, lerp, $ } from '../core/core.js';
import * as bus from '../core/bus.js';
import { en } from '../core/eigo.js';
import { Y } from '../world/terrain.js';
import { floorAt } from '../world/solid.js';
import * as talk from '../story/talk.js';
import * as sugata from './sugata.js';
/* 門の楼：朱雀門・応天門・羅城門の中の梯子を上がると、二階をひとまわりする縁に出られる。縁の上は歩けて、都を見下ろせる
   縁の形と梯子の場所は、今の版を動かして読んだ heianGateDecksBuild の値（m に直した）。説明は HEIAN_GATE_DECK.card のまま（data/hyou.json）
   out＝縁の外がわ、id＝その部屋（story/yado.js）、room＝まん中の部屋[x0, x1, z0, z1]、top＝縁の床の高さ、x＝梯子と出入り口の x、foot・head＝梯子の下と上の z */
const DECKS = [
  { gate: '朱雀門', id: 'suzaku', out: [-19.1, 19.1, 679.9, 692.1], room: [-17.5, 17.5, 681.5, 690.5], top: 1.6, x: 14.9, foot: 682.2, head: 684.95 },
  { gate: '応天門', id: 'oten', out: [-10.26, 11.57, 550.48, 560.08], room: [-8.66, 9.97, 552.08, 558.48], top: 2.9, x: 8.32, foot: 552.78, head: 555.53 },
  { gate: '羅城門', id: 'rajo', out: [-19.1, 19.1, 4537.08, 4549.28], room: [-17.5, 17.5, 4538.68, 4547.68], top: -15.4, x: 14.9, foot: 4539.38, head: 4542.13 },
];
const SPEED = 2.2, // 梯子を上る速さ(m/秒)。今の版の HEIAN_GATE_DECK.speed
  PULL = 0.9, // よじ登る動き（今の版の climb）1回の秒。両手を高く伸ばして桟をつかみ、体を引き上げる
  AWAY = 0.4, // 梯子から体の芯まで（今の版と同じ）
  RAIL = 0.45, // 欄干から内へ
  WALL = 0.3; // 部屋の壁から外へ
let R = null, // { D, m: 'up' 上っている | 'on' 縁の上 | 'down', k: 0〜1, len }
  near = null,
  card = {},
  eyeNow = null,
  gone = 0,
  T = 0;
export async function load() {
  card = (await (await fetch('data/hyou.json')).json()).rou;
}
export const on = () => !!R;
document.head.insertAdjacentHTML(
  'beforeend',
  `<style>#rouBtn{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(306px + env(safe-area-inset-bottom));min-height:48px;padding:0 22px;background:#5b4a7a;border-radius:24px;font-size:18px;white-space:nowrap;box-shadow:0 2px 10px rgba(0,0,0,.35);z-index:3}#rouBtn.ue{bottom:calc(150px + env(safe-area-inset-bottom))}#rouIn{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(210px + env(safe-area-inset-bottom));min-height:48px;padding:0 22px;background:#5b4a7a;border-radius:24px;font-size:18px;white-space:nowrap;box-shadow:0 2px 10px rgba(0,0,0,.35);z-index:3}#rouBtn[hidden],#rouIn[hidden]{display:none}
@media (max-width:600px){#rouBtn{left:calc(50% - 65px);padding:0 16px;font-size:16px}#rouBtn.ue{bottom:calc(214px + env(safe-area-inset-bottom))}#rouIn{left:calc(50% - 65px);padding:0 16px;font-size:16px;bottom:calc(272px + env(safe-area-inset-bottom))}}
body:is(.playing,.riding,.indoors,.hajimari,.meguri) :is(#rouBtn,#rouIn){display:none}
#rouCard{position:fixed;left:50%;top:calc(84px + env(safe-area-inset-top));transform:translateX(-50%);width:min(520px,calc(100% - 32px));z-index:4;pointer-events:none;background:rgba(30,18,14,.82);border-radius:8px;padding:12px 18px;opacity:0;transition:opacity .6s}#rouCard b{color:#e8b48c;font-size:17px}#rouCard p{margin:6px 0 0;font-size:16px;line-height:1.75}
#rouMaku{position:fixed;inset:0;background:#0b0705;opacity:0;pointer-events:none;z-index:3;transition:opacity .22s}</style>`,
);
const add = (t, id) => document.body.appendChild(Object.assign(document.createElement(t), { id })),
  maku = add('div', 'rouMaku'),
  box = add('div', 'rouCard'),
  btn = add('button', 'rouBtn'),
  inBtn = add('button', 'rouIn');
let enterRoom = async () => false; // 部屋へ入る関数（main.js が story/yado.js の enter をつなぐ）
export const room = (f) => (enterRoom = f);
box.setAttribute('role', 'status');
btn.hidden = inBtn.hidden = true;
inBtn.textContent = '中へ入る';
inBtn.onclick = () => goIn();
// 縁の上（部屋の外）にいる時の、その縁。yubi.js が、指した所へ歩かせる
export const deck = () => (R?.m === 'on' && !R.inside && !R.busy && !eyeNow?.room ? R.D : null);
// 縁を伝って行く道。四角い輪の、近いほうの回り
export function way(D, from, to) {
  const m = 0.875,
    [a, b, c, d] = [D.out[0] + m, D.out[1] - m, D.out[2] + m, D.out[3] - m],
    W = b - a,
    H = d - c,
    L = 2 * (W + H),
    corner = [[0, a, c], [W, b, c], [W + H, b, d], [2 * W + H, a, d]],
    put = (p) => {
      const x = clamp(p.x, a, b),
        z = clamp(p.z, c, d);
      return [[Math.abs(p.z - c), x - a, x, c], [Math.abs(p.x - b), W + z - c, b, z], [Math.abs(p.z - d), W + H + b - x, x, d], [Math.abs(p.x - a), 2 * W + H + d - z, a, z]].sort((p, q) => p[0] - q[0])[0].slice(1);
    },
    s = put(from),
    e = put(to),
    fw = (((e[0] - s[0]) % L) + L) % L,
    dir = fw <= L / 2 ? 1 : -1,
    gone = (q) => (((q - s[0]) * dir) % L + L) % L,
    all = gone(e[0]);
  return [...corner.filter((q) => gone(q[0]) > 0.05 && gone(q[0]) < all - 0.05).sort((p, q) => gone(p[0]) - gone(q[0])), e].map(([, x, z]) => ({ x, z }));
}
// 縁から、地面の所を指した：梯子を下りてから、そこへ向かう
let then = null;
export function leaveFor(f) {
  then = f;
  down();
}
btn.onclick = () => (R ? down() : near && up(near));
addEventListener('keydown', (e) => e.code === 'KeyF' && !e.repeat && $('yadoDoor').hidden && e.target.tagName !== 'INPUT' && !eyeNow?.room && (inBtn.hidden ? btn.hidden || btn.click() : inBtn.click()));
const ground = (D) => Y(D.x, D.foot) + floorAt(D.x, D.foot);
const still = () => {}; // 梯子の上では、自分では動けない
function up(D) {
  if (sugata.kumo()) return bus.emit('notice', { t: '土蜘蛛には、梯子が狭くて登れない' });
  const y0 = ground(D);
  R = { D, m: 'up', k: 0, y0, len: hypot(D.top - y0, D.head - D.foot), from: [eyeNow.x, eyeNow.z, eyeNow.yaw], t: 0 };
  eyeNow.step = still;
  eyeNow.y = y0;
  eyeNow.low = false;
  talk.pause(true);
}
function down() {
  if (R?.m !== 'on') return;
  const D = R.D;
  maku.style.opacity = 1;
  R.m = 'wait';
  eyeNow.step = still;
  setTimeout(() => {
    if (R?.D !== D) return (maku.style.opacity = 0);
    Object.assign(R, { m: 'down', k: 1 });
    eyeNow.yaw = Math.PI; // 梯子に向かったまま下りる
    maku.style.opacity = 0;
  }, 260);
}
function arrive() {
  const D = R.D;
  maku.style.opacity = 1;
  R.m = 'wait';
  setTimeout(() => {
    maku.style.opacity = 0;
    if (R?.D !== D) return;
    R.m = 'on';
    Object.assign(eyeNow, { x: D.x, z: (D.out[2] + D.room[2]) / 2, y: D.top, yaw: 0.5, pitch: -0.08, step });
    const c = card[D.gate]?.[en ? 'en' : 'ja'];
    if (c) {
      box.replaceChildren(Object.assign(document.createElement('b'), { textContent: c[0] }), Object.assign(document.createElement('p'), { textContent: c[1] }));
      box.style.opacity = 1;
      gone = T + 13;
      bus.emit('note', { t: `${c[0]}へ上がった。${c[1]}` });
    }
    goIn(ladderTop(D)); // 今の版と同じく、梯子の上は部屋の中。縁へは、部屋から出る
  }, 260);
}
// 縁の上：欄干と部屋の壁のあいだだけ歩ける
const free = (D, x, z) => {
  const [a, b, c, d] = D.out,
    [p, q, r, s] = D.room;
  return x > a + RAIL && x < b - RAIL && z > c + RAIL && z < d - RAIL && !(x > p - WALL && x < q + WALL && z > r - WALL && z < s + WALL);
};
function step(eye, dx, dz) {
  const n = Math.ceil(hypot(dx, dz) / 0.2) || 1;
  for (let i = 0; i < n; i++) {
    const x = eye.x + dx / n,
      z = eye.z + dz / n;
    if (free(R.D, x, z)) (eye.x = x), (eye.z = z);
    else if (free(R.D, x, eye.z)) eye.x = x;
    else if (free(R.D, eye.x, z)) eye.z = z;
    else break;
  }
}
// 部屋の戸口：南のまん中と、北の梯子のそば。{ x, z, 部屋の中の立つ所, 向き }
const doors = (D) => {
  const [a, b, c, d] = D.room,
    cx = (a + b) / 2,
    cz = (c + d) / 2;
  return [
    { x: cx, z: (d + D.out[3]) / 2, at: [0, (d - c) / 2 - 1.4], yaw: 0, cx, cz },
    { x: D.x, z: (c + D.out[2]) / 2, at: [D.x - cx - 1.2, 0.9], yaw: 1.2, cx, cz },
  ];
};
const doorAt = () => R?.m === 'on' && doors(R.D).find((q) => hypot(eyeNow.x - q.x, eyeNow.z - q.z) < 2.3);
// 梯子を上がった所（部屋の中）
const ladderTop = (D) => {
  const q = doors(D)[1];
  return { ...q, at: [D.x - q.cx - 1.8, D.head + 1.8 - q.cz], yaw: 1.35 };
};
async function goIn(q = doorAt()) {
  if (!q || R.busy) return;
  R.busy = true;
  R.at = [q.x, q.z];
  R.inside = await enterRoom(R.D.id, { x: q.cx, z: q.cz, y: R.D.top, at: q.at, yaw: q.yaw });
  R && (R.busy = false);
}
function off() {
  if (eyeNow.step === step || eyeNow.step === still) delete eyeNow.step, delete eyeNow.y, delete eyeNow.low;
  talk.pause(false);
  R = null;
  box.style.opacity = 0;
}
export function tick(dt, eye) {
  eyeNow = eye;
  T += dt;
  if (gone && T > gone) (gone = 0), (box.style.opacity = 0);
  if (R?.inside) {
    if (eye.room) return void (btn.hidden = inBtn.hidden = true);
    R.inside = false; // 部屋から縁へ出た
    [eye.x, eye.z] = R.at;
    eye.yaw = R.at[1] > (R.D.out[2] + R.D.out[3]) / 2 ? Math.PI : 0; // 都を向く
    eye.pitch = -0.08;
  }
  if (R && !R.busy && (!eye.walk || eye.room || eye.ride || (eye.step !== step && eye.step !== still))) off(); // 場所のボタンで移った時など
  inBtn.hidden = !doorAt();
  if (!R) {
    near = eye.walk && !eye.room && !eye.ride && eye.y == null && !eye.hover && !talk.isOpen() ? DECKS.find((D) => hypot(eye.x - D.x, eye.z - D.foot) < 2.6) : null;
    btn.hidden = !near;
    btn.classList.remove('ue');
    if (near) btn.textContent = '楼へ上る';
    return;
  }
  const D = R.D;
  if (R.m === 'up' || R.m === 'down') {
    btn.hidden = true;
    R.t = (R.t || 0) + dt;
    if (R.m === 'up' && R.t < 0.5) {
      // 梯子の下へ寄る
      const k = min(1, R.t * 2),
        a = Math.atan2(sin(Math.PI - R.from[2]), cos(Math.PI - R.from[2]));
      eye.x = lerp(R.from[0], D.x, k);
      eye.z = lerp(R.from[1], D.foot - AWAY, k);
      eye.yaw = R.from[2] + a * k;
      return;
    }
    R.k = clamp(R.k + ((R.m === 'up' ? 1 : -1) * dt * SPEED) / R.len, 0, 1);
    eye.x = D.x;
    eye.z = lerp(D.foot - AWAY, D.head - AWAY, R.k);
    eye.y = lerp(R.y0, D.top, R.k);
    const t = (R.pull = (R.pull || 0) + dt) / PULL,
      n = Math.floor(t * 2);
    sugata.act({ clip: 'climb', t: t % 1, fix: true, yaw: 0, lean: 0 });
    if (n !== R.tap) (R.tap = n), bus.emit('sfx', { k: 'kumo.ashi', v: 0.6 });
    if (R.m === 'up' && R.k >= 1) arrive();
    else if (R.m === 'down' && R.k <= 0) {
      eye.z = D.foot - 0.9;
      off();
      const f = then;
      then = null;
      f?.();
    }
    return;
  }
  if (R.m === 'on') {
    eye.y = D.top;
    btn.hidden = hypot(eye.x - D.x, eye.z - (D.out[2] + D.room[2]) / 2) > 2.4;
    btn.textContent = '下りる';
    btn.classList.add('ue'); // 説明の札に隠れないように
  } else btn.hidden = true;
}
export const info = () => ({ R: R && { gate: R.D.gate, m: R.m, k: R.k }, near: near?.gate, card: box.style.opacity === '1' ? box.innerText : null, btn: btn.hidden ? null : btn.textContent });
