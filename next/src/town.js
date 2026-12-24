import { THREE, hypot, col } from './core.js';
import { personNear } from './people.js';
import { typeOf } from './figure.js';
import { MAT } from './materials.js';
import { scene } from './scatter.js';
import { Y } from './terrain.js';
import { floorAt } from './solid.js';
import { tagsAt } from './voices.js';
import * as quest from './quest.js';
/* 物語の人：頼みごとのために町に立っている人。置き場所・服・出る時刻・出る条件は、今の版の HEIAN_LINES.town のまま（長さは 0.1m 単位）。
   近くへ来たときに1人ずつ形を作り、条件が外れたら隠す。話す相手としては talk.js に渡す
   拾う物・運ぶ物（pickup・lift・deliver）は carry.js。まだ扱わない項目：小物（things）・渡す橋（bridge）・出来事（moment）・見回り（patrol）・店（site） */
// 今の版では別のプログラムが立たせている人。頼みごとの入口になる人だけ、ここに書く
const MORE = [
  { id: 'yamiichi', hours: [20, 4], people: [{ x: 8470, z: 34300, who: '闇市の売り手', name: '闇市の売り手', robe: 6048310, face: 0 }, { x: 8500, z: 34330, who: '闇市の売り手', name: '闇市の売り手', robe: 6969928, face: 1.57 }] },
  { id: 'zusho', hours: [7, 17], people: [{ x: -3750, z: -3620, who: '官人', name: '図書寮の官人', life: 'paper-count', tags: ['zusho'], robe: 0x24405f, face: 0 }] },
  { id: 'kamiyain', hours: [7, 17], people: [{ x: -9010, z: -700, who: '人夫', name: '紙干しの人夫', life: 'dry', tags: ['kamiyain'], robe: 8021584, face: 0 }] },
];
const D = 0.1,
  DRAW = 160,
  UP = new THREE.Vector3(0, 1, 0);
const all = [];
let hourNow = () => 12,
  looked = 0;
export function load(L, hour) {
  hourNow = hour;
  for (const e of [...(L.town || []), ...MORE])
    (e.people || []).forEach((p, i) =>
      all.push({
        e,
        data: p,
        key: 't' + e.id + i,
        id: p.charId,
        hid: p.hid,
        who: p.who,
        name: p.name,
        x: p.x * D,
        z: p.z * D,
        on: false,
        m: null,
        life: p.life,
        tags: new Set([...tagsAt(p.x * D, p.z * D), ...(p.tags || [])]),
        v: new THREE.Vector3(p.x * D, 0, p.z * D),
        pos() {
          return this.v;
        },
        hidden() {
          return !this.on;
        },
      }),
    );
}
const inHours = (r, h) => !r || (r[0] <= r[1] ? h >= r[0] && h < r[1] : h >= r[0] || h < r[1]);
export const present = (o, h) =>
  [o.e, o.data].every((q) => inHours(q.hours, h) && (!q.showIf || quest.cond(q.showIf, { hour: h, who: o.key }) === true)) &&
  quest.timeOK({ era: o.e.era, from: o.e.from, until: o.e.until }, h) &&
  (!o.e.market || (quest.world(h).open === 'west' ? 'westMarket' : 'eastMarket') === o.e.market || o.e.market === true);
function build(o) {
  const p = o.data,
    src = personNear(p.female ? '女' : typeOf({ who: p.who }), Math.floor(Math.abs(o.x))),
    g = src.geo ? src.geo() : src.clone(),
    c = col(p.robe ?? 0x6b6a45),
    m = new THREE.InstancedMesh(g, MAT.人, 1);
  for (const [n, a] of [
    ['iW', [0, 1, 0, 1]],
    ['iC', [c.r, c.g, c.b, 3]],
    ['iW2', [0]],
  ])
    g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(a), a.length));
  m.castShadow = m.receiveShadow = true;
  m.customDepthMaterial = MAT.人.userData.shadow;
  m.matrixAutoUpdate = false;
  scene.add(m);
  o.m = m;
}
const M = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  S = new THREE.Vector3();
let close = [];
export const folk = () => close;
export function tick(eye, hour, now = performance.now()) {
  if (now - looked < 250) return;
  looked = now;
  close = [];
  for (const o of all) {
    const d = hypot(o.x - eye.x, o.z - eye.z);
    o.on = d < DRAW && present(o, hour);
    if (!o.on) {
      if (o.m) o.m.visible = false;
      continue;
    }
    if (!o.m) build(o);
    o.v.y = Y(o.x, o.z) + floorAt(o.x, o.z);
    const face = d < 5 ? Math.atan2(eye.x - o.x, eye.z - o.z) : (o.data.face ?? 0); // 近くへ来ると、こちらを向く
    o.m.setMatrixAt(0, M.compose(o.v, Q.setFromAxisAngle(UP, face), S.setScalar(o.data.child ? 0.75 : 1)));
    o.m.instanceMatrix.needsUpdate = true;
    o.m.computeBoundingSphere();
    o.m.visible = true;
    if (d < 12) close.push(o);
  }
}
// 一覧（questlist.js）用：その hid の人が、いま（または時刻だけ合わずに）いる所
export const whereIs = (hid) => {
  const o = all.filter((q) => (typeof hid === 'function' ? hid(q) : q.hid === hid)),
    h = hourNow();
  return o.find((q) => present(q, h)) || null;
};
export const info = () => ({ people: all.length, on: all.filter((o) => o.on).map((o) => o.name) });
