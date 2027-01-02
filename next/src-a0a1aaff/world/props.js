import { THREE, hypot, floor, gunzip } from '../core/core.js';
import { Y } from './terrain.js';
import { MAT } from '../presentation/materials.js';
import { namedPropFinish, placementFinish, PROP_FINISH } from '../presentation/prop-finishes.js';
import { everydayDetails, auditedDetails } from '../presentation/cc0-textures.js';
import { scene } from '../presentation/scatter.js';
import { Mesh3 } from '../presentation/mesh.js';
import { addPlainWheel } from '../people/haul-shapes.js';
import * as clock from '../environment/clock.js';
/* 暮らしの小物（竈まわりの箱・薪・灰壺・籠・空地の積み物）と牛舎の牛。今の版の置き場所のまま（tools/bake_props.mjs → data/q_a_b.gz）。
   形は数種類しか無いので、形ごとに InstancedMesh を1つだけ作り、目のまわりのタイルの物を詰め直す（描く回数は形の数だけ）。
   道端のごみ・塵の山・小石、辻の祠、並木に繋いだ牛、薪炭の荷車、市の品もここ。市の品は、その市が開いている間だけ並べる（形の when）
   遠くでは描かない（形ごとの far。ごみ 28m・小物 90m・牛 60m・祠 160m）。歩ける床には入れない */
const SIZE = 240;
let S,
  have = new Set(),
  wheelSource = -1,
  wheelMesh = -1,
  at = new THREE.Vector3(1e9, 0, 0);
const cells = new Map(), // 'a_b' → 読み終えた並び（Uint8Array）か null（読んでいる途中）
  meshes = [],
  M = new THREE.Matrix4(),
  P = new THREE.Vector3(),
  Q = new THREE.Quaternion(),
  Z = new THREE.Vector3(),
  C = new THREE.Color();
function finishOf(shape) {
  const { name, kind } = shape;
  if (kind === 'basket') return PROP_FINISH.basket;
  if (kind === 'iwa' || /石の台|小石|祠基壇/.test(name)) return PROP_FINISH.stone;
  if (/土器/.test(name)) return PROP_FINISH.pottery;
  if (kind === 'gomi') return PROP_FINISH.soil;
  if (kind === 'box' || kind === 'ningyo' || /板の小屋|扉|祠柱|機屋|小物（箱）/.test(name))
    return PROP_FINISH.timber;
  return auditedDetails ? namedPropFinish(name, kind) : 0;
}

function meshFor(geometry, material, capacity) {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
  if (material === MAT.配置小物)
    geometry.setAttribute('iPropFinish', new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage));
  return mesh;
}

// 薪炭の荷車の外輪と輻。焼き込まれた球の配置・向き・寸法をそのまま使う。
function placedWheel() {
  const mesh = new Mesh3();
  addPlainWheel(mesh,0,0,0,{radius:1,width:.91,hubLength:3.16,material:PROP_FINISH.wheel,tint:0xe3c9a6});
  return mesh.geo();
}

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
    const tag = everydayDetails ? finishOf(s) : 0;
    const perPlacement = auditedDetails && tag === 0 && s.kind !== 'cow';
    g.setAttribute('aM', new THREE.Float32BufferAttribute(new Float32Array(n).fill(tag), 1));
    const m = meshFor(g, perPlacement ? MAT.配置小物 : MAT.小物, 256);
    if (perPlacement) m.userData.finishKind = s.kind === 'niguruma' ? 'niguruma/' + (ball ? 'sphere' : 'box') : s.kind;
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
  wheelSource = auditedDetails ? S.shapes.findIndex(s => s.kind === 'niguruma' && /sphere/.test(s.name)) : -1;
  if (wheelSource >= 0) {
    const m = meshFor(placedWheel(), MAT.小物, 32);
    m.name = '薪炭の荷車・車輪';
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = m.matrixAutoUpdate = false;
    m.userData.far = S.shapes[wheelSource].far;
    m.count = 0;
    wheelMesh = meshes.length;
    meshes.push(m);
    scene.add(m);
  }
}
const grow = (i, need) => {
  const o = meshes[i];
  if (need <= o.instanceMatrix.count) return o;
  const cap = Math.ceil(need * 1.5),
    geometry = o.material === MAT.配置小物 ? o.geometry.clone() : o.geometry,
    m = meshFor(geometry, o.material, cap);
  Object.assign(m, { castShadow: o.castShadow, receiveShadow: true, frustumCulled: false, matrixAutoUpdate: false });
  m.userData = o.userData;
  scene.remove(o);
  if (geometry !== o.geometry) o.geometry.dispose();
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
          const isWheel = si === wheelSource && c.u[o+16] === 75 && c.u[o+17] === 56 && c.u[o+18] === 43;
          const target = isWheel ? wheelMesh : si;
          list[target].push(o, c);
          n[target]++;
        }
    }
  }
  list.forEach((L, si) => {
    const m = grow(si, n[si]), tags = m.geometry.getAttribute('iPropFinish');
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
      const r = c.u[o + 16], g = c.u[o + 17], b = c.u[o + 18];
      C.setRGB(Math.pow(r / 255, 2.2), Math.pow(g / 255, 2.2), Math.pow(b / 255, 2.2));
      m.setColorAt(i, C);
      if (tags) tags.setX(i, placementFinish(m.userData.finishKind, (r << 16) | (g << 8) | b));
      i++;
    }
    m.count = i;
    m.visible = i > 0;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    if (tags && i) {
      tags.clearUpdateRanges();
      tags.addUpdateRange(0, i);
      tags.needsUpdate = true;
    }
  });
}
export const busy = () => [...cells.values()].some((c) => c === null) || pending;
