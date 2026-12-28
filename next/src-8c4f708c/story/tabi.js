import { hypot, gunzip } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import * as controls from '../player/controls.js';
import { Y } from '../world/terrain.js';
/* 空の旅：都の名所を、上から順に巡る。
   カメラの道筋と向きは data/tabi.json.gz をそのまま再生する。行き先・高さ・説明は、今の版の「都をめぐる」（tools/export_tabi.mjs で書き出す）のまま。
   名所と名所の間は、tools/plan_tabi.py が、進入路の延長でそのまま旋回に入るように引き直した物。ここで式を作らない
   { step 1コマの秒, east・west 市の立つ側ごとの旅 { sec 一周の秒（終わりは始まりにつながる）, cues [始まりの秒, 名, 説明, 門をくぐる間だけ 'gate'], cam [x, y, z, yaw, pitch] の並び } } */
const W = 5, // 1コマの数の個数
  PACE = { go: 2.2, look: 1.5, gate: 1.2 }; // 道筋を何倍の速さで進むか
let D = null,
  P = null, // 旅のいま { d 旅, t 秒 }
  places = {};
export async function load(p) {
  places = p;
  D = JSON.parse(new TextDecoder().decode(await gunzip('tabi.json.gz')));
}
const A = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
// t 秒の、目の場所と向き（A）。前後2コマも使ってなめらかにつなぐ
function pose(d, t) {
  const n = d.cam.length / W,
    f = t / D.step,
    i = Math.floor(f),
    u = f - i;
  Object.keys(A).forEach((k, m) => {
    let [a, b, e, g] = [-1, 0, 1, 2].map((q) => d.cam[((i + q + n) % n) * W + m]);
    if (k === 'yaw') [a, e, g] = [a, e, g].map((v) => b + Math.atan2(Math.sin(v - b), Math.cos(v - b)));
    A[k] = b + 0.5 * u * (e - a + u * (2 * a - 5 * b + 4 * e - g + u * (3 * (b - e) + g - a)));
  });
}
const cueAt = (d, t) => d.cues.findLast((c) => c[0] <= t);
const ui = document.createElement('div');
ui.innerHTML = `<style>
#tabiGo{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(136px + env(safe-area-inset-bottom));min-height:50px;padding:0 26px;border-radius:25px;font-size:18px;background:#2f5d7c;white-space:nowrap;z-index:3;box-shadow:0 2px 14px rgba(0,0,0,.35)}
#tabiCard{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(16px + env(safe-area-inset-bottom));width:min(560px,calc(100% - 24px));box-sizing:border-box;z-index:5;display:grid;gap:10px;color:#fff;text-shadow:0 1px 6px rgba(0,0,0,.7)}
#tabiCard h2{margin:0;font-size:26px;font-weight:600}#tabiCard p{margin:0;font-size:16px;line-height:1.7;min-height:5.1em}#tabiCard div{display:flex;gap:8px}#tabiCard button{min-height:48px;padding:0 20px;border-radius:24px;font-size:16px;background:rgba(30,18,14,.72)}
#tabiCard .t{transition:opacity .7s;display:grid;gap:4px}#tabiGo[hidden],#tabiCard[hidden]{display:none}
@media (min-width:900px){#tabiCard{left:32px;transform:none}}
</style><button id="tabiGo" hidden>都を巡る</button><section id="tabiCard" hidden aria-live="polite"><div class="t"><h2></h2><p></p></div><div><button>ここで降りる</button><button>やめる</button></div></section>`;
document.body.append(ui);
const goBtn = ui.querySelector('#tabiGo'),
  card = ui.querySelector('#tabiCard'),
  words = card.querySelector('.t'),
  [landBtn, quitBtn] = card.querySelectorAll('button');
goBtn.onclick = () => start();
quitBtn.onclick = () => stop();
landBtn.onclick = () => land();
let shown = null;
function caption(s) {
  if (shown === s || (s && shown?.[1] === s[1])) return; // 同じ名所の続きなら、出し直さない
  shown = s;
  words.style.opacity = 0;
  if (!s) return;
  setTimeout(() => {
    if (shown !== s) return;
    card.querySelector('h2').textContent = s[1];
    card.querySelector('p').textContent = s[2];
    words.style.opacity = 1;
  }, 500);
}
export function start() {
  if (!D) return;
  controls.go('空');
  P = { d: D[clock.on('west') === true ? 'west' : 'east'], t: 0, laps: 0 };
  controls.eye.tour = true;
  document.body.classList.add('playing');
  card.hidden = false;
  goBtn.hidden = true;
}
function end() {
  P = null;
  caption(null);
  card.hidden = true;
  delete controls.eye.tour;
  document.body.classList.remove('playing');
}
export function stop() {
  if (!P) return;
  end();
  controls.go('空');
}
// いま見ている名所の、いちばん近い地点へ降りる
function land() {
  if (!P) return;
  const here = cueAt(P.d, P.t),
    s = { name: here[1].replace(/へ$/, ''), x: controls.eye.x, z: controls.eye.z };
  let best = null;
  for (const id in places) {
    const p = places[id];
    if (!p.spawn || p.watch || p.fixed || p.overview) continue;
    const d = hypot(p.x - s.x, p.z - s.z) - (p.name === s.name ? 500 : 0);
    if (!best || d < best.d) best = { d, p };
  }
  end();
  controls.go('大路');
  const [x, z] = best.p.spawn,
    [lx, lz] = best.p.look || [best.p.x, best.p.z];
  Object.assign(controls.eye, { x, z, yaw: Math.atan2(x - lx, z - lz), pitch: 0.04 });
  bus.emit('notice', { t: best.p.name });
}
export function tick(dt, eye) {
  goBtn.hidden = !!P || !eye.fly || !D;
  if (!P) return;
  if (!eye.tour || !eye.fly) return end(); // 場所のボタンなどで、よそへ行った
  const { d } = P;
  // 名所の間は速く、名所のまわりはゆっくり（井内さん 2026-12-27「空から巡るスピードが遅い」）。速さは急に替えない
  const [, name, , gate] = cueAt(d, P.t),
    want = gate ? PACE.gate : /へ$/.test(name) ? PACE.go : PACE.look; // 門をくぐる所は向きが大きく変わるので、急がない
  P.v = (P.v ?? 1) + (want - (P.v ?? 1)) * Math.min(1, dt * 0.7);
  P.t += dt * P.v;
  if (P.t >= d.sec) {
    P.t -= d.sec; // 一周したら、続けて回る
    if (!P.laps++) bus.emit('deed', { k: 'tour' }), bus.emit('note', { t: '空から、都をひと巡りした。' });
  }
  pose(d, P.t);
  const g = Y(A.x, A.z);
  Object.assign(eye, { x: A.x, z: A.z, y: g, up: A.y - g, yaw: A.yaw, pitch: A.pitch, fov: d.fov });
  caption(cueAt(d, P.t));
}
export const info = () => P && { t: +P.t.toFixed(1), sec: P.d.sec, name: cueAt(P.d, P.t)[1] };
export const skip = (t) => P && (P.t = t); // 検査用
