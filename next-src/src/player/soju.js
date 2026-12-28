import { sin, cos, min, max, abs, hypot, PI, lerp, clamp } from '../core/core.js';
import * as bus from '../core/bus.js';
import { kind } from '../core/yobina.js';
import { Y } from '../world/terrain.js';
/* 操縦：速い動きの手ざわりを、三体とも、ここ一か所で決める。今の版の HEIAN_WALK_DRIVE・HEIAN_WALK_SPIDER・HEIAN_WALK_MARU の式と数のまま（長さは m に直した）
     drive() ＝目的地へ走る：左右のキーでは目的地を捨てずに曲がり、離すと戻る。土蜘蛛は、急に曲がるとドリフト、真うしろへは一回りして向き直る
     fly()   ＝目的地へ飛ぶ：鞠の童。小さく弧を描いて曲がり、離すと、傾いて戻るか、ひねりながら回って戻る
     car()   ＝土蜘蛛の手動運転：走っている間に前後のキーで入る。前＝加速、うしろ＝減速と後退、左右＝ハンドル
   ここは向きと速さだけを決める。壁や屋根は yubi.js・omakase.js・tobu.js が見る */
// 押すたびの速さ（m/秒）：歩く・スキップ・浮いて走る（六輪）・全速。今の版の HEIAN_ROBOT_TUNE（walk 2 × run 2.6 × hover 5.4 と、体ごとの speed）
export const PACE = { tin: [2.6, 6.8, 14, 25.3], mari: [2, 5.2, 10.8, 19.4], kumo: [3.2, 8.3, 14.4, 25.6] };
export const pace = (gear) => (PACE[kind()] || PACE.tin)[clamp(gear, 0, 3)];
export const input = { f: 0, s: 0, stick: false }; // いま押している向き：f＝前後、s＝左右（右が正）
const RAD = PI / 180,
  ASSIST = 34 * RAD, // キーを離したあと、これ以上は一度に切らない
  wrap = (a) => Math.atan2(sin(a), cos(a)),
  mix = (a, b, k) => wrap(a + wrap(b - a) * k),
  ease = (q) => q * q * (3 - 2 * q),
  inOut = (q) => (q < 0.5 ? 2 * q * q : 1 - 2 * (1 - q) * (1 - q));
const fresh = () => ({ h: 0, v: 0, on: 0, back: false, spin: null, drift: null, skid: null, surge: 0, slow: 0 });
let S = fresh();
// 走り始める。h＝いまの向き
export function start(h, v = 0) {
  S = { ...fresh(), h, v };
}
export const speed = () => S.v;
export const turning = () => !!(S.on || S.back || S.spin || S.drift); // 目的地へまっすぐ向かっていない間
export const heading = () => S.h;
export const coast = (dt) => (S.v *= Math.exp(-dt * 0.9)); // 行き先を決めている間、勢いだけで進む
// もう一度押して加速した時の、ひと伸び
export const kick = () => kind() !== 'kumo' && S.v > pace(2) * 0.6 && (S.surge = 1);
// 目的地の向き want・残りの道のり left（曲がり角の先も数える）から、進む向きと速さを決める
// o＝{ gear, clear(向き, 長さ)→まっすぐ進めるか, slope 坂での速さの倍率, end これが最後の曲がり角か }。返す { ux, uz, v, yaw 体の向き, turned いま切り終えた }
export function drive(dt, want, left, o) {
  const kumo = kind() === 'kumo',
    fast = o.gear > 1,
    base = pace(0);
  let turned = false;
  S.surge = S.surge > 0.01 ? S.surge * Math.exp(-dt * 1.4) : 0;
  S.slow += ((input.f < 0 && fast ? 1 : 0) - S.slow) * min(1, dt * 3);
  // ── 速さ ──
  const full = pace(o.gear) * (1 + 0.35 * S.surge) * (o.slope ?? 1);
  let v = full;
  if (kumo && fast) v = max(base, full * min(1, left / ((o.gear > 2 ? 19.2 : 10.8) * (o.brake || 1))));
  else if (fast) {
    // 着く手前で、足を突っぱって止まる
    if (!S.skid && o.end && left <= full * 0.4) (S.skid = { d: left, v: max(S.v, base) }), S.v > pace(2) * 0.6 && bus.emit('brake', { v: S.v, t: clamp((2 * left) / S.v, 0.35, 1.6) });
    else if (S.skid && left > S.skid.d + 1) S.skid = null; // 途中で行き先が替わった
    if (S.skid) v = max(base * 0.45, S.skid.v * Math.sqrt(max(0, left) / S.skid.d));
  } else v = min(full, 0.8 + left * 2.2);
  v *= 1 - 0.6 * S.slow;
  S.v = v < S.v && (S.skid || (kumo && fast)) ? v : S.v + (v - S.v) * min(1, dt * 4);
  // ── 向き ──
  let yaw = null;
  const dv = wrap(want - S.h);
  if (!fast) {
    Object.assign(S, { on: 0, back: false, spin: null, drift: null, h: want });
  } else {
    let aim = want;
    if (input.s) {
      S.on = -Math.sign(input.s);
      S.back = false;
      S.spin = S.drift = null;
      aim = S.h - input.s * ASSIST;
    } else if (S.on) {
      const side = S.on;
      S.on = 0;
      S.back = true;
      turned = true;
      if (kumo && abs(dv) >= PI / 2 && S.v > base * 3.5) whirl(dv, side, o); // 大きくそれていたら、回って向き直る
    }
    if (S.back) {
      if (abs(dv) < (kumo ? ASSIST / 2 : 0.05)) S.back = false;
      else aim = S.h + clamp(dv, -ASSIST, ASSIST);
    }
    const err = wrap(aim - S.h);
    if (kumo && !S.spin && !S.drift && !input.s && S.v > base * 3.5 && abs(err) > 1.05 && o.clear(S.h, S.v * 0.8)) S.drift = { t: 0, dur: clamp(0.6 + abs(err) * 0.12, 0.6, 1), from: S.h, v: S.v };
    if (S.spin) yaw = spin(dt, want);
    else if (S.drift) yaw = drift(dt, want);
    else if ((kumo && left > 2.5) || input.s || S.back) {
      // 速いほど、ゆっくり大きく曲がる
      const pivot = abs(err) > 1.05,
        k = clamp((S.v - base) / (base * 7), 0, 1),
        rate = pivot ? 3 : max(lerp(2.4, 0.78, k) * (left < 10 ? 1.8 : 1), input.s ? 1.22 : 0);
      if (pivot) S.v = min(S.v, max(base * 0.35, S.v * (1 - dt * 4)));
      S.h = wrap(S.h + clamp(err, -rate * dt, rate * dt));
    } else S.h = mix(S.h, want, min(1, dt * 12)); // 鉄の童・鞠の童は、足もとの風で、すぐに向きを替える
  }
  return { ux: sin(S.h), uz: cos(S.h), v: S.v, yaw, turned };
}
// 一回りして向き直る（今の版の _spin）
function whirl(dv, side, o) {
  if (abs(dv) > 2.97 && Math.sign(dv) !== side) dv = side * (PI * 2 - abs(dv));
  const more = abs(dv) >= 135 * RAD ? Math.sign(dv) * PI * 2 : 0,
    all = dv + more,
    dur = clamp(0.6 + abs(all) * 0.1, 0.8, 1.4);
  if (o.clear(S.h, S.v * dur * 0.45)) S.spin = { t: 0, dur, from: S.h, all, v: S.v };
}
function spin(dt, want) {
  const q = S.spin;
  q.t += dt;
  if (q.t < q.dur) {
    const u = q.t / q.dur;
    S.h = mix(q.from, want, ease(max(0, (u - 0.3) / 0.7)));
    S.v = min(S.v, q.v * (1 - 0.7 * min(1, u * 1.5)));
    q.cap = S.v;
    return q.from + q.all * inOut(u);
  }
  const k = min(1, (q.t - q.dur) / 0.8); // 立ち直って、また速くなる
  S.v = min(S.v, q.v * (0.3 + 0.7 * k));
  S.h = mix(S.h, want, min(1, dt * 6));
  if (k >= 1) S.spin = null;
  return null;
}
// 進む向きより先に、体が内がわを向く（今の版の _drift）
function drift(dt, want) {
  const q = S.drift,
    u = min(1, (q.t += dt) / q.dur),
    e = ease(u);
  S.h = mix(q.from, want, e);
  S.v = min(S.v, q.v * (0.5 + 0.5 * e));
  if (u >= 1) S.drift = null;
  return mix(q.from, want, min(1, u * 2));
}
// 上り坂では遅く、下り坂では少し速く（今の版の slopeAt）。浮いて走る間は、その4割だけ効く
let grade = 1;
export function slope(dt, eye, ux, uz, fast) {
  const g = (Y(eye.x + ux * 3, eye.z + uz * 3) - Y(eye.x, eye.z)) / 3,
    w = g > 0 ? max(0.55, 1 - g * 3) : min(1.25, 1 - g * 1.5);
  return (grade += (1 + (w - 1) * (fast ? 0.4 : 1) - grade) * min(1, dt * 3));
}
export const sliding = () => (S.drift ? sin((PI * S.drift.t) / S.drift.dur) : S.spin && S.spin.t < S.spin.dur ? 1 : 0); // すべっている強さ（砂埃）

// ── 土蜘蛛の手動運転 ──
let C = null; // { h, v, idle }
export const driving = () => !!C;
export const ride = () => (C = { h: S.h, v: max(pace(0), S.v), idle: 0 });
export const leave = () => (C = null);
export function car(dt) {
  const { f, s, stick } = input,
    top = pace(3),
    a = abs(C.v);
  if (f > 0) C.v = C.v < 0 ? min(0, C.v + 36 * dt) : min(top * max(0.3, f), max(C.v, 0) + 22 * dt);
  else if (f < 0) C.v = C.v > 0 ? max(0, C.v - 42 * dt) : max(-5, C.v - 14 * dt);
  else if (stick || C.v < 0) C.v = Math.sign(C.v) * max(0, a - 7 * dt); // 棒から指を離したら、ゆっくり止まる
  if (s && a > 0.05) C.h = wrap(C.h - s * lerp(2.4, 0.78, clamp(a / top, 0, 1)) * dt * (C.v >= 0 ? 1 : -1));
  C.idle = abs(C.v) < 0.05 && !f ? C.idle + dt : 0;
  S.h = C.h;
  S.v = abs(C.v);
  return { ux: sin(C.h), uz: cos(C.h), v: C.v, yaw: C.h, over: C.idle > 0.35 };
}

// ── 鞠の童の空の動き ── F＝飛んでいる間の覚え。T＝目的地 { x, z }、o＝{ gear, from 飛び立った時の速さ, top 決まった速さ }
const TURN = 3, // 曲がる半径(m)
  G0 = 9.8,
  puffs = (b) => (b ? 1.2 : 1) * (1 + 0.5 * min(b, 2) + 0.1 * max(0, b - 2)); // 遠いほど、息を重ねて速くなる
export const wing = (h, v = 0) => ({ h, last: h, side: 0, roll: null, bank: 0, puff: 0, slow: 0, v });
export function fly(F, dt, eye, T, o) {
  const dx = T.x - eye.x,
    dz = T.z - eye.z,
    d = hypot(dx, dz),
    want = d > 0.05 ? Math.atan2(dx, dz) : F.h,
    s = input.s,
    far = s ? 0 : d > 90 ? 7 : d > 40 ? 4 : d > 16 ? 2 : 0;
  F.puff = far > F.puff ? min(far, F.puff + dt * 5) : max(far, F.puff - dt * 3);
  F.slow += ((input.f < 0 ? 1 : 0) - F.slow) * min(1, dt * 3);
  let v = max(PACE.mari[0] * 1.4 * puffs(F.puff), o.from || 0, o.gear > 1 ? PACE.mari[o.gear] : 0, o.top || 0) * (1 - 0.65 * F.slow);
  if (!s) v = min(v, 0.7 + Math.sqrt(16 * d)); // 着く所で止まれるように
  F.v += (v - F.v) * min(1, dt * (v < F.v ? 6 : 2.4));
  if (s) {
    // 左右を押している間は、目的地を覚えたまま、そちらへ曲がる
    F.h -= s * 70 * RAD * dt;
    F.side = -Math.sign(s);
    F.roll = null;
  } else {
    if (F.side) {
      let dv = wrap(want - F.h);
      if (abs(dv) > 0.14) {
        const wide = abs(dv) >= PI / 2; // うしろ向きになっていたら、体をひねって一回転しながら戻る
        if (wide && abs(dv) > 2.97 && Math.sign(dv) !== F.side) dv = F.side * (PI * 2 - abs(dv));
        F.roll = { t: 0, from: F.h, dv, wide, dur: wide ? clamp(0.7 + abs(dv) * 0.2, 0.9, 1.3) : clamp(0.35 + abs(dv) * 0.4, 0.45, 0.9) };
      }
      F.side = 0;
    }
    if (F.roll) {
      const r = F.roll,
        q = min(1, (r.t += dt) / r.dur);
      F.h = r.from + (r.dv + wrap(want - (r.from + r.dv))) * inOut(q);
      if (q >= 1) (F.roll = null), (F.h = wrap(F.h));
    } else if (d > 0.3) {
      const most = max(1.6, F.v / TURN) * dt;
      F.h = wrap(F.h + clamp(wrap(want - F.h), -most, most));
    }
  }
  const twist = F.roll?.wide ? -Math.sign(F.roll.dv) * PI * 2 * inOut(F.roll.t / F.roll.dur) : 0;
  F.bank += (lean(wrap(F.h - F.last) / max(dt, 0.001), F.roll?.wide ? 0 : F.v) - F.bank) * (1 - Math.exp(-dt * 6));
  F.last = F.h;
  // 横を向いている間は、着く所のまわりを回り続けないように、進みをゆるめる
  const off = s ? 0 : abs(wrap(want - F.h)),
    k = off > 0.6 && d < F.v * 0.8 ? 0.5 : 1;
  return { ux: sin(F.h), uz: cos(F.h), v: s ? F.v : min(F.v * k, d / max(dt, 0.001)), d, yaw: F.h, roll: F.bank + twist, twist: !!twist };
}
// 曲がる速さに見合う、体の傾き（内がわへ）
export const lean = (turn, v) => clamp(-Math.atan((turn * v) / G0) * 0.6, -0.44, 0.44);
export const info = () => ({ h: +S.h.toFixed(2), v: +S.v.toFixed(1), on: S.on, back: S.back, spin: !!S.spin, drift: !!S.drift, skid: !!S.skid, car: C && +C.v.toFixed(1) });
