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
import * as oku from '../presentation/oku.js';
import * as soju from './soju.js';
import * as tobiishi from './tobiishi.js';
import * as talk from '../story/talk.js';
import * as hoshi from '../environment/hoshi.js';
/* 指した所へ行く：地面を押すと、そこへ向かう。向かっている間にもう一度押すたびに、歩く → 走る → 浮いて走る → もっと速く、と加速する
   途中に壁・建物・川がある時は、姿ごとのやり方で越えていく（井内さん 2026-12-27）
     鉄の童　＝地上を行く。まっすぐ行けなければ、道をさがす仕組み（omakase.js）でまわり道をする。行けない所なら、いちばん近い所まで
     鞠の童　＝行く手にある物を、背のロケットで放物線を描いて越える（hop）。屋根へも、屋根から屋根へも放物線。同じ屋根の上は歩くか走る
     土蜘蛛　＝塀・屋根・川の向こうへ跳び移っていく。跳んで届かない高い壁は、脚で登る（noboru.js）
   屋根を押すと、三つの姿とも屋根へ跳び乗る。空中で押すと、その向きへ進む（空を押しても、向きとして受け取る）。自分で動けば、そこで終わる */
const FAR = 160, // ここまでは、壁や屋根も指せる(m)
  END = 500; // 地面だけなら、ここまで指せる
let cam = null,
  G = null; // { x, z, y と roof（屋根の時）, gear, v いまの速さ, via 先に降りる所, route 道をたどっている間 }
const kumo = () => sugata.kumo(),
  legs = () => (kumo() ? noboru : tobu);
export const cam_ = (c) => (cam = c);
export const lens = () => cam; // 検査用
export const going = () => !!G;
let last = { gear: -1, t: -1e9 }; // 着いてすぐ次を押した時も、速さの段を続ける
export const stop = () => {
  const r = G?.route;
  if (G) last = { gear: G.gear, t: performance.now(), x: eye.x, z: eye.z };
  G = null;
  eye.rushTo = false;
  if (r && omakase.one()) omakase.stop();
};
// 左右・前後のキーと棒（controls.js が毎フレーム呼ぶ）。true＝自動で進んでいる間の舵として受け取った
//   速く走る間と飛ぶ間は、左右で曲がり、うしろで速さをゆるめる。目的地は捨てない。土蜘蛛は、走る間に前後を押すと、手動の運転に替わる
//   歩いている間は受け取らず、目的地をやめて自分で歩く（今の版と同じ）
eye.wheel = (f, s, stick) => {
  Object.assign(soju.input, { f, s, stick });
  if (soju.driving()) return true;
  if (!G || eye.room || !(f || s) || busy()) return false;
  const fast = (G.route ? omakase.gait() : G.gear) > 1;
  if (kumo() && fast && !noboru.state() && abs(f) > 0.5 && abs(f) >= abs(s)) return stop(), soju.ride(), true;
  return fast || aloft();
};
const busy = () => !(eye.walk || eye.room) || eye.ride || eye.tour || eye.fly || eye.dizzy || (rou.on() && !eye.room && !rou.deck()) || view.zoom > 0.1 || talk.isOpen() || document.body.matches('.playing,.riding,.hajimari,.meguri');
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
  const R = rou.deck();
  if (R) {
    // 門の楼の縁：床の高さで受ける。縁の外を指した時は、下の地面を見る
    const t = (o.y - R.top) / -D.y,
      x = o.x + D.x * t,
      z = o.z + D.z * t;
    if (D.y < -0.01 && x > R.out[0] && x < R.out[1] && z > R.out[2] && z < R.out[3]) return { x, z, y: R.top, roof: true, deck: true };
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
    if (kumo() && y - g > 1.2) {
      const q = face(x, y, z, g);
      if (q) return q;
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
// 遠く（FAROFF より先）を押した時：絵に見えている物を行き先にする（井内さん 2026-12-28「屋根をクリックしたら屋根を認識してほしい」）
const FAROFF = 45;
function faraway(px, py, p) {
  const h = oku.at(px, py, cam, sugata.body()?.mesh);
  if (!h) return D.y > -0.004 ? null : p; // 空
  const t = h.distanceTo(cam.position);
  if (t < FAROFF) return p;
  const f = hypot(D.x, D.z) || 1,
    q = { x: h.x, z: h.z, y: Y(h.x, h.z), hit: { x: h.x, y: h.y, z: h.z, ux: D.x / f, uz: D.z / f } };
  if (h.y - q.y < 1.6) return D.y > -0.004 ? null : { x: q.x, z: q.z, y: ground(q.x, q.z) }; // 地面か、低い物
  if (t > 1600) return null; // 遠い山
  yane.warm(h.x, h.z, 8);
  if (yane.ready(h.x, h.z)) return settle(q) ? q : D.y > -0.004 ? null : q;
  return Object.assign(q, { y: h.y, roof: true });
}
// 絵で見えた所 p.hit を、屋根の表で確かめて、降り立つ場所を決める。屋根なら true
function settle(p) {
  const { x, y, z, ux, uz } = p.hit,
    top = (a) => yane.top(x + ux * a, z + uz * a);
  p.hit = null;
  for (let a = 0; a < (sugata.kind() === 'tin' ? 2 : 9); a += 0.5) {
    const q = top(a),
      m = top(a + 0.4),
      r = top(a + 0.8);
    if (q == null || m == null || r == null || q < y - 1.5 || abs(q - r) > 0.9) continue;
    Object.assign(p, { x: x + ux * (a + 0.4), z: z + uz * (a + 0.4), y: m, roof: true });
    return true;
  }
  Object.assign(p, { x: x - ux * 0.8, z: z - uz * 0.8, roof: false });
  p.y = ground(p.x, p.z);
  return false;
}
// 土蜘蛛が押した所が、壁か軒裏なら、そこへ登る。壁＝{ cling: { d 壁の向き, x, z, y } }、軒裏＝{ eave: 高さ }。x・z は、その足もと
function face(x, y, z, g) {
  const u = yane.under(x, z);
  if (!wallAt(x, z)) return D.y > 0.08 && u != null && abs(y - u) < 1 && !wallAt(x, z) ? { x, z, y: g, eave: u } : null;
  for (const d of [[Math.sign(D.x), 0], [0, Math.sign(D.z)]].sort((a, b) => D.x * (b[0] - a[0]) + D.z * (b[1] - a[1])))
    for (let r = 0.3; r < 1.7; r += 0.1) {
      const a = x - d[0] * r,
        b = z - d[1] * r;
      if ((!d[0] && !d[1]) || wallAt(a, b) || yane.solid(a, b, y, y + 0.6)) continue;
      const p = { x: a - d[0] * 0.25, z: b - d[1] * 0.25 };
      return wallAt(p.x, p.z) || abs(ground(p.x, p.z) - g) > 2.5 ? null : { ...p, y: ground(p.x, p.z), cling: { d, ...p, y } };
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
  // 地平線より上：その向きの、うんと遠く。都のまわりから出ない所まで（井内さん 2026-12-28）
  let r = 4000;
  for (; r > 400; r -= 50) {
    const p = at(r);
    if (abs(p.x) < 2600 && p.z > -1200 && p.z < 6200) break;
  }
  const p = at(r);
  return { ...p, y: Y(p.x, p.z) };
}
// o.sky＝鞠の童が、屋根より高く飛んで行く。o.bound＝土蜘蛛が、塀と家をまとめて跳び越えて行く。o.road＝道を通って行く（値は行き先の名前）
export function to(p, fast = 0, o = {}) {
  if (busy()) return;
  if (rou.deck() && !p.deck) return rou.leaveFor(() => to(p, fast, o));
  const up = !eye.room && aloft(),
    gear = min(3, max(up ? 2 : 0, typeof fast === 'number' ? fast : fast ? 1 : 0)), // 跳んでいる間に押すと、そこから高速で飛んで行く（井内さん 2026-12-28）
    v = G || soju.driving() ? soju.speed() : 0;
  if (v < 0.5) soju.start(sugata.heading() ?? eye.yaw + Math.PI);
  else if (gear > 1) soju.kick();
  soju.leave();
  stop();
  if (omakase.on()) omakase.stop();
  if (!eye.room) shine(p), yane.warm(p.x, p.z, 1);
  if (up) legs().dash(...dirTo(p), soju.pace(gear));
  G = { cling: p.cling, eave: p.eave, road: o.road, sky: !!o.sky, bound: !!o.bound || (kumo() && !eye.room && hypot(p.x - eye.x, p.z - eye.z) > 60), // 遠くへは、塀や家をまとめて越えて行く
     x: p.x, z: p.z, y: p.y ?? ground(p.x, p.z), roof: !!p.roof, hit: p.hit, gear, v, px: null, yaw: eye.yaw, free: !!eye.room, near: p.near || 0.35, best: 1e9, still: 0 };
  if (p.deck) G.deck = rou.way(rou.deck(), eye, p);
}
const shine = (p) => hashira.show(p.x, p.roof ? p.y + 0.06 : (p.cling?.y ?? p.eave ?? ground(p.x, p.z)), p.z);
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
    if (!eye.room && !rou.deck() && (!p || hypot(p.x - cam.position.x, p.z - cam.position.z) > FAROFF)) p = faraway(e.clientX, e.clientY, p);
    if (!p && !eye.room) hoshi.point(e.clientX, e.clientY, cam), (p = beyond()); // 空を押しても、その向きへ進む。星に当たっていれば、名前も出る
    // 押すたびに一段ずつ速くなり、四回目がいちばん速い。そのあとは、行き先だけが替わる
    if (p) to(p, G ? (G.route ? Math.max(G.gear, omakase.gait()) : G.gear) + 1 : omakase.one() ? omakase.gait() + 1 : performance.now() - last.t < 1500 && hypot(eye.x - last.x, eye.z - last.z) < 3 ? last.gear + 1 : 0);
  });
}
export const info = () => G && { gear: G.gear, v: +G.v.toFixed(1), roof: G.roof, route: !!G.route, via: !!G.via, to: [G.x, G.y, G.z].map((v) => +v.toFixed(1)) };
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
  if (p.roof) return null;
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
// 塔や重層の門：いる層のすぐ上に、次の層の軒がせり出している時の、上がって乗る所。無ければ null
function tier(T, y, d, ux, uz) {
  if (T.y < y + 3) return null;
  const top = (r) => yane.top(eye.x + ux * r, eye.z + uz * r);
  for (let r = 0.3; r < min(d, 5); r += 0.2) {
    const t = top(r);
    if (t == null || t < y - 2.5) return null;
    if (t < y + 2.4) continue;
    for (let q = r + 0.3; q < r + 1.6; q += 0.2) {
      const m = top(q);
      if (m != null && abs(m - t) < 1.2) return { x: eye.x + ux * q, z: eye.z + uz * q, y: m, roof: true };
    }
    return null;
  }
  return null;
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
  if (soju.driving()) return drive(dt);
  if (!G) return;
  if (busy()) return stop();
  dt = min(dt, 0.1);
  if (eye.room) return inRoom(dt);
  if (rou.deck()) return onDeck(dt);
  if (G.at && hypot(eye.x - G.at[0], eye.z - G.at[1]) > 6) return stop(); // 場所のボタンなどで、よそへ移った
  G.at = [eye.x, eye.z];
  if (G.hit && yane.ready(G.hit.x, G.hit.z)) settle(G), shine(G), (G.way = null);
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
  if (flying) {
    if (K === 'mari' && soju.input.s) tobu.loosen(); // 弧で跳んでいる間も、左右で曲がれる
    else return look(G, dt, 1.8);
  }
  if ((K !== 'tin' || G.over) && !G.seen && !G.cling && G.eave == null && hypot(G.x - eye.x, G.z - eye.z) < 60 && yane.ready(G.x, G.z)) (G.seen = true), (G.via = openSide(G));
  const T = G.via || G,
    d = hypot(T.x - eye.x, T.z - eye.z),
    aim = dirTo(T),
    onTop = !up && y - ground(eye.x, eye.z) > 1.2;
  if (K === 'mari' && up) {
    // 飛んでいる間：曲がり方・傾き・速さは soju.js の fly()、体を運ぶのは tobu.js
    tobu.guide(T, G);
    G.still = 0;
    G.best = 1e9;
    return look(T, dt, 1.8);
  }
  // 土蜘蛛：同じ面の屋根は歩き、別の屋根へは、縁まで歩いて一度に跳ぶ（tobiishi.js）
  if (K === 'kumo' && T.roof && !up && (G.noway !== onTop || hypot(eye.x - G.noAt[0], eye.z - G.noAt[1]) > 10) && !/wall|eave/.test(noboru.state()?.m || '') && (G.way || onTop || (d < tobiishi.SPAN && yane.ready(T.x, T.z)))) {
    G.way ||= course(y, T);
    if (onTop && G.part) {
      const p = tier(T, y, d, ...aim);
      if (p && noboru.reel(eye, p)) return void ((G.way = null), (G.still = 0), (G.best = 1e9));
    }
    if (G.way) return follow(dt, y);
    G.noAt = [eye.x, eye.z]; // 10m 動いたら、また考える
    G.noway = onTop; // 跳んで行ける足場が無い。壁か糸で上がり、屋根に乗ったら、もう一度考える
  }
  if (G.cling || G.eave != null) {
    if (noboru.still()) return stop();
    const C = noboru.state();
    if (C?.to || C?.eave != null) return look(G, dt, 1.2);
    if (G.cling && ((!C && d < 0.5) || (C?.m === 'wall' && abs((G.x - eye.x) * G.cling.d[0] + (G.z - eye.z) * G.cling.d[1]) < 1.2 && d < 40)) && noboru.cling(eye, G.cling)) return;
    if (G.eave != null && !C && d < 0.5 && noboru.hang(eye, G.eave)) return;
  }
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
  if (d > 1.5) G.u = aim;
  look(T, dt, 1.8);
  if (G.road && !up && !onTop && d > 8 && (G.tries || 0) < 5) {
    G.tries = (G.tries || 0) + 1;
    G.route = true;
    return omakase.to(eye, { name: G.road, spawn: [G.x, G.z] }, G.gear);
  }
  const grab = /wall|eave/.test(noboru.state()?.m || '');
  // 壁に取りついては落ちるのを繰り返している時：そこからは登れないので、大きな弧で跳び上がる。届かなければ、やめる
  if (grab && !G.held) (G.grabs = d < (G.held0 ?? 1e9) - 1.5 ? 1 : (G.grabs || 0) + 1), (G.held0 = d);
  G.held = grab;
  if (K === 'kumo' && !grab && (G.grabs || 0) > 3) {
    G.grabs = 0;
    const L = !G.leapt && T.roof && d < 36 && T.y - y < 16 && tobiishi.arc(eye, y, T, 0, true);
    G.leapt = true;
    if (L && noboru.jumpTo(eye, T, L)) return;
    return stop();
  }
  eye.rushTo = G.gear > 1 && !grab;
  const go = soju.drive(dt, Math.atan2(aim[0], aim[1]), d, { gear: grab ? 1 : G.gear, end: true, slope: soju.slope(dt, eye, aim[0], aim[1], G.gear > 1), clear: (h, L) => first(sin(h), cos(h), L) == null }),
    { ux, uz } = go;
  G.v = go.v;
  if (go.yaw != null) eye.pose = { yaw: go.yaw };
  if (soju.turning()) (G.best = d), (G.still = 0);
  // 進めているか
  if (d < G.best - 0.25 || grab) (G.best = min(G.best, d)), (G.still = 0);
  else G.still += dt;
  if (G.sky && !up && d > 15 && tobu.lift(eye)) return;
  if (K === 'tin' && !G.over) {
    if (!up) {
      if (G.roof && !(onTop && roofWay(G)) && tobu.jumpTo(eye, G)) return;
      if (onTop && G.still > 0.6 && tobu.jumpTo(eye, G)) return void (G.still = 0);
      G.scan = (G.scan || 0) - dt;
      if (!onTop && G.scan <= 0 && !soju.turning()) {
        G.scan = 0.35;
        if (G.still > 0.5 || first(...aim, d - 0.4) != null) {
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
    if (!up && !onTop && G.scout == null && K === 'mari' && !T.roof && !G.sky) scout();
    if (!up && !onTop && G.scout === 2 && !G.sky && (G.tries || 0) < 3 && (G.still > 0.4 || first(...aim, d - 0.4, 2.3) != null)) {
      // まっすぐは行けないが、くぐって行ける
      G.tries = (G.tries || 0) + 1;
      G.route = true;
      G.still = 0;
      G.best = 1e9;
      eye.rushTo = false;
      return omakase.to(eye, { name: '指した所', spawn: [G.x, G.z], near: true }, G.gear);
    }
    if (!up && !G.low && G.scout !== 1 && !(onTop && T.roof && roofWay(T))) {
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
function course(y, T) {
  const q = tobiishi.course(eye, y, T);
  G.part = !q || !!q.part; // 行き先まで届く道が無い
  return q?.way?.length ? q.way : null;
}
// 鞠の童：門や道を通って行ける所へは、跳び越えずに歩く・走る（井内さん 2026-12-28「門をくぐれるのに、門を越えた」）
// G.scout：1 調べている・2 近い道がある・0 無い
function scout() {
  const me = G,
    d = hypot(G.x - eye.x, G.z - eye.z);
  me.scout = d > 3 && d < 260 ? 1 : 0;
  if (me.scout) omakase.along(eye, G.x, G.z, d * 1.4 + 10).then((s) => (me.scout = s == null ? 0 : 2), () => (me.scout = 0));
}
// 飛び石の道 G.way をたどる：歩く所は屋根に沿って走り、jump の付いた所へは、重い弧で跳ぶ。踏み切る所でも、降りた所でも、止まらない
function follow(dt, y) {
  const W = G.way;
  while (W.length && !W[0].jump && hypot(W[0].x - eye.x, W[0].z - eye.z) < (W[1] ? 0.8 : 0.25)) W.shift();
  const p = W[0];
  if (!p) return G.part && (G.legs = (G.legs || 0) + 1) < 12 ? void (G.way = null) : stop();
  look(p.jump ? p : G, dt, 1.8);
  if (p.jump) {
    const L = tobiishi.arc(eye, y, p, G.v);
    if (L && noboru.jumpTo(eye, p, L)) {
      G.still = 0;
      return void W.shift();
    }
    return replan();
  }
  let left = hypot(p.x - eye.x, p.z - eye.z);
  for (let i = 1; i < W.length; i++) left += hypot(W[i].x - W[i - 1].x, W[i].z - W[i - 1].z);
  const gap = W.findIndex((w) => w.jump),
    need = gap < 1 ? 0 : ((q) => (q > 15 ? 3 : q > 7 ? 2 : 1))(hypot(W[gap].x - W[gap - 1].x, W[gap].z - W[gap - 1].z)); // 広い隙間の前では、助走を速くする（今の版の heianSpiderRunJumpStage）
  const q = dirTo(p),
    go = soju.drive(dt, Math.atan2(q[0], q[1]), left, { gear: max(G.gear, need), end: true, brake: 0.42, clear: () => false }), // 屋根は短いので、着く間際まで速さを落とさない
    v = min(hypot(p.x - eye.x, p.z - eye.z), min(go.v, 3.2 + left * 3) * dt),
    [x, z] = [eye.x, eye.z];
  G.v = go.v;
  eye.rushTo = G.gear > 1;
  // 屋根の上は狭いので、曲がり角ではその場で向きを替え、道からそれない
  eye.keep = true;
  eye.step(eye, q[0] * v, q[1] * v);
  eye.keep = false;
  G.still = hypot(eye.x - x, eye.z - z) < v * 0.3 ? G.still + dt : 0;
  if (G.still > 0.5) return replan();
  G.px = eye.x;
  G.pz = eye.z;
  G.was = aloft();
}
// 道のとおりに進めなかった：いる所から考え直す。二度までで、そのあとは壁を登る
function replan() {
  G.way = null;
  G.still = 0;
  if ((G.redo = (G.redo || 0) + 1) > 2) (G.noway = feet() - ground(eye.x, eye.z) > 1.2), (G.noAt = [eye.x, eye.z]), (G.redo = 0);
}
// 土蜘蛛の手動運転（soju.js の car）。壁に取りついた時と、止まってしばらくした時に終わる
function drive(dt) {
  dt = min(dt, 0.1);
  if (busy() || eye.room || !kumo() || noboru.state()) return soju.leave(), (eye.rushTo = false);
  const q = soju.car(dt);
  if (q.over) return soju.leave(), (eye.rushTo = false);
  eye.rushTo = abs(q.v) > 0.5;
  (eye.step || move)(eye, q.ux * q.v * dt, q.uz * q.v * dt);
  eye.pose = { yaw: q.yaw };
  // 目は、体のうしろへゆっくり回りこむ。見回している間は回さない
  drive.free = abs(eye.yaw - drive.yaw) > 0.002 ? 1.5 : (drive.free || 0) - dt;
  if (!(drive.free > 0) && q.v > 1) eye.yaw += Math.atan2(sin(q.yaw + Math.PI - eye.yaw), cos(q.yaw + Math.PI - eye.yaw)) * min(1, dt * 1.4);
  drive.yaw = eye.yaw;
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
// 門の楼の縁：部屋のまわりを、角を曲がって歩く
function onDeck(dt) {
  if (!G.deck || (G.px != null && hypot(eye.x - G.px, eye.z - G.pz) > 0.03)) return stop();
  while (G.deck.length && hypot(G.deck[0].x - eye.x, G.deck[0].z - eye.z) < 0.3) G.deck.shift();
  const p = G.deck[0];
  if (!p) return stop();
  look(p, dt, 1.8);
  const [ux, uz] = dirTo(p),
    v = min(hypot(p.x - eye.x, p.z - eye.z), (G.gear ? 5.6 : 2.9) * dt),
    [x, z] = [eye.x, eye.z];
  eye.step(eye, ux * v, uz * v);
  G.still = hypot(eye.x - x, eye.z - z) < v * 0.25 ? G.still + dt : 0;
  if (G.still > 0.4) return stop();
  G.px = eye.x;
  G.pz = eye.z;
}
// 部屋の中：柱や道具をよけて歩く（今の版の heianInteriorRoute）。0.4mのますで、行ける所をさがす
const CELL = 0.4;
function indoorWay(r, T) {
  const clear = (x, z, a, b) => {
      const n = Math.ceil(hypot(a - x, b - z) / 0.15) || 1;
      for (let i = 1; i <= n; i++) if (r.hit(x + ((a - x) * i) / n, z + ((b - z) * i) / n)) return false;
      return true;
    },
    [x0, x1, z0, z1] = r.box,
    w = Math.ceil((x1 - x0) / CELL),
    h = Math.ceil((z1 - z0) / CELL);
  if (clear(r.x, r.z, T.x, T.z)) return [T];
  const X = (k) => x0 + ((k % w) + 0.5) * CELL,
    Z = (k) => z0 + (Math.floor(k / w) + 0.5) * CELL,
    from = [];
  for (let k = 0; k < w * h; k++) if (hypot(X(k) - r.x, Z(k) - r.z) < CELL * 1.6 && !r.hit(X(k), Z(k)) && clear(r.x, r.z, X(k), Z(k))) from.push(k);
  const back = new Map(from.map((k) => [k, -1])),
    Q = [...from];
  let end = null; // 指した所に、いちばん近づける所
  for (let i = 0; i < Q.length; i++) {
    const k = Q[i];
    if (end == null || hypot(X(k) - T.x, Z(k) - T.z) < hypot(X(end) - T.x, Z(end) - T.z)) end = k;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = (k % w) + a,
        q = k + a + b * w;
      if (c < 0 || c >= w || q < 0 || q >= w * h || back.has(q) || r.hit(X(q), Z(q))) continue;
      back.set(q, k);
      Q.push(q);
    }
  }
  if (end == null) return [];
  const L = [];
  for (let k = end; k !== -1; k = back.get(k)) L.unshift({ x: X(k), z: Z(k) });
  if (hypot(L.at(-1).x - T.x, L.at(-1).z - T.z) < 1 && clear(L.at(-1).x, L.at(-1).z, T.x, T.z)) L.push(T);
  const out = [];
  let p = r;
  for (let i = 0; i < L.length; ) {
    let j = L.length - 1;
    while (j > i && !clear(p.x, p.z, L[j].x, L[j].z)) j--;
    out.push((p = L[j]));
    i = j + 1;
  }
  return out;
}
function inRoom(dt) {
  const r = eye.room;
  if (G.px != null && hypot(r.x - G.px, r.z - G.pz) > 0.03) return stop();
  G.path ||= indoorWay(r, { x: G.x, z: G.z });
  while (G.path.length && hypot(G.path[0].x - r.x, G.path[0].z - r.z) < (G.path[1] ? 0.12 : 0.2)) G.path.shift();
  const p = G.path[0];
  if (!p) return stop();
  look(p, dt, 1.8);
  const d = hypot(p.x - r.x, p.z - r.z),
    v = min(d, (G.gear ? 5.6 : 2.9) * dt),
    [x, z] = [r.x, r.z];
  r.move(((p.x - x) / d) * v, ((p.z - z) / d) * v);
  G.still = hypot(r.x - x, r.z - z) < v * 0.25 ? G.still + dt : 0;
  if (G.still > 0.4) return stop();
  G.px = r.x;
  G.pz = r.z;
}
