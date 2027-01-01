import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { floorAtPoint, floors, machijiriDeck, suzakuinDeck, shindenDeck, postSeat, postBase } from '../src/world/raised-floors.js';

const data = new URL('../../next/data/', import.meta.url);
const read = file => readFileSync(new URL(file,data));
const tiles = JSON.parse(read('tiles.json'));
const packs = JSON.parse(read('packs.json'));
// 町尻殿と朱雀院のほか、山吹殿の渡殿・釣殿でも実際のタイルを読む。
const yamabuki = r => shindenDeck(r)&&Math.abs(r.x-1605.9)<38&&Math.abs(r.z-929.9)<44;
const estateTiles = ['4_2','-1_5','-1_6','6_3','6_4'];
const farTiles = ['1_0','-1_1','1_1'];
const packCache = new Map();
globalThis.onmessage = null;
await import('../src/world/worker.js');

async function mesh(name) {
  const [file,offset,len] = packs[name+'.bin.gz'];
  if (!packCache.has(file)) packCache.set(file,read(file));
  const buf = packCache.get(file).subarray(offset,offset+len);
  let result;
  globalThis.postMessage = data => { result = data; };
  await onmessage({data:{name,buf,origin:tiles[name],id:0}});
  return result;
}

test('寝殿造りと朱雀院の接続する床は一段で、礎石と床の間隔は45 cm',()=>{
  const routes = [
    [1061.982,592.212,1061.982,615.336],
    [1047.054,616.296,1047.054,663.504],
    [1577.20,927,1577.20,968],
    [1636.48,927,1636.48,968],
    [-197.68,1376.016,-127.68,1376.016],
    [-161.68,1335.02,-161.68,1376.02],
  ];
  for (const [x0,z0,x1,z1] of routes) {
    const y = floorAtPoint(x0,z0).y;
    for(let i=0;i<=500;i++){
      const r = floorAtPoint(x0+(x1-x0)*i/500,z0+(z1-z0)*i/500);
      assert.equal(r?.y,y);
    }
  }
  const decks = floors.filter(r=>(shindenDeck(r)||suzakuinDeck(r))&&r.posts.length);
  assert.ok(decks.some(r=>r.kind==='pavilion'));
  for(const r of decks){
    assert.equal(r.openFoundation,true);
    assert.ok(postBase(r)<postSeat(r));
    assert.ok(Math.abs(r.y-postSeat(r)-.45)<1e-8);
  }
});

test('寝殿・渡殿・釣殿と朱雀院の柱は近・中・遠景で礎石に載る',async()=>{
  const decks = floors.filter(r=>(machijiriDeck(r)||suzakuinDeck(r)||yamabuki(r))&&r.posts.length);
  for(const [lod,names] of [[0,estateTiles],[1,estateTiles],[2,farTiles]]){
    let inspected=0;
    for(const key of names){
      const name=lod+'_'+key, origin=tiles[name],[ox,oy,oz,u]=origin;
      const {pos,nor,color,idx}=await mesh(name), side=lod===2?960:240;
      const [a,b]=key.split('_').map(Number);
      const local=decks.filter(r=>Math.floor(r.x/side)===a&&Math.floor(r.z/side)===b);
      if(!local.length)continue;
      const box=[Math.min(...local.map(r=>r.x-r.w-1)),Math.max(...local.map(r=>r.x+r.w+1)),
        Math.min(...local.map(r=>r.z-r.d-1)),Math.max(...local.map(r=>r.z+r.d+1))];
      const supports=[];
      for(let i=0;i<idx.length;i+=3){
        const v=idx[i]*4, rgb=(color[v]<<16)|(color[v+1]<<8)|color[v+2];
        const isStone=rgb===0xa19987&&nor[v+1]>120, isWood=[0x463b33,0x6b4b35,0xa64032,0x513b2c].includes(rgb);
        if(!isStone&&!isWood)continue;
        const x=ox+pos[v]*u,z=oz+pos[v+2]*u;
        if(x<box[0]||x>box[1]||z<box[2]||z>box[3])continue;
        const p=[v,idx[i+1]*4,idx[i+2]*4];
        const xx=p.map(j=>ox+pos[j]*u), yy=p.map(j=>oy+pos[j+1]*u), zz=p.map(j=>oz+pos[j+2]*u);
        if(Math.max(...xx)-Math.min(...xx)>.65||Math.max(...zz)-Math.min(...zz)>.65)continue;
        const lo=Math.min(...yy),hi=Math.max(...yy);
        if(isWood&&hi-lo<1.25)continue;
        supports.push({isStone,lo,hi,xx,zz});
      }
      for(const r of local){
        const seat=postSeat(r);
        for(const [x,z,rad] of r.posts){
          const near=(p,radius)=>p.xx.every(t=>Math.abs(t-x)<radius)&&p.zz.every(t=>Math.abs(t-z)<radius);
          assert.ok(supports.some(p=>p.isStone&&Math.abs(p.lo-seat)<=u&&Math.abs(p.hi-seat)<=u&&near(p,rad*1.65+u)),name+' 礎石 '+x+','+z);
          assert.ok(supports.some(p=>!p.isStone&&Math.abs(p.lo-seat)<=u&&p.hi>r.y+1.2&&near(p,rad+.045)),name+' 柱 '+x+','+z);
          inspected++;
        }
      }
    }
    assert.equal(inspected,decks.reduce((n,r)=>n+r.posts.length,0));
  }
});
