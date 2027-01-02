import { saves } from '../core/save.js';
import { THREE, sin, cos, PI, abs, max, min, hypot, hash, col } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import { U } from '../environment/air.js';
import { Y } from '../world/terrain.js';
import { patch, unpatch, wallAt } from '../world/solid.js';
import { scene } from '../presentation/scatter.js';
import { bodies, nearShape, standY } from '../people/body.js';
import { join } from '../people/itonami.js';
import { baleShape } from './bale.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
import * as carry from './carry.js';
import * as fune from './fune.js';
import { tagsAt } from './voices.js';
import { Mesh3 } from '../presentation/mesh.js';
import { refinedFigures } from '../presentation/cc0-textures.js';
import { haulFinish, haulMaterial } from '../presentation/haul-finish.js';
import { addPlainWheel, appendGeometry, packedCloth } from '../people/haul-shapes.js';
import { axle } from '../people/freight.js';
/* 河岸と荷揚げ：市の立つ日に、東市は堀川・西市は西堀川の岸へ荷舟が着き、人足が雁木（水ぎわへ下りる石段）を上り下りして荷を運ぶ。
   場所・荷の種類・人足の道と間合いは、今の版の HEIAN_KASHI のまま（0.1m単位をmに直した）。人足は今の人の形、俵は bale.js
   手伝い：河岸の人に声をかけると、俵を一つ渡される。光る輪まで運ぶ。1日3俵で、駄賃に米2つ（HEIAN_NIAGE）。俵を持つのは carry.js */
const half = 3.83; // 堀の幅の半分
const K = { z: 3299.4, at: [-69.4, -34.7, 0, 34.6, 68.6], kinds: ['fish', 'veg', 'rice', 'cloth'], workers: 8, cycle: 13, near: 250 },
  N = { n: 3, near: 65, hours: [6, 18], in: 13, ok: 4.5, pay: ['米', 2] },
  C = { pave: 0x9c988b, stone: 0x8d8d88, wood: 0x8a6e45, basket: 0x8a7a42, fish: 0xb9c4c8, veg: 0x5f8a46, veg2: 0xa8652a, cloth: [0x42567a, 0x96493f, 0xd6caae, 0xb0934f, 0x67765a], dark: 0x3a3229, tub: 0xa5834e },
  SITES = [{ s: 1, word: 'east', name: '東市' }, { s: -1, word: 'west', name: '西市' }],
  KEY = 'heian2-niage';
let S = { day: 0, n: 0, ...JSON.parse(saves.getItem(KEY) || '{}') },
  G = null, // いま開いている河岸 { site, group, list:[人足], blocks, stations }
  job = null, // 運んでいる俵 { o, x, z, mark }
  stack = [], // 荷置き場に積んだ俵
  eyeNow = null;
const box = (w, h, d, x, y, z, c, ry = 0) => [new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y, z), c],
  tube = (r, h, x, y, z, c, r2 = r) => [new THREE.CylinderGeometry(r, r2, h, 14).translate(x, y, z), c];
const MAT = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); // 裏も描く：籠と舟の内側
const haul = refinedFigures ? haulMaterial() : null;
// 荷ひとつ。y は置く面。返すのは形の部品
function goods(kind, x, y, z, ry, i) {
  if (kind === 'rice') return [];
  if (kind === 'cloth') {
    const out = [];
    for (let k = 0; k < 4; k++) out.push(box(1 - 0.03 * k, 0.13, 0.58, x + (hash(x, z, k) - 0.5) * 0.06, y + 0.07 + k * 0.14, z, C.cloth[(hash(x + k, z, 7) * 5) | 0], ry + (hash(x, z, k + 5) - 0.5) * 0.2));
    return out;
  }
  const h = kind === 'fish' ? 0.24 : 0.42,
    out = [
      [new THREE.CylinderGeometry(0.46, 0.38, h, 16, 1, true).translate(x, y + h / 2, z), C.basket],
      [new THREE.TorusGeometry(0.46, 0.025, 5, 18).rotateX(PI / 2).translate(x, y + h, z), 0x6e6034],
      [new THREE.CircleGeometry(0.44, 16).rotateX(-PI / 2).translate(x, y + h * 0.7, z), kind === 'fish' ? 0x8c989c : 0x4d6e38],
    ];
  if (kind === 'fish')
    for (let k = 0; k < 7; k++) {
      const a = hash(x, z, k) * 6.28,
        r = 0.26 * hash(x, z, k + 9);
      out.push([new THREE.SphereGeometry(0.19, 8, 5).scale(1, 0.24, 0.32).rotateY(a).translate(x + sin(a) * r, y + h * 0.7 + 0.04 + k * 0.012, z + cos(a) * r), k % 3 ? C.fish : 0x93a4ab]);
    }
  else
    for (let k = 0; k < 9; k++) {
      const a = k * 2.4,
        r = 0.1 * Math.sqrt(k) * 1.05;
      out.push([new THREE.SphereGeometry(0.13, 8, 6).scale(1, 0.8, 1).translate(x + sin(a) * r, y + h * 0.86 + (k < 3 ? 0.1 : 0), z + cos(a) * r), (i + (k % 4 ? 0 : 1)) % 2 ? C.veg2 : C.veg]);
    }
  return out;
}
let baleGeo = null;
function build(site) {
  const L = fune.lines()[site.s > 0 ? 0 : 1],
    cx = L.x,
    X = (d) => cx - site.s * d,
    parts = [],
    cargoFinish = haul && new Mesh3(),
    bales = [], // [x, y, z, 向き]
    blocks = [],
    stations = [],
    boats = [],
    group = new THREE.Group();
  const put = (kind, x, y, z, ry, i) => {
    if (kind === 'rice') bales.push([x, y + 0.4, z, ry]);
    else if (cargoFinish && kind === 'cloth') {
      const tint=col(C.cloth[(hash(x,z,i)*C.cloth.length)|0]);
      packedCloth(cargoFinish,x,y+.139,z,1,.271,.65,tint,i);
      packedCloth(cargoFinish,x+.023,y+.421,z+.015,.89,.296,.59,tint.clone().multiplyScalar(.79),i+1);
    } else {
      const load=goods(kind,x,y,z,ry,i);
      if(cargoFinish){
        for (const [shape,tint] of load.splice(0,2)) {
          appendGeometry(cargoFinish,shape,col(tint),haulFinish.wicker);
          shape.dispose();
        }
      }
      parts.push(...load);
    }
  };
  K.at.forEach((off, si) => {
    const z = K.z + off;
    if (L.bridges.some(([a, b]) => z > a - 12 && z < b + 12)) return;
    const kind = K.kinds[si % 4],
      kind2 = K.kinds[(si + 1) % 4],
      top = standY(X(half + 0.4), z),
      wy = Y(cx, z) - 1.5,
      bed = Y(cx, z) - 2.1,
      py = wy + 0.3,
      dIn = half - 0.9,
      dc = (dIn + half) / 2,
      n = max(2, Math.ceil((top - py) / 0.3)),
      hS = (top - py) / n;
    parts.push(box(0.9, py - bed, 6, X(dc), (py + bed) / 2, z, C.pave), box(0.12, 0.1, 6, X(dIn + 0.06), py + 0.05, z, C.wood));
    for (const a of [-2.2, 2.2]) parts.push(tube(0.07, 0.8, X(dIn - 0.03), py + 0.3, z + a, C.wood));
    for (let i = 1; i <= n; i++) parts.push(box(0.9, py + i * hS - bed, 0.5, X(dc), (bed + py + i * hS) / 2, z + 3 + i * 0.5 - 0.25, i % 2 ? C.stone : 0x85847d));
    parts.push(box(dIn - 2.7, 0.06, 0.8, X((2.8 + dIn) / 2), py + 0.07, z - 0.6, C.wood)); // 舟へ渡した板
    put(kind, X(dc), py, z - 1.8, 0.2, 0);
    put(kind2, X(dc), py, z + 1.4, 0.5, 1);
    if (!L.stops.some((s) => abs(s.z - z) < 9)) {
      boats.push([X(2), wy, z]);
      for (let i = 0; i < 4; i++) put(i % 2 ? kind2 : kind, X(2), wy + 0.09, z - 1.7 + i * 1.02, 0, i);
    }
    // 岸に積んだ荷：4つ並べた上に、もう1つ
    for (const [pz, pk] of [[z - 1.4, kind], [z + 1.6, kind2]]) {
      const px = X(6.6),
        y0 = standY(px, pz),
        w = pk === 'rice' ? 0.62 : 0.52;
      let i = 0;
      for (const dx of [-w, w]) for (const dz of [-0.45, 0.45]) put(pk, px + dx, y0, pz + dz, (hash(px, pz, i) - 0.5) * 0.12, i++);
      put(pk, px, y0 + { rice: 0.68, cloth: 0.56, fish: 0.27, veg: 0.52 }[pk], pz, 0.2, i);
      blocks.push([px - 1.2, pz - 1, px + 1.2, pz + 1]);
    }
    if (si % 2 === 0) {
      // 荷車
      const qx = X(8.6),
        qz = z + 4.6,
        y0 = standY(qx, qz);
      const track = haul ? 1.02 : .82;
      if (cargoFinish) {
        const widths=[.24,.29,.21,.25,.23,.18];
        let edge=qx-.70;
        for(let k=0;k<widths.length;k++){
          const width=widths[k];
          cargoFinish.box(edge+width/2,y0+.79,qz,width-.006,.12,3,
            col([0x8a6e45,0x7d6547,0x8b734f][k%3]),haulFinish.timber,'nsewtb');
          edge+=width;
        }
        axle(cargoFinish,qx,y0+.76,qz+.3,track,.063);
      } else parts.push(box(1.4,.12,3,qx,y0+.85,qz,C.wood));
      for (const side of [-1,1]) {
        const x=qx+side*track;
        if (cargoFinish) {
          addPlainWheel(cargoFinish,x,y0+.76,qz+.3,{radius:.78,width:.146,hubLength:.224});
        } else {
          const rim=new THREE.TorusGeometry(.72,.06,6,24).rotateY(PI/2).translate(x,y0+.76,qz+.3);
          parts.push([rim,C.dark],[new THREE.CylinderGeometry(.11,.11,.24,12).rotateZ(PI/2).translate(x,y0+.76,qz+.3),C.dark]);
          for (let k=0;k<6;k++) parts.push([new THREE.BoxGeometry(.05,1.36,.06).rotateX(k*PI/6).translate(x,y0+.76,qz+.3),0x6c5137]);
        }
        parts.push(box(.09,.09,2.3,qx+side*.5,y0+.85,qz-2.6,C.wood));
      }
      parts.push(box(1.1,.07,.07,qx,y0+.86,qz-3.7,C.wood));
      for(let i=0;i<3;i++) put(kind2,qx,y0+.91,qz-.95+i*.95,0,i);
      blocks.push([qx - 1.1, qz - 3.8, qx + 1.1, qz + 1.6]);
    }
    const zt = z + 3 + n * 0.5;
    stations.push({ kind, kind2, path: [[X(dIn + 0.25), z - 0.4, py], [X(dc), z + 2.8, py], [X(dc), zt, top], [X(half + 0.6), zt + 0.4, null], [X(5.2), z + (si % 2 ? 1.6 : -1.4), null]] });
  });
  const add = (geo, list, mat = MAT) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length),
      o = new THREE.Object3D();
    list.forEach(([x, y, z, ry = 0], i) => {
      o.position.set(x, y, z);
      o.rotation.y = ry;
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  };
  const m = new THREE.Mesh(join(...parts), MAT);
  m.castShadow = m.receiveShadow = true;
  group.add(m);
  if (cargoFinish?.m.length) {
    const detail=new THREE.Mesh(cargoFinish.geo(),haul);
    detail.castShadow=detail.receiveShadow=true;
    group.add(detail);
  }
  add((baleGeo ??= baleShape()), bales);
  if (boats.length) add(fune.hullGeo, boats);
  scene.add(group);
  return { site, group, blocks: blocks.map(([a, b, c, d]) => patch(a, b, c, d, null)), stations, list: crew(stations, group) };
}
// ── 人足 ── 8人が、舟から岸の荷の山まで、少しずつずれて往復する
const ROBE = [0x7a6a52, 0x5f6d72, 0x8a6a48, 0x6b5a44, 0x4f6170, 0x7d5a44, 0x68704e, 0x80705e];
let men = null,
  packs = null;
function crew(stations, group) {
  if (!men) {
    men = bodies(nearShape('庶', 0), K.workers);
    men.frustumCulled = false;
    const one = (kind) => join(...goods(kind, 0, 0, 0, 0, 0));
    packs = Object.fromEntries(K.kinds.map((k) => [k, new THREE.InstancedMesh(k === 'rice' ? (baleGeo ??= baleShape()) : one(k), MAT, K.workers)]));
    for (const k in packs) (packs[k].frustumCulled = false), (packs[k].castShadow = true), scene.add(packs[k]);
  }
  return Array.from({ length: K.workers }, (_, i) => {
    const st = stations[i % stations.length],
      v = new THREE.Vector3(),
      o = { i, st, kind: i % 2 ? st.kind2 : st.kind, off: ((i * K.cycle) / K.workers) * 1.7 % K.cycle, jz: (((i * 7) % 5) - 2) * 0.4, v, t: 0, yaw: 0, seed: hash(i, 61) };
    let s = 0;
    o.len = st.path.map((p, j) => (s += j ? hypot(p[0] - st.path[j - 1][0], p[1] - st.path[j - 1][1]) : 0));
    o.p = { key: 'kashi' + i, who: '人夫', name: '人夫', tags: tagsAt(st.path[4][0], st.path[4][1]), pos: () => v, hidden: () => !men.visible };
    return o;
  });
}
const M = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  E = new THREE.Euler(0, 0, 0, 'YXZ'),
  P = new THREE.Vector3(),
  UP = new THREE.Vector3(0, 1, 0),
  ONE = new THREE.Vector3(1, 1, 1),
  SMALL = new THREE.Vector3(0.62, 0.62, 0.62);
function pathAt(o, f) {
  const p = o.st.path,
    d = f * o.len[4];
  let i = 1;
  while (i < 4 && o.len[i] < d) i++;
  const a = p[i - 1],
    b = p[i],
    k = (d - o.len[i - 1]) / (o.len[i] - o.len[i - 1] || 1),
    spread = o.jz * (i === 1 ? 1 - k : i === 4 ? k : 0) * 0.6,
    x = a[0] + (b[0] - a[0]) * k,
    z = a[1] + (b[1] - a[1]) * k + spread;
  return { x, z, y: a[2] != null && b[2] != null ? a[2] + (b[2] - a[2]) * k : standY(x, z), yaw: Math.atan2(b[0] - a[0], b[1] - a[1]) };
}
function work(dt) {
  const who = talk.partner(),
    cnt = {};
  for (const k in packs) cnt[k] = 0;
  const g = men.geometry.attributes;
  G.list.forEach((o, i) => {
    const mine = who === o.p;
    if (!mine) o.t += dt;
    const u = ((o.t + o.off) % K.cycle) / K.cycle;
    let f = 0,
      load = false,
      bend = 0,
      walk = false,
      back = false;
    if (u < 0.12) (load = u > 0.07), (bend = sin((u / 0.12) * PI));
    else if (u < 0.5) (f = (u - 0.12) / 0.38), (load = walk = true);
    else if (u < 0.6) (f = 1), (load = u < 0.55), (bend = sin(((u - 0.5) / 0.1) * PI));
    else (f = 1 - (u - 0.6) / 0.4), (walk = back = true);
    const q = pathAt(o, f);
    let yaw = q.yaw + (back ? PI : 0);
    if (mine) (yaw = Math.atan2(eyeNow.x - q.x, eyeNow.z - q.z)), (walk = false);
    o.yaw += Math.atan2(sin(yaw - o.yaw), cos(yaw - o.yaw)) * min(1, dt * 9);
    if (u >= 0.55 && o.phase < 0.55 && o.kind === 'rice') bus.emit('sfx', { k: 'niage', x: q.x, z: q.z, v: 0.55 });
    o.phase = u;
    o.v.set(q.x, q.y, q.z);
    men.setMatrixAt(i, M.compose(P.set(q.x, q.y - bend * 0.12, q.z), Q.setFromAxisAngle(UP, o.yaw), ONE));
    const c = col(ROBE[i]);
    g.iW.setXYZW(i, walk ? 1.5 : 0, 1, o.seed, 1);
    g.iC.setXYZW(i, c.r, c.g, c.b, 3);
    g.iW2.setX(i, bend > 0.05 ? 1 : load ? 7 : 0);
    if (load) {
      // 肩にかつぐ。持ち上げる時・下ろす時は、体の前から肩へ動かす
      const k = 1 - bend,
        fw = 0.62 * bend,
        side = -0.2 * k;
      P.set(q.x + sin(o.yaw) * fw + cos(o.yaw) * side, q.y + 0.35 + (o.kind === 'rice' ? 1.05 : 0.88) * k, q.z + cos(o.yaw) * fw - sin(o.yaw) * side);
      packs[o.kind].setMatrixAt(cnt[o.kind]++, M.compose(P, Q.setFromEuler(E.set(0, o.yaw + PI / 2 * k, 0)), SMALL));
    }
  });
  men.count = K.workers;
  men.instanceMatrix.needsUpdate = g.iW.needsUpdate = g.iC.needsUpdate = g.iW2.needsUpdate = true;
  for (const k in packs) (packs[k].count = cnt[k]), (packs[k].visible = cnt[k] > 0), (packs[k].instanceMatrix.needsUpdate = true);
}
function show(on) {
  if (!men) return;
  men.visible = on;
  if (!on) for (const k in packs) packs[k].visible = false;
}
// ── 手伝い ──
const today = () => (S.day === clock.now().day ? S : (S = { day: clock.now().day, n: 0 }));
const canHelp = () => {
  const h = clock.now().hour;
  return G && !job && !carry.holding() && h >= N.hours[0] && h < N.hours[1] && today().n < N.n && abs(eyeNow.x - G.site.s * 858.5) < N.near && abs(eyeNow.z - K.z) < N.near + 30;
};
const clear = (ax, az, bx, bz) => {
  const l = hypot(bx - ax, bz - az);
  for (let u = 0; u <= l; u += 0.25) if (wallAt(ax + ((bx - ax) * u) / l, az + ((bz - az) * u) / l)) return false;
  return true;
};
function start() {
  const { x, z } = eyeNow,
    dx = G.site.s * (860.52 - N.in);
  let to = null;
  // 岸に沿って15〜30m。まわり1.8mに壁や荷が無い所。今の版の場所（岸から13m）が塀にかかる時は、岸のほうへ寄せる
  const roomy = (x, z) => Array.from({ length: 12 }, (_, i) => (i * PI) / 6).every((a) => !wallAt(x + sin(a) * 1.8, z + cos(a) * 1.8) && !wallAt(x + sin(a) * 0.9, z + cos(a) * 0.9));
  for (const lane of [0, 1.5, 3, 4.5, 6, 7])
    for (const d of [30, -30, 22, -22, 15, -15]) {
      const tx = dx + G.site.s * lane,
        tz = z + d;
      if (!to && abs(tz - K.z) <= 76 && !wallAt(tx, tz) && roomy(tx, tz) && clear(x, z, tx, tz)) to = [tx, tz];
    }
  if (stack[0]) to = [stack[0].x, stack[0].z]; // 2俵目からは、同じ荷置き場
  to ??= [dx, z + 20];
  const mark = new THREE.Group(),
    glow = (o) => new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...o }),
    ring = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.7, 48).rotateX(-PI / 2), glow({ opacity: 0.8 })),
    pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 5, 40, 1, true).translate(0, 2.5, 0), glow({ opacity: 0.16, fog: false }));
  mark.add(ring, pillar);
  mark.position.set(to[0], standY(...to) + 0.05, to[1]);
  scene.add(mark);
  job = { x: to[0], z: to[1], mark, day: clock.now().day, o: carry.take('bale', { x: to[0] * 10, z: to[1] * 10, r: 26, done }) };
  bus.emit('notice', { t: '俵を持った' });
}
function end() {
  if (!job) return;
  job.mark.removeFromParent();
  job.mark.traverse((m) => m.isMesh && (m.geometry.dispose(), m.material.dispose()));
  job = null;
}
function done() {
  const { x, z } = job;
  end();
  pile(x, z);
  const s = today();
  s.n++;
  saves.setItem(KEY, JSON.stringify(s));
  bus.emit('sfx', { k: 'niage', x, z });
  bus.emit('deed', { k: 'niage' });
  if (s.n < N.n) return bus.emit('notice', { t: `${s.n}俵目を積んだ` });
  for (let i = 0; i < N.pay[1]; i++) quest.give(N.pay[0], 1, true);
  bus.emit('notice', { t: '三俵、確かに。鉄の童は人夫三人分の働きだ。ほれ、今日の駄賃だ（米2）' });
  bus.emit('note', { who: '人夫頭', t: '河岸の荷揚げを手伝い、駄賃に米を2つもらった。' });
}
// 荷置き場：2つ並べて、3つ目は上に
function pile(x, z) {
  const i = stack.length,
    m = new THREE.Mesh((baleGeo ??= baleShape()), MAT);
  m.position.set(x, standY(x, z) + (i === 2 ? 1.08 : 0.4), z + [-0.42, 0.42, 0][i % 3]);
  m.rotation.y = (hash(x, z, i) - 0.5) * 0.12;
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
  stack.push({ x, z, m });
}
let destination = null;
bus.on('wharf.flight', p => { destination = { ...p, day: clock.now().day }; });
export function load() {
  talk.source(() => (G && men?.visible ? G.list.map((o) => o.p) : []));
  talk.offer((p) => (!p.id && !p.setpiece && p.who !== '童' && p.who !== '船頭' && canHelp() ? { label: `荷揚げを手伝う（今日 ${today().n}／${N.n} 俵）`, node: start } : null));
}
export function tick(dt, eye) {
  eyeNow = eye;
  const h = clock.now().hour,
    site = SITES.find((q) => clock.on(q.word) === true && abs(eye.x - q.s * 860.5) < K.near && abs(eye.z - K.z) < K.near + 80),
    open = site && h >= N.hours[0] && h < 19 && !eye.fly && !eye.room ? site : null;
  if (job && (job.day !== clock.now().day || !open)) carry.drop(job.o), end(); // 日が変わった・遠くへ離れた
  if (stack.length && today().n === 0) for (const b of stack.splice(0)) b.m.removeFromParent();
  if (G && G.site !== open) {
    scene.remove(G.group);
    G.group.traverse((m) => m.isMesh && !m.isInstancedMesh && m.geometry.dispose());
    unpatch(G.blocks);
    show(false);
    G = null;
  }
  if (open && !G) (G = build(open)), show(true);
  if (!G) return;
  if (destination) {
    if (clock.now().day !== destination.day) destination = null;
    else if (eye.walk && eye.y == null && hypot(eye.x - destination.x, eye.z - destination.z) < N.near) {
      bus.emit('notice', {t: '河岸に着いた。近くの人に話しかけよう。'});
      destination = null;
    }
  }
  work(min(dt, 0.1));
  if (job) job.mark.children[1].material.opacity = 0.13 + 0.06 * sin(U.uT.value * 3);
}
export const info = () => ({ open: G?.site.name, S, job: job && [job.x, job.z], crew: G?.list.map((o) => [+o.v.x.toFixed(1), +o.v.z.toFixed(1), o.kind]), stack: stack.length, stations: G?.stations.map((s) => s.path) });
