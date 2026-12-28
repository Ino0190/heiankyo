import { THREE, sin, hypot, clamp, min, max, abs } from '../core/core.js';
import * as bus from '../core/bus.js';
import { scene } from '../presentation/scatter.js';
import { standY } from '../people/body.js';
import * as controls from '../player/controls.js';
import * as yubi from '../player/yubi.js';
import * as omakase from '../player/omakase.js';
import * as quest from '../story/quest.js';
import * as talk from '../story/talk.js';
import * as setpiece from '../story/setpiece.js';
import * as kikigaki from '../story/kikigaki.js';
/* 最初の手ほどき：羅城門の外で竹丸に会い、門まで歩き、泥にはまった牛車を手伝って笛をもらう（今の版の HEIAN_LESSON。順番と文はそのまま。
   ボタンの名前や場所が今の版と違う所だけ、こちらの画面に合わせてある）。☰ から始める。頼みごとの進み具合は消さず、済んだ段は飛ばす */
const KEY = 'heian2-tehodoki';
const { eye } = controls;
const TOUCH = matchMedia('(pointer:coarse)').matches,
  PUSH = TOUCH ? 'タップ' : 'クリック';
const g = quest.get,
  CART = 'kuruma_nukarumi',
  RAJ = 'lesson_rajomon';
const inumaru = () => setpiece.spot(CART, 'inumaru'),
  wheel = () => setpiece.actSpot(CART);
const STEPS = [
  { t: '練習を始めます。歩く・話す・手伝う の3つを順に試そう（約2分）', done: (L) => L.t > 4.5 },
  {
    ch: '話す',
    t: `だれかが寄ってきた。「あれが羅城門だ。門の方を${PUSH}すると、そっちへ歩いていけるぞ」。まずは話を聞こう`,
    show: (L) => (setpiece.cue('lesson:start'), (L.call = 1.4)),
    tick: (L, dt) => L.call && (L.call -= dt) <= 0 && ((L.call = 0), talk.withId('takemaru')),
    skip: () => g(RAJ) >= 1,
    done: (L) => {
      if (talk.isOpen()) L.met = true;
      if (g(RAJ) >= 1) return true;
      if (L.met && !talk.isOpen()) return quest.set(RAJ + '=1'), true;
      return false;
    },
  },
  { ch: '歩く', t: `地面を${PUSH}すると、そこへ歩く。光っている所を${PUSH}して、羅城門の方へ歩いてみよう。もう一度${PUSH}すると走る`, mark: () => ({ x: 0, z: 4583, t: `ここを${PUSH}して、門の方へ歩こう` }), done: () => hypot(eye.x, eye.z - 4583) < 15 },
  { ch: '歩く', t: '門に近づくと「発見　羅城門」の札が出て、聞き書き帳に残る。都のいろいろな所が、こうして知るたびに増えていく', done: (L) => L.t > (kikigaki.seen().has('rajomon') ? 5 : 12) },
  {
    ch: '手伝う',
    t: `牛が鳴いている。羅城門をくぐった先で、牛車が泥にはまって牛飼の童（犬丸）が困っている。目印を${PUSH}して近づき、話しかけて「手伝おう」を選ぼう`,
    mark: () => ({ ...inumaru(), near: 2, t: `犬丸（牛飼の童）：目印を${PUSH}すると近づく`, who: 'inumaru' }),
    skip: () => g(CART) >= 1,
    done: () => g(CART) >= 1,
  },
  {
    ch: '手伝う',
    t: `沈んだ車輪は後ろにある。画面の端の「振り返ろう」の札を${PUSH}するか、その札の方へ${TOUCH ? '指でなぞって' : '画面をドラッグして'}、車輪を画面の真ん中に入れよう`,
    mark: () => ({ ...wheel(), look: true, t: '振り返ろう：沈んだ車輪' }),
    skip: () => g(CART) >= 2,
    done: (L) => L.on,
  },
  { ch: '手伝う', t: `車の後ろへ回り、沈んだ車輪のそば（光っている所）で「車輪を持ち上げる」を押そう`, mark: () => ({ ...wheel(), near: 0.8, t: 'ここで「車輪を持ち上げる」' }), skip: () => g(CART) >= 2, done: () => g(CART) >= 2 },
  { ch: '話す', t: '車輪が抜けた。犬丸にもう一度話しかけて、お礼（竹笛）を受け取ろう', mark: () => ({ ...inumaru(), near: 2, t: `犬丸（牛飼の童）：目印を${PUSH}すると近づく`, who: 'inumaru' }), skip: () => g(CART) >= 9, done: () => g(CART) >= 9 },
  { t: 'これで練習はおしまい。遠くへは「地図」から行き先を選んで「すぐ移る」。今日できることは「頼みごと」の「今日の都」にまとまっている。練習は ☰ からいつでもできる', end: true },
];
document.head.insertAdjacentHTML(
  'beforeend',
  `<style>#tehodoki{position:fixed;left:50%;transform:translateX(-50%);top:calc(78px + env(safe-area-inset-top));width:min(620px,calc(100% - 28px));padding:12px 16px;background:rgba(250,244,232,.95);color:#2b1d14;border-radius:8px;z-index:5;font-size:17px;line-height:1.65;box-shadow:0 3px 16px rgba(0,0,0,.3)}
#tehodoki small{display:block;font-size:14px;color:#7a5634}#tehodoki button{float:right;margin:-4px -6px 0 12px;min-height:44px;padding:0 14px;background:rgba(122,86,52,.14);color:#2b1d14;font-size:16px;border-radius:6px}
#tePin{position:fixed;left:0;top:0;padding:8px 14px;min-height:44px;background:#ffd24a;color:#2b1d14;border-radius:22px;font-size:16px;white-space:nowrap;z-index:4;box-shadow:0 2px 10px rgba(0,0,0,.35)}#tehodoki[hidden],#tePin[hidden]{display:none}
@media (max-width:520px){#tehodoki{top:calc(130px + env(safe-area-inset-top));font-size:16px}#tePin{font-size:15px;padding:6px 12px;white-space:normal;text-wrap:balance;max-width:70vw}}</style>`,
);
const box = document.createElement('section'),
  pin = document.createElement('button');
box.id = 'tehodoki';
box.setAttribute('role', 'status');
box.setAttribute('aria-live', 'polite');
box.innerHTML = '<button>× やめる</button><small></small><p></p>';
box.hidden = pin.hidden = true;
pin.id = 'tePin';
document.body.append(box, pin);
const [quit, sub, text] = box.children;
let L = null, // { i, t, ok, met, call, on }
  mark = null;
quit.onclick = () => stop();
pin.onclick = () => {
  if (!mark) return;
  if (mark.look) return (L.turn = Math.atan2(eye.x - mark.x, eye.z - mark.z));
  if (mark.who && hypot(mark.x - eye.x, mark.z - eye.z) < 3) return talk.withId(mark.who);
  yubi.to({ x: mark.x, z: mark.z, near: mark.near }, yubi.going());
};
function show(i) {
  while (STEPS[i]?.skip?.()) i++;
  const s = STEPS[i];
  if (!s) return stop();
  L = { i, t: 0, ok: 0 };
  sub.textContent = s.ch ? '練習・' + s.ch : s.end ? '' : '練習';
  text.textContent = s.t;
  quit.textContent = s.end ? '× 閉じる' : '× やめる';
  if (s.end) localStorage.setItem(KEY, 'done');
  s.show?.(L);
}
export const on = () => !!L;
export function start() {
  if (omakase.on()) omakase.stop();
  if (talk.isOpen()) talk.close();
  bus.emit('utsuru', {}); // 空から降りる場面を出さない
  controls.go('大路');
  Object.assign(eye, { x: 0, z: 4663, yaw: 0, pitch: 0 });
  localStorage.setItem(KEY, 'run');
  box.hidden = false;
  show(0);
}
export function stop() {
  if (!L) return;
  if (localStorage.getItem(KEY) !== 'done') localStorage.setItem(KEY, 'skip');
  L = null;
  mark = null;
  box.hidden = pin.hidden = true;
  if (sign) sign.visible = false;
}
// 光る地面と矢印
let sign = null;
function lit(m, dt, cam) {
  if (!sign) {
    const mat = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }),
      flat = (geo, m) => new THREE.Mesh(geo.rotateX(-Math.PI / 2), m),
      gold = new THREE.MeshBasicMaterial({ color: 0xffd04a, fog: false, depthTest: false, transparent: true, opacity: 0.92 });
    sign = new THREE.Group();
    const arrow = new THREE.Group(),
      head = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.8, 16).rotateX(Math.PI).translate(0, 0.4, 0), gold),
      stem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.7, 10).translate(0, 1.1, 0), gold);
    head.renderOrder = stem.renderOrder = 20;
    arrow.add(head, stem);
    sign.add(flat(new THREE.CircleGeometry(1.4, 40), mat(0xffc850, 0.35)), flat(new THREE.RingGeometry(1.36, 1.56, 48), mat(0xffe0a0, 0.9)), flat(new THREE.RingGeometry(1.45, 1.65, 48), mat(0xffe0a0, 0.6)), arrow);
    scene.add(sign);
  }
  const t = (sign.userData.t = (sign.userData.t || 0) + dt),
    k = (t % 1.6) / 1.6,
    [disc, , wave, arrow] = sign.children;
  sign.visible = true;
  sign.position.set(m.x, standY(m.x, m.z) + 0.08, m.z);
  disc.material.opacity = 0.25 + 0.15 * sin(t * 4);
  wave.scale.setScalar(1 + k * 1.4);
  wave.material.opacity = 0.7 * (1 - k);
  arrow.position.y = 2.3 + 0.24 * sin(t * 3);
  arrow.scale.setScalar(clamp(cam.position.distanceTo(sign.position) / 26, 0.8, 4));
}
const V = new THREE.Vector3();
function label(m, cam) {
  V.set(m.x, standY(m.x, m.z) + (m.look ? 1 : 4.2), m.z).project(cam);
  L.on = V.z < 1 && abs(V.x) < 0.72 && abs(V.y) < 0.9;
  const w = innerWidth,
    h = innerHeight,
    half = pin.offsetWidth / 2 + 8,
    out = V.z > 1 || abs(V.x) > 0.9 || abs(V.y) > 0.9;
  let x = (V.x * 0.5 + 0.5) * w,
    y = (0.5 - V.y * 0.5) * h,
    e = '';
  if (out) {
    if (V.z > 1) (x = w - x), (y = h - y);
    e = x < w / 2 ? '◀ ' : '▶ ';
    x = x < w / 2 ? 0 : w;
    y = h * 0.5;
  }
  const t = (x < w / 2 ? e : '') + m.t + (x >= w / 2 ? (e ? ' ▶' : '') : '');
  if (pin.textContent !== t) pin.textContent = t;
  pin.style.transform = `translate(${Math.round(clamp(x, half, max(half, w - half)))}px,${Math.round(clamp(y, 210, h - 210))}px) translate(-50%,-50%)`;
}
let hint = localStorage.getItem(KEY) ? -1 : 14;
export function tick(dt, _, cam) {
  if (!L) {
    if (hint > 0 && eye.walk && !eye.room && (hint -= dt) <= 0) {
      localStorage.setItem(KEY, 'hint');
      bus.emit('notice', { t: '練習は ☰ からいつでもできます' });
    }
    return;
  }
  const s = STEPS[L.i];
  if (!eye.walk || eye.tour || eye.fly || eye.ride || hypot(eye.x, eye.z - 4560) > 420) return stop();
  L.t += dt;
  s.tick?.(L, dt);
  if (L.turn != null) {
    const a = L.turn - eye.yaw,
      d = Math.atan2(sin(a), Math.cos(a));
    eye.yaw += d * min(1, dt * 4);
    if (abs(d) < 0.03) L.turn = null;
  }
  mark = s.mark?.() || null;
  if (mark && !Number.isFinite(mark.x)) mark = null;
  pin.hidden = !mark || talk.isOpen() || !!L.ok || (!mark.look && !mark.who && hypot(mark.x - eye.x, mark.z - eye.z) < 1.6); // 着いたら札はしまう
  box.hidden = talk.isOpen();
  if (mark) lit(mark, dt, cam), label(mark, cam);
  else if (sign) sign.visible = false;
  if (s.end) return void (L.t > 14 && stop());
  if (L.ok) return void ((L.ok += dt) > 1.6 && show(L.i + 1));
  if (L.t > 1.2 && s.done(L)) {
    L.ok = 0.01;
    text.textContent = '✓ できた。' + s.t;
  }
}
export const info = () => L && { i: L.i, t: +L.t.toFixed(1), text: text.textContent, mark, pin: !pin.hidden && pin.textContent };
