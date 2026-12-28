import { THREE, sin, cos, hypot, abs, min, PI, hash, gunzip } from '../core/core.js';
import { MAT } from '../presentation/materials.js';
import { scene } from '../presentation/scatter.js';
import { U } from '../environment/air.js';
import { standY } from '../people/body.js';
import { wallAt } from './solid.js';
import * as props from './props.js';
/* 生きて動く牛：近くにいる牛舎の牛を、草をはむ・立つ・反すうする・寝る・囲いの中を歩く牛に入れ替える（今の版の heianLiveOx。動きの式と割合はそのまま）
   形は、今の版の牛を胴・首・尾・脚（上下）に分けて書き出した data/ushi.bin.gz（tools/export_odou.mjs）。遠くの牛は、これまでどおり props.js が動かない形で描く
   形ごとに InstancedMesh が1つなので、描く回数は「毛の色の数×11」まで */
const POOL = 8,
  NEAR = 38, // ここまで近い牛を動かす
  SWAP = 46, // ここまで離れたら、動かない牛へ戻す
  DOWN = 2.4, // 寝る・起きるのにかかる秒
  WALK = 0.32; // 歩く速さ(m/秒)
let D = null,
  shape = null, // Float32Array
  next = 0;
const live = [],
  kinds = []; // 毛の色ごとの { mesh:[部品] }
export async function load() {
  const [d, b] = await Promise.all([(await fetch('data/ushi.json')).json(), gunzip('ushi.bin.gz')]);
  shape = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
  d.list = d.list.map(([x, z, rot, s, coat, cart, px, pz, hw, hd, pr], i) => ({ i, x, z, rot, s, coat, cart: !!cart, pen: hw ? { x: px, z: pz, hw, hd, rot: pr } : null }));
  D = d;
}
function kindOf(c) {
  if (kinds[c]) return kinds[c];
  return (kinds[c] = D.coats[c].parts.map((p) => {
    const g = new THREE.BufferGeometry(),
      b = new THREE.InterleavedBuffer(shape.subarray(p.from * 9, (p.from + p.n) * 9), 9);
    ['position', 'normal', 'color'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(b, 3, i * 3)));
    g.setAttribute('aM', new THREE.Float32BufferAttribute(new Float32Array(p.n), 1));
    const m = new THREE.InstancedMesh(g, MAT.小物, POOL);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(POOL * 3).fill(1), 3);
    Object.assign(m, { count: 0, castShadow: true, receiveShadow: true, frustumCulled: false, matrixAutoUpdate: false });
    scene.add(m);
    return { m, p };
  }));
}
const rnd = Math.random;
function pick(L, first) {
  const r = rnd();
  let st;
  if (first) st = !L.o.cart && r < 0.3 ? 'lie' : r < 0.62 ? 'graze' : 'stand';
  else if (L.st === 'lie') st = r < 0.45 ? 'lie' : 'stand';
  else st = r < 0.3 ? 'graze' : r < 0.52 ? 'stand' : !L.o.cart && r < 0.72 ? 'walk' : !L.o.cart && r < 0.88 ? 'lie' : 'chew';
  L.t = 0;
  L.goal = null;
  if (st === 'walk') {
    const p = L.o.pen;
    if (!p) st = 'stand';
    else {
      const u = (rnd() - 0.5) * 2 * p.hw * 0.7,
        v = (rnd() - 0.5) * 2 * p.hd * 0.6,
        c = cos(p.rot),
        s = sin(p.rot),
        x = p.x + c * u + s * v,
        z = p.z - s * u + c * v;
      // 途中に柱や飼い葉桶、ほかの牛がある向きへは歩かない
      let ok = !live.some((q) => q !== L && hypot(q.x - x, q.z - z) < 2);
      for (let i = 1; i <= 8 && ok; i++) ok = !wallAt(L.x + ((x - L.x) * i) / 8, L.z + ((z - L.z) * i) / 8);
      if (ok) L.goal = { x, z };
      else st = 'chew';
    }
  }
  L.st = st;
  L.dur = st === 'lie' ? 25 + rnd() * 50 : st === 'walk' ? 6 + rnd() * 6 : 6 + rnd() * 12;
}
function step(L, dt, T) {
  L.t += dt;
  if (L.t > L.dur) pick(L, false);
  const to = L.st === 'lie' ? 1 : 0;
  L.lie += Math.sign(to - L.lie) * min(abs(to - L.lie), dt / DOWN);
  L.moving = false;
  if (L.st === 'walk' && L.goal && L.lie < 0.05) {
    const dx = L.goal.x - L.x,
      dz = L.goal.z - L.z;
    if (hypot(dx, dz) > 0.15) {
      const want = Math.atan2(-dx, -dz),
        d = Math.atan2(sin(want - L.h), cos(want - L.h));
      L.h += Math.sign(d) * min(abs(d), dt * 0.9);
      L.moving = true;
      if (abs(d) < 0.5) (L.x -= sin(L.h) * WALK * dt), (L.z -= cos(L.h) * WALK * dt);
    } else L.t = L.dur;
    L.step += dt * 3.4;
  }
  const graze = L.st === 'graze' && L.lie < 0.1,
    look = L.st === 'stand' ? sin(T * 0.4 + L.seed * 9) * 0.4 : 0,
    chews = graze || L.st === 'chew' || L.lie > 0.5;
  L.hx += ((graze ? -0.95 : L.lie > 0.5 ? -0.15 : 0) - L.hx) * min(1, dt * 1.5);
  L.hy += (look - L.hy) * min(1, dt * 1.2);
  L.neck = [L.hx + (chews ? sin(T * 6 + L.seed * 5) * 0.05 : 0), L.hy, chews && !graze ? sin(T * 3.1) * 0.05 : 0];
  L.tailT += dt * (1.2 + (sin(T * 0.23 + L.seed * 7) > 0.75 ? 5 : 0));
}
const R = new THREE.Matrix4(),
  A = new THREE.Matrix4(),
  B = new THREE.Matrix4(),
  E = new THREE.Euler(),
  Q = new THREE.Quaternion(),
  P = new THREE.Vector3(),
  S = new THREE.Vector3(),
  ONE = new THREE.Vector3(1, 1, 1),
  Y = new THREE.Vector3(0, 1, 0);
const local = (at, rx, ry, rz) => A.compose(P.set(...at), Q.setFromEuler(E.set(rx, ry, rz)), ONE);
function place(L, T) {
  const K = kindOf(L.o.coat),
    f = L.lie,
    legs = [];
  let y = L.moving ? abs(sin(L.step * 2)) * 0.012 : -0.44 * f + (L.o.cart || f > 0.5 ? 0 : sin(T * 0.7 + L.seed * 9) * 0.008),
    roll = !L.moving && L.st === 'stand' ? sin(T * 0.31 + L.seed * 5) * 0.02 : 0;
  R.compose(P.set(L.x, standY(L.x, L.z), L.z), Q.setFromAxisAngle(Y, L.h), S.setScalar(L.o.s));
  R.multiply(local([0, y, 0], 0, 0, roll));
  for (const { m, p } of K) {
    const i = m.count++;
    let M = R;
    if (p.name === 'neck') M = B.multiplyMatrices(R, local(p.at, ...L.neck));
    else if (p.name === 'tail') M = B.multiplyMatrices(R, local(p.at, 0.1, 0, sin(L.tailT) * 0.35));
    else if (p.name.startsWith('leg')) {
      const s = L.step + p.phase,
        a = L.moving ? sin(s) * 0.28 : p.hind ? 1.2 * f : 0.3 * f,
        flex = Math.max(0, cos(s)) * (p.hind ? 0.55 : 0.75),
        k = L.moving ? (p.hind ? flex : -flex) : p.hind ? -2.4 * f : -2.5 * f;
      M = new THREE.Matrix4().multiplyMatrices(R, local(p.at, a, 0, 0));
      legs[+p.name.slice(3)] = [M, k];
    } else if (p.name.startsWith('knee')) {
      const [W, k] = legs[+p.name.slice(4)];
      M = B.multiplyMatrices(W, local(p.at, k, 0, 0));
    }
    m.setMatrixAt(i, M);
  }
}
const drop = (L) => live.splice(live.indexOf(L), 1);
export function tick(now, dt, eye) {
  if (!D) return;
  const on = eye.walk && !eye.room;
  if (!on && !live.length) return;
  if (now > next || !on) {
    next = now + 600;
    const was = live.map((L) => L.o.i).join();
    for (const L of [...live]) if (!on || hypot(L.x - eye.x, L.z - eye.z) > SWAP) drop(L);
    if (on && live.length < POOL)
      for (const [o] of D.list
        .filter((o) => abs(o.x - eye.x) < NEAR && abs(o.z - eye.z) < NEAR && props.has(o) && !live.some((L) => L.o === o))
        .map((o) => [o, hypot(o.x - eye.x, o.z - eye.z)])
        .filter((q) => q[1] < NEAR)
        .sort((a, b) => a[1] - b[1])
        .slice(0, POOL - live.length)) {
        const L = { o, x: o.x, z: o.z, h: o.rot, st: null, t: 0, dur: 0, lie: 0, step: rnd() * 6, hx: 0, hy: 0, tailT: rnd() * 6, seed: hash(o.x, o.z), neck: [0, 0, 0] };
        live.push(L);
        pick(L, true);
        if (L.st === 'lie') L.lie = 1;
      }
    if (was !== live.map((L) => L.o.i).join()) props.leave(live.map((L) => L.o));
  }
  const T = U.uT.value;
  for (const k of kinds) if (k) for (const { m } of k) m.count = 0;
  for (const L of live) step(L, min(dt, 0.1), T), place(L, T);
  for (const k of kinds) if (k) for (const { m } of k) (m.visible = m.count > 0), (m.instanceMatrix.needsUpdate = true);
}
export const info = () => ({ all: D?.list.length, live: live.map((L) => [L.st, +L.x.toFixed(1), +L.z.toFixed(1), +L.lie.toFixed(2), D.coats[L.o.coat].kind]) });
export const now = () => live; // 検査用
export const list = () => D?.list || [];
