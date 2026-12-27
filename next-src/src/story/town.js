import { THREE, floor, abs, hypot, col } from '../core/core.js';
import { bodies, childShape, nearShape, kindOf, standY, variants } from '../people/body.js';
import * as clock from '../environment/clock.js';
import { tagsAt } from './voices.js';
import * as quest from './quest.js';
import { PEOPLE } from './uranai.js';
/* 物語の人：頼みごとのために町に立っている人。置き場所・服・出る時刻・出る条件は、今の版の HEIAN_LINES.town のまま（長さは 0.1m 単位）。
   近くへ来たときに1人ずつ形を作り、条件が外れたら隠す。話す相手としては talk.js に渡す
   拾う物・運ぶ物（pickup・lift・deliver）は carry.js。小物（things）・橋（bridge）・店（stalls）は kawaru.js、出来事（moment）は dekigoto.js、見回り（patrol）は people/yomawari.js */
// 今の版では別のプログラムが立たせている人。頼みごとに要る人だけ、ここに書く
const MORE = [
  { id: 'yamiichi', hours: [20, 4], people: [{ x: 8470, z: 34300, who: '闇市の売り手', name: '闇市の売り手', robe: 6048310, face: 0 }, { x: 8500, z: 34330, who: '闇市の売り手', name: '闇市の売り手', robe: 6969928, face: 1.57 }] },
  { id: 'zusho', hours: [7, 17], people: [{ x: -3750, z: -3620, who: '官人', name: '図書寮の官人', life: 'paper-count', tags: ['zusho'], robe: 0x24405f, face: 0 }] },
  { id: 'kamiyain', hours: [7, 17], people: [{ x: -9010, z: -700, who: '人夫', name: '紙干しの人夫', life: 'dry', tags: ['kamiyain'], robe: 8021584, face: 0 }] },
  { id: 'daigaku', hours: [6, 18], people: [{ x: 1125, z: 9609, who: '学生', name: '大学寮の学生', robe: 9274993, face: 3.14 }, { x: 1155, z: 9605, who: '学生', name: '大学寮の学生', robe: 9274993, face: 1.57 }, { x: 2230, z: 9469, who: '学生', name: '大学寮の学生', robe: 9274993, face: 1.57 }, { x: 2223, z: 9485, who: '学生', name: '大学寮の学生', robe: 9274993, face: 3.14 }, { x: 1452, z: 9733, who: '学生', name: '大学寮の学生', robe: 9274993, face: -1.57 }, { x: 1469, z: 9709, who: '学生', name: '大学寮の学生', robe: 9274993, face: 0 }, { x: 1749, z: 9274, who: '学生', name: '大学寮の学生', robe: 9274993, face: 3.14 }, { x: 1757, z: 9285, who: '学生', name: '大学寮の学生', robe: 9274993, face: -1.57 }, { x: 2153, z: 12153, who: '学生', name: '勧学院の学生', robe: 9274993, face: 3.14 }, { x: 2173, z: 12158, who: '学生', name: '勧学院の学生', robe: 9274993, face: 1.57 }, { x: 2562, z: 12070, who: '学生', name: '勧学院の学生', robe: 9274993, face: 1.57 }] },
  // 市で文を託されて困っている童（平中の文・放生の蟹の聞き込み）
  { id: 'ichi_warabe', hours: [8, 17], people: [{ x: 7262, z: 32180, who: '童', name: '童', child: true, robe: 8022610, face: 1.2 }] },
  // 蹴鞠の見物の官人（蹴る人は kemari.js）
  { id: 'kemari', hours: [9, 16.5], people: [{ x: -295, z: 5260, who: '官人', name: '見物の官人', robe: 5991247, face: -1.57, tags: ['kemari'] }, { x: -328, z: 5332, who: '官人', name: '見物の官人', robe: 7035514, face: -2.44, tags: ['kemari'] }, { x: -422, z: 5349, who: '官人', name: '見物の官人', robe: 8021060, face: 2.79, tags: ['kemari'] }, { x: -422, z: 5170, who: '官人', name: '見物の官人', robe: 5201771, face: 0.35, tags: ['kemari'] }, { x: -335, z: 5182, who: '官人', name: '見物の官人', robe: 7032645, face: -0.61, tags: ['kemari'] }] },
  // 羅城門の下の流れ者。西市へ来てもらうと、市の店のそばへ移る。南へ行くと、いなくなる（話は hama.js）
  { id: 'hama', showIf: 'q:nm_hama<2&hama:here', stay: 40, people: [{ x: 70, z: 45392, who: '流れ者', name: '流れ者', hid: 'rajo_hirotari', robe: 6969928, face: -1.57 }] },
  { id: 'hama_ichi', showIf: 'q:nm_hama=2&hama:here', people: [{ x: -6967, z: 32703, who: '流れ者', name: '流れ者', hid: 'rajo_hirotari', robe: 6969928, face: 0 }] },
  // 竿を貸す釣り人（釣りは fish.js）
  { id: 'tsuri0', hours: [5, 18.5], people: [{ x: 22674, z: 29040, who: '庶民', name: '釣り人', hid: 'tsuribito', robe: 6048310, face: 1.3 }] },
  { id: 'tsuri1', hours: [5, 18.5], people: [{ x: -13853, z: 29891, who: '庶民', name: '釣り人', hid: 'tsuribito', robe: 6048310, face: 1.75 }] },
  { id: 'tsuri2', hours: [5, 18.5], people: [{ x: 8540, z: 20024, who: '庶民', name: '釣り人', hid: 'tsuribito', robe: 6048310, face: 1.57 }] },
  { id: 'tsuri3', hours: [5, 18.5], people: [{ x: -8540, z: 20024, who: '庶民', name: '釣り人', hid: 'tsuribito', robe: 6048310, face: -1.57 }] },
];
const D = 0.1,
  DRAW = 160,
  UP = new THREE.Vector3(0, 1, 0);
const all = [];
export const load = (L) => add([...(L.town || []), ...MORE, ...PEOPLE]);
export const find = (hid) => all.find((o) => o.hid === hid);
export function add(list) {
  for (const e of list)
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
        plain: !!p.says, // 決まったひとことだけ話す人
        tags: new Set([...tagsAt(p.x * D, p.z * D), ...(p.tags || [])]),
        v: new THREE.Vector3(p.x * D, 0, p.z * D),
        body: { x: p.x * D, z: p.z * D },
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
  quest.timeOK(o.e, h) &&
  (!o.e.market || clock.word('marketDay', o.e.market === true ? null : o.e.market));
function build(o) {
  const p = o.data,
    type = p.female ? '女' : kindOf(p.who),
    m = bodies(p.child ? childShape() : nearShape(type, floor(abs(o.x)) % variants(type)), 1),
    c = col(p.robe ?? 0x6b6a45),
    a = m.geometry.attributes;
  // 年寄り：髪の黒だけを白くする（目の黒は、もっと暗い別の色）
  if (p.old) {
    const k = (a.color = m.geometry.attributes.color.clone()),
      w = col(0xcfcac0);
    m.geometry.setAttribute('color', k);
    for (let i = 0; i < k.count; i++) if (abs(k.getX(i) - 0.04) < 0.012 && k.getZ(i) < 0.03 && a.position.getY(i) > 0.9) k.setXYZ(i, w.r, w.g, w.b);
  }
  a.iW.set([0, 1, 0, 1]);
  a.iC.set([c.r, c.g, c.b, 3]);
  o.m = m;
}
const M = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  S = new THREE.Vector3();
let close = [];
export const folk = () => close;
export const of = (id) => all.filter((o) => o.e.id === id); // その場面の人たち（dekigoto.js）
// 毎フレームでなくてよい（main.js の tick.every で 250ms おき）
export function tick(eye, hour) {
  close = [];
  for (const o of all) {
    const d = hypot(o.x - eye.x, o.z - eye.z);
    o.on = d < DRAW && (present(o, hour) || (o.on && d < o.e.stay)); // stay＝この距離(m)より近い間は、条件が外れても目の前で消さない
    if (!o.on) {
      if (o.m) o.m.visible = false;
      continue;
    }
    if (!o.m) build(o);
    o.v.y = standY(o.x, o.z);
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
    h = clock.now().hour;
  return o.find((q) => present(q, h)) || null;
};
export const info = () => ({ people: all.length, on: all.filter((o) => o.on).map((o) => o.name) });

// 遠目の一覧（people/toome.js）
export const far = (h) => all.filter((o) => present(o, h)).map((o) => ({ x: o.x, z: o.z, yaw: o.data.face || 0, look: o.data.female ? '女' : kindOf(o.who), tint: (o.tint ??= col(o.data.robe ?? 0x6b6a45)), s: o.data.child ? 0.75 : 1 }));
