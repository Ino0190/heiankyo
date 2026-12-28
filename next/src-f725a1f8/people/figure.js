import { THREE } from '../core/core.js';
import { col } from '../core/core.js';
import { M4, Q, V2, UP } from '../presentation/scatter.js';
import { kindOf, standY, nearShape, bodies } from './body.js';
/* 1つずつ置く人（置き物の場面の人）。名前のある人の毎日の居場所は cast.js、ここは場面に置く人だけ。姿・立つ高さは body.js */
export const typeOf = (ch) => kindOf((ch?.who || '') + (ch?.model || ''));
// 1人ぶんの形（立ち止まり＝歩幅0）。近くで見るので今の版の姿
export function figure(type, robe, scale = 1) {
  const m = bodies(nearShape(type), 1),
    c = col(robe),
    a = m.geometry.attributes;
  a.iW.set([0, 0.001, 0, 0]);
  a.iC.set([c.r, c.g, c.b, 1]);
  m.matrixAutoUpdate = true;
  m.userData.scale = scale;
  return m;
}
export function placeMesh(m, x, z, r, tilt = null, sink = 0) {
  const y = standY(x, z) - sink,
    q = Q.setFromAxisAngle(UP, r);
  if (tilt) q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt[0], tilt[1], tilt[2])));
  m.setMatrixAt(0, M4.compose(new THREE.Vector3(x, y, z), q, V2.setScalar(m.userData.scale || 1)));
  m.instanceMatrix.needsUpdate = true;
  m.computeBoundingSphere(); // 見えない所の人は描かない（位置を変えるたびに測り直す）
  m.userData.pos = new THREE.Vector3(x, y, z);
}
