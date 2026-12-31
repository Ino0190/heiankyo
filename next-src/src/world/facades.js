import { THREE, gunzip } from '../core/core.js';
import { dress } from '../environment/air.js';
import { Y } from './terrain.js';
import { scene } from '../presentation/scatter.js';
import { floorAtPoint } from './raised-floors.js';
import { facadeParts } from './facade-parts.js';

// 遠くでは既存の建物タイルを使う。小さな建具は視点に近いものだけを一度に描く。
const cell=48, housing=new Map(), publicBuildings=new Map(), shrines=new Map();
const geometry=new THREE.BoxGeometry(1,1,1);
geometry.setAttribute('aM',new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count),1));
const material=dress(new THREE.MeshLambertMaterial(),{
  head:'attribute float iSurface; varying vec2 vBoard; varying vec2 vGrain; varying float vSurface;',
  fhead:'varying vec2 vBoard; varying vec2 vGrain; varying float vSurface;',
  move:`vec3 size=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
    vec3 g=position*size;vBoard=g.xz;
    vGrain=size.y>max(size.x,size.z)?vec2(g.y,abs(normal.x)>.5?g.z:g.x):
      (size.x>size.z?vec2(g.x,abs(normal.y)>.5?g.z:g.y):vec2(g.z,abs(normal.y)>.5?g.x:g.y));
    vGrain+=vec2(I*19.,I*4.);vSurface=iSurface;`,
  paint:`float fleck=vn(vW.xz*1.4+vW.y*1.9);
    if(vSurface>1.5) {
      float row=floor(vBoard.y/.27),along=vBoard.x+3.*h21(vec2(row,5.));
      vec2 period=vec2(4.4,.27),q=vec2(along,vBoard.y),edge=(.5-abs(fract(q/period)-.5))*period;
      vec2 aa=clamp(fwidth(vBoard)*.55,.001,.08);
      vec2 seam=(1.-smoothstep(vec2(.005)-aa,vec2(.005)+aa,edge))*(1.-smoothstep(.04,.16,fwidth(vBoard)));
      C*=(.86+.22*h21(vec2(floor(along/4.4),row))+.09*vn(vBoard*vec2(.7,32.)))*(1.-.38*max(seam.x,seam.y));
    } else if(vSurface>.5) C*=.91+.16*fleck;
    else {float v=vn(vec2(vGrain.x*.9,vGrain.y*42.+2.7*vn(vGrain*vec2(.45,4.))));
      C*=(.96+.07*fleck)*(1.+.21*(v-.5)*(1.-smoothstep(.013,.066,fwidth(vGrain.y))));}`,
});
const tint=new Map(),last=new THREE.Vector3(Infinity,Infinity,Infinity);
let mesh,ready=false;
export async function load() {
  const rows=JSON.parse(new TextDecoder().decode(await gunzip('facades.gz')));
  for(const row of rows) {
    if(row[0]==='hallfloor' && floorAtPoint(row[1],row[2]))continue;
    const shrine=row[0]==='sanctuary'||row[0]==='plankwall'||row[0]==='hallfloor';
    const index=row[0]==='body'||row[0]==='deck'?housing:shrine?shrines:publicBuildings;
    const key=Math.floor(row[1]/cell)+','+Math.floor(row[2]/cell);
    if(!index.has(key))index.set(key,[]);
    index.get(key).push(row);
  }
  ready=true;
}
function nearby(index,eye,range,rows,coarseRows=rows) {
  for(let i=Math.floor((eye.x-range)/cell);i<=Math.floor((eye.x+range)/cell);i++)
    for(let j=Math.floor((eye.z-range)/cell);j<=Math.floor((eye.z+range)/cell);j++)
      for(const row of index.get(i+','+j)||[]) {
        const dx=row[1]-eye.x,dz=row[2]-eye.z,dy=row[3]-eye.y;
        const dist=dx*dx+dz*dz+dy*dy;
        if(dist<range*range)(dist<48*48?rows:coarseRows).push(row);
      }
}
function allocate(n) {
  if(mesh) {scene.remove(mesh);mesh.dispose();}
  geometry.setAttribute('iSurface',new THREE.InstancedBufferAttribute(new Float32Array(n),1).setUsage(THREE.DynamicDrawUsage));
  mesh=new THREE.InstancedMesh(geometry,material,n);
  mesh.name='近くの住宅・官衙・寺社の建具';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.receiveShadow=true;mesh.castShadow=true;mesh.frustumCulled=false;
  scene.add(mesh);
}
export function tick(eye) {
  if(!ready || eye.distanceToSquared(last)<25)return;
  last.copy(eye);
  const rows=[],coarse=[];
  nearby(housing,eye,94,rows,coarse);nearby(publicBuildings,eye,132,rows);
  for(const list of shrines.values())for(const row of list)if(Math.hypot(row[1]-eye.x,row[2]-eye.z,row[3]-eye.y)<500)rows.push(row);
  if(!rows.length && !coarse.length) {if(mesh)mesh.visible=false;return;}
  // セルを出入りしたときだけ組み直す。行列を直接詰め、部材ごとの Object3D は作らない。
  let count=0;
  const write=(x,y,z,c,s,w,h,d,color,finish)=>{
    if(mesh && count<mesh.instanceMatrix.count) {
      const a=mesh.instanceMatrix.array,i=count*16;
      a[i]=c*w; a[i+2]=-s*w; a[i+5]=h; a[i+8]=s*d; a[i+10]=c*d;
      a[i+12]=x;a[i+13]=y;a[i+14]=z;
      if(!tint.has(color))tint.set(color,new THREE.Color(color));
      geometry.attributes.iSurface.array[count]=finish;
      mesh.setColorAt(count,tint.get(color));
    }
    count++;
  };
  const fill=()=>{
    for(const row of rows)facadeParts(row,write,Y);
    for(const row of coarse)facadeParts(row,write,Y,true);
  };
  fill();
  if(!mesh || count>mesh.instanceMatrix.count) {
    allocate(2**Math.ceil(Math.log2(Math.max(count,256))));
    count=0;
    fill();
  }
  geometry.attributes.iSurface.clearUpdateRanges();geometry.attributes.iSurface.addUpdateRange(0,count);
  geometry.attributes.iSurface.needsUpdate=true;
  mesh.visible=true;mesh.count=count;
  mesh.instanceMatrix.clearUpdateRanges();mesh.instanceMatrix.addUpdateRange(0,count*16);
  mesh.instanceColor.clearUpdateRanges();mesh.instanceColor.addUpdateRange(0,count*3);
  mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;
}
