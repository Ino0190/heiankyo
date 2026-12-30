import { saves } from '../core/save.js';
import { THREE, sin, cos, min, hypot } from '../core/core.js';
import { oxcart } from '../people/people.js';
import { scene } from '../presentation/scatter.js';
import { figure, placeMesh, typeOf } from '../people/figure.js';
import { bodies, standY } from '../people/body.js';
import * as cast from '../people/cast.js';
import * as bus from '../core/bus.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
import { $ } from '../core/core.js';
import * as clock from '../environment/clock.js';
/* 置き物の場面（今の版の HEIAN_LINES.setpieces）。牛車の話専用にせず、この形のデータなら何でも動かす。
   { q, at:{x,z,rot}, near, parts:[{id,kind,dx,dz,…}], stages:{値:{部品:{dx,dz,tilt,sink}}|'別の値'|{hide}}, acts:[…], cues:[…] }
   長さは今の版と同じ 0.1m 単位なので 10 で割る。知らない kind・on・sfx は出さずに quest.note へ */
const D = 0.1;
const live = []; // 組み上がった場面
let L = null,
  pending = [];
const cueKey = 'heian2-cues',
  cueSaved = JSON.parse(saves.getItem(cueKey) || '{}');
const act = document.createElement('button');
act.id = 'actBtn';
act.hidden = true;
document.body.append(act);
let actNow = null;
act.onclick = () => doAct(actNow);
addEventListener('keydown', (e) => {
  if (e.code === 'KeyF' && actNow && e.target.tagName !== 'INPUT') doAct(actNow);
});

export function load(lines) {
  L = lines;
  pending = Object.entries(L.setpieces || {}).map(([id, s]) => ({ id, ...s }));
}
// 段：値そのもの → 文字なら別の値の段 → 無ければ値以下でいちばん近い段
// onlyBindBefore＝使命を受ける前の、主を待つ間（辰の刻の半ば〜申の刻の終わり）だけ出る場面。今の版の heianUseBindBefore と同じ
const early = () => quest.get('shimei') < 1 && clock.now().hour >= 8.5 && clock.now().hour < 17;
function stageOf(sp, v) {
  if (sp.onlyBindBefore && !early()) return { hide: true };
  const S = sp.stages || {};
  let s = S[v];
  for (let i = 0; typeof s === 'string' && i < 5; i++) s = S[s];
  if (s == null) {
    const ks = Object.keys(S)
      .map(Number)
      .filter((k) => k <= v)
      .sort((a, b) => b - a);
    s = ks.length ? stageOf(sp, ks[0]) : {};
  }
  return s || {};
}
const flat = (r, rz, color) => {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2).scale(r, 1, r * rz),
    new THREE.MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  m.receiveShadow = true;
  scene.add(m);
  return m;
};
function build(sp) {
  const rot = sp.at.rot || 0,
    ox = sp.at.x * D,
    oz = sp.at.z * D,
    P = {};
  for (const p of sp.parts || []) {
    let m = null;
    if (p.kind === 'oxcart') {
      const o = oxcart();
      m = bodies((o.geo ? o.geo() : o).clone(), 1); // 牛車も人と同じ入れ物（people/body.js）
      m.matrixAutoUpdate = true;
      m.geometry.attributes.iW.set([0, 0.001, 0, 0]);
      m.geometry.attributes.iC.set([1, 1, 1, 2]);
    } else if (p.kind === 'mud') m = flat((p.r || 20) * D, p.rz || 1, 0x3e2f22);
    else if (p.kind === 'puddle') m = flat((p.r || 8) * D, p.rz || 1, 0x6f7a80);
    else if (p.kind === 'person') {
      m = figure(typeOf({ who: p.whoKind }), p.robe ?? 0x6b6a45);
      const ch = L.people.find((q) => q.id === p.who);
      talk.add({ id: p.who, name: p.name || ch?.name || p.who, pos: () => m.userData.pos || new THREE.Vector3(), setpiece: sp.q, get body() { return m.userData.pos; }, hidden: () => !m.visible });
    } else {
      quest.note('置き物の kind', p.kind);
      continue;
    }
    P[p.id] = { p, m, cur: { dx: p.dx || 0, dz: p.dz || 0, tilt: [0, 0, 0], sink: 0 } };
  }
  const s = { sp, P, rot, ox, oz, cueAt: {}, shown: true };
  apply(s, 1);
  return s;
}
// 段の姿へ寄せる（k=1 ですぐ、k<1 で少しずつ＝起き上がる動き）
function apply(s, k) {
  const st = stageOf(s.sp, quest.get(s.sp.q)),
    hide = !!st.hide;
  if (st.give && !s.gaveNoted) {
    const it = s.sp.items?.[st.give],
      k = 'heian2-got-' + st.give;
    if (!it) quest.note('まだ扱わない', 'give ' + st.give);
    else if (!saves.getItem(k)) saves.setItem(k, '1'), quest.give(it.name); // 場面を済ませた礼（犬丸の竹笛など）。1度だけ
    s.gaveNoted = true;
  }
  for (const [id, o] of Object.entries(s.P)) {
    const hid = hide || !!st[id]?.hide; // 段によっては、部品や人を1つだけ引っ込める
    o.m.visible = !hid;
    if (o.p.kind === 'person') bus.emit(hid ? 'scene.free' : 'scene.take', { who: o.p.who }); // 場面にいる間は、いつもの場所にもう1人出さない（people/cast.js）
    if (hid) continue;
    const t = { dx: o.p.dx || 0, dz: o.p.dz || 0, tilt: [0, 0, 0], sink: 0, ...(st[id] || {}) },
      c = o.cur;
    c.dx += (t.dx - c.dx) * k;
    c.dz += (t.dz - c.dz) * k;
    c.sink += (t.sink - c.sink) * k;
    c.tilt = c.tilt.map((v, i) => v + ((t.tilt?.[i] || 0) - v) * k);
    const x = s.ox + (cos(s.rot) * c.dx + sin(s.rot) * c.dz) * D,
      z = s.oz + (-sin(s.rot) * c.dx + cos(s.rot) * c.dz) * D;
    if (o.m.isInstancedMesh) placeMesh(o.m, x, z, s.rot + (o.p.rot || 0), c.tilt, c.sink * D);
    else {
      o.m.position.set(x, standY(x, z) + 0.02, z);
      o.m.userData.pos = o.m.position;
    }
  }
}
const speak = (s, say) => {
  const o = s.P[say.who]?.m.visible && s.P[say.who],
    n = !o && cast.near.find((q) => q.p.id === say.who); // 場面を離れたあとは、近くにいる本人が言う
  if (n) return talk.bubble({ pos: () => new THREE.Vector3(n.now.x, n.y, n.now.z) }, say.t);
  if (!o && s.P[say.who]) return;
  const p = o && { pos: () => o.m.userData.pos, hidden: () => !o.m.visible };
  if (p) talk.bubble(p, say.t);
  else quest.note('置き物に居ない話し手', say.who);
};
const qIn = (want, v) => want == null || [].concat(want).includes(v);
function doAct(a) {
  if (!a) return;
  const { s, x } = a;
  quest.set(s.sp.q + '=' + x.set);
  for (const f of [].concat(x.sfx || [])) bus.emit('sfx', { k: f, x: s.ox, z: s.oz });
  if (x.done?.say) speak(s, x.done.say);
  actNow = null;
  act.hidden = true;
}
// 手ほどき（ui/tehodoki.js）用：場面の人・手を出す所の位置と、名前の付いたきっかけ
export const spot = (q, id) => {
  const p = live.find((s) => s.sp.q === q)?.P[id]?.m.userData.pos;
  return p ? { x: p.x, z: p.z } : {};
};
export function actSpot(q) {
  const s = live.find((s) => s.sp.q === q),
    x = s?.sp.acts?.[0],
    o = s?.P[x?.at];
  if (!o) return {};
  const off = x.off || [0, 0, 0],
    r = s.rot + (o.p.rot || 0),
    p = o.m.userData.pos;
  return { x: p.x + (cos(r) * off[0] + sin(r) * off[2]) * D, z: p.z + (-sin(r) * off[0] + cos(r) * off[2]) * D };
}
// そばで、しぐさをした時のきっかけ（act:fue＝笛を吹いた）
const done = new Set();
bus.on('deed', ({ k }) => done.add('act:' + k));
export function cue(on) {
  for (const s of live) for (const c of s.sp.cues || []) if (c.on === on && c.say && qIn(c.q, quest.get(s.sp.q))) speak(s, c.say);
}
export function tick(now, dt, eye) {
  for (let i = pending.length - 1; i >= 0; i--) {
    const sp = pending[i];
    // 組む前（遠く）でも、場面の段が出ている間は、場面の人をいつもの場所に出さない（犬丸が朱雀門前で泥の話をしないように）
    const st = stageOf(sp, quest.get(sp.q));
    for (const p of sp.parts || []) if (p.kind === 'person') bus.emit(st.hide || st[p.id]?.hide ? 'scene.free' : 'scene.take', { who: p.who });
    if (!sp.at || !sp.q) {
      pending.splice(i, 1);
      continue;
    }
    if (hypot(sp.at.x * D - eye.x, sp.at.z * D - eye.z) < (sp.near || 1000) * D * 1.5) live.push(build(pending.splice(i, 1)[0]));
  }
  actNow = null;
  for (const s of live) {
    apply(s, min(1, dt * 1.4));
    const v = quest.get(s.sp.q),
      d = hypot(s.ox - eye.x, s.oz - eye.z);
    for (const x of s.sp.acts || []) {
      const o = s.P[x.at];
      if (!o || !o.m.visible || !qIn(x.q, v)) continue;
      const off = x.off || [0, 0, 0],
        r = s.rot + (o.p.rot || 0),
        p = o.m.userData.pos,
        ax = p.x + (cos(r) * off[0] + sin(r) * off[2]) * D,
        az = p.z + (-sin(r) * off[0] + cos(r) * off[2]) * D;
      if (hypot(ax - eye.x, az - eye.z) < (x.r || 20) * D) actNow = { s, x };
    }
    s.sp.cues?.forEach((c, ci) => {
      const did = /^act:/.test(c.on) && done.has(c.on);
      if (c.on !== 'near' && !did) {
        if (!s['n' + ci] && !/^(lesson|act):/.test(c.on)) quest.note('きっかけ on', c.on), (s['n' + ci] = 1);
        return;
      }
      if (d > (c.r || 300) * D || !qIn(c.q, v)) return;
      if (did && c.say && !s.P[c.say.who]?.m.visible && !cast.near.some((q) => q.p.id === c.say.who && q.d < 35)) return; // 言う人がそばにいる時だけ
      const key = s.sp.q + '#' + ci;
      if (c.once === 'save' ? cueSaved[key] : c.once ? s.cueAt[ci] : now < (s.cueAt[ci] || 0)) return;
      s.cueAt[ci] = c.once ? 1 : now + (c.every || 60) * 1000;
      if (c.once === 'save') saves.setItem(cueKey, JSON.stringify(Object.assign(cueSaved, { [key]: 1 })));
      for (const f of [].concat(c.sfx || [])) bus.emit('sfx', { k: f, x: s.ox, z: s.oz });
      if (c.say) speak(s, c.say);
    });
  }
  done.clear();
  act.hidden = !actNow || talk.isOpen();
  if (actNow) act.textContent = actNow.x.label;
}
export const info = () => live.map((s) => ({ q: s.sp.q, v: quest.get(s.sp.q), parts: Object.fromEntries(Object.entries(s.P).map(([k, o]) => [k, { vis: o.m.visible, pos: o.m.userData.pos, tilt: o.cur.tilt, sink: o.cur.sink }])) }));
