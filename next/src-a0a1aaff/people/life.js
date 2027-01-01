import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from '../core/core.js';
import { AVENUE } from '../core/ledger.js';
import { U, AIR } from '../environment/air.js';
import { Y } from '../world/terrain.js';
import { roads } from '../world/land.js';
import { oxcart } from './people.js';
import { refineAvenueCart } from './kuruma.js';
import { refinedFigures, timberDetails } from '../presentation/cc0-textures.js';
import { robe, levels, variants, childShape } from './body.js';
import { walkAt } from './day.js';
import { openAt } from '../world/water.js';
import * as bus from '../core/bus.js';
import { PLANT } from '../environment/season.js';
import { MAT } from '../presentation/materials.js';
import { scene, scatter, M4 } from '../presentation/scatter.js';
/* 通行人・牛車・炊煙・花びら。歩く道のりは頂点シェーダーが計算する（CPU は毎フレーム何もしない） */
const isRoad = (x, z) => {
  const c = floor((x + 2560) / 2.5),
    r = floor((z + 1280) / 2.5);
  return c >= 0 && r >= 0 && c < roads.w && r < roads.h && roads.data[(r * roads.w + c) * 4] > 200;
};
// 炎と炊煙（どちらも板1枚。形はシェーダー）
const card = (list, w, h, frag, o = {}) => {
  const g = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0),
    m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: U,
      vertexShader: `varying vec2 q;varying vec3 vW;varying float s;void main(){q=uv;vec3 c=instanceMatrix[3].xyz;s=fract(sin(c.x*12.9+c.z*78.2)*43758.5);vec3 f=normalize(vec3(c.x-cameraPosition.x,0.,c.z-cameraPosition.z)),r=vec3(-f.z,0.,f.x);vec3 p=c+r*position.x*float(${w})+vec3(0.,position.y*float(${h}),0.);vW=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader: `varying vec2 q;varying vec3 vW;varying float s;${AIR}uniform float uSmoke;void main(){${frag}\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
      ...o,
    });
  const x = new THREE.InstancedMesh(g, m, list.length);
  list.forEach((p, i) => x.setMatrixAt(i, M4.makeTranslation(p.x, Y(p.x, p.z) + p.up, p.z)));
  x.frustumCulled = false;
  scene.add(x);
  return x;
};
// 歩く道のりが、堀や側溝の口の上を通るか（橋や辻は通ってよい）
const overWater = (o) => {
  for (let i = 0, [v, L, , R] = o.walk, per = 2 * (L + PI * R); i < 48; i++) {
    const p = walkAt(o, v ? (i / 48) * (per / v) : 0);
    if (openAt(p.x, p.z)) return true;
    if (!v) return false;
  }
  return false;
};
export const carts = []; // 朱雀大路の牛車（読むだけ。environment/sound.js が車輪の音に使う）
export const crowd = { 官: [], 庶: [], 女: [], 童: [] }; // 通行人の一覧（読むだけ。story/voices.js が話す人をここから選ぶ）
// 童の、距離ごとの形。遠くは庶民の簡単な形を小さくして使う
const youth = () => [[childShape(), 34], levels('庶', 0)[1], [levels('庶', 0)[2][0], 450]];
const TOWN = { walkers: 13000, kids: 700, west: 0.45, wet: 0.03, edge: 0.3 }; // 町なかの通行人の数、童の組の数、右京に置く割合、湿地とそのふちに残す割合（井内さん 2026-12-28「湿地帯の方は人はすごく少なくしてほしい」）
export async function load() {
  const [smoke, roji, numa] = await Promise.all(['kemuri', 'roji', 'numa'].map(async (k) => (await fetch(`data/${k}.json`)).json()));
  const wet = new Map([...numa.edge.map((c) => [c.join(), TOWN.edge]), ...numa.wet.map((c) => [c.join(), TOWN.wet])]),
    lonely = (i, x, z) => hash(i, 97) > (wet.get(floor(x / numa.size) + ',' + floor(z / numa.size)) ?? 1); // 湿地で、人を置かずにおく番か（data/numa.json。tools/bake_numa.py）
  const add = (i, x, z, r, len, lane, slow) => {
      if (lonely(i, x, z)) return true; // 数には入れる。減らした分を、ほかの町へ足さない
      const t = i >= 40000 && hash(i, 12) < 0.85 && i % 9 < 2 ? '庶' : i % 9 < 2 ? '官' : i % 9 < 5 ? '女' : '庶',
        k = robe(t, hash(i, 3)), // 衣の色・形は body.js（名前のある人・場面の人と同じ）
        kid = t === '女' && hash(i, 4) > 0.6 ? 0.82 : 1;
      const o = {
        x,
        z,
        r,
        s: kid * (0.94 + hash(i, 8) * 0.1),
        walk: [slow ? 0 : 0.8 + hash(i, 5) * 0.5, len, hash(i, 10), lane],
        tint: [k.r, k.g, k.b, 1],
      };
      if (overWater(o)) o.r = r ? 0 : PI / 2; // 溝を渡ってしまう人は、溝に沿って歩かせる
      if (overWater(o)) return false;
      crowd[t].push(o);
      return true;
    };
  const youths = (i, x, z, r, walk) => {
    if (lonely(floor(x * 7 + z), x, z)) return true; // 同じ組は、そろって出すか、そろって出さない
    const k = robe('庶', hash(i, 89)),
      o = { x, z, r, s: 0.62 + hash(i, 90) * 0.14, walk, tint: [k.r, k.g, k.b, 1] };
    if (overWater(o)) return false;
    return crowd.童.push(o);
  };
  for (let i = 0; i < 620; i++)
    add(
      i,
      (hash(i, 2) - 0.5) * 54,
      i < 90 ? 725 + hash(i, 1) * 330 : 1000 + hash(i, 1) * 3450,
      hash(i, 7) < 0.8 ? 0 : PI / 2,
      26 + hash(i, 9) * 30,
      1 + hash(i, 11) * 5,
      hash(i, 6) < 0.16,
    );
  // 都じゅうの道：地面の図で道になっている所にだけ立たせる。向き（0＝南北、π/2＝東西）か、立てない所なら null
  const way = (x, z) => {
    if (abs(x) < 48 || !isRoad(x, z)) return null;
    const ew = [-24, -12, 12, 24].every((d) => isRoad(x + d, z)),
      ns = [-24, -12, 12, 24].every((d) => isRoad(x, z + d));
    if ((!ew && !ns) || ![-3, 3].every((d) => isRoad(x + d, z) && isRoad(x, z + d))) return null;
    return ns ? 0 : PI / 2;
  };
  for (let i = 0, n = 0; i < 40000 && n < 1500; i++) {
    const x = (hash(i, 71) - 0.5) * 4500,
      z = -680 + hash(i, 72) * 5230,
      r = way(x, z);
    if (r != null && add(i, x, z, r, 34, 1.4, hash(i, 6) < 0.12)) n++;
  }
  // 町なか（二条より南）：小路にも人を出す。右京は少なめ（井内さん 2026-12-27「庶民街に人が全然いない」）
  for (let i = 40000, n = 0; i < 700000 && n < TOWN.walkers; i++) {
    const x = (hash(i, 71) - 0.5) * 4500,
      z = 720 + hash(i, 72) * 3830;
    if (x < -300 && hash(i, 73) > TOWN.west) continue;
    const r = way(x, z);
    if (r != null && add(i, x, z, r, 14 + hash(i, 9) * 40, 0.8 + hash(i, 11) * 1.6, hash(i, 6) < 0.2)) n++;
  }
  // 路地・家のまわり（data/roji.json。tools/bake_roji.py）：10か所のうち6か所に大人、2か所に童の組、2か所は犬と猫（ikimono.js）
  roji.forEach(([x, z, ew, len], i) => {
    const r = ew ? PI / 2 : 0,
      u = i % 10;
    if (u < 6) add(900000 + i, x, z, r, len, 0.7 + hash(i, 61) * 0.3, len < 6 || hash(i, 62) < 0.35);
    else if (u < 8) {
      const v = 1.6 + hash(i, 63) * 0.9;
      for (let q = 0, m = 2 + floor(hash(i, 64) * 2.6); q < m; q++) youths(i * 7 + q, x, z, r, [v, len, hash(i, 65) * 0.3 + (q * (1.3 + hash(i * 7 + q, 91))) / (v * 400), 0.9]);
    }
  });
  // 道で追いかけっこをする童：2〜4人が、同じ輪を少しずつ遅れて走る
  for (let i = 0, n = 0; i < 200000 && n < TOWN.kids; i++) {
    const x = (hash(i, 81) - 0.5) * 4500,
      z = 720 + hash(i, 82) * 3830;
    if (x < -300 && hash(i, 83) > TOWN.west) continue;
    const r = way(x, z);
    if (r == null) continue;
    const v = 1.7 + hash(i, 84) * 0.8,
      len = 6 + hash(i, 85) * 10,
      R = 1 + hash(i, 86) * 1.2,
      late = hash(i, 87) * 0.3;
    for (let q = 0, m = 2 + floor(hash(i, 88) * 3); q < m; q++) {
      if (!youths(i * 5 + q, x, z, r, [v, len, late + (q * (1.3 + hash(i * 5 + q, 91))) / (v * 400), R])) break;
      if (!q) n++;
    }
  }
  for (let i = 0; i < 16; i++)
    carts.push({
      x: (i % 2 ? 1 : -1) * (9 + hash(i, 31) * 8),
      z: i < 2 ? 800 + i * 46 : 950 + i * 215,
      s: 1,
      r: 0,
      walk: [0.55, 60, hash(i, 32), 7],
      tint: [1, 1, 1, 2 + 0.01 * (i + 1)], // 2＝牛車。小数の下2けた＝何台目か（止まる時の uHalt・uPace の番号）
      cart: i,
    });
  // 牛車のお供：先に牛飼童、左右に車副、車によって後ろにも1〜2人。車と同じ輪を、横に ds ずれて回る（輪1周の長さをそろえるので、ずっと離れない）
  carts.forEach((c, i) => {
    const [v, L, late, R] = c.walk,
      lap = (2 * (L + PI * R)) / (v * 400);
    [['牛飼童', 5.9, 1.15], ['従者', 0.5, 2.1], ['従者', 0.1, -2.1], ...[['従者', -3.1, 0.7], ['従者', -3.8, -0.8]].slice(0, i % 3)].forEach(([who, ahead, ds], n) => {
      const t = '庶',
        k = robe(t, hash(i, 51 + n));
      let z = late + (ahead - (PI * ds) / 2) / (v * 400);
      while ((((z * 7.31) % 1) + 1) % 1 > 0.38 || z < 0) z += lap; // 雨の日も、車だけが残らないように（素材「人」の、雨で減る人の式）
      crowd[t].push({ x: c.x, z: c.z, r: 0, s: 1, walk: [v, L - PI * ds, z, R + ds], tint: [k.r, k.g, k.b, 1.2 + 0.01 * (i + 1)], who, cart: i }); // 1.2＝車に道を譲らない人。小数の下2けた＝どの車のお供か
    });
  });
  // 25mまでは今の版の姿（目・髪・袖の細かい形。その先は新しい土台の形）。1人ずつ、どの姿かを場所の乱数で決める
  for (const t in crowd)
    for (let v = 0, n = t === '童' ? 1 : variants(t); v < n; v++)
      scatter(
        crowd[t].filter((o) => floor(hash(o.x, o.z, 9) * n) === v),
        t === '童' ? youth() : levels(t, v),
        MAT.人,
        { cell: 300, wide: 600, reach: 40, each: true }, // 1人ずつの距離で形を替える（区画ごとだと、600m四方の人がみな細かい形になる）
    );
  const avenueCart = oxcart();
  scatter(
    carts,
    [
      [refinedFigures && avenueCart.isBufferGeometry ? refineAvenueCart(avenueCart, timberDetails) : avenueCart, 220],
      [oxcart(true), 1300],
    ],
    refinedFigures ? MAT.牛車 : MAT.人,
    { cell: 300, reach: 60 },
  );
  // 朱雀大路の端のかがり火は置かない（当時の大路に並べて焚く火はなかった。井内さん 2026-12-23）
  const sm = smoke.map(([x, z]) => ({ x, z, up: 3 })); // 煮炊きをする家からだけ（data/kemuri.json。tools/bake_kemuri.py）
  card(
    sm,
    11,
    34,
    `if(uSmoke<.02)discard;float y=q.y,x=(q.x-.5)*2.-sin(y*3.+uT*.12+s*6.)*.22*y-y*y*.35;float n=fbm(vec2(x*2.4+s*40.,y*3.2-uT*.16));float a=smoothstep(.24+y*.5,0.,abs(x))*smoothstep(0.,.05,y)*(1.-smoothstep(.3,1.,y))*smoothstep(.22,.7,n+.18);gl_FragColor=vec4(air(uHaze*.75+uSunC*.05,vW),a*.55*uSmoke);`,
  ).renderOrder = 4;
  {
    const g = new THREE.InstancedBufferGeometry(),
      n = 500,
      a = new Float32Array(n * 3).map((_, i) => hash(i, 71));
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -0.7, 0, 1, -0.7, 0, 1, 0.7, 0, -1, 0.7, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('h', new THREE.InstancedBufferAttribute(a, 3));
    g.instanceCount = n;
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        side: 2,
        uniforms: U,
        vertexShader: `uniform float uT,uGy;attribute vec3 h;varying float l;void main(){vec3 b=vec3(44.,11.,44.),c=h*b+vec3(uT*1.3,-uT*(.5+h.x*.4),uT*.5+sin(uT+h.y*20.)*.7);c=mod(c-cameraPosition,b)-b*.5;float a=uT*(2.+h.z*2.)+h.x*30.;vec3 p=position*.028;p=vec3(p.x*cos(a),p.y,p.x*sin(a));p.yz=mat2(cos(a*.7),sin(a*.7),-sin(a*.7),cos(a*.7))*p.yz;l=.75+.25*sin(a);p*=1.-smoothstep(7.,12.,cameraPosition.y+c.y-uGy); /* 花びらは桜の高さまで。空では舞わせない（井内さん 2026-12-27） */gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+c+p,1.);}`,
        fragmentShader: `uniform vec3 uSunC,uZen;uniform float uNight;varying float l;void main(){gl_FragColor=vec4(vec3(1.,.80,.84)*(uSunC*.7+uZen*.5)*l*mix(1.,.25,uNight),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
      }),
    );
    m.frustumCulled = false;
    // 花びらは桜の花の頃だけ舞う（盛りを過ぎて散る頃がいちばん多い。environment/season.js）
    const bloom = () => {
      const b = PLANT.sakura.uPlantBloom.value;
      m.visible = b > 0.15;
      g.instanceCount = Math.round(n * Math.min(1, b));
    };
    bus.on('season', bloom);
    bloom();
    scene.add(m);
  }
}
