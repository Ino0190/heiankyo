import { THREE, sin, cos, PI, min, max } from '../core/core.js';
import { Mesh3 } from '../presentation/mesh.js';
import { cabin, carriageCabin, entrancePlane, footboard } from './carriage-body.js';
import { haulFinish } from '../presentation/haul-finish.js';
import { reshapeOx, oxOrnaments } from './draft-ox.js';
/* 牛車の格を見分けるための部品。今の版の牛車（street.bin の 網代車・網代車空）に重ねて使う。今の版に無い形なので、ここで作る（井内さん 2026-12-25「今の形を参考につくっていい」）
   - 女車の簾：女が乗る車は簾を下ろし、男が乗る車は上げる。内側には絹の帳（下簾）を下げ、物見の戸も閉める
   - 出衣：簾の下から衣の裾をこぼす（出車）。車室から踏板へ続き、左右の轅の間に二枚並べて垂らす。
   - 八葉の文（大きい丸を8つの小さい丸が囲む）は、形でなく street.js の素材で描く
   長さは今の版と同じ 0.1m 単位、前が -z。1頂点 12 個の並びも street.bin と同じ（位置3・法線3・色3・番号・uv2） */
const FLOOR = 12.7, // 床の上
  TOP = 27.2, // 壁の上
  BLIND = 8.3, // 簾の奥行き
  HALF = 8; // 簾の幅の半分
const lin = (h) => new THREE.Color(h);
const HEM_COLORS = {
  紅の薄様: 0xa04452,
  松重: 0x526f49,
};
const streetYoke = { shoulder:5.572, height:1.483 };
const avenueYoke = { shoulder:5.024, height:1.433 };
const yokeRise = .071;
const out = [];
const tri = (a, b, c, col) => {
  const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
  // street.bin と同じく、前を +z・単位を m に直す
  for (const p of [a, b, c]) out.push(-p.x * 0.1, p.y * 0.1, -p.z * 0.1, -n.x, n.y, -n.z, col.r, col.g, col.b, 0, 0, 0);
};
const box = (x, y, z, w, h, d, hex) => {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y, z).attributes.position,
    v = (i) => new THREE.Vector3().fromBufferAttribute(g, i);
  for (let i = 0; i < g.count; i += 3) tri(v(i), v(i + 1), v(i + 2), lin(hex));
};
function closed(lod) {
  for (const s of [-1, 1]) {
    const from = FLOOR + 0.5,
      to = s < 0 ? FLOOR + 4.2 : FLOOR + 1.3; // この上は、今の版の簾がもう掛かっている
    if (lod) box(0, (from + to) / 2, s * BLIND, HALF * 2, to - from, 0.24, 0x4a5540);
    else {
      for (let y = from; y < to; y += 0.55) box(0, y, s * BLIND, HALF * 2, 0.14, 0.24, 0x536044);
      for (const x of [-3, 0, 3]) box(x, (from + to) / 2, s * BLIND, 0.14, to - from, 0.3, 0x3f2d22);
    }
    box(0, (FLOOR + TOP) / 2, s * (BLIND - 0.6), HALF * 2, TOP - FLOOR - 0.6, 0.1, 0x9c4a5c); // 下簾
    box(s * 8.9, 24.1, 0, 0.35, 5, 7.2, 0x2b211b); // 物見の戸
  }
}
// 車室の床から敷居を越え、それぞれ一枚で踏板の外へ続く。
function hems(hex,lod,newCabin) {
  const mesh = new Mesh3();
  const tint = lin(hex);
  const width = newCabin ? .575 : .348;
  const center = (width+.078)/2;
  const radius = .022, lipSteps = lod ? 2 : 3, fallSteps = [8,5,3][lod];
  for (const end of [-1,1]) {
    const edge = newCabin ? (end>0 ? footboard.front : footboard.rear) : end>0 ? 1.372 : 1.592;
    const top = newCabin ? footboard.top : end>0 ? 1.27 : 1.165;
    const inside = newCabin ? [
      [.65,cabin.floor+.054],[.920,cabin.floor+.054],[.954,cabin.floor+.101],
      [entrancePlane-.049,cabin.floor+.168],[entrancePlane+.002,cabin.floor+.168],
      [1.107,cabin.floor+.100],[1.190,cabin.floor+.027],[edge-.080,top+.007],[edge+.006-radius,top+.007],
    ] : [[.69,1.319],[1.22,1.319],[edge-.060,top+.007],[edge+.006-radius,top+.007]];
    const lipStart = inside.length-1, lipEnd = lipStart+lipSteps;
    const heightSteps = lipEnd+fallSteps;
    for (const side of [-1,1]) {
      const fall = .551+(end===side?.017:0);
      const shade = tint.clone().multiplyScalar(side>0?.90:1);
      mesh.sheet((u,v) => {
        const row = v*heightSteps;
        const x = side*center+(u-.5)*width;
        if (row<=lipStart) {
          const i = Math.min(Math.floor(row),lipStart-1), t = row-i;
          const [az,ay] = inside[i], [bz,by] = inside[i+1];
          const z = az+(bz-az)*t, y = ay+(by-ay)*t;
          return [[x,y,end*z],u*width,z-edge];
        }
        if (row<=lipEnd) {
          const angle = (row-lipStart)/lipSteps*PI/2;
          const y = top+.007-radius*(1-Math.cos(angle));
          const z = end*(edge+.006-radius+radius*sin(angle));
          return [[x,y,z],u*width,(angle-PI/2)*radius];
        }
        const t = (row-lipEnd)/fallSteps;
        const wave = (.015*sin(5*PI*u+.71*t+side) + .007*sin(8*PI*u-.81*t))*t;
        const y = top+.007-radius-fall*t-.019*sin(PI*u)*t*t;
        const z = end*(edge+.006+.032*t+.023*sin(PI*t)+wave);
        return [[x-(u-.5)*width*.038*t+side*.005*t,y,z],u*width,t*fall];
      },[12,8,5][lod],heightSteps,shade,haulFinish.cloth,end>0);
    }
  }
  for (const v of cartVertices(mesh)) out.push(v);
}
// 部品の表へ足す。戻り値は、後ろに足した頂点の並び
export function addParts(parts, A, newCabin) {
  out.length = 0;
  const base = A.length / 12,
    make = (name, f) => {
      parts[name] = [0, 1, 2].map((lod) => {
        const at = out.length / 12;
        f(lod);
        return { at: base + at, n: out.length / 12 - at, legs: [] };
      });
    };
  if (!newCabin) make('女車の簾', closed);
  else make('牛の飾り',lod=>{
    for(const value of cartVertices(oxOrnaments(lod))) out.push(value);
  });
  for (const [name,hex] of Object.entries(HEM_COLORS)) make('出衣'+name, lod => hems(hex,lod,newCabin));
  const all = new Float32Array(A.length + out.length);
  all.set(A);
  all.set(out, A.length);
  return all;
}

export function cartVertices(mesh) {
  const raw = [];
  for (let j = 0; j < mesh.m.length; j++) {
    const k = j * 3, uv = j * 2;
    raw.push(mesh.p[k],mesh.p[k+1],mesh.p[k+2],mesh.n[k],mesh.n[k+1],mesh.n[k+2],
      mesh.c[k],mesh.c[k+1],mesh.c[k+2],mesh.m[j],mesh.q[uv],mesh.q[uv+1]);
  }
  return raw;
}

export function addCarriageShafts(mesh,detailed,shortCart=false,yokeZ=streetYoke.shoulder-yokeRise) {
  const wood = lin(0x392a22);
  const edge = shortCart ? .72 : cabin.halfWidth-.024;
  const tip = shortCart ? 3.72 : yokeZ;
  const start = shortCart ? 1.45 : 2.28;
  const height = shortCart ? .945 : 1.127;
  const tail = shortCart ? -1.78 : -2.075;
  const bendSteps = detailed ? 12 : 5;
  const stops = [tail,tail+.25,start];
  for (let i=1;i<=bendSteps;i++) stops.push(start+(tip-start)*i/bendSteps);
  const section = [[-.035,-.049],[.035,-.049],[.046,-.034],[.046,.034],
    [.035,.049],[-.035,.049],[-.046,.034],[-.046,-.034]];
  for (const side of [-1,1]) {
    const rings = stops.map(z=>{
      const t = Math.max(0,(z-start)/(tip-start)), curve = t*t*(3-2*t);
      const x = side*(edge+(.548-edge)*curve);
      const size = z===tail?.76:1-.14*curve;
      return section.map(([dx,dy])=>[x+dx*size,height+dy*size-.010*curve,z]);
    });
    for(let n=0;n<rings.length-1;n++) {
      for(let i=0;i<section.length;i++) {
        const j = (i+1)%section.length;
        mesh.quad(rings[n][i],rings[n][j],rings[n+1][j],rings[n+1][i],wood,93,.042,stops[n+1]-stops[n]);
      }
    }
    const first=rings[0], last=rings.at(-1);
    for(let i=1;i<section.length-1;i++){
      mesh.tri(first[0],first[i+1],first[i],wood,93);
      mesh.tri(last[0],last[i],last[i+1],wood,93);
    }
  }
}

function carriageFittings(detailed, placement = streetYoke) {
  const wood=lin(0x62412d), cord=lin(0x846649);
  const prepared=new Mesh3();
  const foot = placement.shoulder-yokeRise;
  addCarriageShafts(prepared,detailed,false,foot);
  prepared.box(0,1.115,-1.482,1.702,.050,.220,wood,93,'nsewtb');
  // 軛は牛の肩の頂部をまたぎ、両脚をその少し後ろで轅の先に結ぶ。
  function bow(t) {
    const u=2.*t-1., arch=max(0,cos(u*PI/2))**.72;
    return [.548*u,1.115+(placement.height-1.115)*arch,foot+yokeRise*arch];
  }
  prepared.sheet((u,v)=>{
    const [x,y,z]=bow(u), a=v*PI*2;
    const A=bow(max(0,u-.004)),B=bow(min(1,u+.004));
    const tangent=new THREE.Vector3(B[0]-A[0],B[1]-A[1],B[2]-A[2]).normalize();
    const normal=new THREE.Vector3().crossVectors(tangent,new THREE.Vector3(0,0,1)).normalize();
    const cross=new THREE.Vector3().crossVectors(tangent,normal).normalize();
    return [[x+.040*cos(a)*normal.x+.032*sin(a)*cross.x,
             y+.040*cos(a)*normal.y+.032*sin(a)*cross.y,
             z+.040*cos(a)*normal.z+.032*sin(a)*cross.z],u,v];
  }, detailed ? 28 : 10, detailed ? 8 : 4, wood, 93);
  for(const sign of [-1,1]){
    const x=.548*sign;
    prepared.box(x,1.080,foot,.11,.083,.13,wood,93,'nsewtb');
    prepared.box(x,1.093,foot-.008,.116,.044,.143,cord,0,'nsewtb');
  }
  return prepared;
}

function removeOldCarriage(vertices, i, stride, id, r, g) {
  if (id === 96 || id === 97 || id === 32) return true;
  if (id !== 0) return false;
  const j = i + stride, k = j + stride;
  const z = [vertices[i+2],vertices[j+2],vertices[k+2]];
  const y = [vertices[i+1],vertices[j+1],vertices[k+1]];
  const dark = r < .014;
  const timber = Math.abs(r - .050) < .002 && Math.abs(g - .026) < .002;
  const halfWidth = Math.max(Math.abs(vertices[i]),Math.abs(vertices[j]),Math.abs(vertices[k]));
  // 車軸と乗員を残す。焼成した轅などを作り直した部品に替える。
  const housing = z.every(v=>Math.abs(v)<1.61) && halfWidth<.95 &&
    Math.max(...y)>1.168 && (r<.12 && g<.125 || Math.abs(r-.4793)<.003);
  const yoke = (dark || timber) && Math.min(...z)>=5.059 && Math.max(...z)<5.26 &&
    halfWidth<.62 && Math.min(...y)>=(dark?1.057:.93) && Math.max(...y)<1.53;
  const fringe = Math.abs(r-.5972)<.003 && Math.abs(g-.5089)<.003 && Math.max(...y)>2.48;
  const oldCurtain = Math.max(...z.map(Math.abs)) < 1.053 && halfWidth < .41 &&
    (Math.abs(r-.5776)<.003 && Math.abs(g-.1022)<.003 || Math.abs(r-.1946)<.003 && Math.abs(g-.0160)<.003);
  const x = [vertices[i],vertices[j],vertices[k]];
  const shaft = dark && halfWidth<.518 && Math.min(...y)>1.055 && Math.max(...y)<1.209 &&
    (x.every(v=>v>.400)||x.every(v=>v<-.400)) && Math.max(...z)<5.189 &&
    (Math.min(...z)<-1.366||Math.max(...z)>5.052);
  const rearBrace = timber && halfWidth>.64 && halfWidth<.66 &&
    Math.min(...z)>-1.596 && Math.max(...z)<-1.367 && Math.min(...y)>1.110 && Math.max(...y)<1.170;
  return housing || yoke || fringe || oldCurtain || shaft || rearBrace;
}

// 輪木の内側を厚くし、車輪の径と轂を保つ。輻の端に同じ変形を掛けて継ぎ目をつなぐ。
function dressedWheel(point, normal) {
  const [x,y,z] = point, across = Math.abs(x);
  const dy = y-.95, radius = Math.hypot(dy,z);
  if (radius<.75||across<1.10||across>1.32) return [point,normal];
  const radialScale = 1.62, axialScale = 1.31;
  const r2 = .950 + (radius-.950)*radialScale, stretch = r2/radius;
  const yr = dy/radius, zr = z/radius;
  const [nx,ny,nz] = normal;
  const r = (ny*yr+nz*zr)/radialScale;
  const t = (nz*yr-ny*zr)/stretch;
  const n = [nx/axialScale,r*yr-t*zr,r*zr+t*yr];
  const length = Math.hypot(...n)||1;
  return [[Math.sign(x)*(1.20+(across-1.20)*axialScale),.95+dy*stretch,z*stretch],n.map(v=>v/length)];
}

export function refineStreetCarts(parts, data) {
  const edited = [];
  const yokes = [true,false,false].map(detail=>cartVertices(carriageFittings(detail)));
  const add = (p,name,lod,closed) => {
    const at = data.length / 12 + edited.length / 12;
    for(let j=p.at;j<p.at+p.n;j+=3){
      const i=j*12;
      if (removeOldCarriage(data,i,12,data[i+9],data[i+6],data[i+7])) continue;
      if (data[i+9]!==98) edited.push(...data.subarray(i,i+36));
      else for(let v=i;v<i+36;v+=12){
        const [point,n]=dressedWheel(data.subarray(v,v+3),data.subarray(v+3,v+6));
        edited.push(...point,...n,...data.subarray(v+6,v+12));
      }
    }
    const house=cartVertices(carriageCabin(name.startsWith('檳榔'),lod,closed));
    for (const vertex of house) edited.push(vertex);
    edited.push(...yokes[lod]);
    return { ...p, at, n: data.length/12+edited.length/12-at };
  };
  for(const name of ['網代車','網代車空','檳榔車','檳榔車空']){
    const original=parts[name];
    parts[name]=original.map((p,lod)=>add(p,name,lod,false));
    if(name.endsWith('空')) parts[name+'御簾']=original.map((p,lod)=>add(p,name,lod,true));
  }
  const result=new Float32Array(data.length+edited.length);
  result.set(data);
  result.set(edited,data.length);
  return result;
}

// 朱雀大路の周回車でも、車輪と牛の脚のアニメーション番号を保つ。
export function refineAvenueCart(geometry) {
  const fitted = carriageCabin(false,0);
  for(let i=0;i<fitted.m.length;i++) if(fitted.m[i]===97) fitted.m[i]=32;
  const yoke=carriageFittings(true,avenueYoke);
  for(const key of ['p','n','c','q','m']) for (const value of yoke[key]) fitted[key].push(value);
  const { position, normal, color, uv, aM } = geometry.attributes;
  for (let i=0;i<position.count;i+=3){
    const id=aM.getX(i), r=color.getX(i), g=color.getY(i);
    if (removeOldCarriage(position.array,i*3,3,id,r,g)) continue;
    const fur = position.getZ(i)>3.5 && (id===23 || id===24 || Math.abs(r-.0331)<.001 || Math.abs(r-.0685)<.001);
    for (let j=i;j<i+3;j++){
      const x=position.getX(j), y=position.getY(j), z=position.getZ(j);
      const n=[normal.getX(j),normal.getY(j),normal.getZ(j)];
      const [point,nn] = id===22 ? dressedWheel([x,y,z],n) : fur ? reshapeOx(x,y,z-4.6,n) : [[x,y,z],n];
      fitted.p.push(point[0],point[1],point[2]+(fur?4.6:0));
      fitted.n.push(...nn);
      fitted.c.push(color.getX(j),color.getY(j),color.getZ(j));
      fitted.q.push(fur?1:uv.getX(j),uv.getY(j));
      fitted.m.push(fur && id===0 ? 85 : id);
    }
  }
  return fitted.geo();
}
