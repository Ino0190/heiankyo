import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from '../core/core.js';
import { gunzip } from '../core/core.js';
import { has } from './tiles.js';
import { openAt } from './water.js';
import {floorAtPoint,floorBlocked} from './raised-floors.js';
import { Y } from './terrain.js';
/* 歩ける床：0.5mのマスごとの表（data/w_*.gz）。255=通れない、ほかは地面からの床の高さ。建物の形から自動で作るので、手で直さない */
const maps = new Map(),
  STEP = 0.75; // 登れる段の高さ(m)。寺の門の石段を上がれる値
const get = (a, b) => {
  const k = a + '_' + b;
  if (!maps.has(k)) {
    maps.set(k, null);
    if (has('0_' + k)) gunzip('w_' + k + '.gz').then((m) => maps.set(k, m));
  }
  return maps.get(k);
};
const at = (x, z) => {
  const a = floor(x / 240),
    b = floor(z / 240),
    m = get(a, b);
  return m ? m[floor((z - b * 240) * 2) * 480 + floor((x - a * 240) * 2)] : 0;
};
// あとから足した床と壁（タイルに入っていない物。鳥羽津 story/tsu.js）。y＝床の高さ、null は通れない所。先に足したほうが勝つ
const patches = [], obstacles = [];
export const blockWhen = (test) => obstacles.push(test);
let south = 1e9; // 足した物の、いちばん北（それより北では探さない）
export const patch = (x0, z0, x1, z1, y) => {
  const p = [x0, z0, x1, z1, y];
  patches.push(p);
  south = min(south, z0);
  return p;
};
// その日だけある物（市の日の河岸の荷）を、出し入れする
export const unpatch = (list) => list.forEach((p) => patches.includes(p) && patches.splice(patches.indexOf(p), 1));
const patched = (x, z) => (z >= south ? patches.find((p) => x >= p[0] && x <= p[2] && z >= p[1] && z <= p[3]) : null);
export const floorAt = (x, z) => {
  const p = patched(x, z);
  if (p && p[4] !== null) return p[4] - Y(x, z);
  const raised=floorAtPoint(x,z);
  if(raised)return raised.y-Y(x,z);
  const v = at(x, z);
  if (v !== 255) return v * 0.015;
  // 柱や旗竿の升目の上にいる時は、すぐ脇の床の高さ（地面の高さにすると、壇の中へ沈む）
  for (const r of [0.5, 1]) {
    let top = -1;
    for (const [i, j] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
      const w = at(x + i, z + j);
      if (w !== 255) top = max(top, w);
    }
    if (top >= 0) return top * 0.015;
  }
  return 0;
};
// 人を立たせる所の確かめ用（cast.js・setpiece.js）。ready＝そのマスの表が届いている（タイルが無い所も届いた扱い）
const wall = (x, z) => {
  if (obstacles.some(test => test(x,z))) return true;
  const p = patched(x, z);
  if (p) return p[4] === null;
  const raised=floorAtPoint(x,z);
  if(raised)return floorBlocked(x,z,raised);
  const v = at(x, z);
  return v === 255 || (v === 0 && openAt(x, z)); // 溝の口は、橋（床がある）の上だけ通れる
};
export const wallAt = wall;
wallAt.ready = (x, z) => {
  const a = floor(x / 240),
    b = floor(z / 240);
  return get(a, b) != null || !has('0_' + a + '_' + b);
};
const tight = (x, z, r) => wall(x, z) || wall(x + r, z) || wall(x - r, z) || wall(x, z + r) || wall(x, z - r);
export function move(eye, dx, dz, r = 0.3) {
  // ぶつかったら、壁に沿ってすべる。段は STEP まで登り降りする
  const n = Math.ceil(hypot(dx, dz) / 0.25),
    stuck = tight(eye.x, eye.z, r),
    ok = (x, z) => (stuck || !tight(x, z, r)) && abs(floorAt(x, z) - floorAt(eye.x, eye.z)) <= STEP;
  for (let i = 0; i < n; i++) {
    const x = eye.x + dx / n,
      z = eye.z + dz / n;
    if (ok(x, z)) {
      eye.x = x;
      eye.z = z;
    } else if (ok(x, eye.z)) eye.x = x;
    else if (ok(eye.x, z)) eye.z = z;
    else break;
  }
}
