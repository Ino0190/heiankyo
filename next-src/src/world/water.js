import { THREE } from '../core/core.js';
import { U } from '../environment/air.js';
import { cityDetails } from '../presentation/cc0-textures.js';

export const CANAL_SLOTS=16;

/* 堀川・西堀川・大宮川と御溝水・朱雀大路の側溝。底・石の法面・水面の形は建物のデータに入っている。
   ここが持つのは、地面にあける口（holes）と、道が溝の上を渡る所（covers）だけ（data/water.json。tools/bake_land.py）。
   land.js が地面をくり抜き、solid.js が落ちないように止める。堀川は橋（歩ける床に入っている）で渡る。長さは m、[x0, x1, z0, z1] */
export let holes = [],
  covers = [];
const inside = (r, x, z) => x > r[0] && x < r[1] && z > r[2] && z < r[3];
export async function load() {
  ({ holes, covers } = await (await fetch('data/water.json')).json());
  if(cityDetails){
    const rects=holes.slice(0,CANAL_SLOTS);
    U.uCanalCount={value:rects.length};
    U.uCanalRects={value:Array.from({length:CANAL_SLOTS},(_,i)=>new THREE.Vector4(...(rects[i]||[0,0,0,0])))};
  }
}
// 口が開いている所か（道が渡っている所は false。橋は solid.js が床の高さで見分ける）
export const openAt = (x, z) => holes.some((r) => inside(r, x, z)) && !covers.some((r) => inside(r, x, z));
export const touches = (x0, x1, z0, z1) => holes.some((r) => r[0] < x1 && r[1] > x0 && r[2] < z1 && r[3] > z0);
