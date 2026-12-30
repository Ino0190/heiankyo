import { THREE, sin, cos, hypot, min } from '../core/core.js';
import { scene } from '../presentation/scatter.js';
import { standY } from '../people/body.js';
import * as quest from './quest.js';
import * as clock from '../environment/clock.js';
import * as town from './town.js';
/* 頼みごとで変わる町の姿：一条の橋（割れた板 → 直している所 → 新しい板）、辻の家の残り火と水桶、西市の空き店に戻った売り子と客
   いつ出すかは台詞の束 L.town の showIf・hours・market のまま。形と色は今の版の heianTownBridge・heianTownThings のまま（ここの数は m に直した） */
const B = { x: 860.52, half: 4.5, z0: -721, z1: -709, rise: 0.5 },
  Z = (B.z0 + B.z1) / 2,
  // 西市で戸を閉じている店（今の版の heianTownStalls が選ぶ、市のまん中に近い3つ）[x, z, 向き]
  STALLS = [
    [-746.885, 3264.109, Math.PI],
    [-701.455, 3269.309, 0],
    [-701.455, 3330.971, 0],
  ];
let list = []; // { e 出す決まり, make, g }
const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
function box(g, w, h, d, x, y, z, m, rz = 0, rx = 0) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z);
  o.rotation.set(rx, 0, rz);
  o.castShadow = o.receiveShadow = true;
  g.add(o);
}
function bridge(kind) {
  const g = new THREE.Group(),
    top = standY(B.x, Z) - B.rise, // 反りのいちばん低い所
    y = (x) => top + B.rise * (1 - ((x - B.x) / B.half) ** 2),
    dark = mat(0x0c0907),
    old = mat(0x5e4834),
    white = mat(0xc9a26c),
    pale = mat(0xb88f5c);
  if (kind === 'broken') {
    box(g, 1, 0.04, 7, B.x - 0.1, y(B.x) + 0.02, Z, dark);
    box(g, 0.32, 0.07, 6, B.x - 0.54, y(B.x) + 0.11, Z - 0.3, old, 0.35, 0.1);
    box(g, 0.32, 0.07, 4.4, B.x + 0.36, y(B.x) + 0.09, Z + 0.8, old, -0.42, -0.12);
  } else if (kind === 'repair') {
    box(g, 0.4, 0.04, 7, B.x + 0.5, y(B.x) + 0.02, Z, dark);
    for (let i = 0; i < 3; i++) box(g, 0.3, 0.045, 7, B.x - 0.5 + i * 0.31, y(B.x) + 0.03, Z, i === 1 ? pale : white);
    const x = B.x + B.half + 2.2,
      z = Z + 7,
      gy = standY(x, z);
    for (let i = 0; i < 5; i++) box(g, 0.5, 0.1, 2.8, x, gy + 0.05 + i * 0.105, z, white);
  } else
    for (let k = 0, n = 30, w = (B.half * 2) / n; k < n; k++) {
      const x0 = B.x - B.half + w * k,
        m = x0 + w / 2;
      box(g, w - 0.035, 0.022, B.z1 - B.z0 - 1.2, m, y(m) + 0.03, Z, k % 2 ? white : pale, Math.atan2(y(x0 + w) - y(x0), w));
    }
  return g;
}
// 道饗祭の祭場：京の四隅の辻に、供え物の台と、四方に紙垂を下げた竿を立てる（今の版の heianBuildShrines の後ろ。6月と12月の26〜28日）
const CORNERS = [[-2224.02, -427.4], [2224.02, -427.4], [-2224.02, 3980.8], [2224.02, 3980.8]];
function michiae([x, z]) {
  const g = new THREE.Group(),
    y = standY(x, z),
    wood = mat(0xc9b48f),
    white = mat(0xf4f1e8),
    clay = mat(0xb07a52),
    green = mat(0x3f6a3a),
    put = (w, h, d, px, py, pz, m) => box(g, w, h, d, x + px, y + py, z + pz, m);
  put(1.6, 0.1, 0.7, 0, 0.7, 0, wood);
  for (const sx of [-0.7, 0.7]) for (const sz of [-0.28, 0.28]) put(0.08, 0.65, 0.08, sx, 0.33, sz, wood);
  for (const px of [-0.5, -0.15, 0.2, 0.5]) put(0.2, 0.12, 0.2, px, 0.81, 0, px > 0.4 ? green : clay);
  for (const sx of [-1.2, 1.2]) for (const sz of [-0.9, 0.9]) put(0.05, 1.2, 0.05, sx, 0.6, sz, wood), put(0.14, 0.3, 0.02, sx, 1.1, sz, white);
  return g;
}
function glow() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const c = cv.getContext('2d'),
    r = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, col] of [[0, 'rgba(255,170,90,1)'], [0.3, 'rgba(230,80,20,.8)'], [1, 'rgba(120,20,0,0)']]) r.addColorStop(at, col);
  c.fillStyle = r;
  c.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function thing(P) {
  const g = new THREE.Group(),
    x = P.x * 0.1,
    z = P.z * 0.1;
  g.position.set(x, standY(x, z), z);
  if (P.kind === 'ember') {
    const map = glow(),
      s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0xff9050, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })),
      p = new THREE.Mesh(new THREE.CircleGeometry(2.6, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, color: 0xff7a2a, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    s.position.y = 0.4;
    s.scale.setScalar(0.9);
    p.position.y = 0.05;
    g.add(s, p);
    g.userData.ember = s;
  } else {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.46, 14), mat(0x6b4a2c)),
      w = new THREE.Mesh(new THREE.CircleGeometry(0.29, 14).rotateX(-Math.PI / 2), mat(0x2e4652));
    b.position.y = 0.23;
    w.position.y = 0.43;
    b.castShadow = true;
    g.add(b, w);
  }
  return g;
}
// 店の台に並ぶ品（魚・荷・薬草）
function goods(kind, [x, z, r]) {
  const g = new THREE.Group();
  g.position.set(x, standY(x + sin(r), z + cos(r)), z); // 店の台の上（台は、店のまん中から前へ 1.5m まで）
  g.rotation.y = r;
  const put = (geo, c, px, py, pz, ry = 0) => {
    const m = new THREE.Mesh(geo, mat(c));
    m.position.set(px, py, pz);
    m.rotation.y = ry;
    m.castShadow = true;
    g.add(m);
  };
  for (let i = 0; i < 6; i++) {
    const px = -1.25 + i * 0.5,
      pz = 1.12 + (i % 2) * 0.12;
    if (kind === '魚') put(new THREE.SphereGeometry(1, 10, 6).scale(0.2, 0.05, 0.07), i % 3 ? 0x8fa0a8 : 0xb0776a, px, 0.12, pz, 0.3 * (i - 2));
    else if (kind === '薬') put(new THREE.ConeGeometry(0.12, 0.3, 7), i % 2 ? 0x5c7a3c : 0x8a8a4a, px, 0.17, pz);
    else if (i < 4) put(new THREE.BoxGeometry(0.46, 0.34, 0.4), i % 2 ? 0x9c7a4a : 0x86683e, -1 + i * 0.64, 0.19 + (i === 3 ? 0.02 : 0), 1.15, 0.1 * i);
  }
  put(new THREE.BoxGeometry(3.3, 0.03, 0.66), 0xb9a06a, 0, 0.015, 1.14);
  return g;
}
export function load(L) {
  for (const c of CORNERS) list.push({ e: { showIf: 'michiae' }, at: c, make: () => michiae(c) });
  for (const e of L.town || []) {
    if (e.bridge) list.push({ e: { showIf: e.showIf }, at: [B.x, Z], make: () => bridge(e.bridge) });
    for (const P of e.things || []) list.push({ e, at: [P.x * 0.1, P.z * 0.1], make: () => thing(P) });
    (e.stalls || []).forEach((s, i) => {
      const S = STALLS[i],
        out = (lx, lz) => ({ x: (S[0] + cos(S[2]) * lx + sin(S[2]) * lz) * 10, z: (S[1] - sin(S[2]) * lx + cos(S[2]) * lz) * 10 }),
        rule = { showIf: e.showIf, market: e.market, hours: e.hours };
      list.push({ e: rule, at: S, make: () => goods(s.goods, S) });
      // 売り子は、莚のうしろ。客は、その前に不ぞろいに立つ
      town.add([
        { id: e.id + '_mise' + i, ...rule, people: [{ ...s.seller, ...out(0.3, 0.35), face: S[2] }] },
        { id: e.id + '_kyaku' + i, ...rule, people: [[-1.1, 3.1, 0.2], [0.5, 3.4, -0.3], [1.7, 2.9, -0.5]].slice(0, i ? 3 : 2).map(([x, z, t], k) => ({ ...out(x, z), who: '客', name: '客', female: (i + k) % 2 === 0, robe: [0x7a3b3a, 0x3f5574, 0x6b6a45, 0x8c6a45, 0x4d4a55, 0x5a6d58, 0xa5603f, 0x7f5a8c][(i * 3 + k) % 8], face: S[2] + Math.PI + t })) },
      ]);
    });
  }
}
const inHours = (r, h) => !r || (r[0] <= r[1] ? h >= r[0] && h < r[1] : h >= r[0] || h < r[1]);
export function tick(now, eye) {
  const h = clock.now().hour;
  for (const q of list) {
    const near = hypot(q.at[0] - eye.x, q.at[1] - eye.z) < 220,
      on = near && (!q.e.showIf || quest.cond(q.e.showIf, { hour: h }) === true) && inHours(q.e.hours, h) && (!q.e.market || clock.on(q.e.market === 'westMarket' ? 'west' : 'east') === true);
    if (on && !q.g) scene.add((q.g = q.make()));
    if (!q.g) continue;
    q.g.visible = on;
    const s = q.g.userData.ember;
    if (on && s) s.material.opacity = 0.75 + 0.2 * sin(now / 210) * sin(now / 370);
  }
}
export const info = () => list.map((q) => [q.e.showIf, !!q.g?.visible]);
