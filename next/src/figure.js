import { THREE, col } from './core.js';
import { Y } from './terrain.js';
import { floorAt } from './solid.js';
import { person } from './people.js';
import { MAT } from './materials.js';
import { scene, M4, Q, V2, UP } from './scatter.js';
/* 1つずつ置く人（置き物の場面の人）。名前のある人の毎日の居場所は cast.js、ここは場面に置く人だけ */
export const typeOf = (ch) => {
  const w = (ch?.who || '') + (ch?.model || '');
  return /女|刀自|媼|尼|姫|娘|妻/.test(w) ? '女' : /官|衛士|史生|門番|検非違使|看督|舎人|兵|侍/.test(w) ? '官' : '庶';
};
// 1人ぶんの形（InstancedMesh 1つ。立ち止まり＝歩幅0）
export function figure(type, robe, scale = 1) {
  const g = person(type).geo(),
    c = col(robe);
  g.setAttribute('iW', new THREE.InstancedBufferAttribute(new Float32Array([0, 0.001, 0, 0]), 4));
  g.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array([c.r, c.g, c.b, 1]), 4));
  g.setAttribute('iW2', new THREE.InstancedBufferAttribute(new Float32Array([0]), 1));
  const m = new THREE.InstancedMesh(g, MAT.人, 1);
  m.castShadow = m.receiveShadow = true;
  if (MAT.人.userData.shadow) m.customDepthMaterial = MAT.人.userData.shadow;
  m.userData.scale = scale;
  scene.add(m);
  return m;
}
export function placeMesh(m, x, z, r, tilt = null, sink = 0) {
  const y = Y(x, z) + floorAt(x, z) - sink,
    q = Q.setFromAxisAngle(UP, r);
  if (tilt) q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt[0], tilt[1], tilt[2])));
  m.setMatrixAt(0, M4.compose(new THREE.Vector3(x, y, z), q, V2.setScalar(m.userData.scale || 1)));
  m.instanceMatrix.needsUpdate = true;
  m.computeBoundingSphere(); // 見えない所の人は描かない（位置を変えるたびに測り直す）
  m.userData.pos = new THREE.Vector3(x, y, z);
}
