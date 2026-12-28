import { THREE, sin, cos, hypot, col } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import { dress } from '../environment/air.js';
import { base } from '../presentation/materials.js';
import { Mesh3 } from '../presentation/mesh.js';
import { scene } from '../presentation/scatter.js';
import { standY } from '../people/body.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
import { baleShape } from './bale.js';
/* 拾う・運ぶ：頼みごとの荷（板・薪・石）と、落とした品。置き場所と条件は今の版の HEIAN_LINES.town（lift・deliver・pickup）のまま（0.1m 単位）
   荷は「持つ」で持ち、届け先に着くと下ろす。途中で置いてもよい。品は、そばを通ると拾える
   持っている荷は保存しない：開き直すと、頼みごとの進みに合わせて元の場所に戻る */
const D = 0.1,
  DRAW = 120,
  REACH = 2.6;
const MATS = dress(base(), { paint: 'C*=.78+.4*vn(vec2(vL.x+vL.z,vL.y)*5.);' });
// 形：[作り方, 名, 半分の高さ(m), 色]
const KIND = {
  plank: { ja: '檜の板', color: 0xd6be8e, half: 0.07, make: (m, k) => m.box(0, -0.07, 0, 2.4, 0.14, 0.6, k, 0, 'nsewtb') },
  firewood: {
    ja: '薪の束',
    color: 0x8a6a4c,
    half: 0.26,
    make: (m, k) => {
      // 割った薪を7本、束にする
      for (const [y, z] of [[0, 0], [0.16, 0.09], [0.16, -0.09], [-0.16, 0.09], [-0.16, -0.09], [0, 0.18], [0, -0.18]]) m.box(0, y - 0.075, z, 1.1, 0.15, 0.15, k, 0, 'nsewtb');
      for (const x of [-0.35, 0.35]) m.box(x, -0.25, 0, 0.05, 0.5, 0.56, col(0xc9b27a), 0, 'nsewtb');
    },
  },
  bale: { ja: '俵', half: 0.4, small: 0.6, whole: () => shape(baleShape(), true) },
  stone: { ja: '石', color: 0x8a857a, half: 0.3, geo: () => new THREE.IcosahedronGeometry(0.38, 2).scale(1.25, 0.8, 1) },
};
const shape = (g, own) => {
  // 出来合いの形に、素材が読む値を足す
  const n = g.attributes.position.count;
  g.setAttribute('aM', new THREE.BufferAttribute(new Float32Array(n), 1));
  if (!own) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  return g;
};
function mesh(g, color) {
  const m = new THREE.Mesh(g, color == null ? MATS : MATS.clone());
  if (color != null) {
    Object.assign(m.material, { onBeforeCompile: MATS.onBeforeCompile, customProgramCacheKey: MATS.customProgramCacheKey });
    m.material.color.set(color);
  }
  m.castShadow = m.receiveShadow = true;
  m.visible = false;
  scene.add(m);
  return m;
}
const loads = [], // 荷 { key, kind, home, x, z, ry, when(), to, onHold, m }
  drops = []; // 落とした品 { P, when, list:[{x,z,got,m}] }
const told = (t) => bus.emit('notice', { t });
let held = null,
  near = null;
const btn = document.createElement('button');
btn.id = 'liftBtn';
btn.hidden = true;
btn.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(248px + env(safe-area-inset-bottom));min-height:48px;padding:0 22px;background:#6b5a2e;border-radius:24px;font-size:18px;box-shadow:0 2px 12px rgba(0,0,0,.35)';
document.body.append(btn);
btn.onclick = () => act();
addEventListener('keydown', (e) => {
  if (e.code === 'KeyR' && !e.repeat && !btn.hidden && e.target.tagName !== 'INPUT') act();
});
const cond = (c) => !c || quest.cond(c, { hour: clock.now().hour }) === true;
export function load(L) {
  for (const e of L.town || []) {
    const when = () => cond(e.showIf) && quest.timeOK(e);
    if (e.lift) loads.push({ key: e.id, kind: e.lift.kind, x: e.lift.x * D, z: e.lift.z * D, ry: e.lift.ry || 0, when, to: e.deliver, q: /q:(\w+)/.exec(e.showIf || '')?.[1] });
    if (e.pickup) drops.push({ P: e.pickup, when, q: /q:(\w+)/.exec(e.showIf || '')?.[1], list: null });
  }
  // 溝に落ちた石（今の版では、別のプログラムが置いている）。持ち上げれば済む
  loads.push({ key: 'dobu', kind: 'stone', x: 394.5, z: 2625.8, ry: 0.6, when: () => quest.get('dobu_ishi') === 1, q: 'dobu_ishi', onHold: 'dobu_ishi=2', msg: '石を持ち上げた。溝の水が流れ出した' });
  for (const o of loads) o.home = [o.x, o.z, o.ry];
}
const ground = (x, z) => Y(x, z) + floorAt(x, z);
let eyeNow = null;
function act() {
  if (held) {
    // 目の前に置く
    const e = eyeNow;
    Object.assign(held, { x: e.x - sin(e.yaw) * 1.5, z: e.z - cos(e.yaw) * 1.5, ry: e.yaw });
    told(KIND[held.kind].ja + 'を置いた');
    held = null;
  } else if (near) {
    held = near;
    told(held.msg && quest.get(held.q) === 1 ? held.msg : KIND[held.kind].ja + 'を持った');
    if (held.onHold) quest.set(held.onHold);
  }
}
export function tick(eye, cam) {
  eyeNow = eye;
  near = null;
  let nd = REACH;
  for (const o of [...loads]) {
    const mine = held === o,
      on = mine || o.when() || (o.onHold && o.used && hypot(o.x - eye.x, o.z - eye.z) < DRAW);
    if (mine && o.onHold) o.used = true;
    if (!on) {
      if (o.m) o.m.visible = false;
      continue;
    }
    const K = KIND[o.kind],
      d = hypot(o.x - eye.x, o.z - eye.z);
    if (!mine && d > DRAW) {
      if (o.m) o.m.visible = false;
      continue;
    }
    if (!o.m) {
      if (K.whole) o.m = mesh(K.whole());
      else if (K.geo) o.m = mesh(shape(K.geo()), K.color);
      else {
        const b = new Mesh3();
        K.make(b, col(K.color));
        o.m = mesh(b.geo());
      }
    }
    o.m.visible = true;
    if (mine) {
      // 胸の前に抱える。見上げ・見下ろしには付いてこない
      const f = 1.5;
      o.m.scale.setScalar(K.small || (o.kind === 'stone' ? 0.62 : 0.85)); // 前が見えるように、少し小さく低く
      o.m.position.set(cam.position.x - sin(eye.yaw) * f, cam.position.y - 0.95, cam.position.z - cos(eye.yaw) * f);
      o.m.rotation.set(0, eye.yaw, 0);
      const T = o.to;
      if (T && o.when() && hypot(T.x * D - eye.x, T.z * D - eye.z) < (T.r || 120) * D) {
        held = null;
        if (T.done) {
          drop(o);
          T.done();
          continue;
        }
        quest.set(T.set);
        if (T.msg) told(T.msg);
        [o.x, o.z, o.ry] = o.home; // 届けたら、条件が外れて見えなくなる。やり直しのために元の場所へ
      }
    } else {
      o.m.position.set(o.x, standY(o.x, o.z) + K.half * (o.key === 'dobu' && !o.used ? 0.4 : 1), o.z);
      o.m.rotation.set(0, o.ry, 0);
      o.m.scale.setScalar(1);
      if (d < nd) (nd = d), (near = o);
    }
  }
  for (const g of drops) {
    const on = g.when(),
      P = g.P,
      n = P.n || 3;
    if (on && !g.list) {
      const got = quest.get(P.q);
      g.list = Array.from({ length: n }, (_, i) => {
        const a = i * 2.3 + 0.6,
          r = (14 + i * 8) * D,
          b = new Mesh3();
        b.box(0, 0, 0, 0.55, 0.09, 0.24, col(P.color ?? 0xb39164), 0, 'nsewtb');
        const m = mesh(b.geo());
        m.rotation.y = a;
        return { x: P.x * D + sin(a) * r, z: P.z * D + cos(a) * r, got: i < got, m };
      });
    }
    for (const it of g.list || []) {
      it.m.visible = on && !it.got && hypot(it.x - eye.x, it.z - eye.z) < DRAW;
      if (!it.m.visible) continue;
      it.m.position.set(it.x, standY(it.x, it.z) + 0.01, it.z);
      if (eye.fly || hypot(it.x - eye.x, it.z - eye.z) > (P.r || 20) * D) continue;
      it.got = true;
      const k = quest.get(P.q) + 1;
      quest.set(P.q + '=' + k);
      quest.give(P.item);
      told(k >= n ? P.done || P.item + 'を全部拾った' : `${P.item}を拾った（${k}/${n}）`);
    }
  }
  btn.hidden = talk.isOpen() || eye.fly || !(held || near);
  if (!btn.hidden) btn.textContent = held ? KIND[held.kind].ja + 'を置く' : KIND[near.kind].ja + 'を持つ';
}
// 一覧（questlist.js）用：その頼みごとで、いま取りに行く物・届ける先
export function hint(id) {
  const o = loads.find((q) => q.q === id && q.when());
  if (o) {
    if (held === o && o.to) return { text: KIND[o.kind].ja + 'を届ける', x: o.to.x * D, z: o.to.z * D };
    return { text: KIND[o.kind].ja + 'を持ち上げる', x: o.x, z: o.z };
  }
  const g = drops.find((q) => q.q === id && q.when() && quest.get(q.P.q) < (q.P.n || 3));
  return g ? { text: g.P.item + 'を拾う', x: g.P.x * D, z: g.P.z * D } : null;
}
// 頼みごとの外の荷（荷揚げの俵 niage.js）。その場で持たせる。to＝{ x, z, r（どれも0.1m単位）, done() }
export function take(kind, to) {
  const o = { key: kind, kind, x: 0, z: 0, ry: 0, home: [0, 0, 0], when: () => true, to };
  loads.push(o);
  return (held = o);
}
export function drop(o) {
  if (held === o) held = null;
  if (o.m) o.m.removeFromParent();
  if (loads.includes(o)) loads.splice(loads.indexOf(o), 1);
}
export const holding = () => held?.kind || null;
export const info = () => ({ held: held?.key, loads: loads.map((o) => [o.key, o.when(), o.x, o.z]), drops: drops.map((g) => [g.when(), g.list?.map((i) => [i.x, i.z, i.got])]) });
