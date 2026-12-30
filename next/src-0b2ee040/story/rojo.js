import { saves } from '../core/save.js';
import { THREE, sin, cos, hypot, min, max, floor, PI, hash } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import { eye } from '../player/controls.js';
import * as talk from './talk.js';
import { tagsAt } from './voices.js';
/* 羅城門の楼上（宿の部屋）に来る人と、部屋にいる人との会話、楼上の音と眺め。
   老婆（夜）と老人（昼）の、来る時刻・日ごとの割合・立つ所・台詞は、今の版のまま（HEIAN_LOFT_VIS と quests/rajo-loft.js）。
   姿は、今の版の寸法と色をもとに、目の高さで見ても人に見えるように、目鼻・手・腰の曲がりを足した
   今の版と違う所：初めての1回は、割合を引かずに必ず来る。老人の立つ所は、藁の山に重ならないように 1.8m 西へ寄せた */
const VIS = {
  baba: { who: '老婆', name: '老婆', dialog: 'rajo-loft-baba', spots: [[4.2, -3, 0], [-5.8, 1.8, 140]], ok: (h) => h >= 20 || h < 4, chance: 0.34, delay: [8, 18], stay: 150 },
  roujin: { who: '老人', name: '老人', dialog: 'rajo-loft-roujin', spots: [[6.2, -3.1, 180]], ok: (h) => h >= 9 && h < 16, chance: 0.2, delay: [6, 14], stay: 200 },
};
// 部屋にもとからいて、起きている人（寝ている人には話しかけない）
const MATES = { rajo: [['旅人', 11.2, -2]], ichi: [['人夫', 5.5, -4], ['人夫', 6, 2.5]] };
const LOOK = { N: '朱雀大路が、都の奥へまっすぐ延びている。', S: '門の向こうには、京の外の道が続いている。' };
const KEY = 'heian2-rojo',
  met = JSON.parse(saves.getItem(KEY) || '{}');
const lam = (c) => new THREE.MeshLambertMaterial({ color: c, transparent: true, opacity: 0 });

// ── 姿 ──（単位 0.1m。最後に 0.1 倍する）
function figure(kind) {
  const g = new THREE.Group(),
    baba = kind === 'baba',
    top = new THREE.Group(), // 上半身。老婆は前へ曲げる
    mk = (geo, c, x, y, z, p = top) => {
      const m = new THREE.Mesh(geo, lam(c));
      m.position.set(x, y, z);
      p.add(m);
      return m;
    },
    ball = (r, c, x, y, z, sx = 1, sy = 1, sz = 1, p = top) => {
      const m = mk(new THREE.SphereGeometry(r, 16, 12), c, x, y, z, p);
      m.scale.set(sx, sy, sz);
      return m;
    },
    lathe = (pts, c, p = top) => mk(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 20), c, 0, 0, 0, p);
  g.add(top);
  if (baba) {
    // 衣：裾は床へ落ち、背が丸い
    lathe([[5.4, 0], [5.1, 1.2], [4.5, 4], [3.9, 6.4], [3.5, 8], [2.6, 9.4], [1.1, 10]], 0x5a4a3c, g);
    lathe([[5.55, 0], [5.45, 0.5], [5.2, 0.6]], 0x43362c, g);
    ball(3.4, 0x5a4a3c, 0, 7.6, -0.5, 1, 0.92, 0.95, g);
    top.position.set(0, 0, 1.1);
    top.rotation.x = 0.16;
    ball(2.1, 0xc79a78, 0, 10.8, 0.6, 0.94, 1.06, 0.98);
    mk(new THREE.SphereGeometry(2.55, 18, 12, 0, PI * 2, 0, PI * 0.56), 0xcfc4a0, 0, 11.2, 0.1).rotation.x = -0.42; // 頭巾
    for (const s of [-1, 1]) {
      ball(1.1, 0xcfc4a0, s * 1.75, 9.6, -0.1, 0.5, 1.5, 1); // 頭巾の垂れ
      ball(0.62, 0xd9d6cc, s * 1.05, 11.75, 1.95, 1.2, 0.7, 0.5); // 額の白髪
      ball(0.2, 0x1c1614, s * 0.72, 10.85, 2.62, 1.25, 0.8, 0.6);
      mk(new THREE.BoxGeometry(0.6, 0.07, 0.06), 0xb48866, s * 0.74, 10.42, 2.56).rotation.z = s * 0.25; // 目の下のしわ
      const a = mk(new THREE.CylinderGeometry(0.95, 1.35, 4.4, 12), 0x5a4a3c, s * 2.7, 7.4, 2.1); // 袖
      a.rotation.set(-0.95, 0, s * -0.42);
      ball(0.62, 0xc79a78, s * 1.75, 6.9, 4.3);
    }
    ball(0.3, 0xb98867, 0, 10.4, 2.72, 0.8, 1.2, 1);
    mk(new THREE.BoxGeometry(0.95, 0.11, 0.1), 0x7c4a3a, 0, 9.72, 2.5);
    // 抱えた古い布と、手の櫛
    const c = mk(new THREE.BoxGeometry(5, 1.5, 2.6, 6, 1, 1), 0xb8b090, 0, 6.2, 3.7);
    c.rotation.x = 0.15;
    mk(new THREE.BoxGeometry(4.6, 0.5, 2.4), 0x8f8464, 0.2, 7.05, 3.7).rotation.set(0.15, 0.08, 0);
    mk(new THREE.BoxGeometry(2, 0.35, 0.3), 0x2a1a12, 2.2, 7.8, 4.8);
    for (let i = 0; i < 9; i++) mk(new THREE.BoxGeometry(0.1, 0.75, 0.2), 0x2a1a12, 1.35 + i * 0.21, 7.35, 4.8);
  } else {
    lathe([[5.2, 0], [4.9, 1.4], [4.2, 5], [3.5, 8.4], [3.2, 9.8], [2.2, 11], [1, 11.5]], 0x6a6a58, g);
    lathe([[5.35, 0], [5.25, 0.5], [5, 0.6]], 0x4c4c40, g);
    lathe([[3.95, 6.3], [4, 6.6], [3.85, 6.9]], 0x3c3a30, g); // 帯
    ball(2.1, 0xe0c4a4, 0, 12.6, 0.3, 0.95, 1.06, 0.98);
    mk(new THREE.SphereGeometry(2.32, 18, 12, 0, PI * 2, 0, PI * 0.5), 0xe8e4dc, 0, 13, -0.15).rotation.x = -0.45; // 白髪
    ball(0.75, 0xe8e4dc, 0, 15.3, -0.5, 1, 1.25, 1); // 髻
    for (const s of [-1, 1]) {
      ball(0.2, 0x1c1614, s * 0.72, 12.75, 2.3, 1.2, 0.85, 0.6);
      mk(new THREE.BoxGeometry(0.95, 0.24, 0.2), 0xe8e4dc, s * 0.75, 13.3, 2.2).rotation.z = s * -0.18; // 眉
      ball(0.5, 0xe8e4dc, s * 1.9, 12.3, 0.4, 0.5, 1.3, 1);
    }
    ball(0.32, 0xd2a88a, 0, 12.3, 2.42, 0.8, 1.2, 1);
    mk(new THREE.ConeGeometry(1.1, 3.2, 14), 0xe8e4dc, 0, 10.2, 1.75).rotation.x = PI - 0.12; // 白い髭
    mk(new THREE.BoxGeometry(1.5, 0.3, 0.3), 0xe8e4dc, 0, 11.75, 2.3);
    // 右手は杖、左手は袖の中
    const a = mk(new THREE.CylinderGeometry(1, 1.5, 5, 12), 0x6a6a58, 3.7, 8.7, 1.1);
    a.rotation.set(-0.45, 0, 0.75);
    ball(0.65, 0xe0c4a4, 5.2, 7.6, 2);
    const b = mk(new THREE.CylinderGeometry(1, 1.5, 5, 12), 0x6a6a58, -3.1, 8, 1.4);
    b.rotation.set(-0.7, 0, -0.35);
    ball(0.6, 0xe0c4a4, -2, 6.4, 3.3);
    mk(new THREE.CylinderGeometry(0.3, 0.26, 15, 8), 0x6e4c2e, 5.2, 7.5, 2, g);
    ball(0.48, 0x5a3c22, 5.2, 15, 2, 1, 1, 1, g);
  }
  g.scale.setScalar(0.1);
  g.visible = false;
  return g;
}

// ── 来る・去る ──
let R = null; // いまの部屋 { id, s（場面）, blocks, people, v, at, … }
export function enter(id, s, blocks, door) {
  const tags = tagsAt(door.x, door.z);
  R = {
    id, s, blocks,
    t: 0,
    v: {},
    look: { side: null, t: 0, done: {} },
    say: 6,
    air: 3,
    mates: (MATES[id] || []).map(([who, x, z], i) => body({ key: `yado_${id}${i}`, who, name: who, plain: true, tags }, x, id === 'ichi' && z < -2 ? 0.7 : 0, z)),
  };
}
const body = (o, x, y, z) => {
  const p = new THREE.Vector3(x, y, z);
  return Object.assign(o, { pos: () => p, hidden: () => false });
};
export function leave() {
  if (!R) return;
  for (const k in R.v) {
    if (R.v[k].on) gone(R.v[k]);
    if (R.v[k].g) R.s.remove(R.v[k].g);
  }
  R = null;
}
function come(k, v, day, r) {
  const C = VIS[k],
    far = C.spots.filter((q) => hypot(q[0] - r.x, q[1] - r.z) >= 3), // 目の前には現れない
    s = far[floor(hash(day, 4.1) * far.length)];
  if (!s) return;
  if (!v.g) R.s.add((v.g = figure(k)));
  v.g.position.set(s[0], 0, s[1]);
  v.yaw = v.g.rotation.y = (s[2] * PI) / 180;
  v.g.visible = v.on = true;
  v.t = 0;
  v.block = [s[0] - 0.6, s[0] + 0.6, s[1] - 0.6, s[1] + 0.6];
  R.blocks.push(v.block);
  v.p = body({ key: 'rojo_' + k, who: C.who, name: C.name, dialog: C.dialog, tags: new Set(['interior_yado_rajo']) }, s[0], 0, s[1]);
  if (k === 'baba') bus.emit('sfx', { k: 'kinu' });
  met[k] = (met[k] || 0) + 1;
  saves.setItem(KEY, JSON.stringify(met));
}
function gone(v) {
  v.on = false;
  R.blocks.splice(R.blocks.indexOf(v.block), 1);
  v.p = null;
}
talk.indoor(() => (R ? [...Object.values(R.v).flatMap((v) => (v.p ? [v.p] : [])), ...R.mates] : []));
let force = null; // 検査用
export const call = (k) => (force = k);
let lines = null;
export const load = (L) => (lines = L.say.filter((s) => s.at === 'interior_yado_rajo'));

// 毎フレーム（yado.js）。r＝部屋の中の位置と向き
export function tick(dt, r, yaw, asleep) {
  if (!R) return;
  R.t += dt;
  const n = clock.now(),
    busy = talk.isOpen();
  if (busy) aim(dt, r);
  if (R.id === 'rajo') {
    for (const k in VIS) {
      const C = VIS[k],
        v = (R.v[k] ||= { on: false, fade: 0, done: -1 }),
        seed = k === 'baba' ? 1.3 : 2.9;
      if (!v.on) {
        const wait = C.delay[0] + hash(n.day, seed + 5) * (C.delay[1] - C.delay[0]);
        if (!asleep && !busy && (force === k || (C.ok(n.hour) && v.done !== n.day && (!met[k] || hash(n.day, seed) < C.chance) && R.t > wait))) come(k, v, n.day, r);
      } else {
        v.t += dt;
        if (!busy && force !== k && (asleep || !C.ok(n.hour) || v.t > C.stay)) (v.done = n.day), gone(v);
      }
      if (!v.g) continue;
      const f = v.on ? min(1, v.fade + dt / 2.4) : max(0, v.fade - dt / 1.6);
      if (f !== v.fade) {
        v.fade = f;
        v.g.traverse((o) => {
          if (!o.isMesh) return;
          o.material.opacity = f;
          if (o.material.transparent !== f < 1) (o.material.transparent = f < 1), (o.material.needsUpdate = true);
        });
        if (!f && !v.on) v.g.visible = false;
      }
      // 話している間だけ、ゆっくりこちらを向く。ふだんは、わずかに揺れる
      const near = busy && v.on && hypot(r.x - v.g.position.x, r.z - v.g.position.z) < 4,
        to = near ? Math.atan2(r.x - v.g.position.x, r.z - v.g.position.z) : v.yaw,
        d = Math.atan2(sin(to - v.g.rotation.y), cos(to - v.g.rotation.y));
      v.g.rotation.y += d * min(1, dt * 1.6);
      v.g.children[0].rotation.z = sin(R.t * 0.7) * 0.012;
    }
    // ひとりごと
    const v = Object.values(R.v).find((q) => q.on && q.fade === 1);
    if (v && !busy && !asleep && (R.say -= dt) < 0) {
      R.say = 16 + hash(R.t) * 16;
      const l = lines?.filter((s) => s.who === v.p.who);
      if (l?.length) talk.bubble(v.p, l[floor(Math.random() * l.length)].t);
    }
    gaze(dt, r, yaw, busy || asleep);
  }
  if ((R.air -= dt) < 0) {
    R.air = 8 + Math.random() * 12;
    if (n.hour >= 5 && n.hour < 9) bus.emit('sfx', { k: 'kotori' });
    else if ((n.hour >= 20 || n.hour < 4) && R.id === 'rajo') bus.emit('sfx', { k: 'kaze' });
  }
}
// 話している間、相手の顔が会話の窓に隠れない向きへ、目をゆっくり向ける
const HEAD = { 老婆: 1.15, 老人: 1.3, 旅人: 1.05, 人夫: 1.05 };
function aim(dt, r) {
  const p = talk.partner(),
    q = p?.pos();
  if (!q || HEAD[p.who] == null) return;
  const d = max(0.9, hypot(q.x - r.x, q.z - r.z)),
    k = min(1, dt * 2.5),
    y = Math.atan2(r.x - q.x, r.z - q.z);
  eye.yaw += Math.atan2(sin(y - eye.yaw), cos(y - eye.yaw)) * k;
  eye.pitch += (Math.atan2(q.y + HEAD[p.who] - r.y - 1.6, d) - 0.24 - eye.pitch) * k;
}
// 北の破れ・南の戸口から外を眺めた時の一言（部屋に入るたび、1度ずつ）
function gaze(dt, r, yaw, busy) {
  const L = R.look,
    fz = -cos(yaw),
    side = r.z < -2.6 && r.x > 0 && r.x < 10 && fz < -0.4 ? 'N' : r.z > 2.6 && Math.abs(r.x) < 2.4 && fz > 0.4 ? 'S' : null;
  if (side !== L.side || busy) return void ((L.side = side), (L.t = 0));
  if (!side || L.done[side] || (L.t += dt) < 1.5) return;
  L.done[side] = 1;
  bus.emit('notice', { t: LOOK[side] });
}
export const info = () => R && { id: R.id, met, t: +R.t.toFixed(1), v: Object.fromEntries(Object.entries(R.v).map(([k, v]) => [k, [v.on, +v.fade.toFixed(2)]])) };
