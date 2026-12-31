import { displacedHeight } from './raised-floors.js';
import { THREE, sin, cos, PI, floor, hypot, col } from '../core/core.js';
import { gunzip } from '../core/core.js';
import { EAVES } from '../core/ledger.js';
import { MAT } from '../presentation/materials.js';
import { scene } from '../presentation/scatter.js';
/* 丸瓦の列。軒から棟まで、屋根の反りにそって通す。折れ線は data/r_*.gz（tools/rows.py が今の版の屋根を切ったもの）。
   線分1本を、長さ1の半円筒1つで描く。EAVES.reach より遠くは materials.js の瓦の模様だけになる */
const SIZE = 240,
  UNIT = SIZE / 20000,
  PITCH = 0.3,
  R = 0.078, // 軒丸瓦の胴（eaves.js）と同じ太さ
  LIFT = 0.035;
function tube(seg) {
  const p = [],
    n = [],
    ix = [],
    from = -0.55;
  for (let i = 0; i <= seg; i++) {
    const t = from + ((PI - 2 * from) * i) / seg;
    for (const z of [0, 1]) {
      p.push(R * cos(t), R * sin(t), z);
      n.push(cos(t), sin(t), 0);
    }
    if (i < seg) ix.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const g = new THREE.BufferGeometry(),
    set = (k, a, s) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
  set('position', p, 3);
  set('normal', n, 3);
  set('uv', new Array((p.length / 3) * 2).fill(0), 2);
  set('color', new Array(p.length).fill(1), 3);
  set('aM', new Array(p.length / 3).fill(0), 1);
  g.setIndex(ix);
  return g;
}
const LEVELS = [
  [tube(8), 9000],
  [tube(4), 40000],
].map(([g, cap]) => {
  const m = new THREE.InstancedMesh(g, MAT.丸瓦, cap);
  g.setAttribute('iS', new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2));
  m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
  m.count = 0;
  m.frustumCulled = false;
  m.receiveShadow = true;
  m.matrixAutoUpdate = false;
  scene.add(m);
  return m;
});
let names = new Set(),
  tint = [],
  stale = false;
const cells = new Map(),
  at = new THREE.Vector3(1e9, 0, 0);
export async function load() {
  const d = await (await fetch('data/edges.json')).json();
  names = new Set(d.rows);
  tint = d.tint.map(col);
}
// 形式は tools/rows.py の write() と対。線分ごとに [始点3, 終点3, 軒からの距離, 色] へほどく
function unpack(b, a0, b0) {
  const v = new DataView(b.buffer),
    nr = v.getUint32(0, true),
    np = v.getUint32(4, true),
    y0 = v.getFloat32(8, true);
  let o = 12;
  const dir = b.subarray(o, (o += nr)),
    c = b.subarray(o, (o += nr)),
    len = b.subarray(o, (o += nr));
  const wide = (n) => {
    const r = new Int32Array(n);
    for (let i = 0; i < n; i++) r[i] = b[o + i] | (b[o + n + i] << 8) | (b[o + n * 2 + i] << 16) | (b[o + n * 3 + i] << 24);
    o += n * 4;
    return r;
  };
  const dk = wide(nr),
    dv = wide(np),
    dy = wide(np),
    S = new Float32Array((np - nr) * 8),
    cx = (a0 + 0.5) * SIZE,
    cz = (b0 + 0.5) * SIZE;
  for (let r = 0, i = 0, w = 0, k = 0, v0 = 0, h0 = 0; r < nr; r++) {
    k += dk[r];
    const u = k * PITCH + PITCH / 2,
      z = dir[r] < 2; // 流れが南北
    let p,
      s = 0,
      vv = 0,
      hh = 0;
    for (let j = 0; j < len[r]; j++, i++) {
      if (j) ((vv += dv[i]), (hh += dy[i]));
      else ((vv = v0 += dv[i]), (hh = h0 += dy[i]));
      const y = y0 + hh * UNIT,
        q = z ? [u, y, cz + vv * UNIT] : [cx + vv * UNIT, y, u];
      q[1]=displacedHeight(q[0],q[2],q[1]);
      if (j) {
        S.set([...p, ...q, s, c[r]], w);
        s += hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
        w += 8;
      }
      p = q;
    }
  }
  return S;
}
function read(key, a, b) {
  const c = {};
  cells.set(key, c);
  gunzip(`r_${key}.gz`).then((u) => {
    c.s = unpack(u, a, b);
    stale = true;
  });
}
export function tick(eye) {
  const far = EAVES.reach;
  if (!stale && at.distanceTo(eye) < EAVES.step) return;
  at.copy(eye);
  stale = false;
  const near = new Set(),
    n = [0, 0],
    edge = far + 20; // 列は隣のマスへ伸びる
  for (let a = floor((eye.x - edge) / SIZE); a <= floor((eye.x + edge) / SIZE); a++)
    for (let b = floor((eye.z - edge) / SIZE); b <= floor((eye.z + edge) / SIZE); b++) {
      const key = a + '_' + b;
      if (!names.has(key)) continue;
      near.add(key);
      const c = cells.get(key);
      if (!c) read(key, a, b);
      else if (c.s) for (let i = 0; i < c.s.length; i += 8) place(c.s, i, eye, far, n);
    }
  for (const key of cells.keys()) if (!near.has(key)) cells.delete(key);
  LEVELS.forEach((m, l) => {
    m.count = n[l];
    m.visible = m.count > 0;
    for (const b of [m.instanceMatrix, m.instanceColor, m.geometry.attributes.iS]) {
      b.clearUpdateRanges();
      b.addUpdateRange(0, m.count * b.itemSize);
      b.needsUpdate = m.count > 0;
    }
  });
}
function place(s, i, eye, far, n) {
  const mx = (s[i] + s[i + 3]) / 2 - eye.x,
    mz = (s[i + 2] + s[i + 5]) / 2 - eye.z;
  if (mx > far || mx < -far || mz > far || mz < -far) return;
  const d = hypot(mx, mz, (s[i + 1] + s[i + 4]) / 2 - eye.y);
  if (d > far) return;
  const l = d < EAVES.fine ? 0 : 1,
    m = LEVELS[l],
    j = n[l];
  if (j >= m.instanceMatrix.count) return;
  n[l]++;
  const x = s[i + 3] - s[i],
    y = s[i + 4] - s[i + 1],
    z = s[i + 5] - s[i + 2],
    L = hypot(x, y, z),
    h = hypot(x, z),
    e = m.instanceMatrix.array,
    o = j * 16;
  // 列=[横, 面に垂直な上, 線分] の行列
  e[o] = z / h;
  e[o + 1] = 0;
  e[o + 2] = -x / h;
  e[o + 4] = (-x * y) / (h * L);
  e[o + 5] = h / L;
  e[o + 6] = (-z * y) / (h * L);
  e[o + 8] = x;
  e[o + 9] = y;
  e[o + 10] = z;
  e[o + 12] = s[i];
  e[o + 13] = s[i + 1] + LIFT;
  e[o + 14] = s[i + 2];
  e[o + 15] = 1;
  m.geometry.attributes.iS.array[j * 2] = s[i + 6];
  m.geometry.attributes.iS.array[j * 2 + 1] = L;
  tint[s[i + 7]].toArray(m.instanceColor.array, j * 3);
}
export const busy = () => stale || [...cells.values()].some((c) => !c.s);
