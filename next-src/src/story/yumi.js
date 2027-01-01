import { saves } from '../core/save.js';
import { THREE, sin, cos, hypot, min, max, abs, PI, clamp, lerp } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import { scene } from '../presentation/scatter.js';
import { standY } from '../people/body.js';
import * as terrain from '../world/terrain.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
import * as post from './post.js';
import * as player from '../player/sugata.js';
import * as stage from '../player/play-camera.js';
import { shots as motion } from '../people/play-poses.js';
import { archers } from './archers.js';
/* 弓：左右の近衛府・兵衛府の射場。朝と昼過ぎに舎人たちが稽古していて、空いている真ん中の立ち位置で三本射られる。
   場所・時刻・矢の落ち方・風・点数・舎人の言葉は、今の版の HEIAN_ARCH のまま（遠的の板の場所は data/matoba.json、的の絵は data/mato.png。tools/export_fune.mjs）
   黒星に累計3本中てると、横の遠的（約62m）も射られる。成績は heian2-yumi */
export const SITES = [['左近衛府', 500.98, -357, -398, 513.99], ['右近衛府', -502.2, -357, -398, -515.21], ['左兵衛府', 501.64, -71.2, -112.2, 514.65], ['右兵衛府', -502.86, -71.2, -112.2, -515.87]].map(([name, x, sz, tz, fx], i) => ({ i, name, x, sz, tz, fx, fz: tz - 7 }));
const LANE = 2.4438,
  HOURS_ = [[8, 11.5], [13, 16.5]],
  FACE = 1.8, // 的の真ん中の高さ。的の半径は 1m
  A = { drop: 0.95, wind: 1.2, full: 1.4, hold: 1.4, tire: 0.35, shake: 0.25, noise: 0.06, view: 1.7, aim: 1.5, fly: 1.25 },
  FAR = { scale: 1.5, drop: 1.45, wind: 1.35, noise: 1.5, view: 2.2, aim: 2.05 },
  RINGS = [[0.12, 10], [0.3, 8], [0.646, 5], [1, 3]],
  DRAW = 170,
  ARROWS = 40;
const KEY = 'heian2-yumi';
let S = { centers: 0, best: 0, bestFar: 0, day: 0, ...JSON.parse(saves.getItem(KEY) || '{}') };
const save = () => saves.setItem(KEY, JSON.stringify(S)),
  rnd = Math.random,
  pick = (a) => a[Math.floor(rnd() * a.length)],
  within = () => HOURS_.some(([a, b]) => clock.now().hour >= a && clock.now().hour < b),
  who = (s) => (/近衛/.test(s.name) ? '近衛舎人' : '兵衛');

// ── 形 ──
let mato = null,
  arrows = null,
  bows = null,
  boards = null;
const O = new THREE.Object3D();
// 弓：握りは下から3分の1。引くと弦が手もとへ寄り、弓のしなりが深くなる
function bow() {
  const g = new THREE.Group(),
    wood = new THREE.MeshLambertMaterial({ color: 0x3a1c12 }),
    line = new THREE.MeshLambertMaterial({ color: 0xe8ddc4 }),
    lo = -0.76,
    hi = 1.52;
  class C extends THREE.Curve {
    getPoint(u, o = new THREE.Vector3()) {
      const y = lerp(lo, hi, u),
        k = y < 0 ? y / lo : y / hi,
        t = clamp((k - 0.72) / 0.28, 0, 1);
      return o.set(0, y, 0.3 * k * k - 0.13 * t * t * (3 - 2 * t));
    }
  }
  const body = new THREE.Mesh(new THREE.TubeGeometry(new C(), 40, 0.017, 7), wood),
    grip = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.16, 8), new THREE.MeshLambertMaterial({ color: 0x7d5a34 }));
  body.castShadow = true;
  const st = [0, 1].map(() => new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1, 5), line));
  g.add(body, grip, ...st);
  g.userData.pull = (p, hand, vibration = 0) => {
    body.scale.set(1, 1 - 0.05 * p, 1 + 0.6 * p);
    const n = new THREE.Vector3(vibration, 0, 0.17 + 0.36 * p).lerp(hand ?? new THREE.Vector3(0, 0, 0.17 + 0.36 * p), hand ? p : 0);
    [lo, hi].forEach((y, i) => {
      const tip = new THREE.Vector3(0, y * (1 - 0.05 * p), 0.17 * (1 + 0.6 * p)),
        d = tip.clone().sub(n);
      st[i].position.copy(tip).add(n).multiplyScalar(0.5);
      st[i].scale.y = d.length();
      st[i].quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    });
    g.userData.nock = n;
  };
  g.userData.pull(0);
  g.visible = false;
  scene.add(g);
  return g;
}
function build() {
  mato = new THREE.TextureLoader().load('data/mato.png');
  mato.colorSpace = THREE.SRGBColorSpace;
  // 矢：先が -z。羽と鏃まで1つの形
  const parts = [[new THREE.CylinderGeometry(0.009, 0.009, 0.9, 6).rotateX(PI / 2), 0xb89a5c], [new THREE.ConeGeometry(0.014, 0.06, 6).rotateX(-PI / 2).translate(0, 0, -0.47), 0x2a2a2a]];
  for (let i = 0; i < 3; i++) parts.push([new THREE.BoxGeometry(0.004, 0.05, 0.15).translate(0, 0.03, 0.36).rotateZ((i * PI * 2) / 3), 0x2e2a25]);
  const v = { position: [], normal: [], color: [] };
  for (const [q, hex] of parts) {
    const n = q.toNonIndexed(),
      c = new THREE.Color(hex);
    for (const k of ['position', 'normal']) v[k].push(...n.attributes[k].array);
    for (let i = 0; i < n.attributes.position.count; i++) v.color.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  for (const k in v) g.setAttribute(k, new THREE.Float32BufferAttribute(v[k], 3));
  arrows = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }), ARROWS);
  arrows.frustumCulled = false;
  arrows.castShadow = true;
  scene.add(arrows);
  bows = [0, 1, 2, 3, 4].map(bow);
}
// その射場の、的の絵と遠的
function dress(s) {
  s.g = new THREE.Group();
  const face = new THREE.MeshLambertMaterial({ map: mato }),
    disc = new THREE.PlaneGeometry(2, 2),
    put = (geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.receiveShadow = true;
      s.g.add(m);
      return m;
    };
  s.gy = terrain.Y(s.x, s.tz);
  s.fy = terrain.Y(s.fx, s.fz);
  for (let k = -2; k <= 2; k++) put(disc, face, s.x + k * LANE, terrain.Y(s.x + k * LANE, s.tz) + FACE, s.tz + 0.02);
  for (const [name, x0, y0, z0, x1, y1, z1, c] of boards) {
    if (!name.includes(s.name) && !(/絵/.test(name) && abs(x0 - s.fx) < 6 && abs(z0 - s.fz) < 6)) continue;
    if (/絵/.test(name)) put(disc, face, (x0 + x1) / 2, (y0 + y1) / 2, z0 + 0.02);
    else put(/垜/.test(name) ? mound(x1 - x0, y1 - y0, z1 - z0) : new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), new THREE.MeshLambertMaterial({ color: c }), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).castShadow = true;
  }
  scene.add(s.g);
}
const mound = (w, h, d) => {
  const g = new THREE.BoxGeometry(w, h, d),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * 0.86, p.getY(i), p.getZ(i) * 0.45);
  g.computeVertexNormals();
  return g;
};
export async function load() {
  boards = await (await fetch('data/matoba.json')).json();
}

// ── 飛ぶ矢・刺さった矢 ──
const stuck = []; // { a, b, t, dur, arc, cb }
function shoot(a, b, arc, dur, cb) {
  if (stuck.length >= ARROWS - 1) stuck.shift();
  stuck.push({ a, b, arc, dur, t: 0, cb });
}
const P = new THREE.Vector3(),
  P2 = new THREE.Vector3();
const at = (q, u, o) => o.set(lerp(q.a[0], q.b[0], u), lerp(q.a[1], q.b[1], u) + sin(PI * u) * q.arc, lerp(q.a[2], q.b[2], u));
let held = null; // つがえている矢 { pos, dir }
function drawArrows(dt) {
  let n = 0;
  for (const q of stuck) {
    if (q.t < q.dur) {
      q.t += dt;
      if (q.t >= q.dur) q.cb?.();
    }
    const u = min(1, q.t / q.dur);
    at(q, u, P);
    at(q, u - 0.02, P2);
    O.position.copy(P);
    O.up.set(0, 1, 0);
    O.lookAt(P2); // +z が後ろ（羽）になる
    O.updateMatrix();
    arrows.setMatrixAt(n++, O.matrix);
  }
  for (const h of held || []) {
    O.position.copy(h[0]);
    O.lookAt(P2.copy(h[0]).sub(h[1]));
    O.updateMatrix();
    n < ARROWS && arrows.setMatrixAt(n++, O.matrix);
  }
  arrows.count = n;
  arrows.instanceMatrix.needsUpdate = true;
}
const score = (r) => RINGS.find(([R]) => r < R)?.[1] || 0;
// 的の面での中り（dx, dy。半径1）を、当たる場所にする
function hitAt(tx, ty, tz, dx, dy) {
  const on = hypot(dx, dy) <= 1.05;
  return on ? [tx + dx, ty + dy, tz + 0.3] : [tx + clamp(dx, -2.4, 2.4), max(ty - FACE + 0.15, ty + clamp(dy, -2.1, 0.4)), tz - 0.35];
}

// ── 稽古している舎人 ──
let team = null,
  site = null;
// 会話「射させてもらえる？」の答え（今の版の @archeryStart）
quest.made('@archeryStart', (p) => {
  if (!site || !within()) return '今は稽古の刻ではない。また来い';
  setTimeout(() => {
    if (talk.partner() === p) talk.close();
    enter();
  }, 1100);
  return 'よし、射る所に立て。三本だ。風を見て狙えよ';
});
function crew() {
  team = [-2, -1, 1, 2].map((lane, i) => {
    const o = { lane, ph: i * 2.3, robe: [0x24405f, 0x8f2f2a, 0x2f5a44, 0x5b2a55][i] };
    o.p = post.make({
      type: '官', name: '舎人', robe: o.robe, i,
      open: () => talk.begin(o.p, { ...post.dialog('archery-guard'), title: who(site) }),
    });
    return o;
  });
}
const ROUND = 9.5;
function practice(dt) {
  team.forEach((o, i) => {
    const x = site.x + o.lane * LANE, z = site.sz, b = bows[i];
    if (o.at !== site) {
      post.put(o.p, x, z, PI/2);
      o.at = site;
    }
    const was = o.ph;
    const moving = !G && (!talk.isOpen() || talk.partner() !== o.p);
    if (moving) o.ph = (o.ph + dt) % ROUND;
    const { grip, draw, pull } = archers(o.p, moving ? o.ph : ROUND);
    setBow(b, grip, draw, 0, pull);
    if (moving && o.ph >= .5 && o.ph < 2.4) nocked(b);
    if (moving && was < 2.4 && o.ph >= 2.4) {
      const good = rnd() < .72, r = good ? Math.sqrt(rnd())*.95 : 1.2+rnd()*.8, a = rnd()*PI*2;
      bus.emit('sfx', { k:'yumi.tsuru', x, z, v:.7 });
      shoot(b.position.toArray(), hitAt(x, terrain.Y(x,site.tz)+FACE, site.tz, cos(a)*r, good ? sin(a)*r : -abs(sin(a)*r)), 1.6, A.fly,
        () => bus.emit('sfx', { k:good?'yumi.mato':'yumi.tsuchi', x, z:site.tz, v:.8 }));
    }
  });
}
const FWD = new THREE.Vector3(0,0,-1);
function setBow(b, grip, hand, yaw, pull, t = -1) {
  b.position.copy(grip);
  b.rotation.set(8 * PI / 180, yaw, 0, 'YXZ');
  b.updateMatrixWorld(true);
  const knock = hand && pull ? b.worldToLocal(hand.clone()) : null;
  if (knock) knock.z = Math.max(.17, knock.z);
  const ring = t >= motion.release && t < 1.85 ? sin((t-motion.release)*90)*(1.85-t)*.11 : 0;
  b.userData.pull(pull, knock, ring);
}
function nocked(b) {
  const nock = b.localToWorld(b.userData.nock.clone());
  const dir = b.position.clone().addScaledVector(FWD.clone().applyQuaternion(b.quaternion), .24).sub(nock).normalize();
  held.push([nock.addScaledVector(dir,.45),dir]);
}

// ── 自分で射る ──
let G = null, // { far, tx, ty, tz, x, z, phase: aim|draw|fly|done, t, ax, ay, wind, dropK, shots, fov }
  eyeNow = null;
const ui = document.createElement('div');
ui.innerHTML = `<style>
#yumiBtn{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(248px + env(safe-area-inset-bottom));min-height:48px;padding:0 22px;background:#2f6a8f;border-radius:24px;font-size:18px;white-space:nowrap;box-shadow:0 2px 12px rgba(0,0,0,.35)}
#yumiBox{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(12px + env(safe-area-inset-bottom));width:min(420px,calc(100% - 20px));padding:12px 14px;background:rgba(30,18,14,.9);border-radius:10px;z-index:5;display:grid;gap:10px}
#yumiBox h2{font-size:17px;margin:0;color:#f2b880}#yumiBox .row{display:grid;grid-template-columns:150px 1fr;gap:14px;align-items:center}
#yumiTgt{position:relative;width:150px;height:150px;border-radius:8px;background:#8a7350;overflow:hidden;touch-action:none;cursor:crosshair}
#yumiTgt img{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);border-radius:50%;pointer-events:none}
#yumiTgt i{position:absolute;width:26px;height:26px;margin:-13px;border:2px solid #d8402a;border-radius:50%;pointer-events:none}#yumiTgt i::after{content:'';position:absolute;inset:9px;border-radius:50%;background:#d8402a}
#yumiTgt b{position:absolute;width:18px;height:18px;margin:-9px;border-radius:50%;background:#2f6a8f;color:#fff;font:bold 12px/18px sans-serif;text-align:center;pointer-events:none}
#yumiBox p{margin:0;font-size:16px;line-height:1.55}#yumiBox .bar{position:relative;height:14px;border-radius:7px;background:rgba(255,255,255,.16);overflow:hidden;margin:10px 0}#yumiBox .bar span{position:absolute;inset:0 auto 0 0;background:#d9a25a}#yumiBox .bar.full span{background:#6ebe78}
#yumiBox .marks{display:flex;gap:6px;font-size:14px}#yumiBox .marks span{flex:1;text-align:center;padding:5px 0;border-radius:6px;background:rgba(255,255,255,.1);white-space:nowrap}
#yumiBox .keys{display:flex;gap:8px}#yumiBox .keys button{flex:1;min-height:52px;font-size:17px;white-space:nowrap;touch-action:manipulation}#yumiBox .keys button:first-child{flex:2;font-size:20px;background:#c4432a}
#yumiBtn[hidden],#yumiBox[hidden],#yumiBox button[hidden],#yumiBox p:empty{display:none}
@media (max-height:620px){#yumiBox{gap:5px;padding:8px 12px}#yumiBox .row{grid-template-columns:100px 1fr}#yumiTgt{width:100px;height:100px}#yumiBox .keys button{min-height:40px}}
@media (max-width:600px){#yumiBtn{left:calc(50% - 65px);padding:0 16px;font-size:16px}}
</style><button id="yumiBtn" hidden>弓を射る</button><section id="yumiBox" hidden aria-label="弓"><h2></h2><div class="row"><div id="yumiTgt"><img src="data/mato.png" alt=""><i></i></div><div><p></p><div class="bar"><span></span></div><div class="marks"><span></span><span></span><span></span></div></div></div><p aria-live="polite"></p><div class="keys"><button>引く</button><button hidden>遠射</button><button>やめる</button></div></section>`;
document.body.append(ui);
const $ = (q) => ui.querySelector(q),
  btn = $('#yumiBtn'),
  box = $('#yumiBox'),
  title = $('h2'),
  tgt = $('#yumiTgt'),
  img = $('img'),
  ret = $('#yumiTgt i'),
  windEl = $('.row p'),
  bar = $('.bar'),
  marks = [...ui.querySelectorAll('.marks span')],
  msg = $('#yumiBox > p'),
  [go, farBtn, stop] = ui.querySelectorAll('.keys button');
const K = () => (G.far ? FAR : { scale: 1, drop: 1, wind: 1, noise: 1, view: A.view, aim: A.aim });
const WIND = (w) => {
  const a = abs(w);
  return a < 0.12 ? '風　無風' : `風　${w < 0 ? '←' : '→'} ${a < 0.4 ? 'そよ風' : a < 0.7 ? 'やや強い' : '強い'}`;
};
function newWind() {
  const r = rnd();
  G.dropK = 0.75 + rnd() * 0.5;
  G.wind = (rnd() < 0.5 ? -1 : 1) * (r < 0.2 ? 0 : r < 0.55 ? 0.15 + rnd() * 0.25 : r < 0.85 ? 0.4 + rnd() * 0.3 : 0.7 + rnd() * 0.3);
}
export function enter(far = false) {
  if (!site || !eyeNow || !within()) return;
  const keep = G?.fov ?? eyeNow.fov;
  G = { far, site, tx: far ? site.fx : site.x, tz: far ? site.fz : site.tz, phase: 'aim', t: 0, ax: 0, ay: 0, shots: [], fov: keep, wph: 0, p: 0 };
  G.ty = terrain.Y(G.tx, G.tz) + FACE;
  G.x = G.tx;
  G.z = G.tz + 41 * K().scale;
  G.m = Math.round(41 * K().scale);
  G.pose = -1;
  stage.play('yumi', G.tx, G.ty, G.tz, box);
  player.face(PI/2);
  newWind();
  Object.assign(eyeNow, { x: G.x, z: G.z, yaw: 0 });
  document.body.classList.add('playing');
  talk.pause(true);
  talk.hush();
  title.textContent = `${site.name}の射場　${far ? '遠射 ' : ''}約${G.m}m`;
  img.style.width = 100 / K().view + '%';
  msg.textContent = '';
  go.textContent = '引く';
  go.disabled = false;
  farBtn.hidden = true;
  tgt.querySelectorAll('b').forEach((e) => e.remove());
  show();
}
function leave() {
  eyeNow.fov = G.fov;
  eyeNow.pitch = 0;
  stage.end('yumi');
  G = null;
  box.hidden = true;
  bows[4].visible = false;
  document.body.classList.remove('playing');
  talk.pause(false);
}
// 引いた力 p（1で満ちる）と、長く保ちすぎた腕の震え
function power() {
  if (G.phase !== 'draw') return { p: G.phase === 'aim' ? 0 : G.p, shake: 0 };
  if (G.t < A.full) return { p: max(0.05, (G.t / A.full) ** 0.8), shake: 0 };
  const over = G.t - A.full - A.hold;
  return over < 0 ? { p: 1, shake: 0 } : { p: max(0.55, 1 - over * A.tire), shake: over * A.shake };
}
function wobble() {
  if (G.phase !== 'draw') return [0, 0];
  const { p, shake } = power(),
    t = G.t + G.wph,
    s = 0.05 + 0.06 * (1 - min(1, p)),
    r = shake * 0.9;
  return [sin(t * 1.3) * s + sin(t * 0.71 + 1) * s * 0.6 + (sin(t * 23) + sin(t * 31 + 2) * 0.6) * r * 0.45, sin(t * 1.05 + 0.5) * s * 0.8 + sin(t * 0.53) * s * 0.5 + (sin(t * 27 + 1) + sin(t * 37) * 0.5) * r * 0.4];
}
function press() {
  if (!G || go.disabled) return;
  if (G.phase === 'done') return enter(G.far);
  if (G.phase === 'aim') {
    Object.assign(G, { phase: 'draw', t: 0, pose: 0, wph: rnd() * 50 });
    go.textContent = '放つ';
    msg.textContent = '';
    bus.emit('sfx', { k: 'yumi.hiku' });
    return;
  }
  if (G.phase !== 'draw') return;
  const { p, shake } = power(),
    [wx, wy] = wobble(),
    k = K(),
    n = () => (rnd() - 0.5) * 2 * A.noise * k.noise,
    dx = G.ax + wx + (G.wind * A.wind * k.wind) / p + n(),
    dy = G.ay + wy - (A.drop * k.drop * G.dropK) / (p * p) + n(),
    g = G;
  Object.assign(G, { phase: 'fly', p: 0, wob: [wx, wy] });
  go.disabled = true;
  G.release = from => {
    bus.emit('sfx', { k:'yumi.tsuru' });
    shoot(from, hitAt(G.tx, G.ty, G.tz, dx, dy), G.far ? 3.3 : 2.2, A.fly * (G.far ? 1.35 : 1), () => g === G && landed(dx, dy, p, shake));
  };
}
function landed(dx, dy, p, shake) {
  const r = hypot(dx, dy),
    pt = score(r),
    k = K();
  bus.emit('sfx', { k: r < 1 ? 'yumi.mato' : 'yumi.tsuchi', v: 1 });
  if (r < 0.3) bus.emit('sfx', { k: 'oh', v: r < 0.12 ? 1 : 0.7 });
  G.shots.push({ r, pt });
  const e = document.createElement('b');
  e.textContent = G.shots.length;
  e.style.left = 50 + (clamp(dx, -k.view, k.view) / k.view) * 50 + '%';
  e.style.top = 50 - (clamp(dy, -k.view, k.view) / k.view) * 50 + '%';
  tgt.append(e);
  msg.textContent = r < 0.12 ? 'ど真ん中！' : r < 0.3 ? '中った！　黒星だ' : r < 1 ? '的に当たった' : '外れて垜に刺さった' + (dy < -1 ? (shake > 0 ? '　待ちすぎて腕が疲れた' : p < 0.9 ? '　引きが足りない' : '　矢は落ちる') : abs(dx) > 1 ? (abs(G.wind) > 0.12 && G.wind < 0 === dx < 0 ? '　風に流された' : '　横にそれた') : dy > 1 ? '　上へ抜けた' : '');
  go.disabled = false;
  if (G.shots.length < 3) {
    G.phase = 'aim';
    go.textContent = '引く';
    return newWind();
  }
  G.phase = 'done';
  const n = G.shots.filter((s) => s.r < 1).length,
    c = G.shots.filter((s) => s.r < 0.3).length,
    sum = G.shots.reduce((a, s) => a + s.pt, 0),
    had = S.centers >= 3,
    b = G.far ? 'bestFar' : 'best',
    rec = sum > S[b];
  S.centers += c;
  S[b] = max(S[b], sum);
  const say = c >= 2 ? '見事。正月の射礼に出ても恥ずかしくないぞ' : n === 3 ? '三本とも的に入れたか。風もよう見ておる' : n === 2 ? '筋はよい。満ちるまで待てば、もっと中る' : n === 1 ? '一本は的に入った。矢の落ちと風を見るのだ' : 'はは、垜の土が喜んでおる。黒星の上と風上を狙え';
  msg.textContent = `合計 ${sum}点／30点（最高 ${S[b]}点${rec ? '・更新' : ''}）　${who(G.site)}「${say}」`;
  bus.emit('note', { t: `${G.site.name}の射場で${G.far ? '遠射' : '弓'}を射させてもらった。約${G.m}mを三本で${sum}点。${who(G.site)}は「${say}」と言った。` });
  if (n >= 2 && S.day !== clock.now().day) (S.day = clock.now().day), quest.give('米'); // 褒美は1日に1度
  save();
  go.textContent = 'もう一度';
  farBtn.hidden = G.far || S.centers < 3;
  if (!had && S.centers >= 3) msg.textContent += '　遠射を許された';
}
btn.onclick = () => enter();
go.onclick = press;
farBtn.onclick = () => enter(true);
stop.onclick = () => G && leave();
tgt.onpointerdown = tgt.onpointermove = (e) => {
  if (!G || !(e.buttons || e.type === 'pointerdown') || G.phase === 'fly' || G.phase === 'done') return;
  const r = tgt.getBoundingClientRect(),
    k = K();
  G.ax = clamp((((e.clientX - r.left) / r.width) * 2 - 1) * k.view, -k.aim, k.aim);
  G.ay = clamp((1 - ((e.clientY - r.top) / r.height) * 2) * k.view, -k.aim, k.aim);
};
let drawKey = null;
addEventListener('keydown', (e) => {
  if (!G) return;
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1], KeyA:[-1,0], KeyD:[1,0], KeyW:[0,1], KeyS:[0,-1] }[e.code],
    a = K().aim;
  if (['Space','Enter','KeyF'].includes(e.code)) {
    if (!e.repeat) {
      const started = G.phase === 'aim';
      press();
      drawKey = started && G.phase === 'draw' ? { game:G, code:e.code, since:performance.now() } : null;
    }
  }
  else if (e.code === 'Escape') leave();
  else if (d && (G.phase === 'aim' || G.phase === 'draw')) (G.ax = clamp(G.ax + d[0] * 0.06, -a, a)), (G.ay = clamp(G.ay + d[1] * 0.06, -a, a));
  else return;
  e.preventDefault();
  e.stopPropagation();
}, true);
addEventListener('keyup', (e)=>{
  if(drawKey?.code!==e.code)return;
  const key=drawKey;
  drawKey=null;
  if(G!==key.game||G.phase!=='draw'||performance.now()-key.since<300)return;
  e.preventDefault();e.stopPropagation();
  press();
},true);
function show() {
  box.hidden = false;
  const { p } = power(),
    [wx, wy] = G.phase === 'fly' ? G.wob : wobble(),
    v = K().view;
  ret.style.left = 50 + ((G.ax + wx) / v) * 50 + '%';
  ret.style.top = 50 - ((G.ay + wy) / v) * 50 + '%';
  windEl.textContent = WIND(G.wind);
  bar.firstChild.style.width = p * 100 + '%';
  bar.classList.toggle('full', p > 0.98);
  marks.forEach((m, i) => (m.textContent = G.shots[i] ? G.shots[i].pt + '点' : '・'));
}

export function tick(dt, eye) {
  eyeNow = eye;
  if (!boards) return;
  const near = eye.room || eye.fly || eye.ride ? null : SITES.find((s) => abs(eye.x - s.x) < DRAW && abs(eye.z - (s.sz + s.tz) / 2) < DRAW) || null;
  if (G && (near !== G.site || !eye.walk)) leave();
  if (near !== site) {
    if (site?.g) site.g.visible = false;
    site = near;
    if (site) {
      if (!arrows) build();
      if (!site.g) dress(site);
      site.g.visible = true;
      stuck.length = 0;
    }
  }
  btn.hidden = true;
  if (!site) {
    if (arrows?.count) (arrows.count = 0), bows.forEach((b) => (b.visible = false)), team?.forEach((o) => post.show(o.p, false));
    return;
  }
  const on = within();
  if (on && !team) crew();
  held = [];
  team?.forEach((o, i) => {
    post.show(o.p, on);
    bows[i].visible = on;
  });
  if (on) practice(min(dt, 0.1));
  if (G && !on && G.phase !== 'fly') leave();
  if (G) {
    G.t += min(dt, 0.1);
    eye.x = G.x;
    eye.z = G.z;
    if (G.phase==='draw') G.pose = min(motion.hold, G.t);
    else if (G.pose >= 0) G.pose = min(motion.end,G.pose + min(dt,.1));
    player.act({ clip:G.pose >= 0 ? 'yumi' : 'idle', t:max(0,G.pose), yaw:PI/2, fix:true, shake:power().shake });
    show();
  } else btn.hidden = !on || !eye.walk || talk.isOpen() || hypot(eye.x - site.x, eye.z - site.sz) > 9;
}
export function render(dt) {
  if (!site || !arrows) return;
  if (G) {
    const b = bows[4];
    const hands = player.hands();
    hands.sort((a,b) => a.z-b.z);
    const grip = hands[0] || new THREE.Vector3(G.x-.45, standY(G.x,G.z)+1.05,G.z-.35);
    b.visible = true;
    const t = G.pose;
    const pull = t >= .6 && t < motion.release ? THREE.MathUtils.smoothstep(t,.6,.8) : 0;
    setBow(b, grip, hands[1], 0, pull, t);
    if (t >= .3 && t < motion.release) nocked(b);
    if (G.release && t >= motion.release) {
      const release = G.release;
      G.release = null;
      release(b.position.clone().addScaledVector(FWD,.28).toArray());
    }
  }
  drawArrows(min(dt,.1));
}
export { HOURS_ as HOURS };
export const info = () => ({ site: site?.name || null, open: within(), arrows: stuck.length, S, G: G && { ...G, site: G.site.name } });
export const aim = (x, y) => G && ((G.ax = x), (G.ay = y));
