import { THREE, PI } from '../core/core.js';
import { Mesh3 } from '../presentation/mesh.js';
import { haulFinish as tag, haulMaterial } from '../presentation/haul-finish.js';
import { addPlainWheel, appendGeometry, packedBale, roadLoads } from './haul-shapes.js';
import { cartVertices } from './kuruma.js';

const color = hex => new THREE.Color(hex);
const oldPack = color(0x8a7350);
export const freightWheel = { y:.92, z:-1, radius:.94, halfTrack:1.34 };
export const freightDeck = { top:1.19, width:2.20, length:4.60, z:-1 };

function addAxle(mesh) {
  const {y,z,halfTrack} = freightWheel;
  const axle = new THREE.CylinderGeometry(.073,.073,2*halfTrack,10).rotateZ(PI/2).translate(0,y,z);
  appendGeometry(mesh,axle,color(0x644833),tag.timber);
  axle.dispose();
  for(const side of [-1,1]) {
    const pin = new THREE.CylinderGeometry(.049,.049,.045,8)
      .rotateZ(PI/2).translate(side*(halfTrack+.116),y,z);
    appendGeometry(mesh,pin,color(0x403c34),tag.bronze);
    pin.dispose();
  }
}

function addBed(mesh) {
  const {top,width,length,z} = freightDeck;
  const frame = color(0x4d3625), edge = color(0x60452e);
  const boards = [.24,.30,.23,.29,.27,.32,.27,.28];
  let left = -width/2;
  for (let i=0;i<boards.length;i++) {
    const w=boards[i], tint=color([0x755336,0x6c4b31,0x815d3e,0x765638][i%4]);
    mesh.box(left+w/2,top-.17,z,w-.007,.17,length,tint,tag.timber,'nsewtb');
    left+=w;
  }
  for (const zz of [-2.98,-1,.99]) mesh.box(0,.87,zz,2.18,.16,.165,frame,tag.timber,'nsewtb');
  for (const side of [-1,1]) {
    mesh.box(side*.89,top-.024,z,.16,.265,length,edge,tag.timber,'nsewtb');
    mesh.box(side*.65,.984,1.55,.112,.112,5.72,frame,tag.timber,'nsewtb');
    for(const zz of [-2.96,.94]) mesh.box(side*.90,.995,zz,.088,.49,.11,frame,tag.timber,'nsewtb');
  }
}

function addVegetables(mesh,lod) {
  const colors=[0x668349,0xb76f3f,0x7e994b,0xa27241];
  for(let row=0;row<3;row++) for(let side=0;side<2;side++) {
    const z=-2.39+row*1.39, x=(side-.5)*1.03;
    const greens = new THREE.SphereGeometry(1,lod?6:8,lod?4:5)
      .scale(.36,.29,.40).rotateY(row*1.7+side).translate(x,freightDeck.top+.23,z);
    appendGeometry(mesh,greens,color(colors[(row*2+side)%4]),0);
    greens.dispose();
  }
  const basket = new THREE.CylinderGeometry(.29,.22,.35,10)
    .translate(0,freightDeck.top+.175,-1);
  appendGeometry(mesh,basket,color(0x997044),tag.wicker);
  basket.dispose();
}

function addCargo(mesh,kind,lod) {
  if(kind==='vegetables') {
    addVegetables(mesh,lod);
    return;
  }
  if (kind === 'mixed' && lod===0) {
    const packed=roadLoads();
    for(const key of ['p','n','c','q','m']) for(const value of packed[key]) mesh[key].push(value);
    return;
  }
  if (kind !== 'charcoal') {
    const n=kind==='rice-light'?2:kind==='rice-heavy'?5:3;
    for(let i=0;i<n;i++){
      const z=i<3 ? -2.60+i*1.28 : -1.98+(i-3)*1.33;
      const y=freightDeck.top+.34+(i>=3?.57:0);
      if(lod) {
        const bale = new THREE.CylinderGeometry(.33,.34,1.61,8).rotateZ(PI/2).translate(0,y,z);
        appendGeometry(mesh,bale,color(0xa9905e),tag.straw);
        bale.dispose();
      } else packedBale(mesh,i>=3?.07:0,y,z,1.61,.34);
    }
    return;
  }
  for (let i=0;i<8;i++) {
    const z=-2.53+(i%4)*.83, x=(i<4?-.47:.41)+.085*Math.sin(i*1.81);
    const bale = new THREE.SphereGeometry(1,lod?6:10,lod?4:7)
      .scale(.47,.42,.37).rotateY(i*.47).translate(x,freightDeck.top+.35,z);
    appendGeometry(mesh,bale,color(i%2?0x3b3531:0x302c2a),tag.wicker);
    bale.dispose();
  }
  for(const z of [-1.86,-.82]){
    const bundle = new THREE.SphereGeometry(1,lod?6:10,lod?4:7).scale(.47,.41,.36)
      .translate(.06,freightDeck.top+.94,z);
    appendGeometry(mesh,bundle,color(0x3b3531),tag.wicker);
    bundle.dispose();
  }
}

// 街路・町家・市・穀倉院・河岸・鳥羽津・薪炭の荷車は、この車体を使う。
function buildFreight(kind,lod,rolling=false) {
  const mesh=new Mesh3();
  addBed(mesh);
  addAxle(mesh);
  const {y,z,radius,halfTrack}=freightWheel;
  const spokes=[12,10,8][lod];
  for(const side of [-1,1]) addPlainWheel(mesh,side*halfTrack,y,z,{
    radius,width:.182,hubLength:.224,spokes,material:rolling?98:tag.wheel,
  });
  if(kind) addCargo(mesh,kind,lod);
  return mesh;
}

const geometries = new Map();
let material;
export function freightGeometry(kind=null,lod=1) {
  const key = (kind??'')+':'+lod;
  if(!geometries.has(key)) geometries.set(key,buildFreight(kind,lod).geo());
  return geometries.get(key);
}
export const freightMaterial = () => material ??= haulMaterial();

export function refineRoadFreight(parts,data) {
  const edited=[];
  const install=(name,shape)=>{
    parts[name]=parts[name].map((p,lod)=>{
      const at=(data.length+edited.length)/12;
      for(const value of shape(p,lod)) edited.push(value);
      return {...p,at,n:(data.length+edited.length)/12-at};
    });
  };
  for(const name of ['荷車','空荷車']) {
    install(name,(_,lod)=>cartVertices(buildFreight(name==='荷車'?'mixed':null,lod,true)));
  }
  for(const name of ['人夫荷','人夫帽荷','人夫笠灰荷','行商']) install(name,p=>{
    const raw=data.slice(p.at*12,(p.at+p.n)*12);
    for(let i=0;i<raw.length;i+=12) {
      const [r,g,b]=raw.subarray(i+6,i+9);
      if(Math.abs(r-oldPack.r)+Math.abs(g-oldPack.g)+Math.abs(b-oldPack.b)>=.0005) continue;
      raw[i+9]=name==='行商'?tag.wicker:tag.straw;
      raw[i+10]=raw[i+2]+.21*raw[i];
      raw[i+11]=raw[i+1]+.71*raw[i];
    }
    return raw;
  });
  const result=new Float32Array(data.length+edited.length);
  result.set(data);
  result.set(edited,data.length);
  return result;
}
