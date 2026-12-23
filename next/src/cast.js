import { THREE, sin, cos, hypot, hash, col } from './core.js';
import { person, personNear } from './people.js';
import { MAT } from './materials.js';
import { scene } from './scatter.js';
import { Y } from './terrain.js';
import { floorAt } from './solid.js';
import { whereAt } from './day.js';
/* 名前のある人を、予定どおりの場所に描く。どこで何をしているかは day.js が答え、ここは描くだけ */
const REACH = 260, // ここより遠い人は描かない
  FINE = 45,
  LOOKS = {
    官: [0x5b2a55, 0x8f2f2a, 0x2f5a44, 0x24405f],
    庶: [0x7a3b3a, 0x3f5574, 0x6b6a45, 0x8c6a45, 0x5a6d58],
    女: [0xb5566a, 0xd59a5a, 0x7f5a8c, 0x5f8a7a],
  };
let world;
const meshes = {};
// away＝いまは別の場所（置き物の場面など）にいる人の id。hold＝話していて引き止めている人の id（1人だけ。立ち止まってこちらを向く）
export const away = new Set(),
  hold = { id: null };
export const near = []; // いま描いている人：{ p=人のデータ, now=いま, d=カメラからの距離 }。近い順。話しかける・声を出す・よける、はここから選ぶ
export async function load() {
  world = await (await fetch('data/people.json')).json();
  for (const p of world.people) {
    const c = LOOKS[p.look],
      k = [...p.id].reduce((s, q) => (s * 31 + q.charCodeAt(0)) % 9973, 7);
    p.tint = col(c[k % c.length]);
    p.seed = hash(k, p.plan.length);
    p.size = p.age && p.age < 16 ? 0.72 + p.age * 0.013 : 0.96 + p.seed * 0.08;
  }
  for (const look in LOOKS)
    meshes[look] = [false, true].map((far) => {
      const n = world.people.length,
        g = far ? person(look, true).geo() : (personNear(look).geo ? personNear(look).geo() : personNear(look).clone()), // 近くは今の版の姿
        m = new THREE.InstancedMesh(g, MAT.人, n);
      for (const [name, size] of [
        ['iW', 4],
        ['iC', 4],
        ['iW2', 1],
      ])
        g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(n * size), size));
      m.customDepthMaterial = MAT.人.userData.shadow;
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      m.count = 0;
      scene.add(m);
      return m;
    });
}
const M = new THREE.Matrix4(),
  P = new THREE.Vector3(),
  Q = new THREE.Quaternion(),
  S = new THREE.Vector3(),
  UP = new THREE.Vector3(0, 1, 0);
export function tick(cam, hour, on) {
  near.length = 0;
  for (const look in meshes) for (const m of meshes[look]) m.count = 0;
  for (const p of world.people) {
    if (away.has(p.id)) continue;
    const now = whereAt(p, hour, on, world);
    if (!now || now.hidden) continue;
    if (hold.id === p.id) {
      if (hold.at) Object.assign(now, hold.at);
      else hold.at = { x: now.x, z: now.z };
      now.walking = false;
      now.yaw = Math.atan2(cam.x - now.x, cam.z - now.z);
    } // 話し終えたら hold.id を null にし、予定の場所へ戻す
    const y = Y(now.x, now.z) + floorAt(now.x, now.z),
      d = hypot(now.x - cam.x, y + 1.4 - cam.y, now.z - cam.z);
    if (d > REACH) continue;
    near.push({ p, now, d, y });
    const m = meshes[p.look][d < FINE ? 0 : 1],
      i = m.count++,
      g = m.geometry.attributes,
      face = now.yaw ?? (d < 4 ? Math.atan2(cam.x - now.x, cam.z - now.z) : p.seed * 6.28); // 近くへ来た人には向く
    M.compose(P.set(now.x, y, now.z), Q.setFromAxisAngle(UP, face), S.setScalar(p.size));
    m.setMatrixAt(i, M);
    g.iW.setXYZW(i, now.walking ? world.speed : 0, 1, p.seed, 1);
    g.iC.setXYZW(i, p.tint.r, p.tint.g, p.tint.b, 3);
  }
  near.sort((a, b) => a.d - b.d);
  for (const look in meshes)
    for (const m of meshes[look]) {
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = m.geometry.attributes.iW.needsUpdate = m.geometry.attributes.iC.needsUpdate = true;
    }
}
