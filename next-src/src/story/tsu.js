import { THREE, hypot, PI, sin, cos } from '../core/core.js';
import { gunzip } from '../core/core.js';
import * as clock from '../environment/clock.js';
import { scene } from '../presentation/scatter.js';
import { refinedFigures } from '../presentation/cc0-textures.js';
import { freightGeometry, freightMaterial, freightDeck } from '../people/freight.js';
import { riceBaleGeometry } from '../people/haul-shapes.js';
import * as solid from '../world/solid.js';
import * as post from './post.js';
import * as talk from './talk.js';
/* 鳥羽津：都の南、鴨川の港。桟橋に大きな川舟が着き、人夫が俵を蔵・荷車・小舟へ運ぶ。南の田の村の船着場もここ。
   形は今の版の「鳥羽津の港（推定）」のまま（data/tsu.gz は tools/export_fune.mjs と bake_tsu.py が書き出す）。人の持ち場・時刻・台詞も今の版のまま
   近くへ来た時に読み込む。桟橋と板橋は歩け、長屋・荷車・舟は通れない（solid.js の patch） */
const AT = [140, 7225],
  LOAD = 1500,
  DRAW = 1300,
  FOLK = 170;
const DAY = [[6.5, 17.5]],
  UP = [[7, 11], [13.5, 16]],
  CART = [[7.5, 11.5], [13.5, 16.5]],
  DOWN = [[8, 11.5], [14, 16.5]];
// 立っている人 [役, 台詞の種類, x, z, 向く先への角度, 時刻, 衣]
const STAND = [
  ['人夫', 'tobaLoad', 62.4, 7206.2, PI / 2, CART, 0x8c6a45], ['人夫', 'tobaLoad', 49.4, 7206.2, PI / 2, CART, 0x6b6a45],
  ['荷車引き', 'tobaWait', 22.6, 7215.4, -PI / 2, DAY, 0x7a3b3a], ['荷車引き', 'tobaWait', 34.4, 7214.4, PI / 2, DAY, 0x3f5574], ['荷車引き', 'tobaWait', 36, 7214.4, -PI / 2, DAY, 0x9a8f7c],
  ['荷車引き', 'tobaWait', 37.6, 7212, PI / 2, DAY, 0x5a6d58], ['荷車引き', 'tobaWait', 32.6, 7233.4, -PI / 2, DAY, 0x4d4a55], ['荷車引き', 'tobaWait', 37.6, 7230, PI / 2, DAY, 0x8c6a45],
  ['津の役人', 'gateClerk', 48, 7219, -PI / 2, CART, 0x5b6b5f], ['津の役人', 'gateClerk', 110, 7222, PI / 2, UP, 0x5b6b5f],
  ['船頭', 'sit', 170, 7215, PI, DAY, 0x3f5574], ['船頭', 'sit', 160, 7231, PI, DAY, 0x6b6a45],
  ['人夫', 'tobaUpLoaded', 173.4, 7213.4, 0, UP, 0x8c6a45], ['人夫', 'tobaUpLoaded', 164, 7229.2, PI, UP, 0x7a3b3a], ['人夫', 'tobaUpLoaded', 173.4, 7245.4, 0, UP, 0x6b6a45],
];
// 運ぶ人：俵を担いで行き、空で戻る [台詞, 人数, 時刻, 道]
const HAUL = [
  ['tobaUp', 3, UP, [[172, 7214], [155.5, 7214], [150, 7217], [109, 7220]]],
  ['tobaUp', 3, UP, [[172, 7246], [155.5, 7246], [150, 7243], [109, 7236]]],
  ['tobaCart', 2, CART, [[100, 7226.2], [88, 7226.2], [76, 7231.2], [72.5, 7230], [72.5, 7209], [69, 7207.6], [67.6, 7207]]],
  ['tobaCart', 2, CART, [[100, 7225.6], [88, 7225.6], [76, 7231.2], [73.5, 7230], [73.5, 7209], [60, 7210], [54.6, 7207]]],
  ['tobaDown', 2, DOWN, [[106, 7225], [106, 7206], [102, 7201]]],
];
let D = null,
  busy = false,
  folk = null,
  mesh = null;
export async function load() {
  D = await (await fetch('data/tsu.json')).json();
}
function replacePortCarts(geom, origin, rgb) {
  if(!refinedFigures) return [];
  const pos = geom.attributes.position.array;
  const found = D.wall.filter(([name])=>name.includes('荷車・荷台')).map(([name,x0,z0,x1,z1])=>({
    x:(x0+x1)/2-origin[0], z:(z0+z1)/2-origin[2],
    cargo:name.includes('積んでいる')?'rice-light':name.includes('出番')?'rice-heavy':'rice',
    ground:null, faces:[],
  }));
  const colors = new Set([0x523f2e,0x816645,0xaf9152]);
  const shade = i => (rgb[i*3]<<16)|(rgb[i*3+1]<<8)|rgb[i*3+2];
  const inside = (i,q) => Math.abs(pos[i*3]-q.x)<1.48 &&
    pos[i*3+2]>q.z-4.91 && pos[i*3+2]<q.z+2.16 && pos[i*3+1]>-2 && pos[i*3+1]<2.3;
  for(let i=0;i<pos.length/3;i+=3) {
    const paint=shade(i);
    if(!colors.has(paint)||shade(i+1)!==paint||shade(i+2)!==paint) continue;
    const q=found.find(q=>inside(i,q)&&inside(i+1,q)&&inside(i+2,q));
    if(!q) continue;
    q.faces.push(i);
    if(paint===0x816645){
      const base=Math.min(pos[i*3+1],pos[(i+1)*3+1],pos[(i+2)*3+1])-.9;
      q.ground=q.ground===null?base:Math.min(q.ground,base);
    }
  }
  const matched=found.filter(q=>q.ground!==null);
  const hidden=new Set(matched.flatMap(q=>q.faces));
  const idx = new Uint32Array(pos.length/3-hidden.size*3);
  for(let i=0,at=0;i<pos.length/3;i+=3) {
    if(hidden.has(i)) continue;
    idx[at++]=i; idx[at++]=i+1; idx[at++]=i+2;
  }
  geom.setIndex(new THREE.BufferAttribute(idx,1));
  const scale = new THREE.Vector3(.97,1,4/freightDeck.length);
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),PI);
  const at = new THREE.Vector3(), matrix = new THREE.Matrix4();
  return [...new Set(matched.map(q=>q.cargo))].map(cargo=>{
    const rows=matched.filter(q=>q.cargo===cargo);
    const m=new THREE.InstancedMesh(freightGeometry(cargo),freightMaterial(),rows.length);
    rows.forEach((q,i)=>{
      m.setMatrixAt(i,matrix.compose(at.set(q.x,q.ground,q.z+freightDeck.z*scale.z),turn,scale));
    });
    m.name='鳥羽津の荷車';
    m.userData.port=true;
    m.castShadow=m.receiveShadow=true;
    m.instanceMatrix.needsUpdate=true;
    return m;
  });
}

async function build() {
  const b = await gunzip('tsu.gz'),
    mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  let q = 0;
  mesh = D.parts.map((p) => {
    const g = new THREE.BufferGeometry(),
      pos = new Float32Array(p.n * 3),
      c = new Float32Array(p.n * 3),
      i2 = new DataView(b.buffer, b.byteOffset + q);
    for (let i = 0; i < p.n * 3; i++) pos[i] = i2.getInt16(i * 2, true) / 100;
    q += p.n * 6;
    const n = new Int8Array(b.slice(q, (q += p.n * 3)).buffer);
    const rgb=b.subarray(q,q+p.n*3);
    for (let i = 0; i < p.n * 3; i++) c[i] = (rgb[i] / 255) ** 2;
    q += p.n * 3;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3, true));
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const m = new THREE.Mesh(g, mat);
    m.position.set(...p.at);
    if(p.name==='tsu') for(const cart of replacePortCarts(g,p.at,rgb)) m.add(cart);
    m.castShadow = m.receiveShadow = true;
    m.userData.port = true; // 舟が川の面を測る時（fune.js）は数えない
    m.updateMatrixWorld(true);
    scene.add(m);
    return m;
  });
  const [x0, z0, , z1, y] = D.water[0],
    x1 = 207, // その先は川の面が下がっていく。今の版の水面は 266 まであり、川の上に浮いて見えるので、川の面と高さが合う所までにした
    w = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-PI / 2), new THREE.MeshLambertMaterial({ color: 0x55809f }));
  w.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  w.receiveShadow = true;
  mesh[1].add(w);
  w.position.sub(mesh[1].position);
  // 歩ける所と通れない所。船溜まりは水なので、桟橋の外へは出られない
  for (const [name, a, b0, c, d] of D.wall) {
    if (/桟橋の板/.test(name)) solid.patch(a - 0.6, b0, c, d, y + 0.3);
    else if (/板橋・床板/.test(name)) solid.patch(a, b0, c, d, -33.45);
    else if (!/岸の石積み/.test(name)) solid.patch(a, b0, c, d, null);
  }
  solid.patch(x0 - 1, z0, D.water[0][2], z1, null);
}
const bale = () => {
  const m=refinedFigures ? new THREE.Mesh(riceBaleGeometry(),freightMaterial())
    : new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.64, 12).rotateZ(PI / 2), new THREE.MeshLambertMaterial({ color: 12032602 }));
  m.castShadow = true;
  m.visible = false;
  scene.add(m);
  return m;
};
const within = (H, h) => H.some(([a, b]) => h >= a && h < b);
function people() {
  folk = STAND.map(([name, life, x, z, yaw, H, robe]) => ({ p: post.make({ type: /役人/.test(name) ? '官' : '庶', name, robe, lines: post.lines(life, name) }), x, z, yaw, H }));
  for (const [life, n, H, P] of HAUL)
    for (let i = 0; i < n; i++) {
      const o = { H, P, len: post.length(P), v: 0.95, ph: i / n, bale: bale() };
      o.p = post.make({ type: '庶', name: '人夫', robe: [0x8c6a45, 0x6b6a45, 0x7a3b3a, 0x9a8f7c][(folk.length + i) % 4], open: () => o.talk() });
      const full = post.lines(life + 'Loaded'),
        empty = post.lines(life + 'Empty');
      o.talk = () => ((o.stop = true), talkTo(o, o.full ? full : empty));
      folk.push(o);
    }
}
const talkTo = (o, t) => talk.begin(o.p, { id: o.p.key, title: '人夫', start: 's', nodes: { s: { t, end: true } } });
let T = 0;
export function tick(dt, eye) {
  if (!D) return;
  const d = hypot(eye.x - AT[0], eye.z - AT[1]),
    dm = hypot(eye.x - 877, eye.z - 5600);
  if (!mesh) {
    if (!busy && Math.min(d, dm) < LOAD && !eye.fly) (busy = true), build().catch((e) => console.error('鳥羽津を読めません', e));
    return;
  }
  mesh[0].visible = dm < DRAW && !eye.room;
  mesh[1].visible = d < DRAW && !eye.room;
  const near = d < FOLK && !eye.room,
    h = clock.now().hour;
  if (near && !folk) people();
  if (!folk) return;
  T += Math.min(dt, 0.2);
  for (const o of folk) {
    const on = near && within(o.H, h);
    post.show(o.p, on);
    if (o.bale) o.bale.visible = false;
    if (!on) continue;
    const mine = talk.partner() === o.p;
    if (!o.P) {
      const yaw = mine ? Math.atan2(eye.x - o.x, eye.z - o.z) : o.yaw;
      if (o.at !== yaw) post.put(o.p, o.x, o.z, (o.at = yaw));
      continue;
    }
    // 行き（担ぐ）・下ろす・帰り（空）・担ぐ を繰り返す
    if (mine) o.ph -= Math.min(dt, 0.2) / ((o.len * 2) / o.v + 8);
    const round = (o.len * 2) / o.v + 8,
      t = (((T / round + o.ph) % 1) + 1) % 1 * round,
      go = o.len / o.v,
      back = t > go + 4,
      s = t < go ? t * o.v : back ? Math.max(0, o.len - (t - go - 4) * o.v) : o.len,
      still = mine || (t >= go && !back) || (back && s <= 0),
      [x, z, yaw] = post.along(o.P, s);
    o.full = t < go + 1.6 || t > round - 1.6;
    post.put(o.p, x, z, mine ? Math.atan2(eye.x - x, eye.z - z) : yaw + (back ? PI : 0), still ? 0 : o.v);
    if (o.full) {
      o.bale.visible = true;
      o.bale.position.set(x + sin(o.p.yaw) * -0.12, o.p.v.y + 1.36, z + cos(o.p.yaw) * -0.12);
      o.bale.rotation.y = o.p.yaw;
    }
  }
}
export const info = () => ({ built: !!mesh, folk: folk?.filter((o) => o.p.on).length || 0 });
