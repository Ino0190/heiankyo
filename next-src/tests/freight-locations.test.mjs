import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { granaryCarts, stripGranaryCarts, urbanCartPart } from '../src/world/freight-locations.js';

const publishData = new URL('../../next/data/',import.meta.url);
const file = name => readFileSync(new URL(name,publishData));
const packs = JSON.parse(file('packs.json'));
const tiles = JSON.parse(file('tiles.json'));
const asset = name => {
  const [pack,offset,length]=packs[name];
  return file(pack).subarray(offset,offset+length);
};

globalThis.onmessage ??= ()=>{};
const { decodeTile } = await import('../src/world/worker.js');

test('穀倉院の造形から、近・中・遠景とも旧三台の荷車だけを除く', async () => {
  for(const [name,triangles] of [['0_-1_3',1800],['1_-1_3',532],['2_-1_0',12]]) {
    const data=await decodeTile(asset(name+'.bin.gz'));
    const initial=data.idx.length;
    assert.equal(stripGranaryCarts(name,tiles[name],data),triangles);
    assert.equal(data.idx.length,initial-triangles*3);
    let index=0;
    for(let i=0;i<data.ranges.length;i+=2) {
      assert.equal(data.ranges[i],index);
      index+=data.ranges[i+1];
    }
    if(data.ranges.length) assert.equal(index,data.idx.length);
  }
});

test('穀倉院の人夫は荷車の脇から壁を避け、三棟の蔵の踏段まで届く', () => {
  const grid=gunzipSync(asset('w_-1_3.gz'));
  const floor = (x,z) => grid[Math.floor((z-720)*2)*480+Math.floor((x+240)*2)];
  assert.equal(granaryCarts.length,3);
  for(const {x,z,path} of granaryCarts) {
    const [sx,sz]=path[0];
    assert.ok(Math.hypot(x-sx,z-sz)<3);
    for(let i=1;i<path.length;i++) {
      const [a,b]=path[i-1], [c,d]=path[i];
      for(let n=0;n<=40;n++) assert.ok(floor(a+(c-a)*n/40,b+(d-b)*n/40)<255);
    }
    assert.equal(floor(...path.at(-1)),87);
  }
});

test('町家と小市の荷車だけを選び、930台の積荷を元の位置に識別する', () => {
  const shapes=JSON.parse(gunzipSync(file('props.json.gz'))).shapes;
  const counts={rice:0,vegetables:0,body:0,load:0};
  const cache=new Map();
  for(const [name,[pack,start,length]] of Object.entries(packs)) {
    if(!name.startsWith('q_')) continue;
    if(!cache.has(pack)) cache.set(pack,file(pack));
    const data=gunzipSync(cache.get(pack).subarray(start,start+length));
    const rows=new DataView(data.buffer,data.byteOffset,data.byteLength);
    const decks=new Set(), baskets=new Set();
    for(let o=0;o<data.byteLength;o+=20) {
      const part=urbanCartPart(shapes[data[o+19]].name,rows,o);
      if(part==='deck') decks.add(rows.getUint32(o,true));
      else if(part==='basket') baskets.add(rows.getUint32(o,true));
      else if(part) counts[part]++;
    }
    for(const point of baskets) assert.ok(decks.has(point),name);
    counts.rice+=decks.size-baskets.size;
    counts.vegetables+=baskets.size;
  }
  assert.deepEqual(counts,{rice:870,vegetables:60,body:5580,load:2970});
});
