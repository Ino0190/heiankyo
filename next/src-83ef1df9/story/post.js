import { THREE, hypot } from '../core/core.js';
import { col } from '../core/core.js';
import { bodies, nearShape, childShape, standY, variants } from '../people/body.js';
import * as talk from './talk.js';
/* 持ち場の人：港・射場・独楽の童のように、決まった場所で働く・遊ぶ名前のない人を1人ずつ作る。形と色は body.js
   o＝{ key, type（官・庶・女・童）, robe, name, lines（話しかけた時のひとこと）, v } */
let L = null,
  n = 0;
const all = [];
export const load = (lines) => {
  L = lines;
  talk.source(() => all.filter((p) => p.on));
};
// 今の版の台詞から、その仕草（life）とその役の人の言葉を集める
export const lines = (life, who) => L.say.filter((s) => [].concat(s.life || []).includes(life) && (!who || [].concat(s.who).includes(who)) && !s.if && !s.when).map((s) => s.t);
export const dialog = (id) => L.dialogs.find((d) => d.id === id); // 今の版の会話を、名前で
export function make(o) {
  const kid = o.type === '童',
    m = bodies(kid ? childShape() : nearShape(o.type, (o.i ?? n++) % variants(o.type)), 1),
    c = col(o.robe),
    a = m.geometry.attributes,
    size = kid ? 0.72 : 1;
  a.iW.set([0, 1, (n * 0.37) % 1, 1]);
  a.iC.set([c.r, c.g, c.b, 3]);
  m.visible = false;
  const v = new THREE.Vector3(),
    p = {
      key: 'post' + n++, who: o.who || o.name, name: o.name, tags: new Set(['any']), on: false, v, m, yaw: 0, size, up: kid ? 1.25 : 2,
      pos: () => v,
      hidden: () => !m.visible,
      open: o.open || (() => talk.begin(p, { id: p.key, title: o.name, start: 's', nodes: { s: { t: o.lines, end: true } } })),
    };
  all.push(p);
  return p;
}
const Q = new THREE.Quaternion(),
  UP = new THREE.Vector3(0, 1, 0),
  S = new THREE.Vector3(),
  M = new THREE.Matrix4();
export function show(p, on) {
  p.on = p.m.visible = on;
}
// 置く。speed＝歩いている速さ（足だけが動く。0 は立ち止まり）
export function put(p, x, z, yaw, speed = 0, y = standY(x, z)) {
  p.v.set(x, y, z);
  p.yaw = yaw;
  p.m.setMatrixAt(0, M.compose(p.v, Q.setFromAxisAngle(UP, yaw), S.setScalar(p.size)));
  p.m.instanceMatrix.needsUpdate = true;
  p.m.computeBoundingSphere();
  const w = p.m.geometry.attributes.iW;
  if (w.array[0] !== speed) (w.array[0] = speed), (w.needsUpdate = true);
}
// 折れ線の上の、始めから s 進んだ所と向き
export function along(P, s) {
  for (let i = 1; i < P.length; i++) {
    const [ax, az] = P[i - 1],
      [bx, bz] = P[i],
      l = hypot(bx - ax, bz - az);
    if (s <= l || i === P.length - 1) {
      const k = Math.min(1, s / l);
      return [ax + (bx - ax) * k, az + (bz - az) * k, Math.atan2(bx - ax, bz - az)];
    }
    s -= l;
  }
}
export const length = (P) => P.slice(1).reduce((s, q, i) => s + hypot(q[0] - P[i][0], q[1] - P[i][1]), 0);
