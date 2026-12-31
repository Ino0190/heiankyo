import { THREE, hypot, floor } from '../core/core.js';
import { gunzip } from '../core/core.js';
import { Y } from './terrain.js';
import { MAT } from '../presentation/materials.js';
import { scene } from '../presentation/scatter.js';
import * as clock from '../environment/clock.js';
/* 暮らしの小物（竈まわりの箱・薪・灰壺・籠・空地の積み物）と牛舎の牛。今の版の置き場所のまま（tools/bake_props.mjs → data/q_a_b.gz）。
   形は数種類しか無いので、形ごとに InstancedMesh を1つだけ作り、目のまわりのタイルの物を詰め直す（描く回数は形の数だけ）。
   道端のごみ・塵の山・小石、辻の祠、並木に繋いだ牛、薪炭の荷車、市の品もここ。市の品は、その市が開いている間だけ並べる（形の when）
   遠くでは描かない（形ごとの far。ごみ 28m・小物 90m・牛 60m・祠 160m）。歩ける床には入れない */
const SIZE = 240;
let S,
  have = new Set(),
  at = new THREE.Vector3(1e9, 0, 0);
const cells = new Map(), // 'a_b' → 読み終えた並び（Uint8Array）か null（読んでいる途中）
  meshes = [],
  M = new THREE.Matrix4(),
  P = new THREE.Vector3(),
  Q = new THREE.Quaternion(),
  Z = new THREE.Vector3(),
  C = new THREE.Color();
export async function load() {
  S = JSON.parse(new TextDecoder().decode(await gunzip('props.json.gz')));
  have = new Set(S.tiles);
  for (const s of S.shapes) {
    const ball = s.kind === 'niguruma' && /sphere/.test(s.name), // 荷車の車輪と炭俵は、角が目立つので、同じ大きさの細かい玉にする
      g = ball ? new THREE.SphereGeometry(Math.max(...s.p), 26, 16) : new THREE.BufferGeometry();
    if (!ball) {
      g.setAttribute('position', new THREE.Float32BufferAttribute(s.p, 3));
      if (s.i) g.setIndex(s.i);
      if (s.n) g.setAttribute('normal', new THREE.Float32BufferAttribute(s.n, 3));
      else g.computeVertexNormals();
    }
    const n = g.attributes.position.count;
    g.setAttribute('color', new THREE.Float32BufferAttribute((!ball && s.c) || new Float32Array(n * 3).fill(1), 3));
    g.setAttribute('aM', new THREE.Float32BufferAttribute(new Float32Array(n), 1));
    const m = new THREE.InstancedMesh(g, MAT.小物, 256);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(256 * 3).fill(1), 3);
    m.count = 0;
    m.castShadow = !s.flat;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    m.userData.far = s.far;
    reach = Math.max(reach, s.far + 5);
    scene.add(m);
    meshes.push(m);
  }
}
const grow = (i, need) => {
  const o = meshes[i];
  if (need <= o.instanceMatrix.count) return o;
  const cap = Math.ceil(need * 1.5),
    m = new THREE.InstancedMesh(o.geometry, o.material, cap);
  m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
  Object.assign(m, { castShadow: o.castShadow, receiveShadow: true, frustumCulled: false, matrixAutoUpdate: false });
  m.userData.far = o.userData.far;
  scene.remove(o);
  o.dispose();
  scene.add(m);
  return (meshes[i] = m);
};
// タイルの中を、30m 四方のまとまりに分ける。{ x, z＝北西の角(m), near, wide }。near＝遠くまで描かない形、wide＝それより遠くまで描く形。詰め直す時に、届かないまとまりを丸ごと飛ばせる
const EDGE = 95, // near の形を描く、いちばん遠い所
  PART = 8;
function blocks(u) {
  const v = new DataView(u.buffer, u.byteOffset, u.byteLength),
    out = [];
  for (let o = 0; o < u.byteLength; o += 20) {
    const i = floor((v.getUint16(o, true) / 65536) * PART),
      j = floor((v.getUint16(o + 2, true) / 65536) * PART),
      B = (out[j * PART + i] ??= { x: (i * SIZE) / PART, z: (j * SIZE) / PART, near: [], wide: [] });
    (S.shapes[u[o + 19]].far > EDGE ? B.wide : B.near).push(o);
  }
  return out.filter(Boolean);
}
let pending = false,
  reach = 95,
  open = ''; // いま開いている市
const selling = (m) => clock.on(m.slice(0, 4)) === true && clock.now().hour > 6.4 && clock.now().hour < 19; // 市の人が居る時刻（people/street.js の OPEN）と同じ
let left = []; // いま動いている牛（ushi.js）。ここでは描かない
export const leave = (l) => ((left = l), (pending = true));
// その場所の牛を、ここが描いているか
export function has(o) {
  if (o.held) return true;
  for (const c of cells.values()) {
    if (!c) continue;
    const v = new DataView(c.u.buffer, c.u.byteOffset, c.u.byteLength),
      X = (o.x / SIZE - c.a) * 65535,
      Z = (o.z / SIZE - c.b) * 65535;
    if (X < -9 || Z < -9 || X > 65544 || Z > 65544) continue;
    for (let k = 0; k < c.u.byteLength; k += 20) if (S.shapes[c.u[k + 19]].far === 60 && Math.abs(v.getUint16(k, true) - X) < 9 && Math.abs(v.getUint16(k + 2, true) - Z) < 9) return (o.held = true);
  }
  return false;
}
// 目が8m動いたら詰め直す（main.js の tick.every で 250ms おき）
export function tick(eye) {
  if (!S) return;
  const now = ['eastMarket', 'westMarket'].filter(selling).join();
  if (now !== open) (open = now), (pending = true);
  if (!pending && at.distanceTo(eye) < 8) return;
  pending = false;
  at.copy(eye);
  const R = reach,
    keep = new Set();
  for (let a = floor((eye.x - R) / SIZE); a <= floor((eye.x + R) / SIZE); a++)
    for (let b = floor((eye.z - R) / SIZE); b <= floor((eye.z + R) / SIZE); b++) {
      const k = a + '_' + b;
      if (!have.has(k)) continue;
      keep.add(k);
      if (!cells.has(k)) {
        cells.set(k, null);
        gunzip('q_' + k + '.gz').then((u) => {
          cells.set(k, { a, b, u, blocks: blocks(u) });
          pending = true; // 届いたら次の回で詰め直す
        });
      }
    }
  for (const k of cells.keys()) if (!keep.has(k)) cells.delete(k);
  const far = S.shapes.map((s) => (s.when && !open.includes(s.when) ? -1 : s.far)),
    n = meshes.map(() => 0),
    list = meshes.map(() => []);
  for (const c of cells.values()) {
    if (!c) continue;
    const v = new DataView(c.u.buffer, c.u.byteOffset, c.u.byteLength);
    for (const B of c.blocks) {
      const x0 = c.a * SIZE + B.x,
        z0 = c.b * SIZE + B.z,
        w = SIZE / PART,
        d = hypot(Math.max(0, x0 - eye.x, eye.x - x0 - w), Math.max(0, z0 - eye.z, eye.z - z0 - w));
      if (d > reach) continue;
      for (const L of d > EDGE ? [B.wide] : [B.near, B.wide])
        for (const o of L) {
          const x = (c.a + v.getUint16(o, true) / 65535) * SIZE,
            z = (c.b + v.getUint16(o + 2, true) / 65535) * SIZE,
            si = c.u[o + 19];
          if (hypot(x - eye.x, z - eye.z) > far[si]) continue;
          if (left.length && meshes[si].userData.far === 60 && left.some((q) => Math.abs(q.x - x) < 0.04 && Math.abs(q.z - z) < 0.04)) continue;
          list[si].push(o, c);
          n[si]++;
        }
    }
  }
  list.forEach((L, si) => {
    const m = grow(si, n[si]);
    let i = 0;
    for (let j = 0; j < L.length; j += 2) {
      const o = L[j],
        c = L[j + 1],
        v = new DataView(c.u.buffer, c.u.byteOffset, c.u.byteLength),
        x = (c.a + v.getUint16(o, true) / 65535) * SIZE,
        z = (c.b + v.getUint16(o + 2, true) / 65535) * SIZE;
      P.set(x, Y(x, z) + v.getInt16(o + 4, true) / 1000, z);
      Q.set(v.getInt8(o + 6) / 127, v.getInt8(o + 7) / 127, v.getInt8(o + 8) / 127, v.getInt8(o + 9) / 127).normalize();
      Z.set(v.getInt16(o + 10, true) / 1000, v.getInt16(o + 12, true) / 1000, v.getInt16(o + 14, true) / 1000);
      m.setMatrixAt(i, M.compose(P, Q, Z));
      C.setRGB(Math.pow(c.u[o + 16] / 255, 2.2), Math.pow(c.u[o + 17] / 255, 2.2), Math.pow(c.u[o + 18] / 255, 2.2));
      m.setColorAt(i, C);
      i++;
    }
    m.count = i;
    m.visible = i > 0;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
}
export const busy = () => [...cells.values()].some((c) => c === null) || pending;
