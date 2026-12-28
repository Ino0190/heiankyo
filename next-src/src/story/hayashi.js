import { THREE, sin, cos, PI, min } from '../core/core.js';
import { scene } from '../presentation/scatter.js';
import { U } from '../environment/air.js';
/* 囃子：笛や踊りに、楽器を持って加わる人（今の版の heianInstrumentTick・heianMusicNotes）。人は yoru.js が呼んだ、近くにいた本人
   笛・笙の形は今の版のまま（長さは m に直した）。篳篥と鼓は、笙・笛と同じ材で新しく作った物。構えは素材「人」のしぐさ 8（吹く）・9（打つ） */
const LAC = 2759958,
  BAM = 12032606,
  GOLD = 9071148;
const mats = {},
  mat = (c) => (mats[c] ||= new THREE.MeshLambertMaterial({ color: c }));
const cyl = (a, b, h, n, c) => new THREE.Mesh(new THREE.CylinderGeometry(a, b, h, n), mat(c));
const put = (m, x, y, z, rx = 0, rz = 0) => (m.position.set(x, y, z), m.rotation.set(rx, 0, rz), m);
const MAKE = {
  fue() {
    const g = new THREE.Group();
    g.add(put(cyl(0.02, 0.02, 0.56, 10, LAC), 0, 0, 0, 0, PI / 2));
    for (let k = 0; k < 5; k++) g.add(put(cyl(0.0225, 0.0225, 0.016, 10, BAM), -0.22 + k * 0.11, 0, 0, 0, PI / 2));
    return g;
  },
  sho() {
    const g = new THREE.Group();
    g.add(cyl(0.095, 0.075, 0.09, 14, LAC));
    g.add(put(cyl(0.016, 0.02, 0.07, 8, LAC), 0, 0, -0.11, PI / 2)); // 吹き口
    for (let k = 0; k < 17; k++) {
      const a = (k / 17) * PI * 2,
        h = 0.3 + ((k * 7) % 5) * 0.042;
      g.add(put(cyl(0.0115, 0.0115, h, 6, BAM), cos(a) * 0.068, 0.045 + h / 2, sin(a) * 0.068));
    }
    g.add(put(new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.009, 6, 18), mat(GOLD)), 0, 0.21, 0, PI / 2));
    return g;
  },
  hichiriki() {
    const g = new THREE.Group();
    g.add(cyl(0.017, 0.022, 0.24, 10, LAC));
    for (let k = 0; k < 4; k++) g.add(put(cyl(0.024, 0.024, 0.012, 10, BAM), 0, -0.08 + k * 0.05, 0));
    g.add(put(cyl(0.008, 0.012, 0.07, 8, BAM), 0, 0.15, 0));
    return g;
  },
  tsuzumi() {
    const g = new THREE.Group();
    for (const s of [1, -1]) {
      g.add(put(cyl(s > 0 ? 0.075 : 0.032, s > 0 ? 0.032 : 0.075, 0.11, 16, LAC), 0, s * 0.058, 0));
      g.add(put(cyl(0.105, 0.105, 0.014, 20, 0xe8dcc0), 0, s * 0.12, 0), put(new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.007, 6, 20), mat(GOLD)), 0, s * 0.12, 0, PI / 2));
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * PI * 2;
      g.add(put(cyl(0.005, 0.005, 0.24, 5, 0xb5452c), cos(a) * 0.092, 0, sin(a) * 0.092)); // 調べ緒
    }
    return g;
  },
};
// 体の前での置き場所 [右, 上, 前]（身の丈1.6mの人の、口もと・肩）と、傾き
const AT = { fue: [-0.16, 1.27, 0.2, 0, 0], sho: [0, 1.14, 0.27, 0, 0], hichiriki: [0, 1.15, 0.27, -0.75, 0], tsuzumi: [-0.24, 1.36, 0.13, 0.5, 0.9] };
export const KINDS = { fue: 8, sho: 8, hichiriki: 8, tsuzumi: 9 };
// 音符
let tex = null;
function notes(g, up) {
  tex ||= ['♪', '♫', '♩'].map((ch) => {
    const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }),
      x = c.getContext('2d');
    x.font = '700 50px serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.lineWidth = 7;
    x.strokeStyle = 'rgba(60,34,16,.85)';
    x.strokeText(ch, 32, 34);
    x.fillStyle = '#ffe9b0';
    x.fillText(ch, 32, 34);
    return new THREE.CanvasTexture(c);
  });
  return [0, 1, 2].map((i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex[i], transparent: true, depthWrite: false, opacity: 0 }));
    s.renderOrder = 5;
    s.scale.setScalar(0.3);
    s.userData = { i, up };
    g.add(s);
    return s;
  });
}
function float(list, t) {
  for (const n of list) {
    const u = (t / 3.4 + n.userData.i / 3) % 1;
    n.material.opacity = sin(PI * u) * 0.95;
    n.position.set(sin(u * 5 + n.userData.i * 2.4) * 0.22 + (n.userData.i % 2 ? 1 : -1) * u * 0.3, n.userData.up + u * 1.3, cos(u * 4 + n.userData.i) * 0.2);
  }
}
// 自分の笛から出る音符。at＝笛の先（出さない時は null）
let mine = null;
export function sing(at, t) {
  if (!mine) {
    if (!at) return;
    scene.add((mine = new THREE.Group()));
    mine.userData.list = notes(mine, 0.1);
  }
  mine.visible = !!at;
  if (at) mine.position.copy(at), float(mine.userData.list, t);
}
const pool = []; // { kind, g, body, sing, k だれが持っているか }
export const players = () => pool.filter((q) => q.k);
// k（yoru.js の輪の人）に、楽器を持たせる
export function give(k, kind) {
  let q = pool.find((o) => !o.k && o.kind === kind);
  if (!q) {
    const g = new THREE.Group(),
      body = MAKE[kind]();
    body.traverse((m) => m.isMesh && (m.castShadow = true));
    g.add(body);
    scene.add(g);
    pool.push((q = { kind, g, body, sing: notes(g, 1.75) }));
  }
  q.k = k;
  k.tool = kind;
  const a = k.b.p.m.geometry.attributes.iW2;
  a.setX(0, KINDS[kind]);
  a.needsUpdate = true;
}
export function take() {
  for (const q of players()) {
    const a = q.k.b.p.m.geometry.attributes.iW2;
    a.setX(0, 0);
    a.needsUpdate = true;
    q.k.tool = q.k = null;
    q.g.visible = false;
  }
}
export function tick(t) {
  for (const q of pool) {
    const k = q.k;
    q.g.visible = !!k && k.b.p.m.visible;
    if (!q.g.visible) continue;
    const m = U.uBeat.value * PI,
      s = k.o.s || 1,
      [x, y, z, rx, rz] = AT[q.kind];
    q.g.position.set(k.x, k.b.p.v.y, k.z);
    q.g.rotation.y = k.yaw;
    q.g.scale.setScalar(s);
    q.body.position.set(x + 0.06 * sin(m), y + 0.02 * Math.abs(sin(m)), z);
    q.body.rotation.set(rx, 0, rz);
    float(q.sing, t);
  }
}
