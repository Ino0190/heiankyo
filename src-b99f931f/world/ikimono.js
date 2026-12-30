import { THREE, sin, cos, PI, abs, max, floor, hypot, gunzip } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import { Y } from './terrain.js';
import { scene } from '../presentation/scatter.js';
import { standY } from '../people/body.js';
import { roads } from './land.js';
import { openAt } from './water.js';
/* 都の生き物：鳶・烏・燕が空を舞い、鷺が池に立ち、家々に鶏と雀と猫と犬がいる。形と居場所と動きは今の版のまま（data/ikimono.json.gz は tools/export_ikimono.mjs）
   昼だけ出る。猫と犬は雨の日は出ない（今の版と同じ）。足したこと：雀と地面の烏は、寄ると飛んで逃げ、しばらくして戻る。燕は冬にいない
   近い物だけを、使い回しの入れ物に詰めて描く */
const FLY = { kite: { vis: 1.6, flap: 0 }, crow: { vis: 1.5, flap: 9 }, swallow: { vis: 1.8, flap: 14 } },
  NEAR = { hen: 90, cat: 90, dog: 130, suzume: 60, sagi: 260, karasu: 220 },
  CAP = { cock: 24, hen: 60, white: 24, suzume: 60, cat: 40, dog: 20, lie: 20, karasu: 41, sagi: 17 },
  CATS = [0x1f1c1a, 0x8a6a45, 0xc98a4e, 0x8d8d8a, 0xe8e2d6],
  DOGS = [0xb5723a, 0xd9d0bf, 0x3a2e25, 0x8a6a4a];
let D = null,
  G = {}, // 形
  M = {}, // 入れ物
  fly = null,
  pick = [],
  solo = [],
  at = 0,
  anchor = null;
const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
const shape = ({ p, c }) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.computeVertexNormals();
  return g;
};
const inst = (g, n, shadow = true) => {
  const m = new THREE.InstancedMesh(g, mat, n);
  m.frustumCulled = false;
  m.castShadow = shadow;
  m.receiveShadow = true;
  m.count = 0;
  scene.add(m);
  return m;
};
// 道の犬と猫：小路のへりを歩く犬、道ばたに寝る犬、塀ぎわに座る猫（井内さん 2026-12-27「犬猫も見かけない」）
const STRAY = 4600;
function stray(h, roji) {
  const road = (x, z) => roads.data[(floor((z + 1280) / 2.5) * roads.w + floor((x + 2560) / 2.5)) * 4] > 200,
    out = [];
  // 路地と家のまわり（大人と童は people/life.js）
  roji.forEach(([x, z, ew, len], i) => {
    const u = i % 20;
    if (u % 10 < 8) return;
    const k = u === 8 ? 'dog' : u === 9 ? 'lie' : 'cat',
      C = k === 'cat' ? CATS : DOGS;
    out.push({ k, x, z, yaw: k === 'dog' ? (ew ? 0 : PI / 2) : h(i, 21, 5) * 6.28, ph: h(i, 23, 6) * 6.28, coat: new THREE.Color(C[floor(h(i, 25, 7) * C.length)]), half: k === 'dog' ? len / 2 : 0.7, long: k === 'dog' });
  });
  for (let i = 0; i < 300000 && out.length < STRAY; i++) {
    const x = (h(i, 3, 1) - 0.5) * 4500,
      z = 720 + h(i, 5, 2) * 3830;
    if (abs(x) < 48 || !road(x, z)) continue;
    const ns = [-16, -8, 8, 16].every((d) => road(x, z + d)),
      ew = [-16, -8, 8, 16].every((d) => road(x + d, z));
    if (ns === ew || openAt(x, z)) continue; // 辻は避ける
    const u = h(i, 7, 3),
      k = u < 0.42 ? 'cat' : u < 0.62 ? 'lie' : 'dog',
      half = k === 'dog' ? 5 + h(i, 9, 4) * 7 : 0.7,
      yaw = k === 'dog' ? (ns ? PI / 2 : 0) : h(i, 11, 5) * 6.28;
    if (k === 'dog' && [-1, -0.5, 0.5, 1].some((e) => openAt(x + cos(yaw) * half * e, z - sin(yaw) * half * e) || !road(x + cos(yaw) * half * e, z - sin(yaw) * half * e))) continue;
    const C = k === 'cat' ? CATS : DOGS;
    out.push({ k, x, z, yaw, ph: h(i, 13, 6) * 6.28, coat: new THREE.Color(C[floor(h(i, 15, 7) * C.length)]), half, long: k === 'dog' });
  }
  return out;
}
export async function load() {
  const d = JSON.parse(new TextDecoder().decode(await gunzip('ikimono.json.gz')));
  for (const k in d.geo) G[k] = shape(d.geo[k]);
  const h = (a, b, n = 0) => {
    const v = sin(a * 12.9898 + b * 78.233 + n * 37.719) * 43758.5453;
    return v - floor(v);
  };
  // 舞う道：輪の真ん中・半径・高さ・速さ・ずれ（今の版の数のまま。h() に渡すのも0.1m単位の値）
  fly = { kite: [], crow: [], swallow: [] };
  for (const [x, z, r, alt] of [[0, 2e4, 380, 620], [7100, 33e3, 320, 520], [4363, 43500, 300, 700], [-4363, 43500, 280, 560], [0, -1500, 420, 800], [20800, 27500, 360, 480]])
    fly.kite.push({ x: x / 10, z: z / 10, r: r / 10, rz: r / 10, alt: alt / 10, w: 0.13 * (h(x, z) > 0.5 ? 1 : -1), ph: h(z, x) * 6.28 });
  fly.kite.push({ me: true, r: 26, rz: 26, alt: 42, w: 0.15, ph: 0 });
  for (const [x, z, r, alt] of [[0, 16e3, 2600, 300], [7100, 33e3, 1600, 240], [0, 4e4, 2200, 340]])
    for (let i = 0; i < 6; i++) fly.crow.push({ x: x / 10, z: z / 10, r: (r + ((i % 3) - 1) * 40) / 10, rz: (r + ((i % 3) - 1) * 40) / 10, alt: (alt + (i % 2) * 25) / 10, w: 0.05, ph: i * 0.035 + h(x, i) * 0.02 });
  for (let i = 0; i < 2; i++) fly.crow.push({ me: true, r: 90 + i * 6, rz: 90 + i * 6, alt: 26 + i * 2, w: 0.08, ph: i * 0.05 });
  for (let i = 0; i < 4; i++) fly.swallow.push({ x: (h(i, 1) - 0.5) * 16, z: 1200 + h(i, 2) * 3000, r: 7, rz: 52, alt: 6 + h(i, 3) * 4, w: 0.5 + h(i, 4) * 0.2, ph: h(i, 5) * 6.28 });
  for (let i = 0; i < 2; i++) fly.swallow.push({ me: true, r: 26 + i * 6, rz: 26 + i * 6, alt: 7 + i * 1.5, w: 0.6 - i * 0.05, ph: i * 2.1 });
  for (const s in fly) M[s] = [inst(G[s], fly[s].length, false), inst(G[s + 'W'], fly[s].length, false), inst(G[s + 'W'], fly[s].length, false)];
  for (const k in CAP) M[k] = inst(G[k], CAP[k]);
  M.leg = inst(G.leg, CAP.dog * 4);
  // 市の雀（囲いの雀は、鶏と一緒に数える）
  d.birds = [];
  for (const cx of [7100, -7100]) for (let j = 0; j < 24; j++) d.birds.push([(cx + (h(cx, j, 14) - 0.5) * 1600) / 10, (33e3 + (h(33e3, j, 15) - 0.5) * 1600) / 10]);
  for (const p of d.pens) for (let j = 0; j < p[2]; j++) d.birds.push([p[0] + (h(p[0] * 10, j, 10) - 0.5) * 1.6, p[1] + (h(p[1] * 10, j, 11) - 0.5) * 1.2]);
  d.birds = d.birds.map(([x, z]) => ({ k: 'suzume', x, z, yaw: h(x, z, 12) * 6.28, ph: h(x, z, 13) * 6.28 }));
  d.hens = d.pens.flatMap((p) => p.slice(3).map(([k, x, z, yaw, ph]) => ({ k, x, z, yaw, ph })));
  d.beasts = d.town.map(([kind, mode, x, z, yaw, ph, coat, half]) => ({ k: kind === 'cat' ? 'cat' : mode === 'walk' ? 'dog' : 'lie', x, z, yaw, ph, coat: new THREE.Color(kind === 'cat' ? CATS[coat] : DOGS[coat]), half }));
  d.beasts.push(...stray(h, await (await fetch('data/roji.json')).json()));
  d.crows = d.karasu.map(([x, y, z, yaw], i) => ({ k: 'karasu', x, y, z, yaw, ph: i, ground: y - Y(x, z) < 1 }));
  d.egrets = d.sagi.map(([x, y, z, yaw]) => ({ k: 'sagi', x, y, z, yaw, ph: x }));
  // 名のある猫・街かどの犬と猫の親子
  solo = d.solo.map((q, i) => {
    const g = new THREE.Group(),
      m = new THREE.Mesh(shape(q.body), mat);
    m.castShadow = true;
    g.add(m);
    const legs = q.legs.map((l, j) => {
      const o = new THREE.Group(),
        [x, y, z] = l.at,
        e = new THREE.Mesh(shape(l), mat);
      e.position.set(-x, -y, -z);
      e.castShadow = true;
      o.position.set(x, y, z);
      o.add(e);
      g.add(o);
      return { o, ph: [0, 0.25, 0.5, 0.75][j % 4] };
    });
    g.scale.setScalar(q.s);
    g.visible = false;
    scene.add(g);
    return { ...q, g, legs, half: /^街かど/.test(q.name) ? 0.7 : 0.9, i };
  });
  D = d; // ぜんぶそろってから渡す。途中の一覧を tick() が読むと、足りない物で止まる（始まりの場面で空の上に止まった。井内さん 2026-12-28）
}
const MX = new THREE.Matrix4(),
  M2 = new THREE.Matrix4(),
  W = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  E = new THREE.Euler(0, 0, 0, 'YXZ'),
  P = new THREE.Vector3(),
  S = new THREE.Vector3();
const set = (m, i, x, y, z, ry, rx = 0, s = 1, sy = s, rz = 0) => (m.setMatrixAt(i, MX.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(s, sy, s))), MX);
function sky(t, eye) {
  anchor ??= { x: eye.x, z: eye.z };
  if (hypot(eye.x - anchor.x, eye.z - anchor.z) > 250) (anchor.x = eye.x), (anchor.z = eye.z);
  anchor.x += (eye.x - anchor.x) * 0.02;
  anchor.z += (eye.z - anchor.z) * 0.02;
  const winter = clock.now().season === 'winter';
  for (const s in fly) {
    const q = FLY[s],
      ms = M[s];
    if (s === 'swallow' && winter) {
      for (const m of ms) m.count = 0;
      continue;
    }
    fly[s].forEach((b, i) => {
      const cx = b.me ? anchor.x : b.x,
        cz = b.me ? anchor.z : b.z,
        a = t * b.w + b.ph;
      b.y = b.me ? (b.y ?? Y(cx, cz)) + (Y(cx, cz) - (b.y ?? Y(cx, cz))) * 0.02 : (b.y ?? Y(cx, cz)); // 地面の高さに、なめらかに付いてくる
      const flap = q.flap ? sin(t * q.flap + b.ph * 3) * (s === 'swallow' ? 0.6 * (sin(t * 1.3 + b.ph) > 0 ? 1 : 0.15) : 0.55) : sin(t * 0.7 + b.ph) * 0.04,
        B = set(ms[0], i, cx + cos(a) * b.r, b.y + b.alt + (s === 'swallow' ? sin(a * 3) * 0.6 : 0), cz + sin(a) * b.rz, Math.atan2(sin(a) * b.r * b.w, -cos(a) * b.rz * b.w), 0, q.vis, q.vis, (s === 'kite' ? -0.3 : -0.25) * Math.sign(b.w)).clone();
      for (const sg of [1, -1]) ms[sg > 0 ? 1 : 2].setMatrixAt(i, M2.multiplyMatrices(B, W.makeRotationZ(flap).premultiply(new THREE.Matrix4().makeScale(sg, 1, 1))));
    });
    for (const m of ms) (m.count = fly[s].length), (m.instanceMatrix.needsUpdate = true);
  }
}
// 近い順に、入れ物に入る分だけ選ぶ（800msおき）
function choose(eye, dry) {
  const d2 = (o) => (o.x - eye.x) ** 2 + (o.z - eye.z) ** 2,
    out = [];
  const take = (list, r) => {
    for (const o of list) if (d2(o) < r * r) out.push(o);
  };
  take(D.hens, NEAR.hen);
  take(D.birds, NEAR.suzume);
  take(D.crows, NEAR.karasu);
  take(D.egrets, NEAR.sagi);
  if (dry) for (const o of D.beasts) if (d2(o) < (o.k === 'cat' ? NEAR.cat : NEAR.dog) ** 2) out.push(o);
  out.sort((a, b) => d2(a) - d2(b));
  const n = {};
  pick = out.filter((o) => (n[o.k] = (n[o.k] || 0) + 1) <= CAP[o.k]);
  for (const o of pick) o.y ??= standY(o.x, o.z);
}
const flee = (o, t, eye, r) => {
  // 寄ると飛び立ち、20秒ほどで戻る。0＝地面、1＝空
  if (o.up == null && eye.walk && hypot(o.x - eye.x, o.z - eye.z) < r) {
    o.up = t;
    o.dir = Math.atan2(o.x - eye.x, o.z - eye.z) + (o.ph % 1) - 0.5;
    bus.emit('sfx', { k: 'habataki', x: o.x, z: o.z });
  }
  if (o.up == null) return 0;
  const s = t - o.up;
  if (s < 0 || s > 22) return (o.up = null), 0;
  return s < 2.4 ? s / 2.4 : s < 19 ? 1 : 1 - (s - 19) / 3;
};
export function tick(now, eye) {
  if (!D) return;
  const t = now / 1000,
    h = clock.now().hour,
    day = h >= 4.8 && h < 19.3 && !eye.room,
    dry = clock.on('rain') !== true && clock.on('snow') !== true,
    ground = day && !!eye.walk && (eye.up || 0) < 6; // !!＝three.js は、false でない物をみな描く
  for (const k in M) for (const m of [].concat(M[k])) m.visible = day && (k in FLY || ground);
  for (const q of solo) q.g.visible = ground && dry && hypot(q.x - eye.x, q.z - eye.z) < 90;
  if (!day) return;
  sky(t, eye);
  if (!ground) return;
  if (now > at) (at = now + 800), choose(eye, dry);
  const n = {};
  for (const o of pick) {
    const m = M[o.k],
      i = (n[o.k] = (n[o.k] ?? -1) + 1);
    if (o.k === 'suzume' || (o.k === 'karasu' && o.ground)) {
      const u = flee(o, t, eye, o.k === 'suzume' ? 3.2 : 4.5);
      if (u >= 1) {
        n[o.k]--;
        continue;
      }
      const wx = o.k === 'suzume' ? sin(t * 0.4 + o.ph) * 0.3 : 0,
        wz = o.k === 'suzume' ? cos(t * 0.35 + o.ph) * 0.3 : 0,
        hop = o.k === 'suzume' ? max(0, sin(t * 5 + o.ph) - 0.7) * 0.4 : 0,
        far = u * 16;
      set(m, i, o.x + wx + (u ? sin(o.dir) * far : 0), o.y + hop + u * (2.5 + u * 7) + (u ? sin(t * 26 + o.ph) * 0.05 : 0), o.z + wz + (u ? cos(o.dir) * far : 0), u ? o.dir + PI : o.yaw + (o.k === 'suzume' ? floor(t * 0.6 + o.ph) * 1.3 : sin(t * 0.3 + o.ph) * 0.4), u ? 0.35 : 0);
    } else if (o.k === 'karasu' || o.k === 'sagi') set(m, i, o.x, o.y, o.z, o.yaw + sin(t * 0.21 + o.ph) * (o.k === 'sagi' ? 0.25 : 0.4));
    else if (o.k === 'cat') {
      set(m, i, o.x, o.y, o.z, o.yaw + PI + sin(t * 0.25 + o.ph) * 0.35 + (o.ph - 3.14) * 0.15, 0, 1.4, 1.4 * (1 + sin(t * 1.3 + o.ph) * 0.03));
      m.setColorAt(i, o.coat);
    } else if (o.k === 'lie') {
      set(m, i, o.x, o.y, o.z, o.yaw + PI + (o.ph - 3.14) * 0.2, 0, 1.15, 1.15 * (1 + sin(t * 0.9 + o.ph) * 0.025));
      m.setColorAt(i, o.coat);
    } else if (o.k === 'dog') {
      const q = (t / (o.half / 0.15) + o.ph / 6.283) % 1,
        u = q < 0.5 ? q * 2 : 2 - q * 2,
        sg = q < 0.5 ? 1 : -1,
        off = (u * 2 - 1) * o.half,
        x = o.x + cos(o.yaw) * off,
        z = o.z - sin(o.yaw) * off,
        e = Math.min(q % 0.5, 0.5 - (q % 0.5)) / (o.long ? 0.018 : 0.1), // 端では、なめらかに向きを替える
        near0 = q % 0.5 < 0.25,
        turn = e < 1 ? (near0 ? -1 : 1) * (PI / 2) * (1 - e) : 0,
        B = set(m, i, x, (o.long ? standY(x, z) : o.y) + abs(sin(t * 7 + o.ph)) * 0.025, z, Math.atan2(-sg * cos(o.yaw), sg * sin(o.yaw)) + turn, 0, 1.15).clone();
      m.setColorAt(i, o.coat);
      [[-0.05, -0.15, 0], [0.05, -0.15, 0.5], [-0.05, 0.19, 0.5], [0.05, 0.19, 0]].forEach(([lx, lz, ph], k) => {
        M2.compose(P.set(lx, 0.32, lz), Q.setFromEuler(E.set(sin(t * 7 + o.ph + ph * 6.283) * 0.55, 0, 0)), S.set(1, 1, 1));
        M.leg.setMatrixAt(i * 4 + k, M2.premultiply(B));
        M.leg.setColorAt(i * 4 + k, o.coat);
      });
    } else {
      const c = max(0, sin(t * 1.7 + o.ph)),
        near = hypot(o.x - eye.x, o.z - eye.z) < 2.2;
      set(m, i, o.x, o.y + (near ? abs(sin(t * 9 + o.ph)) * 0.05 : 0), o.z, near ? Math.atan2(eye.x - o.x, eye.z - o.z) + sin(t * 6 + o.ph) * 0.3 : o.yaw + sin(t * 0.2 + o.ph) * 0.6, c > 0.85 && !near ? -(c - 0.85) * 3.2 : 0);
    }
  }
  for (const k in CAP) {
    const m = M[k];
    m.count = (n[k] ?? -1) + 1;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
  M.leg.count = M.dog.count * 4;
  M.leg.instanceMatrix.needsUpdate = true;
  if (M.leg.instanceColor) M.leg.instanceColor.needsUpdate = true;
  for (const c of solo) {
    if (!c.g.visible) continue;
    if (!c.legs.length) {
      c.g.position.set(c.x, (c.y ??= standY(c.x, c.z)), c.z);
      c.g.rotation.y = c.yaw + sin(t * 0.3 + c.i) * 0.12;
      continue;
    }
    const q = ((t * 0.3) / (c.half * 4) + c.i * 0.31) % 1,
      x = c.x + ((q < 0.5 ? q * 2 : 2 - q * 2) * 2 - 1) * c.half;
    c.g.position.set(x, standY(x, c.z) + abs(sin(t * 5 + c.i)) * 0.012, c.z);
    c.g.rotation.y = q < 0.5 ? -PI / 2 : PI / 2;
    for (const l of c.legs) l.o.rotation.x = sin(t * 5 + l.ph * 6.283) * 0.45;
  }
}
export const info = () => ({ pick: pick.reduce((s, o) => ((s[o.k] = (s[o.k] || 0) + 1), s), {}), all: D && { hens: D.hens.length, birds: D.birds.length, beasts: D.beasts.length } });
export const find = (k, x, z) => [...D.hens, ...D.birds, ...D.beasts, ...D.crows, ...D.egrets].filter((o) => o.k === k).sort((a, b) => hypot(a.x - x, a.z - z) - hypot(b.x - x, b.z - z)).slice(0, 3).map((o) => [o.x, o.z, o.yaw]);
