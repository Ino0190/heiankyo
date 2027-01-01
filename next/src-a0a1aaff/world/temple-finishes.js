// The two small temple compounds were baked from meshes with plain colors.
// Match their original colors only inside the measured compound boundaries.
const temples = [
  { x:1575.53,z:2302.92, gate:2335.37, front:2311.52, window:5.7, hex:false },
  { x:1636.18,z:1359.79, gate:1392.24, front:1369.09, window:0, hex:true },
];
export const templeFinish = { tile:24, soffit:28, ridge:32, door:33, grille:34, post:35, beam:36, earth:37 };
export const eaveAxes = [[1,0],[0,1],[.5,Math.sqrt(3)/2],[.5,-Math.sqrt(3)/2]];
const tags = templeFinish;
const palette = { roof:0x4a4f55, ridge:0x30363b, plaster:0xd8cdb4, lacquer:0xa64032, wood:0x46382c, platform:0x9b8a6b };
const originalColors=new Set(Object.values(palette));

function direction(x,z,hex){
  let axis=0, score=-1;
  for(const [i,[u,v]] of eaveAxes.entries()){
    if(!hex&&i>=2)break;
    const s=Math.abs(x*u+z*v);
    if(s>score){score=s;axis=i;}
  }
  return axis;
}
const rgbAt=(color,i)=>(color[i]<<16)|(color[i+1]<<8)|color[i+2];
const center=(pos,i,j,k,d)=> (pos[i+d]+pos[j+d]+pos[k+d])/3;
const extent=(pos,i,j,k,d)=>Math.max(pos[i+d],pos[j+d],pos[k+d])-Math.min(pos[i+d],pos[j+d],pos[k+d]);

export function finishTemple(name, origin, data){
  const [lod,tx,tz]=name.split('_').map(Number), size=lod===2?960:240;
  const candidates=temples.filter(t=>t.x+32>=tx*size&&t.x-32<=(tx+1)*size&&
    t.z+36>=tz*size&&t.z-29<=(tz+1)*size);
  if(!candidates.length)return;
  const {pos,nor,color,idx}=data,[ox,,oz,unit]=origin;
  const original=pos.length/4, copies=[], variants=new Map(), indices=[];
  function assign(at,tag,n,grounded){
    const vertex=idx[at];
    const key=`${vertex},${tag},${n?.join(',')??''},${+grounded}`;
    let out=variants.get(key);
    if(out==null){
      out=original+copies.length;
      variants.set(key,out);
      copies.push({vertex,tag,n,grounded});
    }
    indices.push(at,out);
  }
  for(let t=0;t<idx.length;t+=3){
    const i=idx[t]*4, j=idx[t+1]*4, k=idx[t+2]*4, old=nor[i+3], rgb=rgbAt(color,i);
    if((old!==0&&!(old===6&&rgb===palette.wood))||!originalColors.has(rgb))continue;
    const x=ox+unit*center(pos,i,j,k,0), z=oz+unit*center(pos,i,j,k,2);
    const temple=candidates.find(q=>Math.abs(x-q.x)<31 && z>q.z-28 && z<q.z+35.5);
    if(!temple)continue;
    let tag, normal=null;
    if(rgb===palette.roof){
      const ax=pos[j]-pos[i],ay=pos[j+1]-pos[i+1],az=pos[j+2]-pos[i+2];
      const bx=pos[k]-pos[i],by=pos[k+1]-pos[i+1],bz=pos[k+2]-pos[i+2];
      const nx=ay*bz-az*by, ny=az*bx-ax*bz, nz=ax*by-ay*bx, len=Math.hypot(nx,ny,nz);
      if(len<1)continue;
      if(ny/len>.3 && Math.hypot(nx,nz)/len>.15){
        tag=tags.tile+direction(nz,-nx,temple.hex);
        // The source cone interpolated normals across the hip. Keep each roof slope planar.
        normal=[nx,ny,nz].map(v=>Math.round(v/len*127));
      }else if(ny/len<-.3){
        const axis=Math.abs(z-temple.gate)<3?0:direction(z-temple.z,temple.x-x,temple.hex);
        tag=tags.soffit+axis;
      }else{
        tag=ny/len>.3?tags.ridge:tags.beam;
      }
    }else if(rgb===palette.plaster)tag=5;
    else if(rgb===palette.ridge)tag=tags.ridge;
    else if(rgb===palette.platform)tag=tags.earth;
    else if(old===6)tag=tags.door;
    else if(rgb===palette.wood && temple.window && Math.abs(z-temple.front)<.19 &&
             Math.abs(Math.abs(x-temple.x)-temple.window)<1.65)tag=tags.grille;
    else {
      const faceWidth=unit*Math.max(extent(pos,i,j,k,0),extent(pos,i,j,k,2));
      tag=faceWidth<1.55 && unit*extent(pos,i,j,k,1)>2.4?tags.post:tags.beam;
    }
    const gatePost=rgb===palette.lacquer && Math.abs(z-temple.gate)<.78 &&
      Math.abs(Math.abs(x-temple.x)-2.55)<.48;
    for(let q=t;q<t+3;q++)assign(q,tag,normal,gatePost&&pos[idx[q]*4+3]<120);
  }
  if(!copies.length)return;
  for(const key of ['pos','nor','color']){
    const source=data[key], out=new source.constructor(source.length+copies.length*4);
    out.set(source);
    for(const [i,{vertex,tag,n,grounded}] of copies.entries()){
      const to=source.length+i*4;
      out.set(source.subarray(vertex*4,vertex*4+4),to);
      if(key==='pos'&&grounded){
        // The height channel records the local terrain at this point. Extend the
        // existing timber into the soil, keeping the head and the crown beam in place.
        const dy=Math.round((out[to+3]*.01+.052)/unit);
        out[to+1]-=dy;
        out[to+3]-=Math.round(dy*unit*100);
      }
      if(key==='nor'){
        out[to+3]=tag;
        if(n)out.set(n,to);
      }
    }
    data[key]=out;
  }
  if(original+copies.length>65535&&idx.BYTES_PER_ELEMENT===2)data.idx=new Uint32Array(idx);
  for(let i=0;i<indices.length;i+=2)data.idx[indices[i]]=indices[i+1];
}
