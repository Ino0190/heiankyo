import { THREE, hypot, floor } from '../core/core.js';
import { PERSON } from '../core/ledger.js';
import * as clock from '../environment/clock.js';
import { farShape, bodies, standY } from './body.js';
/* 遠目の人：立っている人・仕事をする人・町の人・名前のある人は、それぞれの係が、近くにいる時だけ細かく描く。
   その距離より遠い人を、ここがまとめて粗い形で描く。無いと、空から見た時に大極殿の前や役所の庭が無人になる（井内さん 2026-12-27）
   係は add(近くで描く距離, 並びを返す関数) で登録する。並びは { x, z, yaw, look（官・庶・女・僧）, tint, s } */
const MOST = 700,
  LOOKS = ['官', '庶', '女', '僧'];
const from = [];
export const add = (near, list) => from.push({ near, list });
let meshes = null,
  shown = 0;
const M = new THREE.Matrix4(),
  P = new THREE.Vector3(),
  Q = new THREE.Quaternion(),
  S = new THREE.Vector3(),
  UP = new THREE.Vector3(0, 1, 0);
// main.js の tick.every で 500ms おき
export function tick(eye, cam) {
  meshes ??= Object.fromEntries(
    LOOKS.map((k) => {
      const m = bodies(farShape(k), MOST);
      m.frustumCulled = false;
      m.count = 0;
      return [k, m];
    }),
  );
  for (const k of LOOKS) meshes[k].count = 0;
  shown = 0;
  if (!eye.room) {
    const h = clock.now().hour;
    for (const { near, list } of from)
      for (const o of list(h, eye)) {
        const flat = hypot(o.x - cam.x, o.z - cam.z);
        if (flat > PERSON.far) continue;
        const y = standY(o.x, o.z),
          own = typeof near === 'function' ? near(eye) : near;
        if (hypot(o.x - eye.x, o.z - eye.z, own.high ? cam.y - y : 0) < (own.d ?? own)) continue; // 近くは、その係が描いている
        const m = meshes[o.look] || meshes.庶;
        if (m.count >= MOST) continue;
        const i = m.count++,
          g = m.geometry.attributes;
        M.compose(P.set(o.x, y - (o.sink || 0), o.z), Q.setFromAxisAngle(UP, o.yaw || 0), S.setScalar(o.s || 1));
        m.setMatrixAt(i, M);
        g.iW.setXYZW(i, 0, 1, (floor(o.x * 7) % 97) / 97, 1);
        g.iW2.setX(i, 0);
        g.iC.setXYZW(i, o.tint.r, o.tint.g, o.tint.b, 3);
        shown++;
      }
  }
  for (const k of LOOKS) {
    const m = meshes[k];
    m.visible = m.count > 0;
    m.castShadow = !!eye.fly;
    if (m.visible) m.instanceMatrix.needsUpdate = m.geometry.attributes.iW.needsUpdate = m.geometry.attributes.iW2.needsUpdate = m.geometry.attributes.iC.needsUpdate = true;
  }
}
export const info = () => shown;
