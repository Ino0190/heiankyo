import { THREE, sin, cos, floor, PI, min } from '../core/core.js';
import * as clock from '../environment/clock.js';
import { MAT } from '../presentation/materials.js';
import { scene } from '../presentation/scatter.js';
import { Y } from './terrain.js';
import { floorAt, wallAt } from './solid.js';
import { openAt } from './water.js';
import { tuft } from './plants.js';
/* 足もとの草と野の花：塀や家の際に草と小石、その間に季節の花が咲く。歩いている時、12m までだけ描く
   花の種類・咲く日・丈・色は今の版の HEIAN_WILDFLOWERS、草の間合いは HEIAN_WALLFOOT のまま（長さは m に直した）
   塀の際は、歩ける床の表（solid.js）から、壁の隣の空いたマスをさがす */
const NEAR = 12,
  STEP = 2.4, // これだけ動いたら植え直す
  MAX = { grass: 3000, stem: 900, head: 2600, stone: 700 };
// [名, 咲き始め, 満開, 散り始め, 終わり（年の日）, 色, 丈, 花の大きさ, 数, 広がり, 咲きやすさ]
const FLOWER = [
  ['壺すみれ', 18, 30, 82, 98, 8019656, 2.2, 0.5, 1, 0, 1], ['蒲公英', 22, 36, 88, 104, 15912750, 2.6, 0.6, 1, 0, 1], ['薺', 12, 26, 70, 86, 16052970, 3.4, 0.24, 4, 0.5, 0.8], ['昼顔', 104, 118, 188, 204, 15974352, 2.4, 0.65, 1, 0, 0.7],
  ['撫子', 112, 126, 248, 264, 15300766, 4.2, 0.55, 1, 0, 0.6], ['露草', 150, 164, 234, 250, 4025824, 3.4, 0.45, 2, 0.4, 1], ['女郎花', 196, 210, 260, 274, 15255606, 9, 0.26, 6, 0.7, 0.3], ['桔梗', 186, 200, 248, 262, 6707410, 6, 0.6, 1, 0, 0.3],
  ['藤袴', 206, 220, 264, 278, 13279956, 10, 0.3, 6, 0.7, 0.2], ['萩', 200, 212, 258, 272, 12605583, 10, 0.24, 8, 2.4, 0.5], ['野菊', 246, 256, 294, 306, 14867698, 4.4, 0.5, 2, 0.6, 1], ['竜胆', 254, 264, 298, 310, 5198532, 3.6, 0.5, 2, 0.4, 0.4],
];
const ramp = (d, a, b) => ((d = min(1, Math.max(0, (d - a) / (b - a)))), d * d * (3 - 2 * d)),
  h = (x, z, k) => {
    const v = sin(x * 129.898 + z * 782.33 + k * 37.719) * 43758.5453;
    return v - floor(v);
  };
let M = null,
  at = null,
  day = -1,
  kinds = {};
function make(g, mat, n) {
  const m = new THREE.InstancedMesh(g, mat, n);
  m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
  m.count = 0;
  m.frustumCulled = m.matrixAutoUpdate = false;
  m.receiveShadow = true;
  scene.add(m);
  return m;
}
function build() {
  const lam = () => new THREE.MeshLambertMaterial({ side: 2 });
  M = {
    grass: make(tuft(7).geo(), MAT.草, MAX.grass),
    stem: make(new THREE.CylinderGeometry(0.005, 0.007, 1, 4, 1, true).translate(0, 0.5, 0), lam(), MAX.stem),
    head: make(new THREE.IcosahedronGeometry(1, 1).scale(1, 0.55, 1), lam(), MAX.head),
    stone: make(new THREE.IcosahedronGeometry(1, 0), lam(), MAX.stone),
  };
}
const M4 = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  E = new THREE.Euler(),
  V = new THREE.Vector3(),
  P = new THREE.Vector3(),
  S = new THREE.Vector3(),
  C = new THREE.Color();
function put(m, x, y, z, s, c) {
  if (m.count >= m.instanceMatrix.count) return;
  M4.compose(P.set(x, y, z), Q, S.set(...s)).toArray(m.instanceMatrix.array, m.count * 16);
  c.toArray(m.instanceColor.array, m.count++ * 3);
}
const free = (x, z) => !wallAt(x, z) && !openAt(x, z) && floorAt(x, z) < 0.05;
function flower(x, z, y, live) {
  let tot = 0;
  for (const [b, f] of live) tot += b * f[10];
  let r = h(x, z, 21) * tot,
    got = live[0];
  for (const q of live) if ((r -= q[0] * q[1][10]) <= 0) { got = q; break; }
  const [b, f] = got;
  if (h(x, z, 22) > b) return;
  const a = h(x, z, 23) * 2 * PI,
    tall = f[6] * 0.1 * (0.75 + h(x, z, 25) * 0.5) * (0.55 + 0.45 * b),
    size = f[7] * 0.16 * (0.85 + h(x, z, 26) * 0.3),
    n = f[8];
  for (let j = 0; j < n; j++) {
    const ja = a + j * 2.4,
      jr = n > 1 ? f[9] * 0.1 * (0.3 + 0.7 * h(x, z, 30 + j)) : 0,
      sx = x + cos(ja) * jr,
      sz = z + sin(ja) * jr,
      sh = tall * (n > 1 ? 0.7 + 0.3 * h(sx, sz, 40 + j) : 1),
      lean = n > 1 && f[9] > 1 ? 0.35 : 0.12;
    Q.setFromEuler(E.set((h(sx, sz, 41) - 0.5) * lean, ja, (h(sx, sz, 42) - 0.5) * lean));
    put(M.stem, sx, y, sz, [1, sh, 1], C.setHex(6265404));
    V.set(0, sh, 0).applyQuaternion(Q);
    put(M.head, sx + V.x, y + V.y, sz + V.z, [size, size, size], C.setHex(f[5]).offsetHSL((h(sx, sz, 43) - 0.5) * 0.03, 0, (h(sx, sz, 44) - 0.5) * 0.08));
  }
  kinds[f[0]] = (kinds[f[0]] || 0) + 1;
}
export function tick(eye) {
  const on = eye.walk && !eye.room && (eye.y == null || eye.low);
  if (M) for (const k in M) M[k].visible = !!on;
  const d = clock.now().doy;
  if (!on || (at && d === day && Math.abs(eye.x - at[0]) < STEP && Math.abs(eye.z - at[1]) < STEP)) return;
  if (!wallAt.ready(eye.x, eye.z)) return; // 床の表が届いてから
  if (!M) build();
  at = [eye.x, eye.z];
  day = d;
  kinds = {};
  for (const k in M) M[k].count = 0;
  const live = FLOWER.map((f) => [ramp(d, f[1], f[2]) * (1 - ramp(d, f[3], f[4])), f]).filter(([b]) => b > 0.04),
    cold = clock.now().snow ? 1 : 0;
  // 0.5m のマスを見て回り、壁の隣の空いた所に、壁に寄せて植える
  for (let i = floor((eye.x - NEAR) * 2); i <= (eye.x + NEAR) * 2; i++)
    for (let j = floor((eye.z - NEAR) * 2); j <= (eye.z + NEAR) * 2; j++) {
      const x = i / 2 + 0.25,
        z = j / 2 + 0.25,
        dx = x - eye.x,
        dz = z - eye.z;
      if (dx * dx + dz * dz > NEAR * NEAR || !free(x, z)) continue;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!wallAt(x + a * 0.5, z + b * 0.5) || openAt(x + a * 0.5, z + b * 0.5)) continue;
        for (let k = 0; k < 2; k++) {
          const o = h(x + a, z + b, k + 1), // 壁からの離れ（0〜1）
            s = (h(x + a, z + b, k + 5) - 0.5) * 0.5,
            px = x + a * (0.22 - o * 0.3) + b * s,
            pz = z + b * (0.22 - o * 0.3) + a * s,
            y = Y(px, pz) + floorAt(px, pz);
          Q.setFromAxisAngle(V.set(0, 1, 0), h(px, pz, 5) * 2 * PI);
          if (h(px, pz, 3) < 0.72 * (1 - 0.6 * o) && !cold) {
            const q = 0.5 + h(px, pz, 4) * 0.45;
            put(M.grass, px, y, pz, [q, q * (0.6 + h(px, pz, 6) * 0.5), q], C.setRGB(0.86 + 0.24 * h(px, pz, 7), 0.9 + 0.16 * h(px, pz, 8), 0.74));
            if (live.length && h(px, pz, 20) * 3 < 1) flower(px + cos(o * 6) * 0.2 - a * 0.2, pz + sin(o * 6) * 0.2 - b * 0.2, y, live);
          } else if (h(px, pz, 9) < 0.14) {
            const q = 0.03 + h(px, pz, 7) * 0.05;
            put(M.stone, px, y + q * 0.2, pz, [q * (1 + h(px, pz, 11) * 0.5), q * 0.5, q], C.setHSL(0.07 + h(px, pz, 10) * 0.05, 0.12, 0.27 + h(px, pz, 12) * 0.13));
          }
        }
      }
    }
  for (const k in M) M[k].instanceMatrix.needsUpdate = M[k].instanceColor.needsUpdate = true;
}
export const info = () => M && { ...Object.fromEntries(Object.entries(M).map(([k, m]) => [k, m.count])), kinds };
