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
export function scatter(list, levels, mat, { cell = 260, shadow = true, reach = 0, wide = 400, real = false } = {}) {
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
    const k = { ms, far: levels.map((l) => l[1]), c: ms[0].boundingSphere.center, r: ms[0].boundingSphere.radius, real };
    // 広い区画（木）は、区画の中でも1本ずつの距離で段を分ける。区画ごとに1つだと、700m四方の木がみな、いちばん細かい形になる
    if (!w && !ic && !real && ms.length > 1 && k.r > 150) {
      k.each = mx.array;
      ms.forEach((m) => (m.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(mx.array.length), 16)).setUsage(THREE.DynamicDrawUsage));
    }
    made.push(k);
  }
  CHUNKS.push(...made);
  return made; // off=true にすると描かない（閉まっている市の人）
}
export function pickLevels(cam) {
  const z = Math.tan((cam.fov * PI) / 360) / 0.466;
  for (const k of CHUNKS) {
    const d = max(0, cam.position.distanceTo(k.c) - k.r * 0.7) * (k.real ? 1 : z); // real＝望遠でも、目からの本当の距離で切り替える（形の切り替えをシェーダーが本当の距離でしている物）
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
