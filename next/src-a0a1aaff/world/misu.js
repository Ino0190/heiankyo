// 寝殿の建具。柱芯・内法・塗籠を歩行判定と共有し、御簾と蔀戸は同じ開口の内外に掛ける。
import { THREE, col } from '../core/core.js';
import { dress } from '../environment/air.js';
import { roomAndOx, auditedDetails } from '../presentation/cc0-textures.js';
import { propMaterial } from '../presentation/materials.js';
import { PROP_FINISH } from '../presentation/prop-finishes.js';
import { REED_WEAVE, REED_LIGHT } from '../presentation/reed-screen.js';
import { Mesh3 } from '../presentation/mesh.js';
import { floorAtPoint,oldTop } from './raised-floors.js';
import { Y } from './terrain.js';
import { buildings, estate, openings } from './shinden-bays.js';

import { addBay, colors } from './joinery.js';
const palette = Object.fromEntries(Object.entries(colors).map(([k,v]) => [k,col(v)]));
const finishColors = ['wood','postCap','plate','lattice','bamboo','binding','cord'].map((name) => [
  palette[name], name === 'bamboo' ? PROP_FINISH.basket : /binding|cord/.test(name) ? PROP_FINISH.sack : PROP_FINISH.timber,
]);
function mesh(shape, transparent = false) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent, depthWrite: !transparent });
  const geometry = shape.geo();
  if (!transparent && auditedDetails) {
    const { color, aM } = geometry.attributes;
    for (let i = 0; i < color.count; i++) {
      const finish = finishColors.find(([c]) => Math.abs(c.r - color.getX(i)) < .0001 &&
        Math.abs(c.g - color.getY(i)) < .0001 && Math.abs(c.b - color.getZ(i)) < .0001);
      aM.setX(i, finish?.[1] ?? 0);
    }
  }
  const paint = transparent ? `
    ${REED_WEAVE}
    diffuseColor.a = .78 + .16*fine*(rib-.5);
    ${roomAndOx ? `
    if(vW.x>1602.80&&vW.x<1605.91&&abs(vW.z-926.69)<.25){
      ${REED_LIGHT}
      diffuseColor.a=clamp(.78+.24*fine*(rib-.5)-back*.055,.57,.93);
    }` : ''}
  ` : '';
  const material = !transparent && auditedDetails ? propMaterial({ side: THREE.DoubleSide }) : dress(mat, { paint });
  material.forceSinglePass = true;
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = !transparent;
  m.receiveShadow = true;
  return m;
}

function portableTatami() {
  const x=1604.40,z=925.06, floor=floorAtPoint(x,z);
  if(!floor)return null;
  const o=new Mesh3(), y=floor.y+.003, w=1.79, d=.88, lip=.043;
  const straw=col(0xb7a575), edge=col(0x43513b), side=col(0x776345);
  o.box(x-estate.x,y,z-estate.z,w,lip,d,side,0,'nsew');
  const top=(a,b,material,tag)=>o.quad(
    [a-estate.x,y+lip,z-estate.z+d/2],[b-estate.x,y+lip,z-estate.z+d/2],
    [b-estate.x,y+lip,z-estate.z-d/2],[a-estate.x,y+lip,z-estate.z-d/2],
    material,tag,b-a,d
  );
  top(x-w/2,x-w/2+.058,edge,2);
  top(x-w/2+.058,x+w/2-.058,straw,1);
  top(x+w/2-.058,x+w/2,edge,2);
  const mat=dress(new THREE.MeshLambertMaterial({ vertexColors:true }),{paint:`
    if(vM>.5&&vM<1.5){
      float rush=vQ.y*128.,row=floor(rush),strand=fract(rush);
      float detail=1.-smoothstep(.23,.79,fwidth(rush));
      float reeds=.5+.5*cos((strand-.5)*6.2831853);
      float color=vn(vec2(vQ.x*7.,row*.37));
      float indents=smoothstep(.80,.95,fract(vQ.x*120.+row*.5));
      C*=(.91+.15*color)*mix(1.,.79+.27*reeds-.15*indents,detail);
      C*=.94+.06*smoothstep(0.,.12,min(vQ.x,1.674-vQ.x));
    }else if(vM>1.5){
      vec2 threads=vQ*139.;
      float stitches=(.5+.5*cos(6.2831853*threads.y))*(1.-smoothstep(.23,.79,fwidth(threads.y)));
      float binding=1.-smoothstep(.002,.006,abs(vQ.x-.011));
      C*=.92+.17*stitches+.20*binding;
    }`
  });
  const m=new THREE.Mesh(o.geo(),mat);
  m.castShadow=m.receiveShadow=true;
  m.name='山吹殿・置き畳';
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
        addBay(bay,Y(x,z)+h.deck+h.head-.13+(r?r.structureY-oldTop(r,x,z):0),fixed,reeds,distant,palette);
      }
      if (!distant) group.add(mesh(reeds, true));
    }
    group.add(mesh(fixed));
    if(roomAndOx&&!distant){
      const tatami=portableTatami();
      if(tatami)group.add(tatami);
    }
    lod.addLevel(group, distant ? 125 : 0);
  }
  return lod;
}
