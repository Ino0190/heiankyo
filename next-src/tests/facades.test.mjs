import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { facadeParts } from '../src/world/facade-parts.js';
import { palaces } from '../src/world/estate-layout.js';
import { finish, finishArchitecture } from '../src/world/architectural-finishes.js';
import { panels } from '../src/world/clerestories.js';

const rows=JSON.parse(gunzipSync(readFileSync(new URL('../data/facades.gz',import.meta.url))));
test('町の住宅の正面と、官衙・寺社の部材を実寸で読める',()=>{
  const kinds=new Set(rows.map(r=>r[0]));
  assert.deepEqual(kinds,new Set(['body','deck','leaf','bars','sanctuary','plankwall','hallfloor']));
  assert.ok(rows.filter(r=>r[0]==='body').length>40000);
  const seen=new Set();
  for(const r of rows) {
    assert.ok(r.slice(1).every(Number.isFinite));
    assert.ok(r[5]>0 && r[6]>0);
    const key=r.join('|');assert.ok(!seen.has(key));seen.add(key);
  }
  for(const name of ['仁寿殿','承香殿','常寧殿','弘徽殿'])assert.ok(palaces.some(r=>r[0]===name));
});
test('棟の向きを変えると戸・窓・縁束も一緒に回り、略した家にも建具が残る',()=>{
  const parts=(r,far)=>{const out=[];facadeParts(r,(...b)=>out.push(b),()=>-1,far);return out;};
  for(const kind of ['body','deck','sanctuary','leaf','bars']){
    const row=rows.find(r=>r[0]===kind).slice();row.splice(1,4,0,0,0,0);
    const direct=parts(row,false),far=parts(row,true);row[4]=Math.PI/2;
    const turned=parts(row,false);
    assert.equal(direct.length,turned.length); assert.ok(far.length>0);
    if(kind==='body'||kind==='deck')assert.ok(far.length<direct.length);
    direct.forEach((b,i)=>{
      assert.ok(b.slice(5,8).every(v=>v>0));
      assert.ok(Math.abs(b[0]+turned[i][2])<1e-8);
      assert.ok(Math.abs(b[2]-turned[i][0])<1e-8);
    });
  }
});
test('部材表に載った朱の小壁は白壁になり、同色の別の位置の梁を保つ',()=>{
  const [x,z,w,lo,hi,along]=panels.find(r=>r[2]>4 && r[2]<15);
  for(const shift of [0,1]){
    const p=Int16Array.from([[-w/2,0],[w/2,0],[w/2,hi-lo]].flatMap(([u,v])=>
      [along?Math.round(u*100):0,Math.round(v*100),along?0:Math.round(u*100),0]));
    const data={pos:p,nor:Int8Array.from(Array(3).fill(along?[0,0,127,0]:[127,0,0,0]).flat()),
      color:Uint8Array.from(Array(3).fill([166,64,50,0]).flat()),idx:Uint16Array.of(0,1,2)};
    finishArchitecture(.01,data,[x+shift,lo,z+shift,.01]);
    assert.equal(data.nor[3],shift?0:finish.plaster);
  }
});
test('寺社の板壁は幅と色味の違う板が重ならずに並ぶ',()=>{
  const parts=[];
  facadeParts(['plankwall',0,0,0,0,10.5,3.8,1],(...row)=>parts.push(row));
  const boards=parts.filter(r=>Math.abs(r[7]-.048)<1e-9).sort((a,b)=>a[0]-b[0]);
  const gaps=boards.slice(1).map((b,i)=>b[0]-b[5]/2-(boards[i][0]+boards[i][5]/2));
  assert.ok(boards.length>20);
  assert.ok(gaps.every(gap=>gap>0));
  assert.ok(new Set(boards.map(b=>b[5].toFixed(2))).size>=6);
  assert.ok(new Set(boards.map(b=>b[8])).size>=3);
  assert.ok(boards[0][0]-boards[0][5]/2>=-5.25&&boards.at(-1)[0]+boards.at(-1)[5]/2<=5.25);
});
