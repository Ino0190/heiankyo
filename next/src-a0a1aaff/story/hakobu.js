import { THREE, hypot, PI, sin, cos, min, max, clamp } from '../core/core.js';
import { scene } from '../presentation/scatter.js';
import * as clock from '../environment/clock.js';
import { standY } from '../people/body.js';
import * as terrain from '../world/terrain.js';
import { join } from '../people/itonami.js';
import { Mesh3 } from '../presentation/mesh.js';
import { packedBale } from '../people/haul-shapes.js';
import { freightMaterial } from '../people/freight.js';
import { granaryCarts } from '../world/freight-locations.js';
import * as quest from './quest.js';
import * as post from './post.js';
import * as talk from './talk.js';
import * as tsuite from './tsuite.js';
import * as voices from './voices.js';
/* 宮中の荷運び：大炊寮から大膳職へ米を、門から倉へ俵を、造酒司で蒸米と甕を、織部町から縫殿寮へ布を運ぶ人。
   道・時刻・人数・速さ・積んだ山は、今の版の HEIAN_RICE_CHAIN・HEIAN_HAULS のまま（道は 0.1m 単位）。いつどこにいるかは時刻だけから決まる
   話しかけると、ついて行ける（会話の @riceFollow）。鳥羽津の人夫は tsu.js */
const BAG = 0xb79a5a;
const HAULS = [
  ...granaryCarts.map(({path})=>({
    say:'granaryRice',who:'人夫',n:4,prop:'grain',loop:true,trips:[[6.5,17.5]],
    t:[.0034,.0038,.0031],v:[10560,12480],robe:0x7e684a,
    pts:path.map(([x,z])=>[x*10,z*10]),
  })),
  { say: 'riceCarry', who: '人夫', n: 2, prop: 'bag', trips: [[6.5, 9.5, 12], [14, 15.5, 6]], t: [0.008, 0.008, 0.004], v: [28000, 40000], robe: 0x8a7340, pts: [[5171.5, 3231], [4960, 3231], [4960, 2629], [4997.6, 2629]], from: [5171.5, 3245, 40], to: [5016.4, 2625], use: true },
  { say: 'steam', who: '下人', n: 2, prop: 'tub', trips: [[7, 9.5, 10]], t: [0.006, 0.01, 0.004], v: [20000, 30000], robe: 0x7a6a52, pts: [[-3501, 859], [-3640, 859]] },
  { say: 'sakeJar', who: '下人', n: 2, prop: 'jar', trips: [[14, 16, 6]], t: [0.008, 0.01, 0.004], v: [20000, 34000], robe: 0x7a6a52, pts: [[-3976, 770], [-3976, 520], [-3727, 520], [-3727, 502]], to: [-3747.7, 510] },
  { say: 'gateRice', who: '人夫', n: 2, prop: 'bag', trips: [[9.5, 12, 8]], t: [0.008, 0.008, 0.004], v: [26000, 40000], robe: 0x8a7340, pts: [[5790, 4318], [5790, 4297], [4946, 4297], [4946, 3231], [5045, 3249]], from: [5810, 4330, 16], to: [5045, 3267] },
  { say: 'cloth', who: '使い', n: 1, prop: 'cloth', trips: [[9.5, 11.5, 2], [14, 16, 2]], t: [0.01, 0.012, 0.004], v: [22000, 30000], robe: 0x5a6a7a, pts: [[6265, -5202], [5930, -5202], [5930, -4274], [5520, -4274], [3155, -4174], [2885, -3784], [2785, -3790]] },
];
const SHOW = 12,
  DRAW = 150;
let list = null,
  piles = [];
function plan(H) {
  H.P = H.pts.map(([x, z]) => [x / 10, z / 10]);
  H.L = post.length(H.P);
  const go = (H.L * 10) / H.v[0],
    back = (H.L * 10) / H.v[1],
    [load, off, rest] = H.t,
    round = load + go + off + back + rest;
  Object.assign(H, { go, back, round, runs: [], ends: H.trips.map(([a, b]) => [a - 0.15, b + round + 0.05]) });
  if(H.loop) return;
  for (const [a, b, n] of H.trips) {
    const gap = max(round, (b - a) / n);
    for (let c = 0; c < H.n; c++) for (let k = 0; k < n; k++) H.runs.push({ c, t0: a + (c * gap) / 2 + k * gap });
  }
}
// その時刻の、c 番目の人。[道のりのどこか, 前向きか, 担いでいるか, 歩いているか]。出ていない時は null
function at(H, c, h) {
  let e;
  if(H.loop){
    const span=H.trips.find(([a,b])=>h>=a&&h<b);
    if(!span) return null;
    e=(h-span[0]+H.round*c/H.n)%H.round;
  } else {
    const T = H.runs.find((q) => q.c === c && h >= q.t0 && h < q.t0 + H.round);
    if (!T) return H.ends.some(([a, b]) => h >= a && h < b) ? { s: 0, wait: true } : null;
    e = h - T.t0;
  }
  if (e < H.t[0]) return { s: 0, on: e > H.t[0] / 2 };
  if ((e -= H.t[0]) < H.go) return { s: (e / H.go) * H.L, on: true, walk: H.v[0] };
  if ((e -= H.go) < H.t[1]) return { s: H.L, on: e < H.t[1] / 2 };
  if ((e -= H.t[1]) < H.back) return { s: (1 - e / H.back) * H.L, back: true, walk: H.v[1] };
  return { s: 0, wait: true };
}
const count = (H, h) => {
  const q = h < 5 ? [] : H.runs;
  return { up: q.filter((T) => h >= T.t0 + H.t[0] / 2).length, down: q.filter((T) => h >= T.t0 + H.t[0] + H.go + H.t[1] / 2).length };
};
const lay = { bag: () => new THREE.CylinderGeometry(0.23, 0.23, 0.64, 10).rotateZ(PI / 2), jar: () => new THREE.CylinderGeometry(0.22, 0.26, 0.52, 10) };
// 担ぐ物 [形, 横, 高さ, 前]
const PROP = {
  bag: () => [join([lay.bag(), BAG]), 0, 1.36, -0.12],
  grain: () => {
    const mesh=new Mesh3();
    packedBale(mesh,0,0,0,.62,.222);
    return [mesh.geo(),0,1.35,-.13];
  },
  tub: () => [join([new THREE.CylinderGeometry(0.24, 0.2, 0.2, 16), 0x8a6238], [new THREE.CylinderGeometry(0.21, 0.21, 0.05, 16).translate(0, 0.1, 0), 0xefe6d0]), 0, 1.02, 0.42],
  jar: () => [join([new THREE.SphereGeometry(0.19, 14, 10).scale(1, 1.15, 1), 0x6e5a48], [new THREE.CylinderGeometry(0.1, 0.12, 0.09, 12).translate(0, 0.22, 0), 0x5a4838]), 0.2, 1.52, 0.02],
  cloth: () => [join([new THREE.BoxGeometry(0.3, 0.12, 0.62), 0xe6dcc4], [new THREE.BoxGeometry(0.28, 0.1, 0.6).translate(0, 0.11, 0), 0xa84a3c]), 0.2, 1.5, 0],
};
function build() {
  list = [];
  const bagMaterial=new THREE.MeshLambertMaterial({vertexColors:true});
  const byProp=new Map();
  for(const H of HAULS){
    plan(H);
    if(!byProp.has(H.prop)) byProp.set(H.prop,PROP[H.prop]());
    const [g,...off] = byProp.get(H.prop);
    for (let c = 0; c < H.n; c++) {
      const p = post.make({ type: '庶', name: H.who, robe: H.robe, i: c }),
        m = new THREE.Mesh(g,H.loop?freightMaterial():bagMaterial);
      p.open = null; // ふつうの町の人と同じ会話（頼みごと・世間話）も出す
      m.castShadow = true;
      m.visible = false;
      scene.add(m);
      list.push({ H, c, p, m, off, lag: 0 });
    }
    const n = [H.from, H.to].filter(Boolean);
    for (const q of n) {
      const m = new THREE.InstancedMesh(lay[H.prop](), new THREE.MeshLambertMaterial({ color: H.prop === 'jar' ? 0x6e5a48 : BAG }), SHOW);
      m.castShadow = true;
      const M = new THREE.Matrix4(),
        x = q[0] / 10,
        z = q[1] / 10,
        y = standY(x, z);
      for (let i = 0; i < SHOW; i++) {
        const row = i >> 2,
          k = (i & 3) - 1.5;
        if (H.prop === 'jar') M.makeTranslation(x + k * 0.64, y + 0.26, z + row * 0.64);
        else M.makeTranslation(x + k * 0.7 + (row > 1 ? 0.35 : 0), y + 0.23 + (row > 1 ? 0.44 : 0), z + (row % 2) * 0.52);
        m.setMatrixAt(i, M);
      }
      m.computeBoundingSphere();
      m.count = 0;
      scene.add(m);
      piles.push({ H, m, x, z, all: q === H.from ? q[2] : 0 });
    }
  }
  voices.more((r) => list.filter((o) => o.p.on).map((o) => o.p));
}
const spotOf = (H, s) => post.along(H.P, s);
export function tick(dt, eye) {
  if (!list) return;
  const h = clock.now().hour,
    out = !eye.room && !eye.fly;
  for (const o of list) {
    const { H, p, m } = o,
      mine = talk.partner() === p;
    // 話している間は立ち止まり、そのあと少し急いで追いつく（lag は、おくれた時間）
    if (mine) o.stay ??= h - o.lag;
    else if (o.stay != null) (o.lag = h - o.stay), (o.stay = null);
    else if (o.lag) o.lag = max(0, Math.abs(o.lag) > 1 ? 0 : o.lag - (dt / 1200) * 0.35);
    const A = out && at(H, o.c, o.stay ?? h - o.lag),
      [x, z, a] = A ? spotOf(H, A.s) : [0, 0, 0],
      on = !!A && hypot(x - eye.x, z - eye.z) < DRAW;
    if (p.on !== on) post.show(p, on);
    m.visible = on && !!A.on;
    if (!on) continue;
    const lane=H.loop&&A.back?.48*clamp(Math.min(A.s,H.L-A.s-1.1)/1.2,0,1):0;
    const X = x + (A.wait && o.c ? 1.2 : 0) + cos(a)*lane;
    const Z = z-sin(a)*lane;
    const yaw = mine ? Math.atan2(eye.x-X,eye.z-Z) : a+(A.back?PI:0);
    p.life = H.say + (A.on ? 'Loaded' : A.wait ? 'Wait' : 'Empty');
    p.tags = voices.tagsAt(X,Z);
    if(H.loop) p.tags.add('kokuso');
    // 道はどこも地面の上。荷車の荷台など、床として数える物の上には乗らない
    const g = terrain.Y(X,Z);
    let y = standY(X,Z);
    if(H.loop) {
      const [tx,tz]=H.P.at(-1);
      const height=standY(tx,tz)-terrain.Y(tx,tz);
      y=g+height*clamp((A.s-H.L+1.35)/1.35,0,1);
    } else if(y-g>.6) y=g;
    post.put(p,X,Z,yaw,mine||!A.walk?0:A.walk/12000,y);
    if (m.visible) {
      const [r, y, f] = o.off;
      m.position.set(X - cos(yaw) * r + sin(yaw) * f, p.v.y + y, Z + sin(yaw) * r + cos(yaw) * f);
      m.rotation.y = yaw;
    }
  }
  for (const q of piles) {
    q.m.visible = out && hypot(q.x - eye.x, q.z - eye.z) < DRAW;
    if (!q.m.visible) continue;
    const n = count(q.H, h);
    if (q.all) q.m.count = h > q.H.trips[0][0] - 1.5 && h < 17 ? min(SHOW, Math.ceil(((q.all - n.up) / q.all) * SHOW)) : 0;
    else q.m.count = max(0, min(SHOW, Math.round(n.down * (q.H.use ? 1 - max(0, min(1, (h - 10) / 8)) : 1))));
  }
}
export function load(eye) {
  build();
  quest.made('@riceFollow', (p) => {
    setTimeout(() => {
      if (talk.partner() === p) talk.close();
      tsuite.start(eye, { name: p.name, pos: () => (p.on ? { x: p.v.x, z: p.v.z } : null) });
    }, 900);
    return '勝手にせい。ただ、道はふさぐなよ';
  });
}
export const info = () => list?.map((o) => [o.H.say, o.p.on, o.p.life, +o.p.v.x.toFixed(1), +o.p.v.z.toFixed(1)]);
export const paths = () => HAULS.map((H) => [H.say, H.P]);
