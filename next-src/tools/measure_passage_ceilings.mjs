// Sample the finished near meshes over the changed frames, including roof overlaps
// in neighbouring tiles. Store the same half-metre cells used by the roof queries.
import fs from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { frames } from '../src/world/passage-frames.js';
import { roofAreas } from '../src/world/roof-shape.js';
import { floors, floorAtPoint } from '../src/world/raised-floors.js';

const output = new URL('../data/', import.meta.url);
const publicData = new URL('../../next/data/', import.meta.url);
const data = fs.existsSync(new URL('packs.json',publicData)) ? publicData : output;
const palaceOnly = process.argv.includes('--palace');
const suzakuinOnly = process.argv.includes('--suzakuin');
if(palaceOnly && suzakuinOnly)throw new Error('Choose one palace area');
const read = name => fs.readFileSync(new URL(name, data));
const info = JSON.parse(read('tiles.json'));
const packIndex = fs.existsSync(new URL('packs.json', data)) ? JSON.parse(read('packs.json')) : {};
let lastPack, packedTiles;
function tileBytes(name) {
  const key = name + '.bin.gz';
  if (!packIndex[key]) return read(key);
  const [file, start, size] = packIndex[key];
  if (file !== lastPack) {
    packedTiles = read(file);
    lastPack = file;
  }
  return packedTiles.subarray(start, start + size);
}
const decks=new Map(floors.map(r=>[r.x+','+r.z,r]));
const patches=new Map(),sources=new Set(),coarse=new Set();
const cellKey=(i,j)=>i*65536+j;
function mark(x,z,deck){
  const a=Math.floor(x/480),b=Math.floor(z/480),key=cellKey(a,b);
  let cells=patches.get(key);
  if(!cells){cells={a,b,values:new Map()};patches.set(key,cells);}
  cells.values.set((z-480*b)*480+x-480*a,{deck,top:-Infinity,low:Infinity});
  coarse.add(cellKey(Math.floor(x/32),Math.floor(z/32)));
}
if (!palaceOnly && !suzakuinOnly) for(const [x,z,,l,n,r,s] of frames){
  const floor=decks.get(x+','+z).y;
  const left=x+l,right=x+r,north=z+n,south=z+s;
  for(let i=Math.ceil(2*left-.5);i<=Math.floor(2*right-.5);i++)
    for(let j=Math.ceil(2*north-.5);j<=Math.floor(2*south-.5);j++)mark(i,j,floor);
  for(let a=Math.floor((left-32)/240);a<=Math.floor((right+32)/240);a++)
    for(let b=Math.floor((north-32)/240);b<=Math.floor((south+32)/240);b++)sources.add('0_'+a+'_'+b);
}
if (!palaceOnly && !suzakuinOnly) for(const [left,north,right,south] of roofAreas){
  for(let i=Math.ceil(2*left-.5);i<=Math.floor(2*right-.5);i++)for(let j=Math.ceil(2*north-.5);j<=Math.floor(2*south-.5);j++){
    const floor=floorAtPoint((i+.5)/2,(j+.5)/2);
    if(floor)mark(i,j,floor.y);
  }
  for(let a=Math.floor((left-32)/240);a<=Math.floor((right+32)/240);a++)
    for(let b=Math.floor((north-32)/240);b<=Math.floor((south+32)/240);b++)sources.add('0_'+a+'_'+b);
}
function palaceArea(left,right,north,south,ground){
  for(let i=2*left;i<2*right;i++)for(let j=2*north;j<2*south;j++){
    const r=floorAtPoint((i+.5)/2,(j+.5)/2);
    mark(i,j,r?.y??ground);
  }
  for(let a=Math.floor(left/240);a<=Math.floor((right-.1)/240);a++)
    for(let b=Math.floor(north/240);b<=Math.floor((south-.1)/240);b++)sources.add('0_'+a+'_'+b);
}
// Reuse the actual roof over each courtyard, gallery and room.
if(!suzakuinOnly)palaceArea(80,253,-225,-10,-2);
if(!palaceOnly){
  palaceArea(-217,-100,1280,1431,-16);
  palaceArea(-133,-110,1612,1659,-16);
}

let current;
globalThis.onmessage=null;globalThis.postMessage=m=>{current=m;};
await import('../src/world/worker.js');

for(const name of sources){
  if(!info[name])continue;
  const origin=info[name],unit=origin[3];
  await onmessage({data:{name,id:0,origin,buf:tileBytes(name)}});
  const {pos,idx,nor}=current;
  for(let i=0;i<idx.length;i+=3){
    const a=idx[i]*4,b=idx[i+1]*4,c=idx[i+2]*4;
    if(b===a || c===b)continue;
    const m=nor[a+3];if([7,8,9,15,16,18,19,20,21].includes(m))continue;
    const ax=pos[a],az=pos[a+2],bx=pos[b]-ax,bz=pos[b+2]-az,cx=pos[c]-ax,cz=pos[c+2]-az;
    const det=bx*cz-cx*bz;
    if(!det)continue;
    const x=origin[0]+ax*unit,z=origin[2]+az*unit;
    const left=Math.ceil((x+unit*Math.min(0,bx,cx))*2-.5),right=Math.floor((x+unit*Math.max(0,bx,cx))*2-.5);
    const north=Math.ceil((z+unit*Math.min(0,bz,cz))*2-.5),south=Math.floor((z+unit*Math.max(0,bz,cz))*2-.5);
    if(right<left||south<north)continue;
    // A post cap (or a small fitting) is not a ceiling.
    if(m===0 && Math.max(bx,cx,0)-Math.min(bx,cx,0)<.55/unit && Math.max(bz,cz,0)-Math.min(bz,cz,0)<.55/unit)continue;
    for(let u=Math.floor(left/32);u<=Math.floor(right/32);u++)for(let v=Math.floor(north/32);v<=Math.floor(south/32);v++){
      if(!coarse.has(cellKey(u,v)))continue;
      for(let j=Math.max(north,v*32);j<=Math.min(south,v*32+31);j++)for(let k=Math.max(left,u*32);k<=Math.min(right,u*32+31);k++){
        const ta=Math.floor(k/480),tb=Math.floor(j/480),cell=patches.get(cellKey(ta,tb))?.values.get((j-tb*480)*480+k-ta*480);
        if(!cell)continue;
        const dx=((k+.5)/2-x)/unit,dz=((j+.5)/2-z)/unit;
        const p=(dx*cz-dz*cx)/det,q=(bx*dz-bz*dx)/det;
        if(p<-.000001 || q<-.000001 || p+q>1.000001)continue;
        const y=origin[1]+(pos[a+1]+p*(pos[b+1]-pos[a+1])+q*(pos[c+1]-pos[a+1]))*unit;
        if(y>cell.deck+1.85){cell.top=Math.max(y,cell.top);cell.low=Math.min(y,cell.low);}
      }
    }
  }
  current=null;
}
// Each record contains a tile, a count, then sorted [cell, top, underside] entries.
// Heights use the same decimetre origin as y_*.gz.
const pages=[];
if (palaceOnly || suzakuinOnly) {
  const previous=gunzipSync(fs.readFileSync(new URL('passage-ceilings.gz',output)));
  for(let offset=0;offset<previous.length;){
    const a=previous.readInt16LE(offset),b=previous.readInt16LE(offset+2);
    const end=offset+8+8*previous.readUInt32LE(offset+4);
    if(!patches.has(cellKey(a,b)))pages.push(previous.subarray(offset,end));
    offset=end;
  }
}
for(const {a,b,values} of patches.values()){
  if(!info['0_'+a+'_'+b])continue;
  const origin=info['0_'+a+'_'+b][4]-50;
  const pairs=[...values].filter(([,v])=>Number.isFinite(v.low)).sort(([i],[j])=>i-j);
  const page=Buffer.alloc(8+8*pairs.length);
  page.writeInt16LE(a,0);page.writeInt16LE(b,2);page.writeUInt32LE(pairs.length,4);
  for(let j=0;j<pairs.length;j++){
    const [cell,v]=pairs[j],o=8+j*8;
    page.writeUInt32LE(cell,o);page.writeUInt16LE(Math.round((v.top-origin)*10),o+4);page.writeUInt16LE(Math.round((v.low-origin)*10),o+6);
  }
  pages.push(page);
}
const packed=gzipSync(Buffer.concat(pages),{level:9});
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(new URL('passage-ceilings.gz', output),packed);
console.log(pages.length,'tiles',packed.length,'bytes');
