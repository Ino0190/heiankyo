import { sin, cos, abs, min, max, floor, hypot, clamp } from '../core/core.js';
import * as talk from '../story/talk.js';
import { wallAt } from '../world/solid.js';
import * as quest from '../story/quest.js';
import * as clock from '../environment/clock.js';
import * as bus from '../core/bus.js';
/* 火長の夜回り：日が暮れると、火長と衛士2人が松明を持って大路を回る。ときどき怪しい者を見つけて追い、問いただす
   道筋6つ・速さ・間合い・出てくる間隔・台詞は、今の版の HEIAN_PATROL のまま（0.1m単位を m に直した）。姿は検非違使の随兵の部品を借りる
   一行を描く・松明・話しかける・人に道を譲るのは street.js。ここは、どこを歩くかだけを決める */
const P = { speed: 1.1, ahead: 90, gone: 170, wait: [45, 120], first: [[3, 15], [60, 150]], chance: 0.65, near: 220, side: 4.5, restLap: 5, restEnd: 8, chase: 0.35, chaseAfter: [8, 30], chaseNear: 70 },
  X = { ahead: 15, lat: 7, run: 2.2, chase: 4, catch: 2.6, give: 11 },
  SAY = {
    arrive: 'よし、今日も異常なしだ',
    spot: ['待て！そこの者', 'そこの者、止まれ！', '怪しい奴、待てい！'],
    lost: '…逃げられたか。足の速い奴め',
    ask: [
      ['こんな夜更けに、何をしておる', 'へ、へえ…母が熱を出しまして、薬をもらいに…', '…まことか。夜道は物騒だ。早う帰れ'],
      ['名を名乗れ。どこの家の者か', '右京の…あ、いえ、西の市の者で…', '顔を覚えたぞ。二度と夜にうろつくな'],
      ['その包みは何だ。見せてみよ', 'ただの干し魚で…盗んだものではありませぬ', '…ふむ。行け。次は昼に運べ'],
    ],
  };
const route = (loop, ...p) => {
  if (loop) p.push(p[0]);
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  return { loop, p, s, L: s.at(-1) };
};
// 左京北・右京北・朱雀大路・東京極・左京南・右京南
const ROUTES = [
  route(true, [581.8, 143.1], [1678.6, 143.1], [1678.6, 1259.9], [581.8, 1259.9]),
  route(true, [-581.8, 143.1], [-581.8, 1259.9], [-1678.6, 1259.9], [-1678.6, 143.1]),
  route(false, [0, 770], [0, 2348.3], [0, 4490]),
  route(false, [581.8, -142.2], [2224, -142.2], [2224, 2348.3]),
  route(true, [581.8, 1804.1], [2224, 1804.1], [2224, 3436.6], [581.8, 3436.6]),
  route(true, [-581.8, 1804.1], [-581.8, 3436.6], [-1678.6, 3436.6], [-1678.6, 1804.1]),
];
// 大路の軸。決まった道筋が近くに無い時は、そばの大路を行く
const AX = [-2224, -1678.6, -1133.2, -581.8, 0, 581.8, 1133.2, 1678.6, 2224],
  AZ = [-427.4, -142.2, 143.1, 429.7, 715.8, 1259.9, 1804.1, 2348.3, 2892.4, 3436.6, 3980.8];
const rnd = ([a, b]) => a + Math.random() * (b - a),
  pick = (a) => a[floor(Math.random() * a.length)];
function at(R, s) {
  s = R.loop ? ((s % R.L) + R.L) % R.L : clamp(s, 0, R.L);
  let i = 1;
  while (i < R.s.length - 1 && R.s[i] < s) i++;
  const [a, b] = R.p[i - 1],
    [c, d] = R.p[i],
    l = R.s[i] - R.s[i - 1] || 1,
    u = (s - R.s[i - 1]) / l;
  return { x: a + (c - a) * u, z: b + (d - b) * u, dx: (c - a) / l, dz: (d - b) / l };
}
function project(R, x, z) {
  let best = { d: 1e9 };
  for (let i = 1; i < R.p.length; i++) {
    const [a, b] = R.p[i - 1],
      [c, d] = R.p[i],
      l = R.s[i] - R.s[i - 1] || 1,
      ux = (c - a) / l,
      uz = (d - b) / l,
      t = clamp((x - a) * ux + (z - b) * uz, 0, l),
      q = hypot(x - a - ux * t, z - b - uz * t);
    if (q < best.d) best = { d: q, s: R.s[i - 1] + t, ux, uz };
  }
  return best;
}
// members は、今の版の並び（0.1m・前が -z）。火長が先頭、衛士2人が2.2mうしろ
const men = [['随兵', 0, 0], ['随兵', -7, 22, { ph: 1.3 }], ['随兵', 7, 22, { ph: 2.6 }]],
  shady = [['人夫帽茶', 0, 0]];
export const TROUPES = [0, 1].flatMap((i) => {
  const sus = { name: '怪しい者', night: true, hours: [0, 24], v: 1, x: 0, z: 0, m: shady, who: ['怪しい者'], move: (t) => !!t.on },
    G = { name: '火長の夜回り', night: true, hours: [0, 24], v: 1, x: 0, z: 0, m: men, who: ['火長', '衛士', '衛士'], torches: [[0, 0], [0.7, -2.2]], i, sus, wait: null, move: patrol };
  return [G, sus];
});
// 頼みごとの見回り（今の版の L.town の patrol）：火長と衛士1人の後ろを、三人目としてついて歩く。曲がり角ごとに立ち止まり、
// 話が進む（go の条件が満ちる）と次の角へ向かう。離れると立ち止まって呼ぶ。火長はこの間、いつもの夜回りには出ない
const ORDER = { name: '頼みごとの見回り', night: true, hours: [0, 24], v: 1, x: 0, z: 0, m: [['随兵', 0, 0, { id: 'kacho_takamori' }], ['随兵', -7, 22, { ph: 1.3 }]], who: ['火長', '衛士'], torches: [[0, 0], [0.7, -2.2]], move: follow };
TROUPES.push(ORDER);
let jobs = [];
export const load = (L) => (jobs = (L.town || []).filter((e) => e.patrol));
const inHours = (r, h) => !r || (r[0] <= r[1] ? h >= r[0] && h < r[1] : h >= r[0] || h < r[1]);
function follow(G, dt, eye, dark, turn) {
  dt = min(dt, 0.1);
  const h = clock.now().hour,
    ok = (c) => !c || quest.cond(c, { hour: h }) === true,
    e = jobs.find((q) => ok(q.showIf) && inHours(q.hours, h) && (G.job === q || ok(q.spawnIf))),
    end = () => {
      if (G.job) bus.emit('scene.free', { who: G.job.patrol.lead });
      G.job = G.R = null;
      return false;
    };
  if (!e || eye.fly || eye.room) return end();
  const Q = e.patrol,
    first = G.job !== e;
  if (first) {
    if (G.job) end();
    G.job = e;
    G.way = null;
    G.R = route(false, ...Q.pts.map(([x, z]) => [x / 10, z / 10]));
    bus.emit('scene.take', { who: Q.lead });
  }
  const { R } = G,
    stops = Q.stops || [],
    left = stops.findIndex((q) => !ok(q.go)),
    k = left < 0 ? stops.length : left,
    to = k < stops.length ? R.s[min(stops[k].at, R.s.length - 1)] : R.L;
  if (first) Object.assign(G, { s: k ? R.s[min(stops[k - 1].at, R.s.length - 1)] : R.s[stops[0]?.at || 0], at: k - 1, line: 0, wait: 0, call: 0 });
  const p = at(R, G.s),
    d = hypot(p.x - eye.x, p.z - eye.z);
  if (k >= stops.length && d > (Q.leave || 1500) / 10) return end();
  if (G.s >= to - 0.1 && k < stops.length && G.at < k && d < (Q.hear || 450) / 10) (G.at = k), (G.line = 0), (G.wait = 0);
  if (G.at === k && k < stops.length && (G.wait -= dt) <= 0 && stops[k].say?.[G.line]) {
    const [who, t] = stops[k].say[G.line++];
    say(G, who, t);
    G.wait = 2.8;
  }
  let v = 0;
  if (G.s < to - 0.1 && !G.hold) {
    if (d > (Q.near || 600) / 10) {
      if ((G.call -= dt) <= 0 && d < 250) say(G, 0, Q.lost), (G.call = 20);
    } else v = Q.speed ? Q.speed / 10 : P.speed;
  }
  G.s = min(to, G.s + v * dt);
  G.go += v * dt * 5.5;
  const q = at(R, G.s);
  (G.x = q.x), (G.z = q.z);
  turn(G, G.hold || (v === 0 && d < 12) ? Math.atan2(eye.x - q.x, eye.z - q.z) : Math.atan2(q.dx, q.dz), dt);
  return true;
}
const say = (t, k, text) => t.folk?.[k] && talk.bubble(t.folk[k], text);
// 出発。こちらの向きの先90m から、向かってくる
function place(G, eye) {
  const fx = -sin(eye.yaw),
    fz = -cos(eye.yaw),
    used = TROUPES.filter((t) => t.R).map((t) => t.R);
  let R = null,
    q = null;
  for (const r of ROUTES) {
    if (used.includes(r)) continue;
    const p = project(r, eye.x, eye.z);
    if (p.d < P.near && (!q || p.d < q.d)) (R = r), (q = p);
  }
  if (R) {
    G.sd = R.loop && q.ux * fx + q.uz * fz > 0 ? -1 : 1;
    G.s = q.s - G.sd * P.ahead;
    if (!R.loop) G.s = max(0, G.s);
  } else {
    const ns = G.i === 0,
      c = (ns ? AX : AZ).slice().sort((a, b) => abs(a - (ns ? eye.x : eye.z)) - abs(b - (ns ? eye.x : eye.z)))[0],
      a = ns ? eye.z : eye.x,
      f = (ns ? fz : fx) >= 0 ? 1 : -1,
      lim = (v) => clamp(v, ns ? 740 : -2200, ns ? 4480 : 2200),
      a0 = lim(a + f * P.ahead),
      a1 = lim(a - f * P.ahead);
    if (abs(c - (ns ? eye.x : eye.z)) > 120 || abs(a1 - a0) < 20) return false;
    R = route(false, ...(ns ? [[c, a0], [c, a1]] : [[a0, c], [a1, c]]));
    G.s = 0;
    G.sd = 1;
  }
  Object.assign(G, { R, side: (Math.random() < 0.5 ? -1 : 1) * P.side, rest: 0, done: false, ev: null, walked: 0, chaseAt: Math.random() < P.chase ? rnd(P.chaseAfter) : Infinity, y: null, face: null });
  return true;
}
const gone = (G) => ((G.R = null), (G.sus.on = false), (G.ev = null), (G.wait = rnd(P.wait)));
// 一行の動き。描くかどうかを返す
function patrol(G, dt, eye, dark, turn) {
  dt = min(dt, 0.1);
  if (!dark || !eye.walk) return G.R && gone(G), (G.wait = null), false;
  G.wait ??= rnd(P.first[G.i]);
  if (!G.R) {
    if ((G.wait -= dt) > 0) return false;
    if (Math.random() > P.chance) return (G.wait = rnd(P.wait) / 2), false;
    if (!place(G, eye)) return (G.wait = 5), false;
  }
  const { R } = G;
  let v = 0;
  if (G.hold) v = 0;
  else if (G.ev) v = chase(G, dt);
  else if (G.rest > 0) {
    G.rest -= dt;
    if (G.rest <= 0 && G.done) return gone(G), false;
  } else v = P.speed;
  const s0 = G.s;
  G.s += G.sd * v * dt;
  G.walked += v * dt;
  G.go += v * dt * 5.5;
  if (!R.loop && G.s >= R.L) {
    G.s = R.L;
    if (!G.done) (G.done = true), (G.rest = P.restEnd), (G.ev = null), (G.sus.on = false), say(G, 0, SAY.arrive);
  } else if (R.loop && !G.ev && floor(s0 / R.L) !== floor(G.s / R.L)) (G.rest = P.restLap), say(G, 0, SAY.arrive);
  const A = at(R, G.s - G.sd * 0.8),
    B = at(R, G.s + G.sd * 0.8),
    q = at(R, G.s),
    l = hypot(B.x - A.x, B.z - A.z) || 1,
    dx = (B.x - A.x) / l || q.dx * G.sd,
    dz = (B.z - A.z) / l || q.dz * G.sd;
  G.x = q.x - dz * G.side;
  G.z = q.z + dx * G.side;
  const d = hypot(G.x - eye.x, G.z - eye.z);
  if (d > P.gone && !G.ev) return gone(G), false;
  if (!G.ev && G.rest <= 0 && !G.done && G.walked > G.chaseAt && d < P.chaseNear) {
    G.ev = { ph: 'spot', t: 0, s: G.s + G.sd * X.ahead, lat: G.side + Math.sign(G.side) * X.lat, q: pick(SAY.ask), said: 0 };
    G.chaseAt = Infinity;
    Object.assign(G.sus, { on: true, y: null, face: null });
    say(G, 0, pick(SAY.spot));
  }
  const look = G.ev && (G.ev.ph === 'spot' || G.ev.ph === 'ask');
  turn(G, look ? Math.atan2(G.sus.x - G.x, G.sus.z - G.z) : Math.atan2(dx, dz), dt);
  return true;
}
function chase(G, dt) {
  const E = G.ev,
    { R, sus } = G;
  let v = 0;
  E.t += dt;
  if (E.ph === 'spot') E.t > 1.6 && ((E.ph = 'run'), (E.t = 0));
  else if (E.ph === 'run') {
    v = X.chase;
    E.s += G.sd * X.run * dt;
    E.lat += (G.side - E.lat) * min(1, dt * 0.6);
    if (!R.loop) E.s = min(E.s, R.L);
    if ((E.s - G.s) * G.sd < X.catch) (E.ph = 'ask'), (E.t = 0);
    else if (E.t > X.give) (E.ph = 'leave'), (E.t = 0), (E.lost = true), say(G, 0, SAY.lost);
  } else if (E.ph === 'ask') {
    while (E.said < 3 && E.t >= [0, 2.8, 5.6][E.said]) say(E.said === 1 ? sus : G, 0, E.q[E.said]), E.said++;
    if (E.t > 8.8) (E.ph = 'leave'), (E.t = 0);
  } else {
    v = P.speed;
    E.lat += Math.sign(E.lat || 1) * (E.lost ? 4 : 1.6) * dt;
    if (E.lost) E.s += G.sd * X.run * dt;
    if (E.t > (E.lost ? 3 : 5)) return (sus.on = false), (G.ev = null), v;
  }
  const q = at(R, E.s),
    nx = -q.dz * G.sd,
    nz = q.dx * G.sd,
    x = q.x + nx * E.lat,
    z = q.z + nz * E.lat,
    run = E.ph === 'run' || E.ph === 'leave',
    k = Math.sign(E.lat || 1);
  if (!wallAt(x, z)) (sus.x = x), (sus.z = z);
  else if (E.ph === 'leave') return (sus.on = false), (G.ev = null), v; // 塀まで来たら、路地へ消える
  sus.yaw = run ? (E.ph === 'leave' && !E.lost ? Math.atan2(nx * k, nz * k) : Math.atan2(q.dx * G.sd, q.dz * G.sd)) : Math.atan2(G.x - x, G.z - z);
  if (run) sus.go += X.run * dt * 5.5;
  return v;
}
// 検査用
export const call = (eye, ev) => {
  const G = TROUPES[0];
  gone(G);
  G.wait = 0;
  const ok = place(G, eye);
  if (ev) G.chaseAt = 0;
  return ok;
};
export const leading = (id) => (ORDER.job?.patrol.lead === id ? { x: ORDER.x, z: ORDER.z } : null); // 見回りの先頭に立っている人の居場所
export const order = () => ({ on: !!ORDER.job, s: ORDER.s, at: ORDER.at, x: ORDER.x, z: ORDER.z, seen: ORDER.seen, line: ORDER.line });
export const info = () => TROUPES.filter((t) => t.sus).map((t) => ({ R: t.R && ROUTES.indexOf(t.R), s: t.R && +t.s.toFixed(1), x: +t.x.toFixed(1), z: +t.z.toFixed(1), ev: t.ev?.ph, wait: t.wait && +t.wait.toFixed(1), sus: t.sus.on && [+t.sus.x.toFixed(1), +t.sus.z.toFixed(1)] }));
