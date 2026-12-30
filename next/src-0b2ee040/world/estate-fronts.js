// 街の建具。元の三角形と同じ240m区画へ入れ、距離の切替・影・画面外の省略を共有する。
import { Faces } from '../presentation/faces.js';
import { residences, palaces } from './estate-layout.js';
import { buildings, estate, openings } from './shinden-bays.js';
import { addBay, colors } from './joinery.js';

const grid = new Map(), size = 240;
function register(h) {
  h.bays = openings(h);
  // 焼いた三角形は重心で区画に入る。境界の向こう側の面も同じ建具として拾う。
  for (let a=Math.floor((h.x-h.w-3)/size); a<=Math.floor((h.x+h.w+3)/size); a++)
    for (let b=Math.floor((h.z-h.d-3)/size); b<=Math.floor((h.z+h.d+3)/size); b++) {
      const key = a+'_'+b;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(h);
    }
}
for (const [x,z,w,d,nx,nz,sx,sz,top,slopeX,slopeZ,blind] of residences) {
  // 調度と半透明の御簾を持つ山吹殿の四棟は、misu.js の実体を使う。
  if (buildings.some(b => Math.abs(b.x+estate.x-x)<.1 && Math.abs(b.z+estate.z-z)<.1)) continue;
  register({ x,z,w,d,nx,nz,store:[sx,sz],top,slopeX,slopeZ,blind });
}
for (const [label,x,z,w,d,nx,nz,front,top,low,high] of palaces)
  register({ label,x,z,w,d,nx,nz,front,top,low,high,slopeX:0,slopeZ:0 });

const palette = Object.fromEntries(Object.entries(colors).map(([k,v]) => [k,{r:v>>16,g:v>>8&255,b:v&255}]));
const patterns = new Map();
function pattern(b, distant) {
  const span = Math.round(b.span*100)/100;
  const key = [span,b.side,b.blind,b.entry,distant].join('/');
  if (patterns.has(key)) return patterns.get(key);
  const f = new Faces(), vertices = [], indices = [], seen = new Map();
  addBay({...b,x:0,z:0,span}, 0, f, f, distant, palette);
  for (let i=0;i<f.m.length;i++) {
    const j=i*3;
    const v = [f.p[j],f.p[j+1],f.p[j+2], Math.round(f.n[j]*127),Math.round(f.n[j+1]*127),Math.round(f.n[j+2]*127),
      f.m[i],f.c[j],f.c[j+1],f.c[j+2]];
    const key=v.join(',');
    if (!seen.has(key)) {
      seen.set(key,vertices.length);
      vertices.push(v);
    }
    indices.push(seen.get(key));
  }
  const result = { vertices, indices };
  patterns.set(key,result);
  return result;
}

function removedVertices(halls, origin, {pos,nor,color}) {
  const [cx,cy,cz,unit] = origin, mask = new Uint8Array(pos.length/4);
  for (let i=0;i<pos.length;i+=4) {
    const rgb = (color[i]<<16) | (color[i+1]<<8) | color[i+2], m = nor[i+3];
    const blind = m===0 && rgb===0xa8894f, shutter = m===6 && rgb===0x8f6f4c;
    const wall = (m===5 && rgb===0xe8e1d2) || (m===0 && rgb===0x463b33);
    if (!(blind || shutter || wall)) continue;
    const x=cx+pos[i]*unit, z=cz+pos[i+2]*unit, y=cy+pos[i+1]*unit;
    for (const h of halls) {
      const dx=Math.abs(x-h.x), dz=Math.abs(z-h.z);
      if (h.front) {
        // 二段の箱の正面と天板だけを外す。柱・梁や背面・脇の壁も同じ材色を使う。
        if (!wall || y<h.low-.04 || y>h.high+.04 || Math.abs(dx-h.w)>.035 || Math.abs(dz-h.d)>.035) continue;
        const front = h.front==='east' ? x>h.x : z>h.z;
        mask[i/4] = (front ? 2 : 0) | (Math.abs(nor[i+1])>110 ? 4 : 0);
      } else if ((blind && dx<h.w*.72+.07 && Math.abs(z-h.blind)<.18) ||
                 (shutter && dx<h.w+.22 && dz<h.d+.22 && (Math.abs(dx-h.w)<.22 || Math.abs(dz-h.d)<.22))) {
        mask[i/4] = 1;
      }
      if (mask[i/4]) break;
    }
  }
  return mask;
}

// data の描画配列を差し替える。ゲームの床・衝突・入室データはこの配列を使わない。
export function dressTile(name, origin, data) {
  const [lod,a,b] = name.split('_').map(Number), n = lod===2 ? 4 : 1;
  const halls = new Set(), cells = [];
  let extraVertices = 0, extraIndices = 0;
  for (let row=0;row<n;row++) for (let col=0;col<n;col++) {
    const x=a*n+col, z=b*n+row, items=[];
    cells.push(items);
    for (const h of grid.get(x+'_'+z) || []) {
      halls.add(h);
      for (const bay of h.bays) {
        if (Math.floor(bay.x/size)!==x || Math.floor(bay.z/size)!==z) continue;
        const shape=pattern(bay,lod!==0);
        items.push({ bay, shape, y:h.top+h.slopeX*(bay.x-h.x)+h.slopeZ*(bay.z-h.z) });
        extraVertices+=shape.vertices.length;
        extraIndices+=shape.indices.length;
      }
    }
  }
  if (!halls.size) return;
  const mask=removedVertices(halls,origin,data);
  const oldCount=mask.length, count=oldCount+extraVertices;
  const pos=new Int16Array(count*4), nor=new Int8Array(count*4), color=new Uint8Array(count*4);
  pos.set(data.pos); nor.set(data.nor); color.set(data.color);
  const idx = count>65535 ? new Uint32Array(data.idx.length+extraIndices) : new Uint16Array(data.idx.length+extraIndices);
  const ranges = data.ranges.slice(), [cx,cy,cz,unit]=origin;
  let at=0, vertex=oldCount;
  for (const [cell,items] of cells.entries()) {
    const start=ranges.length ? data.ranges[cell*2] : 0, len=ranges.length ? data.ranges[cell*2+1] : data.idx.length, offset=at;
    for (let i=start;i<start+len;i+=3) {
      const p=data.idx[i],q=data.idx[i+1],r=data.idx[i+2];
      if (mask[p]&mask[q]&mask[r]) continue;
      idx[at++]=p; idx[at++]=q; idx[at++]=r;
    }
    for (const {bay,shape,y} of items) {
      const first=vertex;
      for (const [x,dy,z,nx,ny,nz,m,r,g,b] of shape.vertices) {
        const i=4*vertex++;
        pos[i]=Math.round((bay.x+x-cx)/unit);pos[i+1]=Math.round((y+dy-cy)/unit);pos[i+2]=Math.round((bay.z+z-cz)/unit);
        pos[i+3]=Math.round(dy*100);
        nor[i]=nx;nor[i+1]=ny;nor[i+2]=nz;nor[i+3]=m;
        color[i]=r;color[i+1]=g;color[i+2]=b;
      }
      for (const k of shape.indices) idx[at++]=first+k;
    }
    if (ranges.length) { ranges[cell*2]=offset; ranges[cell*2+1]=at-offset; }
  }
  Object.assign(data,{pos,nor,color,idx:idx.subarray(0,at),ranges});
}
