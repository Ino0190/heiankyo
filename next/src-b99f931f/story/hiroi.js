import { saves } from '../core/save.js';
import { THREE, sin, PI, floor, hypot, max } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import { scene } from '../presentation/scatter.js';
import { standY } from '../people/body.js';
import { wallAt } from '../world/solid.js';
import { openAt } from '../world/water.js';
import * as quest from './quest.js';
/* 落ちている物：銭や貝が、道ばたで光る。そばを通ると拾う。日が変わると、場所も変わる。
   場所の決め方と品は今の版の HEIAN_FIND のまま（90m四方に1つ、100か所のうち6か所。堀のそばは桜貝、市の近くには子安貝もある）
   道ばたの見つけ物：10か所。通りかかると、聞き書き帳に書く（HEIAN_FINDS_SPOTS のまま） */
const CELL = 90,
  RATE = 0.06,
  REACH = 220,
  PICK = 2.8,
  KEY = 'heian2-hiroi',
  SPOTS = [
    ['井戸', 2.8, 4505, '羅城門のかたわらに古い井戸。都へ入る旅人がここで喉を潤したという（創作）。'],
    ['石', -2.8, 4320, '大路の柳の下に、腰を下ろせるほどの石。並木と側溝の掃除は沿道の住人の務めだったという。'],
    ['轍', 3, 3980, '大路に深く残る牛車のわだち。雨の日は水がたまって空をうつす。'],
    ['道祖神', -3, 3520, '辻のかたわらに丸い石。道の神（道祖神）を祀ったものと言われる。'],
    ['荷札', 610, 3306, '市の隅に落ちた木の荷札。墨で品の名が書いてある。'],
    ['猫', -610, 3293, '軒下にうずくまる猫。人を見てももう逃げない。'],
    ['檜扇', 2.6, 2400, '路傍に落ちた檜扇。だれかの落とし物らしい。'],
    ['若木', -2.6, 820, '朱雀門の前の並木に、植えたばかりの柳の若木。'],
    ['敷石', -3, 210, '大極殿の前庭、敷石のひとつがくぼんで雨水をためている。'],
    ['独楽', 2.8, 1800, '地面に残る、独楽を回したあとの丸い跡。童の遊び場らしい。'],
  ];
let S = { day: 0, got: [], seen: [], ...JSON.parse(saves.getItem(KEY) || '{}') },
  spots = new Map(),
  at = 0,
  kit = null;
const save = () => saves.setItem(KEY, JSON.stringify(S));
const MARKET = [[710, 3320], [-710, 3320]],
  LAND = (x, z) => Math.abs(x) < 563 && Math.abs(z) < 690; // 大内裏の中
function kindAt(x, z, r) {
  if (Math.abs(Math.abs(x) - 860.5) < 26) return '桜貝';
  if (r < 0.3 && MARKET.some((m) => hypot(m[0] - x, m[1] - z) < 180)) return '子安貝';
  return r < (LAND(x, z) ? 0.6 : 0.12) ? '蛤の貝' : '銭';
}
function make(kind) {
  if (!kit) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const c = cv.getContext('2d'),
      gr = c.createRadialGradient(64, 64, 0, 64, 64, 40);
    gr.addColorStop(0, 'rgba(255,252,230,1)');
    gr.addColorStop(0.2, 'rgba(255,240,180,.8)');
    gr.addColorStop(1, 'rgba(255,230,160,0)');
    c.fillStyle = gr;
    c.fillRect(0, 0, 128, 128);
    c.globalCompositeOperation = 'lighter';
    for (const [a, l, w] of [[0, 62, 3.2], [PI / 2, 62, 3.2], [PI / 4, 34, 2], [-PI / 4, 34, 2]]) {
      c.save();
      c.translate(64, 64);
      c.rotate(a);
      const g = c.createLinearGradient(-l, 0, l, 0);
      g.addColorStop(0, 'rgba(255,240,190,0)');
      g.addColorStop(0.5, 'rgba(255,255,240,1)');
      g.addColorStop(1, 'rgba(255,240,190,0)');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(-l, 0);
      c.lineTo(0, -w);
      c.lineTo(l, 0);
      c.lineTo(0, w);
      c.fill();
      c.restore();
    }
    const m = (color, emissive) => new THREE.MeshLambertMaterial({ color, emissive });
    // 銭は四角い穴のあいた丸
    const coin = new THREE.Shape().absarc(0, 0, 0.11, 0, PI * 2);
    coin.holes.push(new THREE.Path([[-0.03, -0.03], [-0.03, 0.03], [0.03, 0.03], [0.03, -0.03]].map((p) => new THREE.Vector2(...p))));
    kit = {
      glint: new THREE.CanvasTexture(cv),
      coin: new THREE.ExtrudeGeometry(coin, { depth: 0.02, bevelEnabled: false, curveSegments: 20 }).rotateX(-PI / 2),
      shell: new THREE.SphereGeometry(0.12, 18, 9, 0, PI * 2, 0, PI / 2),
      銭: m(0x8a6a2a, 0x2a1a08),
      蛤の貝: m(0xe8dcc4, 0x202020),
      桜貝: m(0xf2b0bc, 0x281418),
      子安貝: m(0xdcc49a, 0x282010),
    };
  }
  const g = new THREE.Group(),
    m = new THREE.Mesh(kind === '銭' ? kit.coin : kit.shell, kit[kind]);
  if (kind === '銭') m.position.y = 0.01;
  else m.scale.set(kind === '子安貝' ? 0.8 : 1, 0.5, kind === '子安貝' ? 1.2 : 0.85);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: kit.glint, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  g.add(m, s);
  scene.add(g);
  g.userData.glint = s;
  return g;
}
const drop = (s) => {
  if (!s?.g) return;
  s.g.userData.glint.material.dispose();
  s.g.removeFromParent();
  s.g = null;
};
export function tick(now, eye, cam) {
  const on = !!eye.walk && !eye.room && !eye.ride,
    t = now / 1000,
    day = clock.now().day;
  if (S.day !== day) {
    for (const s of spots.values()) drop(s);
    spots.clear();
    (S.day = day), (S.got = []), save();
  }
  if (on && now > at) {
    at = now + 600;
    const ci = floor(eye.x / CELL),
      cj = floor(eye.z / CELL),
      h = (a, b, k) => {
        const v = sin(a * 127.1 + b * 311.7 + day * 74.7 + k * 19.19) * 43758.5453;
        return v - floor(v);
      };
    for (let i = ci - 3; i <= ci + 3; i++)
      for (let j = cj - 3; j <= cj + 3; j++) {
        const k = i + ':' + j;
        if (h(i, j, 1) >= RATE || S.got.includes(k) || spots.has(k)) continue;
        const x = (i + 0.2 + h(i, j, 2) * 0.6) * CELL,
          z = (j + 0.2 + h(i, j, 3) * 0.6) * CELL;
        if (!wallAt.ready(x, z)) continue; // 床の表が届いてから決める
        const ok = !openAt(x, z) && ![[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]].some(([a, b]) => wallAt(x + a, z + b));
        spots.set(k, ok ? { x, z, y: standY(x, z), kind: kindAt(x, z, h(i, j, 4)), ph: h(i, j, 5) * 6.28 } : null);
      }
    for (const [k, s] of spots) {
      if (!s) continue;
      const near = hypot(s.x - eye.x, s.z - eye.z) < REACH;
      if (near && !s.g) (s.g = make(s.kind)), s.g.position.set(s.x, s.y, s.z), (s.g.rotation.y = s.ph);
      else if (!near && s.g) drop(s), spots.delete(k);
    }
    for (const [id, x, z, text] of SPOTS)
      if (!S.seen.includes(id) && hypot(x - eye.x, z - eye.z) < 4.2) {
        S.seen.push(id), save();
        bus.emit('note', { t: '道ばたの見つけ物。' + text });
        bus.emit('notice', { t: '道ばたの見つけ物' });
      }
  }
  for (const [k, s] of spots) {
    if (!s?.g) continue;
    s.g.visible = on;
    if (!on) continue;
    const gl = s.g.userData.glint,
      ph = (t * 0.38 + s.ph / 6.283) % 1,
      fl = ph < 0.1 ? sin((ph / 0.1) * PI) : 0,
      d = hypot(s.x - cam.position.x, s.y - cam.position.y, s.z - cam.position.z);
    gl.material.rotation = t * 0.6 + fl * 0.8;
    gl.scale.setScalar((0.5 + (0.5 + 0.5 * sin(t * 4 + s.ph)) * 0.25 + fl * 1.6) * max(1, d / 15) * 0.8);
    gl.position.y = 0.14 + fl * 0.15;
    if (hypot(s.x - eye.x, s.z - eye.z) > PICK) continue;
    S.got.push(k), save();
    drop(s);
    spots.set(k, null);
    quest.give(s.kind, 1, true);
    bus.emit('notice', { t: (s.kind === '銭' ? '寛平大宝の銭' : s.kind) + 'を拾った' });
    bus.emit('sfx', { k: 'hirou' });
    bus.emit('deed', { k: 'find' });
    if (s.kind === '子安貝') bus.emit('deed', { k: 'koyasu' });
  }
}
export const info = () => ({ ...S, near: [...spots.values()].filter((s) => s?.g).map((s) => [s.kind, +s.x.toFixed(1), +s.z.toFixed(1)]) });
