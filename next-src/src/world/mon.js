import { THREE, abs, gunzip } from '../core/core.js';
import { MAT, PROP_FINISH } from '../presentation/materials.js';
import { everydayDetails } from '../presentation/cc0-textures.js';
import { scene } from '../presentation/scatter.js';
import * as clock from '../environment/clock.js';
import { patch, unpatch } from './solid.js';
/* 夜に閉まる門：日の入りから日の出まで、大内裏・京の坊門・東西の市・寺・邸の門の扉が閉まり、通れなくなる（今の版の syncHeianGateDoors）
   扉の形・置き場所・当たりは、今の版で昼は隠れている「夜間閉鎖扉」を、そのまま書き出した物（data/mon.bin.gz・mon.json。tools/export_odou.mjs） */
const REACH = 70; // 当たりを置くのは、近くの門だけ
let mesh = null,
  blocks = [],
  set = [], // いま置いている当たり [扉, patch]
  shut = false;
export async function load() {
  const [d, b] = await Promise.all([(await fetch('data/mon.json')).json(), gunzip('mon.bin.gz')]),
    a = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4),
    g = new THREE.BufferGeometry(),
    q = new THREE.InterleavedBuffer(a, 9);
  blocks = d.blocks;
  ['position', 'normal', 'color'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(q, 3, i * 3)));
  g.setAttribute('aM', new THREE.Float32BufferAttribute(new Float32Array(a.length / 9).fill(everydayDetails ? PROP_FINISH.timber : 0), 1));
  mesh = new THREE.InstancedMesh(g, MAT.小物, 1);
  mesh.setMatrixAt(0, new THREE.Matrix4());
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3).fill(1), 3);
  Object.assign(mesh, { frustumCulled: false, receiveShadow: true, visible: false });
  scene.add(mesh);
}
export function tick(eye) {
  if (!mesh) return;
  const c = clock.now();
  shut = c.hour >= (c.sunset ?? 18) || c.hour < (c.sunrise ?? 6);
  mesh.visible = shut;
  // 閉まる時に扉の所に立っていたら、挟まないよう、離れてから当たりを置く
  const want = shut ? blocks.filter(([x0, x1, z0, z1]) => abs((x0 + x1) / 2 - eye.x) < REACH && abs((z0 + z1) / 2 - eye.z) < REACH ) : [];
  const gone = set.filter(([b]) => !want.includes(b));
  if (gone.length) unpatch(gone.map((s) => s[1]));
  set = set.filter(([b]) => want.includes(b));
  for (const b of want) if (!set.some((s) => s[0] === b) && !(eye.x > b[0] - 0.4 && eye.x < b[1] + 0.4 && eye.z > b[2] - 0.4 && eye.z < b[3] + 0.4)) set.push([b, patch(b[0], b[2], b[1], b[3], null)]);
}
export const isShut = () => shut;
export const info = () => ({ shut, doors: blocks.length, near: set.map((s) => s[0]) });
