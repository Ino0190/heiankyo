import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col, bytes } from '../core/core.js';
import { screens } from './misu.js';
import { openFronts } from './shinden.js';
import { LOD } from '../core/ledger.js';
import { MAT } from '../presentation/materials.js';
import { refinedFigures } from '../presentation/cc0-textures.js';
import { scene } from '../presentation/scatter.js';
import { set as kage } from '../environment/kage.js';
/* 建物：data/ のタイルを、遠・中・近の3段で出し入れする。どの建物がどこにあるかは、このファイルは知らない
   遠 2_a_b … 960m四方。起動時に全部読み、ずっと出しておく。中には240mのマスが16個並び、近づいたマスだけ抜く
   中 1_a_b ／ 近 0_a_b … 240m四方。近づいたら読み、離れたら捨てる */
const SIZE = 240,
  N = 4,
  workers = [0, 1].map(() => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })),
  waiting = new Map();
let info,
  turn = 0;
const far = new Map(),
  cells = new Map();
for (const w of workers)
  w.onmessage = ({ data }) => {
    waiting.get(data.id)(data);
    waiting.delete(data.id);
  };
const read = (name) =>
  new Promise(async (ok) => {
    const id = turn++; // 読んでいる途中の区画を、離れてまた近づいて読み直すことがあるので、名前ではなく番号で受け取る
    waiting.set(id, ok);
    const buf = await bytes(`${name}.bin.gz`);
    workers[id % workers.length].postMessage({ id, name, buf, origin: info[name], replaceCarts: refinedFigures }, [buf]);
  });
async function mesh(name) {
  const d = await read(name),
    g = new THREE.BufferGeometry(),
    [x, y, z, unit, lo, hi] = info[name],
    half = (name[0] === '2' ? SIZE * N : SIZE) * 0.72;
  openFronts(info[name], d, name[0] === '2' ? SIZE * N / 2 : SIZE / 2);
  const p = new THREE.InterleavedBuffer(d.pos, 4),
    n = new THREE.InterleavedBuffer(d.nor, 4),
    c = new THREE.InterleavedBuffer(d.color, 4),
    at = (b, s, o, norm) => new THREE.InterleavedBufferAttribute(b, s, o, norm);
  g.setAttribute('position', at(p, 3, 0, false));
  g.setAttribute('aH', at(p, 1, 3, false));
  g.setAttribute('normal', at(n, 3, 0, true));
  g.setAttribute('aM', at(n, 1, 3, false));
  g.setAttribute('color', at(c, 3, 0, true));
  g.setIndex(new THREE.BufferAttribute(d.idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, ((lo + hi) / 2 - y) / unit, 0), hypot(half, (hi - lo) / 2) / unit);
  const m = new THREE.Mesh(g, MAT.建物);
  m.position.set(x, y, z);
  m.scale.setScalar(unit);
  m.castShadow = m.receiveShadow = true;
  m.updateMatrixWorld();
  m.matrixAutoUpdate = false;
  m.name = name;
  m.userData = d;
  trim(m, unit);
  scene.add(m);
  return m;
}
// ── 見えない分を描かない ── 目の画面と影の地図のそれぞれで、かかっている区切りの、始めから終わりまでだけを描く。形も絵も変わらない
const F = new THREE.Frustum(),
  PV = new THREE.Matrix4(),
  BOX = new THREE.Box3();
function trim(m, unit) {
  const g = m.geometry,
    P = m.userData.parts,
    pad = 1.5 / unit; // 頂点を少し動かす素材のぶん
  let full = [0, Infinity];
  const cut = (cam) => {
      full = [g.drawRange.start, g.drawRange.count];
      F.setFromProjectionMatrix(PV.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(m.matrixWorld));
      const hide = m.userData.hide;
      let at = 0,
        a = -1,
        z = 0;
      for (let i = 0; i < P.length; i += 8) {
        const n = P[i + 1];
        if (hide?.has(i >> 5) || !n) continue; // 遠い区画：16のマスを4つずつに分けてある。抜いたマスは詰めてある（hole）
        BOX.min.set(P[i + 2] - pad, P[i + 3] - pad, P[i + 4] - pad);
        BOX.max.set(P[i + 5] + pad, P[i + 6] + pad, P[i + 7] + pad);
        if (F.intersectsBox(BOX)) (a = a < 0 ? at : a), (z = at + n);
        at += n;
      }
      g.setDrawRange(max(0, a), a < 0 ? 0 : z - a);
    },
    back = () => g.setDrawRange(...full); // 測る線（story/fune.js）は、いつも全部を見る
  m.onBeforeRender = (R, s, cam) => cut(cam);
  m.onBeforeShadow = (R, o, cam, sc) => cut(sc);
  m.onAfterRender = m.onAfterShadow = back;
}
export async function load(progress) {
  info = await (await fetch('data/tiles.json')).json();
  scene.add(screens());
  const names = Object.keys(info).filter((n) => n[0] === '2');
  let done = 0;
  await Promise.all(
    names.map(async (n) => {
      const m = await mesh(n);
      const all = m.userData.idx.slice();
      shade(m, all);
      far.set(n, { m, all, hide: (m.userData.hide = new Set()) });
      progress?.(++done / names.length);
    }),
  );
}
// 遠い影を落とす形（environment/kage.js）。点は遠い形と分け合い、番号だけ、マスを抜いていない物を持つ
function shade(m, all) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', m.geometry.attributes.position);
  g.setIndex(new THREE.BufferAttribute(all, 1));
  g.boundingSphere = m.geometry.boundingSphere;
  const s = new THREE.Mesh(g);
  s.matrixAutoUpdate = false;
  s.matrix.copy(m.matrix);
  s.matrixWorld.copy(m.matrixWorld);
  kage.add(s);
}
function hole(a, b, on) {
  // 遠のタイルから、中・近に替わったマスを抜く／戻す
  const f = far.get(`2_${floor(a / N)}_${floor(b / N)}`);
  if (!f) return;
  const k = (b - floor(b / N) * N) * N + a - floor(a / N) * N;
  if (f.hide.has(k) === on) return;
  on ? f.hide.add(k) : f.hide.delete(k);
  const ix = f.m.geometry.index,
    r = f.m.userData.ranges;
  let n = 0;
  for (let i = 0; i < N * N; i++)
    if (!f.hide.has(i)) {
      ix.array.set(f.all.subarray(r[i * 2], r[i * 2] + r[i * 2 + 1]), n);
      n += r[i * 2 + 1];
    }
  ix.needsUpdate = true;
  f.m.geometry.setDrawRange(0, n);
}
// 200msおきに呼ばれる（main.js の tick.every）
// half＝足もとの影の地図の、幅の半分(m)。遠い段は mid より外にしか無いので、地図が狭い時は影を落とさせない（遠い影は environment/kage.js が受け持つ）
export function tick(now, eye, up, zoom, half = 1e9) {
  for (const f of far.values()) f.m.castShadow = half * 2.3 > LOD.mid;
  const R = LOD.mid * (1 + zoom * 0.8),
    k = Math.ceil(R / SIZE),
    ca = floor(eye.x / SIZE),
    cb = floor(eye.z / SIZE),
    seen = new Set();
  for (let a = ca - k; a <= ca + k; a++)
    for (let b = cb - k; b <= cb + k; b++) {
      const dx = max(a * SIZE - eye.x, 0, eye.x - (a + 1) * SIZE),
        dz = max(b * SIZE - eye.z, 0, eye.z - (b + 1) * SIZE),
        d = hypot(dx, dz, up),
        key = a + '_' + b;
      if (d > R || !('1_' + key in info)) continue;
      seen.add(key);
      let c = cells.get(key);
      if (!c) cells.set(key, (c = { a, b, lv: {} }));
      want(c, key, d < LOD.near ? 0 : 1, now);
    }
  for (const [key, c] of cells)
    if (!seen.has(key)) {
      for (const l in c.lv) if (c.lv[l].m) c.lv[l].m.visible = false;
      hole(c.a, c.b, false);
      if (now - c.used > 12000) {
        for (const l in c.lv) drop(c.lv[l]);
        cells.delete(key);
      }
    }
}
function drop(s) {
  s.dead = true;
  if (s.m) {
    scene.remove(s.m);
    s.m.geometry.dispose();
  }
}
function want(c, key, l, now) {
  c.used = now;
  const s = (c.lv[l] ??= start(l, key)),
    o = c.lv[1 - l];
  if (s.m) s.used = now;
  if (s.m) {
    s.m.visible = true;
    if (o?.m) {
      o.m.visible = false;
      if (now - (o.used || 0) > 12000) {
        drop(o);
        delete c.lv[1 - l];
      }
    }
    hole(c.a, c.b, true);
  } // 新しい段が届いてから替えるので、穴は空かない
  else if (o?.m) {
    o.m.visible = true;
  }
}
function start(l, key) {
  const s = {},
    n = l + '_' + key;
  if (!(n in info)) return s;
  mesh(n).then((m) => {
    m.visible = false;
    s.m = m;
    if (s.dead) drop(s);
  });
  return s;
}
export const busy = () => waiting.size;
export const has = (n) => info[n]?.[6];
