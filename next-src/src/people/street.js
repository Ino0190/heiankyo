import * as kagari from '../world/kagari.js';
import { THREE, sin, cos, PI, abs, min, max, floor, hypot, clamp, hash, gunzip } from '../core/core.js';
import { dress, U } from '../environment/air.js';
import { base, AJIRO, HI, HI_HEAD } from '../presentation/materials.js';
import { architectureMaterials, roomAndOx, refinedFigures } from '../presentation/cc0-textures.js';
import { carriageWood, CARRIAGE_REED } from '../presentation/carriage-finish.js';
import { scene, scatter, UP, Q, V, V2, M4 } from '../presentation/scatter.js';
import { MAT } from '../presentation/materials.js';
import { robe, levels, standY } from './body.js';
import { crowd } from './life.js';
import { addParts, refineStreetCarts } from './kuruma.js';
import { freightWheel, refineRoadFreight } from './freight.js';
import { draftTint, oxTints, widenDraftOx } from './draft-ox.js';
import { haulFinish, haulPaint, haulWoodUniform } from '../presentation/haul-finish.js';
import { wallAt } from '../world/solid.js';
import * as clock from '../environment/clock.js';
import * as yomawari from './yomawari.js';
import * as bus from '../core/bus.js';
/* 街路の人々：検非違使・租庸調の人夫・荷車・天秤棒の行商・犬・琵琶弾きと見物人・市の売り子と客・貴族の牛車とお供。
   今の版の createHeianStreetLifeRuntime と createHeianMobRuntime（牛車行列）と同じ顔ぶれ
   形・道順・市の人の立ち位置は、今の版から書き出した data/street.bin.gz と street.json（tools/export_street.mjs）。手で直さない
   一行は TROUPES の表で決める。部品（人・馬・牛・荷車）を1つの形に合わせるので、一行につき描くのは1回
   - 部品の置き場所は今の版の数のまま（0.1m・前が -z）。compose() が、m と「前が +z」に直す
   - 脚の振り方は頂点シェーダーが、歩いた道のり（iG）から計算する */
const NEAR = 30, // 歩いている時、ここまでは今の版の形。その先と、楼上・空からは面の少ない形
  MID = 170, // ここから先は、もっと面の少ない形
  FAR = 1100,
  SHADE = 70; // 影を落とす距離
let D = null, // street.json
  A = null, // street.bin
  draftOx = null,
  day = 0,
  lastHour = null;

// ── 一行の表 ── members：[部品, x, z, { y 高さ, s 大きさ, ph 歩みのずれ, face 向き }]
const row = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const COATS = ['kuro', 'ame', 'cha', 'shiro', 'kurocha', 'madara', 'kuro', 'ame', 'shiro', 'cha'];
const cartWith = (ox, k = 0) => [['荷車', 0, 0], ['牛' + COATS[ox % 10], 0, -52], ['人夫帽', -15, -8, { ph: k }], ['人夫笠', 15, 22, { ph: 0.9 + k }]];
const rider = (h) => [[h, 0, 0], ['騎手', 0, 0.4, { y: 8, s: [0.95, 0.82, 0.95], still: true }]];
const officer = [3.8, 23.5],
  cargo = [4.5, 19.5],
  daytime = [5, 19];
// 動き方 — line：決まった道を往復せず進み、端まで行くと初めへ戻る（x、始まりと終わりの z） trip：道順を1本たどる（kind は street.json の routes） still：その場
const TROUPES = [
  { name: '検非違使騎馬と従卒', v: 1.1, hours: officer, trip: '検非違使', m: [...rider('馬0'), ...row(8, (i) => ['随兵', i % 2 ? 12 : -12, 14 + floor(i / 2) * 26, { ph: i * 0.83 }])] },
  { name: '租庸調の人夫', v: 0.8, hours: cargo, line: [5.2, 4520, 770], m: row(4, (i) => ['人夫荷', i % 2 ? 9 : -7, i * 26, { ph: i * 1.3 }]) },
  ...row(4, (i) => ({ name: '犬', v: 1.4 + i * 0.2, hours: [3.5, 22.5], trip: '犬', lane: [-1.38, 1.02, -2.46, 2.28][i], m: [['犬' + i, 0, 0]] })),
  {
    name: '羅城門の荷運び牛車',
    v: 0.6,
    hours: cargo,
    line: [6.4, 4530, 4260],
    cart: true,
    m: [['荷車', 0, 0], ['牛ame', 0, -52], ...row(6, (i) => [i % 3 ? (i % 2 ? '人夫笠' : '人夫笠灰荷') : i % 2 ? '人夫帽茶' : '人夫帽荷', i % 2 ? 17 : -17, -30 + floor(i / 2) * 28, { ph: i * 0.77 }])],
  },
  { name: '朱雀大路の荷車', v: 0.5, hours: cargo, line: [-17, 4400, 900], cart: true, m: cartWith(4) },
  { name: '東市の荷車', hours: [7, 20], still: [728.5, 3407.4, PI], m: [['荷車', 0, 0], ['人夫帽', -16, -18], ['人夫笠', 16, 10]] },
  { name: '西市の空荷車', hours: [7, 20], still: [-728.5, 3407.4, PI], m: [['空荷車', 0, 0]] },
  { name: '南下する検非違使', v: 1.3, hours: officer, line: [-8.4, 4260, 4532], m: rider('馬1') },
  { name: '朱雀大路の検非違使', v: 1.2, hours: officer, line: [17, 4400, 900], m: rider('馬2') },
  ...row(5, (i) => ({ name: '京の口の荷車', v: 0.8, hours: cargo, trip: '荷車', cart: true, m: cartWith(30 + i, i) })),
  { name: '天秤棒の行商', v: 0.8, hours: daytime, trip: '行商', lane: 0.54, m: [['行商', 0, 0]] },
  { name: '東市の外の行商', hours: daytime, still: [831.5, 3361.4, PI], m: [['行商', 0, 0]] },
  { name: '西市の外の行商', hours: daytime, still: [-831.5, 3361.4, PI], m: [['行商', 0, 0]] },
  {
    name: '琵琶弾き',
    hours: daytime,
    biwa: true,
    m: [
      ['琵琶弾き', 0, 0],
      ...[-1.05, -0.62, -0.2, 0.2, 0.62, 1.05].map((a, i) => {
        const r = 29 + (i % 2) * 5;
        return [['見物青', '見物白', '人夫帽', '人夫帽茶'][i % 4], sin(a) * r, -cos(a) * r, { face: true, still: true }];
      }),
    ],
  },
];
const TRIPS = { 荷車: 4, ほか: 2, 牛車: 3 }; // 道順をたどる一行の、同時の数（今の版と同じ。牛車は時刻でも増減する）
// ── 牛車行列 ── 車・牛・お供。お供は先頭が牛飼童で、身分の高い車ほど多い
const PEOPLE = [['牛飼童', -9, -62], ['従者青', -18, -4], ['従者灰', 18, -4], ['従者茶', 9, 28], ['従者白', -14, 34], ['従者白2', 16, -42]];
const SKIN = { 網代: [0x6b4f33, 0x5a4a3a, 0x7a5c3c], 八葉: [0x4f8a2c], 檳榔毛: [0x9a8e74] };
const SHARE = [[4.5, 5, 0.5], [5, 8, 1], [8, 11, 0.3], [11, 14, 0.8], [14, 17, 0.3], [17, 19, 0.6]], // 昼の牛車の多さ。朝の出仕と昼の退出に増える
  share = (h) => SHARE.find(([a, b]) => h >= a && h < b)?.[2] ?? 0.3,
  bandOf = (h) => (h >= 4.5 && h < 19 ? 'day' : h >= 12 && h < 21 ? 'evening' : h >= 21 || h < 3 ? 'deep' : 'dawn'),
  NIGHT = { evening: 3, deep: 1, dawn: 3 }; // 夜に動いている牛車の数
// 名のある家の車の供で、名前の決まっている人（今の版の specialBindings）
// 車副（車の左右に付く供）の数は、大臣4人・納言2人（『西宮記』）。牛飼童を足した数にする
const ZOE = { tokihira: 5, michizane: 5, hikaru: 3, kunitsune: 3, mare: 3, sadakuni: 3, tt_yamabuki: 3 };
// 女の乗る車。簾を下ろし、衣の裾をこぼす
const LADY = { tt_higashisanjo: '松重', tt_kan_in: '紅の薄様' };
// 道を譲る順。大臣 3、納言 2、そのほかの牛車 1、荷車 0
const GRADE = { tokihira: 3, michizane: 3, hikaru: 2, kunitsune: 2, mare: 2, sadakuni: 2, tt_yamabuki: 2 },
  gradeOf = (t) => (t.gyoretsu ? GRADE[t.gyoretsu.id] || (t.gyoretsu.i === 2 ? 2 : 1) : 0);
const NAMED = { tt_yamabuki: ['toramaru', 'takemitsu'] };
function gyoretsu(g) {
  const biro = g.cart === '檳榔毛' || g.i === 2,
    skin = g.skin,
    lady = LADY[g.id],
    n = ZOE[g.id] || g.n,
    folk = PEOPLE.slice(0, n).map(([p, x, z], i) => [p, x, z, { ph: i * 0.9, id: NAMED[g.id]?.[i] }]),
    // 人の居る車と、居ない車（門前で待つ間・邸の車宿り）。女の車は、居る間だけ裾をこぼす
    cart = (empty) => [
      [(biro ? '檳榔車' : '網代車') + (empty || lady ? '空' : '') + (lady && refinedFigures ? '御簾' : ''), 0, 0, { skin: biro ? null : skin, ...(g.cart === '八葉' && { hachiyo: true }) }],
      ...(lady && !refinedFigures ? [['女車の簾', 0, 0]] : []),
      ...(lady && !empty ? [['出衣' + lady, 0, 0]] : []),
    ],
    coat = COATS[g.coat % COATS.length],
    decorated = refinedFigures && (biro || g.id === 'tt_higashisanjo'),
    ox = [(biro && !refinedFigures ? '飾り牛' : '牛') + coat, 0, -52];
  return {
    name: '牛車',
    cart: true,
    gyoretsu: g,
    v: g.v / 10,
    hours: [0, 24],
    torches: [folk[0], n >= 6 ? folk[5] : n >= 3 ? folk[1] : null].filter(Boolean).map((f) => [-f[1] * 0.1, -f[2] * 0.1]),
    // go＝道を行く、parked＝門前で主人を待つ（牛は外す）、shed＝邸の車宿り
    biro,
    m: [...cart(false), ox, ...(decorated ? [['牛の飾り', 0, -52]] : []), ...folk],
    parked: [...cart(true), ...folk.map(([p, x, z, o]) => [p, x, z, { ...o, still: true }])],
    shed: cart(true),
  };
}
const CROSS = [0x6b4f33, 0x5a4a3a, 0x345d50, 0x6b4f33, 0x5a4a3a, 0x345d50, 0x6b4f33, 0x5a4a3a, 0x5a4a3a, 0x6b4f33]; // 東西の大路を行く車の色
const NIJO = { near: 180, keep: 260, spawn: 220 }; // 二条大路の往来：大路から180mまで近づいた時だけ、左右260mの中を行き来する

// 近くで見る網代の繊維と、轅・車輪の木目。同じ木の画像を編み目と部材の向きに沿って使う。
const WEAVE_GRAIN = architectureMaterials ? `
float fiberDetail=(1.-smoothstep(5.,17.,distance(vW,cameraPosition)))*k;
if(fiberDetail>.002){
 bool across=mod(c.x+c.y,4.)<2.;
 vec2 strand=across?vQ.yx:vQ;
 float fiber=texture2D(uCc0Wood,strand*vec2(.47,1.5)).r-.502;
 float profile=3.14159*(across?e.x:e.y), crown=sin(profile);
 float age=.46*vn(c*.44)+.54*vn(vL.xz*2.7+vL.y*.8);
 C*=1.+fiberDetail*(1.05*fiber+.18*(crown-.63)+.25*(age-.5));
 vec3 horizontal=normalize(cross(vec3(0.,1.,0.),wn)+vec3(.0001));
 vec3 stripAcross=across?horizontal:cross(wn,horizontal);
 wn=normalize(wn+.23*fiberDetail*cos(profile)*stripAcross);
}` : '';
// iG は実際に移動した距離の 5.5 倍。接地区間では蹄を同じ距離だけ後ろへ戻す。
const DRAFT_OX_STEP = `
 float stride=1.08, distanceRun=iG/5.5, contact=.65;
 float cycle=fract(distanceRun/stride+aH2.x), swing=clamp((cycle-contact)/(1.-contact),0.,1.);
 float z0=.5*stride*contact, z1=-z0;
 float offset=cycle<contact?z0-cycle*stride:mix(z1,z0,swing*swing*(3.-2.*swing))
              -stride*(1.-contact)*swing*(1.-swing)*(1.-2.*swing);
 float lift=.14*pow(sin(3.14159265*swing),2.);
 float bend=aH2.z*(1.-smoothstep(.10,.96,P.y)), knee=aH2.z*sin(3.14159265*smoothstep(.10,.94,P.y));
 float side=aH2.w>.5?-1.:1.;
 P.z+=offset*bend+side*.074*knee*sin(3.14159265*swing);
 P.y+=lift*bend;
 objectNormal.y+=objectNormal.z*offset*bend*(1.-bend)*3.2;
`;
const DRAFT_OX_COAT = `
 if(vM>84.5&&vM<85.5){
   float nearFur=1.-smoothstep(3.,15.,distance(cameraPosition,vW));
   float hair=vn(vL.xy*vec2(87.,49.)+vL.z*73.)-.5;
   C*=1.+.16*(vn(vL.xz*10.+vL.y*4.)-.5)+hair*.17*nearFur;
 }
`;


// ── 形 ──
const mat = dress(base({ side: 2 }), {
  // aG=[付け根の高さ, 奥行き, 膝の高さ, 奥行き]、aH2=[歩みのずれ, 種類, 膝から下か, 後ろ脚か]。種類：0 動かない 1 人 2 牛 3 馬 4 犬 5 車輪 ＋10＝体（足なみで少し上下する）
  head: 'attribute vec4 aG;attribute vec4 aH2;attribute float iG;',
  move: `float gk=aH2.y,gb=mod(gk,10.);if(gk>5.5&&gk<6.5){${DRAFT_OX_STEP}}else if(gb>4.5){float a=iG/5.5/aG.z,y=P.y-aG.x,z=P.z-aG.y;P.y=aG.x+y*cos(a)-z*sin(a);P.z=aG.y+y*sin(a)+z*cos(a);objectNormal.yz=mat2(cos(a),sin(a),-sin(a),cos(a))*objectNormal.yz;}else if(gb>.5){float st=iG*(gb<1.5?1.:gb<2.5?.8:gb<3.5?1.:1.6),am=gb<1.5?.55:gb<2.5?.3:gb<3.5?.34:.5,q=st+aH2.x;
if(gk<9.5){if(aH2.z>.5){float fl=max(0.,cos(q))*(aH2.w>.5?-.55:.75),y=P.y-aG.z,z=P.z-aG.w;P.y=aG.z+y*cos(fl)-z*sin(fl);P.z=aG.w+y*sin(fl)+z*cos(fl);}
float a=-sin(q)*am,y=P.y-aG.x,z=P.z-aG.y;P.y=aG.x+y*cos(a)-z*sin(a);P.z=aG.y+y*sin(a)+z*cos(a);}
P.y+=gb<1.5?abs(sin(st+(gk<9.5?aG.z:aH2.x)))*.018:abs(sin(st*2.))*.012;}`,
  // 97 網代（竹を編んだ屋形） 98 八葉（網代に、大きい丸と8つの小さい丸の文を散らす） 96 檳榔毛（白い葉を裂いて葺いた屋形）
  paint: `if(vM>96.5){${AJIRO}${WEAVE_GRAIN}
if(vM>97.5){vec2 p=vL.y>2.61?vec2(vL.z,vL.x):vL.zy-vec2(0.,1.92);p/=.56;p.x+=.5*mod(floor(p.y+.5),2.);p=(fract(p+.5)-.5)*.56;float r=length(p),a=atan(p.y,p.x),w=fwidth(r)+.002,s=.7854,b=mod(a+s*.5,s)-s*.5;float d=min(r-.072,length(vec2(r*cos(b)-.155,r*sin(b)))-.034);C=mix(C,vec3(.80,.66,.20),(1.-smoothstep(-w,w,d))*.92);}}else if(vM>95.5){
  float u=vQ.x*42.,k=1.-smoothstep(.29,.91,fwidth(u));
  float blade=floor(u),f=fract(u),seam=1.-smoothstep(.028,.15,min(f,1.-f));
  float tone=h21(vec2(blade,3.))-.5,grain=vn(vec2(blade*.57,vQ.y*8.))-.5;
  C*=vec3(.84,.79,.67)*(.93+k*(.22*tone+.13*grain-.19*seam));
}
${refinedFigures ? CARRIAGE_REED : ''}
${architectureMaterials ? carriageWood(95) : ''}${roomAndOx ? DRAFT_OX_COAT : ''}${refinedFigures ? haulPaint : ''}
C*=.8+.3*smoothstep(0.,1.4,vL.y);${HI}`,
  fhead: HI_HEAD + haulWoodUniform,
});
const E3 = new THREE.Euler(),
  N3 = new THREE.Matrix3(),
  CART_WHEEL = { y:.95, z:0, radius:.95 },
  WOOD = new THREE.Color(0xd9c28a);
const coatOf = name => name.match(/^(?:飾り)?牛([a-z]+)$/)?.[1];
function partOf(name, lod) {
  const coat = coatOf(name);
  if (!lod && coat && draftOx && !name.startsWith('飾り')) return draftOx;
  const levels = D.parts[name] ?? D.parts['牛' + (coat === 'cha' ? 'kurocha' : coat)];
  return levels[lod].n ? levels[lod] : levels[1]; // 犬のように小さい物は、いちばん粗い形を作っていない
}
function compose(members, lod) {
  const n = members.reduce((s, [p]) => s + partOf(p, lod).n, 0),
    out = { position: new Float32Array(n * 3), normal: new Float32Array(n * 3), color: new Float32Array(n * 3), aG: new Float32Array(n * 4), aH2: new Float32Array(n * 4), aM: new Float32Array(n), uv: new Float32Array(n * 2) };
  let k = 0;
  for (const [name, x, z, o = {}] of members) {
    const p = partOf(name, lod),
      skin = o.skin != null && new THREE.Color(o.skin).lerp(WOOD, 0.45),
      ph = o.ph || 0,
      detailOx = p === draftOx,
      coat = coatOf(name),
      freight = refinedFigures && (name === '荷車' || name === '空荷車'),
      raw = detailOx ? draftOx.data : A,
      kind = o.still ? 0 : p.legs[0]?.[5] || 0,
      s = o.s || [1, 1, 1],
      carriage = architectureMaterials && /^(網代|檳榔)車/.test(name),
      m = new THREE.Matrix4().compose(V.set(-x * 0.1, (o.y || 0) * 0.1, -z * 0.1), Q.setFromEuler(E3.set(0, o.face ? Math.atan2(x, z) : 0, 0)), V2.set(...s));
    N3.getNormalMatrix(m);
    for (let i = 0; i < p.n; i++, k++) {
      const a = (p.at + i) * 12,
        id = raw[a + 9],
        leg = kind && id && id < 90 ? p.legs[(id - 1) >> 1] : null;
      V.set(raw[a], raw[a + 1], raw[a + 2]).applyMatrix4(m).toArray(out.position, k * 3);
      V.set(raw[a + 3], raw[a + 4], raw[a + 5]).applyMatrix3(N3).normalize().toArray(out.normal, k * 3);
      if (detailOx && raw[a+10]) draftTint(out.color,k*3,raw,a,coat in oxTints ? coat : 'ame');
      else if (id === 97 && skin) skin.toArray(out.color, k * 3);
      else out.color.set(raw.subarray(a + 6, a + 9), k * 3);
      if (detailOx && raw[a + 10]) out.aM[k] = 85;
      if (id === 96 || id === 97) (out.aM[k] = o.hachiyo ? 98 : id), out.uv.set(raw.subarray(a + 10, a + 12), k * 2);
      else if ((id >= haulFinish.boards && id <= haulFinish.wheel) || (freight && id === 98)) {
        out.aM[k] = id === 98 ? haulFinish.wheel : id;
        out.uv.set(raw.subarray(a+10,a+12),k*2);
      } else if (carriage && id === 89) {
        out.aM[k]=89;
        out.uv.set(raw.subarray(a+10,a+12),k*2);
      } else if (carriage && id === 92) out.aM[k]=92;
      else if (carriage && id === 93) out.aM[k]=94;
      else if (carriage && id === 98) out.aM[k] = 95;
      // 焼成した車体で木の轅と受け材に使う暗い茶の材色。
      else if (carriage && id === 0 && Math.abs(A[a + 6] - .050) < .002 && Math.abs(A[a + 7] - .026) < .002) out.aM[k] = 94;
      const dz = -z * 0.1;
      if (leg && detailOx) {
        // 位相は左後、左前、右後、右前。頂点の高さは牛車一行のローカル座標でも同じ。
        out.aH2.set([leg[4], 6, raw[a + 11], leg[6]], k * 4);
      } else if (leg) {
        out.aG.set([leg[0], leg[1] + dz, kind === 1 ? ph : leg[2], leg[3] + dz], k * 4);
        out.aH2.set([ph + leg[4], kind, id % 2 ? 0 : 1, leg[6]], k * 4);
      } else if (id === 98 && !o.still) {
        const wheel = freight ? freightWheel : CART_WHEEL;
        out.aG.set([wheel.y,dz+wheel.z,wheel.radius,0],k*4);
        out.aH2.set([0,5,0,0],k*4);
      }
      else out.aH2.set([ph, kind && !detailOx ? 10 + kind : 0, 0, 0], k * 4);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const q in out) g.setAttribute(q, new THREE.BufferAttribute(out[q], out[q].length / n));
  g.computeBoundingSphere();
  g.boundingSphere.radius += 1;
  return g;
}
export const shapeOf = (part, lod, still) => compose([[part, 0, 0, { still }]], lod); // 1つの部品だけの形（world/uma.js）
export const cloth = mat;
const shapes = new Map(); // 同じ顔ぶれは使い回す。形は、初めて要る時に作る
function meshOf(t, lod) {
  const at = t.form + lod;
  if (t.mesh[at]) return t.mesh[at];
  const members = t[t.form] || t.m,
    key = lod + JSON.stringify(members);
  if (!shapes.has(key)) shapes.set(key, { g: compose(members, lod), n: 0 });
  const shape = shapes.get(key),
    g = new THREE.BufferGeometry(),
    step = new THREE.InstancedBufferAttribute(new Float32Array(1), 1);
  shape.n++;
  for (const q in shape.g.attributes) g.setAttribute(q, shape.g.attributes[q]);
  g.boundingSphere = shape.g.boundingSphere;
  g.setAttribute('iG', step);
  const m = new THREE.InstancedMesh(g, mat, 1);
  Object.assign(m, { name: t.name, customDepthMaterial: mat.userData.shadow, receiveShadow: true, matrixAutoUpdate: false, visible: false });
  m.userData = { step, key, lod, at: 0 };
  scene.add(m);
  return (t.mesh[at] = m);
}
// 近くの細かい形は大きいので、しばらく見ていない物は捨てる
function tidy(now) {
  for (const t of TROUPES)
    for (const at in t.mesh) {
      const m = t.mesh[at],
        u = m.userData,
        shape = shapes.get(u.key);
      if (u.lod || m.visible || now - u.at < 60000 || shape.n > 1) continue;
      scene.remove(m);
      m.geometry.dispose();
      m.dispose();
      shapes.delete(u.key);
      delete t.mesh[at];
    }
}

// ── 道順 ──
const lengths = (p) => {
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  return s;
};
function along(R, s) {
  let i = 1;
  while (i < R.s.length - 1 && R.s[i] < s) i++;
  const [a, b] = R.p[i - 1],
    [c, d] = R.p[i],
    k = clamp((s - R.s[i - 1]) / (R.s[i] - R.s[i - 1] || 1), 0, 1);
  return { x: a + (c - a) * k, z: b + (d - b) * k, yaw: Math.atan2(c - a, d - b) };
}
const boxOf = (p) => p.reduce((b, [x, z]) => [min(b[0], x), max(b[1], x), min(b[2], z), max(b[3], z)], [1e9, -1e9, 1e9, -1e9]);
const used = new Map(); // 道順 → 最後に使った時（続けて同じ家から出ないように）
// こちらのそば（150m以内）を通る道順を選び、見えていない所から歩かせる
function depart(t, eye, now) {
  const fx = -sin(eye.yaw),
    fz = -cos(eye.yaw);
  let best = null;
  for (const R of D.routes[t.trip]) {
    if (R.busy || now - (used.get(R) ?? -1e9) < 60000) continue;
    const B = (R.box ??= boxOf(R.p));
    if (eye.x < B[0] - 150 || eye.x > B[1] + 150 || eye.z < B[2] - 150 || eye.z > B[3] + 150) continue; // そばを通らない道順は、たどらずに飛ばす
    let near = 150,
      at = -1;
    for (let s = R.in[0]; s < R.L - R.in[1]; s += 12) {
      const q = along(R, s),
        d = hypot(q.x - eye.x, q.z - eye.z);
      if (d < near) ((near = d), (at = s));
    }
    if (at < 0) continue;
    // いちばん近づく所より手前で、うしろの30〜250m か、遠くの前
    const spots = [];
    for (let s = 0; s < at; s += 8) {
      const q = along(R, s),
        dx = q.x - eye.x,
        dz = q.z - eye.z,
        d = hypot(dx, dz);
      if (d > 250 || d < 30) continue;
      if (TROUPES.some((o) => o.seen && abs(o.x - q.x) < 18 && abs(o.z - q.z) < 18)) continue; // ほかの一行の上には出さない
      if (s === 0 || dx * fx + dz * fz < 0 || d > 200) spots.push(s);
    }
    if (!spots.length) continue;
    const k = near + Math.random() * 120;
    if (!best || k < best.k) best = { k, R, s: spots[floor(Math.random() * spots.length)] };
  }
  if (!best) return;
  used.set(best.R, now);
  best.R.busy = true;
  Object.assign(t, { R: best.R, s: best.s, y: null, lx: null, lz: null, face: null });
}
// 角では、向きを少しずつ変える
const turn = (t, yaw, dt) => {
  t.face ??= yaw;
  t.face += Math.atan2(sin(yaw - t.face), cos(yaw - t.face)) * min(1, dt * 2.5);
  t.yaw = t.face;
};
// 格の高い車が来たら、低い車は脇へ寄って止まり、行き過ぎるのを待つ（『宇治拾遺物語』の「車を押さへて」。今の版の台詞も「身分の高い順に道を譲り合う」）
const givesWay = (t) =>
  t.seen &&
  t.cart &&
  t.v &&
  t.form === 'm' &&
  TROUPES.find((o) => {
    if (!o.gyoretsu || !o.seen || o.form !== 'm' || gradeOf(o) < 2 || gradeOf(o) <= gradeOf(t)) return false;
    const dx = t.x - o.x,
      dz = t.z - o.z,
      f = dx * sin(o.yaw) + dz * cos(o.yaw); // 相手から見て、こちらが前に何m
    return f > -9 && f < 30 && abs(dx * cos(o.yaw) - dz * sin(o.yaw)) < 9;
  });
// 同じ向きに行く一行がすぐ前にいたら、待つ（重なって歩かないように）
const behind = (t) =>
  t.seen &&
  !t.nijo &&
  TROUPES.some((o) => {
    if (o === t || !o.seen || o.nijo || abs(o.x - t.x) > 16 || abs(o.z - t.z) > 16 || cos(o.yaw - t.yaw) < 0.5) return false;
    const dx = o.x - t.x,
      dz = o.z - t.z,
      f = dx * sin(t.yaw) + dz * cos(t.yaw);
    return abs(dx * cos(t.yaw) - dz * sin(t.yaw)) < 2.6 && f < 14 && (f > 0.5 || (f > -0.5 && o.key < t.key));
  });
const arrive = (t) => {
  if (t.R) t.R.busy = false;
  t.R = null;
};

// ── 市の人 ── 名前のない通行人と同じ姿と色。その日の市（月の前半は東、後半は西）に出る。話す・雨で減るのも通行人と同じ
const OPEN = [6.4, 19]; // 市の人が居る時刻（今の版の HEIAN 予定表で 0.1 を超える間。商いの始まる午の刻より前から集まる）
const markets = [
  { id: 'eastMarket', word: 'east', list: [] },
  { id: 'westMarket', word: 'west', list: [] },
];
function fillMarkets() {
  for (const [i, role, x, z, yaw, female, ware] of D.market) {
    const t = female ? '女' : '庶',
      k = robe(t, hash(x, z, 3)),
      o = { x, z, r: yaw, s: 0.94 + hash(x, z, 8) * 0.1, walk: [0, 0.02, hash(x, z, 10), 0.01], tint: [k.r, k.g, k.b, 1], away: true, ...(role ? {} : { who: '売り子', ware }) };
    markets[i].list.push(Object.assign(o, { look: t }));
    crowd[t].push(o);
  }
  for (const m of markets) m.chunks = ['女', '庶'].flatMap((t) => scatter(m.list.filter((o) => o.look === t), levels(t, 0), MAT.人, { cell: 40, wide: 40 }));
}
function openMarkets() {
  for (const m of markets) {
    const h = clock.now().hour,
      open = !!clock.on(m.word) && h > OPEN[0] && h < OPEN[1];
    if (m.open === open) continue;
    m.open = open;
    for (const c of m.chunks) c.off = !open;
    for (const o of m.list) o.away = !open;
  }
}

// ── 琵琶から出る音符 ──
let notes = null;
function makeNotes() {
  notes = ['♪', '♫', '♪', '♩', '♪'].map((ch, i) => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    Object.assign(g, { font: 'bold 50px sans-serif', textAlign: 'center', textBaseline: 'middle', lineJoin: 'round', lineWidth: 8, strokeStyle: 'rgba(30,22,16,.92)', fillStyle: '#f6ead0' });
    g.strokeText(ch, 32, 34);
    g.fillText(ch, 32, 34);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, opacity: 0 }));
    s.scale.setScalar(0.46);
    s.renderOrder = 5;
    scene.add(s);
    return { s, ph: i / 5, sway: (i * 2.399) % 6.283, side: i % 2 ? 1 : -1 };
  });
}
function floatNotes(t, now, show) {
  if (!notes && show) makeNotes();
  if (!notes) return;
  for (const n of notes) {
    n.s.visible = show;
    if (!show) continue;
    const u = (now / 4200 + n.ph) % 1,
      x = -0.16 + sin(u * 5 + n.sway) * 0.315 + n.side * u * 0.45,
      z = 0.36 + cos(u * 4 + n.sway) * 0.27;
    n.s.material.opacity = sin(PI * u) * 0.95;
    n.s.position.set(t.x + x * cos(t.yaw) + z * sin(t.yaw), t.y + 1.05 + u * 2.2, t.z - x * sin(t.yaw) + z * cos(t.yaw));
  }
}

// ── 牛車行列の動き。出ているかどうかを返す ──
function ride(t, h, dh, step, dt, eye) {
  const g = t.gyoretsu,
    band = bandOf(h);
  if (g.p) {
    // 名のある家の車：出る時刻と帰る時刻で決まる。話しかけられて止まったぶん（lag）は、あとで追いつく
    t.lag = max(0, t.lag + (t.hold || t.way || t.afraid ? dh : -dh * 0.5));
    const e = (((h - t.lag - g.depart) % 24) + 24) % 24,
      stay = (((g.back - g.depart) % 24) + 24) % 24,
      home = g.era && !clock.eraOK('<' + g.era),
      s = home ? -1 : e < g.T ? (g.L * e) / g.T : e < stay ? g.L : e < stay + g.T ? g.L * (1 - (e - stay) / g.T) : -1,
      back = e >= stay;
    t.form = s < 0 ? 'shed' : e >= g.T && !back ? 'parked' : 'm';
    if (s < 0) {
      if (!g.shed) return false;
      [t.x, t.z, t.yaw] = g.shed;
      t.face = null;
      return true;
    }
    const q = along(g, s),
      a = along(g, min(g.L, s + 2.5)),
      b = along(g, max(0, s - 2.5)),
      k = back ? -1 : 1;
    Object.assign(t, { x: q.x, z: q.z, yaw: Math.atan2((a.x - b.x) * k, (a.z - b.z) * k) });
    t.go = (back ? 2 * g.L - s : s) * 5.5;
    return true;
  }
  if (g.cross) {
    const [c, lane, x0, x1] = g.cross;
    if (band === 'day' ? g.rank >= share(h) : !g.night.includes(band)) return false;
    t.x += t.dir * step;
    // 二条大路は、大路から180mまで近づいた時だけ、そばの260mの中へ来る
    if (g.follow && abs(eye.z - c) < NIJO.near && abs(t.x - eye.x) > NIJO.keep) {
      const x = clamp(eye.x - t.dir * (NIJO.spawn - ((g.i * 37) % 80)), x0, x1);
      if (abs(x - eye.x) < NIJO.keep) ((t.x = x), (t.y = null));
    }
    if (t.x <= x0) t.dir = 1;
    else if (t.x >= x1) t.dir = -1;
    t.x = clamp(t.x, x0, x1);
    t.z += (c + t.dir * lane - t.z) * min(1, dt * 0.6);
    turn(t, (t.dir * PI) / 2, dt);
    return true;
  }
  const [, z0, z1] = g.avenue;
  if (band !== 'day' && !g.night.includes(band)) return false;
  t.z = clamp(t.z + t.dir * step, z0, z1);
  if (t.z <= z0) t.dir = 1;
  else if (t.z >= z1) t.dir = -1;
  turn(t, t.dir > 0 ? 0 : PI, dt);
  return true;
}
// ── 松明。暗い間、牛飼童と従者が持つ ──
const flames = [];
let glow = null;
function torch(i, t, [mx, mz], now) {
  if (!flames[i]) {
    if (!glow) {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d'),
        r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      for (const [k, v] of [[0, '255,246,214,1'], [0.25, '255,196,110,.85'], [0.6, '255,120,40,.28'], [1, '255,80,20,0']]) r.addColorStop(k, `rgba(${v})`);
      g.fillStyle = r;
      g.fillRect(0, 0, 64, 64);
      const map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      const soft = (color, opacity) => new THREE.SpriteMaterial({ map, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
      glow = { halo: soft(0xffa040, 0.75), core: soft(0xfff0c8, 1), stick: new THREE.MeshLambertMaterial({ color: 0x4a3220 }), rod: new THREE.CylinderGeometry(0.032, 0.042, 1.1, 6), disc: new THREE.PlaneGeometry(8.4, 8.4).rotateX(-PI / 2), pool: new THREE.MeshBasicMaterial({ map, color: 0xd9782c, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }) };
    }
    const o = new THREE.Group(),
      stick = new THREE.Mesh(glow.rod, glow.stick),
      a = new THREE.Sprite(glow.halo),
      b = new THREE.Sprite(glow.core);
    stick.position.set(0.39, 1.13, 0.3);
    stick.rotation.x = 0.38;
    a.position.set(0.41, 1.76, 0.52);
    b.position.set(0.41, 1.74, 0.51);
    // 足もとの地面の照り。灯りを置く代わりに、光の輪を地面に重ねる
    const lit = new THREE.Mesh(glow.disc, glow.pool);
    lit.position.set(0.41, 0.07, 0.6);
    lit.renderOrder = 3;
    o.add(stick, a, b, lit);
    scene.add(o);
    flames.push(o);
  }
  const o = flames[i],
    k = now / 1000 + i * 1.7,
    f = 1 + 0.14 * sin(k * 13.1) + 0.08 * sin(k * 29.7 + 1.3);
  o.visible = true;
  o.position.set(t.px + mx * cos(t.yaw) + mz * sin(t.yaw), t.y, t.pz - mx * sin(t.yaw) + mz * cos(t.yaw));
  o.rotation.y = t.yaw;
  o.children[1].scale.setScalar(1.1 * f);
  o.children[2].scale.set(0.34 * (2 - f) * 0.9, 0.46 * f, 1);
  o.children[3].scale.setScalar(0.86 + 0.14 * f);
}
// ── 話しかけられる人 ── 部品の名前から役を決める（役の分け方は今の版と同じ）。台詞は voices.js と talk.js が選ぶ
const ROLE = [[/^随兵|^騎手/, '検非違使', '検非違使'], [/^牛飼童/, '牛飼童', '牛飼童'], [/^従者/, '従者', '従者'], [/^行商/, '行商', '行商'], [/^人夫/, '人夫', '人夫'], [/^見物/, '庶民', '町の人']];
const NAMES = { toramaru: '虎丸', takemitsu: '武光', kacho_takamori: '鷹守' };
function folkOf(t) {
  if (t.folk) return t.folk;
  const out = [];
  t.m.forEach(([part, x, z, o = {}], i) => {
    const r = t.who ? [0, t.who[i], t.who[i]] : ROLE.find(([re]) => re.test(part));
    if (!r) return;
    const biwa = t.biwa,
      v = new THREE.Vector3();
    out.push({
      key: t.key + '_' + i,
      ...(o.id && { id: o.id, folk: true }),
      who: biwa ? '庶民' : r[1],
      name: o.id ? NAMES[o.id] : biwa ? '町の人' : r[2],
      pos: () => v.set(t.px + (-x * cos(t.yaw) - z * sin(t.yaw)) * 0.1, (t.y || 0) + (o.y || 0) * 0.1, t.pz + (x * sin(t.yaw) - z * cos(t.yaw)) * 0.1),
      hidden: () => !t.seen || t.form === 'shed',
      body: { x: -1e6, z: -1e6, troupe: t }, // 話している間は、一行ごと止まる
      get waiting() { return t.form === 'parked'; },
      master: !!t.gyoretsu,
      lord: t.gyoretsu?.id ? t.gyoretsu.name : undefined,
      biro: !!t.biro,
    });
  });
  return (t.folk = out);
}
export const folk = (reach) => TROUPES.filter((t) => t.seen && t.d < reach + 8 && t.form !== 'shed').flatMap(folkOf);
bus.on('talk.start', ({ body }) => body?.troupe && (body.troupe.hold = true));
bus.on('talk.end', () => TROUPES.forEach((t) => (t.hold = false)));

export async function load() {
  const [j, b, detailed] = await Promise.all([
    fetch('data/street.json').then((r) => r.json()), gunzip('street.bin.gz'),
    refinedFigures ? gunzip('cc0/draft-ox-refined.bin.gz').catch((error) => {
      console.warn('近景の牛を読み込めません', error);
      return null;
    }) : null,
  ]);
  if (detailed) {
    const data = widenDraftOx(new Float32Array(detailed.buffer, detailed.byteOffset, detailed.byteLength / 4));
    const phases = [0, .28, .5, .78];
    const legs = j.parts.牛ame[0].legs.map((leg, i) => [leg[0], leg[1], leg[2], leg[3], phases[i], 2, leg[6]]);
    draftOx = { data, at: 0, n: data.length / 12, legs };
  }
  D = j;
  A = addParts(D.parts, new Float32Array(b.buffer), refinedFigures);
  if (refinedFigures) {
    for (const [name, levels] of Object.entries(D.parts)) {
      if (!coatOf(name)) continue;
      for (const { at, n } of levels) widenDraftOx(A, at*12, (at+n)*12);
    }
    A=refineStreetCarts(D.parts,A);
    A=refineRoadFreight(D.parts,A);
  }
  for (const k in D.routes) for (const R of D.routes[k]) ((R.s = lengths(R.p)), (R.L = R.s[R.s.length - 1]));
  D.nijo.groups.forEach((q, i) =>
    TROUPES.push({
      name: '二条大路の往来',
      nijo: { lane: q.lane / 10, dir: i % 2 ? -1 : 1, i },
      v: q.speed / 10,
      hours: q.kind === 'cart' ? cargo : daytime,
      cart: q.kind === 'cart',
      m: q.kind === 'cart' ? cartWith(20 + i) : q.kind === 'pack' ? [['人夫帽荷', 0, 0, { ph: i * 0.7 }]] : [['行商', 0, 0, { ph: i * 0.7 }]],
    }),
  );
  for (const g of D.gyoretsu) {
    // 屋形の色と牛の毛色は、今の版と同じ順に振る
    const kugyo = g.i > 6 && g.i < 13,
      list = SKIN[g.cart] || SKIN.網代;
    g.coat = g.i > 12 && g.i < 22 ? g.i + 5 : g.i > 21 ? g.i - 9 : g.i;
    g.skin = { 0: 0x345d50, 1: 0x6b4f33, 3: 0x6b4f33, 4: 0x345d50, 5: 0x9a8e74, 6: 0x6b4f33 }[g.i] ?? (g.cross ? CROSS[g.i - 22] : kugyo ? (g.i % 2 ? 0x5a4a3a : 0x6b4f33) : list[(g.i - 13) % list.length]);
    const t = gyoretsu(g);
    if (g.p) (g.s = lengths(g.p)), (g.L = g.s[g.s.length - 1]);
    else if (g.avenue) Object.assign(t, { x: g.avenue[0], z: g.avenue[3], dir: g.dir });
    else if (g.cross) Object.assign(t, { x: g.cross[4], z: g.cross[0] + g.dir * g.cross[1], dir: g.dir });
    else t.trip = '牛車';
    if (g.cross) g.rank = (g.follow ? 0.05 : 0.2) + ((g.i * 0.618) % 1) * 0.75;
    TROUPES.push(t);
  }
  TROUPES.push(...yomawari.TROUPES); // 日が暮れると出る
  TROUPES.forEach((t, i) => Object.assign(t, { mesh: {}, form: 'm', key: 't' + i, lag: 0, x: t.x || 0, z: t.z || 0, y: null, yaw: 0, go: i * 2.9, seen: false }, t.line && { x: t.line[0], z: t.line[1] + (t.line[2] - t.line[1]) * hash(i, 3) }));
  fillMarkets();
  openMarkets();
}
for (const k of ['hour', 'day']) bus.on(k, () => D && openMarkets());

const allowed = (t, h) => h >= t.hours[0] && h <= t.hours[1];
let tried = 0;
const leaving = []; // これから出る先を探す一行
export function tick(now, dt, eye) {
  if (!D) return;
  const c = clock.now(),
    h = c.hour,
    walk = !!eye.walk;
  day = c.day;
  if (now - tried > 1000) {
    tried = now;
    tidy(now);
    const busy = { 荷車: 0, ほか: 0, 牛車: 0 },
      kind = (t) => (TRIPS[t.trip] ? t.trip : 'ほか'),
      band = bandOf(h);
    for (const t of TROUPES) if (t.R) busy[kind(t)]++;
    // 牛車の数：夜は、決まって出ている車のぶんを引いた残りだけ
    TRIPS.牛車 = band === 'day' ? Math.round(3 * share(h)) : max(0, NIGHT[band] - TROUPES.filter((t) => t.gyoretsu && !t.trip && t.out && t.form === 'm').length);
    // だれから出るかは毎回変える（いつも同じ一行ばかりにならないように）
    const from = floor(Math.random() * TROUPES.length);
    leaving.length = 0;
    for (let i = 0; walk && i < TROUPES.length; i++) {
      const t = TROUPES[(i + from) % TROUPES.length];
      if (t.trip && !t.R && allowed(t, h)) leaving.push(t);
    }
    leaving.busy = busy;
  }
  // 出る道順を探すのは、1コマに1組だけ（いちどに全部探すと、そのコマだけ動きが止まる）
  while (leaving.length) {
    const t = leaving.pop(),
      k = TRIPS[t.trip] ? t.trip : 'ほか';
    if (!walk || t.R || leaving.busy[k] >= TRIPS[k]) continue;
    depart(t, eye, now);
    if (t.R) leaving.busy[k]++;
    break;
  }
  const dh = lastHour != null && h > lastHour && h - lastHour < 0.05 ? h - lastHour : 0, // 時刻の帯を動かした時は、その時刻の所へすぐ移る
    dark = h >= 19 || h < 4.5 || U.uNight.value > 0.65;
  let lit = 0;
  if (h !== lastHour && !dh) for (const t of TROUPES) t.lag = 0;
  lastHour = h;
  for (const t of TROUPES) {
    let show = allowed(t, h);
    t.way = givesWay(t);
    const step = t.v && !t.hold && !t.way && !behind(t) ? t.v * min(dt, 0.1) * (t.pace ?? 1) : 0; // pace：土蜘蛛を恐れて止まる（yield.js）
    if (t.move) {
      folkOf(t);
      show = t.move(t, dt, eye, U.uNight.value > 0.6, turn);
    } else if (t.trip) {
      if (!t.R) show = false;
      else {
        t.s += step;
        const q = along(t.R, t.s),
          // 道の右側を通る。門を出入りする所では真ん中へ寄る（今の版と同じ）
          lane = (t.gyoretsu ? 2.8 : 1.4 + (t.lane || 0)) * clamp(min(t.s - t.R.in[0], t.R.L - t.R.in[1] - t.s) / 4, 0, 1);
        t.lx = (t.lx ?? cos(q.yaw) * lane) + (cos(q.yaw) * lane - (t.lx ?? cos(q.yaw) * lane)) * min(1, dt * 2);
        t.lz = (t.lz ?? -sin(q.yaw) * lane) + (-sin(q.yaw) * lane - (t.lz ?? -sin(q.yaw) * lane)) * min(1, dt * 2);
        turn(t, q.yaw, dt);
        Object.assign(t, { x: q.x + t.lx, z: q.z + t.lz, yaw: t.face });
        if (t.s >= t.R.L || !show || hypot(t.x - eye.x, t.z - eye.z) > 500) (arrive(t), (show = false));
      }
    } else if (t.line) {
      const [x, a, b] = t.line,
        dir = Math.sign(b - a);
      t.z += dir * step;
      // 通り過ぎて見えなくなったら、来る側の先へ置き直す（今の版の advanceAmbient と同じ。長い大路でも、また会える）
      if (walk && abs(a - b) > 1000 && (t.z - eye.z) * dir > 320 && (eye.x - x) ** 2 < 1600) t.z = eye.z - dir * 320;
      if ((t.z - b) * dir > 0 || (t.z - a) * dir < 0) t.z = a;
      Object.assign(t, { x, yaw: dir > 0 ? 0 : PI });
    } else if (t.gyoretsu) {
      show = ride(t, h, dh, step, dt, eye);
      t.out = show;
    } else if (t.nijo) {
      const n = t.nijo,
        N = D.nijo;
      if (abs(eye.z - N.c / 10) > NIJO.near || abs(eye.x) > N.x1 / 10 + NIJO.keep) ((show = false), (n.on = false));
      else {
        if (!n.on) ((n.on = true), (t.x = eye.x + ((((n.i * 733) % 1000) / 1000) * 2 - 1) * NIJO.spawn));
        t.x += n.dir * step;
        if (abs(t.x - eye.x) > NIJO.keep) t.x = eye.x - n.dir * (NIJO.spawn - ((n.i * 29) % 90));
        if (abs(t.x) > N.x1 / 10) ((n.dir = -Math.sign(t.x)), (t.x = clamp(t.x, N.x0 / 10, N.x1 / 10)));
        t.z = N.c / 10 - n.dir * n.lane;
        t.yaw = (n.dir * PI) / 2;
      }
    } else if (t.still) [t.x, t.z, t.yaw] = t.still;
    else if (t.biwa) {
      const s = D.biwa[day % D.biwa.length][day % 2 ? 0 : 1];
      [t.x, t.z, t.yaw] = s;
    }
    if (!t.gyoretsu?.p && !t.move) t.go += step * 5.5;
    // 脇へ寄る。相手の車から離れる側へ、横の間が3.8mになるまで。溝や塀があれば寄らない（off は進む向きの右が＋）
    let want = 0;
    if (t.way) {
      const lat = (t.x - t.way.x) * cos(t.yaw) - (t.z - t.way.z) * sin(t.yaw), // ＋なら、こちらが左
        out = lat > 0.8 ? -1 : 1,
        w = out * clamp(3.8 - abs(lat), 0, 3.2),
        k = w + out * 1.6;
      if (!wallAt(t.x - cos(t.yaw) * k, t.z + sin(t.yaw) * k)) want = w;
    }
    t.off = (t.off || 0) + (want - (t.off || 0)) * min(1, dt * 0.9);
    t.px = t.x - cos(t.yaw) * t.off;
    t.pz = t.z + sin(t.yaw) * t.off;
    const d = hypot(t.x - eye.x, t.z - eye.z, eye.fly ? eye.up : 0),
      lod = show && d < FAR ? (walk && d < NEAR ? 0 : d < MID ? 1 : 2) : -1;
    t.seen = lod >= 0;
    t.d = d;
    for (const at in t.mesh) t.mesh[at].visible = at === t.form + lod;
    if (lod < 0) continue;
    const m = meshOf(t, lod),
      sx = sin(t.yaw) * 3.5,
      sz = cos(t.yaw) * 3.5,
      y = standY(t.x, t.z),
      tilt = t.v && t.form === 'm' ? Math.atan2(standY(t.x - sx, t.z - sz) - standY(t.x + sx, t.z + sz), 7) : 0;
    // 橋の上がり口や段で、がくっと動かないようにならす
    t.y = t.y == null || abs(t.y - y) > 3 ? y : t.y + (y - t.y) * min(1, dt * 5);
    t.tilt = (t.tilt || 0) + (clamp(tilt, -0.25, 0.25) - (t.tilt || 0)) * min(1, dt * 4);
    m.visible = true;
    m.castShadow = d < SHADE;
    m.userData.at = now;
    m.userData.step.array[0] = t.go;
    m.userData.step.needsUpdate = true;
    M4.compose(V.set(t.px, t.y, t.pz), Q.setFromEuler(E3.set(t.tilt, t.yaw, 0, 'YXZ')), V2.setScalar(1));
    m.setMatrixAt(0, M4);
    m.instanceMatrix.needsUpdate = true;
    m.boundingSphere ||= new THREE.Sphere();
    m.boundingSphere.copy(m.geometry.boundingSphere).applyMatrix4(M4);
    if (t.biwa) floatNotes(t, now, d < 90);
    if (t.torches && dark && t.form !== 'shed' && d < 420) for (const q of t.torches) torch(lit++, t, q, now);
  }
  for (let i = lit; i < flames.length; i++) flames[i].visible = false;
  // 近い6本が、まわりの人の体を照らす
  const hot = [...flames.slice(0, lit), ...kagari.fires().map((position) => ({ position, fire: true }))].sort((a, b) => a.position.distanceToSquared(U.uEye.value) - b.position.distanceToSquared(U.uEye.value));
  U.uHi.value.forEach((v, i) => {
    const o = hot[i];
    if (!o) return v.set(0, -1e6, 0, 0);
    if (o.fire) return v.set(o.position.x, o.position.y, o.position.z, 5.5); // 門の前の篝火
    const c = cos(o.rotation.y),
      q = sin(o.rotation.y);
    v.set(o.position.x + 0.41 * c + 0.6 * q, o.position.y + 1.8, o.position.z - 0.41 * q + 0.6 * c, 3.2 * o.children[3].scale.x);
  });
  const b = TROUPES.find((t) => t.biwa);
  if (!b.seen) floatNotes(b, now, false);
}
// 車輪の音（sound.js）と琵琶の曲（music.js）が使う、いまの位置
export const wheels = () => TROUPES.filter((t) => t.cart && t.seen && t.d < 60 && t.form === 'm' && !t.hold && !t.way && !t.afraid);
export const wheeled = () => TROUPES.filter((t) => t.seen && t.v && (t.afraid || t.d < 60) && t.form === 'm' && (t.cart || t.trip === '荷車')); // 牛の引く車（止まっている物も。yield.js）
export const moving = () => TROUPES.filter((t) => t.seen && t.d < 90 && t.form === 'm' && !t.hold && (t.cart || t.trip === '荷車')); // 進んでいる車（yield.js）
export const biwa = () => TROUPES.find((t) => t.biwa && t.seen);
// 売り台のそばに立つ、市の売り子（story/dekigoto.js）
export const sellers = (id) => (markets.find((m) => m.id === id)?.list || []).filter((o) => o.who === '売り子' && !o.away && [0, 1, 2, 3].some((k) => wallAt(o.x + sin((k * PI) / 2) * 1.1, o.z + cos((k * PI) / 2) * 1.1)));
export const all = () => TROUPES; // 検査用
export const info = () => ({ seen: TROUPES.filter((t) => t.seen).map((t) => [t.gyoretsu ? '牛車' + t.gyoretsu.i + ' ' + t.gyoretsu.name + ' ' + t.form : t.name, Math.round(t.x), Math.round(t.z), Math.round(t.d), +(t.y ?? 0).toFixed(2)]), open: markets.map((m) => m.open) });
