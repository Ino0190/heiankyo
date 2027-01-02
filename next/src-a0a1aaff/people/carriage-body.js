import { THREE, PI, sin } from '../core/core.js';
import { Mesh3 } from '../presentation/mesh.js';
import { appendGeometry, cord } from './haul-shapes.js';
import { haulFinish } from '../presentation/haul-finish.js';

// 風俗博物館「牛車とは」「牛車の種類」の構造図と図版を参照。
// https://www.iz2.or.jp/gisha/shurui.html
// 延喜内匠式の八尺を屋形の長さに採用。幅・高さは既存の乗員と車台に合わせて調整。
export const cabin = {
  halfWidth: .84, halfLength: 1.20, floor: 1.27, beam: 2.59, endPostDepth: .092, entranceSetback: .20,
};
export const footboard = {
  inside: cabin.halfLength-.018, front: cabin.halfLength+.230, rear: 1.607,
  top: cabin.floor-.007, thickness: .064,
};
const endPlane = cabin.halfLength + cabin.endPostDepth / 2;
export const entrancePlane = endPlane - cabin.entranceSetback;
const liningThickness = .028;
const headerTop = cabin.beam+.010;
const shoulderBase = cabin.beam-.071;
const outerSide = cabin.halfWidth+.014;
const bendLength = .27;
const color = hex => new THREE.Color(hex);
const sideCover = (x,y,z) => [[x,y,z],z,y-shoulderBase];
const endCover = (x,y,z) => [[x,y,z],x,y-shoulderBase];

function roof(mesh, biro, lod, cover) {
  const material = biro ? 96 : 97;
  const lining = color(biro ? 0x584331 : 0x4e3b2b);
  const nx = [24,16,12][lod];
  const bendSteps = [5,4,3][lod], middleSteps = [10,6,4][lod];
  const nz = 2*bendSteps+middleSteps, edgeShare = bendSteps/nz;
  const bendStart = endPlane-bendLength;
  const alongRoof = v => {
    if(v<edgeShare) return -endPlane+bendLength*v/edgeShare;
    if(v>1-edgeShare) return endPlane-bendLength*(1-v)/edgeShare;
    return bendStart*(2*(v-edgeShare)/(1-2*edgeShare)-1);
  };
  const corner = biro ? .147 : .118;
  const shoulder = biro ? .218 : .189;

  // 中央は前後方向に平ら。前後端の27 cmだけ眉が上がる。
  const section = (u,z) => {
    const side = u < .5 ? -1 : 1;
    const d = Math.abs(2*u-1);
    const tip = Math.max(0,(Math.abs(z)-bendStart)/bendLength);
    const rise = .167*(tip<=1 ? tip*tip : 2*tip-1);
    if (d <= .5) {
      const t = 2*d, x=side*(outerSide-corner)*t;
      return [x,shoulderBase+shoulder+rise+.021*(1-t*t)**2,z,x];
    }
    const angle = (d-.5)*PI;
    const across=side*(outerSide-corner+angle*Math.hypot(corner,shoulder)*Math.SQRT1_2);
    return [side*(outerSide-corner+corner*sin(angle)),shoulderBase+(shoulder+rise)*Math.cos(angle),z,across];
  };
  const inside = ([x,y,z]) => [x*.976,y-liningThickness,z];
  for (const inner of [false,true]) {
    mesh.sheet((u,v) => {
      const point = section(u,alongRoof(v));
      return [inner?inside(point):point.slice(0,3),point[2],point[3]];
    },nx,nz,inner?lining:cover,inner?93:material,!inner);
  }
  for (const side of [-1,1]) {
    const end = side*endPlane, opening = side*entrancePlane;
    // 屋根の縁は薄く納め、乗降口の上板は軒裏の奥に置く。
    mesh.sheet((u,v) => {
      const point = section(u,end);
      const [x,y] = inside(point);
      return endCover(x+(point[0]-x)*v,y+(point[1]-y)*v,end);
    },nx,1,lining,93,side<0);
    mesh.sheet((u,v) => {
      const [x,y] = inside(section(u,opening));
      const foot = Math.min(headerTop,y);
      return endCover(x,foot+(y-foot)*v,opening);
    },nx,1,cover,material,side<0);
  }

  // 棟は屋根の中央を通し、眉と同じ反りで前後に少し突き出す。
  const ridgeEnds = .065;
  const ridge = [-endPlane-ridgeEnds,
    ...Array.from({length:nz+1},(_,i)=>alongRoof(i/nz)),
    endPlane+ridgeEnds,
  ].map(z=>{
    const [x,y] = section(.5,z);
    return [x,y+.011,z];
  });
  cord(mesh,ridge,.021,color(biro?0x54412c:0x483328),93,nz+8);
}

function lowerBlind(mesh, side, lod, closed) {
  // 御簾の裏の布。開いている時は片脇に寄せ、閉じた時は丈を見せる。
  const red = color(0xa25b58), shadedHem = color(0x69373f);
  const border = color(0xa97e51), stitch = color(0x684039);
  const top = cabin.beam-.092, drop = closed ? 1.066 : .972;
  const position = (u,v) => {
    const edge = (u-.5)*1.435;
    const pull = closed ? 0 : (1-v)**1.57;
    const x = edge*(1-pull) + (side*.537+(u-.5)*.288)*pull;
    const y = top-drop*(1-v) - .027*sin(u*PI)*(1-v) + .045*pull;
    const folds = .018*sin(9*PI*u+.41*v)+.011*sin(15*PI*u+v*.92);
    const z = side*(entrancePlane-.149 + folds*(1-.38*v));
    return [x,y,z];
  };
  const shadeStart = mesh.m.length;
  mesh.sheet((u,v) => [position(u,v),u*1.435,drop*v],
    [20,12,6][lod],[8,4,2][lod],red,haulFinish.cloth,side<0);
  const tint = color(0);
  for(let i=shadeStart;i<mesh.m.length;i++){
    const height=mesh.q[i*2+1]/drop;
    tint.copy(shadedHem).lerp(red,Math.min(1,height*1.57));
    mesh.c[i*3]=tint.r;
    mesh.c[i*3+1]=tint.g;
    mesh.c[i*3+2]=tint.b;
  }

  const trim = (u0,u1,v0,v1,nu,nv) => {
    mesh.sheet((u,v) => {
      const a=u0+(u1-u0)*u, b=v0+(v1-v0)*v;
      const point=position(a,b);
      point[2]+=side*.009;
      return [point,a*1.435,b*drop];
    },nu,nv,border,haulFinish.cloth,side<0);
  };
  trim(0,1,.007,.035,[20,12,6][lod],1);
  trim(.010,.030,.035,.99,1,[8,4,2][lod]);
  trim(.970,.990,.035,.99,1,[8,4,2][lod]);
  if (!closed && lod<2) {
    const v=.24, [x,y,z]=position(.5,v);
    const knot=side*.676;
    cord(mesh,[[side*.738,y+.042,z-side*.033],[knot,y+.001,z+side*.021],
      [x-side*.043,y-.047,z+side*.011]],.010,stitch,haulFinish.rope,8);
  }
}

export function carriageCabin(biro, lod, closed = false) {
  const mesh = new Mesh3();
  const { halfWidth:w, halfLength:z, floor:y, beam } = cabin;
  const wood = color(biro ? 0x523627 : 0x563726);
  const inner = color(0x645040);
  const panel = color(biro ? 0xbca77d : 0x9e825b);
  const reed = color(biro ? 0xae694c : 0xbba26a);
  const edging = color(biro ? 0x6a3532 : 0x4e6050);
  const curtain = color(0x584c67);
  const mat = color(0xb1a16c);
  const B = (x,Y,Z,dx,dy,dz,c,m=93) => mesh.box(x,Y,Z,dx,dy,dz,c,m,'nsewtb');
  const posts = 92;
  // 車箱の前後の内側に乗降口と建具を納める。
  B(0, y-.073, 0, 2*w+.045, .073, 2*z+.035, wood);
  B(0, y+.002, 0, 2*w-.13, .045, 2*z-.18, mat, 73);
  for (const side of [-1,1]) {
    const jamb = side*(entrancePlane - cabin.endPostDepth/2);
    const jambWidth = .087;
    const openingHalfWidth = outerSide-liningThickness;
    for (const edge of [-1,1]) {
      B(edge*(openingHalfWidth-jambWidth/2),y,jamb,jambWidth,beam-y,cabin.endPostDepth,wood,posts);
      // 外の側板の小口と、開口まで続く内側の板。
      mesh.box(edge*(outerSide-liningThickness/2),y,side*(endPlane-cabin.entranceSetback/2),
        liningThickness,shoulderBase-y,cabin.entranceSetback,inner,93,edge>0?'nswtb':'nsetb');
    }
    B(0,beam-.069,jamb,2*openingHalfWidth,headerTop-(beam-.069),cabin.endPostDepth,wood);
    const stepEdge = side>0 ? footboard.front : footboard.rear;
    B(0,footboard.top-footboard.thickness,side*(footboard.inside+stepEdge)/2,
      2*w-.033,footboard.thickness,stepEdge-footboard.inside,wood);
    B(0,y+.014,side*(entrancePlane-.024),2*w-.088,.146,.048,wood);

    const blind = side*(entrancePlane-.055);
    const bottom = closed ? y+.192 : side===1 ? 2.053 : 2.176;
    const top = beam-.072, width = 1.47;
    mesh.sheet((u,v) => [[(u-.5)*width,bottom+(top-bottom)*v,blind+side*.010*sin(v*PI)],u*width,v*(top-bottom)],
      lod===0?9:3,2,reed,89,side<0);
    B(0,top-.017,blind,width+.025,.019,.027,edging,0);
    for (const x of [-.72,.72]) B(x,bottom,blind,.023,top-bottom,.022,edging,0);
    if (!closed) {
      // 巻き上げた簾の下端と吊り紐。
      for (const x of [-.473,.473]) B(x,bottom-.028,blind+side*.042,.017,top-bottom+.034,.022,edging,0);
      const roll = new THREE.CylinderGeometry(.039,.039,width+.052,lod===0?10:6)
        .rotateZ(PI/2).translate(0,bottom+.013,blind);
      const uv = roll.attributes.uv;
      for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getY(i)*width,uv.getX(i)*.245);
      appendGeometry(mesh,roll,reed,89);
      roll.dispose();
    }
    if (biro) lowerBlind(mesh,side,lod,closed);
    else if (closed) B(0,y+.064,side*(entrancePlane-.137),1.47,beam-y-.129,.021,curtain,haulFinish.cloth);
  }
  // 物見の内側は側板を抜く。檳榔毛車は物見のない形。
  for (const side of [-1,1]) {
    const x = side*w;
    const sidePanel = (lo,hi,bottom,top) => {
      mesh.sheet((u,v) => {
        const z0 = lo+(hi-lo)*u, y0=bottom+(top-bottom)*v;
        return sideCover(side*outerSide,y0,z0);
      },1,1,panel,biro?96:97,side>0);
    };
    const sightZ=.73, sightLow=1.985, sightHigh=2.255;
    if (biro) sidePanel(-endPlane,endPlane,y,shoulderBase);
    else {
      sidePanel(-endPlane,endPlane,y,sightLow);
      sidePanel(-endPlane,endPlane,sightHigh,shoulderBase);
      sidePanel(-endPlane,-sightZ,sightLow,sightHigh);
      sidePanel(sightZ,endPlane,sightLow,sightHigh);
      for (const Y of [sightLow-.039,sightHigh]) B(x,Y,0,.085,.041,2*sightZ+.071,wood);
      // 車箱の側面に出る方立は、物見の左右に通した二本。
      for (const edge of [-1,1]) {
        B(x,y+.07,edge*(sightZ+.023),.065,shoulderBase-y-.07,.060,wood,posts);
      }
      if(closed) B(x-side*.013,sightLow,0,.034,sightHigh-sightLow,2*sightZ,inner);
      else if(lod<2) for (const Z of [-sightZ/2,0,sightZ/2]) B(x-side*.008,sightLow,Z,.024,sightHigh-sightLow,.021,wood,posts);
    }
    B(x,y,0,.089,.072,2*z,wood);
    B(x-side*.043,beam-.053,0,.055,.061,2*z,wood);
  }
  roof(mesh,biro,lod,panel);
  return mesh;
}
