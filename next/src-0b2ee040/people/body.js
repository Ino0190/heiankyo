import { THREE, sin, cos, PI, hypot, col } from '../core/core.js';
import { PERSON } from '../core/ledger.js';
import * as bus from '../core/bus.js';
import { U } from '../environment/air.js';
import { Y } from '../world/terrain.js';
import { floorAt } from '../world/solid.js';
import { person, personNear, personKinds } from './people.js';
import { MAT } from '../presentation/materials.js';
import { M, PEOPLE } from '../presentation/models.js';
import { withVeil } from './tareginu.js';
import { scene } from '../presentation/scatter.js';
import { walkAt } from './day.js';
/* 人の体：どの人も、ここで決めた同じやり方で描く。
   名前の無い通行人（life.js）・名前のある人（cast.js）・置き物の場面の人（figure.js）は、行き先と動きの決め方だけが違う。
   官人・庶民・女の見分け方、衣の色、距離ごとの形、立つ高さ、描くための形の準備は、ここにしか書かない */

// 衣の色（種類ごと）。robe(種類, f) の f は 0〜1 の乱数
export const ROBES = {
  僧: [4011053, 5588792, 4866104, 0x4a4038, 0x5b4a30], // 墨染めと香染め
  官: [0x5b2a55, 0x8f2f2a, 0x2f5a44, 0x24405f, 0x28242a],
  庶: [0x7a3b3a, 0x3f5574, 0x6b6a45, 0x8c6a45, 0x4d4a55, 0x9a8f7c, 0x5a6d58, 0xa5603f],
  女: [0xb5566a, 0xd59a5a, 0x7f5a8c, 0x5f8a7a, 0xc9b48a, 0xa84a3c],
};
export const robe = (type, f) => col(ROBES[type][Math.floor(f * ROBES[type].length) % ROBES[type].length]);
// 呼び名・役目の言葉から、官人・庶民・女のどれの姿にするか
export const kindOf = (text = '') => (/女|刀自|媼|尼|姫|娘|妻/.test(text) ? '女' : /官|衛士|史生|門番|検非違使|看督|舎人|兵|侍/.test(text) ? '官' : '庶');
// 人が立つ高さ（地面＋その場所の床）
export const standY = (x, z) => Y(x, z) + floorAt(x, z);
// 種類ごとの、近くで見る姿の数（今の版の群衆の姿。variant はこの数で割った余り）
export const variants = personKinds;
// 距離ごとの形。近く（PERSON.near）は今の版の姿、その先は新しい土台の簡単な形
const personMats = (g) => g.userData?.tareginu ? MAT.市女笠 : MAT.人;
let middleVeil;
export function levels(type, variant = 0) {
  const near = rainwear(type, personNear(type, variant));
  const mid = type === '女'
    ? (middleVeil ??= withVeil(person(type).geo(), { x: .52, y: 1.50, z: .52 }, true))
    : rainwear(type, person(type), true);
  return [[near, PERSON.near, personMats(near)], [mid, PERSON.mid, personMats(mid)], [person(type, true), PERSON.far]];
}
export const nearShape = (type, variant = 0) => {
  if (type === '僧') return monkShape();
  const s = personNear(type, variant);
  return s.geo ? s.geo() : s.clone();
};
// 童の形：烏帽子を外し、左右に みずら を結う（耳の横で束ねた髪）
export function childShape() {
  const g = nearShape('庶', 0),
    a = g.attributes,
    keep = [],
    n = a.position.count;
  for (let i = 0; i < n; i += 3) {
    const hat = a.aM.getX(i) === 0 && a.color.getX(i) < 0.015 && [0, 1, 2].some((k) => a.position.getY(i + k) > 1.42);
    if (!hat) keep.push(i, i + 1, i + 2);
  }
  const add = [];
  for (const s of [-1, 1]) {
    const h = new THREE.SphereGeometry(0.062, 12, 9).toNonIndexed().scale(0.8, 1.25, 0.95).translate(s * 0.205, 1.31, -0.01),
      t = new THREE.CylinderGeometry(0.036, 0.036, 0.022, 10).toNonIndexed().rotateZ(PI / 2).translate(s * 0.182, 1.38, -0.01);
    add.push([h, [0.022, 0.013, 0.01]], [t, [0.62, 0.1, 0.07]]);
  }
  const out = new THREE.BufferGeometry();
  for (const k in a) {
    const z = a[k].itemSize,
      v = [];
    for (const i of keep) for (let c = 0; c < z; c++) v.push(a[k].array[i * z + c]);
    for (const [q, rgb] of add)
      for (let i = 0; i < q.attributes.position.count; i++)
        if (k === 'color') v.push(...rgb);
        else if (q.attributes[k]) for (let c = 0; c < z; c++) v.push(q.attributes[k].array[i * z + c]);
        else for (let c = 0; c < z; c++) v.push(0);
    out.setAttribute(k, new THREE.BufferAttribute(new Float32Array(v), z));
  }
  return out;
}
// 重ねた衣の裾（下の衣ほど長くのぞく）と、腰から後ろへ引く裳。top は個体の色で染める
function kasane(mid, light) {
  const skirt = (y1, y0, r) => new THREE.CylinderGeometry(0.27 - r, 0.27 + (0.95 - y0) * 0.21 - r, y1 - y0, 26, 1, true).translate(0, (y0 + y1) / 2, 0),
    n = 14,
    m = 18,
    g = new THREE.PlaneGeometry(1, 1, n, m),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) * 2,
      t = 0.5 - p.getY(i),
      a = Math.min(1, t / 0.45), // 腰から裾まで
      b = Math.max(0, (t - 0.45) / 0.55), // 床を引く所
      y = 0.93 - 0.85 * a * (0.55 + 0.45 * a) - 0.03 * Math.min(1, b * 3),
      R = 0.295 + (0.95 - y) * 0.21,
      x = u * (0.15 + 0.17 * a + 0.2 * b);
    p.setXYZ(i, x, y + 0.01 * sin(u * 17) * (0.3 + 0.7 * t), -Math.sqrt(Math.max(0.01, R * R - x * x)) - 1.05 * b - 0.012 * (1 + sin(u * 17)));
  }
  g.computeVertexNormals();
  return [[skirt(0.95, 0.2, 0), null], [skirt(0.4, 0.11, 0.014), mid], [skirt(0.3, 0.02, 0.028), light], [g, light]];
}
// 形を「つながった面のかたまり」に分ける。of[頂点]＝かたまりの番号、list＝{ n 頂点の数, y0, y1 高さ, r いちばん外, x 左右の平均, z 前後の平均, rgb }
export function pieces(g) {
  const { position: p, color: c } = g.attributes,
    n = p.count,
    up = new Map(),
    root = (k) => {
      while (up.get(k) !== k) up.set(k, (k = up.get(up.get(k))));
      return k;
    },
    keys = Array.from({ length: n }, (_, i) => Math.round(p.getX(i) * 500) + ',' + Math.round(p.getY(i) * 500) + ',' + Math.round(p.getZ(i) * 500));
  for (const k of keys) up.has(k) || up.set(k, k);
  for (let i = 0; i < n; i += 3) for (const k of [1, 2]) up.set(root(keys[i + k]), root(keys[i]));
  const list = [],
    no = new Map(),
    of = keys.map((k, i) => {
      const r = root(k);
      if (!no.has(r)) no.set(r, list.push({ n: 0, y0: 99, y1: -99, r: 0, x: 0, z: 0, rgb: [c.getX(i), c.getY(i), c.getZ(i)] }) - 1);
      const o = list[no.get(r)],
        y = p.getY(i);
      o.n++;
      o.y0 = Math.min(o.y0, y);
      o.y1 = Math.max(o.y1, y);
      o.r = Math.max(o.r, hypot(p.getX(i), p.getZ(i)));
      o.x += p.getX(i);
      o.z += p.getZ(i);
      return no.get(r);
    });
  for (const o of list) (o.x /= o.n), (o.z /= o.n);
  return { of, list };
}
// 選んだかたまりだけを残し、wear＝[[形, 色（null なら個体の色で染める）, 材の番号]] を着せた形を作る
export function remake(g, keepIf, wear = []) {
  const a = g.attributes,
    { of, list } = pieces(g),
    ok = list.map(keepIf),
    keep = of.flatMap((k, i) => (ok[k] ? [i] : [])),
    dye = keep.length && wear.length ? keep.find((i) => a.aM.getX(i) >= 30 && a.aM.getX(i) < 32) : 0; // 着物の面と同じ染め方
  const out = new THREE.BufferGeometry();
  for (const k in a) {
    const z = a[k].itemSize,
      v = [];
    for (const i of keep) for (let c = 0; c < z; c++) v.push(a[k].array[i * z + c]);
    for (const [w, rgb, mark = 0] of wear) {
      const q = w.index ? w.toNonIndexed() : w,
        c = rgb && new THREE.Color(rgb);
      for (let i = 0; i < q.attributes.position.count; i++) {
        if (k === 'color') v.push(...(c ? [c.r, c.g, c.b] : [a.color.getX(dye), a.color.getY(dye), a.color.getZ(dye)]));
        else if (k === 'aM') v.push(c ? mark : a.aM.getX(dye));
        else if (q.attributes[k]) for (let e = 0; e < z; e++) v.push(q.attributes[k].array[i * z + e]);
        else for (let e = 0; e < z; e++) v.push(0);
      }
    }
    out.setAttribute(k, new THREE.BufferAttribute(new Float32Array(v), z));
  }
  return out;
}
// 雨の日に道を行く庶民の、菅笠と蓑（今の版の割合：笠は7割、笠の人の半分が蓑）。形は初めから持たせておき、降っている間だけ materials.js の「人」が見せる（材 35＝笠 36＝蓑）
const ame = {};
function rainwear(type, src, rough) {
  if (type !== '庶') return src;
  if (!ame[!!rough]) {
    const tier = (y1, y0, r1, r0) => {
        // 藁を重ねた段。裾は不ぞろいに切れる
        const g = new THREE.CylinderGeometry(r1, r0, y1 - y0, rough ? 9 : 40, rough ? 1 : 3, true).translate(0, (y0 + y1) / 2, 0),
          p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const a = Math.round((Math.atan2(p.getX(i), p.getZ(i)) / PI) * 20),
            t = (y1 - p.getY(i)) / (y1 - y0),
            j = sin(a * 12.7) * 0.5 + sin(a * 5.3) * 0.5,
            k = 1 + 0.035 * (a % 2) * t + 0.03 * j * t;
          p.setXYZ(i, p.getX(i) * k, p.getY(i) - 0.07 * t * t * (0.5 + 0.5 * j), p.getZ(i) * k);
        }
        g.computeVertexNormals();
        return g;
      },
      kasa = new THREE.CylinderGeometry(0.03, 0.4, 0.27, rough ? 9 : 30, 1, true).translate(0, 1.66, 0);
    ame[!!rough] = [[kasa, 0xc2a566, 35], [tier(0.98, 0.48, 0.34, 0.46), 0x7d6a40, 36], [tier(1.24, 0.78, 0.2, 0.42), 0x8c7a4c, 36]];
  }
  const g = remake(src.geo ? src.geo() : src, () => true, ame[!!rough]);
  g.computeBoundingSphere();
  return g;
}
// 後宮の女官の形：外を歩く時の笠を外し、重ねた衣と裳を着せる
export const courtShape = (mid, light) => remake(M.person1 || person('女').geo(), (o) => !(o.r > 0.34 && o.y0 > 1.3), kasane(mid, light));
// 僧の形：烏帽子と髪を外して頭を剃り、左の肩から右の脇へ袈裟を掛ける
function monkShape() {
  const kesa = new THREE.PlaneGeometry(1, 1, 40, 4),
    p = kesa.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = -p.getX(i) * PI * 2,
      y = 0.93 + 0.2 * sin(a) - p.getY(i) * 0.27, // 左の肩（+x）が高い
      r = (y > 1.2 ? 0.215 - (y - 1.2) * 0.55 : 0.215 + (1.2 - y) * 0.125) + 0.018 + 0.006 * cos(a * 9);
    p.setXYZ(i, sin(a) * r, y, cos(a) * r);
  }
  kesa.computeVertexNormals();
  const scalp = new THREE.SphereGeometry(0.186, 22, 9, 0, PI * 2, 0, 1.12).translate(0, 1.322, -0.004);
  return remake(PEOPLE.庶?.length ? personNear('庶', 0).clone() : person('僧').geo(), (o) => !(o.y0 > 1.38 && o.n < 200) && !(o.n > 800 && o.rgb[0] < 0.1), PEOPLE.庶?.length ? [[scalp, 0x9a7f6b], [kesa, 0xb08a48]] : []);
}
export const farShape = (type) => person(type, true).geo();
// 描くための形の入れ物。歩き方 iW（速さ・道のり・ずらし・横幅）と色 iC（rgb・どう動くか）と坂 iW2 を、1人ずつ持つ
// iC.a：1=道を往復する人 2=牛車 3=置いた場所のまま、足だけ動く人（名前のある人・場面の人） 4=置いた場所で片足を振り上げる人（蹴鞠）
export function bodies(geo, n) {
  for (const [name, size] of [
    ['iW', 4],
    ['iC', 4],
    ['iW2', 1],
  ])
    geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(n * size), size));
  const m = new THREE.InstancedMesh(geo, personMats(geo), n);
  m.customDepthMaterial = MAT.人.userData.shadow;
  m.castShadow = m.receiveShadow = true;
  m.matrixAutoUpdate = false;
  scene.add(m);
  return m;
}

// ── よける・引き止める ──。形を動かすのは materials.js の「人」の頂点シェーダー。ここは同じ式で、吹き出しや話す相手さがしに使う位置を出す（片方を直したら、もう片方も直す）
const ease = (a, b, x) => ((x = Math.min(1, Math.max(0, (x - a) / (b - a)))), x * x * (3 - 2 * x));
// 歩く人 q＝{x,z,yaw} が、行く手にいるこちらをよけた位置にする（q を書き換えて返す）
// own＝牛車のお供（車に道を譲らず、土蜘蛛が来ても車のそばを離れない）
export function aside(q, own) {
  if (!own) yieldTo(q);
  const E = U.uEye.value,
    f = [sin(q.yaw), cos(q.yaw)],
    dx = q.x - E.x,
    dz = q.z - E.z,
    e = dx * f[1] - dz * f[0];
  const K = own ? 0 : U.uKumo.value; // 土蜘蛛からは、遠くから大きくよける
  if (dx * dx + dz * dz >= (K ? 400 : 25)) return q;
  const k = Math.max(0, (K ? 3.4 : 1.05) - Math.abs(e)) * (1 - ease(K ? 3 : 1.2, K ? 16 : 4, Math.abs(dx * f[0] + dz * f[1]))) * (e < 0 ? -1 : 1);
  q.x += f[1] * k;
  q.z -= f[0] * k;
  return q;
}
function yieldTo(q) {
  const fx = sin(q.yaw),
    fz = cos(q.yaw);
  let mx = 0,
    mz = 0;
  for (const c of U.uCar.value) {
    const ex = q.x - c.x,
      ez = q.z - c.y;
    if (ex * ex + ez * ez > 200) continue;
    const al = ex * c.z + ez * c.w,
      la = ex * c.w - ez * c.z,
      k = Math.max(0, 2.7 - Math.abs(la)) * (1 - ease(6, 11, al)) * ease(-8, -4, al) * ease(0.7, 0.92, Math.abs(fx * c.z + fz * c.w)) * (la < 0 ? -1 : 1);
    mx += c.w * k;
    mz -= c.z * k;
  }
  q.x += mx;
  q.z += mz;
}
// 百鬼夜行の間、家に隠れているか
export const cowers = (x, z) => U.uYako.value.w > 0.5 && hypot(x - U.uYako.value.x, z - U.uYako.value.y) < U.uYako.value.z;
// 雨で家に入った通行人か。away は、閉まっている市の人（street.js）（walk[2] は1人ずつの乱数）
export const indoors = (o) => o.away || o.lent || (o.walk[2] * 7.31) % 1 > 1 - 0.6 * U.uRain.value;
// 話している相手（通行人・場面の人・物語の人）を止めて、こちらへ向ける。1人だけ。知らせ talk.start の body＝{ x, z }（形を置いた場所）と pos＝いまの位置
const stop = U.uStop.value;
let held = false,
  since = 0;
const isHeld = (o) => Math.abs(o.x - stop.x) < 0.01 && Math.abs(o.z - stop.y) < 0.01;
export const haltOf = (i) => U.uHalt.value[i >> 2].getComponent(i & 3); // 牛車 i が止まっていた秒
export const clockOf = (o) => U.uT.value - (isHeld(o) ? stop.z : 0) - (o.cart != null ? haltOf(o.cart) : 0) - (o.lag || 0) - (o.cart == null ? noriAt(o) : 0); // その人の時計（止まっているぶん遅れる）
bus.on('talk.start', ({ body, pos }) => {
  if (!body) return;
  const E = U.uEye.value,
    late = isHeld(body) ? stop.z : 0; // 追いつく途中の人なら、いまの所で止める
  held = true;
  since = U.uT.value - late;
  stop.set(body.x, body.z, late, Math.atan2(E.x - pos.x, E.z - pos.z));
});
bus.on('talk.end', () => {
  held = false;
  stop.w = -99;
});
// 毎フレーム（main.js の tick.every）。話し終えた人は、少し急いで元の歩みに追いつく
export function tick(dt) {
  if (held) stop.z = Math.max(0, U.uT.value - since);
  else if (stop.z > 0) stop.z = Math.max(0, stop.z - dt * 1.2);
}

// 笛や踊りにのって立ち止まっている秒（0＝のっていない）。素材「人」の nt と同じ式
const NEAR = 45;
export function noriAt(o) {
  const N = U.uNori.value,
    t = U.uT.value;
  if (t <= N.z) return 0;
  const q = walkAt(o, N.z - (o.lag || 0)),
    d = hypot(q.x - N.x, q.z - N.y);
  return d < NEAR ? Math.max(0, t - N.z - d * 0.06 - ((o.walk[2] * 7.13) % 1) * 3) : 0;
}
// つられて踊っているか（素材「人」の dk と同じ式。数えるのに使う）
export function dancing(seed, x, z) {
  const D = U.uDance.value,
    h = (seed * 7.13) % 1;
  return h <= U.uDanceP.value && U.uT.value > D.z + h * 14 && U.uT.value < D.w + 0.8 && hypot(x - D.x, z - D.y) < NEAR;
}
