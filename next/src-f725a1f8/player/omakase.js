import { sin, cos, min, max, abs, hypot, floor, gunzip } from '../core/core.js';
import * as bus from '../core/bus.js';
import { move } from '../world/solid.js';
import * as talk from '../story/talk.js';
import * as tsuite from '../story/tsuite.js';
import * as sugo from '../story/sugo.js';
import { callJa, kind } from '../core/yobina.js';
import * as soju from './soju.js';
/* おまかせ：いまの姿のまま、都のどこかへ勝手に歩いていく。途中で人や遊びを眺めて立ち止まり、着いたらひと休みして、また次へ行く
   行き先は名所62か所（data/places.json）のうち歩いて行ける所。休む長さ・眺める長さ・同じ所へ戻らない数は、今の版の HEIAN_OMAKASE のまま
   道は data/michi.gz（3mのマス。tools/bake_michi.py）から探す。道の上を選び、広い道では左右へふらりと寄る
   歩く・場所を移る・もう一度押すと終わる。見回しても終わらない */
const O_ = { near: 120, stay: [8, 16], recent: 6, sightR: 26, sightCool: 30, watch: [6, 10], v: 2.3 };
let M = null,
  P = [],
  act = null, // しぐさ（story/shigusa.js の act）
  O = null;
const rnd = (a, b) => a + Math.random() * (b - a);
export function load(places, gesture) {
  P = Object.values(places).filter((p) => p.spawn);
  act = gesture;
}
const need = () =>
  (M ??= Promise.all([gunzip('michi.gz'), fetch('data/michi.json').then((r) => r.json())])
    .then(([g, h]) => ({ g, ...h }))
    .catch((e) => ((M = null), Promise.reject(e))));
const cell = (m, x, z) => floor((z - m.z) / m.s) * m.nx + floor((x - m.x) / m.s);
const at = (m, k) => [m.x + ((k % m.nx) + 0.5) * m.s, m.z + (floor(k / m.nx) + 0.5) * m.s];
// いちばん近い、立てるマス
function snap(m, x, z, bits = 1) {
  const i0 = floor((x - m.x) / m.s),
    j0 = floor((z - m.z) / m.s);
  for (let r = 0; r < 14; r++)
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++) {
        if (max(abs(i), abs(j)) !== r) continue;
        const a = i0 + i,
          b = j0 + j;
        if (a < 1 || b < 1 || a >= m.nx - 1 || b >= m.nz - 1) continue;
        const k = b * m.nx + a;
        if ((m.g[k] & bits) === bits && (m.g[k] & 6 || m.g[k - 1] & 2 || m.g[k - m.nx] & 4)) return k;
      }
  return -1;
}
// 道を探す（A*）。道の外は4倍遠いとみなす。長い道でも止まらないよう、少しずつ進める
// near＝そこまで行ける道が無い時に、行ける所のうち、いちばん近いマスまでの道を返す。most＝調べるマスの数の上限
async function find(m, a, b, near = false, most = 1e9) {
  const { g, nx } = m,
    N = g.length,
    cost = new Float32Array(N).fill(Infinity),
    from = new Uint8Array(N),
    bx = b % nx,
    bz = floor(b / nx),
    H = (k) => (abs((k % nx) - bx) + abs(floor(k / nx) - bz)) * 1.001,
    hk = [],
    hv = [];
  const put = (k, v) => {
    let i = hk.length;
    hk.push(k), hv.push(v);
    while (i) {
      const p = (i - 1) >> 1;
      if (hv[p] <= v) break;
      (hk[i] = hk[p]), (hv[i] = hv[p]), (i = p);
    }
    (hk[i] = k), (hv[i] = v);
  };
  const take = () => {
    const k = hk[0],
      lk = hk.pop(),
      lv = hv.pop(),
      n = hk.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && hv[c + 1] < hv[c]) c++;
        if (hv[c] >= lv) break;
        (hk[i] = hk[c]), (hv[i] = hv[c]), (i = c);
      }
      (hk[i] = lk), (hv[i] = lv);
    }
    return k;
  };
  const done = new Uint8Array(N),
    back = (k) => {
      const out = [];
      for (let q = k; ; ) {
        out.push(q);
        if (q === a) return out.reverse();
        q += [0, -1, 1, -nx, nx][from[q]];
      }
    };
  let close = a;
  cost[a] = 0;
  put(a, H(a));
  let t = performance.now();
  for (let c = 0; hk.length && c < most; c++) {
    if (!(c & 1023) && performance.now() - t > 5) await new Promise((r) => setTimeout(r)), (t = performance.now());
    const k = take();
    if (k === b) return back(b);
    if (done[k]) continue;
    done[k] = 1;
    if (near && H(k) < H(close)) close = k;
    for (let d = 1; d < 5; d++) {
      const ok = d === 1 ? g[k] & 2 : d === 2 ? g[k - 1] & 2 : d === 3 ? g[k] & 4 : g[k - nx] & 4;
      if (!ok) continue;
      const q = k + [0, 1, -1, nx, -nx][d],
        v = cost[k] + (g[q] & 8 ? 1 : 4);
      if (v < cost[q]) (cost[q] = v), (from[q] = d), put(q, v + H(q));
    }
  }
  return near && close !== a ? back(close) : null;
}
// 二つのマスの間を、まっすぐ歩けるか（road＝道から出ない）
function sight(m, a, b, road) {
  const { g, nx } = m,
    x0 = a % nx,
    z0 = floor(a / nx),
    x1 = b % nx,
    z1 = floor(b / nx),
    n = (abs(x1 - x0) + abs(z1 - z0)) * 2 || 1;
  let k = a;
  for (let i = 1; i <= n; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / n),
      z = Math.round(z0 + ((z1 - z0) * i) / n),
      q = z * nx + x;
    if (q === k) continue;
    const dx = x - (k % nx),
      dz = z - floor(k / nx),
      hz = (r, s) => (s > 0 ? g[r] & 2 : g[r - 1] & 2),
      vt = (r, s) => (s > 0 ? g[r] & 4 : g[r - nx] & 4);
    if (dx && dz ? !(hz(k, dx) && vt(k + dx, dz) && vt(k, dz) && hz(k + dz * nx, dx)) : dx ? !hz(k, dx) : !vt(k, dz)) return false;
    if (road && !(g[q] & 8)) return false;
    k = q;
  }
  return true;
}
function smooth(m, L) {
  const out = [L[0]];
  for (let i = 0; i < L.length - 1; ) {
    let j = i + 1;
    for (let s = 64; s >= 1; s >>= 1) while (j + s < L.length && j + s - i < 260 && sight(m, L[i], L[j + s], m.g[L[i]] & 8 && m.g[L[j + s]] & 8)) j += s;
    out.push(L[j]);
    i = j;
  }
  // 広い道では、ところどころ左右へ寄る
  const pts = [];
  for (let i = 1; i < out.length; i++) {
    const [ax, az] = at(m, out[i - 1]),
      [bx, bz] = at(m, out[i]),
      D = hypot(bx - ax, bz - az);
    let last = out[i - 1];
    for (let s = rnd(25, 50); s < D - 25; s += rnd(30, 60)) {
      const w = rnd(-9, 9),
        k = cell(m, ax + ((bx - ax) * s) / D - ((bz - az) / D) * w, az + ((bz - az) * s) / D + ((bx - ax) / D) * w);
      if (m.g[k] & 1 && m.g[k] & 8 && sight(m, last, k, true) && sight(m, k, out[i], true)) pts.push(at(m, k)), (last = k);
    }
    pts.push([bx, bz]);
  }
  return pts;
}
// ── 画面 ──
const tag = document.createElement('div');
tag.id = 'omakase';
tag.hidden = true;
tag.setAttribute('role', 'status');
const css = document.createElement('style');
css.textContent = '#omakase{position:fixed;left:50%;transform:translateX(-50%);top:calc(74px + env(safe-area-inset-top));max-width:calc(100% - 28px);padding:8px 16px;background:rgba(30,18,14,.78);color:#fff;border-radius:20px;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;z-index:3;pointer-events:none}#omakase[hidden]{display:none}';
css.textContent += '#omakase.one{pointer-events:auto;display:flex;gap:10px;align-items:center;padding:4px 4px 4px 16px}#omakase.one button{background:var(--red)}#omakase.one[hidden]{display:none}';
document.head.append(css);
document.body.append(tag);
// 地図や画面で選んだ所へ行く時の四段の呼び名と、速さ（m/秒。soju.js の PACE）
const NAMES = { tin: ['歩く', 'スキップ', '浮いて走る', '全速'], mari: ['歩く', 'スキップ', '浮いて進む', '全速'], kumo: ['歩く', 'スキップ', '走る', '全速'] };
export const paces = () => (NAMES[kind()] || NAMES.tin).map((n, i) => [n, soju.pace(i)]);
const show = () => {
  tag.hidden = !O;
  tag.classList.toggle('one', !!O?.one);
  if (!O) return;
  if (O.one) {
    const b = document.createElement('button');
    b.textContent = paces()[O.fast][0];
    b.onclick = () => ((O.fast = (O.fast + 1) % 4), show());
    tag.replaceChildren(`${O.to.name}へ`, b);
    return;
  }
  const n = O.to?.name || '';
  tag.textContent = !O.to ? 'おまかせ散歩' : O.phase === 'watch' ? `おまかせ散歩　${O.sight.name}を眺めている` : O.phase === 'stay' ? `おまかせ散歩　${n}でひと休み` : `おまかせ散歩　${n}へ`;
};
// 地図の好きな所を押した時に、行ける所：近くの道の上。近くに道が無ければ、立てる所。どちらも無ければ null
export async function stand(x, z) {
  const m = await need(),
    k = snap(m, x, z, 9),
    q = k < 0 ? snap(m, x, z) : k;
  return q < 0 ? null : at(m, q);
}
// (x, z) まで歩いて行く道の長さ(m)。most より遠回りなら、または道が無ければ null（鞠の童が、跳び越えるか、門をくぐるかを決める。yubi.js）
export async function along(eye, x, z, most) {
  const m = await need(),
    a = snap(m, eye.x, eye.z),
    b = snap(m, x, z, 4);
  if (a < 0 || b < 0) return null;
  const L = await find(m, a, b, false, 60000);
  if (!L) return null;
  let s = 0,
    i = 0;
  while (i < L.length - 1) {
    let j = i + 1;
    for (let q = 64; q >= 1; q >>= 1) while (j + q < L.length && sight(m, L[i], L[j + q], false)) j += q;
    const [ax, az] = at(m, L[i]),
      [bx, bz] = at(m, L[j]);
    s += hypot(bx - ax, bz - az);
    i = j;
  }
  return s <= most ? s : null;
}
export const on = () => !!O;
export const gait = () => O?.fast || 0;
let end = null; // 地図・指した所へ歩くのが終わったわけ：'arrive' 着いた・'air' 跳んだ・'moved' 自分で動いた・'none' 道が無い
export const ended = () => end;
export const one = () => !!O?.one; // 地図で選んだ所へ歩いているか
export async function toggle(eye) {
  if (O) return stop();
  if (!eye?.walk || eye.room || eye.ride || eye.y != null) return;
  tsuite.stop();
  O = { phase: 'find', recent: [], watched: new Set(), seen: [], heard: null, sightAt: 0, t: 0, x: eye.x, z: eye.z, free: 9, yaw: eye.yaw, legs: 0, went: 0 };
  show();
  bus.emit('deed', { k: 'omakase' });
  next(eye);
}
export function stop(why) {
  if (!O) return;
  if (O.phase === 'stay') note();
  if (O.rush) O.rush.rushTo = false;
  O = null;
  show();
  if (why) bus.emit('notice', { t: why });
}
// 地図（story/chizu.js）で選んだ所へ歩く。着いたら終わる
export function to(eye, p, fast = 0) {
  stop();
  end = null;
  tsuite.stop();
  O = { one: true, fast: min(fast, 3), phase: 'find', recent: [], watched: new Set(), seen: [], heard: null, sightAt: 0, t: 0, x: eye.x, z: eye.z, free: 9, yaw: eye.yaw, legs: 0, went: 0 };
  O.to = p;
  show();
  next(eye, p);
}
async function next(eye, again) {
  const me = O;
  O.phase = 'find';
  let m;
  try {
    m = await need();
  } catch {
    return O === me && stop('いまは、道が分からない');
  }
  if (O !== me) return;
  let list = again ? [again] : P.filter((p) => !O.recent.includes(p.name) && hypot(p.spawn[0] - eye.x, p.spawn[1] - eye.z) > O_.near);
  for (let n = 0; n < 8 && list.length; n++) {
    // 近い所ほど選ばれやすい（遠くの名所へは、続けているうちに着く）
    const w = list.map((p) => 1 / (200 + hypot(p.spawn[0] - eye.x, p.spawn[1] - eye.z)) ** 1.6);
    let r = Math.random() * w.reduce((a, b) => a + b, 0),
      i = 0;
    while (i < list.length - 1 && (r -= w[i]) > 0) i++;
    const p = list[i],
      a = snap(m, eye.x, eye.z),
      b = snap(m, ...p.spawn);
    list = list.filter((q) => q !== p);
    const L = a >= 0 && b >= 0 && (await find(m, a, b, !!p.near, p.near ? 400000 : undefined));
    if (O !== me) return;
    if (!L) {
      end = 'none';
      if (O.one) return stop(p.near ? undefined : `${p.name}へは、歩いて行ける道が無い`);
      continue;
    }
    if (!again) {
      O.legs++;
      O.recent.push(p.name);
      if (O.recent.length > O_.recent) O.recent.shift();
      Object.assign(O, { heard: null, seen: [] });
    }
    Object.assign(O, { phase: 'walk', to: p, pts: smooth(m, L), i: 0, stuck: 0, rest: null, m });
    return show();
  }
  stop('先へ行ける道が無いので、おまかせを終えた');
}
bus.on('heard', ({ t, who }) => {
  if (O && !(O.heard && O.phase !== 'stay')) O.heard = { t: callJa(t), who };
});
function note() {
  const h = O.heard,
    s = [...new Set(O.seen)].slice(0, 3);
  bus.emit('note', { t: (s.length ? `道で${s.join('・')}を眺めながら、` : '') + `${O.to.name}に立ち寄った。` + (h ? `${h.who}が「${h.t}」と言っていた。` : '') });
}
// 曲がって道からそれたあと、いまの所から道を引き直す。その間も、止まらずに進む
async function replan(eye) {
  const me = O,
    m = await need(),
    a = snap(m, eye.x, eye.z),
    b = snap(m, ...O.to.spawn),
    L = a >= 0 && b >= 0 && (await find(m, a, b, !!me.to.near, 400000));
  if (O === me && L && O.phase === 'walk') Object.assign(O, { pts: smooth(m, L), i: 0, stuck: 0, rest: null });
}
// i 番目の角から先の道のり
const rest = (i) => {
  if (!O.rest) {
    O.rest = Array(O.pts.length + 1).fill(0);
    for (let k = O.pts.length - 2; k >= 0; k--) O.rest[k] = O.rest[k + 1] + hypot(O.pts[k + 1][0] - O.pts[k][0], O.pts[k + 1][1] - O.pts[k][1]);
  }
  return O.rest[i];
};
// 角 p を、着く前に切り上げて、次の角へ向かってよいか。速いほど早めに曲がり始める
function pass(eye, p, d) {
  if (d < 1.2) return true;
  const q = O.pts[O.i + 1];
  if (!O.one || O.fast < 2 || !q || !O.m) return false;
  const v = soju.speed(),
    near = kind() === 'kumo' ? min(16, max(4, v * 0.45)) : min(4, v * 0.15);
  if (d > near) return false;
  const L = hypot(q[0] - p[0], q[1] - p[1]) || 1,
    k = min(1, 25 / L),
    a = cell(O.m, eye.x, eye.z),
    b = cell(O.m, p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k);
  return !!(O.m.g[a] & 1) && sight(O.m, a, b);
}
// 途中で眺める物：牛車・荷車・検非違使・行商と、盤双六
function sights(eye) {
  const L = tsuite.seen().map((o) => ({ name: o.name, pos: o.pos, d: o.d, key: o.name }));
  for (const [i, x, z] of sugo.info().near) L.push({ name: '双六を打つ人', key: 'sugo' + i, pos: () => ({ x, z }), d: hypot(x - eye.x, z - eye.z) });
  return L.filter((s) => s.d < O_.sightR && s.d > 3 && !O.watched.has(s.key)).sort((a, b) => a.d - b.d)[0];
}
function look(eye, dx, dz, dt, k = 1.5) {
  O.free = abs(eye.yaw - O.yaw) > 0.002 ? 0 : O.free + dt;
  if (O.free > 3) {
    const a = Math.atan2(-dx, -dz) - eye.yaw,
      t = Math.atan2(sin(a), cos(a));
    if (abs(t) > 0.02) eye.yaw += t * min(1, dt * k);
    eye.pitch += (-0.02 - eye.pitch) * min(1, dt * 0.5);
  }
  O.yaw = eye.yaw;
}
let continueLater = null; // 脇へ寄ったあと、道を探し直す先
export function tick(dt, eye) {
  if (!O) return;
  dt = min(dt, 0.1);
  O.t += dt;
  if (O.one) (eye.rushTo = O.fast > 1 && O.phase === 'walk'), (O.rush = eye);
  if (!eye.walk || eye.room || eye.ride || talk.isOpen() || document.body.classList.contains('playing')) return stop();
  if (hypot(eye.x - O.x, eye.z - O.z) > 0.03 || eye.y != null) return (end = eye.y != null ? 'air' : 'moved'), stop(O.to?.near ? undefined : 'おまかせをやめた'); // 自分で動いた
  if (O.side) {
    const q = O.side;
    (eye.step || ((e, a, b) => move(e, a, b)))(eye, q.x * 4 * dt, q.z * 4 * dt);
    O.x = eye.x;
    O.z = eye.z;
    if ((q.t -= dt) > 0) return;
    O.side = null;
    return void next(eye, continueLater);
  }
  if (O.phase === 'find' && O.one && soju.speed() > 3) {
    // 道をさがす間も、いまの勢いで少し進む
    const v = soju.coast(dt);
    (eye.step || ((e, a, b) => move(e, a, b)))(eye, sin(soju.heading()) * v * dt, cos(soju.heading()) * v * dt);
  }
  if (O.phase === 'walk') {
    if (!O.one && O.t - O.sightAt > O_.sightCool && (O.scan = (O.scan || 0) - dt) < 0) {
      O.scan = 0.5;
      const s = O.i > 0 && sights(eye);
      if (s) {
        O.sightAt = O.t;
        O.sight = s;
        O.watched.add(s.key);
        if (O.watched.size > 12) O.watched.delete(O.watched.values().next().value);
        O.seen.push(s.name);
        O.phase = 'watch';
        O.until = O.t + rnd(...O_.watch);
        return show();
      }
    }
    // 角を回るコマでも止まらないように、済んだ角は先に送る
    let p;
    while ((p = O.pts[O.i]) && pass(eye, p, hypot(p[0] - eye.x, p[1] - eye.z))) O.i++;
    if (!p) {
      end = 'arrive';
      if (O.one) return stop(O.to.near ? undefined : `${O.to.name}に着いた`);
      O.phase = 'stay';
      O.until = O.t + rnd(...O_.stay);
      O.bow = O.t + 1.2;
      return show();
    }
    const dx = p[0] - eye.x,
      dz = p[1] - eye.z,
      d = hypot(dx, dz);
    {
      const go = O.one
          ? soju.drive(dt, Math.atan2(dx, dz), d + rest(O.i), {
              gear: O.fast,
              end: O.i > O.pts.length - 2,
              slope: soju.slope(dt, eye, dx / d, dz / d, O.fast > 1),
              clear: (h, L) => sight(O.m, cell(O.m, eye.x, eye.z), cell(O.m, eye.x + sin(h) * L, eye.z + cos(h) * L)),
            })
          : { ux: dx / d, uz: dz / d, v: O_.v },
        v = min(go.v * dt, go.turned || soju.turning() ? 9 : d),
        x = eye.x,
        z = eye.z;
      if (go.yaw != null) eye.pose = { yaw: go.yaw };
      if (go.turned) replan(eye);
      (eye.step || ((e, a, b) => move(e, a, b)))(eye, go.ux * v, go.uz * v);
      const got = hypot(eye.x - x, eye.z - z);
      O.went += got;
      O.stuck = got < v * 0.3 && !soju.input.s ? O.stuck + dt : 0;
      if (O.stuck > 1.6) {
        // 立っている物などに引っかかった：脇へ寄って、道を探し直す
        O.stuck = 0;
        O.fail = (O.fail || 0) + 1;
        O.side = { t: 0.5, x: (-dz / d) * (O.fail % 2 ? 1 : -1), z: (dx / d) * (O.fail % 2 ? 1 : -1) }; // 半秒かけて寄る
        continueLater = O.fail % 5 ? O.to : null;
        O.x = eye.x;
        O.z = eye.z;
        return;
      }
      look(eye, dx, dz, dt);
    }
  } else if (O.phase === 'watch') {
    const q = O.sight.pos();
    if (q) look(eye, q.x - eye.x, q.z - eye.z, dt, 2.2);
    if (O.t > O.until || !q) (O.phase = 'walk'), show();
  } else if (O.phase === 'stay') {
    look(eye, O.to.look[0] - eye.x, O.to.look[1] - eye.z, dt);
    if (O.bow && O.t > O.bow) (O.bow = 0), Math.random() < 0.6 && act?.(Math.random() < 0.5 ? 'bow' : 'wave');
    if (O.t > O.until) note(), (O.fail = 0), next(eye), show();
  }
  if (O) (O.x = eye.x), (O.z = eye.z);
}
export const info = () => O && { phase: O.phase, to: O.to?.name, i: O.i, n: O.pts?.length, pts: O.pts?.slice(0, 40), went: +O.went.toFixed(1), seen: O.seen, heard: O.heard, fail: O.fail || 0, legs: O.legs };
