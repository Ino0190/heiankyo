import { THREE, min, max, hypot, gunzip } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import * as controls from '../player/controls.js';
import { Y } from '../world/terrain.js';
/* 空の旅：都の名所を、上から順に巡る。
   カメラの道筋・向き・速さ・画角・名所の説明は、今の版の「都をめぐる」（heianDroneTour）を1コマずつ動かして書き出した物を、そのまま再生する（tools/export_tabi.mjs → data/tabi.json.gz）。
   ここで式を作り直さない（作り直した時、地面の起伏にカメラが引っぱられて揺れた。井内さん 2026-12-26）。直す時は、今の版の側を直して書き出し直す
   { step 1コマの秒, east・west 市の立つ側ごとの旅 { cues [始まりの秒, 名, 説明], cam [x,y,z, 向きの四元数] の並び, loop 一周したら戻る秒 } } */
let D = null,
  P = null, // 旅のいま { d 旅, t 秒 }
  places = {};
export async function load(p) {
  places = p;
  D = JSON.parse(new TextDecoder().decode(await gunzip('tabi.json.gz')));
  for (const k of ['east', 'west']) gaze(D[k], D.step);
}
// 向きを、左右 yaw と上下 pitch に直す。名所の真上を過ぎる時に、今の版は0.3秒ほどでくるりと振り向く所が何か所かある。
// そこだけ、前後の向きとならして、ゆっくり振り向かせる。ほかの所は書き出したまま
const FAST = 1.05, // これより速い振り向き（ラジアン/秒）をならす
  SOFT = 0.75; // ならす幅（秒）
function gaze(d, step) {
  const n = d.cam.length / 7,
    f = new THREE.Vector3(),
    q = new THREE.Quaternion();
  d.yaw = new Float32Array(n);
  d.pitch = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    f.set(0, 0, -1).applyQuaternion(q.fromArray(d.cam, i * 7 + 3));
    const y = Math.atan2(-f.x, -f.z),
      was = i ? d.yaw[i - 1] : y;
    d.yaw[i] = was + Math.atan2(Math.sin(y - was), Math.cos(y - was));
    d.pitch[i] = Math.asin(max(-1, min(1, f.y)));
  }
  const near = (sec, i, fn) => {
      let s = 0,
        w = 0;
      for (let k = -Math.ceil((sec * 3) / step); k <= (sec * 3) / step; k++) {
        const g = Math.exp(-0.5 * ((k * step) / sec) ** 2);
        (s += g * fn(max(0, min(n - 1, i + k)))), (w += g);
      }
      return s / w;
    },
    quick = Float32Array.from(d.yaw, (y, i) => (i && hypot((y - d.yaw[i - 1]) * Math.cos(d.pitch[i]), d.pitch[i] - d.pitch[i - 1]) / step > FAST ? 1 : 0)),
    much = Float32Array.from(quick, (_, i) => { // ならす強さ。急な所のまわり数秒で、なめらかに入って抜ける
      let m = 0;
      for (let k = -30; k <= 30; k++) if (quick[i + k]) m = max(m, 1 - Math.abs(k * step) / 3);
      return min(1, m * 1.6) ** 2 * (3 - 2 * min(1, m * 1.6));
    }),
    [y, p] = [d.yaw, d.pitch].map((a) => Float32Array.from(a, (v, i) => (much[i] ? v + (near(SOFT, i, (k) => a[k]) - v) * much[i] : v)));
  (d.yaw = y), (d.pitch = p);
}
const Q = [0, 1, 2, 3].map(() => new THREE.Vector3()),
  A = new THREE.Vector3(),
  G = { yaw: 0, pitch: 0 };
// t 秒の、目の場所（A）と見る向き（G）。前後2コマも使ってなめらかにつなぐ
function pose(d, t) {
  const c = d.cam,
    n = c.length / 7,
    f = min(t / D.step, n - 1.001),
    i = Math.floor(f),
    u = f - i;
  const at = (k) => max(0, min(n - 1, i + k - 1)),
    join = (a, b, e, g) => b + 0.5 * u * (e - a + u * (2 * a - 5 * b + 4 * e - g + u * (3 * (b - e) + g - a)));
  Q.forEach((v, k) => v.fromArray(c, at(k) * 7));
  for (const k of ['x', 'y', 'z']) A[k] = join(...Q.map((v) => v[k]));
  for (const k of ['yaw', 'pitch']) G[k] = join(...[0, 1, 2, 3].map((m) => d[k][at(m)]));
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
  if (shown === s) return;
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
  const { d } = P,
    since = P.t - cueAt(d, P.t)[0];
  P.t += dt * (P.d.cues[0][1] === cueAt(d, P.t)[1] && since < 3 ? 0.12 + 0.88 * (since / 3) : 1); // 高い全景から羅城門へ下り始める時だけ、ゆっくり動き出す
  if (P.t >= d.sec) {
    P.t = d.loop + (P.t - d.sec); // 今の版と同じに、一周したら続けて回る
    if (!P.laps++) bus.emit('deed', { k: 'tour' }), bus.emit('note', { t: '空から、都をひと巡りした。' });
  }
  pose(d, P.t);
  const g = Y(A.x, A.z);
  Object.assign(eye, { x: A.x, z: A.z, y: g, up: A.y - g, yaw: G.yaw, pitch: G.pitch, fov: d.fov });
  caption(cueAt(d, P.t));
}
export const info = () => P && { t: +P.t.toFixed(1), sec: P.d.sec, name: cueAt(P.d, P.t)[1] };
export const skip = (t) => P && (P.t = t); // 検査用
