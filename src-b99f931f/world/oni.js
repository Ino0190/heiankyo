import { THREE, sin, cos, PI, abs, min, max, hypot, clamp, col } from '../core/core.js';
import { gunzip } from '../core/core.js';
import { MAT } from '../presentation/materials.js';
import { scene } from '../presentation/scatter.js';
/* 鬼瓦の顔。板は建物のタイルに入っていて、ここでは近くの板の前に浮き彫りを1枚ずつ付ける。
   置き場所は data/oni.gz（tools/ornaments.py の write() と対）。
   平安時代の形：上が丸い板、まわりに珠文、大きく開いた口は下の端で切れて下あごが無い */
const REACH = 55,
  CAP = 80;
const S = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  },
  bump = (x, y, cx, cy, rx, ry) => max(0, 1 - ((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2) ** 0.5,
  band = (d, r) => max(0, 1 - (d / r) ** 2) ** 0.5;
// 輪郭（幅2、高さ1）の、へりからの距離のめやす。0=へり
const inside = (x, y) => (y < 0.52 ? 1 - abs(x) : 1 - hypot(x, (y - 0.52) / 0.48));
function relief(x, y) {
  // 左右対称。返すのは板からの高さ（幅の半分を1とする）
  const X = abs(x),
    e = inside(x, y);
  let h = 0.05 * S(0, 0.03, e);
  h += 0.09 * band(e - 0.045, 0.04); // 外のへり
  const a = y < 0.52 ? 1.5708 + (0.52 - y) * 1.9 : Math.atan2(X, (y - 0.52) / 0.48),
    b = (a / 0.2 + 0.5) % 1;
  h = max(h, 0.05 + 0.1 * bump((b - 0.5) * 0.2, e, 0, 0.15, 0.062, 0.05)); // 珠文
  h = max(h, 0.05 + 0.06 * band(e - 0.235, 0.028));
  if (e < 0.25) return h;
  const f = S(0.25, 0.42, e);
  h = 0.06 + 0.1 * f; // 顔のふくらみ
  h = max(h, 0.1 + 0.2 * bump(X, y, 0.46, 0.45, 0.2, 0.13)); // ほお
  h += 0.05 * band((((X - 0.1) * 9 + y * 7) % 1) - 0.5, 0.35) * S(0.6, 0.72, y) * S(0.34, 0.24, X); // 眉間のしわ
  const by = 0.71 + 0.13 * sin(X * 3.4 - 0.25);
  h = max(h, 0.1 + 0.27 * band(y - by, 0.055 + 0.03 * X) * S(0.06, 0.16, X) * S(0.7, 0.6, X)); // 眉
  const eye = hypot((X - 0.31) / 0.17, (y - 0.625) / 0.085);
  h = eye < 1.35 ? min(h, 0.08) : h;
  h = max(h, 0.08 + 0.21 * max(0, 1 - eye * eye) ** 0.5); // 目玉
  h -= 0.07 * S(0.4, 0.2, eye);
  h = max(h, 0.1 + 0.36 * bump(X, y, 0, 0.5, 0.19, 0.1), 0.1 + 0.28 * bump(X, y, 0.16, 0.475, 0.1, 0.06)); // 鼻
  h = max(h, 0.1 + 0.24 * band(X, 0.09) * S(0.46, 0.52, y) * S(0.76, 0.66, y));
  const my = 0.4 - 0.1 * (X / 0.6) ** 2,
    m = min(my - y, (0.6 - X) * 0.6); // 口。下の端まで開いている
  h = max(h, 0.1 + 0.2 * band(m + 0.02, 0.035)); // くちびる
  if (m > 0.012) {
    h = 0.0;
    const t = (X / 0.13 + 0.5) % 1;
    if (X < 0.33) h = max(h, 0.2 * band(t - 0.5, 0.46) * S(0.1, 0.075, m)); // 上の歯
    const w = 0.075 * (1 - m / 0.27);
    if (w > 0) h = max(h, 0.3 * band(X - 0.42 - m * 0.1, w)); // 牙
  }
  h += 0.05 * band(((y * 9 + X * 5) % 1) - 0.5, 0.3) * S(0.6, 0.66, X) * S(0.5, 0.4, y); // ひげ
  return h;
}
function face(nx, ny) {
  const p = [],
    q = [],
    c = [],
    ix = [],
    at = (u, v) => {
      const y = v,
        half = y < 0.52 ? 1 : Math.sqrt(max(0, 1 - ((y - 0.52) / 0.48) ** 2));
      return [u * half, y];
    };
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const [x, y] = at((i / nx) * 2 - 1, j / ny),
        h = relief(x, y),
        k = 0.012,
        gx = (relief(x + k, y) - relief(x - k, y)) / (2 * k),
        gy = (relief(x, y + k / 2) - relief(x, y - k / 2)) / k / 2.3, // 高さ1は幅の半分のおよそ2.3倍
        l = hypot(gx, gy, 1),
        lap = relief(x + 0.05, y) + relief(x - 0.05, y) + relief(x, y + 0.025) + relief(x, y - 0.025) - 4 * h,
        s = clamp(1 - lap * 1.6, 0.45, 1.15); // くぼみは暗い
      p.push(x / 2, y, h / 2);
      q.push(-gx / l, -gy / l, 1 / l);
      c.push(s, s, s);
      if (i < nx && j < ny) {
        const o = j * (nx + 1) + i;
        ix.push(o, o + 1, o + nx + 2, o, o + nx + 2, o + nx + 1);
      }
    }
  const g = new THREE.BufferGeometry(),
    set = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
  set('position', p, 3);
  set('normal', q, 3);
  set('color', c, 3);
  set('uv', new Array((p.length / 3) * 2).fill(0), 2);
  set('aM', new Array(p.length / 3).fill(0), 1);
  g.setIndex(ix);
  return g;
}
const LEVELS = [
  [44, 52, 16],
  [22, 26, REACH],
].map(([nx, ny, far]) => {
  const m = new THREE.InstancedMesh(face(nx, ny), MAT.瓦当, CAP);
  m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
  m.count = 0;
  m.frustumCulled = false;
  m.receiveShadow = true;
  m.matrixAutoUpdate = false;
  m.userData.far = far;
  scene.add(m);
  return m;
});
let all = new Float32Array(0),
  tint = [];
export async function load() {
  tint = (await (await fetch('data/edges.json')).json()).tint.map(col);
  all = new Float32Array((await gunzip('oni.gz')).buffer);
}
const at = new THREE.Vector3(1e9, 0, 0),
  M = new THREE.Matrix4(),
  X = new THREE.Vector3(),
  Y = new THREE.Vector3(),
  Z = new THREE.Vector3();
export function tick(eye) {
  if (at.distanceTo(eye) < 2) return;
  at.copy(eye);
  for (const m of LEVELS) m.count = 0;
  for (let i = 0; i < all.length; i += 10) {
    const d = hypot(all[i] - eye.x, all[i + 1] - eye.y, all[i + 2] - eye.z);
    if (d > REACH) continue;
    const m = LEVELS[d < LEVELS[0].userData.far ? 0 : 1];
    if (m.count >= CAP) continue;
    const [bx, by, bz, tx, ty, tz, w, h, t, c] = all.subarray(i, i + 10);
    Z.set(tx, ty, tz).normalize();
    X.set(tz, 0, -tx).normalize();
    Y.crossVectors(Z, X);
    M.makeBasis(X.multiplyScalar(w), Y.multiplyScalar(h), Z.clone().multiplyScalar(w * 0.8)).setPosition(bx + Z.x * t, by + Z.y * t, bz + Z.z * t);
    m.setMatrixAt(m.count, M);
    m.setColorAt(m.count++, tint[c]);
  }
  for (const m of LEVELS) {
    m.visible = m.count > 0;
    m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
  }
}
