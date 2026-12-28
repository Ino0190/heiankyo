import { THREE, min, max, PI } from '../core/core.js';
import { scene } from '../presentation/scatter.js';
import { point } from './dou.js';
/* 鞠の童の扇：踊りの間に開いて閉じる（形と持ち方は今の版の heianRobotFanBuild・heianRobotFanTick のまま） */
const N = 10,
  SPAN = (150 * PI) / 180,
  D = SPAN / (N - 1),
  ease = (x, a, b) => ((x = min(1, max(0, (x - a) / (b - a)))), x * x * (3 - 2 * x));
let G = null,
  ribs,
  wings,
  used = 0;
function build() {
  G = new THREE.Group();
  const rib = new THREE.MeshLambertMaterial({ color: 3811868 }),
    paper = [15984588, 14267754].map((color) => new THREE.MeshLambertMaterial({ color, side: 2, emissive: color, emissiveIntensity: 0.3 })),
    rg = new THREE.BoxGeometry(0.035, 1, 0.014).translate(0, 0.5, 0),
    sh = new THREE.Shape(),
    at = (a, r, f) => sh[f](-Math.sin(a) * r, Math.cos(a) * r);
  at(-D / 2, 0.42, 'moveTo');
  for (let k = 0; k <= 6; k++) at(-D / 2 + (D * k) / 6, 1, 'lineTo');
  for (let k = 6; k >= 0; k--) at(-D / 2 + (D * k) / 6, 0.42, 'lineTo');
  const wg = new THREE.ShapeGeometry(sh);
  ribs = Array.from({ length: N }, () => new THREE.Mesh(rg, rib));
  wings = Array.from({ length: N - 1 }, (_, i) => new THREE.Mesh(wg, paper[i % 2]));
  ribs.forEach((m) => (m.position.z = 0.006));
  G.add(...ribs, ...wings);
  G.traverse((m) => (m.castShadow = true));
  scene.add(G);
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
    th0 = PI / 18 + (SPAN - PI / 18) * open;
  G.visible = pop > 0.01 && o.mesh.visible;
  G.position.copy(a);
  G.quaternion.setFromRotationMatrix(X.makeBasis(x, up, z));
  G.scale.setScalar(o.height * 0.3 * (0.6 + 0.4 * pop));
  ribs.forEach((q, i) => (q.rotation.z = (-0.5 + i / (N - 1)) * th0));
  wings.forEach((q, i) => ((q.rotation.z = (-0.5 + (i + 0.5) / (N - 1)) * th0), (q.scale.x = max(0.06, th0 / SPAN))));
}
// 踊りをやめたら消す（player/sugata.js が毎フレーム呼ぶ）
export const rest = () => G?.visible && performance.now() - used > 60 && (G.visible = false);
