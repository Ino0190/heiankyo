// Run from any directory: node next-src/tools/check_architecture.mjs [--json] [--strict]
// Uses the same packed geometry and transforms as the browser. It finds severe
// differential roof movement introduced when the surveyed floors are applied.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { floors, floorRegions, measuredFoundation, postBase, postSeat } from '../src/world/raised-floors.js';
import { finishArchitecture } from '../src/world/architectural-finishes.js';
import { dressTile } from '../src/world/estate-fronts.js';
import { markPalaceParts, raiseTile } from '../src/world/floor-tile.js';

globalThis.onmessage = null;
const { decodeTile } = await import('../src/world/worker.js');
const data=new URL('../../next/data/',import.meta.url), read=n=>readFileSync(new URL(n,data));
const tiles=JSON.parse(read('tiles.json')), packs=JSON.parse(read('packs.json')), places=Object.values(JSON.parse(read('places.json')))
  .filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.z)&&p.name);
const packed=new Map(), failures=new Map();
let scanned=0,touched=0,roofFaces=0;
const tags=new Set([1,2,3,4,10,11,12,13,14]);
const gapErrors=floors.filter(r=>measuredFoundation(r)&&r.posts.length&&
  (Math.abs(r.y-postSeat(r)-.45)>.001||postBase(r)>=postSeat(r)));

function nearest(x,z,items){
  let nearest=null, d=Infinity;
  for(const r of items){
    const gap=Math.hypot(x-r.x,z-r.z);
    if(gap<d){d=gap;nearest=r;}
  }
  return {nearest,d};
}
function at(p,i,c){return p[4*i+c];}
for(const [name,origin] of Object.entries(tiles)){
  const [lod,a,b]=name.split('_').map(Number),n=lod===2?4:1;
  scanned++;
  const regions=floorRegions(a*n,b*n,n);
  if(!regions.length)continue;
  const decks=regions.filter(r=>!['stair','step','approach','join'].includes(r.kind));
  touched++;
  const [file,offset,len]=packs[name+'.bin.gz'];
  if(!packed.has(file)){
    packed.set(file,read(file));
    if(packed.size>5)packed.delete(packed.keys().next().value);
  }
  const original=await decodeTile(packed.get(file).subarray(offset,offset+len));
  markPalaceParts(name,original);
  finishArchitecture(origin[3],original,origin);
  dressTile(name,origin,original);
  const [ox,,oz,u]=origin, before=original.pos.slice(), old=original.idx.slice();
  raiseTile(name,origin,original);
  const diff=new Float32Array(before.length/4);
  for(let i=0;i<diff.length;i++)diff[i]=(at(original.pos,i,1)-at(before,i,1))*u;
  for(let j=0;j<old.length;j+=3){
    const i=old[j],k=old[j+1],l=old[j+2],material=at(original.nor,i,3);
    if(i===k||k===l||!tags.has(material))continue;
    roofFaces++;
    const range=Math.max(diff[i],diff[k],diff[l])-Math.min(diff[i],diff[k],diff[l]);
    if(range<.18)continue;
    const x0=at(before,i,0), x1=at(before,k,0), x2=at(before,l,0),
      z0=at(before,i,2), z1=at(before,k,2), z2=at(before,l,2);
    const span=u*Math.hypot(Math.max(x0,x1,x2)-Math.min(x0,x1,x2),Math.max(z0,z1,z2)-Math.min(z0,z1,z2));
    // Small gradients spread over an entire roof may be an intentional levelling.
    if(range/Math.max(.15,span)<.14)continue;
    const x=ox+u*(x0+x1+x2)/3,z=oz+u*(z0+z1+z2)/3;
    const {nearest:r,d}=nearest(x,z,decks);
    const key=(d<36) ? r.x+','+r.z : Math.floor(x/20)*20+','+Math.floor(z/20)*20;
    const row=failures.get(key)??{x:r&&d<36?r.x:+x.toFixed(2),z:r&&d<36?r.z:+z.toFixed(2),deck:r?.label||'',faces:[0,0,0],max:0};
    row.faces[lod]++;
    row.max=Math.max(range,row.max);
    failures.set(key,row);
  }
}
const sites=[...failures.values()].sort((a,b)=>b.max-a.max).map(r=>{
  const {nearest:p,d}=nearest(r.x,r.z,places);
  return {...r,max:+r.max.toFixed(3),place:d<130?p.name:null};
});
const counts=sites.reduce((sum,r)=>sum.map((n,i)=>n+r.faces[i]),[0,0,0]);
const measure=fileURLToPath(new URL('./measure_estate_supports.mjs',import.meta.url));
const pillars=[[],['--middle'],['--far']].map(flags=>
  JSON.parse(execFileSync(process.execPath,[measure,'--json',...flags],{encoding:'utf8'})));
const columnErrors=pillars.some(r=>r.absent.length||r.mismatched.length||r.uncovered.length);
const report={tiles:scanned,surveyedTiles:touched,roofFaces,foundationErrors:gapErrors.length,pillars,counts,sites};
if(process.argv.includes('--json'))console.log(JSON.stringify(report,null,2));
else {
  console.log(scanned+'タイル（床補正あり '+touched+'）、屋根面 '+roofFaces);
  console.log('礎石と床の間隔異常 '+gapErrors.length+'。屋根の変形候補は近／中／遠 '+counts.join('／')+'面。');
  console.log('柱と礎石の接触異常（近／中／遠） '+pillars.map(r=>r.absent.length+r.mismatched.length+r.uncovered.length).join('／'));
  console.table(sites.slice(0,25).map(r=>({地点:r.place??r.deck,x:r.x,z:r.z,最大差m:r.max,近中遠:r.faces.join('/')})));
}
if(process.argv.includes('--strict')&&(gapErrors.length||columnErrors||sites.length))process.exitCode=1;
