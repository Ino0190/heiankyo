import { THREE, sin, cos, PI, abs, min, max, floor, hypot, clamp, hash, gunzip } from '../core/core.js';
import { dress } from '../environment/air.js';
import { base } from '../presentation/materials.js';
import { scene, scatter, UP, Q, V, V2, M4 } from '../presentation/scatter.js';
import { MAT } from '../presentation/materials.js';
import { robe, levels, standY } from './body.js';
import { crowd } from './life.js';
import * as clock from '../environment/clock.js';
import * as bus from '../core/bus.js';
/* 街路の人々：検非違使・租庸調の人夫・荷車・天秤棒の行商・犬・琵琶弾きと見物人・市の売り子と客。今の版の createHeianStreetLifeRuntime と同じ顔ぶれ
   形・道順・市の人の立ち位置は、今の版から書き出した data/street.bin.gz と street.json（tools/export_street.mjs）。手で直さない
   一行は TROUPES の表で決める。部品（人・馬・牛・荷車）を1つの形に合わせるので、一行につき描くのは1回
   - 部品の置き場所は今の版の数のまま（0.1m・前が -z）。compose() が、m と「前が +z」に直す
   - 脚の振り方は頂点シェーダーが、歩いた道のり（iG）から計算する */
const NEAR = 30, // 歩いている時、ここまでは今の版の形。その先と、楼上・空からは面の少ない形
  FAR = 1100,
  SHADE = 70; // 影を落とす距離
let D = null, // street.json
  A = null, // street.bin
  day = 0;

// ── 一行の表 ── members：[部品, x, z, { y 高さ, s 大きさ, ph 歩みのずれ, face 向き }]
const row = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const cartWith = (ox, k = 0) => [['荷車', 0, 0], ['牛' + ox, 0, -52], ['人夫帽', -15, -8, { ph: k }], ['人夫笠', 15, 22, { ph: 0.9 + k }]];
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
    m: [['荷車', 0, 0], ['牛1', 0, -52], ...row(6, (i) => [i % 3 ? (i % 2 ? '人夫笠' : '人夫笠灰荷') : i % 2 ? '人夫帽茶' : '人夫帽荷', i % 2 ? 17 : -17, -30 + floor(i / 2) * 28, { ph: i * 0.77 }])],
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
const TRIPS = { 荷車: 4, ほか: 2 }; // 道順をたどる一行の、同時の数（今の版と同じ）
const NIJO = { near: 180, keep: 260, spawn: 220 }; // 二条大路の往来：大路から180mまで近づいた時だけ、左右260mの中を行き来する

// ── 形 ──
const mat = dress(base({ side: 2 }), {
  // aG=[付け根の高さ, 奥行き, 膝の高さ, 奥行き]、aH2=[歩みのずれ, 種類, 膝から下か, 後ろ脚か]。種類：0 動かない 1 人 2 牛 3 馬 4 犬 ＋10＝体（足なみで少し上下する）
  head: 'attribute vec4 aG;attribute vec4 aH2;attribute float iG;',
  move: `float gk=aH2.y,gb=mod(gk,10.);if(gb>.5){float st=iG*(gb<1.5?1.:gb<2.5?.8:gb<3.5?1.:1.6),am=gb<1.5?.55:gb<2.5?.3:gb<3.5?.34:.5,q=st+aH2.x;
if(gk<9.5){if(aH2.z>.5){float fl=max(0.,cos(q))*(aH2.w>.5?-.55:.75),y=P.y-aG.z,z=P.z-aG.w;P.y=aG.z+y*cos(fl)-z*sin(fl);P.z=aG.w+y*sin(fl)+z*cos(fl);}
float a=-sin(q)*am,y=P.y-aG.x,z=P.z-aG.y;P.y=aG.x+y*cos(a)-z*sin(a);P.z=aG.y+y*sin(a)+z*cos(a);}
P.y+=gb<1.5?abs(sin(st+(gk<9.5?aG.z:aH2.x)))*.018:abs(sin(st*2.))*.012;}`,
  paint: 'C*=.8+.3*smoothstep(0.,1.4,vL.y);',
});
const E3 = new THREE.Euler(),
  N3 = new THREE.Matrix3();
function compose(members, lod) {
  const n = members.reduce((s, [p]) => s + D.parts[p][lod].n, 0),
    out = { position: new Float32Array(n * 3), normal: new Float32Array(n * 3), color: new Float32Array(n * 3), aG: new Float32Array(n * 4), aH2: new Float32Array(n * 4), aM: new Float32Array(n) };
  let k = 0;
  for (const [name, x, z, o = {}] of members) {
    const p = D.parts[name][lod],
      ph = o.ph || 0,
      kind = o.still ? 0 : p.legs[0]?.[5] || 0,
      s = o.s || [1, 1, 1],
      m = new THREE.Matrix4().compose(V.set(-x * 0.1, (o.y || 0) * 0.1, -z * 0.1), Q.setFromEuler(E3.set(0, o.face ? Math.atan2(x, z) : 0, 0)), V2.set(...s));
    N3.getNormalMatrix(m);
    for (let i = 0; i < p.n; i++, k++) {
      const a = (p.at + i) * 10,
        id = A[a + 9],
        leg = kind && id && id < 90 ? p.legs[(id - 1) >> 1] : null;
      V.set(A[a], A[a + 1], A[a + 2]).applyMatrix4(m).toArray(out.position, k * 3);
      V.set(A[a + 3], A[a + 4], A[a + 5]).applyMatrix3(N3).normalize().toArray(out.normal, k * 3);
      out.color.set(A.subarray(a + 6, a + 9), k * 3);
      const dz = -z * 0.1;
      if (leg) {
        out.aG.set([leg[0], leg[1] + dz, kind === 1 ? ph : leg[2], leg[3] + dz], k * 4);
        out.aH2.set([ph + leg[4], kind, id % 2 ? 0 : 1, leg[6]], k * 4);
      } else out.aH2.set([ph, kind ? 10 + kind : 0, 0, 0], k * 4);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const q in out) g.setAttribute(q, new THREE.BufferAttribute(out[q], out[q].length / n));
  g.computeBoundingSphere();
  g.boundingSphere.radius += 1;
  return g;
}
const shapes = new Map(); // 同じ顔ぶれは使い回す。近くの形は、初めて近づいた時に作る
function meshOf(t, lod) {
  if (t.mesh[lod]) return t.mesh[lod];
  const key = lod + JSON.stringify(t.m);
  if (!shapes.has(key)) shapes.set(key, compose(t.m, lod));
  const g = shapes.get(key).clone();
  t.g[lod] = new THREE.InstancedBufferAttribute(new Float32Array(1), 1);
  g.setAttribute('iG', t.g[lod]);
  const m = new THREE.InstancedMesh(g, mat, 1);
  m.name = t.name;
  m.customDepthMaterial = mat.userData.shadow;
  m.receiveShadow = true;
  m.matrixAutoUpdate = false;
  m.visible = false;
  scene.add(m);
  return (t.mesh[lod] = m);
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
const used = new Map(); // 道順 → 最後に使った時（続けて同じ家から出ないように）
// こちらのそば（150m以内）を通る道順を選び、見えていない所から歩かせる
function depart(t, eye, now) {
  const fx = -sin(eye.yaw),
    fz = -cos(eye.yaw);
  let best = null;
  for (const R of D.routes[t.trip]) {
    if (R.busy || now - (used.get(R) ?? -1e9) < 60000) continue;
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
  for (const [i, , x, z, yaw, female] of D.market) {
    const t = female ? '女' : '庶',
      k = robe(t, hash(x, z, 3)),
      o = { x, z, r: yaw, s: 0.94 + hash(x, z, 8) * 0.1, walk: [0, 0.02, hash(x, z, 10), 0.01], tint: [k.r, k.g, k.b, 1], away: true };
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

export async function load() {
  const [j, b] = await Promise.all([fetch('data/street.json').then((r) => r.json()), gunzip('street.bin.gz')]);
  D = j;
  A = new Float32Array(b.buffer);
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
  TROUPES.forEach((t, i) => Object.assign(t, { mesh: [], g: [], x: 0, z: 0, y: null, yaw: 0, go: i * 2.9, seen: false }, t.line && { x: t.line[0], z: t.line[1] + (t.line[2] - t.line[1]) * hash(i, 3) }));
  fillMarkets();
  openMarkets();
}
for (const k of ['hour', 'day']) bus.on(k, () => D && openMarkets());

const allowed = (t, h) => h >= t.hours[0] && h <= t.hours[1];
let tried = 0;
export function tick(now, dt, eye) {
  if (!D) return;
  const c = clock.now(),
    h = c.hour,
    walk = !!eye.walk;
  day = c.day;
  if (now - tried > 1000) {
    tried = now;
    const busy = { 荷車: 0, ほか: 0 },
      kind = (t) => (t.trip === '荷車' ? '荷車' : 'ほか');
    for (const t of TROUPES) if (t.R) busy[kind(t)]++;
    // だれから出るかは毎回変える（いつも同じ一行ばかりにならないように）
    const from = floor(Math.random() * TROUPES.length);
    for (let i = 0; walk && i < TROUPES.length; i++) {
      const t = TROUPES[(i + from) % TROUPES.length];
      if (!t.trip || t.R || !allowed(t, h) || busy[kind(t)] >= TRIPS[kind(t)]) continue;
      depart(t, eye, now);
      if (t.R) busy[kind(t)]++;
    }
  }
  for (const t of TROUPES) {
    let show = allowed(t, h);
    const step = t.v ? t.v * min(dt, 0.1) : 0;
    if (t.trip) {
      if (!t.R) show = false;
      else {
        t.s += step;
        const q = along(t.R, t.s),
          // 道の右側を通る。門を出入りする所では真ん中へ寄る（今の版と同じ）
          lane = (1.4 + (t.lane || 0)) * clamp(min(t.s - t.R.in[0], t.R.L - t.R.in[1] - t.s) / 4, 0, 1);
        t.lx = (t.lx ?? cos(q.yaw) * lane) + (cos(q.yaw) * lane - (t.lx ?? cos(q.yaw) * lane)) * min(1, dt * 2);
        t.lz = (t.lz ?? -sin(q.yaw) * lane) + (-sin(q.yaw) * lane - (t.lz ?? -sin(q.yaw) * lane)) * min(1, dt * 2);
        // 角では、向きも少しずつ変える
        const turn = Math.atan2(sin(q.yaw - (t.face ?? q.yaw)), cos(q.yaw - (t.face ?? q.yaw)));
        t.face = (t.face ?? q.yaw) + turn * min(1, dt * 2.5);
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
    t.go += step * 5.5;
    const d = hypot(t.x - eye.x, t.z - eye.z, eye.fly ? eye.up : 0),
      lod = show && d < FAR ? (walk && d < NEAR ? 0 : 1) : -1;
    t.seen = lod >= 0;
    t.d = d;
    for (const i of [0, 1]) if (t.mesh[i]) t.mesh[i].visible = lod === i;
    if (lod < 0) continue;
    const m = meshOf(t, lod),
      sx = sin(t.yaw) * 3.5,
      sz = cos(t.yaw) * 3.5,
      y = standY(t.x, t.z),
      tilt = t.v ? Math.atan2(standY(t.x - sx, t.z - sz) - standY(t.x + sx, t.z + sz), 7) : 0;
    // 橋の上がり口や段で、がくっと動かないようにならす
    t.y = t.y == null || abs(t.y - y) > 3 ? y : t.y + (y - t.y) * min(1, dt * 5);
    t.tilt = (t.tilt || 0) + (clamp(tilt, -0.25, 0.25) - (t.tilt || 0)) * min(1, dt * 4);
    m.visible = true;
    m.castShadow = d < SHADE;
    t.g[lod].array[0] = t.go;
    t.g[lod].needsUpdate = true;
    M4.compose(V.set(t.x, t.y, t.z), Q.setFromEuler(E3.set(t.tilt, t.yaw, 0, 'YXZ')), V2.setScalar(1));
    m.setMatrixAt(0, M4);
    m.instanceMatrix.needsUpdate = true;
    m.boundingSphere ||= new THREE.Sphere();
    m.boundingSphere.copy(m.geometry.boundingSphere).applyMatrix4(M4);
    if (t.biwa) floatNotes(t, now, d < 90);
  }
  const b = TROUPES.find((t) => t.biwa);
  if (!b.seen) floatNotes(b, now, false);
}
// 車輪の音（sound.js）と琵琶の曲（music.js）が使う、いまの位置
export const wheels = () => TROUPES.filter((t) => t.cart && t.seen && t.d < 60);
export const biwa = () => TROUPES.find((t) => t.biwa && t.seen);
export const info = () => ({ seen: TROUPES.filter((t) => t.seen).map((t) => [t.name, Math.round(t.x), Math.round(t.z), Math.round(t.d), +(t.y ?? 0).toFixed(2)]), open: markets.map((m) => m.open) });
