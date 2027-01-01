import { floors, floorRegions, floorAtPoint, upperAt, oldTop, columnFoot, postToDeck, postBase, postSeat, palaceDeck, measuredFoundation } from './raised-floors.js';
import { frames, distantGables, vertexRuns } from './passage-frames.js';
import * as dairi from './dairi-parts.js';
import * as suzakuin from './suzakuin-parts.js';
import { estateSupports } from './estate-supports.js';
import { roofRuns } from './roof-shape.js';
import { palaces } from './estate-layout.js';
import { Faces } from '../presentation/faces.js';

const tint=n=>({r:n>>16,g:n>>8&255,b:n&255});
const timber=tint(0x76543e), dark=tint(0x513b2c), stone=tint(0xa19987), earth=tint(0x998a73);
const cream=tint(0xe0d7c4), bamboo=tint(0xcdb07b), binding=tint(0x506657);
const dressed=new Map(palaces.map(r=>[r[0],r[7]]));
const deckByCenter=new Map(floors.filter(r=>r.kind==='link'||r.kind==='pavilion').map(r=>[r.x+','+r.z,r]));
const deckAtCenter = new Map(floors.filter(palaceDeck).map(r=>[r.x+','+r.z,r]));
const palaceTiles = new Map();
for (const { centers, parts } of [dairi, suzakuin]) {
  const decks = centers.map(([x,z]) => deckAtCenter.get(x+','+z));
  for (const [tile,runs] of Object.entries(parts)) palaceTiles.set(tile,{runs,decks});
}
export function markPalaceParts(name, data) {
  const info = palaceTiles.get(name);
  if (!info) return;
  const {runs} = info;
  const owners = new Uint8Array(data.pos.length / 4);
  for (let i = 0; i < runs.length; i += 3) {
    const [start, count, owner] = [runs[i], runs[i+1], runs[i+2]];
    owners.fill(owner, start, start + count);
  }
  data.palaceOwners = owners;
}
const supportByDeck = new Map(estateSupports.map(([x,z,head,bed,missing])=>[x+','+z,{head,bed,missing}]));
const roofFrames=frames.map(([x,z,lift])=>({deck:deckByCenter.get(x+','+z),lift}));
const gables = new Map(distantGables.map(([i, rise]) => [roofFrames[i].deck, { frame: frames[i], rise }]));
function addDistantGable(shape, r, { frame, rise }) {
  const [, , lift, left, north, right, south, oldEave] = frame;
  const eave = r.structureY + oldEave + lift, ridge = eave + rise;
  const l = r.x + left, h = r.x + right, n = r.z + north, s = r.z + south;
  const a = [l, eave, n], b = [l, eave, s], c = [h, eave, n], d = [h, eave, s];
  const rn = [r.x, ridge, n], rs = [r.x, ridge, s], bark = tint(0x6a5543);
  shape.quad(a, b, rs, rn, bark, 2);
  shape.quad(rn, rs, d, c, bark, 2);
  shape.quad(a, c, d, b, bark, 2);
  shape.tri(a, rn, c, bark, 2);
  shape.tri(b, d, rs, bark, 2);
}
function post(shape,x,z,y,r,far,foundation,seat,stoneOnly) {
  const sides=far ? 6 : 12;
  // A single shouldered stone on the bed. The wooden column starts at the seat.
  const rings = stoneOnly
    ? [[foundation-y-.09,1.82],[Math.max(foundation,seat-.16)-y,1.82],[seat-y,1.43]]
    : foundation === undefined
    ? (far ? [[-.60,2],[-postToDeck,1.45],[-postToDeck,1],[-.055,1]]
       : [[-.60,1.95],[-.54,2.1],[-.46,1.9],[-postToDeck,1.3],[-postToDeck,1],[-.055,1]])
    : [[foundation-y-.02,1.96],[(foundation+seat)/2-y,2.03],[seat-y,1.35],[seat-y,1],[-.055,1]];
  const pt=(k,i)=>[x+r*rings[k][1]*Math.cos(i*2*Math.PI/sides),y+rings[k][0],z+r*rings[k][1]*Math.sin(i*2*Math.PI/sides)];
  for(let j=0;j<rings.length-1;j++)for(let i=0;i<sides;i++)
    shape.quad(pt(j,i),pt(j+1,i),pt(j+1,i+1),pt(j,i+1),!stoneOnly && j===rings.length-2?dark:stone);
  if(stoneOnly)for(let i=0;i<sides;i++)
    shape.tri([x,seat,z],pt(rings.length-1,i+1),pt(rings.length-1,i),stone,0);
}
function splitAtDoors(lo,hi,doors) {
  let spans=[[lo,hi]];
  for(const d of doors)spans=spans.flatMap(([a,b])=>[[a,Math.min(b,d.lo)],[Math.max(a,d.hi),b]].filter(([a,b])=>b>a+.02));
  return spans;
}
function walls(f,r,far) {
  const [x0,z0,x1,z1]=r.wall,head=r.head+r.structureY-r.old;
  for(const [side,along,face,lo,hi] of [['south',true,z1,x0,x1],['north',true,z0,x0,x1],['east',false,x1,z0,z1],['west',false,x0,z0,z1]]) {
    const put=(a,b,y,h,t,c,m=0)=>{
      if(b-a<.015 || h<=0)return;
      f.box(along?(a+b)/2:face,y,along?face:(a+b)/2,along?b-a:t,h,along?t:b-a,c,m,'nsewtb');
    };
    const doors=r.doors.filter(d=>d.side===side);
    if(r.kind==='enclosed'){
      for(const [a,b] of splitAtDoors(lo,hi,doors))put(a,b,r.y,head-r.y,.13,cream,5);
      for(const d of doors)put(d.lo,d.hi,r.y+2.14,head-r.y-2.14,.13,cream,5);
      continue;
    }
    if(dressed.get(r.label)===side)continue;
    const axis=along?0:1, cross=along?1:0;
    const centers=[...new Set(r.posts.filter(p=>Math.abs(p[cross]-face)<.16).map(p=>p[axis]))].sort((a,b)=>a-b);
    for(let i=1;i<centers.length;i++){
      const a=centers[i-1]+.21,b=centers[i]-.21;
      const entry=doors.some(d=>d.hi>a && d.lo<b);
      const drop=Math.max(.16,Math.min(entry ? .36 : 1.05,head-r.y-2.08)),bottom=head-.12-drop;
      f.quad(along?[a,bottom,face]:[face,bottom,a],along?[b,bottom,face]:[face,bottom,b],
        along?[b,head-.12,face]:[face,head-.12,b],along?[a,head-.12,face]:[face,head-.12,a],bamboo,17);
      put(a,b,bottom,.045,.08,dark);
      if(!far)for(const x of [a+.035,b-.035])put(x-.025,x+.025,bottom,drop,.048,binding);
    }
  }
}
function subtract(parts,cut){
  return parts.flatMap(([a,b,c,d])=>{
    const l=Math.max(a,cut[0]),n=Math.max(b,cut[1]),r=Math.min(c,cut[2]),s=Math.min(d,cut[3]);
    return l<r && n<s?[[a,b,l,d],[r,b,c,d],[l,b,r,n],[l,s,r,d]].filter(q=>q[2]-q[0]>.003 && q[3]-q[1]>.003):[[a,b,c,d]];
  });
}
const bounds=r=>[r.x-r.w,r.z-r.d,r.x+r.w,r.z+r.d];
function addFloor(f,r,far,previous) {
  const {x,z,w,d,y,kind}=r;
  if(kind==='approach')return;
  const stair=kind==='step'||kind==='stair',link=kind==='link'||kind==='join';
  const h=stair ? .095 : .075, box=bounds(r);
  let parts=[box];
  for(const a of previous){
    if(a.y===y && Math.abs(x-a.x)<w+a.w && Math.abs(z-a.z)<d+a.d)parts=subtract(parts,bounds(a));
  }
  for(const [l,n,right,s] of parts){
    const start=f.m.length;
    f.box((l+right)/2,y-h,(n+s)/2,right-l,h,s-n,timber,20,'nsewtb');
    for(let i=start;i<f.m.length;i++)if(f.n[i*3+1]>.99)f.m[i]=w>=d?18:19;
  }
  if(kind==='step' && far!==2 && y-h>r.soil){
    const across=w>d,thickness=.13;
    for(const side of [-1,1]){
      const cx=across?x+side*(w-.12):x,cz=across?z:z+side*(d-.12);
      f.box(cx,r.soil-.025,cz,across?thickness:2*w,y-h-r.soil+.025,across?2*d:thickness,dark,0,'nsewt');
    }
  }
  if(kind==='stair' && far!==2){
    // The two continuous inclined stringers carry the wooden treads.
    const slope=(r.flight.y-y)/(r.tread+1),run=.36;
    for(const side of [-1,1]){
      const cx=x+side*(w-.12);
      const pt=(dx,end,depth)=>[cx+dx,y-h+(.5-end)*slope-depth,z+(end-.5)*run];
      for(const dx of [-.065,.065])
        f.quad(pt(dx,0,0),pt(dx,1,0),pt(dx,1,.20),pt(dx,0,.20),dark);
      f.quad(pt(-.065,0,0),pt(.065,0,0),pt(.065,1,0),pt(-.065,1,0),timber);
      f.quad(pt(-.065,1,.20),pt(.065,1,.20),pt(.065,0,.20),pt(-.065,0,.20),dark);
    }
  }
  const measured = measuredFoundation(r);
  if(stair || far===2 && !measured)return;
  const soil=r.plinth??r.soil,top=y-.60;
  if(!r.openFoundation && top>soil+.025 && !link && kind!=='pavilion'){
    const masonry=r.plinth!=null,margin=masonry ? .20 : -.18;
    f.box(x,soil-.035,z,2*(w+margin),top-soil+.035,2*(d+margin),masonry?stone:earth,masonry?7:0,'nsewt');
  }
  if(kind==='join')return;
  const edge=.26,posts=r.posts.slice();
  if(kind==='house' && far!==2){
    // The eave columns are inboard of the verandah. Its outer joist has its own supports.
    for(const side of [-1,1]){
      const nx=Math.max(1,Math.round(2*w/3.15)),nz=Math.max(1,Math.round(2*d/3.15));
      for(let i=0;i<=nx;i++)posts.push([x-w+edge+i*2*(w-edge)/nx,z+side*(d-edge),.11]);
      for(let i=1;i<nz;i++)posts.push([x+side*(w-edge),z-d+edge+i*2*(d-edge)/nz,.11]);
    }
  }
  const support = measured ? supportByDeck.get(x+','+z) : null;
  for(const [i,[px,pz,rad]] of posts.entries()){
    if (measured) {
      const seat=postSeat(r), bed=support?.bed ?? postBase(r);
      if(far===2){
        // At long distances the shaft is narrower than a screen pixel.
        // Use crossed faces and a plain stone block under each measured post.
        f.box(px,bed-.09,pz,rad*2.85,seat-bed+.09,rad*2.85,stone,0,'nsewt');
        if(support?.head!=null){
          const top=support.head,v=rad*.68;
          for(const sign of [-1,1]){
            const a=px-v,b=px+v,c=pz-v*sign,d=pz+v*sign;
            f.quad([a,seat,c],[b,seat,d],[b,top,d],[a,top,c],dark);
          }
        }
        continue;
      }
      post(f,px,pz,y,rad,far,bed,seat,true);
      // A sawn underfloor strut supports the verandah edge where there is no source column.
      const missing = far===1 && support?.missing?.includes(i);
      const head = i>=r.posts.length ? y-h+.008 : missing ? support?.head : null;
      if (head!=null)
        f.box(px,seat,pz,rad*1.65,head-seat,rad*1.65,dark,0,'nsewt');
      continue;
    }
    if(link && !r.openFoundation && top>soil+.025)f.box(px,soil-.04,pz,rad*4.5,top-soil+.04,rad*4.5,stone,7,'nsewt');
    if(kind!=='pavilion')post(f,px,pz,y,rad,far, r.openFoundation ? postBase(r) : undefined, postSeat(r));
  }
  if(far===2)return;
  const beam=.13;
  for(const side of [-1,1]){
    f.box(x,y-h-beam,z+side*(d-edge),2*w-.23,beam,.17,dark,0,'nsewtb');
    f.box(x+side*(w-edge),y-h-beam,z,.17,beam,2*d-.23,dark,0,'nsewtb');
  }
}
function oldWall(r,lo,hi){
  if(!r.wall)return false;
  const [a,b,c,d,low,high]=r.wall,t=.065;
  if(lo[1]<low-t||hi[1]>high+t)return false;
  const same=(v,x)=>Math.abs(v-x)<t;
  return (same(lo[0],a)&&same(hi[0],c)&&(same(lo[2],b)&&same(hi[2],d)||same(lo[2],hi[2])&&(same(lo[2],b)||same(lo[2],d))))||
    (same(lo[2],b)&&same(hi[2],d)&&same(lo[0],hi[0])&&(same(lo[0],a)||same(lo[0],c)));
}
export function raiseTile(name,o,data,keepRoofShape=true) {
  const [lod,a,b]=name.split('_').map(Number),n=lod===2?4:1;
  const regions=floorRegions(a*n,b*n,n);if(!regions.length)return;
  const {pos,nor,color,idx,ranges,palaceOwners}=data,[cx,cy,cz,unit]=o;
  const palaceParts = palaceTiles.get(name)?.decks;
  const palaceSize = palaceParts?.length ?? 0;
  const wallsHere=regions.filter(r=>r.wall);
  const known=new Map(), at=(i)=>{
    const key=pos[i]*65536+pos[i+2];
    if(!known.has(key))known.set(key,upperAt(cx+pos[i]*unit,cz+pos[i+2]*unit));
    return known.get(key);
  };
  // Remove surveyed boards and wall boxes before moving the superstructure.
  for(let j=0;j<idx.length;j+=3){
    const i=idx[j]*4,k=idx[j+1]*4,l=idx[j+2]*4;
    const rgb=color[i]*65536+color[i+1]*256+color[i+2];
    if(![0xc9a977,0xa19987,0xe8e1d2,0x463b33].includes(rgb))continue;
    const lo=[0,1,2].map((axis)=>o[axis]+unit*Math.min(pos[i+axis],pos[k+axis],pos[l+axis]));
    const hi=[0,1,2].map((axis)=>o[axis]+unit*Math.max(pos[i+axis],pos[k+axis],pos[l+axis]));
    const x=(lo[0]+hi[0])/2,z=(lo[2]+hi[2])/2;
    let remove=false;
    if(rgb===0xc9a977){
      const r=floorAtPoint(x,z);
      const owner = palaceOwners?.[idx[j]];
      const deckVertex = v => (palaceOwners?.[v] ?? 0) > palaceSize;
      remove = +deckVertex(idx[j]) + +deckVertex(idx[j+1]) + +deckVertex(idx[j+2]) >= 2;
      remove ||= !!r && (!palaceDeck(r) || !palaceOwners || owner > 0) && Math.abs((lo[1]+hi[1])/2-oldTop(r,x,z))<1.15 && (hi[0]-lo[0]>.3||hi[2]-lo[2]>.3);
    }else if(rgb===0xa19987){
      const r=upperAt(x,z);remove=!!r && r.kind!=='house';
    }else if(hi[0]-lo[0]>2||hi[2]-lo[2]>2)remove=wallsHere.some(r=>oldWall(r,lo,hi));
    if(remove)idx[j+1]=idx[j+2]=idx[j];
  }
  // Runs address the original baked vertices, including members crossing a tile edge.
  // Only column heads move with the rigid roof. Their feet still meet the deck supports.
  const runs=vertexRuns[name]??[];
  const roofs=(keepRoofShape ? roofRuns[name] : null)??[];
  let run=0, roof=0;
  for(let i=0;i<pos.length;i+=4){
    const vertex=i/4;
    if(run<runs.length && vertex>=runs[run]+runs[run+1])run+=3;
    if(roof<roofs.length && vertex>=roofs[roof]+roofs[roof+1])roof+=3;
    if(roof<roofs.length && vertex>=roofs[roof]){
      const delta=roofs[roof+2];
      pos[i+1]+=delta;
      pos[i+3]+=Math.round(delta*unit*100);
      continue;
    }
    const frame=run<runs.length && vertex>=runs[run] ? roofFrames[runs[run+2]] : null;
    const code = palaceOwners?.[vertex] ?? 0;
    const owner = code ? palaceParts[(code - 1) % palaceSize] : null;
    const r = owner ?? frame?.deck ?? at(i);
    if(!r || !owner && palaceDeck(r))continue;
    const m=nor[i+3],rgb=color[i]*65536+color[i+1]*256+color[i+2],x=cx+unit*pos[i],z=cz+unit*pos[i+2],y=cy+unit*pos[i+1];
    if([7,8,9,16,21].includes(m)||[0x809568,0x9b8a6b,0xa19987,0xa39c8d].includes(rgb))continue;
    const old=oldTop(r,x,z);
    // Corridor plaster still reaches the ground when its head moves with the roof.
    if(owner && r.kind==='link' && rgb===0xe8e1d2 && y<old+.7)continue;
    // Shift each source building as a whole. A gate beside a deck keeps its
    // baked elevation, and neither roof borrows a neighbouring floor's offset.
    let dy = owner ? r.structureY - r.old : r.structureY-old+(frame?.lift??0);
    if(y<old+.30){
      const timberPost=rgb===0x463b33||rgb===0x6b4b35||rgb===0xa64032;
      const foot=timberPost ? columnFoot(x,z,y,owner) : null;
      if(foot!=null)dy=foot-y;
      else if(y<old-.25)continue;
    }
    const delta=Math.round(dy/unit);pos[i+1]+=delta;pos[i+3]+=Math.round(delta*unit*100);
  }
  const shapes=Array.from({length:n*n},()=>new Faces()), heights=shapes.map(()=>[]), previous=[];
  for(const r of regions){
    const ta=Math.floor(r.x/240)-a*n,tb=Math.floor(r.z/240)-b*n;
    const own=ta>=0&&ta<n&&tb>=0&&tb<n;
    if(own){
      const cell=tb*n+ta,f=shapes[cell],start=f.m.length;
      addFloor(f,r,lod,previous);
      if (lod === 2 && gables.has(r)) addDistantGable(f, r, gables.get(r));
      if(r.wall)walls(f,r,lod);
      if(f.m.length>start)heights[cell].push({end:f.m.length,base:r.soil??r.plinth??r.old});
    }
    if(r.kind!=='approach')previous.push(r);
  }
  const count=shapes.reduce((a,f)=>a+f.m.length,0),oldCount=pos.length/4;
  if(!count)return;
  for(const k of ['pos','nor','color']){const arr=data[k],out=new arr.constructor(arr.length+count*4);out.set(arr);data[k]=out;}
  let v=oldCount,j=0;
  const result=oldCount+count>65535?new Uint32Array(idx.length+count):new Uint16Array(idx.length+count);
  for(const [cell,f] of shapes.entries()){
    const start=ranges.length?ranges[cell*2]:0,len=ranges.length?ranges[cell*2+1]:idx.length,begin=j;
    result.set(idx.subarray(start,start+len),j);j+=len;
    let layer=0;
    for(let k=0;k<f.m.length;k++,v++){
      if(k===heights[cell][layer].end)layer++;
      const i=4*v;for(let d=0;d<3;d++){
        data.pos[i+d]=Math.round((f.p[k*3+d]-o[d])/unit);data.nor[i+d]=Math.round(f.n[k*3+d]*127);data.color[i+d]=f.c[k*3+d];
      }
      data.pos[i+3]=Math.round((f.p[k*3+1]-heights[cell][layer].base)*100);
      data.nor[i+3]=f.m[k];result[j++]=v;
    }
    if(ranges.length){ranges[cell*2]=begin;ranges[cell*2+1]=j-begin;}
  }
  data.idx=result;
}
