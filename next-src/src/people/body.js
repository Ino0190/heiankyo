import { THREE, sin, cos, PI, hypot, col } from '../core/core.js';
import { PERSON } from '../core/ledger.js';
import * as bus from '../core/bus.js';
import { U } from '../environment/air.js';
import { Y } from '../world/terrain.js';
import { floorAt } from '../world/solid.js';
import { person, personNear, personKinds } from './people.js';
import { MAT } from '../presentation/materials.js';
import { scene } from '../presentation/scatter.js';
/* 人の体：どの人も、ここで決めた同じやり方で描く。
   名前の無い通行人（life.js）・名前のある人（cast.js）・置き物の場面の人（figure.js）は、行き先と動きの決め方だけが違う。
   官人・庶民・女の見分け方、衣の色、距離ごとの形、立つ高さ、描くための形の準備は、ここにしか書かない */

// 衣の色（種類ごと）。robe(種類, f) の f は 0〜1 の乱数
export const ROBES = {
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
export const levels = (type, variant = 0) => [
  [personNear(type, variant), PERSON.near],
  [person(type), PERSON.mid],
  [person(type, true), PERSON.far],
];
export const nearShape = (type, variant = 0) => {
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
// 後宮の女官の形：外を歩く時の笠を外し、重ねた衣と裳を着せる。つながった面のかたまりごとに見て、頭より広く張り出した物を笠とみなす
export function courtShape(mid, light) {
  const g = nearShape('女', 0),
    a = g.attributes,
    p = a.position,
    n = p.count,
    up = new Map(),
    root = (k) => {
      while (up.get(k) !== k) up.set(k, (k = up.get(up.get(k))));
      return k;
    },
    key = (i) => Math.round(p.getX(i) * 500) + ',' + Math.round(p.getY(i) * 500) + ',' + Math.round(p.getZ(i) * 500);
  for (let i = 0; i < n; i++) up.has(key(i)) || up.set(key(i), key(i));
  for (let i = 0; i < n; i += 3) for (const k of [1, 2]) up.set(root(key(i + k)), root(key(i)));
  const wide = new Map();
  for (let i = 0; i < n; i++) {
    const w = wide.get(root(key(i))) || [0, 9];
    wide.set(root(key(i)), [Math.max(w[0], Math.hypot(p.getX(i), p.getZ(i))), Math.min(w[1], p.getY(i))]);
  }
  const keep = [];
  for (let i = 0; i < n; i += 3) {
    const [r, low] = wide.get(root(key(i)));
    if (!(r > 0.34 && low > 1.3)) keep.push(i, i + 1, i + 2);
  }
  // 着物の面（いちばん多い「個体の色で染める」面）と同じ染め方にする
  const dye = keep.filter((i) => a.aM.getX(i) >= 30 && a.aM.getX(i) < 32),
    robeM = a.aM.getX(dye[0]),
    robeRGB = [a.color.getX(dye[0]), a.color.getY(dye[0]), a.color.getZ(dye[0])],
    wear = kasane(mid && new THREE.Color(mid), new THREE.Color(light)).map(([q, c]) => [q.toNonIndexed(), c]);
  const out = new THREE.BufferGeometry();
  for (const k in a) {
    const z = a[k].itemSize,
      v = [];
    for (const i of keep) for (let c = 0; c < z; c++) v.push(a[k].array[i * z + c]);
    for (const [q, c] of wear)
      for (let i = 0; i < q.attributes.position.count; i++) {
        if (k === 'color') v.push(...(c ? [c.r, c.g, c.b] : robeRGB));
        else if (k === 'aM') v.push(c ? 0 : robeM);
        else if (q.attributes[k]) for (let e = 0; e < z; e++) v.push(q.attributes[k].array[i * z + e]);
        else for (let e = 0; e < z; e++) v.push(0);
      }
    out.setAttribute(k, new THREE.BufferAttribute(new Float32Array(v), z));
  }
  return out;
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
  const m = new THREE.InstancedMesh(geo, MAT.人, n);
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
export const indoors = (o) => o.away || (o.walk[2] * 7.31) % 1 > 1 - 0.6 * U.uRain.value;
// 話している相手（通行人・場面の人・物語の人）を止めて、こちらへ向ける。1人だけ。知らせ talk.start の body＝{ x, z }（形を置いた場所）と pos＝いまの位置
const stop = U.uStop.value;
let held = false,
  since = 0;
const isHeld = (o) => Math.abs(o.x - stop.x) < 0.01 && Math.abs(o.z - stop.y) < 0.01;
export const haltOf = (i) => U.uHalt.value[i >> 2].getComponent(i & 3); // 牛車 i が止まっていた秒
export const clockOf = (o) => U.uT.value - (isHeld(o) ? stop.z : 0) - (o.cart != null ? haltOf(o.cart) : 0); // その人の時計（止まっているぶん遅れる）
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

// つられて踊っているか（素材「人」の dk と同じ式。道具を隠すのと、数えるのに使う）
export function dancing(seed, x, z) {
  const D = U.uDance.value,
    h = (seed * 7.13) % 1;
  return h <= 0.85 && U.uT.value > D.z + h * 16 && U.uT.value < D.w + 0.8 && hypot(x - D.x, z - D.y) < 14;
}
