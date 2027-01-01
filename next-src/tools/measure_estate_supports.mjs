// Measure column heads from the published near mesh. The coarse mesh omits most
// slender shafts, so emit their height and the ground underneath each floor.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { floors, measuredFoundation, postBase, postSeat } from '../src/world/raised-floors.js';

const output = new URL('../src/world/estate-supports.js',import.meta.url);
const data = new URL('../../next/data/',import.meta.url);
const read = name => readFileSync(new URL(name,data));
const tiles = JSON.parse(read('tiles.json'));
const index = JSON.parse(read('packs.json'));
const terrain = gunzipSync(read('terrain.gz')), cols=401, rows=601, n=cols*rows, values=new Float32Array(n);
for(let j=0;j<rows;j++) for(let i=0,d=0;i<cols;i++){
  const k=j*cols+i;
  d=((d+terrain[k]+(terrain[k+n]<<8))<<16)>>16;
  values[k]=d/20;
}
function ground(x,z){
  const gx=(x+10000)/50,gz=(z+15000)/50,i=Math.floor(gx),j=Math.floor(gz),u=gx-i,v=gz-j,k=j*cols+i;
  const a=values[k],b=values[k+1],c=values[k+cols],d=values[k+cols+1];
  return u+v<=1 ? a+(b-a)*u+(c-a)*v : d+(c-d)*(1-u)+(b-d)*(1-v);
}
function checkpoints(lo,hi){
  const xs=[lo,hi];
  for(let v=Math.ceil(lo/50)*50;v<hi;v+=50)xs.push(v);
  return xs;
}
function bedrock(r){
  const xs=checkpoints(r.x-r.w-.5,r.x+r.w+.5), zs=checkpoints(r.z-r.d-.5,r.z+r.d+.5);
  let low=Infinity;
  for(const x of xs)for(const z of zs)low=Math.min(low,ground(x,z));
  return low;
}
const decks=floors.filter(r=>measuredFoundation(r)&&r.posts.length);
let current;
globalThis.onmessage=null;
globalThis.postMessage=m=>{current=m;};
await import('../src/world/worker.js');

async function collect(lod,includeGenerated){
  const columnColors=new Set([0x463b33,0x6b4b35,0xa64032]);
  if(includeGenerated)columnColors.add(0x513b2c);
  const tileSize = lod===2 ? 960 : 240;
  const groups=new Map(), matches=new Map(), key=(x,z,side)=>Math.floor(x/side)+'_'+Math.floor(z/side);
  for(const r of decks){
    const columns = r.posts.map(([x,z,rad])=>({x,z,rad,head:-Infinity,bottom:Infinity,seat:postSeat(r),stone:false}));
    matches.set(r,columns);
    for(const p of columns){
      const candidates=new Set([lod+'_'+key(r.x,r.z,tileSize)]);
      for(const a of [p.x-.4,p.x+.4])for(const b of [p.z-.4,p.z+.4])candidates.add(lod+'_'+key(a,b,tileSize));
      for(const tile of candidates){
        if(!index[tile+'.bin.gz'])continue;
        if(!groups.has(tile))groups.set(tile,new Set());
        groups.get(tile).add(p);
      }
    }
  }
  let loaded, bytes;

  for(const [name,posts] of [...groups].sort(([a],[b])=>a.localeCompare(b))){
    const [pack,offset,len]=index[name+'.bin.gz'];
    if(pack!==loaded){bytes=read(pack);loaded=pack;}
    const origin=tiles[name],[ox,oy,oz,u]=origin;
    await onmessage({data:{name,buf:bytes.subarray(offset,offset+len),origin,id:0}});
    const {pos,nor,idx,color}=current;
    const nearby=new Map();
    for(const p of posts){
      const bb=new Set();
      for(const x of [p.x-.4,p.x+.4])for(const z of [p.z-.4,p.z+.4])bb.add(key(x,z,1));
      for(const tile of bb){
        if(!nearby.has(tile))nearby.set(tile,[]);
        nearby.get(tile).push(p);
      }
    }
    for(let j=0;j<idx.length;j+=3){
      const a=4*idx[j],b=4*idx[j+1],c=4*idx[j+2];
      const rgb=(color[a]<<16)|(color[a+1]<<8)|color[a+2];
      const stone=rgb===0xa19987&&nor[a+1]>120;
      if(!stone&&!columnColors.has(rgb))continue;
      const lo=Math.min(pos[a+1],pos[b+1],pos[c+1]),hi=Math.max(pos[a+1],pos[b+1],pos[c+1]);
      if(stone ? lo!==hi : (hi-lo)*u<1.10)continue;
      const x0=ox+u*Math.min(pos[a],pos[b],pos[c]),x1=ox+u*Math.max(pos[a],pos[b],pos[c]),
        z0=oz+u*Math.min(pos[a+2],pos[b+2],pos[c+2]),z1=oz+u*Math.max(pos[a+2],pos[b+2],pos[c+2]);
      const maxWidth=stone?.9:.49;
      if(x1-x0>maxWidth||z1-z0>maxWidth)continue;
      for(const p of nearby.get(key((x0+x1)/2,(z0+z1)/2,1))??[]){
        const reach=Math.max(Math.abs(x0-p.x),Math.abs(x1-p.x),Math.abs(z0-p.z),Math.abs(z1-p.z));
        if(stone){
          if(reach<p.rad*1.8+u && Math.abs(oy+u*lo-p.seat)<=u)p.stone=true;
          continue;
        }
        if(reach>p.rad+.062)continue;
        p.head=Math.max(oy+u*hi,p.head);
        p.bottom=Math.min(oy+u*lo,p.bottom);
      }
    }
  }
  return { matches, count:groups.size };
}

const lod = process.argv.includes('--far') ? 2 : process.argv.includes('--middle') ? 1 : 0;
const writing=process.argv.includes('--write');
const {matches,count}=await collect(lod,lod!==0);
const middle=writing ? (await collect(1,false)).matches : null;
const supports=[];
const absent=[], mismatched=[], uncovered=[];
for(const r of decks){
  const heights=matches.get(r).map(p=>p.head).filter(Number.isFinite).sort((a,b)=>a-b);
  if(heights.length<r.posts.length)absent.push([r.kind,r.label,r.x,r.z,r.posts.length-heights.length]);
  const stones=matches.get(r).filter(p=>!p.stone);
  if(stones.length)uncovered.push([r.label,r.x,r.z,stones.length]);
  const bad=matches.get(r).filter(p=>Number.isFinite(p.bottom)&&Math.abs(postSeat(r)-p.bottom)>.03);
  if(bad.length)mismatched.push([r.kind,r.x,r.z,bad.length,postSeat(r),bad[0].bottom]);
  const head=heights[Math.floor((heights.length-1)/2)];
  const bed=r.plinth ?? Math.min(postBase(r),bedrock(r));

  const skip = middle?.get(r).map(({head},i)=>Number.isFinite(head) ? -1 : i).filter(i=>i>=0);
  const entry=[r.x,r.z,head==null?null:+head.toFixed(3),Math.floor(bed*1000)/1000];
  supports.push(skip?.length ? [...entry,skip] : entry);
}
if(process.argv.includes('--json')){
  console.log(JSON.stringify({lod,tiles:count,columns:decks.reduce((n,r)=>n+r.posts.length,0),absent,mismatched,uncovered}));
} else {
console.log(decks.length,'floors;',decks.reduce((n,r)=>n+r.posts.length,0),'columns;',count,'tiles at LOD',lod);
console.log(absent.length,'with missing heads',absent.slice(0,16));
console.log(mismatched.length,'with unseated columns',mismatched.slice(0,16));
console.log(uncovered.length,'with missing stones',uncovered.slice(0,16));
}
if(writing){
  if(lod||absent.length||mismatched.length||uncovered.length)throw new Error('The support table requires fully matched near geometry');
  writeFileSync(output,'// tools/measure_estate_supports.mjs が近景と地形から実測した遠景用の柱上端と地盤。単位 m。\n'+
    '// 各行は [床の中心 x, z, 柱上端, 支持地盤, 中景で省かれた柱の番号（該当する場合）]。\nexport const estateSupports = [\n'+
    supports.map(v=>'  '+JSON.stringify(v)).join(',\n')+'\n];\n');
}
