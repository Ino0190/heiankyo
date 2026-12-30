import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from '../core/core.js';
import { Y } from '../world/terrain.js';
import { U } from '../environment/air.js';
import { TREES } from '../core/ledger.js';

/* 並べる仕組み：木も人も火の籠も、これ1つ。建物だけは tiles.js が焼いたデータを読む */
export const scene = new THREE.Scene(),
  CHUNKS = [];
export const M4 = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  V = new THREE.Vector3(),
  V2 = new THREE.Vector3(),
  UP = new THREE.Vector3(0, 1, 0);
// levels: [[形, この距離まで, 素材(省略可)], …]。形が null の段は描かない（近い所を、ほかの並びが受け持つ時）。each＝いつも1本ずつの距離で段を分ける。live＝away の付いた物を、その都度はぶく。区画ごとに、画面での大きさに見合う形を1つだけ描く。o.c=[r,g,b] があれば1つずつの色（今の版の木の色むら）
const HOME = new WeakMap(); // 歩く人 → [区画, 何番目]
// その人を、しばらく描かない（笛や踊りの輪に来ている間。story/yoru.js）
export function lend(o, on) {
  const h = HOME.get(o);
  if (!h) return false;
  o.lent = on;
  h[0].turn = null;
  return true;
}
// 立ち止まっていた秒を足す（そのぶん、道の先へ飛ばずに、止まった所から歩き出す）
export function late(o, sec) {
  const h = HOME.get(o);
  if (!h) return;
  o.lag = (o.lag || 0) + sec;
  h[0].walk[2][1][h[1] * 2 + 1] = o.lag;
  h[0].turn = null;
}
export function scatter(list, levels, mat, { cell = 260, shadow = true, reach = 0, wide = 400, real = false, join = 0, each = false, live = false, sky = null } = {}) {
  const map = new Map();
  for (const o of list) {
    const c = abs(o.x) < 175 ? cell : max(cell, wide),
      k = c + ',' + floor(o.x / c) + ',' + floor(o.z / c); // 大路の近くだけ細かく分ける
    map.has(k) ? map.get(k).push(o) : map.set(k, [o]);
  }
  const made = [],
    geos = levels.map((l) => (l[0]?.geo ? l[0].geo() : l[0])),
    first = geos.findIndex(Boolean);
  for (const os of map.values()) {
    const mx = new THREE.InstancedBufferAttribute(new Float32Array(os.length * 16), 16),
      w = os[0].walk && new Float32Array(os.length * 4),
      c = w && new Float32Array(os.length * 4),
      sl = w && new Float32Array(os.length * 2), // 坂の傾き・立ち止まっていた秒（lag）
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
        sl[i * 2] = L ? (Y(o.x + sin(r) * L, o.z + cos(r) * L) - Y(o.x - sin(r) * L, o.z - cos(r) * L)) / (2 * L) : 0;
      }
    });
    const ms = geos.map((g0, li) => {
      if (!g0) return { count: 0, visible: false }; // 描かない段
      let g = g0;
      if (w) {
        g = g0.clone();
        g.setAttribute('iW', new THREE.InstancedBufferAttribute(w, 4));
        g.setAttribute('iC', new THREE.InstancedBufferAttribute(c, 4));
        g.setAttribute('iW2', new THREE.InstancedBufferAttribute(sl, 2));
      }
      const lm = levels[li][2] || mat,
        m = new THREE.InstancedMesh(g, lm, os.length);
      if (ic) m.instanceColor = ic;
      m.instanceMatrix = mx;
      m.castShadow = shadow;
      const surface = Array.isArray(lm) ? lm[0] : lm;
      if (w && surface.userData.shadow) m.customDepthMaterial = surface.userData.shadow;
      if (surface.userData.depth) m.customDepthMaterial = surface.userData.depth; // 影も素材と同じ形（葉の切り抜き・近くで消す）
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      m.visible = false;
      m.computeBoundingSphere();
      m.boundingSphere.radius += reach;
      scene.add(m);
      return m;
    });
    const k = { ms, far: levels.map((l) => l[1]), c: ms[first].boundingSphere.center, r: ms[first].boundingSphere.radius, real, shadow };
    if (sky) (k.sky = sky), (k.home = k.far);
    // 広い区画（木）は、区画の中でも1本ずつの距離で段を分ける。区画ごとに1つだと、700m四方の木がみな、いちばん細かい形になる
    if (each || (!w && !ic && !real && ms.length > 1 && k.r > 150)) {
      k.each = mx.array;
      k.items = os; // away の付いた物は描かない（people/kanjin.js）
      k.tint = ic?.array;
      if (w) k.walk = [['iW', w, 4], ['iC', c, 4], ['iW2', sl, 2]];
      for (let i = 0; w && i < os.length; i++) HOME.set(os[i], [k, i]);
      for (const m of ms) {
        if (!m.isMesh) continue;
        m.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(mx.array.length), 16).setUsage(THREE.DynamicDrawUsage);
        if (ic) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(ic.array.length), 3).setUsage(THREE.DynamicDrawUsage);
        for (const [n, a, z] of k.walk || []) m.geometry.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(a.length), z).setUsage(THREE.DynamicDrawUsage)); // 歩く人は、歩き方と衣の色も配る
      }
    }
    made.push(k);
  }
  if (join && made.length) gather(made, geos.at(-1), levels.at(-1)[2] || mat, join);
  if (live) made.forEach((k) => (k.live = true));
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
    if (ks[0].tint) {
      const c = new Float32Array((n / 16) * 3);
      ks.reduce((o, k) => (c.set(k.tint, o), o + k.tint.length), 0);
      m.instanceColor = new THREE.InstancedBufferAttribute(c, 3);
    }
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
// 空から巡る間は、柳の形を替える距離を遠くする（sky＝その距離の並び）。近くを速く飛ぶので、形が替わるのが目に付く
let tour = false;
export function touring(on) {
  if (on === tour) return;
  tour = on;
  turn++;
  U.uWillowNear.value = on ? 0 : TREES.willow;
  for (const k of CHUNKS) if (k.sky) k.far = on ? k.sky : k.home;
}
export function pickLevels(cam, half = 1e9) {
  const z = Math.tan((cam.fov * PI) / 360) / 0.466;
  if (REF.distanceToSquared(cam.position) >= 64 || abs(zoomed / z - 1) >= 0.04) REF.copy(cam.position), (U.uTreeZ.value = zoomed = z), turn++;
  for (const b of BIG) b.m.visible = b.on = b.ks.every((k) => !k.off && farOff(k, cam, z));
  for (const k of CHUNKS) {
    if (k.big?.on) {
      for (const m of k.ms) m.visible = false;
      continue;
    }
    const d = away(k, cam, z),
      edge = half * 2.3 + 60; // ここより遠い影は、地図に入らない
    if (k.shadow) k.ms.forEach((m, i) => (m.castShadow = d < edge && (!i || k.far[i - 1] / z < edge)));
    if (k.each) {
      deal(k, REF, zoomed, d);
      continue;
    }
    let hit = false;
    k.ms.forEach((m, i) => {
      m.visible = !hit && !k.off && d < k.far[i];
      hit ||= m.visible;
    });
  }
}
// 1本ずつ、距離に見合う段へ配る。目が8m動くか、寄り具合が変わった時だけ、どの並びも同じ所（REF）から測って配り直す（別々に測ると、近い並びと遠い並びの境目で木が消えたり重なったりする）
const REF = new THREE.Vector3(1e9, 0, 0);
let zoomed = 1,
  turn = 0;
function deal(k, eye, z, d) {
  const last = k.ms.length - 1,
    on = !k.off && d < k.far[last],
    mid = k.far[last] >= 1e9 && k.r + k.far[last - 1] / z < eye.distanceTo(k.c); // 区画ごと遠い時は、いちばん簡単な形だけ
  if (!on) return k.ms.forEach((m) => (m.visible = false));
  if (!(k.turn != null && ((mid && k.mid) || k.turn === turn))) {
    k.turn = turn;
    k.mid = mid;
    const A = k.each,
      n = k.ms.map(() => 0);
    for (let i = 0; i < A.length; i += 16) {
      if (k.items[i / 16].lent || (k.items[i / 16].away && k.live)) continue;
      let l = last;
      if (!mid) {
        const r = hypot(A[i + 12] - eye.x, A[i + 13] - eye.y, A[i + 14] - eye.z) * z;
        for (l = 0; l < last && r >= k.far[l]; ) l++;
        if (r >= k.far[l]) continue;
      }
      if (!k.ms[l].isMesh) continue;
      if (k.tint) k.ms[l].instanceColor.array.set(k.tint.subarray((i / 16) * 3, (i / 16) * 3 + 3), n[l] * 3);
      if (k.walk) for (const [q, a, z] of k.walk) for (let e = 0, g = k.ms[l].geometry.attributes[q].array; e < z; e++) g[n[l] * z + e] = a[(i / 16) * z + e];
      k.ms[l].instanceMatrix.array.set(A.subarray(i, i + 16), n[l]++ * 16);
    }
    k.ms.forEach((m, l) => {
      if (!m.isMesh) return;
      m.count = n[l];
      const { iW, iC, iW2 } = k.walk ? m.geometry.attributes : {};
      for (const a of [m.instanceMatrix, m.instanceColor, iW, iC, iW2]) {
        if (!a || !n[l]) continue;
        a.clearUpdateRanges?.();
        a.addUpdateRange?.(0, n[l] * a.itemSize);
        a.needsUpdate = true;
      }
    });
  }
  k.ms.forEach((m) => (m.visible = m.count > 0));
}
