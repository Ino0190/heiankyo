// Preserve the source shape of roofs twisted by different floor offsets.
// The generated runs address baked vertex numbers, before any floor is added.
import { readFileSync, writeFileSync } from 'node:fs';
import { floorAtPoint, floorRegions, upperAt } from '../src/world/raised-floors.js';
import { finishArchitecture } from '../src/world/architectural-finishes.js';
import { dressTile } from '../src/world/estate-fronts.js';
import { markPalaceParts, raiseTile } from '../src/world/floor-tile.js';
globalThis.onmessage=null;
const {decodeTile}=await import('../src/world/worker.js');
const data=new URL('../../next/data/',import.meta.url);
const read=n=>readFileSync(new URL(n,data));
const tiles=JSON.parse(read('tiles.json')),packs=JSON.parse(read('packs.json'));
const roofTags=new Set([1,2,3,4,10,11,12,13,14]), cache=new Map(), runs={}, areas=[];
const nearHeights=new Map();
let repaired=0;

function measure(name,origin,before,after,nor,idx){
  const [ox,,oz,unit]=origin;
  const [lod,a,b]=name.split('_').map(Number), span=lod===2?4:1;
  const samples=new Map();
  if(lod)for(let z=b*span;z<(b+1)*span;z++)for(let x=a*span;x<(a+1)*span;x++)
    for(const [p,height] of nearHeights.get(x+','+z)??[])samples.set(p,height);
  const worldKey=i=>[0,1,2].map(c=>Math.round((origin[c]+before[4*i+c]*unit)*50)).join(',');
  const n=before.length/4, shifts=new Int16Array(n), parents=new Int32Array(n).fill(-1);
  const face=(i)=>4*idx[i];
  const roofs=[];
  for(let j=0;j<idx.length;j+=3){
    const a=face(j),b=face(j+1),c=face(j+2);
    if(a===b||b===c||a===c||!roofTags.has(nor[a+3]))continue;
    const dx=Math.max(before[a],before[b],before[c])-Math.min(before[a],before[b],before[c]);
    const dz=Math.max(before[a+2],before[b+2],before[c+2])-Math.min(before[a+2],before[b+2],before[c+2]);
    const x1=before[b]-before[a],z1=before[b+2]-before[a+2],y1=before[b+1]-before[a+1];
    const x2=before[c]-before[a],z2=before[c+2]-before[a+2],y2=before[c+1]-before[a+1];
    const weight=Math.hypot(y1*z2-y2*z1,x1*z2-x2*z1,x1*y2-x2*y1);

    const aa=a/4,bb=b/4,cc=c/4;
    const ds=[aa,bb,cc].map(i=>shifts[i]=after[i*4+1]-before[i*4+1]);
    const range=(Math.max(...ds)-Math.min(...ds))*unit;
    const twisted=range>=.18 && range>=.14*Math.max(.15,unit*Math.hypot(dx,dz));
    roofs.push([aa,bb,cc,weight || .01,twisted]);
  }
  if(!samples.size && !roofs.some(r=>r[4]))return;

  function find(i){
    while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i];}
    return i;
  }
  const vertices=new Map();
  function weld(i){
    const p=i*4, key=(before[p]+32768)*4294967296+(before[p+1]+32768)*65536+before[p+2]+32768;
    let root=vertices.get(key);
    if(root==null){root=i;vertices.set(key,root);parents[root]=root;}
    parents[i]=root;
    return root;
  }
  // Establish the vertex representatives before uniting faces, including
  // duplicated vertices on the ridge and along material boundaries.
  for(const [a,b,c] of roofs){weld(a);weld(b);weld(c);}
  for(const [a,b,c] of roofs){const root=find(a);parents[find(b)]=root;parents[find(c)]=root;}
  const damaged=new Map();
  const references=new Map();
  for(const [a,b,c,,bad] of roofs){
    const root=find(a);
    if(bad && !damaged.has(root))damaged.set(root,{votes:new Map(),ids:new Set()});
    if(!samples.size)continue;
    for(const i of [a,b,c]){
      const key=worldKey(i),height=samples.get(key);
      if(height==null)continue;
      if(!references.has(root))references.set(root,new Map());
      references.get(root).set(key,height);
    }
  }
  const levels=new Map();
  for(const [root,refs] of references){
    if(refs.size<4)continue;
    const tally=new Map();
    for(const h of refs.values()){
      const shift=Math.round(h/unit);
      tally.set(shift,(tally.get(shift)??0)+1);
    }
    const [shift,n]=[...tally].sort((a,b)=>b[1]-a[1])[0];
    if(n<refs.size*.8)continue;
    levels.set(root,shift);
    if(!damaged.has(root))damaged.set(root,{votes:new Map(),ids:new Set()});
  }
  for(const [a,b,c,weight] of roofs){
    const group=damaged.get(find(a));
    if(!group)continue;
    for(const i of [a,b,c]){
      group.ids.add(i);
      const shift=shifts[i];
      group.votes.set(shift,(group.votes.get(shift)||0)+weight);
    }
  }
  const corrections=[];
  for(const [root,{votes,ids}] of damaged){
    // The area-weighted median follows the original roof's main body,
    // regardless of the tessellation used at each display distance.
    let weight=[...votes.values()].reduce((s,v)=>s+v,0)/2,level=0;
    for(const [shift,w] of [...votes].sort((a,b)=>a[0]-b[0])){
      weight-=w;
      if(weight<=0){level=shift;break;}
    }
    if(levels.has(root))level=levels.get(root);
    if(lod && [...votes.keys()].every(shift=>Math.abs(shift-level)*unit<.05))continue;
    let l=Infinity,r=-Infinity,n=Infinity,s=-Infinity;
    for(const i of ids){
      if(shifts[i]!==level)corrections.push([i,level]);
      if(!lod)samples.set(worldKey(i),level*unit);
      const x=ox+unit*before[4*i],z=oz+unit*before[4*i+2];
      l=Math.min(l,x);r=Math.max(r,x);n=Math.min(n,z);s=Math.max(s,z);
    }
    if(!lod && [...votes.values()].some(w=>w>=.5)){
      const x=(l+r)/2,z=(n+s)/2;
      const floor=floorAtPoint(x,z)??upperAt(x,z);
      if(floor)areas.push([l,n,r,s,floor.y].map(x=>+x.toFixed(3)));
    }
    repaired++;
  }
  if(!lod && samples.size)nearHeights.set(a+','+b,samples);
  corrections.sort((a,b)=>a[0]-b[0]);
  const rows=[];
  for(const [i,shift] of corrections){
    const p=rows.length-3;
    if(p>=0&&rows[p]+rows[p+1]===i&&rows[p+2]===shift)rows[p+1]++;
    else rows.push(i,1,shift);
  }
  if(rows.length)runs[name]=rows;
}

// Establish the near elevation first, then reuse it where coarser meshes share the roof.
for(const [name,origin] of Object.entries(tiles).sort(([a],[b])=>a[0]-b[0])){
  const [lod,a,b]=name.split('_').map(Number),n=lod===2?4:1;
  if(!floorRegions(a*n,b*n,n).length)continue;
  const [file,offset,len]=packs[name+'.bin.gz'];
  if(!cache.has(file)){
    cache.set(file,read(file));
    if(cache.size>5)cache.delete(cache.keys().next().value);
  }
  const model=await decodeTile(cache.get(file).subarray(offset,offset+len));
  markPalaceParts(name,model);
  finishArchitecture(origin[3],model,origin);
  dressTile(name,origin,model);
  const before=model.pos.slice(), idx=model.idx.slice();
  raiseTile(name,origin,model,false);
  measure(name,origin,before,model.pos,model.nor,idx);
}
const lines=Object.entries(runs).map(([name,row])=>JSON.stringify(name)+':'+JSON.stringify(row));
writeFileSync(new URL('../src/world/roof-shape.js',import.meta.url),
  '// Generated by tools/measure_roof_shape.mjs. Vertex runs [start, count, height offset in tile units].\n'+
  'export const roofRuns = {\n'+lines.join(',\n')+'\n};\n'+
  '// Near roof bounds and deck elevations used by the collision map.\n'+
  'export const roofAreas = '+JSON.stringify(areas)+';\n');
console.log(repaired,'roof groups',Object.keys(runs).length,'tiles',areas.length,'roof footprints');
