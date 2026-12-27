import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from '../core/core.js';
import { Y } from '../world/terrain.js';

/* 並べる仕組み：木も人も火の籠も、これ1つ。建物だけは tiles.js が焼いたデータを読む */
export const scene = new THREE.Scene(),
  CHUNKS = [];
export const M4 = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  V = new THREE.Vector3(),
  V2 = new THREE.Vector3(),
  UP = new THREE.Vector3(0, 1, 0);
// levels: [[形, この距離まで, 素材(省略可)], …]。区画ごとに、画面での大きさに見合う形を1つだけ描く。o.c=[r,g,b] があれば1つずつの色（今の版の木の色むら）
export function scatter(list, levels, mat, { cell = 260, shadow = true, reach = 0, wide = 400, real = false, join = 0 } = {}) {
  const map = new Map();
  for (const o of list) {
    const c = abs(o.x) < 175 ? cell : max(cell, wide),
      k = c + ',' + floor(o.x / c) + ',' + floor(o.z / c); // 大路の近くだけ細かく分ける
    map.has(k) ? map.get(k).push(o) : map.set(k, [o]);
  }
  const made = [],
    geos = levels.map((l) => (l[0].geo ? l[0].geo() : l[0]));
  for (const os of map.values()) {
    const mx = new THREE.InstancedBufferAttribute(new Float32Array(os.length * 16), 16),
      w = os[0].walk && new Float32Array(os.length * 4),
      c = w && new Float32Array(os.length * 4),
      sl = w && new Float32Array(os.length),
      ic = os[0].c && new THREE.InstancedBufferAttribute(new Float32Array(os.length * 3), 3);
    os.forEach((o, i) => {
      M4.compose(V.set(o.x, o.y ?? Y(o.x, o.z), o.z), Q.setFromAxisAngle(UP, o.r || 0), Array.isArray(o.s) ? V2.set(...o.s) : V2.setScalar(o.s || 1));
      M4.toArray(mx.array, i * 16);
      if (ic) ic.array.set(o.c, i * 3);
      if (w) {
        w.set(o.walk, i * 4);
        c.set(o.tint, i * 4);
        const L = o.walk[1] / 2,
          r = o.r || 0;
        sl[i] = L ? (Y(o.x + sin(r) * L, o.z + cos(r) * L) - Y(o.x - sin(r) * L, o.z - cos(r) * L)) / (2 * L) : 0;
      }
    });
    const ms = geos.map((g0, li) => {
      let g = g0;
      if (w) {
        g = g0.clone();
        g.setAttribute('iW', new THREE.InstancedBufferAttribute(w, 4));
        g.setAttribute('iC', new THREE.InstancedBufferAttribute(c, 4));
        g.setAttribute('iW2', new THREE.InstancedBufferAttribute(sl, 1));
      }
      const lm = levels[li][2] || mat,
        m = new THREE.InstancedMesh(g, lm, os.length);
      if (ic) m.instanceColor = ic;
      m.instanceMatrix = mx;
      m.castShadow = shadow;
      if (w && lm.userData.shadow) m.customDepthMaterial = lm.userData.shadow;
      if (lm.userData.depth) m.customDepthMaterial = lm.userData.depth; // 影も素材と同じ形（葉の切り抜き・近くで消す）
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      m.visible = false;
      m.computeBoundingSphere();
      m.boundingSphere.radius += reach;
      scene.add(m);
      return m;
    });
    const k = { ms, far: levels.map((l) => l[1]), c: ms[0].boundingSphere.center, r: ms[0].boundingSphere.radius, real, shadow };
    // 広い区画（木）は、区画の中でも1本ずつの距離で段を分ける。区画ごとに1つだと、700m四方の木がみな、いちばん細かい形になる
    if (!w && !ic && !real && ms.length > 1 && k.r > 150) {
      k.each = mx.array;
      ms.forEach((m) => (m.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(mx.array.length), 16)).setUsage(THREE.DynamicDrawUsage));
    }
    made.push(k);
  }
  if (join && made.length) gather(made, geos.at(-1), levels.at(-1)[2] || mat, join);
  CHUNKS.push(...made);
  return made; // off=true にすると描かない（閉まっている市の人）
}
// いちばん遠い形だけは、size m 四方の区画をまとめて1回で描く。中の区画がどれも遠い時に使う（見える物は、区画ごとに描くのと同じ）
const BIG = [];
function gather(made, geo, mat, size) {
  const map = new Map();
  for (const k of made) {
    const id = floor(k.c.x / size) + ',' + floor(k.c.z / size);
    map.has(id) ? map.get(id).push(k) : map.set(id, [k]);
  }
  for (const ks of map.values()) {
    if (ks.length < 2) continue;
    const from = ks.map((k) => k.each || k.ms[0].instanceMatrix.array),
      a = new Float32Array(from.reduce((s, f) => s + f.length, 0));
    let n = 0;
    for (const f of from) a.set(f, n), (n += f.length);
    const m = new THREE.InstancedMesh(geo, mat, n / 16);
    m.instanceMatrix = new THREE.InstancedBufferAttribute(a, 16);
    m.castShadow = false; // 足もとの影の地図の外にしか無い
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    m.visible = false;
    m.computeBoundingSphere();
    scene.add(m);
    const b = { m, ks, on: false };
    for (const k of ks) k.big = b;
    BIG.push(b);
  }
}
const away = (k, cam, z) => max(0, cam.position.distanceTo(k.c) - k.r * 0.7) * (k.real ? 1 : z); // real＝望遠でも、目からの本当の距離で切り替える（形の切り替えをシェーダーが本当の距離でしている物）
// 区画 k が、まるごと、いちばん遠い形になる距離にあるか
const farOff = (k, cam, z) => (k.each ? k.r + k.far.at(-2) / z < cam.position.distanceTo(k.c) : away(k, cam, z) >= k.far.at(-2));
// half＝足もとの影の地図の、幅の半分(m)。地図に届かない段の形には、影を落とさせない
export function pickLevels(cam, half = 1e9) {
  const z = Math.tan((cam.fov * PI) / 360) / 0.466;
  for (const b of BIG) b.m.visible = b.on = b.ks.every((k) => !k.off && farOff(k, cam, z));
  for (const k of CHUNKS) {
    if (k.big?.on) {
      for (const m of k.ms) m.visible = false;
      continue;
    }
    if (k.shadow) k.ms.forEach((m, i) => (m.castShadow = !i || k.far[i - 1] / z < half * 2.3 + 60));
    const d = away(k, cam, z);
    if (k.each) {
      deal(k, cam.position, z, d);
      continue;
    }
    let hit = false;
    k.ms.forEach((m, i) => {
      m.visible = !hit && !k.off && d < k.far[i];
      hit ||= m.visible;
    });
  }
}
// 1本ずつ、距離に見合う段へ配る。目が8m動くか、寄り具合が変わった時だけ配り直す
function deal(k, eye, z, d) {
  const last = k.ms.length - 1,
    on = !k.off && d < k.far[last],
    mid = k.r + k.far[last - 1] / z < eye.distanceTo(k.c); // 区画ごと遠い時は、いちばん簡単な形だけ
  if (!on) return k.ms.forEach((m) => (m.visible = false));
  if (!(k.at && ((mid && k.mid) || (!mid && !k.mid && k.at.distanceToSquared(eye) < 64 && abs(k.z / z - 1) < 0.04)))) {
    (k.at ??= new THREE.Vector3()).copy(eye);
    k.z = z;
    k.mid = mid;
    const A = k.each,
      n = k.ms.map(() => 0);
    for (let i = 0; i < A.length; i += 16) {
      let l = last;
      if (!mid) {
        const r = hypot(A[i + 12] - eye.x, A[i + 13] - eye.y, A[i + 14] - eye.z) * z;
        for (l = 0; l < last && r >= k.far[l]; ) l++;
      }
      k.ms[l].instanceMatrix.array.set(A.subarray(i, i + 16), n[l]++ * 16);
    }
    k.ms.forEach((m, l) => {
      m.count = n[l];
      const a = m.instanceMatrix;
      a.clearUpdateRanges?.();
      a.addUpdateRange?.(0, n[l] * 16);
      a.needsUpdate = true;
    });
  }
  k.ms.forEach((m) => (m.visible = m.count > 0));
}
