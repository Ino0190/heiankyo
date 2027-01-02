import { THREE, PI, sin, cos } from '../core/core.js';
import { Mesh3 } from '../presentation/mesh.js';
import { haulFinish as tag } from '../presentation/haul-finish.js';

const color=n=>new THREE.Color(n);
const hemp=color(0x806447);
export function cord(mesh, points, r=.017, tint=hemp, material=tag.rope, segments=18){
  const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
  const data=new THREE.TubeGeometry(curve,segments,r,6);
  appendGeometry(mesh,data,tint,material);
  data.dispose();
}
export function appendGeometry(mesh,geometry,tint,material){
  const {position,normal,uv}=geometry.attributes;
  for(let i=0;i<(geometry.index?.count??position.count);i++){
    const j=geometry.index?geometry.index.getX(i):i;
    mesh.p.push(position.getX(j),position.getY(j),position.getZ(j));
    mesh.n.push(normal.getX(j),normal.getY(j),normal.getZ(j));
    mesh.c.push(tint.r,tint.g,tint.b);
    mesh.q.push(uv?.getX(j)??0,uv?.getY(j)??0);
    mesh.m.push(material);
  }
}
// 木の荷車の車輪。輪木の角を落とし、中心の木の轂から輻を伸ばす。
export function addPlainWheel(mesh,x,y,z,{
  radius, width, hubLength, spokes=12, material=tag.wheel, tint=0x6c4c32,
}) {
  const start = mesh.m.length;
  const wood = color(tint);
  const tones = [.93,1.04,.96,1.08,.98,.91,1.04,.97].map(k=>wood.clone().multiplyScalar(k));
  const profile = [[.797,-.35],[.823,-.50],[.971,-.50],[1,-.34],
    [1,.34],[.972,.50],[.819,.50],[.797,.35]];
  const arcSteps = spokes>10 ? 4 : spokes>8 ? 3 : 2;
  const at = (angle,idx) => {
    const [r,h] = profile[idx];
    return [x+width*h,y+radius*r*cos(angle),z+radius*r*sin(angle)];
  };
  for (let piece=0;piece<tones.length;piece++) {
    for (let k=0;k<arcSteps;k++) {
      const a=(piece+k/arcSteps)*2*PI/tones.length;
      const b=(piece+(k+1)/arcSteps)*2*PI/tones.length;
      for (let i=0;i<profile.length;i++) {
        const j=(i+1)%profile.length;
        mesh.quad(at(a,i),at(b,i),at(b,j),at(a,j),tones[piece],material);
      }
    }
  }

  const hub = new THREE.CylinderGeometry(radius*.151,radius*.155,hubLength,spokes)
    .rotateZ(PI/2).translate(x,y,z);
  appendGeometry(mesh,hub,wood.clone().multiplyScalar(.89),material);
  hub.dispose();
  const arm = new THREE.BoxGeometry(), position = arm.attributes.position;
  for (let i=0;i<position.count;i++) {
    const t=position.getY(i)+.5;
    position.setXYZ(i,position.getX(i)*width*(.55-.14*t),
      radius*(.114+.735*t),position.getZ(i)*radius*(.090-.035*t));
  }
  arm.computeVertexNormals();
  for (let k=0;k<spokes;k++) {
    const angle=(k+.235)*2*PI/spokes;
    const shape=arm.clone().rotateX(angle).translate(x,y,z);
    appendGeometry(mesh,shape,tones[(k+2)%tones.length],material);
    shape.dispose();
  }
  arm.dispose();
  // 木目の座標は車輪の中心と一緒に回る。
  const uvScale=.94/radius;
  for(let i=start;i<mesh.m.length;i++){
    mesh.q[2*i]=(mesh.p[3*i+2]-z)*uvScale;
    mesh.q[2*i+1]=(mesh.p[3*i+1]-y)*uvScale;
  }
}

export const riceBaleSize = { length:.62, radius:.222, rest:.238 };
let carriedRice;
export function riceBaleGeometry() {
  if(!carriedRice) {
    const mesh=new Mesh3();
    addRiceBale(mesh,0,0,0);
    carriedRice=mesh.geo();
  }
  return carriedRice;
}

export function addRiceBale(mesh,x,y,z,lod=0) {
  const {length,radius}=riceBaleSize;
  if(lod===0) {
    packedBale(mesh,x,y,z,length,radius);
    return;
  }
  // 遠景では縄の出っ張りも含めた輪郭で描く。
  const silhouette=lod===2?riceBaleSize.rest:radius;
  const body=new THREE.CylinderGeometry(silhouette,silhouette,length,lod===1?12:8)
    .rotateZ(PI/2).translate(x,y,z);
  appendGeometry(mesh,body,color(0xa9905e),tag.straw);
  body.dispose();
  for(const side of [-1,1]) {
    const end=new THREE.SphereGeometry(1,lod===1?8:6,lod===1?4:2,0,2*PI,0,PI/2)
      .scale(radius*.93,.044,radius*.93).rotateZ(-side*PI/2).translate(x+side*length*.5,y,z);
    appendGeometry(mesh,end,color(0xa58a53),tag.straw);
    end.dispose();
    if(lod===2) continue;
    const rope=new THREE.TorusGeometry(radius+.006,.012,4,12).rotateY(PI/2).translate(x+side*length*.26,y,z);
    appendGeometry(mesh,rope,hemp,tag.rope);
    rope.dispose();
  }
}

function packedBale(mesh,x,y,z,width,r){
  const c=color(0xa9905e);
  mesh.sheet((u,v)=>{
    const a=v*PI*2, rr=r*(.91+.09*sin(u*PI))*(1.+.031*sin(7*a+.8*u));
    return [[x+(u-.5)*width,y+rr*cos(a),z+rr*sin(a)],u*width,v*r*2*PI];
  },6,16,c,tag.straw,true);
  for(const s of [-1,1]){
    mesh.sheet((u,v)=>{
      const a=v*PI*2, rr=r*.91*u*(1.+.031*sin(7*a+(s+1)*.4));
      return [[x+s*(width*.50+.044*(1.-u*u)),y+rr*cos(a),z+rr*sin(a)],rr,v*r*2*PI];
    },3,16,color(0xa58a53),tag.straw,s===-1);
  }
  for(const o of [-.34,-.12,.15,.37]){
    const rr=r*(.91+.09*sin((o+.5)*PI))+.012;
    const ring=new THREE.TorusGeometry(rr,.019,5,18).rotateY(PI/2).translate(x+o*width,y,z);
    appendGeometry(mesh,ring,hemp,tag.rope);ring.dispose();
  }
}
export function packedCloth(mesh,x,y,z,w,h,d,tint,seed,lod=0){
  const s=new THREE.SphereGeometry(1,[16,10,6][lod],[10,6,4][lod]),p=s.attributes.position;
  for(let i=0;i<p.count;i++){
    const a=p.getX(i),b=p.getY(i),c=p.getZ(i);
    const q=k=>Math.sign(k)*Math.abs(k)**.53;
    const crease=1.-.075*sin(c*19.+a*6.+seed)*Math.max(0,b);
    p.setXYZ(i,x+q(a)*w/2*crease,y+q(b)*h/2*crease,z+q(c)*d/2*crease);
  }
  s.computeVertexNormals();appendGeometry(mesh,s,tint,tag.cloth);s.dispose();
  if(lod===2) return;
  for(const k of [-.23,.23]){
    const u=x+w*k;
    cord(mesh,[[u,y-h*.32,z-d*.47],[u,y,z-d*.493],[u,y+h*.419,z-d*.32],
    [u,y+h*.498,z],[u,y+h*.419,z+d*.32],[u,y,z+d*.493],[u,y-h*.32,z+d*.47]],.016,hemp,tag.rope,lod?8:15);
  }
}
function crate(mesh,x,y,z,w,h,d){
  for(let k=0;k<6;k++){
    const span=w*(k===0||k===5?.145:.1775);
    const center=x-w/2+(k===0?.0725:k===5?.9275:.145+.1775*(k-.5))*w;
    mesh.box(center,y,z,span-.009,h,d,color([0x896849,0x795b40,0x997554,0x826444][k%4]),tag.timber,'nsewtb');
  }
  for(const s of [-1,1]){
    mesh.box(x+s*(w/2-.092),y+h,z,.102,.055,d+.033,color(0x62472f),tag.timber,'nsewtb');
    mesh.box(x,y+.075,z+s*d*.501,w+.023,.065,.042,color(0x674c33),tag.timber,'nsewtb');
  }
}
export function roadLoads(deckY,lod){
  const mesh=new Mesh3();
  for(const z of [-2.52,-1.96]) for(const x of [-.45,.45])
    addRiceBale(mesh,x,deckY+riceBaleSize.rest,z,lod);
  crate(mesh,-.40,1.198,-.79,.72,.58,.89);
  packedCloth(mesh,.409,1.49,-.73,.77,.57,.88,color(0x9b845e),1,lod);
  packedCloth(mesh,.055,1.43,.27,1.58,.47,.87,color(0x7c745f),2,lod);
  packedCloth(mesh,-.23,1.72,.10,1.0,.22,.62,color(0x9a7859),3,lod);
  return mesh;
}
