import { saves } from '../core/save.js';
import { THREE, sin, cos, hypot } from '../core/core.js';
import { U } from '../environment/air.js';
import * as bus from '../core/bus.js';
import { scene } from '../presentation/scatter.js';
import { standY } from '../people/body.js';
import * as cast from '../people/cast.js';
import * as itonami from '../people/itonami.js';
import * as clock from '../environment/clock.js';
import * as voices from './voices.js';
/* 日をまたいで進む小さな話（今の版の heianSerial・serialSync）。近くへ行った日が1日目で、日が変わるごとに次の場面になる
   場面・立つ人・置き物・立ち話・帳面の一行は、台詞の束 L.serials のまま。ここには人や話ごとの決まりを書かない
   立つ所は、今の版が壁をよけて決めた答え（__heianSerialInfo().runtime.setup）を m に直したもの。at＝話の中心、face＝向き、pos＝「場面:役」の立つ所 */
const SPOT = {
  makiwari: {
    at: [405.6, 2679.9], face: 3.182,
    pos: { '0:otoko': [405.6, 2679.9], '0:tonari': [411.2, 2679.9], '1:otoko': [406.6, 2678.6], '1:tonari': [411.2, 2679.9], '2:otoko': [406.6, 2678.6], '2:tonari': [404.8, 2679.9], '3:otoko': [405.6, 2679.9], '3:tonari': [411.2, 2679.9] },
  },
};
const DAY = [6, 18], // 帳面に書くのは、明るい間に見た時だけ
  AGAIN = [40, 30]; // 立ち話の間（秒）
let list = [], // { d 話, s 場所, k いまの場面, g 置き物, talk 次に話してよい時 }
  L = null,
  save = JSON.parse(saves.getItem('heian2-hibi') || '{}');
const keep = () => saves.setItem('heian2-hibi', JSON.stringify(save));
// いまの場面。まだ見つけていない話は、はじめの場面で待っている
function stage(d) {
  const r = save[d.id];
  if (!r) return 0;
  const today = clock.now().day;
  if (r.start > today) (r.start = today), keep(); // 日付を戻したときは、今日から数え直す
  return d.stages.reduce((k, t, i) => (today - r.start >= (t.day || 0) ? i : k), 0);
}
// 条件「serial:話>=場面」（予定・声・会話のどれにも効く）
clock.more((w) => {
  const m = /^serial:(\w+)(>=|<=|=|<|>)(\d+)$/.exec(w),
    o = m && list.find((o) => o.d.id === m[1]);
  if (!o) return null;
  const a = stage(o.d),
    b = +m[3];
  return m[2] === '>=' ? a >= b : m[2] === '<=' ? a <= b : m[2] === '<' ? a < b : m[2] === '>' ? a > b : a === b;
});
// 役の人が、いまどこで何をしているか（people/cast.js が聞く）。仕事の時刻の外は、同じ所で手を休めている
const works = (a, h) => (a.hours || []).some(([p, q]) => h >= p && h < q);
const wet = () => clock.on('rain') === true || clock.on('snow') === true;
function stand(o, role, hour) {
  const k = stage(o.d),
    a = o.d.stages[k].actors?.[role],
    q = o.s.pos[k + ':' + role];
  if (!a || !q) return null;
  const J = itonami.jobOf(a.role);
  if (wet() && !J[3] && a.role !== 'sit') return { hidden: true };
  return { x: q[0], z: q[1], yaw: o.s.face + (a.face || 0), walking: false, job: works(a, hour) ? J : null, role: a.role };
}
const M = new THREE.Matrix4(),
  P = new THREE.Vector3(),
  Q = new THREE.Quaternion(),
  E = new THREE.Euler(0, 0, 0, 'YXZ'),
  S = new THREE.Vector3(),
  C = new THREE.Color();
// 置き物（割った薪・台に残った斧・積んだ山）
function lay(o, k) {
  const props = o.d.stages[k].props || [],
    f = o.s.face;
  props.forEach((p, i) => {
    const [lx, , lz] = p.p,
      x = o.s.at[0] + (cos(f) * lx + sin(f) * lz) / 10,
      z = o.s.at[1] + (-sin(f) * lx + cos(f) * lz) / 10;
    Q.setFromEuler(E.set(p.rx || 0, f + (p.ry || 0), p.rz || 0));
    o.g.setMatrixAt(i, M.compose(P.set(x, standY(x, z) + p.p[1] / 10, z), Q, S.set(...p.s).multiplyScalar(0.1)));
    o.g.setColorAt(i, C.set(p.c));
  });
  o.g.count = props.length;
  o.g.instanceMatrix.needsUpdate = o.g.instanceColor.needsUpdate = true;
}
export function load(l) {
  L = l;
  for (const d of L.serials || []) {
    const s = SPOT[d.id];
    if (!s) {
      console.error(`続きもの「${d.title}」の場所（SPOT）が無いので、出しません`);
      continue;
    }
    const o = { d, s, k: -1, g: null, talk: 0 };
    list.push(o);
    for (const role in d.cast) cast.stands.set(d.cast[role].char, (h) => stand(o, role, h));
  }
}
const at = (o) => ({ x: o.s.at[0], z: o.s.at[1] });
function set(o, k) {
  o.k = k;
  if (!o.g) {
    o.g = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), Math.max(1, ...o.d.stages.map((t) => (t.props || []).length)));
    o.g.castShadow = o.g.receiveShadow = true;
    o.g.frustumCulled = false;
    scene.add(o.g);
  }
  lay(o, k);
  // 「近ごろ見たもの」は、場面ごとに替わる
  for (const role in o.d.cast) {
    const c = L.people.find((q) => q.id === o.d.cast[role].char),
      own = (o.own ||= {});
    if (!c) continue;
    own[role] ??= c.recent;
    c.recent = o.d.stages[k].recent?.[role] || own[role];
  }
}
export function tick(now, eye, cam) {
  for (const o of list) {
    const q = at(o),
      d = hypot(eye.x - q.x, eye.z - q.z);
    if (o.g) o.g.visible = d < 260;
    if (d > 260) continue;
    if (!save[o.d.id] && o.d.start === 'arrive' && eye.walk && d < (o.d.area?.r || 900) / 10) (save[o.d.id] = { start: clock.now().day, seen: [] }), keep();
    const k = stage(o.d),
      t = o.d.stages[k],
      h = clock.now().hour;
    if (k !== o.k) set(o, k);
    if (!eye.walk || eye.room) continue;
    const here = (role) => cast.near.some((n) => n.p.id === o.d.cast[role].char && n.now.job);
    const r = save[o.d.id];
    if (r && t.seen && !r.seen.includes(k) && h >= DAY[0] && h < DAY[1] && d < (o.d.seeR || 320) / 10 && (t.seenWith ?? Object.keys(t.actors || {})).every(here)) {
      r.seen.push(k);
      keep();
      bus.emit('note', { t: t.seen });
    }
    if (t.talk?.length && now > o.talk) {
      const c = t.talk[Math.floor(Math.random() * t.talk.length)];
      if (voices.among(c.cast.map((role) => o.d.cast[role].char), c.lines, now, cam)) o.talk = now + (AGAIN[0] + Math.random() * AGAIN[1]) * 1000;
    }
  }
}
// 手に持つ物。割る人は斧、積む人は薪を1本
let tools = null;
const held = () => {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }),
    of = (...parts) => {
      const m = new THREE.Mesh(itonami.join(...parts), mat);
      m.castShadow = true;
      m.visible = false;
      scene.add(m);
      return m;
    };
  return {
    // 柄は手もとから先へ。刃は、振り下ろす向き（-z を手前にして +z）
    chop: of([new THREE.CylinderGeometry(0.016, 0.018, 0.62, 7).translate(0, 0.2, 0), 0x7a5c3e], [new THREE.BoxGeometry(0.035, 0.09, 0.17).translate(0, 0.47, 0.05), 0x3a3834]),
    stack: of([new THREE.BoxGeometry(0.16, 0.14, 0.6), 0xb08a58]),
  };
};
export function hands() {
  for (const k in tools) tools[k].visible = false;
  for (const n of cast.near) {
    const r = n.now.job && n.now.role;
    if (r !== 'chop' && r !== 'stack') continue;
    tools ||= held();
    const w = U.uT.value * (0.85 + 0.3 * ((n.p.seed * 3.7) % 1)) + n.p.seed * 60,
      s = n.p.size,
      yaw = n.now.yaw;
    let f = 0.42,
      up = 0.86,
      side = 0,
      rx = 0;
    if (r === 'chop') ([f, up, rx] = itonami.palm(w)), (side = -0.3), (rx += 0.55); // 斧の柄は長いので、先を台の上へ落とす
    const m = tools[r];
    m.position.set(n.now.x + (sin(yaw) * f + cos(yaw) * side) * s, n.y + up * s, n.now.z + (cos(yaw) * f - sin(yaw) * side) * s);
    m.rotation.set(rx, yaw, 0, 'YXZ');
    m.visible = true;
  }
}
export const info = () => list.map((o) => ({ id: o.d.id, stage: stage(o.d), ...save[o.d.id] }));
export const _start = (id, ago = 0) => ((save[id] = { start: clock.now().day - ago, seen: [] }), keep()); // 検査用：ago 日前に見つけたことにする
