import * as player from '../player/sugata.js';
import * as stage from '../player/play-camera.js';
import { THREE, sin, cos, hypot, min, max, round } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import { standY } from '../people/body.js';
import { scene } from '../presentation/scatter.js';
import { Y } from '../world/terrain.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
/* 釣り：水辺で糸を垂らし、当たりに合わせ、おとなしい間だけ巻く。場所・釣れる魚・季節・引き合いの強さ・文は、今の版の釣りのまま（長さは m に直した）
   竿は、そばの釣り人（town.js の MORE）に借りる。釣った魚は持ち物に入り、頼みごとの条件（has:鮎 など）になる */
const season = () => (((clock.now().day - 1) % 360) + 360) % 360;
// x,z＝立つ所、lx,lz＝向く先、cast＝糸を垂らす遠さ、dy＝立つ所の地面から水面まで（今の版で測った値）
const HAYA = ['ハヤ', 0.25],
  FUNA = ['鮒', 0.5],
  AYU = ['鮎', 0.4];
export const SPOTS = [
  { name: '鴨川の河原', x: 2267.4, z: 2901.8, lx: 2276.1, lz: 2901.8, cast: 8, dy: 0.05, fish: () => (season() >= 120 && season() < 300 ? [HAYA, FUNA, AYU, AYU] : [HAYA, FUNA]) },
  { name: '右京の湿地', x: -1385.3, z: 2986.9, lx: -1376.4, lz: 2985.3, cast: 4, dy: 0.34, fish: () => [FUNA, ['鯉', 0.9], ['鯰', 0.8], ['ドジョウ', 0.15]] },
  { name: '堀川のほとり', x: 854, z: 2000, lx: 862, lz: 2000, cast: 6, dy: -1.68, fish: () => [FUNA, HAYA] },
  { name: '西堀川のほとり', x: -854, z: 2000, lx: -862, lz: 2000, cast: 6, dy: -1.73, fish: () => [FUNA, HAYA] },
  { name: '神泉苑', x: 320, z: 910, lx: 430, lz: 860, no: '禁苑なので釣れぬ' },
];
const CM = { 鮎: [15, 24], 鮒: [14, 25], ハヤ: [10, 16], 鯉: [30, 55], 鯰: [30, 50], ドジョウ: [8, 13] };
const FIGHT = { warn: 380, calm: [1600, 2800], thrash: [700, 900, 400], reel: [0.5, 0.2], tenCalm: 0.12, tenThrash: 1.1, tenDown: 0.7, back: 0.04 };
const REACH = 7,
  ROD = '釣竿';

const ui = document.createElement('div');
ui.innerHTML = `<style>
#fishBtn{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(248px + env(safe-area-inset-bottom));min-height:48px;padding:0 22px;background:#2f6a8f;border-radius:24px;font-size:18px;box-shadow:0 2px 12px rgba(0,0,0,.35)}
#fishBox{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(12px + env(safe-area-inset-bottom));width:min(520px,calc(100% - 24px));padding:14px 18px;background:rgba(30,18,14,.92);border-radius:8px;z-index:5}
#fishBox h2{font-size:16px;color:#e8b48c;margin:0 0 4px}#fishBox p{font-size:19px;line-height:1.6;min-height:1.6em;margin:0 0 10px}
#fishBox.now{outline:3px solid #ffd27a}
#fishBox .fight{display:grid;grid-template-columns:auto 1fr;gap:6px 12px;align-items:center;font-size:14px;margin-bottom:12px}
#fishBox .bar{height:16px;border-radius:4px;background:rgba(255,255,255,.16);overflow:hidden}#fishBox .bar i{display:block;height:100%;width:0}
#fishBox .cs{display:flex;gap:8px}#fishBox .cs button{flex:1;min-height:52px;font-size:18px;background:rgba(255,255,255,.12)}
#fishBox .cs button.main{flex:2;background:#2f6a8f;touch-action:none;user-select:none;-webkit-user-select:none}#fishBox .cs button.main.on{background:#4a90bb}
#fishBox [hidden]{display:none!important}
body.playing :is(#talkBtn,#actBtn,#liftBtn,#stick,footer){display:none!important}
@media (max-width:600px){#fishBtn{left:calc(50% - 65px);padding:0 16px;font-size:16px;white-space:nowrap}}
</style><button id="fishBtn" hidden></button><section id="fishBox" hidden aria-label="釣り"><h2></h2><p aria-live="polite"></p><div class="fight"><span>寄せた</span><div class="bar"><i style="background:#4a90bb"></i></div><span>糸の張り</span><div class="bar"><i></i></div></div><div class="cs"></div></section>`;
document.body.append(ui);
const btn = document.getElementById('fishBtn'),
  box = document.getElementById('fishBox'),
  msg = box.querySelector('p'),
  fight = box.querySelector('.fight'),
  [distBar, tenBar] = fight.querySelectorAll('i'),
  cs = box.querySelector('.cs');
let near = null,
  F = null, // 釣っている間だけ { S, phase, … }
  T = 0;
const say = (t) => msg.textContent !== t && (msg.textContent = t);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const isOpen = () => !!F;

function open(S, eye) {
  if (S.no) return bus.emit('notice', { t: S.no });
  if (!quest.items()[ROD]) return bus.emit('notice', { t: 'そばの釣り人に話しかけて、竿を借りよう' });
  const a = Math.atan2(S.lx - S.x, S.lz - S.z);
  Object.assign(eye, { x: S.x, z: S.z, yaw: a + Math.PI, pitch: S.dy < -1 ? -0.38 : -0.24 });
  document.body.classList.add('playing');
  talk.pause(true);
  F = { S, fx: sin(a), fz: cos(a), hx: S.x + sin(a) * S.cast, hz: S.z + cos(a) * S.cast, wy: Y(S.x, S.z) + S.dy };
  box.hidden = false;
  box.querySelector('h2').textContent = S.name;
  cast();
}
function close() {
  stage.end('fish');
  document.body.classList.remove('playing');
  talk.pause(false);
  F = null;
  box.hidden = true;
  if (G) G.visible = false;
}
function phase(p, text) {
  F.phase = p;
  F.since = T;
  F.reel = false;
  say(text);
  box.classList.toggle('now', p === 'bite');
  fight.hidden = p !== 'fight';
  cs.replaceChildren();
  const b = (t, fn, cls) => {
    const e = document.createElement('button');
    e.textContent = t;
    if (cls) e.className = cls;
    if (fn) e.onclick = fn;
    cs.append(e);
    return e;
  };
  if (p === 'wait' || p === 'bite') b('かける', strike, 'main');
  else if (p === 'fight') {
    const r = b('巻く（押し続ける）', null, 'main'),
      set = (v) => () => {
        if (!F) return;
        F.reel = v;
        r.classList.toggle('on', v);
      };
    r.onpointerdown = (e) => (r.setPointerCapture(e.pointerId), set(true)());
    r.onpointerup = r.onpointercancel = set(false);
    r.oncontextmenu = (e) => e.preventDefault();
    F.press = set;
  } else if (p === 'landed') {
    b('持ち帰る', () => (quest.give(F.fish[0]), bus.emit('note', { t: `${F.fish[0]}を釣り、持ち帰った。` }), phase('done', F.fish[0] + 'を持ち帰った')), 'main');
    b('放す', () => phase('done', F.fish[0] + 'を水へ放した'));
    return;
  } else b('もう一度', cast, 'main');
  b('やめる', close);
}
const splash = (v) => {
  F.splashAt = T + 350 + Math.random() * 250;
  bus.emit('sfx', { k: 'splash', x: F.hx, z: F.hz, v });
};
function cast() {
  Object.assign(F, { fish: pick(F.S.fish()), dist: 1, ten: 0, seed: Math.random() * 6, biteAt: T + 2500 + Math.random() * 7000 });
  phase('wait', '糸を垂らして、当たりを待つ…');
  splash(0.6);
}
function strike() {
  if (F.phase === 'wait') return phase('done', '早すぎた。魚は逃げた');
  if (F.phase !== 'bite') return;
  Object.assign(F, { state: 'calm', until: T + 1000 });
  phase('fight', 'かかった！ おとなしい時に巻く。暴れたら手を止める');
}
function pull(dt) {
  const H = FIGHT,
    b = F.fish[1];
  if (T >= F.until) {
    const was = F.state;
    F.state = was === 'calm' ? 'warn' : was === 'warn' ? 'thrash' : 'calm';
    F.until = T + (F.state === 'warn' ? H.warn : F.state === 'thrash' ? H.thrash[0] + b * H.thrash[1] + Math.random() * H.thrash[2] : (H.calm[0] + Math.random() * (H.calm[1] - H.calm[0])) * (1 - b * 0.3));
    say(F.state === 'calm' ? 'おとなしくなった。巻け' : '暴れだした！ 手を止めろ');
  }
  const wild = F.state === 'thrash';
  if (wild && T > F.splashAt) splash(0.8);
  if (F.reel) {
    F.ten += (wild ? H.tenThrash : H.tenCalm) * dt;
    F.dist -= (wild ? 0.03 : H.reel[0] - b * H.reel[1]) * dt;
  } else {
    F.ten -= H.tenDown * dt;
    if (wild) F.dist += H.back * dt;
  }
  F.ten = max(0, F.ten);
  F.dist = min(1, F.dist);
  distBar.style.width = round((1 - F.dist) * 100) + '%';
  tenBar.style.width = round(min(1, F.ten) * 100) + '%';
  tenBar.style.background = F.ten > 0.7 ? '#d0573d' : F.ten > 0.4 ? '#d49a2a' : '#6a9a5a';
  if (F.ten >= 1) phase('done', '暴れている時に巻いて、糸が切れた');
  else if (F.dist <= 0) {
    const [a, z] = CM[F.fish[0]];
    bus.emit('deed', { k: 'fish', v: F.fish[0] });
    phase('landed', `${F.fish[0]}（約${round(a + Math.random() * (z - a))}cm）が釣れた！ 持ち帰るか、放すか`);
  }
}
// 竿・糸・波紋・魚の影
let G = null;
function build() {
  const m = (g, o) => new THREE.Mesh(g, new THREE.MeshBasicMaterial(o)),
    add = (o) => (G.add(o), o);
  G = new THREE.Group();
  G.pole = add(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.022, 1, 6), new THREE.MeshLambertMaterial({ color: 7031338 })));
  G.line = add(m(new THREE.CylinderGeometry(0.004, 0.004, 1, 4), { color: 15525586 }));
  G.ring = add(m(new THREE.RingGeometry(0.16, 0.24, 24).rotateX(-Math.PI / 2), { color: 13624558, transparent: true, depthWrite: false }));
  G.shade = add(m(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), { color: 1318954, transparent: true, depthWrite: false }));
  G.at = new THREE.Vector3();
  scene.add(G);
}
const A = new THREE.Vector3(),
  B = new THREE.Vector3(),
  UP = new THREE.Vector3(0, 1, 0);
function between(o, a, b) {
  const d = b.clone().sub(a),
    l = d.length() || 1;
  o.position.copy(a).addScaledVector(d, 0.5);
  o.scale.set(1, l, 1);
  o.quaternion.setFromUnitVectors(UP, d.multiplyScalar(1 / l));
}
function draw() {
  if (!G) build();
  G.visible = true;
  const t = T / 1000,
    { fx, fz, hx, hz, wy, phase: p } = F,
    wild = p === 'fight' && F.state !== 'calm',
    bend = wild ? -0.4 + sin(t * 26) * 0.1 : p === 'fight' ? -0.12 : p === 'bite' ? sin(t * 22) * 0.08 : p === 'landed' ? 0.5 : 0,
    d = p === 'fight' ? F.dist * 2.5 : 0,
    side = p === 'fight' ? (wild ? sin(t * 9) * 0.6 : sin(t * 1.3) * 0.2) : p === 'wait' ? sin(t * 0.55 + F.seed) * 0.7 : 0;
  // 影は手もとへ寄ってくる
  const sx = hx + fx * d - fz * side,
    sz = hz + fz * d + fx * side;
  const hands = player.hands();
  const hand = hands.sort((a,b)=>(b.x-a.x)*fx+(b.z-a.z)*fz)[0];
  if (hand) A.copy(hand);
  else A.set(F.S.x + fx*.45 - fz*.3, standY(F.S.x,F.S.z)+1.05,F.S.z + fz*.45 + fx*.3);
  B.set(A.x+fx*2.45, A.y+.57+bend, A.z+fz*2.45);
  between(G.pole, A, B);
  const out = p === 'landed' || p === 'done';
  A.set(p === 'fight' ? sx : hx, wy, p === 'fight' ? sz : hz);
  if (out) A.set(B.x, B.y - 1.1, B.z);
  between(G.line, B, A);
  const hit = p === 'bite' || p === 'fight';
  G.ring.position.set(p === 'fight' ? sx : hx, wy + 0.03, p === 'fight' ? sz : hz);
  G.ring.material.opacity = hit ? 0.45 + 0.3 * sin(t * 6) : 0;
  G.ring.scale.setScalar(1 + (wild ? 1.2 + 0.6 * sin(t * 14) : 0.4 + 0.2 * sin(t * 3)));
  const L = 0.15 + F.fish[1] * 0.35;
  G.shade.visible = !out;
  G.shade.material.opacity = 0.45;
  G.shade.position.set(sx, wy + 0.015, sz);
  G.shade.rotation.y = Math.atan2(fx, fz) + (wild ? sin(t * 9) : 0.5 * sin(t));
  G.shade.scale.set(L * 0.4, 1, L);
}
let eyeNow = null;
btn.onclick = () => near && open(near, eyeNow);
addEventListener(
  'keydown',
  (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (!F) {
      if (e.code === 'KeyF' && !btn.hidden && !e.repeat) open(near, eyeNow);
      return;
    }
    if (e.code === 'Escape') close();
    else if (['Space', 'Enter', 'KeyF'].includes(e.code)) {
      e.preventDefault();
      if (F.phase === 'fight') F.press(true)();
      else if (!e.repeat) (F.phase === 'done' ? cast : F.phase === 'landed' ? () => {} : strike)();
    } else return;
    e.stopPropagation();
  },
  true,
);
addEventListener('keyup', (e) => F?.phase === 'fight' && ['Space', 'Enter', 'KeyF'].includes(e.code) && F.press(false)());
export function tick(now, dt, eye) {
  T = now;
  eyeNow = eye;
  if (F) {
    btn.hidden = true;
    if (!eye.walk || hypot(eye.x - F.S.x, eye.z - F.S.z) > 1.5) return close(); // 歩いて離れたら、やめる
    if (F.phase === 'wait' && T > F.biteAt) (phase('bite', '来た！ 今、合わせろ！'), splash(1));
    else if (F.phase === 'bite' && T - F.since > 1100) phase('done', '遅かった。魚に逃げられた');
    else if (F.phase === 'fight') pull(dt);
    stage.play('fish', F.hx,F.wy,F.hz,box);
    player.act({ clip:'sit', t:1.1, yaw:Math.atan2(F.fx,F.fz), fix:true });
    return;
  }
  near = null;
  const h = clock.now().hour;
  if (eye.walk && !talk.isOpen() && h >= 5 && h < 18.5)
    for (const s of SPOTS) if (hypot(eye.x - s.x, eye.z - s.z) < REACH) near = s;
  btn.hidden = !near;
  if (near) btn.textContent = '釣る';
}
export const render = () => F && draw();
export const info = () => F && { phase: F.phase, state: F.state, dist: F.dist, ten: F.ten, fish: F.fish[0] };
// 竿を貸す会話（文は今の版の釣り人のもの）
export function load(L) {
  L.dialogs.push(
    { id: 'fish-rod', hid: 'tsuribito', if: '!has:' + ROD, title: '釣り人', start: 's', nodes: { s: { t: '今日はよう釣れた', c: [['竿を借りて釣る', 'a'], ['また今度', '$end']] }, a: { t: '竿を貸そう。日のあるうちに返しに来い。', give: ROD, end: true } } },
    { id: 'fish-talk', hid: 'tsuribito', if: 'has:' + ROD, title: '釣り人', start: 's', nodes: { s: { t: '今日はよう釣れた', c: [['竿を返す', 'b'], ['まだ借りておく', '$end']] }, b: { t: 'また明日おいで', take: ROD, end: true } } },
  );
}
