import { THREE, sin, cos, floor, hypot, col } from './core.js';
import { gunzip } from './core.js';
import { dress } from './air.js';
import { base } from './materials.js';
import { Mesh3 } from './mesh.js';
import { scene } from './scatter.js';
import { Y } from './terrain.js';
import { wallAt } from './solid.js';
/* 町の物干しと洗濯物。置き場所・大きさ・色は今の版（heianWindClothMeshes に渡していた一覧）のまま、data/laundry.gz に入れてある。
   風のなびきは頂点シェーダー（今の版と同じ式）。近くは布を細かく割って柱と竿も描き、遠くは布を1枚の板で描く。
   雨の日は取り込む：見えている近くの布は、目を離したときに替える（目の前で消えない）
   つなぎ方：load()、tick(cam)、rain(関数)。物干しの柱と竿を別の所（暮らしの小物など）で描いているときは、LAUNDRY.poles を false にする */
export const LAUNDRY = { fine: 90, far: 700, step: 6, keep: 150, poles: true }; // 細かい布と柱の距離、布を描く距離、詰め直すまでに動く距離、目の前で取り込まない距離（m）
const COLORS = [0xefe9da, 0x9a5d48, 0x4c5d7a, 0xc2a664, 0x8f9a6c].map(col),
  WOOD = [0x5e4837, 0x6b5138].map(col), // 柱・竿
  CELL = 100,
  BAR = 2.1, // 竿の高さ
  TOP = 2.18; // 布の上の端（竿に掛かって見える高さ）
const CAP = { fine: 1200, far: 16000, poles: 400 };

// iL=[竿からの下がり, 全体の丈, 揺れのずれ, 揺れの大きさ]
const cloth = dress(base({ side: 2 }), {
  head: 'attribute vec4 iL;',
  move: `{vec3 ax=instanceMatrix[0].xyz,az=instanceMatrix[2].xyz;float sx=length(ax),sy=length(instanceMatrix[1].xyz),t=(iL.x-P.y*sy)/iL.y,w=uT*1.3+iL.z,A=t*t*iL.w,s=sin(w*2.-t*3.6+uv.x*2.2)+.35*sin(w*3.1+uv.x*4.7);
    vec3 d=vec3(.8,0.,.6)*A*(.5+.25*sin(w*.6));P.z+=A*s+dot(d,az);P.x+=dot(d,ax)/(sx*sx);objectNormal=normalize(vec3(0.,A*2.4*cos(w*2.-t*3.6+uv.x*2.2),1.));}`,
  paint: `wn*=faceDirection;C*=.90+.16*vn(vW.xz*2.+vW.y*3.);C*=mix(.86,1.,smoothstep(0.,.08,-vL.y));glow=C*uSunC*.09*(1.-.6*uNight);`, // 日に透けるぶん、少し明るい
});
const plane = (nx, ny) => {
  const g = new THREE.PlaneGeometry(1, 1, nx, ny).translate(0, -0.5, 0),
    n = g.attributes.position.count;
  g.setAttribute('aM', new THREE.BufferAttribute(new Float32Array(n), 1));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  return g;
};
const inst = (g, mat, cap, extra) => {
  const m = new THREE.InstancedMesh(g, mat, cap);
  m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
  if (extra) g.setAttribute('iL', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
  m.count = 0;
  m.visible = m.frustumCulled = m.matrixAutoUpdate = false;
  scene.add(m);
  return m;
};
let D = null, // { n, x, z, half, rot, from, cl(DataView), in }
  fine,
  far,
  poles;
const cells = new Map();
export async function load() {
  const u = await gunzip('laundry.gz'),
    v = new DataView(u.buffer, u.byteOffset),
    n = v.getUint32(0, true),
    d = { n, x: new Float32Array(n), z: new Float32Array(n), half: new Float32Array(n), rot: new Float32Array(n), from: new Uint32Array(n + 1), in: new Uint8Array(n).fill(1) };
  for (let i = 0, o = 8; i < n; i++, o += 16) {
    ['x', 'z', 'half', 'rot'].forEach((k, j) => (d[k][i] = v.getFloat32(o + j * 4, true)));
    d.from[i + 1] = d.from[i] + u[8 + n * 16 + i];
    const k = floor(d.x[i] / CELL) + ',' + floor(d.z[i] / CELL);
    cells.has(k) ? cells.get(k).push(i) : cells.set(k, [i]);
  }
  const o = 8 + n * 17;
  d.cl = new DataView(u.buffer, u.byteOffset + o + (o % 2));
  D = d;
  fine = inst(plane(3, 5), cloth, CAP.fine, true);
  fine.castShadow = fine.receiveShadow = true;
  fine.customDepthMaterial = cloth.userData.shadow;
  far = inst(plane(1, 1), cloth, CAP.far, true);
  const p = new Mesh3(); // x は竿の長さで伸ばすので、柱は別に2本置く
  p.box(0, 0, 0, 1, 1, 1, col(0xffffff), 0, 'nsewtb');
  poles = inst(p.geo(), dress(base(), { paint: 'C*=.8+.35*vn(vec2(vW.x+vW.z,vW.y)*9.);' }), CAP.poles * 3);
  poles.castShadow = poles.receiveShadow = true;
}
let raining = () => false;
export const rain = (f) => (raining = f);

const M = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  UP = new THREE.Vector3(0, 1, 0),
  P = new THREE.Vector3(),
  S = new THREE.Vector3(),
  F = new THREE.Vector3(),
  at = new THREE.Vector3(1e9, 0, 0);
let stale = true,
  looked = 0;
const put = (m, x, y, z, sx, sy, sz, c, l) => {
  if (m.count >= m.instanceMatrix.count) return;
  const i = m.count++;
  M.compose(P.set(x, y, z), Q, S.set(sx, sy, sz)).toArray(m.instanceMatrix.array, i * 16);
  c.toArray(m.instanceColor.array, i * 3);
  if (l) m.geometry.attributes.iL.array.set(l, i * 4);
};
function each(e, R, f) {
  for (let a = floor((e.x - R) / CELL); a <= floor((e.x + R) / CELL); a++)
    for (let b = floor((e.z - R) / CELL); b <= floor((e.z + R) / CELL); b++)
      for (const i of cells.get(a + ',' + b) || []) {
        const d = hypot(D.x[i] - e.x, D.z[i] - e.z);
        if (d < R) f(i, d);
      }
}
function fill(e) {
  for (const m of [fine, far, poles]) m.count = 0;
  each(e, LAUNDRY.far, (i, d) => {
    const x = D.x[i],
      z = D.z[i],
      r = D.rot[i],
      c = cos(r),
      s = sin(r),
      h = D.half[i],
      y = Y(x, z),
      near = d < LAUNDRY.fine;
    Q.setFromAxisAngle(UP, r);
    if (near && LAUNDRY.poles) {
      for (const k of [-1, 1]) {
        const px = x + c * h * k,
          pz = z - s * h * k;
        put(poles, px, Y(px, pz) - 0.1, pz, 0.12, 2.4, 0.12, WOOD[0]);
      }
      put(poles, x, y + BAR, z, h * 2 + 0.3, 0.09, 0.09, WOOD[1]);
    }
    if (!D.in[i]) return;
    for (let j = D.from[i]; j < D.from[i + 1]; j++) {
      const o = j * 8,
        u = D.cl.getInt16(o, true) / 100,
        [w, t, t0, L] = [2, 3, 4, 5].map((k) => D.cl.getUint8(o + k) / 50);
      put(near ? fine : far, x + c * u, y + TOP - t0, z - s * u, w, t, 1, COLORS[D.cl.getUint8(o + 6)], [t0, L, (D.cl.getUint8(o + 7) / 255) * 6.2832, L * 0.09]);
    }
  });
  for (const m of [fine, far, poles]) {
    m.visible = m.count > 0;
    for (const b of [m.instanceMatrix, m.instanceColor, m.geometry.attributes.iL]) {
      if (!b) continue;
      b.clearUpdateRanges();
      b.addUpdateRange(0, m.count * b.itemSize);
      b.needsUpdate = m.count > 0;
    }
  }
}
export function tick(cam, now = performance.now()) {
  if (!D) return;
  const e = cam.position;
  if (now - looked > 500) {
    looked = now;
    const want = raining() ? 0 : 1;
    cam.getWorldDirection(F);
    for (let i = 0; i < D.n; i++) {
      if (D.in[i] === want) continue;
      const dx = D.x[i] - e.x,
        dz = D.z[i] - e.z,
        d = hypot(dx, dz);
      if (d < LAUNDRY.keep && (d < 4 || (dx * F.x + dz * F.z) / d > 0.35)) continue; // 目の前では替えない
      D.in[i] = want;
      if (d < LAUNDRY.far) stale = true;
    }
  }
  if (!stale && at.distanceTo(e) < LAUNDRY.step) return;
  at.copy(e);
  stale = false;
  fill(e);
}
// 検査用
export const info = () => D && { sets: D.n, cloths: D.from[D.n], out: D.in.reduce((a, b) => a + b, 0), fine: fine.count, far: far.count, poles: poles.count, wall: [...Array(D.n).keys()].filter((i) => wallAt(D.x[i], D.z[i])).length };
export const nearest = (x, z) => [...Array(D.n).keys()].sort((a, b) => hypot(D.x[a] - x, D.z[a] - z) - hypot(D.x[b] - x, D.z[b] - z)).slice(0, 5).map((i) => [D.x[i], D.z[i], D.rot[i], D.half[i]]);
