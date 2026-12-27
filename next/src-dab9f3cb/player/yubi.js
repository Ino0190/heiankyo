import { THREE, sin, cos, hypot, min, max, abs } from '../core/core.js';
import { scene } from '../presentation/scatter.js';
import { Y } from '../world/terrain.js';
import { floorAt, wallAt, move } from '../world/solid.js';
import * as yane from '../world/yane.js';
import { eye, view } from './controls.js';
import * as omakase from './omakase.js';
import * as sugata from './sugata.js';
import * as tobu from './tobu.js';
import * as noboru from './noboru.js';
import * as rou from './rou.js';
import * as leap from './leap.js';
import * as hashira from './hashira.js';
import * as talk from '../story/talk.js';
import * as hoshi from '../environment/hoshi.js';
/* 指した所へ行く：地面を押すと、そこへ向かう。向かっている間にもう一度押すたびに、歩く → 走る → 浮いて走る → もっと速く、と加速する
   途中に壁・建物・川がある時は、姿ごとのやり方で越えていく（井内さん 2026-12-27）
     鉄の童　＝地上を行く。まっすぐ行けなければ、道をさがす仕組み（omakase.js）でまわり道をする。行けない所なら、いちばん近い所まで
     鞠の童　＝行く手にある物を、背のロケットで放物線を描いて越える（hop）。屋根へも、屋根から屋根へも放物線。同じ屋根の上は歩くか走る
     土蜘蛛　＝塀・屋根・川の向こうへ跳び移っていく。跳んで届かない高い壁は、脚で登る（noboru.js）
   屋根を押すと、三つの姿とも屋根へ跳び乗る。空中で押すと、その向きへ進む（空を押しても、向きとして受け取る）。自分で動けば、そこで終わる */
export const GEAR = [4.2, 8, 12, 20], // 押すたびの速さ（m/秒）
  WHEEL = [5.2, 14.4, 25.6, 32], // 土蜘蛛
  FAR = 160, // ここまでは、壁や屋根も指せる(m)
  END = 500; // 地面だけなら、ここまで指せる
let cam = null,
  G = null; // { x, z, y と roof（屋根の時）, gear, v いまの速さ, via 先に降りる所, route 道をたどっている間, dir 向きだけ }
const kumo = () => sugata.kumo(),
  legs = () => (kumo() ? noboru : tobu);
export const cam_ = (c) => (cam = c);
export const going = () => !!G;
let last = { gear: -1, t: -1e9 }; // 着いてすぐ次を押した時も、速さの段を続ける
export const stop = () => {
  const r = G?.route;
  if (G) last = { gear: G.gear, t: performance.now(), x: eye.x, z: eye.z };
  G = null;
  eye.rushTo = false;
  if (r && omakase.one()) omakase.stop();
};
const busy = () => !(eye.walk || eye.room) || eye.ride || eye.tour || eye.fly || eye.dizzy || rou.on() || view.zoom > 0.1 || talk.isOpen() || document.body.matches('.playing,.riding,.hajimari,.meguri');
const aloft = () => (kumo() ? /air|drop|reel/.test(noboru.state()?.m || '') : !!tobu.air());
const feet = () => (eye.room ? 0 : kumo() ? noboru.footY(eye) : (tobu.footY() ?? Y(eye.x, eye.z) + floorAt(eye.x, eye.z)));
const ground = (x, z) => Y(x, z) + floorAt(x, z);
const D = new THREE.Vector3();
// 画面の点が指している所。屋根の上なら { roof: true, y }。壁に当たったら、その足もと
function pick(px, py) {
  D.set((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2, 0.5).unproject(cam).sub(cam.position).normalize();
  const o = cam.position;
  if (eye.room) {
    const t = (o.y - eye.room.y) / -D.y;
    return D.y < -0.02 && t < 60 ? { x: o.x + D.x * t, z: o.z + D.z * t } : null;
  }
  yane.warm(o.x, o.z);
  const skip = sugata.out() ? hypot(o.x - eye.x, o.z - eye.z) * 0.9 : 0; // うしろの目と体の間にある物は、透けているので指せない
  for (let t = 0.6; t < END; t += 0.3 + t * 0.012) {
    const x = o.x + D.x * t,
      y = o.y + D.y * t,
      z = o.z + D.z * t,
      g = Y(x, z) + floorAt(x, z);
    if (y <= g + 0.05) return { x, z, y: g };
    if (t > FAR || t < skip || !yane.solid(x, z, y - 0.15, y + 0.15)) continue;
    const top = yane.top(x, z);
    if (top != null && y > top - 0.8 - t * 0.012 && top - g > 1.2) {
      // 屋根の縁なら、少し奥へ
      const f = hypot(D.x, D.z) || 1,
        a = x + (D.x / f) * 0.6,
        b = z + (D.z / f) * 0.6,
        q = yane.top(a, b);
      return q != null && abs(q - top) < 1.5 ? { x: a, z: b, y: q, roof: true } : { x, z, y: top, roof: true };
    }
    // 土蜘蛛と鞠の童は、高い軒や壁の上のほうを指しても、その屋根へ上がる
    if (sugata.kind() !== 'tin' && y - g > 2.4) {
      const f = hypot(D.x, D.z) || 1,
        roofAt = (a) => yane.top(x + (D.x / f) * a, z + (D.z / f) * a);
      for (let a = 0; a < 7; a += 0.5) {
        const q = roofAt(a),
          r = roofAt(a + 0.8),
          m = roofAt(a + 0.4);
        if (q != null && r != null && m != null && q > y - 1 && abs(q - r) < 0.9) return { x: x + (D.x / f) * (a + 0.4), z: z + (D.z / f) * (a + 0.4), y: m, roof: true };
      }
    }
    return { x: x - D.x * 0.8, z: z - D.z * 0.8, y: g };
  }
  return null;
}
// 屋根の上を、段なしに歩いて行けるか
const roofWay = (p) => {
  const d = hypot(p.x - eye.x, p.z - eye.z);
  let h = feet();
  for (let r = 0.5; r < d; r += 0.5) {
    const t = yane.top(eye.x + ((p.x - eye.x) * r) / d, eye.z + ((p.z - eye.z) * r) / d);
    if (t == null || abs(t - h) > 0.7) return false;
    h = t;
  }
  return true;
};
// 地面に当たらなかった時：遠い地面か、押した向きの先。地平線より少し上を押しても、その向きへ行くと読む（井内さん 2026-12-27）
function beyond() {
  const o = cam.position,
    f = hypot(D.x, D.z) || 1e-6,
    at = (r) => ({ x: o.x + (D.x / f) * r, z: o.z + (D.z / f) * r });
  if (D.y < -0.001)
    for (let t = END; t < 5000; t *= 1.03) {
      const x = o.x + D.x * t,
        z = o.z + D.z * t;
      if (o.y + D.y * t <= Y(x, z)) return { x, z, y: Y(x, z) };
    }
  const p = at(320);
  return { ...p, y: Y(p.x, p.z) };
}
// o.sky＝鞠の童が、屋根より高く飛んで行く
export function to(p, fast = 0, o = {}) {
  if (busy()) return;
  const gear = min(GEAR.length - 1, typeof fast === 'number' ? fast : fast ? 1 : 0),
    v = G?.v || 0;
  stop();
  if (omakase.on()) omakase.stop();
  if (!eye.room && !p.dir) shine(p), yane.warm(p.x, p.z, 1);
  if (!eye.room && aloft()) legs().loosen(); // 弧の途中でも、押した向きへ替える
  G = { sky: !!o.sky, bound: !!o.bound, x: p.x, z: p.z, y: p.y ?? ground(p.x, p.z), roof: !!p.roof, dir: !!p.dir, gear, v, px: null, yaw: eye.yaw, free: !!eye.room, near: p.near || 0.35, best: 1e9, still: 0 };
}
const shine = (p) => hashira.show(p.x, p.roof ? p.y + 0.06 : ground(p.x, p.z), p.z);
{
  const c = document.getElementById('view');
  let d = null;
  c.addEventListener('pointerdown', (e) => (d = d && !d.bad && performance.now() - d.t < 900 ? { bad: true, t: d.t } : { x: e.clientX, y: e.clientY, t: performance.now() }));
  c.addEventListener('pointercancel', () => (d = null));
  c.addEventListener('pointerup', (e) => {
    const q = d;
    d = null;
    if (!q || q.bad || e.button || !cam || hypot(e.clientX - q.x, e.clientY - q.y) > (e.pointerType === 'mouse' ? 9 : 16) || performance.now() - q.t > 600 || busy()) return;
    let p = pick(e.clientX, e.clientY);
    if (!p && !eye.room && aloft()) p = { x: eye.x + (D.x / hypot(D.x, D.z)) * 60, z: eye.z + (D.z / hypot(D.x, D.z)) * 60, dir: true }; // 空中で空を押した：その向きへ
    if (!p && !eye.room && (D.y < 0.24 || (!hoshi.point(e.clientX, e.clientY, cam) && D.y < 0.6))) p = beyond();
    // 押すたびに一段ずつ速くなり、四回目がいちばん速い。そのあとは、行き先だけが替わる
    if (p) to(p, G ? (G.route ? Math.max(G.gear, omakase.gait()) : G.gear) + 1 : omakase.one() ? omakase.gait() + 1 : performance.now() - last.t < 1500 && hypot(eye.x - last.x, eye.z - last.z) < 3 ? last.gear + 1 : 0);
  });
}
export const info = () => G && { gear: G.gear, v: +G.v.toFixed(1), roof: G.roof, route: !!G.route, via: !!G.via };
const SIDE = [0, 0.32, -0.32];
// 地面の高さの所で、体が通れないか
const shut = (x, z, tall) => {
  const g = ground(x, z);
  return wallAt(x, z) || yane.solid(x, z, g + tobu.STEP, g + tall);
};
// 向き [ux, uz] の、r メートル先がふさがっているか（体の幅も見る）
const block = (ux, uz, r, tall = 1.7) => SIDE.some((s) => shut(eye.x + ux * r - uz * s, eye.z + uz * r + ux * s, tall));
// まっすぐ L メートルの間で、最初にふさがっている所までの長さ。無ければ null
function first(ux, uz, L, tall) {
  for (let r = 0.6, h = ground(eye.x, eye.z); r < L; r += 0.35) {
    const g = ground(eye.x + ux * r, eye.z + uz * r);
    if (block(ux, uz, r, tall) || abs(g - h) > tobu.STEP + 0.1) return r;
    h = g;
  }
  return null;
}
// 指した所の上に屋根がかぶさっている時に、先に降りる所：こちら側へ少しずつ戻って、空が開いている所
function openSide(p) {
  if (p.roof || p.dir) return null;
  const t = yane.top(p.x, p.z);
  if (t == null || t < p.y + 1) return null;
  const d = hypot(eye.x - p.x, eye.z - p.z) || 1;
  for (let r = 0.4; r < min(d, 16); r += 0.4) {
    const x = p.x + ((eye.x - p.x) / d) * r,
      z = p.z + ((eye.z - p.z) / d) * r;
    if (wallAt(x, z)) return null;
    if ([[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].every(([a, b]) => yane.top(x + a, z + b) == null)) return { x, z, y: ground(x, z) };
  }
  return null;
}
// ── 鞠の童：r0 メートル先にふさぐ物がある時（r0 が無ければ、行き先 T まで）の、越えていく弧。無ければ null
const SKY = { long: 55, high: 16 }, // 1回の弧で進む、いちばん長い距離と、いちばん高い所(m)
  IRON = { long: 30, high: 10, arc: { g: 20, fast: 20, up: 0.8, wait: 0.08 } }; // 鉄の童：歩いて行く道が無い時だけ、塀を跳び越える。重いので低く速い
const BOUND = { long: 56, high: 11, arc: { g: 26, fast: 32, up: 0.9, wait: 0.05 } }; // 土蜘蛛：地図で「跳び越えて行く」を選んだ時の、低くて長い跳躍。塀も家も、まとめて越える
const might = () => (sugata.kind() === 'mari' ? SKY : kumo() ? BOUND : IRON);
// 長さ len の弧の、途中の物の上にあける高さ。踏み切る所と降りる所の近くでは、少なくてよい
const room = (tops, len) => tops.filter(([q]) => q > 0.4 && q < len - 0.6).map(([q, h]) => [q / len, h + 0.7 * min(1, q / 2, (len - q) / 2.5)]);
function hop(ux, uz, r0, y, T, d) {
  const { long: LONG, high: HIGH, arc } = might(),
    tops = [], // [進んだ長さ, 越える高さ]
    far = min(d, LONG);
  let best = null,
    open = 0;
  const at = (r) => [eye.x + ux * r, eye.z + uz * r],
    tryOn = (p, r) => {
      const L = leap.arc(eye, y, p, room(tops, r), arc),
        cost = L.h + (p === T ? -4 : 0) + r * (kumo() ? -0.22 : 0.05);
      if (L.h <= HIGH && (!best || cost < best.cost)) best = { L, cost };
    };
  for (let r = 0.5; r < far; r += 0.4) {
    let h = null,
      free = true;
    for (const s of SIDE) {
      const x = eye.x + ux * r - uz * s,
        z = eye.z + uz * r + ux * s,
        t = yane.top(x, z);
      if (t != null) h = Math.max(h ?? -1e9, t);
      if (t != null || wallAt(x, z)) free = false;
    }
    if (h != null) tops.push([r, h]);
    open = free ? open + 0.4 : 0;
    if (r0 == null || r < r0 || best?.L.to === T) continue;
    const [x, z] = at(r);
    if (open >= 1.2) tryOn({ x, z, y: ground(x, z) }, r);
    if (!kumo() && best && r > r0 + 14 && best.L.h < 7) break; // 近くに降りられる所があった
  }
  if (d <= LONG && !G.via) tryOn(T, d);
  else if (d <= LONG && G.via) tryOn(G.via, d);
  if (best) return best.L;
  // 降りられる地面が無い：屋根の上へ
  const p = r0 != null && perch(ux, uz, r0, y, T, d);
  if (!p) return null;
  const q = hypot(p.x - eye.x, p.z - eye.z);
  return leap.arc(eye, y, p, room(tops, q), arc);
}
// ── 土蜘蛛：r0 メートル先の壁・川・軒の切れ目を越えて、降り立つ所。[どこ] か null
function perch(ux, uz, r0, y, T, d) {
  const roofAt = (r) => yane.top(eye.x + ux * r, eye.z + uz * r);
  for (let r = r0 + 0.3; r < leap.REACH - 1; r += 0.3) {
    if (r > d) return leap.reach(eye, y, T) ? T : null; // 指した所のほうが手前
    const x = eye.x + ux * r,
      z = eye.z + uz * r,
      t = roofAt(r);
    if (t != null) {
      const a = roofAt(r - 0.5),
        b = roofAt(r + 0.6);
      if (abs(t - y) < leap.RISE - 4 && b != null && abs(b - t) < 0.7 && (a == null || abs(a - t) < 0.7)) return { x: x + ux * 0.3, z: z + uz * 0.3, y: t, roof: true };
      continue;
    }
    if (!SIDE.some((s) => wallAt(x - uz * s, z + ux * s) || roofAt(r + 0.6) != null) && !wallAt(x + ux * 0.5, z + uz * 0.5) && y - ground(x, z) < leap.RISE) return { x, z, y: ground(x, z) };
  }
  return null;
}
// 土蜘蛛が屋根 T へ上がる：届けば重い弧で跳び、届かなければ壁を伝い、壁の無い所では軒先から糸で上がる。動かした時は true
function scale(T, y, d, ux, uz, dt) {
  const at = (r) => [eye.x + ux * r, eye.z + uz * r],
    roofAt = (r) => yane.top(...at(r));
  if (d < 18) {
    const tops = [];
    for (let r = 0.5; r < d - 0.8; r += 0.5) {
      const t = roofAt(r);
      if (t != null) tops.push([r / d, t + 0.5 * min(1, (d - r) / 2)]);
    }
    const L = leap.heavy(eye, y, T, tops);
    if (L && noboru.jumpTo(eye, T, L)) return true;
  }
  if (y > ground(eye.x, eye.z) + 1.2) return false;
  const high = (r) => {
    const t = roofAt(r);
    return t != null && t > y + 1.8 ? t : null;
  };
  let e = null; // 軒先までの長さ。すでに軒の下なら、うしろへ負の長さ
  if (high(0) != null && high(0.9) != null) {
    for (let r = -0.4; r > -9 && e == null; r -= 0.4) if (high(r) == null) e = r;
  } else for (let r = 0.4; r < min(d + 1, 14) && e == null; r += 0.4) if (high(r) != null && high(r + 0.9) != null) e = r; // 塀の笠のような細い物は数えない
  if (e == null) return false;
  if (!G.wall) (G.wall = true), (G.still = 0); // ここからは、跳び越えずに、壁へ寄って登る
  if (!G.thread) {
    let wall = false; // 軒の奥に、登れる壁があるか
    for (let r = max(0, e); r < max(0, e) + 9 && !wall; r += 0.4) wall = yane.solid(...at(r), y + 1, y + 1.7) && yane.solid(...at(r), y + 2.4, y + 3);
    if (wall && G.still < 1.4) return false; // 押していけば、noboru.js が壁に取りつく
    G.thread = true;
  }
  // 糸：軒の少し外に立って、巻き上げる
  const out = e < 0 ? e - 0.5 : e - 0.9;
  if (abs(out) > 0.35) {
    const v = min(abs(out), 7 * dt) * Math.sign(out);
    eye.x += ux * v;
    eye.z += uz * v;
    G.px = null;
    return true;
  }
  for (let r = max(0.4, e); r < max(0.4, e) + 3; r += 0.3) {
    const t = high(r),
      n = high(r + 0.7),
      m = roofAt(r + 0.4),
      [x, z] = at(r + 0.4);
    if (t != null && n != null && m != null && abs(n - t) < 0.8) return noboru.reel(eye, { x, z, y: m, roof: true });
  }
  return false;
}
// 屋根の上を行く時、段や軒の切れ目までの長さ
function edge(ux, uz, L, y) {
  for (let r = 0.5, h = y; r < L; r += 0.35) {
    const t = yane.top(eye.x + ux * r, eye.z + uz * r);
    if (t == null || abs(t - h) > tobu.STEP) return r;
    h = t;
  }
  return null;
}
export function tick(dt) {
  hashira.tick(dt, !!G);
  if (!G) return;
  if (busy()) return stop();
  dt = min(dt, 0.1);
  if (eye.room) return inRoom(dt);
  if (G.at && hypot(eye.x - G.at[0], eye.z - G.at[1]) > 6) return stop(); // 場所のボタンなどで、よそへ移った
  G.at = [eye.x, eye.z];
  const up = aloft(),
    K = sugata.kind(),
    y = feet();
  // 道をたどっている間（鉄の童）
  if (G.route) {
    if (omakase.one()) {
      if (G.roof && leap.reach(eye, y, G)) (G.route = false), omakase.stop();
      else return;
    } else {
      const why = omakase.ended();
      G.route = false;
      G.px = null;
      if (why === 'moved' || why === null) return stop();
      if (why !== 'air') {
        G.tries = (G.tries || 0) + 1;
        if (!(G.roof && tobu.jumpTo(eye, G)) && (why === 'none' || G.tries > 1 || first(...dirTo(G), hypot(G.x - eye.x, G.z - eye.z) - 0.4) != null)) (G.over = true), (G.best = 1e9); // 歩いて行ける道が無い：まっすぐ向かって、塀を跳び越える
      }
    }
  }
  const flying = K === 'kumo' ? !!noboru.state()?.leap || !!noboru.state()?.hop || noboru.state()?.m === 'reel' : tobu.leaping();
  if (!flying && G.px != null && up === G.was && hypot(eye.x - G.px, eye.z - G.pz) > 0.03) return stop(); // 自分で動いた（跳んだ・降りたコマは、勢いで動くので見ない）
  G.px = null;
  if (G.dir && !up) return stop(); // 向きだけを指した時は、降りたら終わり
  if (flying) return look(G, dt, 1.8);
  if ((K !== 'tin' || G.over) && !G.seen && hypot(G.x - eye.x, G.z - eye.z) < 60 && yane.ready(G.x, G.z)) (G.seen = true), (G.via = openSide(G));
  const T = G.via || G,
    d = hypot(T.x - eye.x, T.z - eye.z),
    [ux, uz] = dirTo(T),
    onTop = !up && y - ground(eye.x, eye.z) > 1.2;
  if (d < (G.via ? 0.6 : G.near)) {
    if (kumo() && T.roof && !up && G.u && y < T.y - 1.5 && !noboru.state()) {
      G.thread = true; // 屋根の真下まで来てしまった：外へ出て、糸で上がる
      if (scale(T, y, d, ...G.u, dt)) return;
    }
    if (!up && G.via) (G.via = null), (G.low = true), (G.best = 1e9);
    else if (!up) return stop();
    else if (K === 'kumo' || !G.via) {
      eye.step?.(eye, 0, 0); // 真下へ降りる
      return;
    }
    return;
  }
  if (d > 1.5) G.u = [ux, uz];
  look(T, dt, 1.8);
  const wheel = K === 'kumo' ? WHEEL : GEAR,
    grab = /wall|eave/.test(noboru.state()?.m || '');
  eye.rushTo = G.gear > 1 && !grab;
  G.v += (min(wheel[G.gear], 2.4 + d * 2.2) - G.v) * min(1, dt * 4); // なめらかに速くなり、着く前にゆるめる
  // 進めているか
  if (d < G.best - 0.25 || grab) (G.best = min(G.best, d)), (G.still = 0);
  else G.still += dt;
  if (G.sky && K === 'mari' && !up && d > 25 && tobu.cruise(eye, T)) return;
  if (K === 'tin' && !G.over) {
    if (!up) {
      if (G.roof && !(onTop && roofWay(G)) && tobu.jumpTo(eye, G)) return;
      if (onTop && G.still > 0.6 && tobu.jumpTo(eye, G)) return void (G.still = 0);
      G.scan = (G.scan || 0) - dt;
      if (!onTop && G.scan <= 0) {
        G.scan = 0.35;
        if (G.still > 0.5 || first(ux, uz, d - 0.4) != null) {
          if ((G.tries || 0) > 2) return void (G.over = true);
          G.route = true;
          G.still = 0;
          G.best = 1e9;
          eye.rushTo = false;
          return omakase.to(eye, { name: '指した所', spawn: [G.x, G.z], near: true }, G.gear);
        }
      }
    }
  } else if (K !== 'kumo') {
    if (!up && !G.low && !(onTop && T.roof && roofWay(T))) {
      const L = 3 + G.v * 0.45,
        r = onTop ? edge(ux, uz, min(L, d), y) : first(ux, uz, min(L, d), 2.3),
        go = r != null || (T.roof && d < 26) || G.still > 1.2;
      if (go) {
        const q = hop(ux, uz, r, y, T, d);
        if (q && tobu.flyArc(eye, q)) return void (G.still = 0);
      }
    }
  } else if (!up && !grab && !G.low) {
    if (T.roof && !(onTop && roofWay(T)) && scale(T, y, d, ux, uz, dt)) return;
    const L = 2 + G.v * 0.4,
      r = onTop ? (T.roof && roofWay(T) ? null : edge(ux, uz, min(L, d), y)) : G.wall ? null : first(ux, uz, min(L, d + 0.3));
    if (G.bound && r != null && r < d - 0.3) {
      const q = hop(ux, uz, r, y, T, d);
      if (q && noboru.jumpTo(eye, q.to, q)) return void (G.still = 0);
    }
    if (r != null && (onTop || yane.top(eye.x, eye.z) == null)) {
      const p = r >= d - 0.3 ? T : perch(ux, uz, r, y, T, d);
      if (p && noboru.jumpTo(eye, p)) return;
    }
  }
  if (G.still > 3.5) return K !== 'tin' && !up && !G.hard && ((G.hard = true), (G.still = 0), legs().jumpTo(eye, T)) ? undefined : stop();
  const v = min(d, G.v * dt);
  if (eye.step) eye.step(eye, ux * v, uz * v);
  else move(eye, ux * v, uz * v);
  G.px = eye.x;
  G.pz = eye.z;
  G.was = aloft();
}
const dirTo = (p) => {
  const x = p.x - eye.x,
    z = p.z - eye.z,
    d = hypot(x, z) || 1;
  return [x / d, z / d];
};
// 行く手を向く。自分で見回している間は、向きを直さない
function look(p, dt, k) {
  const q = eye.room || eye;
  if (abs(eye.yaw - G.yaw) > 0.002) G.free = true;
  if (!G.free && hypot(p.x - q.x, p.z - q.z) > 1.5) {
    const a = Math.atan2(q.x - p.x, q.z - p.z) - eye.yaw;
    eye.yaw += Math.atan2(sin(a), cos(a)) * min(1, dt * k);
  }
  G.yaw = eye.yaw;
}
// 部屋の中では、まっすぐ歩くだけ
function inRoom(dt) {
  const p = eye.room,
    dx = G.x - p.x,
    dz = G.z - p.z,
    d = hypot(dx, dz);
  if ((G.px != null && hypot(p.x - G.px, p.z - G.pz) > 0.03) || d < G.near) return stop();
  look(G, dt, 1.8);
  const v = min(d, GEAR[min(1, G.gear)] * 0.7 * dt),
    [x, z] = [p.x, p.z];
  p.move((dx / d) * v, (dz / d) * v);
  G.still = hypot(p.x - x, p.z - z) < v * 0.25 ? G.still + dt : 0;
  if (G.still > 0.4) return stop();
  G.px = p.x;
  G.pz = p.z;
}
