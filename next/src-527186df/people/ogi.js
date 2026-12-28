import { THREE, min, max, abs, floor, PI } from '../core/core.js';
import { scene } from '../presentation/scatter.js';
import { point } from './dou.js';
/* 鞠の童の扇：踊りの間に開いて閉じる（形と持ち方は今の版の heianRobotFanBuild・heianRobotFanTick のまま） */
const N = 10, // 骨の数
  M = (N - 1) * 2, // 紙の面の数。骨と骨の間で、山に1度折る（じゃばら。井内さん 2026-12-28）
  SPAN = (150 * PI) / 180,
  R0 = 0.42,
  FULL = 1.12, // 開ききっても、折り目が少し残る
  ease = (x, a, b) => ((x = min(1, max(0, (x - a) / (b - a)))), x * x * (3 - 2 * x));
let G = null,
  ribs,
  paper,
  shown = -1,
  used = 0;
function build() {
  G = new THREE.Group();
  const rib = new THREE.MeshLambertMaterial({ color: 3811868 }),
    g = new THREE.BufferGeometry(),
    c = new Float32Array(M * 6 * 3),
    K = [15984588, 14267754].map((q) => new THREE.Color(q));
  for (let i = 0; i < M * 6; i++) K[floor(i / 12) % 2].toArray(c, i * 3); // 骨の間ごとに、色を替える（今の版の色）
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(M * 18), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(M * 18), 3));
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  paper = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: 2, emissive: 0xe8d8b0, emissiveIntensity: 0.12 }));
  paper.frustumCulled = false;
  const rg = new THREE.BoxGeometry(0.03, 0.98, 0.012).translate(0, 0.49, 0);
  ribs = Array.from({ length: N }, () => new THREE.Mesh(rg, rib));
  G.add(...ribs, paper);
  G.traverse((m) => (m.castShadow = true));
  scene.add(G);
}
// 開き具合 th（ラジアン）の、じゃばらの形。面の幅は変わらないので、閉じるほど折り目が深くなる
function fold(th) {
  if (abs(th - shown) < 0.004) return;
  shown = th;
  const p = paper.geometry.attributes.position,
    wide = (SPAN * FULL) / M,
    chord = th / M,
    deep = Math.sqrt(max(0, wide * wide - chord * chord)) / 2, // 半径1の所での、山と谷の高さ
    at = (k, r) => {
      const a = (-0.5 + k / M) * th;
      return [-Math.sin(a) * r, Math.cos(a) * r, (k % 2 ? deep : -deep) * r];
    };
  for (let k = 0; k < M; k++) {
    const [a, b, c, d] = [at(k, R0), at(k, 1), at(k + 1, 1), at(k + 1, R0)];
    [a, b, c, a, c, d].forEach((v, i) => p.setXYZ(k * 6 + i, ...v));
  }
  p.needsUpdate = true;
  paper.geometry.computeVertexNormals();
  ribs.forEach((q, i) => ((q.rotation.z = (-0.5 + i / (N - 1)) * th), (q.position.z = 0), q.rotation.x = 0, (q.rotation.order = 'ZXY'), (q.rotation.x = -Math.atan(deep) * 0.98)));
}
const V = () => new THREE.Vector3(),
  a = V(),
  b = V(),
  w = V(),
  f = V(),
  c = V(),
  X = new THREE.Matrix4();
// F＝開く・閉じる時刻の並び（今の版の踊りの fan）、t＝曲の中の秒
export function fan(o, F, t) {
  if (!F || t < F[0] || t > F[5]) return G && (G.visible = false);
  if (!G) build();
  used = performance.now();
  const P = o.part,
    m = o.mid,
    [th, ...fi] = P.grip;
  point(o, th, ...m[th], a);
  b.set(0, 0, 0);
  for (const i of fi) b.add(point(o, i, ...m[i], c));
  a.add(b.divideScalar(fi.length)).multiplyScalar(0.5); // 握っている所
  const up = b.copy(a).sub(point(o, P.wrist, ...m[P.wrist], w)).normalize();
  up.lerp(c.set(0, 1, 0), 0.35).normalize();
  point(o, P.head, ...m[P.face], f).sub(point(o, P.torso, ...m[P.torso], w));
  f.y = 0;
  f.normalize();
  const z = f.addScaledVector(up, -f.dot(up)).normalize(),
    x = c.crossVectors(up, z).normalize(),
    open = ease(t, F[1], F[2]) * (1 - ease(t, F[3], F[4])),
    pop = min(ease(t, F[0], F[0] + 0.1), 1 - ease(t, F[4], F[5])),
    th0 = PI / 14 + (SPAN - PI / 14) * open;
  G.visible = pop > 0.01 && o.mesh.visible;
  G.position.copy(a);
  G.quaternion.setFromRotationMatrix(X.makeBasis(x, up, z));
  G.scale.setScalar(o.height * 0.3 * (0.6 + 0.4 * pop));
  fold(th0);
}
// 踊りをやめたら消す（player/sugata.js が毎フレーム呼ぶ）
export const rest = () => G?.visible && performance.now() - used > 60 && (G.visible = false);
