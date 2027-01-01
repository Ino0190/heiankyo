import { boatCamera } from './boat-camera.js';
import * as playCamera from './play-camera.js';
import { driving } from './steady-drive.js';
import { saves } from '../core/save.js';
import { THREE, sin, cos, min, max, abs, floor, hypot, PI } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as yobina from '../core/yobina.js';
import { U } from '../environment/air.js';
import { scene } from '../presentation/scatter.js';
import { bodyScale, shelter } from '../world/shinden.js';
import { Y } from '../world/terrain.js';
import * as dou from '../people/dou.js';
import { rest } from '../people/ogi.js';
import * as talk from '../story/talk.js';
import * as carry from '../story/carry.js';
import * as tomoshi from './tomoshi.js';
import * as kirari from './kirari.js';
import * as soju from './soju.js';
import * as suna from './suna.js';
import * as yane from '../world/yane.js';
import { wallAt, floorAt } from '../world/solid.js';
/* 姿：鉄の童・鞠の童・土蜘蛛を選ぶ。うしろから見ると、体が見える（今の版の見え方）。自分の目で見る時は、体を描かない。
   どちらの姿かは覚えておく。会話・遊び・荷物を持つ間は、自分の目に戻る
   動きは people/dou.js のコマから選ぶ（歩く・スキップ・浮く・飛ぶ・しぐさ）。しぐさの間の動きは act() で受け取る（story/shigusa.js） */
const KEY = 'heian2-sugata',
  DIST = 6.4, // うしろの目までの距離(m)
  HEAD = 1.95;
const S = Object.assign({ kind: 'tin', back: true }, JSON.parse(saves.getItem(KEY) || '{}'));
if (!S.v) (S.v = 2), (S.back = true); // はじめは、うしろから見て体が見える（井内さん 2026-12-27）。前に覚えた「自分の目」は一度だけ戻す
const save = () => saves.setItem(KEY, JSON.stringify(S));
let B = null, // いま描いている体
  want = null, // しぐさの動き { clip, t, face }
  k = 0, // 0＝自分の目 1＝うしろ
  dist = DIST,
  yaw = null,
  last = null,
  phase = 0,
  speed = 0,
  time = 0,
  airT = 0, // 浮いてからの秒（小さな段で、姿勢がちらちら替わらないように）
  pop = 1,
  busy = false;
export const kind = () => S.kind;
export const steady = (eye,onRoof=false) => driving(S.kind,eye,speed,onRoof);
export const mari = () => S.kind === 'mari';
export const kumo = () => S.kind === 'kumo';
export const out = () => k > 0.02; // 体が見えているか
export const seen = () => !!B?.mesh.visible;
export const act = (o) => (want = o);
let thrust = () => 0; // 背のロケットの炎の強さ（main.js が tobu.js と uku.js をつなぐ）
export const flame = (f) => (thrust = f);
export const face = (a) => (yaw = a); // 体の向きを決める（踊りの回り）
export const heading = () => yaw;
// 踊りながら走る：自分のいる所から、横 x・前 z(m) だけ体をずらす。a＝もとの向き。目は動かさない
const off = { x: 0, z: 0, to: null };
export function roam(x, z, a) {
  off.to = [cos(a) * x + sin(a) * z, -sin(a) * x + cos(a) * z];
}
// ずらした先に壁や段があれば、控えめにする
function stray(eye, dt) {
  let tx = 0,
    tz = 0;
  if (off.to)
    for (const k of [1, 0.6, 0.3]) {
      const x = eye.x + off.to[0] * k,
        z = eye.z + off.to[1] * k,
        h = floorAt(x, z);
      if ([[0, 0], [1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4]].some(([i, j]) => wallAt(x + i, z + j) || abs(floorAt(x + i, z + j) - h) > 0.3) || abs(h - floorAt(eye.x, eye.z)) > 0.3) continue;
      tx = x - eye.x;
      tz = z - eye.z;
      break;
    }
  const k = min(1, dt * (off.to ? 7 : 4)),
    dx = (tx - off.x) * k,
    dz = (tz - off.z) * k;
  off.to = null;
  off.x += dx;
  off.z += dz;
  if (abs(off.x) + abs(off.z) < 0.004) return (off.x = off.z = 0);
  roll += hypot(dx, dz) / 0.185;
  B.spin = roll;
  return Y(eye.x + off.x, eye.z + off.z) + floorAt(eye.x + off.x, eye.z + off.z) - Y(eye.x, eye.z) - floorAt(eye.x, eye.z);
}
export const body = () => B;
export function hands() {
  if (!B?.mesh.visible) return [];
  const wrists = B.part.wrists || B.part.palms;
  return wrists.map(i=>dou.point(B, i, ...B.mid[i], new THREE.Vector3()));
}

// ── 選ぶ ──
const ui = document.createElement('div');
ui.innerHTML = `<style>
#sugata{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(520px,calc(100% - 28px));padding:14px;background:rgba(30,18,14,.93);border-radius:12px;z-index:7;display:grid;gap:10px}
#sugata[hidden]{display:none}#sugata .who{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px}
#sugata .who button{display:grid;justify-items:center;gap:2px;padding:10px 4px 12px;border-radius:10px;background:rgba(255,255,255,.08);font-size:18px;min-width:0}
#sugata .who img{width:100%;height:170px;max-height:28vh;object-fit:contain}#sugata .who small{font-size:14px;opacity:.8}
#sugata .see{display:grid;grid-template-columns:1fr 1fr;gap:6px}#sugata .see button{min-height:48px;background:rgba(255,255,255,.08);border-radius:24px;white-space:nowrap}
#sugata button[aria-pressed=true]{background:var(--red)}#sugata .x{min-height:48px;border-radius:24px;background:rgba(255,255,255,.08)}
</style><section id="sugata" hidden aria-label="姿を替える"><div class="who"><button data-w="tin"><img alt="" loading="lazy" src="data/dou_tin.webp">鉄の童<small>ブリキロボ</small></button><button data-w="mari"><img alt="" loading="lazy" src="data/dou_mari.webp">鞠の童<small>風船ロボ</small></button><button data-w="kumo"><img alt="" loading="lazy" src="data/dou_kumo.webp">土蜘蛛<small>六脚ロボ</small></button></div><div class="see"><button data-b="1">うしろから見る</button><button data-b="">自分の目で見る</button></div><button class="x">閉じる</button></section>`;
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
    bus.emit('sfx', { k: w === 'mari' ? 'mari.fuku' : w === 'kumo' ? 'kumo.ochiru' : 'uku.off' });
  } catch (e) {
    console.error('体を読めません', e);
  }
  busy = false;
  mark();
}
const names = (n) => yobina.use(S.kind, n.H.swap);
const ready = () => B || busy || ((busy = true), dou.load(S.kind).then((n) => ((B = n), names(n))).catch((e) => console.error('体を読めません', e)).finally(() => (busy = false)));
export function load() {
  if (S.kind !== 'tin' || S.back) ready();
}
addEventListener('keydown', (e) => {
  if (e.code === 'KeyT' && e.target.tagName !== 'INPUT' && !e.repeat && !e.metaKey && !e.ctrlKey) see();
  if (e.code === 'Escape' && !card.hidden) open(false);
});

// ── うしろの目 ── いつも同じ距離から見る（main.js が、目を置いたあとに呼ぶ）
const F = new THREE.Vector3(),
  P = new THREE.Vector3();
// 目から胸か頭までの間に、建物があるか（井内さん 2026-12-28「隠れるときだけ透過したい」）
let veil = 0;
function hidden(from, eye, feet) {
  for (const h of kumo() ? [1] : [1.1, 1.75]) {
    const dx = eye.x - from.x,
      dy = feet + h - from.y,
      dz = eye.z - from.z,
      L = hypot(dx, dy, dz);
    for (let t = 0; t < L - 0.7; t += 0.3) {
      const y = from.y + (dy * t) / L;
      if (yane.solid(from.x + (dx * t) / L, from.z + (dz * t) / L, y - 0.1, y + 0.1)) return true;
    }
  }
  return false;
}
let lag = null,
  indoor = false;
// 土蜘蛛のお尻の突起の場所（糸を出す所。noboru.js）
export function tail(out) {
  if (!B?.silk) return null;
  B.mesh.updateMatrixWorld(); // 傾けたあとの場所で測る
  return dou.point(B, B.silk.at, ...B.silk.p, out);
}
// 部屋の中：外と同じに、うしろから体を見る（今の版と同じ）。壁より外へは出ない。壁を背にして近すぎる時だけ、自分の目になる
let house = () => null; // いまの部屋 { scene, box: [x0, x1, z0, z1, 天井] }（main.js が宿とお堂をつなぐ）
export const indoors = (f) => (house = f);
let back = 0;
function inside(cam, r, dt) {
  const q = house();
  k = 0;
  if (!q || !S.back || !B || talk.isOpen() || carry.holding()) return;
  cam.rotation.x -= 0.13;
  cam.updateMatrixWorld();
  F.set(0, 0, -1).applyQuaternion(cam.quaternion);
  const [x0, x1, z0, z1, top] = q.box,
    y = r.y + (kumo() ? 1.6 : HEAD) * bodyScale(1),
    out = (d) => {
      P.set(r.x - F.x * d, y - F.y * d + 0.25, r.z - F.z * d);
      return P.x < x0 + 0.35 || P.x > x1 - 0.35 || P.z < z0 + 0.35 || P.z > z1 - 0.35 || P.y > top - 0.3;
    };
  let d = 0.3;
  while (d < 4.8 && !out(d + 0.1)) d += 0.1;
  back = d < back ? d : back + (d - back) * min(1, dt * 4);
  dist = back;
  if (back < 1.7) return void (cam.rotation.x += 0.13);
  k = 1;
  out(back);
  P.y = max(P.y, r.y + 0.4);
  cam.position.copy(P);
  return true;
}
export function camera(cam, eye, feet, dt, zoom, passenger) {
  const cover = shelter(eye), size = bodyScale(cover);
  if (cover) cam.position.y -= (eye.room ? 1.6 : eye.up) * (1 - size);
  if (eye.room) return (U.uSee.value.w = 0), inside(cam, eye.room, dt);
  if (passenger) {
    U.uSee.value.w = 0;
    k = S.back ? 1 : 0;
    lag = null;
    if (!k) return;
    ready();
    dist = boatCamera(cam,eye,passenger,Y,yane.solid);
    U.uEye.value.set(eye.x,feet+eye.up,eye.z);
    return true;
  }
  const playing = playCamera.current();
  if (eye.walk && playing) {
    ready();
    k = 1;
    dist = DIST;
    U.uSee.value.w = 0;
    U.uEye.value.set(eye.x, feet + 1.6, eye.z);
    playCamera.frame(cam, eye, feet, B?.height ?? 2.6, Y);
    return true;
  }
  const show = S.back && !!B && !!eye.walk && !eye.room && !eye.ride && !eye.tour && !talk.isOpen() && !carry.holding() && !document.body.classList.contains('playing');
  if (!eye.walk) k = 0;
  if (indoor) (indoor = false), (k = show ? 1 : 0), (lag = null); // 部屋から出た時は、すぐに外の目へ
  k += ((show ? 1 : 0) - k) * min(1, dt * 7);
  if (k < 0.004) k = 0;
  if (show && k > 0.996) k = 1;
  U.uSee.value.w = 0;
  if (!k) return;
  const e = k * (1 - zoom);
  cam.rotation.x += (-0.13 - (eye.nod || 0)) * e; // うつむく分は、体で見せる
  cam.updateMatrixWorld();
  F.set(0, 0, -1).applyQuaternion(cam.quaternion);
  // 飛ぶ・跳ぶ間は、目の高さが少し遅れて付いていく（今の版の camLag）。体が先に上がり、降りるのも先に見える
  const rate = eye.y == null ? 9 : kumo() ? 4 : feet > lag ? 1.7 : 2.6;
  lag = lag == null || abs(feet - lag) > 6 || k < 0.99 ? feet : max(feet - 3.2, min(feet + 3.2, lag + (feet - lag) * (1 - Math.exp(-dt * rate))));
  const y = lag + (kumo() ? 1.6 : HEAD) * size,
    far = (kumo() ? 8.2 : DIST) * (cam.aspect < 1 ? 1.12 : 1);
  // 門をくぐる時も、壁を背にした時も、目までの距離は変えない。間にある建物は、描く側で透かす（environment/air.js の seeThrough。井内さん 2026-12-26）
  dist = far;
  P.set(eye.x - F.x * dist, y - F.y * dist + 0.3, eye.z - F.z * dist);
  P.y = max(P.y, Y(P.x, P.z) + 0.45); // 地面にはもぐらない
  cam.position.lerp(P, e);
  cam.rotation.x -= (cam.aspect < 1 ? 0.1 : 0.075) * e; // 足もとが、下のボタンに隠れないように
  veil += ((hidden(cam.position, eye, feet) ? 1 : 0) - veil) * (1 - Math.exp(-dt * (veil < 0.5 ? 14 : 7)));
  U.uSee.value.set(eye.x, feet + 1.1, eye.z, veil < 0.02 ? 0 : e * veil);
  U.uEye.value.set(eye.x + off.x, feet + 1.6, eye.z + off.z); // 町の人がよけるのは、目ではなく体
  return true;
}
// 体を置く（毎フレーム。しぐさ・飛ぶ所のあと）
const FLAT = { p: 0, r: 0 },
  ONFOOT = { state: () => null, tilt: () => ({ ...FLAT }) };
export function tick(dt, eye, feet, air, nobori, tilt, landedOnRoof=false, passenger) {
  dt = min(dt, 0.1);
  const r = eye.room, size = bodyScale(shelter(eye));
  if (r) {
    // 部屋の中：場所は部屋の座標で、床の上に立つ
    eye.pose = null;
    eye = { ...eye, x: r.x, z: r.z, y: r.y, hover: false, pop: 0 };
    [feet, air, nobori, tilt] = [r.y, null, ONFOOT, () => ({ ...FLAT })];
  }
  indoor = !!r;
  const stage = (r && house()?.scene) || scene;
  if (B && B.mesh.parent !== stage) stage.add(B.mesh);
  time += dt;
  const now = [eye.x, eye.z],
    dx = last ? now[0] - last[0] : 0,
    dz = last ? now[1] - last[1] : 0,
    d = hypot(dx, dz);
  last = now;
  if (yaw == null || d > 3) yaw = eye.yaw + PI; // 場所のボタンで飛んだ時は、見ているほうを向く
  speed += ((d < 3 ? d / max(dt, 0.001) : 0) - speed) * min(1, dt * 12);
  if (want?.yaw != null) yaw += Math.atan2(sin(want.yaw - yaw), cos(want.yaw - yaw)) * min(1, dt * 9);
  const pose = eye.pose; // 走る・飛ぶ向き（soju.js）。すべる・回る間は、進む向きと体の向きが違う
  eye.pose = null;
  if (pose) yaw = Math.atan2(sin(pose.yaw), cos(pose.yaw));
  else if (d > 0.004 && d < 3 && !want?.fix && !/wall|eave/.test(nobori?.state()?.m)) {
    const a = Math.atan2(dx, dz) - yaw;
    yaw += Math.atan2(sin(a), cos(a)) * min(1, dt * 10);
  }
  if (!B) return;
  rest();
  const near = dist * k < 1.15; // 目が体に近すぎる時は、体を消す
  B.mesh.visible = passenger ? k > .02 : k > .02 && !near;
  if (!B.mesh.visible) return (want = null), tomoshi.off(), kirari.off(), fire && (fire.visible = false), disc && (disc.visible = false);
  const climbing=nobori?.state(), onRoof=landedOnRoof || climbing?.m==='roof';
  const stable=steady(eye,onRoof) && !want && !air && (!climbing || onRoof);
  let clip = 'idle',
    t = 0;
  if (passenger) {
    const sit=B.H.clips.sit;
    clip = 'sit';
    t = (sit?.hold ?? (sit?.dur ?? 1)/2)*passenger.boarding;
    yaw = passenger.hull.rotation.y+PI;
  } else if (kumo()) [clip, t] = crawl(dt, d, nobori);
  else if (want) ({ clip, t } = want);
  else if (air && !mari()) (clip = 'jump'), (t = 0.45 * (B.H.clips.jump?.dur || 1));
  else if (mari() && (eye.hover || stable || (air && airT > 0.08))) clip = 'fly'; // 鞠の童は、浮いている間ずっと同じ姿勢。前への傾きは stand() で付ける
  else if (eye.hover || stable) clip = 'hover';
  else if (speed > 0.25) {
    hop = speed > soju.pace(0) * (hop ? 1.5 : 1.8); // 境目で行き来しない
    clip = hop ? 'run' : 'walk';
    phase += clip === 'run' ? dt / 0.84 : min(d / 1.3, dt * 1.7); // 速く歩いても、足の回りはここまで
    // スキップは1周0.84秒（今の版の skipCycle）
    t = phase;
  }
  airT = air ? airT + dt : 0;
  if (kumo() && !passenger) squat(dt, clip, nobori,stable);
  dou.pose(B, clip, t, dt, { smile: want?.smile, shake: want?.shake });
  pop = min(1, pop + dt * 1.7);
  const m = B.mesh,
    soft = mari() ? 1 : 0,
    q = pop < 1 ? 1 - Math.pow(2, -9 * pop) * cos(pop * 11) : 1, // ふくらんで現れる
    br = clip === 'fly' || clip === 'hover' ? 0 : soft * sin(time * 1.9) * 0.008; // 息。浮いている間は揺らさない
  const up = passenger ? 0 : float(dt, clip, eye);
  const rise = !passenger && kumo() && !nobori.state() && (off.to || off.x || off.z) ? stray(eye, dt) : (off.to = null, off.x = off.z = 0);
  const level = passenger ? (eye.y ?? feet) : feet + (eye.pop || 0);
  m.position.set(eye.x + off.x, level + up + rise, eye.z + off.z);
  m.rotation.set(0, yaw, 0, 'YXZ');
  const z = B.scale * q * size;
  const [fat, tall] = mari() ? spring(dt) : [1, 1];
  m.scale.set(z * (1 + br) * fat, z * (1 - br * 0.6) * tall, z * (1 + br) * fat);
  if(passenger){
    const duck=passenger.duck;
    m.position.y -= duck * .24;
    m.rotation.set(tp=duck*.65,yaw,tr=-passenger.hull.rotation.z,'YXZ');
    stop=null;
  } else if(stable) {
    // 車輪・ぜんまいは動かし、胴のピッチ・ロールと六脚の路面補正を速度から切り離す。
    tp=tr=0;
    if(kumo()){m.position.y-=4.9*B.scale*roll01;dou.plant(B,null,dt);}
  } else if (kumo()) lean(m, eye, dt, nobori), dou.plant(B, nobori.foot?.() || null, dt);
  else if (want?.lean != null) m.rotation.x = tp = tp + (want.lean - tp) * min(1, dt * 7); // 梯子の傾きに合わせる
  else if (mari()) upright(m, clip === 'fly', dt, pose, eye);
  else stand(m, eye.hover && !air ? { p: 0, r: 0 } : tilt(eye, yaw), dt); // 浮いている間は、地面の傾きを追わない
  if(stable)stop=null;else brake(m,dt);
  m.updateMatrixWorld();
  jets(clip === 'fly' ? thrust() : 0, dt);
  if (r || passenger) return (want = null), tomoshi.off(), kirari.off(), void (disc && (disc.visible = false)); // 明かりの輪や砂埃は、外の物
  pool(eye, feet);
  const aloft = !!air || !!(kumo() && /air|drop|reel/.test(nobori?.state()?.m)); // 降り立った時の砂埃
  if (flown && !aloft && time - flown > 0.35) suna.land(eye.x, feet, eye.z, kumo() ? 1 : mari() ? 0.2 : 0.6);
  flown = aloft ? flown || time : 0;
  suna.tick(dt, eye.x, feet, eye.z, yaw, speed, clip === 'hover' ? 1 : kumo() ? soju.sliding() : 0);
  kumo() ? tomoshi.tick(B, yaw, tp, speed, time, U.uEye.value.clone().setY(U.uEye.value.y + 1)) : tomoshi.off();
  kumo() ? kirari.off() : kirari.tick(B, yaw);
  want = null;
}
// ── 土蜘蛛 ── 地面では六輪で走り、壁と屋根では六本の脚で歩く。立っていると、ときどき身ぶりをする
let flown = 0,
  hop = false,
  roll = 0,
  dash = false,
  rest5 = null,
  restAt = 3,
  turn = 0,
  surge = 0,
  was = 0,
  py = null,
  hy = null,
  tp = 0,
  tr = 0;
function crawl(dt, d, nobori) {
  const C = nobori.state(),
    feetY = C ? C.y : null,
    dy = feetY != null && hy != null ? Math.abs(feetY - hy) : 0;
  hy = feetY;
  if (yaw != null && py != null) turn += (max(-3, min(3, Math.atan2(sin(yaw - py), cos(yaw - py)) / max(dt, 0.001))) - turn) * min(1, dt * 3);
  py = yaw;
  // 前後の傾き：速さの細かなゆれを拾うと体が震えるので、ゆっくりならした速さの変わり方だけを使う（井内さん 2026-12-27「高速走行中に体をガタガタ揺らさない」）
  const calm = was + (speed - was) * min(1, dt * 3);
  surge += ((calm - was) / max(dt, 0.001) - surge) * min(1, dt * 2.5);
  was = calm;
  const go = d + dy;
  if (go > 0.002 || want || C) (rest5 = null), (restAt = time + 2.2 + Math.random() * 4);
  if (want) return [want.clip, want.t];
  if (C?.m === 'drop' || C?.m === 'reel') return ['hang', 0];
  if (C?.m === 'air') return ['jump', 0.45 * (B.H.clips.jump?.dur || 1)];
  dash = C?.m === 'roof' && speed > (dash ? 5 : 6.5);
  if (dash) {
    // 屋根の上でも、ダッシュの時は六輪で走る（井内さん 2026-12-28）
    roll += d / 0.185;
    B.spin = roll;
    return ['drive', 0];
  }
  if (C) {
    phase += min(go / 1.5, dt * 1.9);
    return ['walk', phase];
  }
  if (speed > 0.25) {
    roll += d / 0.185; // 車輪の回り（半径 4.5 × 大きさ）
    B.spin = roll;
    return ['drive', 0];
  }
  if (!rest5 && time > restAt) rest5 = { i: floor(Math.random() * 5), t: 0 };
  if (rest5) {
    const c = B.H.clips['rest' + rest5.i];
    if ((rest5.t += dt) > c.dur) (rest5 = null), (restAt = time + 2.2 + Math.random() * 4);
    else return ['rest' + rest5.i, rest5.t];
  }
  return ['idle', 0];
}
// 鞠の童：地面でも屋根でも、まっすぐ立つ。浮いている間は、少しだけ前へ傾けたまま保つ
// 曲がる間は内がわへ傾き、うしろへ戻る時は、ひねりながら一回転する（soju.js の fly）。止まっていると、ふわりと少し浮く
const LEAN = 0.2,
  Q0 = new THREE.Vector3();
let bank = 0,
  sway = 0,
  hy0 = null;
function upright(m, fly, dt, pose, eye) {
  const go = fly ? LEAN * (0.45 + 0.55 * min(1, speed / 5)) : 0;
  tp += (go - tp) * min(1, dt * 5);
  const turnBy = hy0 == null ? 0 : Math.atan2(sin(yaw - hy0), cos(yaw - hy0)) / max(dt, 0.001);
  hy0 = yaw;
  const want = pose?.roll ?? (eye.hover ? soju.lean(turnBy, speed) : 0);
  bank = pose?.hard ? want : bank + (Math.atan2(sin(want - bank), cos(want - bank)) || 0) * (1 - Math.exp(-dt * (pose?.roll != null ? 14 : 6)));
  tr = bank;
  m.rotation.set(tp, yaw, tr + sway, 'YXZ');
  // 足もとではなく、胴のあたりを軸にして傾ける
  const h = 1.1 * B.scale * 50;
  Q0.set(0, h, 0).applyEuler(m.rotation);
  m.position.x -= Q0.x;
  m.position.y += h - Q0.y;
  m.position.z -= Q0.z;
}
// 立ち止まっていると、息に合わせて、地面から30cmほど浮く（今の版の heianMaruFloat）
let idle = 0,
  rise = 0;
function float(dt, clip, eye) {
  const on = mari() && clip === 'idle' && !eye.pop;
  idle = on ? idle + dt : 0;
  rise = idle > 0.25 ? min(1, rise + dt / 0.8) : max(0, rise - dt / 0.2);
  const s = rise * rise * (3 - 2 * rise);
  sway = s * 0.025 * sin(time * 0.9 + 1.1);
  return s * (0.3 - 0.11 * cos((time / 3.6) * PI * 2));
}
// 風船の弾み：飛び立つ・降りる・ぶつかる時に、ふくらんで縮む（今の版の jelly.boing）。息を抜いて降りる間は、少しやせる
let boil = null,
  thin = 0,
  sink = () => 0;
export const boing = (amp, w, decay) => (boil = { amp, w, decay, t: 0 });
export const deflate = (f) => (sink = f);
function spring(dt) {
  const s = sink();
  thin += (s - thin) * (1 - Math.exp(-dt * (s > thin ? 2.5 : 9)));
  let b = 0;
  if (boil) {
    boil.t += dt;
    b = boil.amp * cos(boil.w * boil.t) * Math.exp(-boil.decay * boil.t) * min(1, boil.t * 14);
    if (boil.t > 1.4) boil = null;
  }
  return [(1 + b) * (1 - 0.07 * thin), 1 - b * 1.1];
}
// 着く手前で、体を横へ向けて、足を突っぱって止まる（今の版の brake。62度）
let stop = null;
bus.on('brake', ({ v, t }) => {
  if (kumo()) return;
  stop = { t: 0, dur: t / 0.8, k: min(1, v / 14) };
  bus.emit('sfx', { k: 'uku.off', v: 0.6 });
});
function brake(m, dt) {
  if (!stop) return;
  const q = (stop.t += dt) / stop.dur;
  if (q >= 1 || speed > 30) return void (stop = null);
  const e = (a, b) => ((x) => x * x * (3 - 2 * x))(max(0, min(1, (q - a) / (b - a)))),
    w = e(0, 0.22) * (1 - e(0.78, 1)) * stop.k;
  m.rotation.set(m.rotation.x - 0.12 * w, yaw + 1.08 * w, m.rotation.z + 0.1 * w, 'YXZ');
}
// 背のロケットの炎：形・色・ゆらぎは今の版の tinRobotRocketFlames のまま（外が橙、中が黄）。長さだけ、うしろの目から見えるよう伸ばす
let fire = null,
  burn = 0;
const J0 = new THREE.Vector3(),
  J1 = new THREE.Vector3(),
  DOWN = new THREE.Vector3(0, -1, 0);
function jets(v, dt) {
  burn += (v - burn) * min(1, dt * (v > burn ? 14 : 5));
  if (!mari() || burn < 0.03) return fire && (fire.visible = false);
  if (!fire) {
    fire = new THREE.Group();
    const cone = (r, h, color, opacity) => new THREE.Mesh(new THREE.ConeGeometry(r, h, 16, 1, true).rotateX(PI).translate(0, -h / 2, 0), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group();
      g.add(cone(4.8, 24, 0xff7a1e, 0.75), cone(2.8, 14, 0xfff2b0, 0.95));
      for (const c of g.children) (c.renderOrder = 7), (c.frustumCulled = false);
      fire.add(g);
    }
    scene.add(fire);
  }
  fire.visible = true;
  B.part.jets.slice(0, 2).forEach((j, i) => {
    const [x, , z] = B.mid[j],
      g = fire.children[i],
      w = 1 + 0.18 * sin(time * 41 + i * 1.7) + 0.1 * sin(time * 67 + i),
      r = B.scale * (0.85 + 0.35 * burn);
    dou.point(B, j, x, 53.2, z, J0);
    dou.point(B, j, x, 80, z, J1);
    g.position.copy(J0);
    g.quaternion.setFromUnitVectors(DOWN, J0.sub(J1).normalize());
    g.scale.set(r, B.scale * 1.9 * burn * w, r);
  });
}
// 鉄の童：屋根の上では、面の傾きに合わせて立つ
function stand(m, q, dt) {
  const k = min(1, dt * 8),
    lim = (v) => max(-0.42, min(0.42, v)); // 二本足なので、棟や屋根の重なりの段では、これより傾けない
  tp += (lim(q.p) - tp) * k;
  tr += (lim(q.r) - tr) * k;
  m.rotation.set(tp, yaw, tr, 'YXZ');
}
// 土蜘蛛の体の低さ：速いほど低く構える。跳ぶ前と降りた時は、重さで沈む
let low = 0,
  dip = 0,
  roll01 = 0,
  flew = false;
function squat(dt, clip, nobori, stable) {
  const C = nobori.state(),
    air = C?.m === 'air';
  low += ((clip === 'drive' ? (stable ? .75 : max(0,min(1,(speed-5)/20))) : 0) - low) * min(1, dt * 3);
  roll01 += ((clip === 'drive' ? 1 : 0) - roll01) * min(1, dt * 7);
  const load = C?.leap?.wait > 0 ? 1 : 0;
  if (flew && !air) dip = 1.15; // 降りた
  dip += (load - dip) * min(1, dt * (load ? 22 : 7));
  flew = air && !load;
  B.low = max(low, 0);
  B.dip = dip;
}
// 体の傾き：壁・軒裏・屋根の勾配と、走る時の内がわへの傾き
function lean(m, eye, dt, nobori) {
  const q = nobori.tilt(eye, yaw),
    fast = nobori.state() ? 0 : min(1, speed / 9), // 地面を速く走る間は、地面の細かな傾きを追わない
    k = min(1, dt * (8 - 5.5 * fast));
  q.p *= 1 - 0.7 * fast;
  q.r *= 1 - 0.7 * fast;
  if (q.yaw != null) yaw += Math.atan2(sin(q.yaw - yaw), cos(q.yaw - yaw)) * k;
  tp += (q.p - tp) * k;
  tr += (q.r - tr) * k;
  const wheel = !nobori.state() ? 1 : 0;
  m.rotation.set(tp - max(-0.07, min(0.07, surge * 0.006)) * wheel, yaw, tr - max(-0.09, min(0.09, turn * speed * 0.004)) * wheel, 'YXZ');
  m.rotation.x += 0.05 * low;
  m.position.y -= 4.9 * B.scale * roll01; // 走るコマは、車輪が地面から少し浮いている
  const a = Math.min(1, abs(tp) / 1.43);
  if (nobori.state()?.m === 'air') m.position.y -= 75.7 * B.scale; // 跳ぶコマは体が上がっている。高さは noboru.js が決めるので、そのぶんを引く
  if (q.x) (m.position.x += q.x[0] * 0.34 * a), (m.position.z += q.x[1] * 0.34 * a), (m.position.y += 0.95 * a);
  else if (q.up) m.position.y += q.up * a;
}
// 鞠の童は、夜になると中から灯る。足もとに、その明かりが落ちる
let disc = null;
function pool(eye, feet) {
  const on = mari() && U.uNight.value > 0.05; // 土蜘蛛の前照灯は tomoshi.js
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
