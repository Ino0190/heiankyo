import { surveyedFloors } from './floor-survey.js';
import { residences } from './estate-layout.js';

// ひと続きの床は一つの絶対標高を使う。石の天端から板の上面までの寸法。
export const postToDeck = .40;
const grid = new Map(), size=20;
const isHall=r=>r.kind==='hall'||r.kind==='enclosed';
const isLink=r=>r.kind==='link'||r.kind==='join';
function cell(x,z) {return Math.floor(x/size)+','+Math.floor(z/size);}
function index(r) {
  for(let i=Math.floor((r.x-r.w-6)/size);i<=Math.floor((r.x+r.w+6)/size);i++)
    for(let j=Math.floor((r.z-r.d-6)/size);j<=Math.floor((r.z+r.d+6)/size);j++){
      const k=i+','+j;if(!grid.has(k))grid.set(k,[]);grid.get(k).push(r);
    }
}
const byHome=new Map(residences.map(h=>[[Math.round(h[0]*2),Math.round(h[1]*2)].join(','),h]));
export const floors=surveyedFloors.map(([kind,x,z,w,d,y,old,sx,sz,plinth,head,wall,posts,label,soil])=>{
  const r={kind,x,z,w,d,y,old,sx,sz,plinth,head,wall,posts,label,soil,structureY:y,doors:[]};
  if(kind==='house')r.home=byHome.get([Math.round(x*2),Math.round(z*2)].join(',')) ??
    residences.find(h=>Math.abs(h[0]-x)<.04 && Math.abs(h[1]-z)<.04);
  index(r);return r;
});
const near=(x,z)=>grid.get(cell(x,z))||[];
export const contains=(r,x,z,extra=0)=>Math.abs(x-r.x)<=r.w+extra && Math.abs(z-r.z)<=r.d+extra;
export const oldTop=(r,x,z)=>r.old+(x-r.x)*r.sx+(z-r.z)*r.sz;

// 基壇を増し積みした高さを板床に使う。屋根と小壁の旧標高は別に保持する。
const innerPalace = r => isHall(r) && r.x > 88 && r.x < 240 && r.z > -219 && r.z < -22;
export const suzakuinDeck = r => r.label?.startsWith('朱雀院');
export const palaceDeck = r => innerPalace(r) || r.label === '内裏回廊' || r.label === '内裏内郭回廊' || suzakuinDeck(r);
// 町尻殿の寝殿・対屋・渡殿・釣殿は、この街区内の実測床。
export const machijiriDeck = r => r.x > 1033 && r.x < 1095 && r.z > 581 && r.z < 672 &&
  ['house','link','pavilion','join'].includes(r.kind);
export const shindenDeck = r => r.kind==='house' ||
  r.kind==='link' && r.label==='渡殿' || r.kind==='pavilion' && r.label==='釣殿';
export const measuredFoundation = r => shindenDeck(r) || suzakuinDeck(r);
const estatePostToDeck = .45;
const openFoundation = r => innerPalace(r) || measuredFoundation(r);
export const postBase = r => r.plinth ?? r.soil;
const deck = r => r.kind !== 'approach' && r.kind !== 'step';
const surveyedSteps = new Map();
const courts = new Map();
for (let i = 0; i < floors.length; i++) {
  const approach = floors[i];
  if (approach.kind !== 'approach') continue;
  const first = floors[i + 1], treads = [];
  if (first?.kind !== 'step') continue;
  while (floors[i + 1]?.kind === 'step') treads.push(floors[++i]);
  const oldDeck = approach.y + (first.y - approach.y) * (treads.length + 1) / treads.length;
  const gap = r => Math.hypot(Math.max(0, Math.abs(r.x-first.x)-r.w), Math.max(0, Math.abs(r.z-first.z)-r.d));
  const parent = near(first.x,first.z).filter(r => deck(r) && Math.abs(r.y-oldDeck)<.003)
    .sort((a,b) => gap(a)-gap(b))[0];
  if (parent) {
    surveyedSteps.set(treads, { parent, approach });
    courts.set(parent, Math.max(courts.get(parent) ?? -Infinity, approach.y));
  }
}

const visited = new Set();
for (const first of floors) {
  if (!openFoundation(first) || visited.has(first)) continue;
  const members = [first];
  visited.add(first);
  for (let i=0;i<members.length;i++) {
    const r=members[i];
    for (let x=r.x-r.w-.12;x<r.x+r.w+.12+size;x+=size)
      for (let z=r.z-r.d-.12;z<r.z+r.d+.12+size;z+=size)
        for (const q of near(x,z))
          if (!visited.has(q) && deck(q) && q.structureY===first.structureY &&
              Math.abs(q.x-r.x)<=q.w+r.w+.12 && Math.abs(q.z-r.z)<=q.d+r.d+.12) {
            visited.add(q);
            members.push(q);
          }
  }
  // 礎石と床板を納める高さを確保し、渡殿も含めて床面を一段でつなぐ。
  const desired = first.structureY - .60;
  let y = desired;
  for (const r of members) {
    if (r.kind === 'house') y = Math.max(y, desired + .12);
    if (r.plinth != null) y = Math.max(y, r.plinth + .18);
    if (courts.has(r)) y = Math.max(y, courts.get(r) + .14);
    if (measuredFoundation(r) && r.kind!=='join')
      y = Math.max(y, postBase(r) + estatePostToDeck + .10);
  }
  // Preserve the shared level between halls and passages.
  const limit = members.some(measuredFoundation) ? y : Math.min(first.structureY,y);
  const finishedY = Math.round(limit*1000)/1000;
  for (const r of members) {
    r.y = finishedY;
    r.openFoundation = true;
  }
}
for (const [steps,{parent,approach}] of surveyedSteps) {
  if (!parent.openFoundation) continue;
  for (let i=0;i<steps.length;i++)
    steps[i].y = parent.y + (approach.y-parent.y) * (i+1)/(steps.length+1);
}

export const postSeat = r => measuredFoundation(r) ? r.y-estatePostToDeck : r.openFoundation
  ? Math.min(r.y-.095, postBase(r)+.19)
  : r.y-postToDeck;
const rooms=floors.filter(isHall);
for(const r of rooms){
  const [x0,z0,x1,z1]=r.wall;
  const around=new Set();
  for(let i=x0-5;i<x1+size+5;i+=size)for(let j=z0-5;j<z1+size+5;j+=size)
    for(const n of near(i,j))if(isLink(n))around.add(n);
  for(const n of around){
    for(const [side,axis,face] of [['west',0,x0],['east',0,x1],['north',1,z0],['south',1,z1]]){
      const center=axis?n.z:n.x,radius=axis?n.d:n.w,along=axis?n.x:n.z,width=axis?n.w:n.d;
      const outer=side==='west'||side==='north'?-1:1;
      if((center-face)*outer<0 || Math.abs(center-face)>radius+Math.max(.7,axis?r.d-(z1-z0)/2:r.w-(x1-x0)/2)+.25)continue;
      const lo=Math.max(along-width+.13,axis?x0:z0),hi=Math.min(along+width-.13,axis?x1:z1);
      if(hi-lo>.68)r.doors.push({side,lo,hi});
    }
  }
}
// A garden entrance needs a flight as well as the level covered connections.
for(const r of [...floors]){
  if(!(isHall(r)||r.kind==='house'))continue;
  const z=r.z+r.d;
  if(near(r.x,z+1).some(n=>n.kind==='step' && Math.abs(n.x-r.x)<r.w && Math.abs(n.z-z)<2.2))continue;
  // Match the stair to a clear bay, leaving the central passage available.
  const south=Math.max(...r.posts.map(p=>p[1]));
  const columns=r.posts.filter(p=>Math.abs(p[1]-south)<.07).map(p=>p[0]).sort((a,b)=>a-b);
  const candidates=columns.slice(1).map((v,i)=>(v+columns[i])/2)
    .sort((a,b)=>Math.abs(a-r.x)-Math.abs(b-r.x));
  const x=candidates.find(x=>!near(x,z+1).some(n=>isLink(n)&&contains(n,x,z+.3,.4)));
  if(x===undefined)continue;
  const ground=r.soil??r.plinth??r.old-.95;
  const count=Math.max(1,Math.ceil((r.y-ground)/.20)),run=.36,w=Math.min(1.15,r.w*.32);
  for(let i=0;i<count;i++){
    const s={kind:'stair',flight:r,tread:i,x,z:z+(i+.5)*run,w,d:run/2+.004,y:r.y-(i+1)*(r.y-ground)/(count+1),old:ground,sx:0,sz:0,soil:ground,posts:[],doors:[]};
    floors.push(s);index(s);
  }
  if(r.kind==='enclosed')r.doors.push({side:'south',lo:x-w,hi:x+w});
}
floors.forEach((r,i)=>r.order=i);
export function floorAtPoint(x,z) {
  let got=null;
  for(const r of near(x,z))if(contains(r,x,z,.012)&&(!got||r.y>got.y))got=r;
  return got;
}
export function upperAt(x,z) {
  let best=null,min=Infinity;
  for(const r of near(x,z)){
    if(r.kind==='step'||r.kind==='stair'||r.kind==='join'||r.kind==='approach')continue;
    const dx=Math.max(0,Math.abs(x-r.x)-r.w),dz=Math.max(0,Math.abs(z-r.z)-r.d);
    if(dx>(isLink(r)?1.6:4.1)||dz>(isLink(r)?1.6:4.1))continue;
    const distance=dx*dx+dz*dz+(isLink(r) ? .04 : 0);
    if(distance<min){min=distance;best=r;}
  }
  return best;
}
// At an overlap, a column can belong to the passage even when its foot
// projects onto the verandah. Use the measured shaft, independently of the slab.
export function columnFoot(x,z,y,owner) {
  for(const r of owner ? [owner] : near(x,z)){
    if(y>oldTop(r,x,z)+.30 || !contains(r,x,z,.55))continue;
    if(r.posts.some(([px,pz,radius])=>Math.abs(px-x)<radius+.045 && Math.abs(pz-z)<radius+.045))
      return r.kind==='pavilion' && !measuredFoundation(r) ? Math.min(y,r.soil-.10) : postSeat(r);
  }
  return null;
}
export function displacedHeight(x,z,y) {
  const r=upperAt(x,z);
  return r && (!palaceDeck(r) || contains(r,x,z)) && y>oldTop(r,x,z)+.85 ? y+r.structureY-oldTop(r,x,z) : y;
}
export function floorBlocked(x,z,r=floorAtPoint(x,z)) {
  if(!r)return false;
  for(const h of near(x,z)){
    if(!contains(h,x,z,.28))continue;
    // The rendered gallery shafts are faceted. Leave a small contact tolerance
    // at their outer edge so the walker's shoulder clears the covered bay.
    const tolerance=h.label==='渡殿' ? .035 : 0;
    if(h.posts.some(([px,pz,rad])=>(px-x)**2+(pz-z)**2<(rad-tolerance)**2))return true;
    if(h.home){
      const [cx,cz,w,d,nx,nz,sx,sz]=h.home;
      if(x>=cx+w-w*2*sx/nx&&x<=cx+w+.07&&z>=cz-d-.07&&z<=cz-d+d*2*sz/nz)return true;
    }
    if(h.kind==='enclosed'){
      const [a,b,c,d]=h.wall;
      for(const [side,dist,u,lo,hi] of [['west',x-a,z,b,d],['east',x-c,z,b,d],['north',z-b,x,a,c],['south',z-d,x,a,c]]){
        if(Math.abs(dist)<.10 && u>lo && u<hi && !h.doors.some(k=>k.side===side && u>k.lo&&u<k.hi))return true;
      }
    }
  }
  return false;
}
export function floorRegions(a,b,n=1) {
  const result=new Set();
  for(let i=a*240-6;i<=(a+n)*240+size+6;i+=size)
    for(let j=b*240-6;j<=(b+n)*240+size+6;j+=size)for(const r of near(i,j))result.add(r);
  return [...result].sort((r,s)=>r.order-s.order);
}
