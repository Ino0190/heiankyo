import { THREE, PI } from '../core/core.js';
import { Mesh3 } from '../presentation/mesh.js';
import { haulFinish as tag } from '../presentation/haul-finish.js';
import { addPlainWheel, appendGeometry, roadLoads } from './haul-shapes.js';
import { cartVertices } from './kuruma.js';

const color = hex => new THREE.Color(hex);
const wheelTint=color(0x181b1d), oldCargo=color(0x8a7350);
const axleWood=color(0x644833);
const match=(data,i,c)=>Math.abs(data[i+6]-c.r)+Math.abs(data[i+7]-c.g)+Math.abs(data[i+8]-c.b)<.0005;
export const freightWheel = { y:.92, z:-1, radius:.94, halfTrack:1.34 };

export function axle(mesh,x,y,z,halfTrack,rad=.073) {
  const tube=(r0,r1,length,p,tint,finish)=>{
    const g=new THREE.CylinderGeometry(r0,r1,length,10).rotateZ(PI/2).translate(p,y,z);
    appendGeometry(mesh,g,tint,finish);
    g.dispose();
  };
  tube(rad,rad,2*halfTrack,x,axleWood,tag.timber);
  for(const side of [-1,1]){
    tube(rad*.67,rad*.67,.045,x+side*(halfTrack+.116),color(0x403c34),tag.bronze);
  }
}

function roadWheels(spokes) {
  const mesh=new Mesh3();
  const {y,z,radius,halfTrack}=freightWheel;
  for(const side of [-1,1]){
    addPlainWheel(mesh,side*halfTrack,y,z,{radius,width:.182,hubLength:.224,spokes,material:98});
  }
  return cartVertices(mesh);
}

export function refineRoadFreight(parts,data) {
  const edited=[];
  const goods=cartVertices(roadLoads());
  const shape=new Mesh3();
  axle(shape,0,freightWheel.y,freightWheel.z,freightWheel.halfTrack);
  const under=cartVertices(shape), wheels=[12,10,8].map(roadWheels);
  const install=(name, convert, supplement)=>{
    parts[name]=parts[name].map((p,lod)=>{
      const at=(data.length+edited.length)/12;
      for(let j=p.at;j<p.at+p.n;j+=3) {
        const i=j*12;
        const type=convert(i,lod);
        if(type===null) continue;
        for(let k=i;k<i+36;k+=12){
          const x=data[k],y=data[k+1],z=data[k+2];
          if(!type){edited.push(...data.subarray(k,k+12));continue;}
          const deck=type===tag.boards;
          const u=deck?z:z+.21*x, v=deck?x/.271:y+.71*x;
          edited.push(x,y,z,data[k+3],data[k+4],data[k+5],data[k+6],data[k+7],data[k+8],type,u,v);
        }
      }
      if(supplement){
        for(const v of under) edited.push(v);
        for(const v of wheels[lod]) edited.push(v);
        if(!lod&&name==='荷車') for(const v of goods) edited.push(v);
      }
      return {...p,at,n:(data.length+edited.length)/12-at};
    });
  };
  for(const name of ['荷車','空荷車']) install(name,(i,lod)=>{
    if(match(data,i,wheelTint)) return null;
    if(match(data,i,oldCargo)) return lod?tag.cloth:null;
    return data[i+4]>.98&&data[i+1]<1.20&&Math.abs(data[i])<=1.101&&data[i+2]<=1.301 ? tag.boards : tag.timber;
  },true);
  for(const name of ['人夫荷','人夫帽荷','人夫笠灰荷','行商']) install(name,i=>{
    return match(data,i,oldCargo)?(name==='行商'?tag.wicker:tag.straw):0;
  },false);
  const result=new Float32Array(data.length+edited.length);
  result.set(data);
  result.set(edited,data.length);
  return result;
}
