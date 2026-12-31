import { floor, hypot, cos, sin, PI } from '../core/core.js';
/* 人の「いま」を、時刻から計算する。覚えておく状態は無い。だから遠くの人は何も計算せず、近づいたときに聞けばよい
   名前のある人は data/people.json（tools/bake_people.py）。予定・立つ場所・道は全部そこに焼いてある
   描画に触らない。ここは「どこで何をしているか」だけを答える */
const inside = (d, h) => (d[0] < d[1] ? h >= d[0] && h < d[1] : h >= d[0] || h < d[1]),
  // 段＝[始まり, 終わり, 場所の番号, していること, 地点の印, 家に入る(1), 条件]。時刻が入る段のうち、条件の合う最初の段を使う
  step = (p, h, on) => p.plan.find((d) => inside(d, h) && (!d[6] || on(d[6])));
export function whereAt(p, hour, on, world) {
  // on(条件)→真偽。east=東市の日、west=西市の日、rain、cloudy、fullMoon、serial:…
  const h = ((hour % 24) + 24) % 24,
    now = step(p, h, on);
  if (!now) return null;
  const to = shifts(p, now[4], on),
    rest = (s, hidden) => ({ x: p.spots[s][0] * (to ? -1 : 1), z: p.spots[s][1], yaw: null, walking: false, hidden, doing: now[3], place: to ? other[now[4]] : now[4] });
  // 次の段の始まり。そこへ着くように、道のりのぶん早く出る
  let end = now[1];
  for (const d of p.plan)
    if (d !== now && (!d[6] || on(d[6])))
      for (const t of [d[0], d[1]]) if (inside(now, t) && left(h, t) > 0 && left(h, t) < left(h, end) && step(p, t, on) !== now) end = t;
  const next = step(p, end % 24, on),
    way = next && next[2] !== now[2] ? p.ways[now[2] + '>' + next[2]] : undefined;
  if (way !== undefined) {
    const r = world.routes[way],
      wait = left(h, end) || 24,
      hours = Math.min(length(r) / (world.speed * world.hourSeconds), left(now[0], end) || 24); // 間に合わない道のりは、急ぎ足（主人の車の供など）
    if (wait < hours) {
      const a = along(r, length(r) * (1 - wait / hours));
      return { ...a, walking: true, hidden: false, doing: next[3], place: next[4] };
    }
  }
  return rest(now[2], !!now[5]);
}
// 市の日に合わせて、開いている方の市へ移る売り手（今の版の marketFollow）。東西の市は朱雀大路をはさんで左右に同じ作りなので、同じ店の位置の反対側へ
export const follow = new Set();
const other = { eastMarket: 'westMarket', westMarket: 'eastMarket' };
const shifts = (p, place, on) => other[place] && follow.has(p.id) && p.spots.length < 2 && on(place === 'eastMarket' ? 'west' : 'east') === true;
const left = (h, t) => (((t - h) % 24) + 24) % 24,
  memo = new WeakMap(),
  length = (r) => {
    if (!memo.has(r))
      memo.set(
        r,
        r.reduce((s, q, i) => (i ? s + hypot(q[0] - r[i - 1][0], q[1] - r[i - 1][1]) : 0), 0),
      );
    return memo.get(r);
  };
function along(r, s) {
  for (let i = 1; i < r.length; i++) {
    const [a, b] = r[i - 1],
      [c, d] = r[i],
      l = hypot(c - a, d - b);
    if (s <= l || i === r.length - 1) {
      const k = l ? Math.min(1, s / l) : 0;
      return { x: a + (c - a) * k, z: b + (d - b) * k, yaw: Math.atan2(c - a, d - b) };
    }
    s -= l;
  }
}
/* 名前のない通行人の「いま」。描画は頂点シェーダー（materials.js の 人）がしていて、これは同じ式の JavaScript 版。
   吹き出しを出す・よける・驚く、のときに位置を知るために使う。片方を直したら、もう片方も直す
   o={x,z,r,s,walk:[速さ,まっすぐの長さ,ずれ,曲がる半径]}（life.js の add() と同じ形）、t=U.uT.value */
export function walkAt(o, t) {
  const [v, L, late, R] = o.walk,
    turn = PI * R,
    per = 2 * (L + turn),
    d = v * (t + late * 400),
    q = d - floor(d / per) * per;
  let x, z, h;
  if (q < L) [x, z, h] = [R, q - L / 2, 0];
  else if (q < L + turn) {
    const a = (q - L) / R;
    [x, z, h] = [R * cos(a), L / 2 + R * sin(a), -a];
  } else if (q < 2 * L + turn) [x, z, h] = [-R, L / 2 - (q - L - turn), -PI];
  else {
    const a = (q - 2 * L - turn) / R;
    [x, z, h] = [-R * cos(a), -L / 2 - R * sin(a), -PI - a];
  }
  const c = cos(o.r) * o.s,
    s = sin(o.r) * o.s;
  return { x: o.x + c * x + s * z, z: o.z - s * x + c * z, yaw: o.r + h };
}
