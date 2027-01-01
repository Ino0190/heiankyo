import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { templeFinish } from '../src/world/temple-finishes.js';

const base = new URL('../../next/data/', import.meta.url);
const read = name => readFileSync(new URL(name, base));
const tiles = JSON.parse(read('tiles.json')), packs = JSON.parse(read('packs.json'));
globalThis.onmessage = null;
let mesh;
globalThis.postMessage = m => mesh = m;
await import('../src/world/worker.js');
const court = [
  { name: '因幡堂', x:1575.53, z:2302.92, gate:2335.37, directions:2 },
  { name: '六角堂', x:1636.18, z:1359.79, gate:1392.24, directions:3 },
];

for (const {name,x,z,gate,directions} of court) test(`${name}の瓦と柱は近・中・遠景で仕上がり、門柱は直に地面へ入る`, async () => {
  for (const lod of [0,1,2]) {
    const step=lod===2?960:240, tile=`${lod}_${Math.floor(x/step)}_${Math.floor(z/step)}`;
    const origin=tiles[tile],unit=origin[3];
    const [file,start,length]=packs[tile+'.bin.gz'];
    await onmessage({data:{id:0,name:tile,origin,buf:read(file).subarray(start,start+length)}});
    const {pos,nor,color,idx}=mesh;
    const roofDirections=new Set(), feet=[[],[]];
    let walls=0;
    for(let t=0;t<idx.length;t+=3){
      const vs=Array.from(idx.subarray(t,t+3),i=>i*4),i=vs[0];
      const l=[0,2].map(k=>vs.map(v=>origin[k]+unit*pos[v+k]));
      const u=(l[0][0]+l[0][1]+l[0][2])/3, v=(l[1][0]+l[1][1]+l[1][2])/3;
      if(Math.abs(u-x)>31||v<z-28||v>z+35.5)continue;
      const rgb=(color[i]<<16)|(color[i+1]<<8)|color[i+2], tag=nor[i+3];
      if(rgb===0x4a4f55)assert.notEqual(tag,0,`無地の屋根 ${lod}`);
      if(rgb===0xd8cdb4)walls+=Number(tag===5);
      if(tag>=templeFinish.tile&&tag<templeFinish.tile+4){
        roofDirections.add(tag);
        const ns=vs.map(v=>nor.subarray(v,v+3));
        assert.deepEqual(ns[0],ns[1]);
        assert.deepEqual(ns[0],ns[2]);
      }
      if(Math.abs(v-gate)<.78 && Math.abs(Math.abs(u-x)-2.55)<.48 && rgb===0xa64032)
        feet[Number(u>x)].push(...vs.map(v=>pos[v+3]));
      for(const side of [-1,1]){
        const cx=x+side*2.55;
        if(Math.min(...l[0])>cx+.32||Math.max(...l[0])<cx-.32||
           Math.min(...l[1])>gate+.60||Math.max(...l[1])<gate-.60)continue;
        const nearSoil=vs.some(p=>Math.abs(pos[p+3])<90);
        assert.ok(!(nearSoil&&([7,16,21,templeFinish.earth].includes(tag)||rgb===0xa19987)),`門柱下の礎石・基壇 ${lod}`);
      }
    }
    assert.ok(roofDirections.size>=directions,`瓦の向き ${lod}`);
    assert.ok(walls>30,`土壁 ${lod}`);
    for(const post of feet){
      assert.ok(post.length>=12);
      assert.ok(Math.min(...post)>=-7&&Math.min(...post)<=-3,`柱脚 ${lod}`);
      assert.ok(Math.max(...post)>370,`柱頭 ${lod}`);
    }
  }
});
