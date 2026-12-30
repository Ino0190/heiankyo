import { THREE, sin, abs, min, hypot, PI, hash } from '../core/core.js';
import { scene } from '../presentation/scatter.js';
import { U } from '../environment/air.js';
import { standY, pieces, remake } from '../people/body.js';
import * as street from '../people/street.js';
/* 馬寮の馬：左馬寮・右馬寮の厩につながれた88頭と、馬場を駆けて飼い葉桶へ寄る6頭（今の版の「馬寮の厩の馬」と meryoRun）
   場所・道のり・毛の色は data/uma.json（tools/export_shirushi.mjs）。形は街路の馬（street.json の 馬0〜2）の脚と毛の色に、胴・首・たてがみ・尾を付けた物
   首は胴と別の InstancedMesh なので、草をはむ・首を振るしぐさができる。遠くは粗い形にする */
const NEAR = 45, // ここまで近い馬は、細かい形
  FAR = 700, // ここまで描く
  NECK = [1.2, 0.56]; // 首の付け根（高さ・前）
let D = null,
  list = [],
  T = 0;
const pools = new Map();
export async function load() {
  D = await (await fetch('data/uma.json')).json();
  list = D.tsunagi.map(([x, z, r, c], i) => ({ x, z, yaw: r + PI, tint: new THREE.Color(...c), coat: 0, seed: hash(x, z, 5), i, down: 0, step: 0 }));
  for (const b of D.baba)
    b.horses.forEach((h, i) => {
      let t = 0;
      for (const q of h.plan) {
        if (q.pts) {
          q.len = q.pts.reduce((s, p, k) => (k ? s + (p.l = hypot(p[0] - q.pts[k - 1][0], p[1] - q.pts[k - 1][1])) : 0), 0);
          q.dur = q.len / q.speed;
        }
        q.t0 = t;
        t += q.dur;
      }
      list.push({ x: b.x, z: b.z, home: b, yaw: null, tint: new THREE.Color(1, 1, 1), coat: (i + (b.z > 400 ? 1 : 0)) % 3, seed: h.phase, plan: h.plan, T: t, down: 0, step: 0, late: h.phase * t });
    });
  // 形は、ここで少しずつ作っておく（近づいた時に作ると、そのコマだけ動きが止まる）
  for (const coat of [0, 1, 2]) for (const lod of [1, 0]) await new Promise((ok) => setTimeout(ok, 60)), pool(coat, lod);
}
// 毛の色と細かさごとの形 { body: 歩く脚, still: 立つ脚, neck }
// 今の版の馬は、玉と棒を寄せた形。脚と毛の色はそのまま使い、胴・首・頭・たてがみ・尾は、ここでなめらかに作り直す
const leg = (o) => abs(o.x) > 0.1 && o.y1 < 1.4;
// 輪をつないだ管。rows＝[[高さ, 前後, 左右の半径, 上下の半径]…]
function tube(rows, seg) {
  const pos = [],
    idx = [];
  rows.forEach(([y, z, rx, rn], i) => {
    const a = rows[Math.max(0, i - 1)],
      b = rows[min(rows.length - 1, i + 1)],
      l = hypot(b[0] - a[0], b[1] - a[1]) || 1,
      ny = (b[1] - a[1]) / l,
      nz = -(b[0] - a[0]) / l;
    for (let k = 0; k <= seg; k++) {
      const t = (k / seg) * 2 * PI,
        n = Math.cos(t) * rn;
      pos.push(sin(t) * rx, y + ny * n, z + nz * n);
      if (i && k) {
        const p = i * (seg + 1) + k,
          q = p - seg - 1;
        idx.push(q - 1, p, q, q - 1, p - 1, p);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const TORSO = [[1.13, -0.86, 0.02, 0.02], [1.13, -0.83, 0.13, 0.13], [1.12, -0.74, 0.225, 0.235], [1.1, -0.58, 0.285, 0.31], [1.07, -0.35, 0.285, 0.315], [1.03, -0.1, 0.3, 0.315], [1.02, 0.15, 0.3, 0.325], [1.05, 0.38, 0.275, 0.335], [1.08, 0.56, 0.23, 0.29], [1.08, 0.69, 0.15, 0.19], [1.08, 0.75, 0.02, 0.03]],
  CREST = [[1.0, 0.4, 0.16, 0.25], [1.17, 0.54, 0.145, 0.225], [1.34, 0.66, 0.12, 0.185], [1.49, 0.77, 0.102, 0.152], [1.6, 0.87, 0.098, 0.135]],
  HEAD = [[1.66, 0.96, 0.1, 0.13], [1.65, 1.05, 0.108, 0.135], [1.58, 1.14, 0.105, 0.128], [1.49, 1.21, 0.085, 0.105], [1.4, 1.27, 0.068, 0.082], [1.33, 1.315, 0.064, 0.074], [1.29, 1.345, 0.05, 0.055], [1.275, 1.355, 0.01, 0.01]],
  TAIL = [[1.24, -0.76, 0.03, 0.03], [1.21, -0.88, 0.05, 0.045], [1.06, -0.97, 0.062, 0.055], [0.85, -1.01, 0.07, 0.06], [0.62, -1.02, 0.062, 0.05], [0.44, -1.0, 0.03, 0.025], [0.38, -0.99, 0.003, 0.003]];
function mane(n) {
  const g = new THREE.PlaneGeometry(1, 1, n, 3),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = (p.getX(i) + 0.5) * 4.35, // CREST の上を行く
      u = 0.5 - p.getY(i), // 0＝たてがみの付け根 1＝垂れた先
      k = min(3, Math.floor(t)),
      f = t - k,
      [y, z, rx, rn] = CREST[k].map((v, j) => v + (CREST[k + 1][j] - v) * f),
      a = u * (0.95 + 0.22 * sin(t * 11) + 0.12 * sin(t * 23)); // 先はふぞろい
    p.setXYZ(i, sin(a) * (rx + 0.016), y + 0.62 * Math.cos(a) * (rn + 0.02) + 0.03 * (1 - u), z - 0.78 * Math.cos(a) * (rn + 0.02));
  }
  g.computeVertexNormals();
  return g;
}
function horse(coat, lod, still) {
  const g = street.shapeOf('馬' + coat, lod, still),
    big = pieces(g).list.filter(leg).sort((a, b) => b.y1 - a.y1)[0],
    hair = new THREE.Color(...big.rgb),
    dark = new THREE.Color(0x17110e),
    s = lod ? 7 : 18,
    ball = (x, y, z, r) => new THREE.SphereGeometry(r, 8, 6).translate(x, y, z),
    ear = (x) => new THREE.ConeGeometry(0.034, 0.13, 6).scale(1, 1, 0.55).rotateX(-0.15).rotateZ(-x * 3).translate(x, 1.83, 0.95);
  return {
    body: remake(g, leg, [[tube(TORSO, s), hair], [tube(TAIL, lod ? 5 : 10), dark]]),
    neck: remake(g, () => false, [[tube([...CREST, ...HEAD], s), hair], [ear(0.055), hair], [ear(-0.055), hair], [mane(lod ? 6 : 26), dark], ...(lod ? [] : [[ball(0.098, 1.6, 1.12, 0.018), dark], [ball(-0.098, 1.6, 1.12, 0.018), dark], [ball(0.03, 1.33, 1.375, 0.012), dark], [ball(-0.03, 1.33, 1.375, 0.012), dark]])]),
  };
}
function pool(coat, lod) {
  const key = coat + '_' + lod;
  if (pools.has(key)) return pools.get(key);
  const make = (g) => {
      const n = coat ? 4 : 100;
      g.setAttribute('iG', new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
      const m = new THREE.InstancedMesh(g, street.cloth, n);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
      Object.assign(m, { customDepthMaterial: street.cloth.userData.shadow, castShadow: !lod, receiveShadow: true, frustumCulled: false, matrixAutoUpdate: false, count: 0 });
      scene.add(m);
      return m;
    },
    stand = horse(coat, lod, true);
  const p = { walk: make(horse(coat, lod, false).body), still: make(stand.body), neck: make(stand.neck) };
  pools.set(key, p);
  return p;
}
const wrap = (a) => Math.atan2(sin(a), Math.cos(a)),
  M = new THREE.Matrix4(),
  N = new THREE.Matrix4(),
  R = new THREE.Matrix4();
function run(o, dt) {
  const t = (((T + o.late) % o.T) + o.T) % o.T,
    q = o.plan.find((p) => t < p.t0 + p.dur) || o.plan[o.plan.length - 1],
    u = t - q.t0;
  let yaw = q.yaw + PI,
    down = q.pose === 'eat' ? 1.2 + sin(T * 2.2 + o.seed * 7) * 0.07 : sin(T * 0.4 + o.seed * 5) * 0.06;
  o.v = 0;
  o.hop = 0;
  if (q.pts) {
    let d = min(q.len, u * q.speed),
      k = 1;
    while (k < q.pts.length - 1 && d > q.pts[k].l) d -= q.pts[k++].l;
    const a = q.pts[k - 1],
      b = q.pts[k],
      f = b.l ? min(1, d / b.l) : 0,
      fast = q.gait === 'run';
    o.x = a[0] + (b[0] - a[0]) * f;
    o.z = a[1] + (b[1] - a[1]) * f;
    yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
    o.v = q.speed;
    o.step += (dt * q.speed * 2 * PI) / (fast ? 3 : 1.6);
    if (fast) o.hop = abs(sin(o.step)) * 0.14;
    down = fast ? 0.15 - sin(o.step) * 0.08 : 0.1;
  } else [o.x, o.z] = q.at;
  o.yaw = o.yaw == null ? yaw : o.yaw + wrap(yaw - o.yaw) * min(1, dt * (q.gait === 'run' ? 8 : 4));
  o.down += (down - o.down) * min(1, dt * 3);
}
// つながれた馬：ときどき首を下げて飼い葉をはみ、また上げる
function rest(o, dt) {
  const k = (T / (14 + o.seed * 12) + o.seed * 7) % 1,
    down = k < 0.45 ? 1.05 + sin(T * 2.2 + o.seed * 30) * 0.06 : sin(T * 0.4 + o.seed * 30) * 0.07;
  o.down += (down - o.down) * min(1, dt * 1.6);
}
export function tick(dt, eye) {
  if (!D || !street.all().length) return;
  const show = !eye.room && list.some((o) => hypot(o.x - eye.x, o.z - eye.z) < FAR);
  for (const p of pools.values()) for (const k in p) p[k].count = 0;
  T = U.uT.value;
  if (show)
    for (const o of list) {
      const far = hypot(o.x - eye.x, o.z - eye.z);
      if (far > FAR) continue;
      if (o.plan) run(o, dt);
      else if (far < NEAR * 2) rest(o, dt);
      const p = pool(o.coat, hypot(o.x - eye.x, o.z - eye.z) < NEAR && (eye.up || 0) < 25 ? 0 : 1),
        b = o.v ? p.walk : p.still,
        put = (m, mat) => {
          const i = m.count++;
          m.setMatrixAt(i, mat);
          m.setColorAt(i, o.tint);
          m.geometry.attributes.iG.setX(i, o.step);
        };
      M.makeRotationY(o.yaw).setPosition(o.x, (o.plan ? standY(o.x, o.z) + o.hop : (o.y ??= standY(o.x, o.z))), o.z);
      put(b, M);
      N.makeTranslation(0, NECK[0], NECK[1]).multiply(R.makeRotationX(o.down)).multiply(R.makeTranslation(0, -NECK[0], -NECK[1]));
      put(p.neck, N.premultiply(M));
    }
  for (const p of pools.values())
    for (const k in p) {
      const m = p[k];
      m.visible = m.count > 0;
      if (m.visible) m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = m.geometry.attributes.iG.needsUpdate = true;
    }
}
export const info = () => ({ all: list.length, shown: [...pools].map(([k, p]) => [k, p.walk.count, p.still.count]), run: list.filter((o) => o.plan).map((o) => [+o.x.toFixed(1), +o.z.toFixed(1), o.v || 0, +o.down.toFixed(2)]) });
export const at = () => list;
