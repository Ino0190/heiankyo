import { hypot, min, max, abs, floor } from '../core/core.js';
import { wallAt, floorAt } from '../world/solid.js';
import { Y } from '../world/terrain.js';
import * as yane from '../world/yane.js';
import * as leap from './leap.js';
/* 飛び石：土蜘蛛が、指した屋根まで、どこを歩いてどこで跳ぶかを決める（今の版の heianSpiderRoofJumpPlan・RoofStepTarget と同じ考え）
     1. 屋根を「面」に分ける。段の無い所は、棟をまたいでも同じ面。上の階と下の階は別の面
     2. 同じ面なら、歩くだけ
     3. 別の面へは、縁まで歩いて、放物線で一度に跳ぶ。一度で届かない時は、近くの屋根や庇を足場にして、少ない回数で跳び継ぐ
   どこからも跳べない屋根は null を返す（壁を登るか、糸で上がる。yubi.js の scale）
   まず line() で、行き先へまっすぐ走って、縁で踏み切る道をためす（今の版の「走って跳ぶ」。隙間は30mまで）。それで行けない時だけ、足場をさがす */
const C = 0.5, // ます目(m)
  RIDGE = 2.2, // これより低い段は、棟や谷とみて、同じ面のまま越える
  LONG = 30, // 一跳びで届く長さ（今の版の heianSpiderRunJumpStage と同じ）
  HIGH = 12, // 一跳びで上がれる高さ
  DEEP = 17, // 跳び降りられる深さ
  BULGE = 12, // 弧のふくらみの上限
  AROUND = 20; // 道のりの外がわ、ここまでの屋根を足場に使う
export const SPAN = 74, // ここより遠い屋根は、近づいてから考える
  STEP = RIDGE;
// 行き先までの道。{ way: [{ x, z, y, jump }], part: 途中までか } か null
export function course(eye, y, T) {
  const way = [];
  let at = { x: eye.x, z: eye.z, y };
  for (let i = 0; i < 9; i++) {
    const q = line(at, T);
    if (!q) {
      const g = plan(at, at.y, T);
      return g ? { way: way.concat(g.way), part: g.part } : way.length ? { way, part: true } : null;
    }
    way.push(...q.way);
    if (q.done) return { way };
    at = q.way.at(-1);
  }
  return { way, part: true };
}
// まっすぐの道：屋根の続く所は走り、切れ目では縁から向こうの縁へ跳ぶ
function line(a, T) {
  const d = hypot(T.x - a.x, T.z - a.z),
    ux = (T.x - a.x) / (d || 1),
    uz = (T.z - a.z) / (d || 1),
    at = (r) => ({ x: a.x + ux * r, z: a.z + uz * r }),
    H = (r) => yane.top(a.x + ux * r, a.z + uz * r),
    end = { x: T.x, z: T.z, y: T.y };
  let h = a.y,
    r = 0;
  if (H(0) == null || abs(H(0) - a.y) > 1.6) return null; // 屋根の上にいる時だけ
  for (; r < d; r += 0.4) {
    const t = H(r);
    if (t == null || abs(t - h) > RIDGE) break;
    h = t;
  }
  if (r >= d) return abs(h - T.y) < RIDGE ? { way: [end], done: true } : null;
  // 踏み切る所：縁の少し手前
  const e = max(0, r - 0.7),
    E = { ...at(e), y: H(e) ?? h };
  // 向こうの縁
  let l = null;
  for (let q = r; q < min(d, e + LONG) && l == null; q += 0.4) {
    const [m, n, o] = [H(q), H(q + 0.6), H(q + 1.2)];
    if (m != null && n != null && o != null && abs(n - m) < 0.9 && abs(o - n) < 0.9 && abs(m - T.y) < 7) l = q + 0.9;
  }
  const gap = (l ?? d) - e,
    fly = (p) => hypot(p.x - E.x, p.z - E.z) <= LONG && p.y - E.y <= HIGH && E.y - p.y <= DEEP && arc(E, E.y, p),
    run = e > 0.5 ? [E] : [];
  if (d - e <= max(8, gap * 1.6) && fly(end)) return { way: [...run, { ...end, jump: true, roof: true }], done: true };
  if (l == null) return null;
  const L = { ...at(l), y: H(l), jump: true, roof: true };
  return fly(L) ? { way: [...run, L] } : null;
}
// 自分で走っていて縁まで来た時に、その向きの先で乗り移れる屋根。{ to, L 弧 } か null
export function ahead(eye, y, ux, uz, v) {
  const H = (r) => yane.top(eye.x + ux * r, eye.z + uz * r);
  for (let q = 1; q < min(LONG, 3 + v * 1.1); q += 0.4) {
    const [m, n, o] = [H(q), H(q + 0.6), H(q + 1.2)];
    if (m == null || n == null || o == null || abs(n - m) > 0.9 || abs(o - n) > 0.9 || m - y > 5 || y - m > 9) continue;
    const to = { x: eye.x + ux * (q + 0.9), z: eye.z + uz * (q + 0.9), y: H(q + 0.9), roof: true };
    if (to.y == null) continue;
    const L = arc(eye, y, to, v);
    return L && { to, L };
  }
  return null;
}
export function plan(eye, y, goalT) {
  const far = hypot(goalT.x - eye.x, goalT.z - eye.z),
    cut = far > SPAN ? (SPAN - 14) / far : 1, // 遠い屋根へは、見える範囲で、いちばん近づける所まで
    T = cut < 1 ? { x: eye.x + (goalT.x - eye.x) * cut, z: eye.z + (goalT.z - eye.z) * cut, y: goalT.y } : goalT;
  const x0 = floor((min(eye.x, T.x) - AROUND) / C) * C,
    z0 = floor((min(eye.z, T.z) - AROUND) / C) * C,
    w = floor((max(eye.x, T.x) + AROUND - x0) / C) + 1,
    h = floor((max(eye.z, T.z) + AROUND - z0) / C) + 1,
    N = w * h,
    H = new Float32Array(N), // 立てる高さ
    F = new Int16Array(N), // 面の番号。0＝立てない
    roof = new Uint8Array(N),
    X = (k) => x0 + (k % w) * C + C / 2,
    Z = (k) => z0 + floor(k / w) * C + C / 2,
    cell = (x, z) => floor((z - z0) / C) * w + floor((x - x0) / C);
  for (let k = 0; k < N; k++) {
    const x = X(k),
      z = Z(k),
      t = yane.top(x, z);
    roof[k] = t != null ? 1 : 0;
    H[k] = t ?? (wallAt(x, z) ? NaN : Y(x, z) + floorAt(x, z));
  }
  // ── 面に分ける ──
  const faces = [null],
    side = [1, -1, w, -w],
    inside = (k, d) => (d === 1 ? k % w < w - 1 : d === -1 ? k % w > 0 : k + d >= 0 && k + d < N);
  for (let s = 0; s < N; s++) {
    if (F[s] || H[s] !== H[s]) continue;
    const id = faces.length,
      list = [s],
      lim = roof[s] ? RIDGE : 0.75;
    if (id > 32000) break;
    F[s] = id;
    for (let i = 0; i < list.length; i++)
      for (const d of side) {
        const k = list[i],
          q = k + d;
        if (!inside(k, d) || F[q] || roof[q] !== roof[s] || !(abs(H[q] - H[k]) <= lim)) continue;
        F[q] = id;
        list.push(q);
      }
    // 足場にする点：まわりも同じ面の所を、1.5mおきに
    const pads = list.filter((k) => (k % w) % 3 === 0 && floor(k / w) % 3 === 0 && side.every((d) => inside(k, d) && F[k + d] === id && abs(H[k + d] - H[k]) < 0.75));
    // 塔の各層のように、急で細い屋根では、まわり四方が同じ面なら足場にする
    if (roof[s] && pads.length < 4) pads.push(...list.filter((k) => ((k % w) + floor(k / w)) % 2 === 0 && side.every((d) => inside(k, d) && F[k + d] === id)));
    faces.push({ id, list, pads, roof: !!roof[s] });
  }
  const from = near(cell(eye.x, eye.z), y),
    hit = cut < 1 ? null : near(cell(T.x, T.z), T.y),
    to = hit ?? cell(T.x, T.z);
  if (from == null) return null;
  const goal = hit == null ? -1 : F[to];
  // いちばん近くて、高さの合う面のます
  function near(k0, y) {
    let best = null;
    for (let r = 0; r <= 4 && best == null; r++)
      for (let j = -r; j <= r; j++)
        for (let i = -r; i <= r; i++) {
          if (max(abs(i), abs(j)) !== r) continue;
          const k = k0 + j * w + i;
          if (k >= 0 && k < N && F[k] && abs(H[k] - y) < 1.6 && (best == null || abs(H[k] - y) < abs(H[best] - y))) best = k;
        }
    return best;
  }
  // 面の上の道：幅優先でたどり、見通せる所までまっすぐにする
  function walk(a, b) {
    if (a === b) return [];
    const id = F[a],
      back = new Map([[a, -1]]),
      Q = [a],
      dirs = [...side, w + 1, w - 1, -w + 1, -w - 1];
    for (let i = 0; i < Q.length && !back.has(b); i++)
      for (const d of dirs) {
        const q = Q[i] + d;
        if (q < 0 || q >= N || abs((q % w) - (Q[i] % w)) > 1 || F[q] !== id || back.has(q)) continue;
        back.set(q, Q[i]);
        Q.push(q);
      }
    if (!back.has(b)) return null;
    const L = [];
    for (let k = b; k !== -1; k = back.get(k)) L.push(k);
    L.reverse();
    const out = [];
    for (let i = 0; i < L.length - 1; ) {
      let j = L.length - 1;
      while (j > i + 1 && !sees(L[i], L[j])) j = i + max(1, floor((j - i) * 0.7));
      out.push(L[(i = j)]);
    }
    return out;
  }
  function sees(a, b) {
    const n = max(abs((b % w) - (a % w)), abs(floor(b / w) - floor(a / w))) * 2 || 1;
    for (let i = 1; i < n; i++) if (F[Math.round(floor(a / w) + ((floor(b / w) - floor(a / w)) * i) / n) * w + Math.round((a % w) + (((b % w) - (a % w)) * i) / n)] !== F[a]) return false;
    return true;
  }
  const dist = (a, b) => hypot(X(a) - X(b), Z(a) - Z(b)),
    can = (a, b) => dist(a, b) <= LONG && H[b] - H[a] <= HIGH && H[a] - H[b] <= DEEP;
  // ── 面から面へ、跳ぶ回数の少ない道 ──
  const open = [{ k: from, cost: 0, prev: null }],
    done = new Set();
  let tries = 0,
    best = null;
  while (open.length && tries++ < 24) {
    open.sort((a, b) => a.cost - b.cost);
    const s = open.shift(),
      f = faces[F[s.k]];
    if (done.has(f.id)) continue;
    done.add(f.id);
    if (f.id === goal) return { way: steps(s, to) };
    if (f.roof && s.prev && dist(s.k, to) < dist(from, to) - 6 && (!best || dist(s.k, to) < dist(best.k, to))) best = s;
    const starts = [s.k, ...f.pads.filter((k) => dist(k, s.k) < (f.roof ? 60 : 34)).sort((a, b) => dist(a, s.k) * 0.4 + dist(a, to) - dist(b, s.k) * 0.4 - dist(b, to))].slice(0, 70);
    for (const g of faces) {
      if (!g || done.has(g.id) || (!g.roof && f.roof && g.id !== goal) || (g.id !== goal && g.pads.length < 2)) continue;
      const lands = g.id === goal ? [to, ...g.pads] : g.pads;
      const pairs = [];
      for (const a of starts) for (const b of lands) if (can(a, b)) pairs.push([dist(s.k, a) * 0.45 + dist(a, b) + dist(b, to) * 0.7 + max(0, H[b] - H[a]), a, b]);
      pairs.sort((p, q) => p[0] - q[0]);
      for (let i = 0, n = 0; i < pairs.length && n < 14; i += i < 6 ? 1 : 1 + floor(i / 4), n++) {
        const [c, a, b] = pairs[i];
        if (!arc({ x: X(a), z: Z(a) }, H[a], { x: X(b), z: Z(b), y: H[b] })) continue;
        open.push({ k: b, cost: s.cost + 26 + dist(s.k, a) * 0.45 + dist(a, b) * 0.6, prev: s, a });
        break;
      }
    }
  }
  return best && roof[from] ? { way: steps(best, best.k), part: true } : null;
  function steps(s, to) {
    const hops = [];
    for (let q = s; q.prev; q = q.prev) hops.unshift(q);
    const out = [],
      go = (a, b) => walk(a, b)?.forEach((k) => out.push({ x: X(k), z: Z(k), y: H[k] }));
    let k = from;
    for (const q of hops) {
      go(k, q.a);
      out.push({ x: X(q.k), z: Z(q.k), y: H[q.k], jump: true, roof: !!roof[q.k] });
      k = q.k;
    }
    go(k, to);
    if (to !== hit) return out;
    if (out.length && !out.at(-1).jump) Object.assign(out.at(-1), { x: T.x, z: T.z, y: T.y });
    else if (!out.length || dist(k, to) < 0.1) out.push({ x: T.x, z: T.z, y: T.y });
    return out;
  }
}
// 屋根をかすめずに p まで届く、重い弧。無理なら null
// v＝走っている速さ。速いほど低く遠くへ、止まらずに踏み切る
export function arc(eye, y, p, v = 0, high = false) {
  const d = hypot(p.x - eye.x, p.z - eye.z),
    tops = [];
  for (let r = 0.5; r < d - 0.4; r += 0.5) {
    const t = yane.top(eye.x + ((p.x - eye.x) * r) / d, eye.z + ((p.z - eye.z) * r) / d);
    if (t != null) tops.push([r / d, t + 0.6 * min(1, r / 2.5, (d - r) / 2.5)]);
  }
  const L = leap.arc(eye, y, p, tops, { ...leap.HEAVY, fast: max(15, min(27, v), d * 0.85), wait: v > 4 ? 0 : leap.HEAVY.wait });
  return high || L.h <= BULGE + max(0, p.y - y) * 0.62 ? L : null;
}
