import { THREE, sin, cos, PI, min, max, hash } from '../core/core.js';
import { Mesh3 } from '../presentation/mesh.js';
/* 牛車の格を見分けるための部品。今の版の牛車（street.bin の 網代車・網代車空）に重ねて使う。今の版に無い形なので、ここで作る（井内さん 2026-12-25「今の形を参考につくっていい」）
   - 女車の簾：女が乗る車は簾を下ろし、男が乗る車は上げる。内側には絹の帳（下簾）を下げ、物見の戸も閉める
   - 出衣：簾の下から、重ねた衣の裾をこぼす（出車）。はっきり分かる作法書は『満佐須計装束抄』（12世紀）で、昌泰三年にもあったかは推定
   - 八葉の文（大きい丸を8つの小さい丸が囲む）は、形でなく street.js の素材で描く
   長さは今の版と同じ 0.1m 単位、前が -z。1頂点 12 個の並びも street.bin と同じ（位置3・法線3・色3・番号・uv2） */
const FLOOR = 12.7, // 床の上
  TOP = 27.2, // 壁の上
  BLIND = 8.3, // 簾の奥行き
  HALF = 8; // 簾の幅の半分
const lin = (h) => new THREE.Color(h);
// 重ねの色。外（いちばん下にこぼれる衣）から内へ
export const KASANE = {
  紅の薄様: [0xb3202c, 0xcf4a55, 0xe08a8c, 0xf0c4bf, 0xf6efe4],
  松重: [0x3f6b35, 0x6d8f4a, 0xa9b56a, 0xb77a8c, 0x8c3f63],
};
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
// 簾の下から踏板をこえて垂れる裾。左右に2人ぶん、前と後ろ
const PATH = [[7.6, 14.1], [10.6, 13.7], [13.6, 13.2], [15.6, 12.6], [16.5, 11.2], [16.8, 9.4], [16.9, 8.2]];
function hems(name, lod) {
  const nu = [12, 4, 1][lod],
    rows = [PATH, PATH.filter((_, i) => i % 2 === 0), [PATH[1], PATH[3], PATH[6]]][lod];
  KASANE[name].forEach((hex, k) => {
    if ((lod === 1 && k % 2) || (lod === 2 && k % 4)) return;
    const c = lin(hex);
    for (const s of [-1, 1])
      for (const side of [-1, 1]) {
        const at = (u, j) => {
          const [z, y] = rows[j],
            t = j / (rows.length - 1),
            fold = sin(u * PI * 8 + k + side) * 0.16 * t, // 襞
            droop = (1 - k * 0.17) * t; // 外の衣ほど長くこぼれる
          return new THREE.Vector3(side * 3.4 + (u - 0.5) * (6.1 + 0.5 * t), y + k * 0.2 + (1 - droop) * t * 2.2 - t * t * 0.5 * cos((u - 0.5) * PI) + fold * 0.4 * hash(k, side + 2), s * (z - k * 0.12 * t + fold));
        };
        for (let j = 0; j < rows.length - 1; j++)
          for (let i = 0; i < nu; i++) {
            const a = at(i / nu, j),
              b = at((i + 1) / nu, j),
              d = at(i / nu, j + 1),
              e = at((i + 1) / nu, j + 1);
            tri(a, d, b, c);
            tri(b, d, e, c);
          }
      }
  });
}
// 部品の表へ足す。戻り値は、後ろに足した頂点の並び
export function addParts(parts, A) {
  out.length = 0;
  const base = A.length / 12,
    make = (name, f) => {
      parts[name] = [0, 1, 2].map((lod) => {
        const at = out.length / 12;
        f(lod);
        return { at: base + at, n: out.length / 12 - at, legs: [] };
      });
    };
  make('女車の簾', closed);
  for (const k in KASANE) make('出衣' + k, (lod) => hems(k, lod));
  const all = new Float32Array(A.length + out.length);
  all.set(A);
  all.set(out, A.length);
  return all;
}

// 近景の車だけ、角形の軛と旧い簾を曲げ木と竹ひごへ差し替える。轅・車輪・屋形は元の部品。
function addWoodenFrames(mesh, hasWindow){
  const wood=lin(hasWindow?0x76513b:0x51362a);
  // 物見の内法は既存モデルの開口に合わせる。巻いた簾とは別の部材。
  if(hasWindow)for(const side of [-1,1]){
    const x=.903*side;
    for(const z of [-.354,.354])mesh.box(x,2.158,z,.044,.512,.045,wood,92,'nsewtb');
    mesh.box(x,2.642,0,.046,.049,.753,wood,93,'nsewtb');
    mesh.box(x,2.135,0,.062,.049,.759,wood,93,'nsewtb');
  }
  // 屋形を支える方立・上枠・踏板の木口が、前後の開口の少し内側に見える。
  for(const side of [-1,1]){
    const z=side*.969;
    for(const x of [-.851,.851])mesh.box(x,1.296,z,.070,1.391,.073,wood,92,'nsewtb');
    mesh.box(0,2.661,z,1.723,.063,.081,wood,93,'nsewtb');
    mesh.box(0,1.272,side*.987,1.761,.052,.107,wood,93,'nsewtb');
  }
}

function cartVertices(mesh){
  const raw=[];
  for(let j=0;j<mesh.m.length;j++){
    const k=j*3, uv=j*2;
    raw.push(...mesh.p.slice(k,k+3),...mesh.n.slice(k,k+3),...mesh.c.slice(k,k+3),
      mesh.m[j],mesh.q[uv],mesh.q[uv+1]);
  }
  return raw;
}

function carriageFittings(detailed) {
  const wood=lin(0x62412d), reed=lin(0xbda269), binding=lin(0x526358), cord=lin(0x846649);
  const prepared=new Mesh3();
  for (const side of [-1,1]) {
    const z=side*.838, bottom=side===1?2.065:1.79, top=2.696, width=1.58;
    prepared.sheet((u,v)=>{
      const x=(u-.5)*width, hang=.031*sin(u*PI)*(1.-v);
      return [[x, bottom+(top-bottom)*v-hang, z+side*.015*sin(v*PI)],u*width,v*(top-bottom)];
    }, detailed ? 12 : 3, detailed ? 4 : 1, reed, 89, side < 0);
    for (const x of [-.796,.796]) prepared.box(x,bottom-.002,z,.033,top-bottom+.008,.024,binding,0,'nsewtb');
    prepared.box(0,top-.025,z,1.62,.029,.036,binding,0,'nsewtb');
    prepared.sheet((u,v)=>{
      const x=(u-.5)*1.632, a=v*PI*2, sag=.029*cos(x*PI/1.632);
      return [[x,bottom-.008-sag+.041*cos(a),z+.044*sin(a)],u*1.632,v*.253];
    }, detailed ? 14 : 4, detailed ? 8 : 3, reed, 89);
    for(const x of [-.48,.48]) prepared.box(x,bottom-.084,z,.020,top-bottom+.08,.048,cord,0,'nsewtb');
  }

  // 軛の足は轅の先に残し、中央を牛の肩より少し前まで曲げる。
  function bow(t) {
    const u=2.*t-1., arch=max(0,cos(u*PI/2))**.72;
    return [.566*u,1.115+.402*arch,5.177+.285*arch];
  }
  prepared.sheet((u,v)=>{
    const [x,y,z]=bow(u), a=v*PI*2;
    const A=bow(max(0,u-.004)),B=bow(min(1,u+.004));
    const tangent=new THREE.Vector3(B[0]-A[0],B[1]-A[1],B[2]-A[2]).normalize();
    const normal=new THREE.Vector3().crossVectors(tangent,new THREE.Vector3(0,0,1)).normalize();
    const cross=new THREE.Vector3().crossVectors(tangent,normal).normalize();
    return [[x+.045*cos(a)*normal.x+.035*sin(a)*cross.x,
             y+.045*cos(a)*normal.y+.035*sin(a)*cross.y,
             z+.045*cos(a)*normal.z+.035*sin(a)*cross.z],u,v];
  }, detailed ? 28 : 10, detailed ? 8 : 4, wood, 93);
  for(const sign of [-1,1]){
    const x=.548*sign;
    prepared.box(x,1.080,5.181,.11,.083,.13,wood,93,'nsewtb');
    prepared.box(x,1.093,5.173,.116,.044,.143,cord,0,'nsewtb');
  }
  return prepared;
}

function oldFitting(vertices, i, stride, r, g) {
  const j = i + stride, k = j + stride;
  const z0 = vertices[i + 2], z1 = vertices[j + 2], z2 = vertices[k + 2];
  const dark = r < .014;
  const timber = Math.abs(r - .050) < .002 && Math.abs(g - .026) < .002;
  const halfWidth = Math.max(Math.abs(vertices[i]), Math.abs(vertices[j]), Math.abs(vertices[k]));
  const yoke = (dark || timber) && Math.min(z0, z1, z2) >= 5.059 && Math.max(z0, z1, z2) < 5.26 &&
    halfWidth < .62 && Math.min(vertices[i + 1], vertices[j + 1], vertices[k + 1]) >= (dark ? 1.057 : .93) &&
    Math.max(vertices[i + 1], vertices[j + 1], vertices[k + 1]) < 1.53;
  const end = z => Math.abs(z) > .813 && Math.abs(z) < .849;
  const ends = end(z0) && end(z1) && end(z2);
  const reeds = Math.abs(r - .087) < .004 && Math.abs(g - .117) < .004 && ends;
  return yoke || reeds || (timber && ends && halfWidth < .315);
}

export function refineStreetCarts(parts, data, timber = false) {
  const fittings = [cartVertices(carriageFittings(true)), cartVertices(carriageFittings(false))];
  const frames = timber ? [true, false].map(hasWindow => {
    const shape = new Mesh3();
    addWoodenFrames(shape, hasWindow);
    return cartVertices(shape);
  }) : null;
  const edited = [];
  for (const name of ['網代車','網代車空','檳榔車','檳榔車空']) {
    for (const lod of [0, 1]) {
      const p = parts[name][lod];
      if (!p.n) continue;
      const at = data.length / 12 + edited.length / 12;
      for (let j = p.at; j < p.at + p.n; j += 3) {
        const i = j * 12;
        if (data[i + 9] !== 0 || !oldFitting(data, i, 12, data[i + 6], data[i + 7]))
          edited.push(...data.subarray(i, i + 36));
      }
      edited.push(...fittings[lod]);
      if (frames) edited.push(...frames[name.startsWith('網代') ? 0 : 1]);
      parts[name][lod] = { ...p, at, n: data.length / 12 + edited.length / 12 - at };
    }
  }
  const result = new Float32Array(data.length + edited.length);
  result.set(data);
  result.set(edited, data.length);
  return result;
}

// 朱雀大路の周回車は牛と車輪を一枚の形に持つ。足と車輪の動きに使う番号は保つ。
export function refineAvenueCart(geometry, timber = false) {
  const fitted = carriageFittings(true);
  if (timber) addWoodenFrames(fitted, true);
  const { position, normal, color, uv, aM } = geometry.attributes;
  const at = (array, index, width) => array.subarray(index * width, (index + 1) * width);
  for (let i = 0; i < position.count; i += 3) {
    if (aM.getX(i) === 0 && oldFitting(position.array, i * 3, 3, color.getX(i), color.getY(i))) continue;
    for (let j = i; j < i + 3; j++) {
      fitted.p.push(...at(position.array, j, 3));
      fitted.n.push(...at(normal.array, j, 3));
      fitted.c.push(...at(color.array, j, 3));
      fitted.q.push(...at(uv.array, j, 2));
      fitted.m.push(aM.getX(j));
    }
  }
  return fitted.geo();
}
