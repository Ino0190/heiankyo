import { PI, floor, abs, hash } from '../core/core.js';
import * as clock from '../environment/clock.js';
import { scatter } from '../presentation/scatter.js';
import { MAT } from '../presentation/materials.js';
import { robe, levels, variants, standY } from './body.js';
import { wallAt } from '../world/solid.js';
/* 宮仕えの官人：大極殿の前に、朝から昼まで整列する184人と、宮城の八つの門の前に立つ84人、応天門・朱雀門・豊楽殿の前を行き来する90人。
   並び方・人数・時刻ごとの割合は、今の版の群衆（createHeianCrowdRuntime）と HEIAN_DAY_SCHEDULE のまま（長さは m に直した） */
const RATE = {
  daigokuden: [[0, 0], [4.4, 0], [5.4, 0.5], [6.2, 1], [11.5, 1], [13, 0.5], [15, 0.12], [17, 0], [24, 0]],
  gate: [[0, 0], [4.3, 0.12], [5.2, 1], [7.5, 0.95], [9, 0.5], [11, 0.22], [12, 0.35], [14, 0.9], [16, 0.75], [17.5, 0.35], [19, 0.05], [20, 0], [24, 0]],
  otenmon: [[0, 0], [4.6, 0.1], [5.6, 1], [12, 1], [14, 0.5], [17, 0.15], [19, 0], [24, 0]],
  suzakumon: [[0, 0], [4.4, 0.15], [5.4, 1], [12, 1], [14, 0.6], [17, 0.2], [19, 0], [24, 0]],
  burakuden: [[0, 0], [6, 0.2], [9, 0.6], [12, 1], [16, 1], [18, 0.6], [20, 0.15], [22, 0], [24, 0]],
};
// 門 [x, z, 人数]：陽明・待賢・郁芳・殷富・藻壁・談天・上東・上西
const GATES = [[599, -142.2, 16], [599, 143.1, 12], [599, 429.7, 10], [-599, -142.2, 10], [-599, 143.1, 8], [-599, 429.7, 8], [599, -427.4, 12], [-599, -427.4, 8]];
const at = (list, h) => {
  const i = list.findIndex((q) => q[0] > h),
    [a, b] = [list[i - 1], list[i]];
  return a[1] + ((b[1] - a[1]) * (h - a[0])) / (b[0] - a[0]);
};
const list = []; // { zone, seed この割合より多く出ている時刻に居る, x, z, r, … }
function put(zone, seed, x, z, r, walk = 0) {
  const i = list.length,
    k = robe('官', hash(i, 3, 41));
  list.push({ zone, seed, x, z, r, s: 0.96 + hash(i, 8, 41) * 0.08, walk: walk ? [0.8 + hash(i, 5, 41) * 0.4, walk, hash(i, 10, 41), 0.8] : [0, 0.02, hash(i, 10, 41), 0.01], tint: [k.r, k.g, k.b, 1], v: floor(hash(i, 9, 41) * variants('官')) });
}
const NEAR = 223.5; // 列の真ん中の z。今の版（232）は壇から13mあいて遠いので、前へ詰める（井内さん 2026-12-28）
let chunks = [],
  shown = {};
// crowd＝話しかけられる通行人の一覧（life.js）
export function load(crowd) {
  // 大極殿の前：北を向いて12人ずつ12列。その左右に、向かい合って2列ずつ
  for (let j = 0; j < 144; j++) put('daigokuden', (j + 0.5) / 144, ((j % 12) - 5.5) * 3.2, NEAR + (floor(j / 12) - 5.5) * 4.5, PI);
  for (let j = 0; j < 40; j++) {
    const side = j % 2 ? 1 : -1;
    put('daigokuden', (j + 0.5) / 40, side * (25 + (floor(j / 2) % 2) * 2.8), NEAR - 10 + (j >> 2) * 4.4, (-side * PI) / 2);
  }
  for (const [x, z, n] of GATES)
    for (let k = 0; k < n; k++) put('gate', (k + 0.5) / n, x + Math.sign(x) * (6 + (k % 3) * 2.2), z + (k % 2 ? 1 : -1) * (4 + floor(k / 2) * 3.4), (-Math.sign(x) * PI) / 2);
  const stroll = (zone, x, z, span) => (j) => put(zone, (j + 0.5) / 30, x + (((j * 97) % 100) / 100 - 0.5) * span, z(j) + (((j * 7) % 5) - 2) * 2.5, j % 3 ? (j * 0.91) % 6.28 : PI / 2, j % 3 ? 0 : 9);
  for (let j = 0; j < 30; j++) {
    stroll('otenmon', 0.66, (q) => (q % 2 ? 586 : 525), 42)(j);
    stroll('suzakumon', 0, (q) => (q % 2 ? 715 : 657), 52)(j);
    stroll('burakuden', -160, (q) => 256 + ((q % 3) - 1) * 8, 52)(j);
  }
  for (const o of list) crowd.官.push(o);
  chunks = [...Array(variants('官')).keys()].flatMap((v) => scatter(list.filter((o) => o.v === v), levels('官', v), MAT.人, { cell: 120, wide: 120, reach: 12, each: true, live: true }));
}
// 500ms ごと：時刻の割合で出し入れし、床の高さに立たせる（床の表は、近くへ行ってから届く）
export function tick(eye) {
  const h = clock.now().hour;
  let moved = false;
  for (const z in RATE) shown[z] = at(RATE[z], h);
  for (const k of chunks)
    k.items.forEach((o, i) => {
      const bad = wallAt.ready(o.x, o.z) && wallAt(o.x, o.z), // 壁や柱の中には立たない
        away = o.seed >= shown[o.zone] || bad,
        y = standY(o.x, o.z);
      if (away === o.away && abs(y - k.each[i * 16 + 13]) < 0.01) return;
      o.away = away;
      k.each[i * 16 + 13] = y;
      k.turn = null;
      moved = true;
    });
  return moved;
}
export const info = () => ({ all: list.length, on: list.filter((o) => !o.away).length, rate: shown });
