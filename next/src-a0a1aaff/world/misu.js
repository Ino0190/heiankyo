// 寝殿の建具。柱芯・内法・塗籠を歩行判定と共有し、御簾と蔀戸は同じ開口の内外に掛ける。
import { THREE, col } from '../core/core.js';
import { dress } from '../environment/air.js';
import { Mesh3 } from '../presentation/mesh.js';
import { floorAtPoint,oldTop } from './raised-floors.js';
import { Y } from './terrain.js';
import { buildings, estate, openings } from './shinden-bays.js';

import { addBay, colors } from './joinery.js';
const palette = Object.fromEntries(Object.entries(colors).map(([k,v]) => [k,col(v)]));
function mesh(shape, transparent = false) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent, depthWrite: !transparent });
  mat.forceSinglePass = true;
  const paint = transparent ? `
    // 近くだけ竹ひごと編み糸を分けて見せる。遠くは面の平均色にする。
    float reeds = vQ.y * 78., thread = vQ.x * 8.;
    float fine = 1. - smoothstep(.18,.65,fwidth(reeds));
    float rib = .5 + .5*cos(6.28318*reeds);
    float yarn = (1.-smoothstep(.035,.075,abs(fract(thread+.5)-.5))) * (1.-smoothstep(.18,.55,fwidth(thread)));
    // 竹ひご自体が一画素より細くても、数本ずつの竹の濃淡は横に残る。
    float bundle = vQ.y * 18.;
    float band = (.62*cos(6.28318*bundle) + .38*cos(6.28318*(bundle*.47+.23)))
                * (1.-smoothstep(.32,.85,fwidth(bundle)));
    C *= (1.+.22*fine*(rib-.5)+.18*band) * (1.-.16*yarn);
    diffuseColor.a = .78 + .16*fine*(rib-.5);
  ` : '';
  const m = new THREE.Mesh(shape.geo(), dress(mat, { paint }));
  m.castShadow = !transparent;
  m.receiveShadow = true;
  return m;
}

export function screens() {
  const lod = new THREE.LOD();
  lod.name = '山吹殿・柱間の御簾と蔀戸';
  lod.position.set(estate.x, 0, estate.z);
  for (const distant of [false, true]) {
    const fixed = new Mesh3(), group = new THREE.Group();
    for (const h of buildings) {
      // 棟ごとに半透明の御簾をまとめ、手前の几帳との描画順をカメラからの距離で決める。
      const reeds = new Mesh3();
      for (const bay of openings(h)) {
        const x=estate.x+bay.x,z=estate.z+bay.z,r=floorAtPoint(x,z);
        addBay(bay,Y(x,z)+h.deck+h.head-.13+(r?r.y-oldTop(r,x,z):0),fixed,reeds,distant,palette);
      }
      if (!distant) group.add(mesh(reeds, true));
    }
    group.add(mesh(fixed));
    lod.addLevel(group, distant ? 125 : 0);
  }
  return lod;
}
