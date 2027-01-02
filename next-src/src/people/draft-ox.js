import { THREE, clamp, sin, cos } from '../core/core.js';
import { Mesh3 } from '../presentation/mesh.js';
import { haulFinish } from '../presentation/haul-finish.js';
import { appendGeometry, cord } from './haul-shapes.js';

export const oxTints = {
  ame: new THREE.Color(0x8c4b32),
  cha: new THREE.Color(0x79543d),
  kuro: new THREE.Color(0x393431),
  kurocha: new THREE.Color(0x513b2d),
  shiro: new THREE.Color(0xb8aba0),
  madara: new THREE.Color(0x443832),
};
const white = new THREE.Color(0xc0b3a6);
const bell = (x, c, w) => Math.exp(-(((x-c)/w)**2));
const taper = (y, from, to) => {
  const k = clamp((y-from)/(to-from),0,1);
  return k*k*(3-2*k);
};
function mass(y,z) {
  const shoulder=bell(z,.20,.48);
  const flank=bell(z,-.41,.47);
  const front=taper(y,.36,.78);
  const low=taper(y,.37,.58);
  return [
    1.+front*(.25*shoulder+.095*flank),
    .085*bell(z,.19,.64)*taper(y,.81,1.25) - .092*low*bell(y,.61,.20)*bell(z,.41,.40),
  ];
}
// 蹄と顔の輪郭を保ち、前躯と腕のつけ根に厚みを加える。法線も変形の逆転置で補正。
export function reshapeOx(x,y,z,n) {
  if(y<.36||z>1.02||z< -1.12) return [[x,y,z],n];
  const h=.003;
  const [sx,dy]=mass(y,z),[syA,dyA]=mass(y-h,z),[syB,dyB]=mass(y+h,z);
  const [szA,dzA]=mass(y,z-h),[szB,dzB]=mass(y,z+h);
  const nx=n[0]/sx,ny=(n[1]-nx*x*(syB-syA)/(2*h))/(1.+(dyB-dyA)/(2*h));
  const nz=n[2]-(nx*x*(szB-szA)+ny*(dzB-dzA))/(2*h);
  const len=Math.hypot(nx,ny,nz)||1;
  return [[x*sx,y+dy,z],[nx/len,ny/len,nz/len]];
}
export function widenDraftOx(data, start = 0, end = data.length) {
  for (let i = start; i < end; i += 12) {
    const [xyz,n]=reshapeOx(data[i],data[i+1],data[i+2],data.subarray(i+3,i+6));
    data.set(xyz,i);
    data.set(n,i+3);
  }
  return data;
}
export function draftTint(out,k,raw,a,coat) {
  const y=raw[a+1],z=raw[a+2],x=raw[a];
  const tint=oxTints[coat], detail=clamp((raw[a+6]-.19)/.22,0,1);
  const value=.74+.51*detail+.10*bell(z,.24,.47)*taper(y,.83,1.29);
  const spot=coat==='madara'
    ? taper(sin(z*5.3+x*3.1)*cos(y*7.6-z*2.8)+.38*sin(z*10.9-y*6.2)+.22*sin(x*13.4+y*4.9),.48,.60)*taper(1.30-z,.18,.4)
    : 0;
  out[k]=value*(tint.r+(white.r-tint.r)*spot);
  out[k+1]=value*(tint.g+(white.g-tint.g)*spot);
  out[k+2]=value*(tint.b+(white.b-tint.b)*spot);
}


// 半蔀車の図に見える赤い帯と頭の飾り。通常の荷車の牛はこの部品を付けない。
export function oxOrnaments(lod) {
  const mesh = new Mesh3();
  const strap = new THREE.Color(0xad3e30), trim = new THREE.Color(0x8f3429);
  const metal = new THREE.Color(0xba9857);
  const cloth = haulFinish.cloth, rope = haulFinish.rope;
  // 肩の後ろの胴に沿わせた赤い帯。首に当たる軛との間を空ける。
  const across = [
    [-.450,.904,.139],[-.472,1.037,.141],[-.443,1.174,.146],[-.371,1.285,.157],
    [-.238,1.349,.172],[0,1.411,.181],[.238,1.349,.172],[.371,1.285,.157],
    [.443,1.174,.146],[.472,1.037,.141],[.450,.904,.139],
  ];
  const path = new THREE.CatmullRomCurve3(across.map(p=>new THREE.Vector3(...p)));
  mesh.sheet((u,v)=>{
    const p=path.getPoint(u);
    return [[p.x,p.y+.006*sin(v*Math.PI),p.z+(v-.50)*.080],u*1.20,v*.080];
  },[24,14,10][lod],2,strap,cloth);
  for (const side of [-1,1]) {
    const pos = [
      [.467,.930,.144],[.474,.952,.285],[.419,.966,.481],[.326,.982,.642],
      [.266,.967,.770],[.190,.947,1.037],[.144,.904,1.226],
    ].map(([x,y,z])=>[side*x,y,z]);
    cord(mesh,pos,.014,strap,rope,lod?10:18);
    const ornament=new THREE.SphereGeometry(1,lod?6:10,6).scale(.021,.029,.011)
      .translate(side*.179,.932,1.082);
    appendGeometry(mesh,ornament,metal,haulFinish.bronze);
    ornament.dispose();
    cord(mesh,[[side*.174,.955,1.086],[side*.186,.911,1.109],[side*.193,.861,1.112]],.013,strap,rope,7);
    const fringe=new THREE.ConeGeometry(.028,.091,8).rotateZ(Math.PI)
      .translate(side*.194,.826,1.110);
    appendGeometry(mesh,fringe,trim,cloth);
    fringe.dispose();
  }
  cord(mesh,[[-.166,1.048,1.099],[-.121,1.089,1.159],[0,1.118,1.183],
    [.121,1.089,1.159],[.166,1.048,1.099]],.016,strap,rope,12);
  const disc=new THREE.SphereGeometry(1,lod?7:12,6).scale(.031,.035,.016).rotateX(.55).translate(0,1.107,1.196);
  appendGeometry(mesh,disc,metal,haulFinish.bronze);
  disc.dispose();
  return mesh;
}
