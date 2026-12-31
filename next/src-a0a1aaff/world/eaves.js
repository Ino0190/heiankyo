import { displacedHeight } from './raised-floors.js';
import { THREE, sin, cos, PI, min, max, floor, hypot, col } from '../core/core.js';
import { gunzip } from '../core/core.js';
import { EAVES } from '../core/ledger.js';
import { MAT } from '../presentation/materials.js';
import { Mesh3 } from '../presentation/mesh.js';
import { scene } from '../presentation/scatter.js';
/* 軒先・妻・棟の端の瓦。置き場所は data/e_*.gz（tools/roof.py が今の版の屋根から割り出したもの）、形はここで作る。
   近く EAVES.reach までを、少し動くたびに詰め直して描く。遠くでは1枚が1画素より小さいので描かない */
const SIZE = 240,
  UNIT = SIZE / 20000,
  W = new THREE.Color(1, 1, 1);
const STAND = 0.45, // 屋根の傾きぶん、瓦当を起こす
  FACE = { 地: 0, 平: 19, 蓮: 20, 唐草: 21 }; // materials.js の MAT.瓦当 が描き分ける
// どの瓦も z=外（見える端）、y=上、x=軒にそう向き
function round3(m, r, back, front, seg, lift = 0) {
  // 丸瓦＋瓦当。瓦当は胴よりひとまわり大きい円板
  const R = r * 1.16,
    N = seg * 2,
    c = lift,
    P = (q, t, z) => [q * cos(t), c + q * sin(t), z > 0 ? z - q * sin(t) * STAND : z]; // 見える端だけ鉛直に立てる
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * PI,
      b = ((i + 1) / seg) * PI,
      n = (t) => [cos(t), sin(t), 0];
    m.tri(P(r, a, front), P(r, a, back), P(r, b, back), W, FACE.地, [0, 0], [0, 0], [0, 0], [n(a), n(a), n(b)]);
    m.tri(P(r, a, front), P(r, b, back), P(r, b, front), W, FACE.地, [0, 0], [0, 0], [0, 0], [n(a), n(b), n(b)]);
  }
  for (let i = 0; i < N; i++) {
    const a = (i / N) * 2 * PI,
      b = ((i + 1) / N) * 2 * PI,
      u = (t) => [0.5 + 0.5 * cos(t), 0.5 + 0.5 * sin(t)];
    m.tri([0, c, front], P(R, a, front), P(R, b, front), W, FACE.蓮, [0.5, 0.5], u(a), u(b));
    if (seg > 3) m.quad(P(R, a, front - 0.035), P(R, b, front - 0.035), P(R, b, front), P(R, a, front), W, FACE.地);
  }
}
function plate(m, x0, x1, sag, back, front, thick, seg, lift = 0) {
  // 反った平瓦＋瓦当。真ん中が sag だけ下がる
  const low = front + thick * STAND;
  const at = (i, y, z) => {
    const t = i / seg,
      k = t * 2 - 1,
      w = (z - back) / (front - back); // 奥では反りを消して、屋根の面にすり付ける
    return [x0 + (x1 - x0) * t, y + (lift + sag * (k * k - 1)) * w + 0.004, z];
  };
  for (let i = 0; i < seg; i++) {
    const u0 = i / seg,
      u1 = (i + 1) / seg;
    m.quad(at(i, 0, front), at(i + 1, 0, front), at(i + 1, 0, back), at(i, 0, back), W, FACE.平);
    m.tri(at(i, -thick, low), at(i + 1, -thick, low), at(i + 1, 0, front), W, FACE.唐草, [u0, 0], [u1, 0], [u1, 1]);
    m.tri(at(i, -thick, low), at(i + 1, 0, front), at(i, 0, front), W, FACE.唐草, [u0, 0], [u1, 1], [u0, 1]);
    if (seg > 2) m.quad(at(i, -thick, back), at(i + 1, -thick, back), at(i + 1, -thick, low), at(i, -thick, low), W, FACE.地);
  }
}
const KINDS = [
  // 番号は tools/roof.py の ROUND, FLAT, VERGE, END と同じ順。[形, 粗い形, 最大の枚数]
  ...[
    [(m, k) => round3(m, 0.078, -0.08, 0.06, k ? 3 : 7), 16000],
    [(m, k) => plate(m, -0.095, 0.095, 0.04, -0.2, 0.03, 0.075, k ? 2 : 5, 0.045), 16000],
    [
      (m, k) => {
        round3(m, 0.07, -0.42, 0.07, k ? 3 : 7, 0.02);
        plate(m, 0.055, 0.205, 0.035, -0.4, 0.04, 0.055, k ? 2 : 4);
      },
      5000,
    ],
    [(m, k) => round3(m, 0.1, -0.1, 0.03, k ? 3 : 8), 600],
  ].map(([f, cap]) =>
    [0, 1].map((k) => {
      const m = new Mesh3();
      f(m, k);
      const g = m.geo(),
        i = new THREE.InstancedMesh(g, MAT.瓦当, cap);
      i.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      i.count = 0;
      i.frustumCulled = false;
      i.receiveShadow = true;
      i.matrixAutoUpdate = false;
      scene.add(i);
      return i;
    }),
  ),
];
let names = new Set(),
  tint = [];
const cells = new Map(),
  at = new THREE.Vector3(1e9, 0, 0),
  deg = (byte) => (((byte << 24) >> 24) / 180) * PI;
let stale = false;
export async function load() {
  const d = await (await fetch('data/edges.json')).json();
  names = new Set(d.cells);
  tint = d.tint.map(col);
}
function read(key, a, b) {
  const c = {};
  cells.set(key, c);
  gunzip(`e_${key}.gz`).then((u) => {
    const v = new DataView(u.buffer),
      n = (u.length - 4) / 12,
      y0 = v.getFloat32(0, true);
    Object.assign(c, { n, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), u });
    for (let i = 0, o = 4; i < n; i++, o += 12) {
      c.x[i] = (a + 0.5) * SIZE + v.getInt16(o, true) * UNIT;
      c.z[i] = (b + 0.5) * SIZE + v.getInt16(o + 4, true) * UNIT;
      c.y[i] = displacedHeight(c.x[i],c.z[i],y0 + v.getInt16(o + 2, true) * UNIT);
    }
    stale = true;
  });
}
const M = new THREE.Matrix4(),
  E = new THREE.Euler();
export function tick(eye) {
  // eye = カメラの位置
  const R = EAVES.reach;
  if (!stale && at.distanceTo(eye) < EAVES.step) return;
  at.copy(eye);
  stale = false;
  const near = new Set(),
    n = KINDS.map(() => [0, 0]);
  for (let a = floor((eye.x - R) / SIZE); a <= floor((eye.x + R) / SIZE); a++)
    for (let b = floor((eye.z - R) / SIZE); b <= floor((eye.z + R) / SIZE); b++) {
      const key = a + '_' + b;
      if (!names.has(key)) continue;
      near.add(key);
      const c = cells.get(key);
      if (!c) read(key, a, b);
      else if (c.n)
        for (let i = 0; i < c.n; i++) {
          const dx = c.x[i] - eye.x,
            dz = c.z[i] - eye.z;
          if (dx > R || dx < -R || dz > R || dz < -R) continue;
          const d = hypot(dx, dz, c.y[i] - eye.y);
          if (d > R) continue;
          const o = 4 + i * 12,
            k = c.u[o + 9],
            l = d < EAVES.fine ? 0 : 1,
            m = KINDS[k][l],
            j = n[k][l];
          if (j >= m.instanceMatrix.count) continue;
          n[k][l]++;
          const yaw = (c.u[o + 6] / 128) * PI;
          M.makeRotationFromEuler(E.set(deg(c.u[o + 7]), yaw, deg(c.u[o + 8]), 'YXZ')).setPosition(c.x[i], c.y[i], c.z[i]);
          M.toArray(m.instanceMatrix.array, j * 16);
          tint[c.u[o + 10]].toArray(m.instanceColor.array, j * 3);
        }
    }
  for (const key of cells.keys()) if (!near.has(key)) cells.delete(key);
  KINDS.forEach((ms, k) =>
    ms.forEach((m, l) => {
      m.count = n[k][l];
      m.visible = m.count > 0;
      for (const b of [m.instanceMatrix, m.instanceColor]) {
        b.clearUpdateRanges();
        b.addUpdateRange(0, m.count * b.itemSize);
        b.needsUpdate = m.count > 0;
      }
    }),
  );
}
export const busy = () => [...cells.values()].some((c) => !c.u) || stale;
