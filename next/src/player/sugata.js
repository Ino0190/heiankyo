import { THREE, sin, cos, min, max, hypot, PI } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as yobina from '../core/yobina.js';
import { U } from '../environment/air.js';
import { scene } from '../presentation/scatter.js';
import { Y } from '../world/terrain.js';
import * as yane from '../world/yane.js';
import * as dou from '../people/dou.js';
import { rest } from '../people/ogi.js';
import * as talk from '../story/talk.js';
import * as carry from '../story/carry.js';
/* 姿：鉄の童と鞠の童を選ぶ。うしろから見ると、体が見える（今の版の見え方）。自分の目で見る時は、体を描かない。
   どちらの姿かは覚えておく。会話・遊び・荷物を持つ間は、自分の目に戻る
   動きは people/dou.js のコマから選ぶ（歩く・スキップ・浮く・飛ぶ・しぐさ）。しぐさの間の動きは act() で受け取る（story/shigusa.js） */
const KEY = 'heian2-sugata',
  DIST = 6.4, // うしろの目までの距離(m)
  HEAD = 1.95;
const S = Object.assign({ kind: 'tin', back: false }, JSON.parse(localStorage.getItem(KEY) || '{}'));
const save = () => localStorage.setItem(KEY, JSON.stringify(S));
let B = null, // いま描いている体
  want = null, // しぐさの動き { clip, t, face }
  k = 0, // 0＝自分の目 1＝うしろ
  dist = DIST,
  yaw = null,
  last = null,
  phase = 0,
  speed = 0,
  time = 0,
  pop = 1,
  busy = false;
export const kind = () => S.kind;
export const mari = () => S.kind === 'mari';
export const out = () => k > 0.02; // 体が見えているか
export const act = (o) => (want = o);
export const face = (a) => (yaw = a); // 体の向きを決める（踊りの回り）
export const heading = () => yaw;
export const body = () => B;

// ── 選ぶ ──
const ui = document.createElement('div');
ui.innerHTML = `<style>
#sugata{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(440px,calc(100% - 28px));padding:14px;background:rgba(30,18,14,.93);border-radius:12px;z-index:7;display:grid;gap:10px}
#sugata[hidden]{display:none}#sugata .who{display:grid;grid-template-columns:1fr 1fr;gap:10px}
#sugata .who button{display:grid;justify-items:center;gap:2px;padding:10px 6px 12px;border-radius:10px;background:rgba(255,255,255,.08);font-size:20px}
#sugata .who img{height:190px;max-height:32vh;object-fit:contain}#sugata .who small{font-size:14px;opacity:.8}
#sugata .see{display:grid;grid-template-columns:1fr 1fr;gap:6px}#sugata .see button{min-height:48px;background:rgba(255,255,255,.08);border-radius:24px;white-space:nowrap}
#sugata button[aria-pressed=true]{background:var(--red)}#sugata .x{min-height:48px;border-radius:24px;background:rgba(255,255,255,.08)}
</style><section id="sugata" hidden aria-label="姿を替える"><div class="who"><button data-w="tin"><img alt="" loading="lazy" src="data/dou_tin.webp">鉄の童<small>ブリキロボ</small></button><button data-w="mari"><img alt="" loading="lazy" src="data/dou_mari.webp">鞠の童<small>風船ロボ</small></button></div><div class="see"><button data-b="1">うしろから見る</button><button data-b="">自分の目で見る</button></div><button class="x">閉じる</button></section>`;
document.body.append(ui);
const card = ui.querySelector('#sugata');
const mark = () => {
  for (const b of card.querySelectorAll('[data-w]')) b.setAttribute('aria-pressed', b.dataset.w === S.kind);
  for (const b of card.querySelectorAll('[data-b]')) b.setAttribute('aria-pressed', !!b.dataset.b === S.back);
};
export function open(v = card.hidden) {
  card.hidden = !v;
  mark();
}
card.onclick = async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.className === 'x') return open(false);
  if (b.dataset.b != null) return see(!!b.dataset.b);
  if (b.dataset.w !== S.kind) await choose(b.dataset.w);
  else if (!S.back) see(true);
};
export function see(v = !S.back) {
  S.back = v;
  save();
  mark();
  if (v) ready();
}
// 姿を替える。形を読めてから替わる
export async function choose(w) {
  if (busy) return;
  busy = true;
  try {
    const n = await dou.load(w);
    S.kind = w;
    S.back = true; // 替わった姿が見えるように
    save();
    if (B) B.mesh.visible = false;
    B = n;
    pop = 0;
    names(n);
    bus.emit('sfx', { k: w === 'mari' ? 'mari.fuku' : 'uku.off' });
  } catch (e) {
    console.error('体を読めません', e);
  }
  busy = false;
  mark();
}
const names = (n) => yobina.use(S.kind === 'mari' ? '鞠' : '', n.H.swap);
const ready = () => B || busy || ((busy = true), dou.load(S.kind).then((n) => ((B = n), names(n))).catch((e) => console.error('体を読めません', e)).finally(() => (busy = false)));
export function load() {
  if (S.kind === 'mari' || S.back) ready();
}
addEventListener('keydown', (e) => {
  if (e.code === 'KeyT' && e.target.tagName !== 'INPUT' && !e.repeat && !e.metaKey && !e.ctrlKey) see();
  if (e.code === 'Escape' && !card.hidden) open(false);
});

// ── うしろの目 ── 壁や屋根があれば、その手前まで寄る（main.js が、目を置いたあとに呼ぶ）
const F = new THREE.Vector3(),
  P = new THREE.Vector3();
export function camera(cam, eye, feet, dt, zoom) {
  const show = S.back && !!B && !!eye.walk && !eye.room && !eye.ride && !eye.tour && !talk.isOpen() && !carry.holding() && !document.body.classList.contains('playing');
  if (!eye.walk) k = 0;
  k += ((show ? 1 : 0) - k) * min(1, dt * 7);
  if (k < 0.004) k = 0;
  if (show && k > 0.996) k = 1;
  if (!k) return;
  const e = k * (1 - zoom);
  cam.rotation.x += (-0.13 - (eye.nod || 0)) * e; // うつむく分は、体で見せる
  cam.updateMatrixWorld();
  F.set(0, 0, -1).applyQuaternion(cam.quaternion);
  const y = feet + HEAD,
    far = DIST * (cam.aspect < 1 ? 1.12 : 1);
  let d = 0.5;
  yane.warm(eye.x, eye.z);
  for (; d < far; d += 0.2) {
    const x = eye.x - F.x * d,
      z = eye.z - F.z * d,
      h = y - F.y * d + 0.3 * min(1, d / 2);
    if (h < Y(x, z) + 0.35 || yane.solid(x, z, h - 0.22, h + 0.22)) break;
  }
  d = max(0.1, d - 0.35);
  dist = d < dist ? d : dist + (d - dist) * min(1, dt * 3);
  P.set(eye.x - F.x * dist, y - F.y * dist + 0.3 * min(1, dist / 2), eye.z - F.z * dist);
  cam.position.lerp(P, e);
  cam.rotation.x -= (cam.aspect < 1 ? 0.1 : 0.075) * e; // 足もとが、下のボタンに隠れないように
  U.uEye.value.set(eye.x, feet + 1.6, eye.z); // 町の人がよけるのは、目ではなく体
  return true;
}
// 体を置く（毎フレーム。しぐさ・飛ぶ所のあと）
export function tick(dt, eye, feet, air) {
  dt = min(dt, 0.1);
  time += dt;
  const now = [eye.x, eye.z],
    dx = last ? now[0] - last[0] : 0,
    dz = last ? now[1] - last[1] : 0,
    d = hypot(dx, dz);
  last = now;
  if (yaw == null || d > 3) yaw = eye.yaw + PI; // 場所のボタンで飛んだ時は、見ているほうを向く
  speed += ((d < 3 ? d / max(dt, 0.001) : 0) - speed) * min(1, dt * 12);
  if (d > 0.004 && d < 3 && !want?.fix) {
    const a = Math.atan2(dx, dz) - yaw;
    yaw += Math.atan2(sin(a), cos(a)) * min(1, dt * 10);
  }
  if (!B) return;
  rest();
  const near = dist * k < 1.15; // 目が体に近すぎる時は、体を消す
  B.mesh.visible = k > 0.02 && !near;
  if (!B.mesh.visible) return (want = null), disc && (disc.visible = false);
  let clip = 'idle',
    t = 0;
  if (want) ({ clip, t } = want);
  else if (air) clip = speed > 3 && air.y > 1.2 ? 'fly' : 'hover';
  else if (eye.hover) clip = 'hover';
  else if (speed > 0.25) {
    clip = speed > 6 ? 'run' : 'walk';
    phase += clip === 'run' ? dt / 0.84 : d / 1.3; // スキップは1周0.84秒（今の版の skipCycle）
    t = phase;
  }
  dou.pose(B, clip, t, dt, { smile: want?.smile });
  pop = min(1, pop + dt * 1.7);
  const m = B.mesh,
    soft = mari() ? 1 : 0,
    q = pop < 1 ? 1 - Math.pow(2, -9 * pop) * cos(pop * 11) : 1, // ふくらんで現れる
    br = soft * sin(time * 1.9) * 0.008; // 息
  m.position.set(eye.x, feet, eye.z);
  m.rotation.set(0, yaw, 0);
  m.scale.set(0.02 * q * (1 + br), 0.02 * q * (1 - br * 0.6), 0.02 * q * (1 + br));
  m.updateMatrixWorld();
  pool(eye, feet);
  want = null;
}
// 鞠の童は、夜になると中から灯る。足もとに、その明かりが落ちる
let disc = null;
function pool(eye, feet) {
  const on = mari() && U.uNight.value > 0.05;
  if (!on) return disc && (disc.visible = false);
  if (!disc) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d'),
      r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [a, q] of [[0, 'rgba(255,205,150,1)'], [0.35, 'rgba(255,180,110,.5)'], [0.7, 'rgba(255,160,90,.15)'], [1, 'rgba(255,150,70,0)']]) r.addColorStop(a, q);
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
    disc = new THREE.Mesh(new THREE.CircleGeometry(3.6, 32).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    disc.renderOrder = 4;
    scene.add(disc);
  }
  disc.visible = B.mesh.visible;
  disc.material.opacity = 0.34 * U.uNight.value;
  disc.position.set(eye.x, feet + 0.05, eye.z);
}
export const info = () => ({ ...S, k: +k.toFixed(2), dist: +dist.toFixed(2), speed: +speed.toFixed(2), clip: B?.clip, ready: !!B, seen: !!B?.mesh.visible });
