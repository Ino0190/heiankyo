import assert from 'node:assert/strict';
import test from 'node:test';
import { finish, finishArchitecture } from '../src/world/architectural-finishes.js';

// input vertices are in centimetres, just like the relative-height channel.
function tile(faces) {
  const pos=[], nor=[], color=[], indices=[], seen=new Map();
  for (const [material,rgb,normal,points] of faces) for (const point of points) {
    const key=[...point,...normal,material,rgb].join(',');
    if (!seen.has(key)) {
      seen.set(key,pos.length/4);
      pos.push(...point,point[1]); nor.push(...normal,material);
      color.push(rgb>>16,rgb>>8&255,rgb&255,0);
    }
    indices.push(seen.get(key));
  }
  return {pos:Int16Array.from(pos),nor:Int8Array.from(nor),color:Uint8Array.from(color),
    idx:Uint16Array.from(indices),ranges:Uint32Array.from([0,indices.length])};
}
const top=[0,127,0], south=[0,0,127], bottom=[0,-127,0];
const wood=0xc9a977,stone=0xa39c8d;
function result(data) {
  const bounds=data.ranges.slice(), positions=Array.from(data.idx,v=>Array.from(data.pos.subarray(v*4,v*4+4)));
  finishArchitecture(.01,data);
  assert.deepEqual(data.ranges,bounds);
  assert.deepEqual(Array.from(data.idx,v=>Array.from(data.pos.subarray(v*4,v*4+4))),positions);
  const tags=[];
  for(let i=0;i<data.idx.length;i+=3){
    const values=Array.from(data.idx.subarray(i,i+3),v=>data.nor[4*v+3]);
    assert.equal(new Set(values).size,1);
    tags.push(values[0]);
  }
  return tags;
}
test('直交する渡殿は隅を共有しても板目を分ける。階・石敷き・板戸・縁石を区別する',()=>{
  const data=tile([
    [6,wood,top,[[0,140,0],[800,140,0],[0,140,240]]],
    [6,wood,top,[[0,140,0],[0,140,-800],[-240,140,0]]],
    [6,wood,south,[[0,120,0],[800,120,0],[800,140,0]]],
    [6,wood,top,[[0,80,50],[290,80,50],[290,80,94]]],
    [6,wood,south,[[0,80,0],[196,80,0],[196,290,0]]],
    [7,stone,top,[[0,0,0],[400,0,0],[400,0,6000]]],
    [7,stone,top,[[0,0,0],[20,0,0],[20,0,6000]]],
  ]);
  assert.deepEqual(result(data),[finish.boardsX,finish.boardsZ,finish.edge,finish.boardsX,6,finish.paving,7]);
});
test('楼門は小壁と連子窓の奥だけを仕上げ、梁と同じ色・寸法の離れた面を残す',()=>{
  const red=0xa64032, backing=0x4a231a;
  const wall=(x,base,height,width)=>[[x,base,0],[x+width,base,0],[x+width,base+height,0]];
  const data=tile([
    [0,backing,bottom,[[0,290,10],[800,290,10],[800,290,900]]],
    [0,backing,south,wall(0,290,280,800)],
    [0,red,south,wall(0,0,190,800)],
    [0,red,south,wall(0,190,100,800)],
    [0,red,south,wall(1200,0,190,800)],
    [0,0x2b1d18,south,wall(0,630,94,260)],
  ]);
  assert.deepEqual(result(data),[0,finish.plaster,finish.plaster,0,0,finish.grille]);
});
