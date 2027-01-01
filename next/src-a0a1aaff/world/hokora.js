import { THREE, PI } from '../core/core.js';
import { dress } from '../environment/air.js';
import { base, propMaterial } from '../presentation/materials.js';
import { PROP_FINISH } from '../presentation/prop-finishes.js';
import { auditedDetails } from '../presentation/cc0-textures.js';
import { scene } from '../presentation/scatter.js';
import { Y } from './terrain.js';
import { patch } from './solid.js';
/* 船岡山の山頂の祠と、まわりの広場。形・大きさ・色は今の版のまま（CadKit の「船岡山山頂の祠（推定）」。長さは m に直した）
   今の版では地形の側に作られていて、書き出し（tools/export.mjs）に入らないので、ここで建てる */
export const AT = [0, -2100];
export function load() {
  const [x, z] = AT,
    y = Y(x, z),
    P = [],
    N = [],
    C = [],
    F = [],
    add = (g, color, dx, dy, dz, finish, turn = 0) => {
      g = (g.index ? g.toNonIndexed() : g).rotateY(turn).translate(dx, dy, dz);
      const c = new THREE.Color(color);
      P.push(...g.attributes.position.array);
      N.push(...g.attributes.normal.array);
      for (let i = 0; i < g.attributes.position.count; i++) {
        C.push(c.r, c.g, c.b);
        F.push(auditedDetails ? finish : 0);
      }
    };
  const disc = new THREE.RingGeometry(0.01, 6, 28, 5).rotateX(-PI / 2),
    p = disc.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, Y(x + p.getX(i), z + p.getZ(i)) - y + 0.25);
  add(disc, 11905159, 0, 0, 0, PROP_FINISH.soil);
  add(new THREE.BoxGeometry(4.6, 2, 3.6), 11182477, 0, 0.2, 0, PROP_FINISH.stone); // 基壇
  add(new THREE.BoxGeometry(2.6, 2, 2), 15262162, 0, 2.2, 0, PROP_FINISH.timber); // 社殿
  for (const a of [-1.2, 1.2]) for (const b of [-0.9, 0.9]) add(new THREE.CylinderGeometry(0.14, 0.14, 2.2, 6), 10895410, a, 2.2, b, PROP_FINISH.timber);
  add(new THREE.CylinderGeometry(0.2, 2.6, 1.4, 4), 4218219, 0, 3.9, 0, PROP_FINISH.barkRoof, PI / 4); // 屋根
  const g = new THREE.BufferGeometry(),
    f = (a, n) => new THREE.Float32BufferAttribute(a, n);
  g.setAttribute('position', f(P, 3));
  g.setAttribute('normal', f(N, 3));
  g.setAttribute('color', f(C, 3));
  g.setAttribute('aM', f(F, 1));
  const m = new THREE.Mesh(g, auditedDetails ? propMaterial() : dress(base()));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
  patch(x - 2.3, z - 1.8, x + 2.3, z + 1.8, null);
}
