import { min, max, abs, hypot, floor } from '../core/core.js';
import * as bus from '../core/bus.js';
import { Y } from '../world/terrain.js';
import { floorAt, wallAt } from '../world/solid.js';
import * as yane from '../world/yane.js';
import * as talk from '../story/talk.js';
import * as voices from '../story/voices.js';
import * as sugata from './sugata.js';
import * as rou from './rou.js';
import * as leap from './leap.js';
import * as soju from './soju.js';
/* 飛ぶ：鞠の童は、息を噴いて飛べる。一押しで約4m上がり、押し続けると、ゆっくり上がりながら息を使う。
   息は十回ぶん。地面か屋根の上で休むと戻る。数は今の版の HEIAN_ROBOT_TUNE.maru.rocket のまま（長さは m に直した）。目的地がある時の飛び方は soju.js
   屋根の上は歩ける。軒から出ると、ふわりと落ちる（いちばん速くて 4.5m/秒）
   鉄の童は跳ぶ（約1.5m。息は使わない）。動いている間に跳ぶと、その向きへ飛んでいく。屋根を指すと、弧を描いて跳び乗る（player/yubi.js・leap.js）
   飛んでいる間と屋根の上にいる間は eye.y（足の高さ）を決め、eye.step に歩き方を渡す（player/controls.js） */
const R = { dv: 7.2, g: 6, fall: -4.5, vmax: 8, speed: 1.4, cost: 0.1, charge: 0.3, air: 0.3, delay: 0.6, low: 0.22, after: 0.12, acc: 12, burn: 0.3, puff: 0.42, vy: 1.5 },
  TIN = { ...R, dv: 6.3, g: 13, fall: -14, cost: 0, speed: 1.25 }, // 鉄の童
  P = () => (sugata.mari() ? R : TIN),
  way = leap.pace(),
  TALL = 2.3, // 頭がぶつかる高さ
  STEP = 0.75,
  GLIDE = { dv: 7.8, g: 4.2, fall: -1.6 }, // 浮いて走る勢いのまま飛び立った時は、遠くまで滑る（今の版の rocket.glide）
  LIFT = 9; // 行く手の物をよけて上がる速さ(m/秒)
export { under as footing, STEP }; // 土蜘蛛（noboru.js）も使う
// 飛ぶ姿を見た町の人の言葉（今の版の HEIAN_MARU_FLY_SAY）
const SAY = {
  man: ['なんじゃ、飛んでおる！', 'や、宙に浮いておるぞ', 'あれは鳥か、人か', '落ちるでないぞ！', '見よ、屋根ほども上がったぞ', '空を行くとは、たまげたのう'],
  woman: ['まあ、飛んでおるわ', 'あれ、宙に浮いて……', '見ているだけで目が回りそう', 'あな、おそろし'],
  child: ['飛んだ！ 飛んだ！', 'もっと高う飛んで！', '鳥みたい！', 'いいなあ、わたしも飛びたい'],
};
let A = null, // 浮いているか、屋根の上にいる間 { y, vy, on（足が着いている）, roof }
  fuel = 1,
  rested = 0,
  hold = 0,
  held = false,
  huff = 0,
  said = null,
  coolAt = -99,
  T = 0,
  DT = 0.016,
  top = 0, // この飛びでいちばん高く上がった所
  eyeNow = null;
export const active = () => !!A;
export const air = () => (A && !A.on ? { y: A.h, vy: A.vy } : null);

const ui = document.createElement('div');
ui.innerHTML = `<style>
#tobu{position:fixed;right:calc(32px + env(safe-area-inset-right));bottom:calc(262px + env(safe-area-inset-bottom));width:84px;height:84px;padding:0;border-radius:50%;font-size:19px;touch-action:none;z-index:3;user-select:none;-webkit-user-select:none;
background:radial-gradient(circle,rgba(168,62,30,.95) 60%,transparent 61%),conic-gradient(var(--c,#f3dcc0) calc(var(--f,1)*360deg),rgba(30,18,14,.55) 0)}
#tobu[hidden]{display:none}
</style><button id="tobu" hidden aria-label="飛ぶ">飛ぶ</button>`;
document.body.append(ui);
const btn = ui.querySelector('#tobu');
btn.onpointerdown = (e) => {
  e.preventDefault();
  press();
  try {
    btn.setPointerCapture(e.pointerId); // 指がずれても、離すまで押し続けた扱いにする
  } catch {}
};
btn.onpointerup = btn.onpointercancel = () => (held = false);
btn.oncontextmenu = (e) => e.preventDefault();
const can = () => eyeNow && !rou.on() && !eyeNow.dizzy && !sugata.kumo() && eyeNow.walk && !eyeNow.room && !eyeNow.ride && !talk.isOpen() && !document.body.matches('.playing,.riding,.indoors');
addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat || e.target.tagName === 'INPUT' || !can()) return;
  e.preventDefault();
  if (document.activeElement?.tagName === 'BUTTON') document.activeElement.blur();
  press();
});
addEventListener('keyup', (e) => e.code === 'Space' && (held = false));
addEventListener('blur', () => (held = false));
export function press() {
  if (!can()) return;
  held = true;
  hold = 0;
  const eye = eyeNow;
  if (!sugata.mari() && A && !A.on) return; // 鉄の童は、空中ではもう一度跳べない
  if (fuel < P().cost) return bus.emit('sfx', { k: 'mari.kara' });
  if (!yane.ready(eye.x, eye.z)) return yane.warm(eye.x, eye.z); // 屋根の表が届いてから飛ぶ
  const y = A ? A.y : Y(eye.x, eye.z) + floorAt(eye.x, eye.z);
  rise0(eye, y);
  A.leap = null;
  const go = A.on || !A.go;
  if (go) (A.go = way.push()), (A.from = hypot(...A.go));
  const slide = go && sugata.mari() && A.from > 8 && goal; // 浮いて走りながら、目的地へ滑空する
  if (go) A.glide = !!slide;
  A.vy = min(R.vmax, max(0, A.vy) + (slide ? GLIDE.dv : P().dv));
  A.on = false;
  if (sugata.mari()) sugata.boing(-0.09, 13, 4.5);
  fuel -= P().cost;
  rested = 0;
  bus.emit('sfx', { k: sugata.mari() ? 'mari.fuku' : 'uku.off' });
  if (sugata.mari()) bus.emit('deed', { k: 'tobu' });
}
function rise0(eye, y) {
  if (!A) (A = { y, vy: 0, on: true, h: 0 }), (top = 0);
  eye.step = step;
  eye.y ??= y;
}
// 指した所 p＝{ x, z, y, roof } へ跳ぶ。届かなければ false
export function jumpTo(eye, p) {
  eyeNow = eye;
  const y = A ? A.y : Y(eye.x, eye.z) + floorAt(eye.x, eye.z);
  if (!can() || (A && !A.on) || !yane.ready(p.x, p.z) || !leap.reach(eye, y, p)) return false;
  rise0(eye, y);
  A.leap = sugata.mari() ? leap.arc(eye, y, p) : leap.plan(eye, y, p);
  A.on = false;
  bus.emit('sfx', { k: sugata.mari() ? 'mari.fuku' : 'uku.off' });
  return true;
}
// 鞠の童：弧 L（leap.js の arc）に沿って跳ぶ
export function flyArc(eye, L) {
  eyeNow = eye;
  if (!can() || (A && !A.on)) return false;
  rise0(eye, L.y);
  A.leap = L;
  A.on = false;
  bus.emit('sfx', { k: sugata.mari() ? 'mari.fuku' : 'uku.off' });
  bus.emit('deed', { k: 'tobu' });
  return true;
}
// 目的地へ飛ぶ：yubi.js が、飛んでいる間じゅう毎フレーム呼ぶ。o.sky＝屋根より高い所を保って、遠くまで行く（地図の「飛んで行く」）
let goal = null;
export const guide = (T, o) => (goal = { x: T.x, z: T.z, y: T.y, gear: o.gear, sky: o.sky });
export function lift(eye) {
  eyeNow = eye;
  if (!can() || !sugata.mari() || (A && !A.on)) return false;
  rise0(eye, A ? A.y : Y(eye.x, eye.z) + floorAt(eye.x, eye.z));
  Object.assign(A, { leap: null, on: false, vy: 3, go: way.push(), glide: false, wing: null });
  A.from = hypot(...A.go);
  sugata.boing(-0.09, 13, 4.5);
  bus.emit('sfx', { k: 'mari.fuku' });
  bus.emit('deed', { k: 'tobu' });
  return true;
}
// 弧の途中で、行き先を替える（空中で画面を押した時）
export function loosen() {
  if (!A?.leap) return;
  const q = leap.loose(A.leap);
  Object.assign(A, { leap: null, vy: q.vy, go: q.go, wing: null, from: Math.hypot(...q.go) });
}
// 跳んでいる間に、押した向きへ一気に加速する。鞠の童は、そのまま滑るように飛び、鉄の童は、低く遠くへ跳ぶ
export function dash(ux, uz, v) {
  if (!A || A.on) return;
  loosen();
  const k = max(v * 0.85, hypot(...(A.go || [0, 0])));
  Object.assign(A, { go: [ux * k, uz * k], from: max(A.from || 0, v), wing: null, glide: sugata.mari(), vy: max(A.vy, sugata.mari() ? 1.6 : 0.6) });
  if (sugata.mari()) sugata.boing(-0.09, 13, 4.5);
  bus.emit('sfx', { k: sugata.mari() ? 'mari.fuku' : 'uku.on' });
}
// 背のロケットの炎の強さ（0〜1）：上がる間は強く、降りる間は細く
export const thrust = () => (!A || A.on ? 0 : A.vy > 0 || held ? 1 : 0.45);
export const footY = () => (A ? A.y : null);
export const leaping = () => !!A?.leap;
export const onRoof = () => !!(A?.on && A.roof);
// 足の下にある面の高さ。上から来た時は屋根、屋根の下にいる時は地面
function under(x, z, y) {
  const t = yane.top(x, z);
  if (t != null && y >= t - STEP) {
    // 0.5m ごとの表なので、まわりの4マスでならす（軒の端では、ならさない）
    const fx = x * 2 - 0.5,
      fz = z * 2 - 0.5,
      i = floor(fx),
      j = floor(fz),
      u = fx - i,
      v = fz - j,
      q = [0, 1].flatMap((b) => [0, 1].map((a) => yane.top((i + a) / 2 + 0.25, (j + b) / 2 + 0.25)));
    if (q.every((h) => h != null && abs(h - t) < 0.9)) return [(q[0] * (1 - u) + q[1] * u) * (1 - v) + (q[2] * (1 - u) + q[3] * u) * v, true];
    return [t, true];
  }
  return [Y(x, z) + (wallAt(x, z) ? 0 : floorAt(x, z)), false];
}
// 足もとの面の傾き。体の向き yaw から見た { p 前後, r 左右 }（ラジアン。体の回し方に合わせた符号）。h(dx, dz)＝まわりの面の高さ、y＝足もとの高さ
// 前後左右を測り、軒の端や棟のように段や折れ目のある側は使わずに、続いている側だけで決める（鞠の童と土蜘蛛 noboru.js が使う）
export function slope(yaw, y, h, MOST = 1.75) { // MOST＝これより急なら（1.75＝約60度）、面の続きではなく段とみなす
  const D = 0.55,
    fx = Math.sin(yaw),
    fz = Math.cos(yaw),
    run = (x, z) => {
      const a = (h(x * D, z * D) - y) / D,
        b = (y - h(-x * D, -z * D)) / D,
        A_ = abs(a) < MOST,
        B_ = abs(b) < MOST;
      return A_ && B_ ? (a + b) / 2 : A_ ? a : B_ ? b : 0;
    };
  return { p: -Math.atan(run(fx, fz)), r: Math.atan(run(fz, -fx)) };
}
// 屋根に立つ時の傾き（鉄の童）。鞠の童は、屋根でもまっすぐ立つ（player/sugata.js。井内さん 2026-12-27）
export const tilt = (eye, yaw) => (A?.on && A.roof ? slope(yaw, A.y, (x, z) => under(eye.x + x, eye.z + z, A.y)[0]) : { p: 0, r: 0 });
const R0 = 0.3;
const clear = (x, z, y) => {
  for (const [a, b] of [[0, 0], [R0, 0], [-R0, 0], [0, R0], [0, -R0]]) if (yane.solid(x + a, z + b, y + STEP, y + TALL)) return false;
  return true;
};
// 飛んでいる間・屋根の上の歩き方（controls.js の move の代わり）
function step(eye, dx, dz, own) {
  if (A.leap || A.bk) return;
  const air = !A.on;
  let s = A.on || own ? 1 : P().speed;
  if (air && !own) {
    // 自分で動かす間も、勢いを残してなめらかに曲がる
    const v = hypot(dx, dz) / DT,
      u = max(s, (A.from || 0) / max(v, 0.01)),
      k = min(1, DT * 3.2);
    A.fed = true;
    A.go = [(dx * u) / DT, (dz * u) / DT].map((w, i) => (A.go ? A.go[i] + (w - A.go[i]) * k : w));
    [dx, dz] = A.go.map((w) => w * DT);
    s = 1;
  }
  const n = Math.ceil((hypot(dx, dz) * s) / 0.25) || 1,
    stuck = !clear(eye.x, eye.z, A.y);
  A.lift = null;
  for (let i = 0; i < n; i++) {
    const x = eye.x + (dx * s) / n,
      z = eye.z + (dz * s) / n,
      ok = (a, b) => stuck || clear(a, b, A.y);
    if (ok(x, z)) (eye.x = x), (eye.z = z);
    else if (air && rise(eye, x, z, own && goal ? 1e9 : 1.4)) break; // 目的地へ飛んでいる間は、ぶつかっても止まらない。上へよけて、越えたらそのまま進む。自分で飛ばす間も、低い段は越える
    else if (air && sugata.mari() && bounce(dx, dz)) break; // 鞠の童は風船なので、建物に当たると弾んで戻る
    else if (air && own && goal) (eye.x = x), (eye.z = z); // 弾んでも越えられない軒の下は、通り抜ける
    else if (air) {
      A.go = null; // 壁ぎわで止まって、降りる
      break;
    }
    else if (ok(x, eye.z)) eye.x = x;
    else if (ok(eye.x, z)) eye.z = z;
    else break;
    if (A.on) {
      const [g] = under(eye.x, eye.z, A.y);
      if (g < A.y - STEP) (A.on = false), (A.vy = 0), (A.go = way.push()); // 軒の外へ出た
      else A.y = g;
    }
  }
}
// 飛んでいて建物に当たった：ボヨヨンと弾んで戻る（今の版の HEIAN_BOUNCE と、飛ぶ時の F.bk。速いほど遠くまで戻る）
//   目的地へ飛んでいる間は、上へよけられない軒の下でだけ弾む。二度弾んでも越えられなければ、false
function bounce(dx, dz) {
  if (T < (A.sore || 0)) return true; // 続けては弾まない
  if (goal && (A.hits = (A.hits || 0) + 1) > 2) return false;
  const v = hypot(dx, dz) / DT || 1,
    L = hypot(dx, dz) || 1,
    dist = min(7, 1.4 + max(0, v - 2) * 0.3),
    u = (dist - 1.4) / 5.6;
  A.bk = { t: 0, dur: 0.5 + 0.35 * u, x: -dx / L, z: -dz / L, dist, done: 0 };
  A.vy = max(A.vy, 1.5 + 2 * u);
  Object.assign(A, { go: null, wing: null, lift: null, want: null, glide: false });
  sugata.boing(0.17 * (0.75 + 0.5 * u), 16, 2.8);
  bus.emit('sfx', { k: 'mari.ochiru', v: 1 });
  return true;
}
function back(dt, eye) {
  const b = A.bk,
    q = min(1, (b.t += dt) / b.dur),
    s = b.dist * (1 - (1 - q) ** 3) - b.done,
    x = eye.x + b.x * s,
    z = eye.z + b.z * s;
  if (clear(x, z, A.y)) (eye.x = x), (eye.z = z), (b.done += s);
  else b.dist = b.done; // うしろにも物がある
  eye.pose = { yaw: Math.atan2(-b.x, -b.z) };
  if (q >= 1) (A.bk = null), (A.sore = T + 0.3);
}
// 行く手の塀・壁・屋根の上まで、よける高さを決める。頭の上に軒がかぶさっている時は上がれないので、false（横へすべる）
function rise(eye, x, z, most) {
  let t = -1e9;
  for (const [a, b] of [[0, 0], [R0, 0], [-R0, 0], [0, R0], [0, -R0]]) if (yane.solid(x + a, z + b, A.y + STEP, A.y + TALL)) t = max(t, yane.top(x + a, z + b) ?? -1e9);
  const u = yane.under(eye.x, eye.z);
  if (t < -1e8 || t - A.y > most || (u != null && u > A.y + 1 && u < t + TALL)) return false;
  A.lift = t + 0.15;
  return true;
}
// 目的地へ飛ぶ：曲がり方・傾き・速さは soju.js の fly()。行く手の屋根や塀は、前もって上がって越える
function soar(dt, eye) {
  const w = (A.wing ||= soju.wing(hypot(...(A.go || [0, 0])) > 0.5 ? Math.atan2(...A.go) : (sugata.heading() ?? eye.yaw + Math.PI), hypot(...(A.go || [0, 0])))),
    q = soju.fly(w, dt, eye, goal, { gear: goal.gear, from: A.glide || goal.sky ? A.from : min(A.from || 0, 12), top: goal.sky ? 24 : 0 }),
    d = q.d,
    v = q.v;
  let want = null;
  step(eye, q.ux * v * dt, q.uz * v * dt, true);
  A.go = [q.ux * v, q.uz * v];
  A.fed = true;
  A.near = d < 3;
  if (goal.sky) {
    // 高さを保って行き、目的地の手前から、坂を下るように降りる
    const g = Y(eye.x, eye.z);
    want = (goal.y ?? g) + max(0, d - 3) * 0.55;
    if (d > 40) want = max(min(want, g + 26), g + 13);
    if (d < 0.8) want = null;
  }
  // 進む向きの先を見て、屋根や塀の上まで、早めに上がる
  const far = min(max(3, v * (goal.sky ? 1.8 : 0.6)), soju.input.s ? 99 : d - 1);
  for (let r = 1; r < far; r += 1) {
    const x = eye.x + q.ux * r,
      z = eye.z + q.uz * r,
      t = yane.top(x, z);
    if (t == null || t + 0.3 < A.y) continue;
    if (want != null) want = max(want, t + 1.6);
    else if (yane.solid(x, z, A.y + STEP, A.y + TALL)) A.lift = max(A.lift ?? -1e9, t + 0.4);
  }
  A.want = want;
  eye.pose = { yaw: q.yaw, roll: q.roll, hard: q.twist };
}
function land(eye) {
  if (sugata.mari()) sugata.boing(0.05 + 0.03 * min(1, abs(A.vy) / 4.5), 16, 4);
  bus.emit('sfx', { k: sugata.mari() ? 'mari.ochiru' : 'kumo.ochiru', v: min(1, abs(A.vy) / 4.5) * (sugata.mari() ? 1 : 0.4) });
  if (top > 12 && sugata.mari()) bus.emit('note', { t: `鞠の童の姿で、${Math.round(top)}mの高さまで飛んだ。` });
  top = 0;
}
function off(eye) {
  if (A.quiet) talk.pause(false);
  if (eye.step === step) delete eye.y, delete eye.step, delete eye.low;
  A = null;
}
export function tick(dt, eye) {
  eyeNow = eye;
  dt = min(dt, 0.1);
  DT = dt;
  T += dt;
  way.tick(eye, dt);
  fly(dt, eye);
  goal = null; // 目的地は、飛んでいる間、毎フレーム渡される（guide）
}
function fly(dt, eye) {
  const ok = can(),
    name = sugata.mari() ? '飛ぶ' : '跳ぶ';
  if (btn.dataset.k !== name) (btn.dataset.k = name), (btn.textContent = name), btn.setAttribute('aria-label', name);
  btn.hidden = !ok;
  if (!ok) held = false;
  if (A && (eye.step !== step || !eye.walk || eye.room || eye.ride || sugata.kumo())) off(eye); // 場所のボタンで飛んだ時など
  if (!A || A.on) {
    if ((rested += dt) > R.delay) fuel = min(1, fuel + R.charge * dt);
  }
  if (!A) {
    if (ok) yane.warm(eye.x, eye.z);
    return paint();
  }
  yane.warm(eye.x, eye.z);
  // 息：押している間だけ減る。離していれば、飛んでいる間も、弧で跳んでいる間も、降りている間もたまる（井内さん 2026-12-27「飛行中、落下中はエネルギーチャージ」）
  if (!A.on && !held) fuel = min(1, fuel + R.air * dt);
  if (A.leap) {
    if (leap.along(A.leap, dt, eye)) {
      const [g, roof] = under(eye.x, eye.z, A.leap.now + 0.3);
      Object.assign(A, { leap: null, y: g, vy: 0, on: true, roof, go: null, wing: null, want: null, glide: false });
      land(eye);
    } else Object.assign(A, { y: A.leap.now, vy: A.leap.vy });
  } else if (!A.on) {
    // 目的地へ飛ぶか、勢いのまま、跳んだ向きへ進む
    if (A.bk) back(dt, eye);
    else if (goal && sugata.mari()) soar(dt, eye);
    else if (!A.fed && A.go && hypot(...A.go) > 0.3) step(eye, A.go[0] * dt, A.go[1] * dt, true), (A.go = A.go.map((v) => v * Math.exp(-dt * 0.35)));
    A.fed = false;
    hold += dt;
    if (sugata.mari() && held && hold > R.after && fuel > 0) {
      fuel = max(0, fuel - R.burn * dt);
      if (A.vy < R.vy) A.vy = min(R.vy, A.vy + (R.acc + R.g) * dt);
      if ((huff -= dt) < 0) (huff = R.puff), bus.emit('sfx', { k: 'mari.iki' });
    }
    const slide = A.glide && !A.near ? GLIDE : P();
    if (A.lift != null && A.y < A.lift) A.vy = max(A.vy, min(LIFT, 2 + (A.lift - A.y) * 6)); // 息は使わない
    else if (eye.down && sugata.mari()) A.vy = max(-9, min(A.vy, -1.8) - 15 * dt); // Shift で、急いで降りる
    else if (A.want != null && !held) A.vy += (max(-7, min(9, (A.want - A.y) * 1.5)) - A.vy) * min(1, dt * 3.5);
    else A.vy = max(slide.fall, A.vy - slide.g * (A.vy > 0 && A.vy < 2 ? 0.45 : 1) * dt); // いちばん高い所で、ふわりと止まる
    let y = A.y + A.vy * dt;
    const u = yane.under(eye.x, eye.z);
    if (A.vy > 0 && u != null && A.y + 1.9 < u && y + TALL > u) (y = max(A.y, u - TALL)), (A.vy = 0); // 軒裏・天井に頭がつく
    const [g, roof] = under(eye.x, eye.z, A.y);
    if (A.vy <= 0 && y <= g) {
      y = g;
      A.on = true;
      A.roof = roof;
      Object.assign(A, { go: null, wing: null, want: null, glide: false, bk: null, hits: 0 });
      land(eye);
      A.vy = 0;
    }
    A.y = y;
  } else A.roof = under(eye.x, eye.z, A.y)[1];
  A.h = A.y - Y(eye.x, eye.z);
  top = max(top, A.h);
  if (A.h > 1.5 && sugata.mari()) saw(eye);
  if (A.on && !A.roof) return off(eye), paint(); // 地面に降りた
  // 屋根の段は、目がなめらかに付いていく
  A.s = A.s == null ? A.y : A.on ? A.s + (A.y - A.s) * min(1, dt * 14) : A.y;
  eye.y = A.s;
  eye.low = A.h < 5; // 人の声が届く高さか（story/voices.js）
  if (A.h > 3) talk.pause(true), (A.quiet = true);
  else if (A.quiet) talk.pause(false), (A.quiet = false);
  paint();
}
let shown = '';
function paint() {
  const f = fuel.toFixed(2);
  if (f === shown) return;
  shown = f;
  btn.style.setProperty('--f', f);
  btn.style.setProperty('--c', fuel < R.low ? '#e35e31' : '#f3dcc0');
}
// 見ていた人が、三人まで声を上げる
function saw(eye) {
  if (T < coolAt) {
    if (!said || said.n >= 3 || T < said.next) return;
  } else (said = { n: 0, next: 0, who: new Set() }), (coolAt = T + 60);
  const p = voices.around().find((q) => !said.who.has(q.key) && !q.hidden() && q.d < 26);
  if (!p) return;
  const kind = /童|子$/.test(p.who) ? 'child' : /女|媼|尼/.test(p.who) ? 'woman' : 'man',
    L = SAY[kind].filter((t) => !said.who.has(t)),
    t = L[floor(Math.random() * L.length)];
  said.who.add(p.key).add(t);
  said.n++;
  said.next = T + 0.8;
  talk.bubble(p, t);
}
export const falling = () => (A && !A.on && !held && A.vy < 0 ? min(1, -A.vy / 4.5) : 0); // 息を抜いて降りている度合い（体がすこし縮む。sugata.js）
export const _put = (y) => A && ((A.y = A.s = y), (A.vy = 0), (A.on = false)); // 検査用：その高さに置く
export const info = () => ({ A: A && { y: +A.y.toFixed(2), h: +A.h.toFixed(2), vy: +A.vy.toFixed(2), on: A.on, roof: A.roof }, fuel: +fuel.toFixed(2), top: +top.toFixed(1), said: said && said.n });
