import { furnish } from './shitsurai.js';
import { saves } from '../core/save.js';
import { THREE, sin, cos, hypot, clamp, lerp, min, max, PI, gunzip } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import { eye } from '../player/controls.js';
import * as talk from './talk.js';
import * as yado from './yado.js';
import { worship } from './shigusa.js';
/* お堂と御殿の中：東寺の金堂と五重塔（初層）、大極殿、中納言家の邸に入って歩く。仏の前で手を合わせ、中の人と話せる。
   形・置き場所・当たり・仏ごとの文は、今の版の「屋内」のまま（data/odou は tools/export_odou.mjs が書き出す）。仏像の並びは、今の版の注のとおり、後の世の安置に倣った推定。
   今の版は上から見下ろすので、天井も屋根も無い。目の高さで歩くので、天井・屋根・庭の向こうの塀と山をここで足した。入口と、入れる条件（中納言家は、家司に長屋を借りた人だけ）も今の版のまま */
const KEY = 'heian2-odou',
  seen = JSON.parse(saves.getItem(KEY) || '{}');
const PLACES = {
  kondo: { ground: 0, step: 0.5, roof: 'ita', view: 46 },
  goju: { ground: 0, step: 0.5, roof: 'ita', view: 40 },
  daigokuden: { ground: 0.9, step: 0.5, at: [0.7, 160, 13], roof: null, view: 70 },
  chunagon: { shared: true, ok: () => yado.has('tei') },
};
const NO = ['主のお許しのない方を、邸の内へお入れするわけにはまいりませぬ', 'どちらさまのご紹介で？ お名のない方は、ここまでに'];
let D = null,
  names = {},
  I = null,
  near = null,
  busy = false,
  holy = null;
const built = {};
let estateHall = null, inEstate = false;
document.head.insertAdjacentHTML(
  'beforeend',
  `<style>#odouDoor{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(248px + env(safe-area-inset-bottom));min-height:48px;padding:0 22px;background:#5b4a7a;border-radius:24px;font-size:18px;white-space:nowrap;box-shadow:0 2px 12px rgba(0,0,0,.35)}
#odouKeys{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(76px + env(safe-area-inset-bottom));display:flex;gap:8px;z-index:4}#odouKeys button{min-height:48px;padding:0 18px;border-radius:24px;background:rgba(30,18,14,.88);white-space:nowrap}
#odouDoor[hidden],#odouKeys[hidden],#odouKeys button[hidden]{display:none}body.indoors #odouDoor{display:none}@media (max-width:600px){#odouDoor{left:calc(50% - 65px);padding:0 16px;font-size:16px}}</style>`,
);
const doorBtn = document.createElement('button'),
  keys = document.createElement('div');
doorBtn.id = 'odouDoor';
doorBtn.hidden = keys.hidden = true;
keys.id = 'odouKeys';
keys.innerHTML = '<button>外へ出る</button><button hidden>手を合わせる</button>';
document.body.append(doorBtn, keys);
const [outBtn, prayBtn] = keys.children;
doorBtn.onclick = () => enter(near);
outBtn.onclick = () => leave();
prayBtn.onclick = () => {
  if (!holy) return;
  bus.emit('sfx', { k: 'act.pray' });
  bus.emit('deed', { k: 'pray' });
  worship({ ...holy, tera: true });
};
addEventListener('keydown', (e) => {
  if (e.repeat || e.target.tagName === 'INPUT' || talk.isOpen()) return;
  if (I && e.code === 'KeyF') leave();
  else if (I && e.code === 'KeyV' && !prayBtn.hidden) prayBtn.click();
  else if (!I && e.code === 'KeyF' && !doorBtn.hidden) enter(near);
});
export async function load(L) {
  D = await (await fetch('data/odou/odou.json')).json();
  names = Object.fromEntries(L.people.map((p) => [p.id, p]));
  const M = D.chunagon;
  estateHall = furnish(M, names, PLACES.chunagon.ok, (id, put) => {
    const i = M.people.findIndex(p => p.id === id);
    if (FACES.chunagon[i]) face(put, ...FACES.chunagon[i]);
  });
}

// ── 組む ──
async function build(id) {
  const M = D[id],
    s = new THREE.Scene(),
    b = await gunzip('odou/' + id + '.bin.gz'),
    a = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4),
    pics = await Promise.all(M.maps.map((q) => new THREE.TextureLoader().loadAsync('data/odou/' + q.f)));
  pics.forEach((t, i) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    if (M.maps[i].wrap[0]) t.wrapS = THREE.RepeatWrapping;
    if (M.maps[i].wrap[1]) t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...M.maps[i].repeat);
  });
  for (const p of M.parts) {
    const g = new THREE.BufferGeometry(),
      q = new THREE.InterleavedBuffer(a.subarray(p.at * 9, (p.at + p.n) * 9), 9);
    ['position', 'normal', 'color'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(q, 3, i * 3)));
    if (p.uv) g.setAttribute('uv', new THREE.BufferAttribute(a.subarray(p.uv, p.uv + p.n * 2), 2));
    const m = new THREE.Mesh(
      g,
      new THREE.MeshLambertMaterial({ vertexColors: true, map: pics[p.map] || null, alphaTest: p.cut || 0, side: p.two || p.o < 1 || p.cut ? THREE.DoubleSide : THREE.FrontSide, transparent: p.tr, opacity: p.o, depthWrite: !p.tr, emissive: p.e ? new THREE.Color(...p.e) : 0 }),
    );
    m.castShadow = p.o === 1;
    m.receiveShadow = true;
    s.add(m);
  }
  const R = { id, M, s, P: PLACES[id], fires: [], tint: [] };
  extra(R);
  R.sky = new THREE.HemisphereLight(0xffffff, 0x7a5f42, 1);
  R.sun = new THREE.DirectionalLight(0xffffff, 1);
  const w = max(M.bounds[1] - M.bounds[0], M.bounds[3] - M.bounds[2]) / 2 + 6,
    c = [(M.bounds[0] + M.bounds[1]) / 2, (M.bounds[2] + M.bounds[3]) / 2];
  R.sun.position.set(c[0] + 26, 42, c[1] + 58); // 南から差す
  R.sun.target.position.set(c[0], 0, c[1]);
  R.sun.castShadow = true;
  Object.assign(R.sun.shadow.camera, { left: -w, right: w, top: w, bottom: -w, near: 1, far: 190 });
  R.sun.shadow.mapSize.setScalar(2048);
  R.sun.shadow.normalBias = 0.05;
  R.sun.shadow.autoUpdate = false;
  R.sun.shadow.needsUpdate = true;
  s.add(R.sky, R.sun, R.sun.target);
  for (const [x, y, z] of { kondo: [[-2, 2.4, 2.4], [2, 2.4, 2.4]], goju: [[0, 1.6, 4.4], [4.4, 1.6, 0], [-4.4, 1.6, 0], [0, 1.6, -4.4]], daigokuden: [[-6, 5, 0], [6, 5, 0]], chunagon: [[0, 2.4, 5], [-29, 2.4, 5], [0, 2.4, -17]] }[id]) {
    const l = new THREE.PointLight(0xffa050, 0, 22, 1.3);
    l.position.set(x, y, z);
    s.add(l);
    R.fires.push(l);
  }
  s.background = new THREE.Color();
  s.fog = new THREE.Fog(0xffffff, 60, 3200);
  // 話す相手。名のある人は、いつもの会話をする
  R.folk = M.people.map((p, i) => {
    const y = floorOf(R, p.x, p.z),
      v = new THREE.Vector3(p.x, y, p.z);
    return { key: 'odou_' + id + i, id: p.id || undefined, who: p.id ? names[p.id]?.who : p.who, name: p.id ? names[p.id]?.name || p.who : p.who, tags: new Set(['any', ...M.tags]), up: p.head - y - 0.1, pos: () => v, hidden: () => I !== R };
  });
  return R;
}
// 仏と人の顔。今の版の像には目鼻が無いので、目の高さで見て分かるように足した。[x, z, 台の高さ, 向き(度), 大きさ, 種類]（0.1m 単位。置き場所は今の版の heianTempleKondo・heianTempleGoju・heianInteriorBuildHall のまま）
const FACES = {
  kondo: [
    [0, -12, 17.2, 0, 2.2, 'nyorai'],
    ...[-40, 40].map((x) => [x, -8, 10.2, 0, 1.35, 'tachi']),
    ...[-50, -30, -10, 10, 30, 50].map((x) => [x, 15, 10.2, 0, 1, 'jinsho']),
    ...[-34, -20, -6].flatMap((z) => [[-58, z, 10.2, -90, 1, 'jinsho'], [58, z, 10.2, 90, 1, 'jinsho']]),
  ],
  goju: [[1, 0, 90], [0, 1, 0], [-1, 0, -90], [0, -1, 180]].flatMap(([nx, nz, r]) => [[24.5, 0, 1.3, 'nyorai'], [27.9, 16.6, 0.85, 'bosatsu'], [27.9, -16.6, 0.85, 'bosatsu']].map(([d, l, k, t]) => [nx * d - nz * l, nz * d + nx * l, 7.6, r, k, t])),
  daigokuden: [[-32, 30, 180], [48, 22, -90], [120, -10, 90], [-150, 130, 0], [150, 130, 0]].map(([x, z, r]) => [x, z, 25, r, 1, 'hito']),
  chunagon: [[-25, -165, 0], [80, -205, -90], [35, -125, 20, -1.3], [-300, 72, 0], [-255, 57, -60]].map(([x, z, r, y]) => [x, z, y || 0, r, 1, 'hime']),
};
// 種類ごとの、頭の中心の高さと半径
const HEAD = { nyorai: [16.4, 2.5], bosatsu: [16.4, 2.5], tachi: [20.5, 2.3], jinsho: [9.6, 1.6], hito: [15.5, 2], hime: [22.3, 2.1] };
function face(put, x, z, y0, rot, k, kind) {
  const [hy, r] = HEAD[kind],
    G = new THREE.Matrix4().compose(new THREE.Vector3(x, y0, z).multiplyScalar(0.1), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (rot * PI) / 180), new THREE.Vector3(1, 1, 1).multiplyScalar(k * 0.1)),
    oz = kind === 'hito' ? 0.2 : kind === 'hime' ? 0.3 : 0,
    // 頭の球の上、右 u・上 v（ラジアン）の所に、平たい粒を貼る
    dab = (u, v, w, h, c, tilt = 0, out = 1) => {
      const g = new THREE.SphereGeometry(1, 10, 6).scale(w * r, h * r, 0.07 * r);
      g.rotateZ(tilt);
      g.translate(0, 0, r * out);
      g.rotateX(-v);
      g.rotateY(u);
      g.translate(0, hy, oz);
      put(g.applyMatrix4(G), c, 0, 0, 0);
    },
    lump = (px, py, pz, a, b, d, c) => put(new THREE.SphereGeometry(1, 10, 8).scale(a, b, d).translate(px, py, pz).applyMatrix4(G), c, 0, 0, 0),
    GOLD = 0xe0b84c,
    INK = 0x2a1a10;
  if (kind === 'hime') {
    // 引目・高い所の眉・小さな口
    for (const e of [-1, 1]) dab(e * 0.36, -0.02, 0.2, 0.035, INK, e * -0.08), dab(e * 0.34, 0.42, 0.15, 0.06, 0x5a463c);
    dab(0, -0.18, 0.05, 0.1, 0xd8b698, 0, 1.03);
    dab(0, -0.46, 0.1, 0.055, 0xb03a2e);
    return;
  }
  if (kind === 'jinsho' || kind === 'hito') {
    const mad = kind === 'jinsho';
    for (const e of [-1, 1]) {
      if (mad) dab(e * 0.4, 0.08, 0.2, 0.13, 0xf4ead2);
      dab(e * 0.4, 0.08, 0.09, mad ? 0.1 : 0.07, INK, 0, 1.03);
      dab(e * 0.42, mad ? 0.34 : 0.32, 0.24, 0.05, INK, e * (mad ? 0.5 : -0.12));
    }
    dab(0, -0.12, 0.09, 0.14, mad ? 0xc89050 : 0xdcb894, 0, 1.04);
    dab(0, -0.46, mad ? 0.26 : 0.17, 0.045, mad ? 0x7a1c12 : 0xa04a3a);
    return;
  }
  // 半眼の目・弓なりの眉・白毫・口・長い耳・三道（首のすじ）
  for (const e of [-1, 1]) {
    dab(e * 0.4, 0.0, 0.26, 0.085, 0xf0d890, e * 0.1);
    dab(e * 0.4, -0.035, 0.23, 0.035, INK, e * 0.1, 1.02);
    for (let i = 0; i < 5; i++) dab(e * (0.16 + i * 0.13), 0.24 + sin(((i + 0.6) / 5) * PI) * 0.08, 0.085, 0.022, INK, e * (0.35 - i * 0.2), 1.0);
    lump(e * r * 1.0, hy - 0.22 * r, -0.05 * r, 0.12 * r, 0.52 * r, 0.24 * r, GOLD);
  }
  dab(0, 0.36, 0.06, 0.06, 0xf6f1e2, 0, 1.03);
  dab(0, -0.12, 0.1, 0.24, GOLD, 0, 1.03);
  dab(0, -0.46, 0.2, 0.05, 0xa8432c);
  const tachi = kind === 'tachi';
  for (const q of [0, 1]) put(new THREE.TorusGeometry((tachi ? 2.05 : 2.75) + q * 0.15, 0.08, 5, 20).rotateX(PI / 2).translate(0, (tachi ? 18 : 14.4) - q * 0.55, 0).applyMatrix4(G), 0xb98a2c, 0, 0, 0);
  if (!tachi) {
    // 膝の上で組んだ手と、衣のひだ
    for (const e of [-1, 1]) lump(e * 0.95, 8.0, 4.7, 1.3, 0.5, 0.95, GOLD);
    for (let i = 0; i < 2; i++) put(new THREE.TorusGeometry(3.2 + i * 0.35, 0.07, 5, 22, PI).rotateX(PI / 2 - 0.75).translate(0, 11.9 - i * 1.5, 0.1).applyMatrix4(G), 0xb98a2c, 0, 0, 0);
  } else for (const e of [-1, 1]) lump(e * 2.8, 13.1, 4.1, 0.6, 0.95, 0.42, GOLD);
}
// 今の版には無い、天井・屋根・外の眺め
function extra(R) {
  const g = [],
    M = R.M,
    C = new THREE.Color(),
    DARK = 0x3a2c22,
    put = (geo, c, x, y, z) => {
      const q = geo.index ? geo.toNonIndexed() : geo;
      q.deleteAttribute('uv');
      q.translate(x, y, z);
      C.set(c);
      const n = q.attributes.position.count,
        k = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) k.set([C.r, C.g, C.b], i * 3);
      q.setAttribute('color', new THREE.BufferAttribute(k, 3));
      g.push(q);
    },
    box = (x, y, z, w, h, d, c) => put(new THREE.BoxGeometry(w, h, d), c, x, y, z),
    dim = (c, i) => new THREE.Color(c).multiplyScalar(0.86 + 0.2 * Math.abs(sin(i * 12.9)));
  if (R.P.roof === 'ita') {
    // 天井：板を並べ、下に格子の桟を渡す
    const [x0, x1, z0, z1] = M.bounds,
      y = 9.9,
      e = 0.7;
    for (let x = x0 - e, i = 0; x < x1 + e; x += 0.9, i++) box(x + 0.45, y + 0.1, (z0 + z1) / 2, 0.88, 0.08, z1 - z0 + e * 2, dim(0x8a6844, i));
    for (let x = Math.ceil(x0 / 1.8) * 1.8; x <= x1; x += 1.8) box(x, y - 0.02, (z0 + z1) / 2, 0.16, 0.2, z1 - z0 + e * 2, DARK);
    for (let z = Math.ceil(z0 / 1.8) * 1.8; z <= z1; z += 1.8) box((x0 + x1) / 2, y - 0.02, z, x1 - x0 + e * 2, 0.2, 0.16, DARK);
  }
  if (R.P.roof === 'ita') {
    // 壁の上から天井までの小壁と、廻り縁
    const [x0, x1, z0, z1] = M.bounds,
      y = R.id === 'goju' ? 8.5 : 9.1,
      h = 10 - y;
    for (const [x, z, w, d] of [[(x0 + x1) / 2, z0 - 0.3, x1 - x0 + 1.2, 0.6], [(x0 + x1) / 2, z1 + 0.3, x1 - x0 + 1.2, 0.6], [x0 - 0.3, (z0 + z1) / 2, 0.6, z1 - z0], [x1 + 0.3, (z0 + z1) / 2, 0.6, z1 - z0]]) {
      box(x, y + h / 2, z, w, h, d, 0xe6dfc9);
      box(x, 9.72, z, w + 0.16, 0.22, d + 0.16, 0x9e3c20);
    }
  }
  for (const q of FACES[R.id] || []) face(put, ...q);
  if (R.P.roof === 'hiwada')
    // 檜皮葺きの寄棟（寝殿・北の対・西の対）と、渡殿の切妻
    M.floors.forEach(([x0, x1, z0, z1, top]) => {
      const hall = min(x1 - x0, z1 - z0) > 8,
        o = hall ? 0.9 : 0.7,
        X0 = x0 - o,
        X1 = x1 + o,
        Z0 = z0 - o,
        Z1 = z1 + o,
        y = top + 3.25,
        long = x1 - x0 >= z1 - z0,
        half = (long ? Z1 - Z0 : X1 - X0) / 2,
        h = hall ? half * 0.52 : half * 0.6,
        inset = hall ? half * 0.85 : 0,
        cx = (X0 + X1) / 2,
        cz = (Z0 + Z1) / 2,
        P = long ? [X0 + inset, y + h, cz] : [cx, y + h, Z0 + inset],
        Q = long ? [X1 - inset, y + h, cz] : [cx, y + h, Z1 - inset],
        A = [X0, y, Z0],
        B = [X1, y, Z0],
        E = [X1, y, Z1],
        F = [X0, y, Z1],
        face = (c, up, ...v) => {
          const t = new THREE.BufferGeometry();
          t.setAttribute('position', new THREE.Float32BufferAttribute(v.flat().map((q, i) => (i % 3 === 1 ? q + up : q)), 3));
          t.computeVertexNormals();
          t.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(v.length * 2), 2));
          put(t, c, 0, 0, 0);
        };
      const tri = long ? [A, P, Q, A, Q, B, F, E, Q, F, Q, P, A, F, P, B, Q, E] : [A, F, Q, A, Q, P, B, P, Q, B, Q, E, A, P, B, F, E, Q];
      const outer = tri,
        inner = [];
      for (let i = 0; i < tri.length; i += 3) inner.push(tri[i], tri[i + 2], tri[i + 1]);
      face(0x5a4638, 0.35, ...outer);
      face(0x8a6a48, 0, ...inner);
      box(cx, y + 0.17, Z0, X1 - X0, 0.36, 0.08, DARK);
      box(cx, y + 0.17, Z1, X1 - X0, 0.36, 0.08, DARK);
      box(X0, y + 0.17, cz, 0.08, 0.36, Z1 - Z0, DARK);
      box(X1, y + 0.17, cz, 0.08, 0.36, Z1 - Z0, DARK);
      // 垂木
      const beam = (p, q) => {
        const v = new THREE.Vector3(...q).sub(new THREE.Vector3(...p)),
          b = new THREE.BoxGeometry(0.1, 0.12, v.length());
        b.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), v.clone().normalize())));
        put(b, 0x6a4c32, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 0.09, (p[2] + q[2]) / 2);
      };
      if (long)
        for (let x = X0 + 0.5; x < X1; x += 0.9) {
          const k = clamp(x, P[0], Q[0]),
            t = min(1, hall ? min(x - X0, X1 - x) / inset : 1);
          for (const z of [Z0, Z1]) beam([x, y, z], hall && t < 1 ? [x, y + h * t, lerp(z, cz, t)] : [k, y + h, cz]);
        }
      else for (let z = Z0 + 0.5; z < Z1; z += 0.9) for (const x of [X0, X1]) beam([x, y, z], [cx, y + h, clamp(z, P[2], Q[2])]);
    });
  if (R.P.view) {
    // 庭の向こうの塀（白壁に柱と瓦）
    const d = R.P.view,
      wall = (x, z, w, turn) => {
        const put2 = (u, y, len, h, t, c) => (turn ? box(x, y, z + u, t, h, len, c) : box(x + u, y, z, len, h, t, c));
        put2(0, 1.7, w, 3.4, 0.5, 0xe6dfc9);
        put2(0, 0.25, w, 0.5, 0.62, 0x8f887a);
        for (let u = -w / 2; u <= w / 2; u += 3.6) put2(u, 1.75, 0.3, 3.5, 0.62, 0x9e3c20);
        put2(0, 3.5, w, 0.24, 1.7, 0x4a5058);
        put2(0, 3.74, w, 0.26, 0.9, 0x555b63);
        put2(0, 3.98, w, 0.22, 0.34, 0x3e444b);
      };
    wall(0, d, d * 2, false);
    wall(-d, 0, d * 2, true);
    wall(d, 0, d * 2, true);
  }
  const geo = new THREE.BufferGeometry();
  if (g.length) {
    for (const k of ['position', 'normal', 'color']) {
      const A = new Float32Array(g.reduce((n, q) => n + q.attributes[k].array.length, 0));
      let o = 0;
      for (const q of g) A.set(q.attributes[k].array, o), (o += q.attributes[k].array.length);
      geo.setAttribute(k, new THREE.BufferAttribute(A, 3));
    }
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.castShadow = m.receiveShadow = true;
    R.s.add(m);
  }
  // 遠くの山
  for (const [r, h0, c] of [[1500, 60, 0x5d7050], [2300, 130, 0x57694f]]) {
    const P = [],
      hill = (t) => h0 * (0.75 + 0.3 * sin(t * 5 + r) + 0.2 * sin(t * 13 + r * 2) + 0.07 * sin(t * 37)),
      n = 120;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * PI * 2,
        u = ((i + 1) / n) * PI * 2,
        a = [cos(t) * r, sin(t) * r],
        b = [cos(u) * r, sin(u) * r];
      P.push(a[0], -30, a[1], a[0], hill(t), a[1], b[0], hill(i + 1 === n ? 0 : u), b[1], a[0], -30, a[1], b[0], hill(i + 1 === n ? 0 : u), b[1], b[0], -30, b[1]);
    }
    const m = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
    R.s.add(m);
    R.tint.push([m, new THREE.Color(c)]);
  }
  const land = new THREE.Mesh(new THREE.CircleGeometry(2400, 48).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0x8c8a5c }));
  land.position.y = -0.4;
  R.s.add(land);
  R.tint.push([land, new THREE.Color(0x8c8a5c)]);
}

// ── 歩く ──
function floorOf(R, x, z) {
  let y = R.P.ground;
  for (const f of R.M.floors) if (x >= f[0] && x <= f[1] && z >= f[2] && z <= f[3]) y = max(y, f[4]);
  return y;
}
const hit = (x, z) => {
  const [x0, x1, z0, z1] = I.M.bounds;
  if (x < x0 + 0.4 || x > x1 - 0.4 || z < z0 + 0.4 || z > z1 - 0.4) return true;
  if (floorOf(I, x, z) - eye.room.to > I.P.step) return true;
  return I.M.blocks.some((b) => x > b[0] - 0.25 && x < b[1] + 0.25 && z > b[2] - 0.25 && z < b[3] + 0.25);
};
function move(dx, dz) {
  const r = eye.room;
  if (!hit(r.x + dx, r.z)) r.x += dx;
  if (!hit(r.x, r.z + dz)) r.z += dz;
  r.to = floorOf(I, r.x, r.z);
}

// ── 出入り ──
export const scene = () => (I ? I.s : null);
export const box = () => I && [...I.M.bounds, I.P.ground + (I.P.h || 6)];
export async function enter(id) {
  if (I || busy || !D?.[id]) return;
  if (PLACES[id].ok && !PLACES[id].ok()) return bus.emit('notice', { t: `家司「${NO[Math.floor(Math.random() * 2)]}」` });
  if (PLACES[id].shared) return; // 庭からそのまま歩く
  busy = doorBtn.disabled = true;
  try {
    I = built[id] ||= await build(id);
  } catch (e) {
    console.error('お堂を読めません', e);
    return;
  } finally {
    busy = doorBtn.disabled = false;
  }
  I.back = [eye.yaw, eye.pitch];
  const [x, z] = I.M.spawn,
    y = floorOf(I, x, z);
  eye.room = { x, z, y, to: y, floor: id === 'chunagon' || id === 'daigokuden' ? 'sand' : 'wood', move, hit, box: box() };
  eye.yaw = Math.atan2(-(I.M.look[0] - x), -(I.M.look[1] - z));
  eye.pitch = 0.06;
  document.body.classList.add('indoors');
  keys.hidden = false;
  talk.hush();
  lamp(true);
  recordVisit(id);
}
function recordVisit(id) {
  bus.emit('deed', { k: 'odou', v: id });
  if (!seen[id]) {
    seen[id] = 1;
    saves.setItem(KEY, JSON.stringify(seen));
    if (D[id].note) bus.emit('notice', { t: D[id].note });
  }
}
export function leave() {
  if (!I) return;
  if (talk.isOpen()) talk.close();
  talk.hush();
  [eye.yaw, eye.pitch] = [I.back[0] + PI, 0]; // 入口を背にして出る
  delete eye.room;
  I = null;
  document.body.classList.remove('indoors');
  keys.hidden = true;
}

// ── 明るさ ── 日の高さと天気から（宿の部屋 yado.js と同じ考え方）
const A = new THREE.Color(),
  B = new THREE.Color();
let lampAt = 0;
function lamp(now) {
  const t = performance.now();
  if (!now && t - lampAt < 400) return;
  lampAt = t;
  const c = clock.now(),
    alt = min(c.hour - (c.sunrise || 6), (c.sunset || 18) - c.hour),
    d = clamp((alt + 0.7) / 1.6, 0, 1) * (c.weather === 'clear' ? 1 : c.weather === 'cloudy' ? 0.75 : 0.6),
    warm = d > 0 ? (1 - clamp(alt / 2, 0, 1)) * 0.75 : 0;
  A.setRGB(1, 1, 1).lerp(B.setRGB(1, 0.62, 0.42), warm);
  I.sun.color.copy(A);
  I.sun.intensity = 2.6 * d * (c.weather === 'clear' ? 1 : 0.35);
  I.sky.color.copy(A).lerp(B.setRGB(0.45, 0.55, 0.85), 1 - d);
  I.sky.intensity = lerp(0.6, I.P.roof === 'ita' ? 1.15 : 1.5, d);
  const ph = A.multiplyScalar(0.14 + 0.86 * d).lerp(B.setRGB(0.12, 0.14, 0.24), (1 - d) * 0.85);
  for (const [m, q] of I.tint) m.material.color.copy(q).lerp(B.setRGB(0.6, 0.7, 0.78), m.geometry.type === 'CircleGeometry' ? 0.1 : 0.35).multiply(ph);
  I.s.background.setRGB(0.46, 0.63, 0.82).lerp(B.setRGB(0.72, 0.76, 0.78), c.weather === 'clear' ? 0.25 : 1).multiply(ph);
  I.s.fog.color.copy(I.s.background);
  I.low = lerp(22, 3.5, d);
}
const reach = (w, r) => hypot(w.x - r.x, w.z - r.z) - w.r;
export function tick(now, dt) {
  const entered = !!estateHall?.tick(now, eye);
  if (entered && !inEstate) recordVisit('chunagon');
  inEstate = entered;
  if (I) {
    const r = eye.room;
    if (!r) return;
    r.y += (r.to - r.y) * min(1, dt * 9);
    lamp();
    const k = 0.88 + 0.12 * sin(now / 90) * sin(now / 173);
    for (const l of I.fires) l.intensity = I.low * k;
    // 近い仏。心柱（fb）は、ほかに近い仏が無い時だけ
    const e = I.M.exit,
      by = e && r.x >= e[0] && r.x <= e[1] && r.z >= e[2] && r.z <= e[3];
    holy = by ? null : I.M.worship.filter((w) => !w.fb && reach(w, r) < I.M.reach).sort((a, b) => reach(a, r) - reach(b, r))[0] || I.M.worship.find((w) => w.fb && reach(w, r) < I.M.reach) || null;
    prayBtn.hidden = !holy;
    const t = holy ? holy.label + 'に手を合わせる' : '';
    if (holy && prayBtn.textContent !== t) prayBtn.textContent = t;
    keys.hidden = talk.isOpen();
    return;
  }
  near = null;
  if (D && eye.walk && !eye.room && eye.y == null)
    for (const id in D) {
      if (PLACES[id].shared) {
        if (!PLACES[id].ok() && estateHall?.atDoor(eye)) near = id;
        continue;
      }
      const [x, z, r] = D[id].door || PLACES[id].at;
      if (hypot(x - eye.x, z - eye.z) < r) near = id;
    }
  doorBtn.hidden = !near || talk.isOpen();
  if (near && doorBtn.dataset.id !== near) doorBtn.textContent = D[(doorBtn.dataset.id = near)].name + 'へ入る';
}
talk.indoor(() => (I ? I.folk : []));
export const info = () => ({ in: I?.id || (inEstate ? 'chunagon' : null), near, room: eye.room && { x: eye.room.x, z: eye.room.z, y: eye.room.y }, holy: holy?.label, folk: I?.folk.map((p) => [p.name, p.id]) });
