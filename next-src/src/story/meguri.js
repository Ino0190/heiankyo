import { THREE, sin, cos, hypot, min, max, PI, lerp } from '../core/core.js';
import * as clock from '../environment/clock.js';
import * as light from '../environment/light.js';
import * as controls from '../player/controls.js';
import * as sugata from '../player/sugata.js';
import * as omakase from '../player/omakase.js';
import * as talk from './talk.js';
import { VIEWS } from '../core/ledger.js';
import { standY } from '../people/body.js';
import { move, wallAt } from '../world/solid.js';
import * as yane from '../world/yane.js';
/* 見どころめぐり：都の見どころを、カメラが自動でまわる（今の版のデモ heianDemo を参考に、行き先・時刻・姿・カメラの置き方を選び直した）
   画面に触れると終わり、始める前の所・時刻・姿に戻る。めぐっている間は、見つけた所や歩いた道などの記録を付けない（tick.except） */
const { eye, view } = controls;
export const REST = ['聞き書き帳', '歩いた道', '落ちている物', '町の出来事', '続きから', 'おまかせ', '指した所へ', '手ほどき', '若君と歩く', '運ぶ物・拾う物', '市の高札', 'お堂', '宿', 'ついていく', '空の旅', '夕占', '町の声', '百鬼夜行']; // めぐりの間は休ませる仕事
const ring = [-39.1, 538];
// cam：sora＝空から回る、track＝歩く人に付く [角度, 距離, 高さ, 先を見る長さ]、orbit＝その場所のまわりを回る、view＝その目で見渡す
const SCENES = [
  { name: '平安京', hour: 8.5, sec: 14, cam: { k: 'sora', c: [0, 2300], d: 1750, up: 640, a: 0.12, rate: 0.022 } },
  { name: '庶民街区', hour: 9, who: 'mari', at: [303, 2686.9], v: 1.6, sec: 15, cam: { k: 'track', shots: [[2.5, 8, 2.6, 2], [0.6, 7, 1.5, 0]] } },
  { name: '朱雀大路', hour: 10, who: 'mari', at: [9, 3800], yaw: 0, v: 7.5, sec: 15, cam: { k: 'track', shots: [[1.9, 10, 2.2, 5], [0.45, 9, 1.4, 2]] } },
  { name: '朝堂院の西', hour: 11, who: 'tin', at: [ring[0] + 5, ring[1] + 9], yaw: 0.5, sec: 14, cam: { k: 'orbit', c: ring, d: 17, up: 5, a: 0.6, rate: 0.07, look: 1 } },
  { name: '朱雀門', hour: 13, sec: 14, cam: { k: 'view' } },
  { name: '東寺', hour: 16, who: 'kumo', at: [512.3, 4490], yaw: 0, sec: 15, cam: { k: 'orbit', c: [512.3, 4462], d: 74, up: 24, a: 0.5, rate: 0.045, look: 22 } },
  { name: '東市', hour: 14, day: 'east', who: 'tin', at: [700, 3299.4], v: 1.2, sec: 14, cam: { k: 'track', shots: [[2.6, 9, 3, 3], [0.8, 8, 2, 0]] } },
  { name: '朱雀大路の夜', hour: 20.5, who: 'kumo', at: [4, 4000], yaw: 0, v: 6, sec: 15, cam: { k: 'track', shots: [[2.7, 10, 2.6, 5], [0.6, 10, 2, 3]] } },
];
document.head.insertAdjacentHTML(
  'beforeend',
  `<style>#meguriName{position:fixed;left:50%;bottom:calc(9% + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:9;text-align:center;color:#fff;text-shadow:0 2px 12px #000,0 0 3px #000;pointer-events:none;opacity:0;transition:opacity .8s;width:92vw}#meguriName.on{opacity:1}#meguriName b{display:block;font:500 30px/1.5 "Hiragino Mincho ProN","Yu Mincho",serif;letter-spacing:.1em}#meguriName span{font-size:16px}
#meguriVeil{position:fixed;inset:0;background:#0b0705;z-index:8;opacity:0;transition:opacity .6s;pointer-events:none}#meguriVeil.on{opacity:1}
body.meguri :is(header,footer,button,#bubbles,#stick,#actMenu,#hinichi,#stat,section){visibility:hidden!important}</style>`,
);
const name = Object.assign(document.createElement('div'), { id: 'meguriName' }),
  veil = Object.assign(document.createElement('div'), { id: 'meguriVeil' });
name.innerHTML = '<b></b><span>画面に触れると遊べます</span>';
document.body.append(veil, name);
let M = null, // { i, t, s, phase, save }
  loading = () => false;
export const load = (busy) => (loading = busy);
export const on = () => !!M;
const block = (e) => (e.preventDefault(), e.stopImmediatePropagation(), stop());
export function start() {
  if (M || talk.isOpen()) return;
  if (omakase.on()) omakase.stop();
  if (!eye.walk || eye.room || eye.y != null) controls.go('大路');
  const c = clock.now(),
    q = sugata.info();
  M = { i: -1, t: 0, phase: 'out', save: { eye: { ...eye }, name: view.name, hour: c.hour, day: c.day, kind: q.kind, back: q.back } };
  document.body.classList.add('meguri');
  veil.classList.add('on');
  setTimeout(() => M && ['pointerdown', 'keydown'].forEach((e) => addEventListener(e, block, true)), 500);
}
export async function stop() {
  if (!M) return;
  const s = M.save;
  M = null;
  ['pointerdown', 'keydown'].forEach((e) => removeEventListener(e, block, true));
  name.classList.remove('on');
  veil.classList.add('on');
  if (sugata.info().kind !== s.kind) await sugata.choose(s.kind);
  sugata.see(s.back);
  controls.go(s.name);
  for (const k of ['fly', 'y']) if (!(k in s.eye)) delete eye[k];
  Object.assign(eye, s.eye);
  if (clock.now().day !== s.day) clock.setDay(s.day);
  clock.setHour(s.hour);
  light.settle();
  document.body.classList.remove('meguri');
  setTimeout(() => veil.classList.remove('on'), 500);
}
// 歩ける向き：いちばん遠くまで壁の無い向き
function ahead(x, z) {
  let best = 0,
    far = -1;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * PI * 2;
    let d = 1;
    while (d < 40 && !wallAt(x - sin(a) * d, z - cos(a) * d)) d += 0.6;
    if (d > far) (far = d), (best = a);
  }
  return best;
}
async function next() {
  const me = M,
    s = SCENES[(M.i = (M.i + 1) % SCENES.length)];
  M.phase = 'wait';
  M.t = 0;
  M.s = s;
  name.classList.remove('on');
  if (s.day && clock.on(s.day) !== true) clock.setDay(clock.now().day + 15); // その市の開く半月へ
  clock.setHour(s.hour);
  if (s.cam.k === 'sora') controls.go('空');
  else if (s.cam.k === 'view') controls.go('楼上');
  else {
    controls.go('大路');
    Object.assign(eye, { x: s.at[0], z: s.at[1], yaw: s.yaw ?? eye.yaw, pitch: 0 });
  }
  light.settle();
  if (s.who && sugata.info().kind !== s.who) await sugata.choose(s.who);
  if (M !== me) return;
  if (s.who) sugata.see(true);
  M.ready = performance.now() + 1500;
  M.limit = performance.now() + 9000;
}
export function step(dt) {
  if (!M) return;
  M.t += dt;
  const s = M.s;
  if (M.phase === 'out') {
    if (M.t > 0.7) M.phase = 'load', next().catch((e) => (console.error('見どころめぐり', e), stop()));
    return;
  }
  if (M.phase === 'wait') {
    place(0);
    const n = performance.now();
    if (M.ready && n > M.ready && (!loading() || n > M.limit)) {
      if (s.v && s.yaw == null) eye.yaw = ahead(eye.x, eye.z);
      Object.assign(M, { phase: 'play', t: 0, ready: 0 });
      name.firstChild.textContent = s.name;
      name.classList.add('on');
      veil.classList.remove('on');
    }
    return;
  }
  if (M.phase !== 'play') return;
  if (s.v) {
    const x = eye.x,
      z = eye.z;
    move(eye, -sin(eye.yaw) * s.v * dt, -cos(eye.yaw) * s.v * dt);
    if (hypot(eye.x - x, eye.z - z) < s.v * dt * 0.3) eye.yaw = ahead(eye.x, eye.z);
  }
  place(M.t);
  if (M.t > s.sec) (M.phase = 'out'), (M.t = 0), veil.classList.add('on');
}
function place(t) {
  const c = M.s.cam;
  if (c.k === 'sora') {
    const a = c.a + c.rate * t;
    Object.assign(eye, { x: c.c[0] + sin(a) * c.d, z: c.c[1] + cos(a) * c.d, up: c.up, yaw: a, pitch: -Math.atan2(c.up, c.d) * 0.94 });
  } else if (c.k === 'view') Object.assign(eye, { yaw: VIEWS.楼上.yaw + 0.45 * sin(t * 0.16 - 0.9), pitch: -0.05 });
}
const P = new THREE.Vector3(),
  A = new THREE.Vector3();
export function camera(cam) {
  if (!M?.s || (M.phase !== 'play' && M.phase !== 'out')) return false;
  const c = M.s.cam,
    t = M.phase === 'out' ? M.s.sec + M.t : M.t,
    g = standY(eye.x, eye.z);
  if (c.k === 'orbit') {
    const a = c.a + c.rate * t,
      y = standY(...c.c);
    P.set(c.c[0] + sin(a) * c.d, y + c.up, c.c[1] + cos(a) * c.d);
    A.set(c.c[0], y + c.look, c.c[1]);
  } else if (c.k === 'track') {
    const n = c.shots.length,
      i = min(n - 1, Math.floor((t / M.s.sec) * n)),
      [a, d, up, lead] = c.shots[i],
      h = eye.yaw + a + 0.02 * t;
    A.set(eye.x - sin(eye.yaw) * lead, g + 1.1, eye.z - cos(eye.yaw) * lead);
    // 体の側から外へ、壁か屋根に当たる手前まで
    let q = 1;
    for (; q < d; q += 0.3) {
      const x = eye.x - sin(h) * q,
        z = eye.z - cos(h) * q,
        y = lerp(g + 1.3, g + up, q / d);
      if (yane.solid(x, z, y - 0.2, y + 0.2)) break;
    }
    q = max(1.6, q - 0.4);
    P.set(eye.x - sin(h) * q, lerp(g + 1.3, g + up, q / d), eye.z - cos(h) * q);
  } else return false;
  P.y = max(P.y, standY(P.x, P.z) + 0.5);
  cam.position.copy(P);
  cam.lookAt(A);
  cam.updateMatrixWorld();
  return true;
}
export const info = () => M && { i: M.i, name: M.s?.name, phase: M.phase, t: +M.t.toFixed(1) };
export const jump = (i) => M && Object.assign(M, { i: i - 1, phase: 'out', t: 0 }); // 検査用
