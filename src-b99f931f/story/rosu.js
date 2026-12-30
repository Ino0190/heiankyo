import { THREE, sin, PI, min, max, hypot, abs } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
/* 羅城門の楼上の、小さな生き物と光：梁の巣に来る鳥、巣の下の布切れ、床を走る鼠、天井から落ちる雫、朝の光、夜の隅の暗がり。
   日ごとに居るかどうか・動きの速さは、今の版の heianLoft* のまま（場所は、新しい土台の部屋の寸法に合わせた）。日が変わると変わる */
const NEST = [-2, 5.94, -2.6], // 巣
  SEAT = [-1.86, 6, -2.16]; // 鳥のとまる、巣の手前のふち
const rand = (day, key) => {
  let h = 2166136261;
  for (const c of day + '|' + key) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
};
const canvas = (w, h, draw) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
let L = null;
const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
export function dress(s) {
  L = { s, rats: [], drips: [], beams: [], dark: [], bird: null };
  const add = (g, m, x, y, z, p = s) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    p.add(o);
    return o;
  };
  // 鳥：胴・頭・嘴・翼
  {
    const g = new THREE.Group(),
      b = lam(0x3a3128);
    g.position.set(...SEAT);
    g.scale.setScalar(0.9);
    add(new THREE.SphereGeometry(0.19, 16, 12), b, 0, 0.14, 0, g).scale.set(1, 0.85, 1.4);
    add(new THREE.SphereGeometry(0.11, 14, 10), b, 0, 0.25, 0.2, g);
    add(new THREE.ConeGeometry(0.035, 0.11, 8), lam(0xc8a050), 0, 0.24, 0.33, g).rotation.x = PI / 2;
    for (const e of [-1, 1]) add(new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshBasicMaterial({ color: 0x0c0a08 }), e * 0.075, 0.28, 0.27, g);
    add(new THREE.BoxGeometry(0.16, 0.025, 0.24), lam(0x2a2420), 0, 0.14, -0.34, g).rotation.x = -0.2;
    const wings = [-1, 1].map((e) => {
      const w = new THREE.Group();
      w.position.set(e * 0.12, 0.19, 0);
      add(new THREE.BoxGeometry(0.36, 0.02, 0.22), lam(0x2a2420), e * 0.18, 0, 0, w);
      g.add(w);
      return w;
    });
    s.add(g);
    L.bird = { g, wings, state: 'gone', day: -1, asked: false, t: 0 };
  }
  // 巣の下の布切れ
  {
    const g = new THREE.PlaneGeometry(0.6, 0.4, 8, 6).rotateX(-PI / 2),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, 0.015 + 0.03 * abs(sin(p.getX(i) * 11 + p.getZ(i) * 7)));
    g.computeVertexNormals();
    L.cloth = add(g, new THREE.MeshLambertMaterial({ color: 0xb8a878, side: THREE.DoubleSide }), -2.4, 0.01, -2.2);
    L.cloth.rotation.y = 0.5;
  }
  // 鼠：壁ぎわを行き来し、寄ると逃げて、しばらく隠れる
  for (const [a, b] of [[[-15.6, -3.55], [-9.4, -3.8]], [[8.2, 3.9], [2.8, 3.95]]]) {
    const g = new THREE.Group(),
      f = lam(0x5c5046);
    add(new THREE.SphereGeometry(0.075, 14, 10), f, 0, 0.07, 0, g).scale.set(0.85, 0.85, 1.5);
    const h = add(new THREE.SphereGeometry(0.045, 12, 8), f, 0, 0.09, 0.12, g);
    h.scale.z = 1.4;
    for (const e of [-1, 1]) add(new THREE.SphereGeometry(0.022, 8, 6), lam(0x8a7468), e * 0.035, 0.135, 0.1, g), add(new THREE.SphereGeometry(0.008, 6, 4), new THREE.MeshBasicMaterial({ color: 0x0a0806 }), e * 0.026, 0.105, 0.165, g);
    add(new THREE.CylinderGeometry(0.008, 0.004, 0.24, 6), lam(0x8a7468), 0, 0.04, -0.22, g).rotation.x = -PI / 2 + 0.12;
    s.add(g);
    L.rats.push({ g, h, a, b, u: 0.3, dir: 1, wait: 1, hide: 0, flee: false });
  }
  // 雫と水たまり
  for (const [x, z] of [[5.4, 1.4], [-8.2, 0.6]]) {
    const ring = add(new THREE.RingGeometry(0.05, 0.062, 28).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0xcfe0ea, transparent: true, opacity: 0, depthWrite: false }), x, 0.022, z),
      drop = add(new THREE.SphereGeometry(0.022, 8, 8), new THREE.MeshBasicMaterial({ color: 0xcfe0ea }), x, 6, z),
      pool = add(new THREE.CircleGeometry(0.34, 30).rotateX(-PI / 2), new THREE.MeshPhongMaterial({ color: 0x1c2226, specular: 0xbfd0da, shininess: 90, transparent: true, opacity: 0.55, depthWrite: false }), x, 0.018, z);
    drop.scale.y = 1.6;
    drop.visible = false;
    L.drips.push({ x, z, ring, drop, pool, t: -1, next: 1 + x * 0.1, rt: -1 });
  }
  // 朝の光の筋と、夜の隅の暗がり
  const beam = canvas(64, 256, (g, w, h) => {
      const q = g.createLinearGradient(0, 0, w, 0);
      q.addColorStop(0, 'rgba(255,236,190,0)');
      q.addColorStop(0.5, 'rgba(255,236,190,.95)');
      q.addColorStop(1, 'rgba(255,236,190,0)');
      g.fillStyle = q;
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'destination-in';
      const v = g.createLinearGradient(0, 0, 0, h);
      for (const [k, a] of [[0, 0], [0.3, 1], [0.75, 1], [1, 0]]) v.addColorStop(k, `rgba(0,0,0,${a})`);
      g.fillStyle = v;
      g.fillRect(0, 0, w, h);
    }),
    dk = canvas(128, 128, (g, w, h) => {
      const q = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      q.addColorStop(0, 'rgba(8,6,12,.85)');
      q.addColorStop(1, 'rgba(8,6,12,0)');
      g.fillStyle = q;
      g.fillRect(0, 0, w, h);
    });
  for (const [x, z, a] of [[-4.6, -0.6, 0.14], [4.4, -1, -0.06], [7.6, 0.8, 0.1]]) {
    const m = add(new THREE.PlaneGeometry(1.5, 6.2).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: beam, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), x, 0.03, z);
    m.rotation.y = a;
    L.beams.push(m);
  }
  for (const [x, z] of [[-14.3, -1.9], [14.3, -1.9], [14.3, 2.3], [-14.3, 2.3]]) L.dark.push(add(new THREE.PlaneGeometry(9.6, 8.4).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: dk, transparent: true, opacity: 0, depthWrite: false, fog: false }), x, 0.04, z));
}
export const cloth = () => !!L?.cloth.visible; // 布切れがあるか（調べるボタン yado.js）
let force = null; // 検査用
export const perch = () => (force = 1);
export function tick(dt, r) {
  if (!L) return;
  dt = min(dt, 0.1);
  const { day, hour: h } = clock.now(),
    B = L.bird;
  L.t = (L.t || 0) + dt;
  if (B.day !== day || force) {
    B.day = day;
    const home = force || (h >= 5 && h < 18 && rand(day, 'bird') < 0.55);
    force = null;
    B.state = home ? 'perch' : 'gone';
    B.asked = false;
    B.g.position.set(...SEAT);
    B.g.rotation.set(0, 0.4, 0);
    L.cloth.visible = rand(day, 'cloth') < 0.4;
  }
  B.g.visible = B.state !== 'gone';
  if (B.state === 'perch') {
    if (h < 5 || h >= 18.5) B.state = 'gone';
    B.g.children[1].position.x = sin(L.t * 0.7) > 0.6 ? 0.03 : 0;
    B.g.rotation.y = 0.4 + (sin(L.t * 0.37) > 0.3 ? 0.9 : 0) + sin(L.t * 1.9) * 0.05;
    B.wings.forEach((w, i) => (w.rotation.set(0, (i ? -1 : 1) * 1.35, 0))); // 翼はたたむ
    if (!B.asked && hypot(NEST[0] - r.x, NEST[2] - r.z) < 3.4) {
      B.asked = true;
      if (Math.random() < 0.45) (B.state = 'fly'), (B.t = 0), bus.emit('sfx', { k: 'habataki' }), bus.emit('notice', { t: '鳥が一羽、梁から飛び立った。' });
    }
  } else if (B.state === 'fly') {
    // 梁から下りて、北の破れから外へ
    B.t += dt / 1.9;
    const t = B.t;
    if (t >= 1.4) B.state = 'gone';
    B.g.position.set(SEAT[0] + 6 * t, SEAT[1] - 2.6 * sin(min(1, t) * PI * 0.5), SEAT[2] - 0.8 * t - 9 * max(0, t - 0.7) ** 1.4);
    B.g.rotation.y = PI / 2 + min(1, t) * 1.3;
    B.wings.forEach((w, i) => w.rotation.set(0, 0, (i ? 1 : -1) * sin(L.t * 24) * 0.9));
  }
  for (const q of L.rats) {
    if (q.hide > 0) {
      if ((q.hide -= dt) <= 0) (q.g.visible = true), (q.wait = 1.5);
      continue;
    }
    const ax = q.b[0] - q.a[0],
      az = q.b[1] - q.a[1],
      l = hypot(ax, az),
      x = q.a[0] + ax * q.u,
      z = q.a[1] + az * q.u;
    if (!q.flee && hypot(r.x - x, r.z - z) < 3.4) {
      q.flee = true;
      q.wait = 0;
      q.dir = (r.x - x) * ax + (r.z - z) * az > 0 ? -1 : 1;
      bus.emit('sfx', { k: 'nezumi' });
    }
    q.g.position.set(x, 0, z);
    q.g.rotation.y = Math.atan2(ax * q.dir, az * q.dir);
    if (q.wait > 0) {
      q.wait -= dt;
      q.h.position.y = 0.09 + max(0, sin(L.t * 16)) * 0.016; // 立ち止まって、鼻をひくつかせる
      continue;
    }
    q.u += ((q.dir * (q.flee ? 13 : 4.6)) / 2.4 / l) * dt;
    q.g.position.y = abs(sin(L.t * 28)) * 0.02;
    if (q.u >= 1 || q.u <= 0) {
      q.u = max(0, min(1, q.u));
      if (q.flee) (q.flee = false), (q.g.visible = false), (q.hide = 8 + Math.random() * 9);
      else (q.dir *= -1), (q.wait = 0.6 + Math.random() * 2.4);
    } else if (!q.flee && Math.random() < dt * 0.5) q.wait = 0.4 + Math.random() * 1.4;
  }
  const rain = clock.on('rain') === true;
  for (const d of L.drips) {
    d.pool.scale.setScalar(rain ? 1.25 : 0.85);
    if (d.t < 0) {
      if ((d.next -= dt) <= 0) (d.t = 0), (d.drop.visible = true);
    } else {
      d.t += dt;
      const y = 6 - 4.9 * d.t * d.t;
      if (y > 0.04) d.drop.position.y = y;
      else (d.drop.visible = false), (d.t = -1), (d.rt = 0), (d.next = rain ? 0.3 + Math.random() * 0.5 : 2.5 + Math.random() * 4.5), hypot(r.x - d.x, r.z - d.z) < 14 && bus.emit('sfx', { k: 'shizuku', v: 1 - hypot(r.x - d.x, r.z - d.z) / 18 });
    }
    if (d.rt >= 0) {
      const k = (d.rt += dt) / 0.7;
      d.ring.scale.setScalar(1 + k * 4);
      d.ring.material.opacity = k < 1 ? 0.5 * (1 - k) : 0;
      if (k >= 1) d.rt = -1;
    }
  }
  const m = h >= 5.5 && h < 9.5 && !rain ? sin((PI * (h - 5.5)) / 4) : 0,
    n = h < 5 || h > 19.5 ? 1 : h > 17.5 ? (h - 17.5) / 2 : h < 6.5 ? (6.5 - h) / 1.5 : 0;
  for (const b of L.beams) b.material.opacity = m * 0.3;
  for (const b of L.dark) b.material.opacity = n * 0.6;
}
export const info = () => L && { bird: L.bird.state, cloth: L.cloth.visible, rats: L.rats.map((q) => [+q.u.toFixed(2), q.hide > 0]), drips: L.drips.map((d) => +d.t.toFixed(2)) };
