import { THREE, sin, cos, hypot, min, max, abs, PI } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import { U } from '../environment/air.js';
import { fue, odori } from '../environment/music.js';
import { scene } from '../presentation/scatter.js';
import { wallAt } from '../world/solid.js';
import { standY, dancing } from '../people/body.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
import * as post from './post.js';
import * as tsuite from './tsuite.js';
import * as utsusu from './utsusu.js';
import * as uku from './uku.js';
import * as sugata from '../player/sugata.js';
import * as omakase from '../player/omakase.js';
import * as mari from './mari.js';
import * as dou from '../people/dou.js';
import { fan } from '../people/ogi.js';
import * as yoru from './yoru.js';
import * as voices from './voices.js';
import { late } from '../presentation/scatter.js';
import { noriAt } from '../people/body.js';
/* しぐさ：お辞儀・手を振る・祈る・座る・笛を吹く。お辞儀と手を振るのには、45m までの人が返す（動きは素材「人」の頂点シェーダー。知らせは U.uAct）。
   社寺や辻の神（data/sugo.json の worship 16か所）の前で祈ると、参拝になる。
   笛は「犬丸の竹笛」をもらってから。吹き続けると、9秒で笙、20秒で篳篥、32秒で鼓が加わる（今の版の HEIAN_FUE_SESSION のまま）。まわりの人は足を止めてこちらを向き、だんだん体を揺らし、手拍子をする人も出る（U.uNori）。近くを歩いていた人は、輪に寄ってくる（yoru.js）
   踊ると、7秒ほどでまわりの人がつられて踊り出す（45mまで。知らせは U.uDance、拍は U.uBeat）。曲は今の版の HEIAN_DANCE_TUNES の5つを順に回す
   自分の体は見えないので、目の高さ（eye.dip）とうつむき（eye.nod）と、鉄の手で表す */
const DUR = { bow: 1.8, wave: 2, pray: 3.2 },
  JOIN = [9, 20, 32],
  FLUTE = '犬丸の竹笛',
  SAY = [['どれ、われも笙を', 'よい笛だ。笙を合わせよう'], ['篳篥を持っておる。合わせよう', 'われは篳篥で'], ['拍子をとろう', '鼓も入れよう']];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
let shrines = [],
  A = null, // いまのしぐさ { k, t, x, z }
  crowdAt = -99,
  again = null, // まだ返してもらっていないしぐさ
  T = 0,
  hands = null,
  light = null,
  F = null, // 笛 { t, n, folk }
  eyeNow = null;
export async function load() {
  shrines = (await (await fetch('data/sugo.json')).json()).worship;
}
// ── 手 ── 鉄の腕（ブリキの筒と、三つ指）
const sets = {}; // 姿ごとの手
function build() {
  const was = sugata.kind();
  if (sets[was]) return (hands = sets[was]);
  if (was === 'mari') return (hands = sets.mari = balloon());
  if (was === 'kumo') return (hands = sets.kumo = claws());
  const tin = new THREE.MeshLambertMaterial({ color: 0x8b9298 }),
    dark = new THREE.MeshLambertMaterial({ color: 0x5d646a });
  hands = [1, -1].map((s) => {
    const g = new THREE.Group(),
      put = (geo, m, x, y, z, rz = 0) => {
        const q = new THREE.Mesh(geo, m);
        q.position.set(x, y, z);
        q.rotation.z = rz;
        g.add(q);
      };
    put(new THREE.CylinderGeometry(0.026, 0.04, 0.46, 18), tin, 0, -0.27, 0);
    for (let i = 0; i < 4; i++) put(new THREE.TorusGeometry(0.0275 + i * 0.0022, 0.005, 6, 20).rotateX(PI / 2), dark, 0, -0.12 - i * 0.07, 0);
    put(new THREE.SphereGeometry(0.046, 20, 14).scale(0.86, 1.1, 0.42), tin, 0, 0, 0); // 手のひら
    put(new THREE.CylinderGeometry(0.031, 0.031, 0.022, 18), dark, 0, -0.052, 0); // 手首の輪
    for (const [x, r] of [[-0.024, 0.1], [0.001, 0], [0.026, -0.1]]) put(new THREE.CapsuleGeometry(0.0105, 0.062, 4, 10), tin, x, 0.075, 0, r);
    put(new THREE.CapsuleGeometry(0.0105, 0.04, 4, 10), tin, -s * 0.046, 0.02, 0, s * 0.9);
    g.visible = false;
    scene.add(g);
    return g;
  });
  sets.tin = hands;
  if (!light) sparks();
}
// 鞠の童の手：風船の玉を三つつないだ腕と、丸い指
function balloon() {
  const cream = new THREE.MeshPhongMaterial({ color: 0xf3dcc0, shininess: 60, specular: 0x443a30 }),
    red = new THREE.MeshPhongMaterial({ color: 0xe35e31, shininess: 60, specular: 0x443a30 });
  if (!light) sparks();
  return [1, -1].map((s) => {
    const g = new THREE.Group(),
      put = (r, m, x, y, z, k = 1) => {
        const q = new THREE.Mesh(new THREE.SphereGeometry(r, 22, 16).scale(1, k, 0.86), m);
        q.position.set(x, y, z);
        g.add(q);
      };
    put(0.056, red, 0, -0.1, 0);
    put(0.06, cream, 0, -0.195, 0);
    put(0.064, cream, 0, -0.295, 0);
    put(0.068, cream, 0, -0.4, 0);
    put(0.056, cream, 0, 0, 0, 0.95); // 手のひら
    for (const x of [-0.034, 0, 0.034]) put(0.021, cream, x, 0.066 - abs(x) * 0.25, 0, 1.45);
    put(0.02, cream, -s * 0.056, 0.012, 0.006, 1.2);
    g.visible = false;
    scene.add(g);
    return g;
  });
}
// 土蜘蛛の手：黒い腕と、橙の三本の爪
function claws() {
  const L = (color) => new THREE.MeshLambertMaterial({ color }),
    dark = L(0x3a4049),
    gold = L(0xebb446),
    steel = L(0xc4cad1),
    red = L(0xe07a3a);
  if (!light) sparks();
  return [1, -1].map((s) => {
    const g = new THREE.Group(),
      put = (q, m, x, y, z, rx = 0, rz = 0) => {
        const o = new THREE.Mesh(q, m);
        o.position.set(x, y, z);
        o.rotation.set(rx, 0, rz);
        g.add(o);
      };
    put(new THREE.CylinderGeometry(0.044, 0.05, 0.3, 16), gold, 0, -0.27, 0);
    put(new THREE.SphereGeometry(0.036, 16, 12), dark, 0, -0.1, 0);
    put(new THREE.CylinderGeometry(0.046, 0.032, 0.05, 16), steel, 0, -0.045, 0);
    for (const a of [0, 2.1, 4.2]) {
      const c = new THREE.ConeGeometry(0.016, 0.1, 10).translate(0, 0.05, 0).rotateX(0.32);
      const o = new THREE.Mesh(c, red);
      o.position.set(sin(a) * 0.03, -0.02, cos(a) * 0.03);
      o.rotation.y = a;
      g.add(o);
    }
    g.visible = false;
    scene.add(g);
    return g;
  });
}
function sparks() {
  const n = 48,
    c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d'),
    gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,244,200,1)');
  gr.addColorStop(0.35, 'rgba(255,200,90,.85)');
  gr.addColorStop(1, 'rgba(255,170,40,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  light = new THREE.Points(g, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: 0.2, transparent: true, depthWrite: false, opacity: 0 }));
  light.userData.seed = Array.from({ length: n }, () => [Math.random() * 6.28, 0.8 + Math.random() * 2, 0.6 + Math.random() * 0.8, Math.random()]);
  light.frustumCulled = false;
  light.visible = false;
  scene.add(light);
}

const ui = document.createElement('div');
ui.innerHTML = `<style>
#actMenu{position:fixed;left:calc(14px + env(safe-area-inset-left));bottom:calc(136px + env(safe-area-inset-bottom));display:grid;gap:6px;justify-items:start;z-index:3}
#actMenu>button{background:var(--pane);border-radius:26px;min-height:48px;padding:0 14px;white-space:nowrap}
#actMenu div{display:grid;gap:6px}#actMenu div button{background:rgba(30,18,14,.88);border-radius:24px;min-height:46px;padding:0 18px;text-align:left;white-space:nowrap}
#actMenu[hidden],#actMenu div[hidden],#actMenu button[hidden]{display:none}
#blessing{position:fixed;left:50%;top:24%;transform:translateX(-50%);width:max-content;max-width:min(420px,calc(100% - 32px));text-align:center;z-index:6;pointer-events:none;background:rgba(250,244,232,.95);color:#2a1a12;border-radius:10px;padding:14px 22px;transition:opacity .6s;opacity:0}
#blessing b{font-size:18px}#blessing p{margin:6px 0 0;font-size:16px;line-height:1.7}#blessing small{font-size:13px;opacity:.75}
@media (max-width:600px){#actMenu{bottom:calc(192px + env(safe-area-inset-bottom))}}
@media (max-height:800px){#actMenu div{grid-template-columns:auto auto}}
body.playing #actMenu,body.riding #actMenu,body.indoors #actMenu{display:none}
</style><div id="actMenu" hidden><div hidden><button data-k="bow">お辞儀</button><button data-k="wave">手を振る</button><button data-k="pray">祈る</button><button data-k="sit">座る</button><button data-k="odori">踊る</button><button data-k="uku">浮いて走る</button><button data-k="omakase">おまかせ</button><button data-k="tsuite">ついていく</button><button data-k="utsusu">写す</button><button data-k="fue">笛を吹く</button><button data-k="mari">鞠を出す</button></div><button data-s>姿</button><button aria-expanded="false">しぐさ</button></div><div id="blessing" role="status"></div>`;
document.body.append(ui);
const menu = ui.querySelector('#actMenu'),
  list = menu.firstElementChild,
  btn = menu.lastElementChild,
  card = ui.querySelector('#blessing');
menu.querySelector('[data-s]').onclick = () => sugata.open();
btn.onclick = () => {
  if (omakase.on()) return omakase.stop();
  if (tsuite.on()) return tsuite.stop('ついていくのをやめた');
  if (uku.active() && !A) return uku.toggle();
  if (A && LONG[A.k]) return stop();
  list.hidden = !list.hidden;
  btn.setAttribute('aria-expanded', String(!list.hidden));
};
list.onclick = (e) => {
  const k = e.target.dataset.k;
  if (k) (list.hidden = true), btn.setAttribute('aria-expanded', 'false'), act(k);
};
const LONG = { sit: '立つ', fue: '笛をやめる', odori: '踊りをやめる' }; // やめるまで続くしぐさ
const KEYS = { KeyO: 'omakase', KeyH: 'uku', KeyX: 'tsuite', KeyP: 'utsusu', KeyQ: 'odori', KeyB: 'bow', KeyG: 'wave', KeyV: 'pray', KeyC: 'sit', KeyY: 'fue' };
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.repeat || e.metaKey || e.ctrlKey || menu.hidden || document.body.matches('.playing,.riding,.indoors')) return;
  const k = KEYS[e.code];
  if (k) A?.k === k && LONG[k] ? stop() : act(k);
});
const hasFlute = () => !!quest.items()[FLUTE] || quest.done('kuruma_nukarumi');

let following = 'しぐさ'; // ボタンに出している言葉
export function act(k) {
  if (!eyeNow?.walk || talk.isOpen()) return;
  if (k === 'fue' && !hasFlute()) return;
  if (k === 'omakase') return omakase.toggle(eyeNow);
  if (k === 'mari') return mari.active() ? mari.away() : mari.out();
  if (k === 'utsusu') return utsusu.shoot();
  if (k === 'uku') return uku.toggle(eyeNow);
  if (k === 'tsuite') return tsuite.on() ? tsuite.stop('ついていくのをやめた') : tsuite.start(eyeNow);
  if (A) stop();
  build();
  A = { k, t: 0, x: eyeNow.x, z: eyeNow.z };
  if (k === 'bow' || k === 'wave') {
    bus.emit('sfx', { k: 'act.' + k });
    again = k; // 前の返事が終わっていなければ、終わってから返す（tick）
  } else if (k === 'pray') {
    bus.emit('sfx', { k: 'act.pray' });
    bus.emit('deed', { k: 'pray' });
    const w = shrines.find((s) => hypot(max(0, abs(eyeNow.x - s.x) - s.hx), max(0, abs(eyeNow.z - s.z) - s.hz)) < 18);
    if (w) worship(w);
  } else if (k === 'fue') startFue();
  else if (k === 'odori') startOdori();
  if (LONG[k]) btn.textContent = LONG[k];
}
function stop() {
  if (F) endFue();
  if (O) endOdori();
  A = null;
  btn.textContent = following = 'しぐさ';
  for (const h of hands || []) h.visible = false;
}
// ── 参拝 ──
let bless = 0,
  gone = 0;
export function worship(w) {
  const K = 'heian2-worship',
    c = JSON.parse(localStorage.getItem(K) || '{}'),
    el = (t, x) => Object.assign(document.createElement(t), { textContent: x });
  c[w.key] = (c[w.key] || 0) + 1;
  localStorage.setItem(K, JSON.stringify(c));
  card.replaceChildren(el('b', (w.tera ? '合掌　' : '拝礼　') + w.label), el('p', w.t), el('small', c[w.key] > 1 ? `ここに参るのは ${c[w.key]} 度目` : 'はじめての参拝'));
  card.style.opacity = 1;
  bless = 4.6;
  clearTimeout(gone);
  gone = setTimeout(() => (card.style.opacity = 0), 4600); // お堂の中では tick が動かないので、時計でも消す
  bus.emit('note', { t: `${w.label}に手を合わせた。${w.t}` });
}
// ── 笛 ──
function startFue() {
  fue.start();
  bus.emit('deed', { k: 'fue' });
  F = { t: 0, n: 0 };
  U.uDanceP.value = 0.3;
  U.uDance.value.set(eyeNow.x, eyeNow.z, U.uT.value + 20, 1e9); // 長く吹くと、踊り出す人もいる
  begin(['よい音じゃのう', '鉄の童が、笛を吹いておる', 'もう一曲、聞かせておくれ'], 7);
}
// ── まわりの人 ── 音を聞いて足を止め、のってくる。歩いていた人は寄ってくる
const COME = 12; // 輪に来る人の数
let N = null; // { t, next, r 輪の半径 }
const inRing = () => yoru.folk().filter((k) => k.m === 'stay');
// 整列の列や宮門の中のように、持ち場に立つ人ばかりの所では、輪を作らない
const hears = () => voices.around().filter((p) => p.d < 45 && !p.hidden());
function begin(say, r) {
  if (N?.end) settle(); // 前の余韻が残っていれば、先に片づける
  yoru.lines.splice(0, 9, ...say);
  N = { t: 0, next: 1.2, r };
  U.uNori.value.set(eyeNow.x, eyeNow.z, U.uT.value + 0.6, 1e9);
}
function finish() {
  U.uNori.value.w = U.uDance.value.w = U.uT.value;
  yoru.send();
  if (N) N.end = 1.3;
}
// 立ち止まっていた人を、止まった所から歩き出させる（素材「人」と同じ式で秒を出して、1人ずつに持たせる）
function settle() {
  for (const [o, sec] of voices.walkersNear(U.uNori.value.x, U.uNori.value.y, 110).filter((o) => o.cart == null && o.walk[0] > 0.01).map((o) => [o, noriAt(o)])) if (sec > 0) late(o, sec);
  U.uNori.value.set(1e9, 1e9, 1e9, 1e9);
  N = null;
}
function around(dt, eye) {
  yoru.tick(dt, U.uNori.value.x < 1e8 ? U.uNori.value.x : eye.x, U.uNori.value.x < 1e8 ? U.uNori.value.y : eye.z);
  if (!N) return;
  if (N.end) return void ((N.end -= dt) <= 0 && settle());
  N.t += dt;
  if (N.t < N.next || yoru.folk().length >= COME) return;
  N.next = N.t + 0.9;
  const row = voices.around().filter((p) => p.body?.zone && p.d < 45).length > 6;
  if (row) return;
  for (const p of voices.around()) if (p.d < 40 && p.d > 3 && yoru.call(p, A.x, A.z, N.r)) break;
}
function endFue() {
  fue.stop();
  const n = hears().length + inRing().length;
  if (F.t > 8) bus.emit('note', { t: '笛を吹いた。' + (n ? `${n}人が足を止めて聞いた。` : '') + (F.n ? ['', '笙', '笙と篳篥', '笙と篳篥と鼓'][F.n] + 'が加わった。' : '') });
  finish();
  F = null;
}
// ── 踊り ──
let O = null; // 踊っている間 { t, tune, x（この曲の、何拍目か） }
const CALL = ['よいよい！', 'それ、もう一つ', '足がひとりでに動くわ', 'わしも踊るぞ', 'なんじゃ、楽しいのう'];
function startOdori() {
  O = { t: 0, tune: -1, x: 1e9, base: 0, call: 11 };
  bus.emit('deed', { k: 'odori' });
  U.uDanceP.value = 0.85;
  U.uDance.value.set(eyeNow.x, eyeNow.z, U.uT.value + 6, 1e9);
  begin(['ああ、よう踊った', '鉄の童の踊りは、足がよう鳴るのう', 'もうひと踊り、していけ'], 4.6);
}
const seedOf = (p) => p.body?.walk?.[2] ?? p.m?.geometry.attributes.iW.array[2];
// いま踊っている人（吹き出しを出せる形で）
const joined = () => [...hears().filter((p) => seedOf(p) != null && dancing(seedOf(p), p.pos().x, p.pos().z)), ...inRing().filter((k) => dancing(k.o.walk[2], k.x, k.z)).map((k) => k.b.p)];
function endOdori() {
  odori.stop();
  const n = joined().length;
  if (O.t > 8) bus.emit('note', { t: '踊りを踊った。' + (n ? 'つられて、まわりの人も踊り出した。' : '') });
  finish();
  O = null;
}
function dance(dt, eye) {
  const T0 = odori.tunes(sugata.kind() !== 'tin' ? sugata.body()?.H : null);
  O.t += dt;
  O.x += dt;
  if (O.tune < 0 || O.x >= T0[O.tune].steps * T0[O.tune].beat) {
    // 1曲は3.6秒ほど。2回ずつ回して、次の曲へ
    if (O.tune >= 0) O.base += T0[O.tune].steps / 2;
    O.n = (O.n ?? -1) + 1;
    O.tune = Math.floor(O.n / 2) % T0.length;
    O.x = 0;
    odori.play(O.tune);
  }
  const b = O.base + O.x / (T0[O.tune].beat * 2),
    s1 = sin(b * PI),
    k = ease(0, 0.4, O.t),
    w = _cam.aspect < 1 ? 0.17 : 0.3;
  U.uBeat.value = b;
  for (const i of [0, 1]) {
    const s = i ? -1 : 1,
      up = 0.5 + 0.5 * s1 * s;
    hand(i, eye, s * (w + 0.05 * (1 - up)) + 0.02 * s1, -0.62 + (0.1 + 0.42 * up) * k, -0.68, -s * (0.12 + 0.3 * up) + 0.2 * s1);
  }
  if (O.t > O.call) {
    O.call = O.t + 5 + Math.random() * 4;
    const l = joined();
    if (l.length) talk.bubble(pick(l), pick(CALL));
  }
  return abs(s1) * 0.05 * k;
}
const V = new THREE.Vector3(),
  ease = (a, b, x) => ((x = min(1, max(0, (x - a) / (b - a)))), x * x * (3 - 2 * x));
// 手を画面の中に置く（x・y・z＝目から見た場所、rz・rx＝傾き）
function hand(i, eye, x, y, z, rz, rx = 0, size = 1) {
  if (sugata.out()) return; // うしろから見ている時は、体の手で見せる
  const h = hands[i],
    cam = _cam;
  h.visible = true;
  h.scale.setScalar(size * (sugata.kind() !== 'tin' && _cam.aspect < 1 ? 0.72 : 1));
  h.position.copy(V.set(x, y, z).applyQuaternion(cam.quaternion).add(cam.position));
  h.quaternion.copy(cam.quaternion);
  h.rotateZ(rz);
  h.rotateX(rx);
}
let _cam = null,
  pipe = null;
export function tick(dt, eye, cam) {
  eyeNow = eye;
  if (cam) _cam = cam;
  dt = min(dt, 0.1);
  T += dt;
  menu.hidden = !eye.walk || !!eye.ride || talk.isOpen() || !!eye.room;
  list.querySelector('[data-k=fue]').hidden = !hasFlute();
  const q = list.querySelector('[data-k=mari]');
  q.hidden = !sugata.mari();
  if (!q.hidden) q.textContent = mari.active() ? '鞠をしまう' : '鞠を出す';
  list.querySelector('[data-k=tsuite]').hidden = !tsuite.can();
  list.querySelector('[data-k=uku]').textContent = sugata.kumo() ? '突っ走る' : '浮いて走る';
  const mode = omakase.on() ? (omakase.one() ? '歩くのをやめる' : 'おまかせをやめる') : tsuite.on() ? 'ついていくのをやめる' : uku.active() ? (sugata.kumo() ? 'ゆっくり行く' : '地面に降りる') : 'しぐさ';
  if (mode !== following && !A) (following = mode), (btn.textContent = mode);
  if (U.uAct.value.w && T - crowdAt > 6) U.uAct.value.w = 0;
  if (again && T - crowdAt > 4.6) (crowdAt = T), U.uAct.value.set(eye.x, eye.z, U.uT.value + (again === 'bow' ? 0.95 : 0.15), again === 'bow' ? 1 : 2), (again = null); // お辞儀は、顔を上げた時に返してくれるのが見える
  if (bless > 0 && (bless -= dt) < 0.6) card.style.opacity = 0;
  around(dt, eye);
  let nod = 0,
    dip = 0;
  if (hands) for (const h of hands) h.visible = false;
  if (pipe) pipe.visible = false;
  if (light) light.visible = false;
  if (A) {
    A.t += dt;
    const t = A.t;
    if (!eye.walk || eye.ride || document.body.classList.contains('playing') || hypot(eye.x - A.x, eye.z - A.z) > (DUR[A.k] ? 3 : 0.4)) stop();
    else if (A.k === 'bow') {
      const k = ease(0, 0.45, t) * (1 - ease(1.15, 1.8, t));
      nod = -0.62 * k;
      dip = 0.3 * k;
    } else if (A.k === 'wave') {
      const k = ease(0, 0.3, t) * (1 - ease(1.65, 2, t)),
        w = sin((t - 0.3) * 12.5) * 0.32 * k;
      hand(0, eye, (_cam.aspect < 1 ? 0.2 : 0.34) + w * 0.12, -0.55 + 0.5 * k, -0.72, -w - 0.1);
    } else if (A.k === 'pray') {
      const k = ease(0, 0.6, t) * (1 - ease(2.5, 3.2, t));
      nod = -0.3 * k;
      dip = 0.06 * k;
      for (const i of [0, 1]) {
        const s = i ? -1 : 1;
        hand(i, eye, s * (0.021 + 0.25 * (1 - k)), -0.62 + 0.47 * k, -0.5, s * 0.34 * (1 - k * 0.55)); // 手のひらを向き合わせる
        hands[i].rotateY((s * PI) / 2.15);
      }
      if (bless > 0) glow(eye, t / 3.2);
    } else if (A.k === 'odori') {
      dip = -dance(dt, eye);
      nod = -0.03 * sin(U.uBeat.value * PI * 2);
    } else if (A.k === 'sit' || A.k === 'fue') {
      const k = ease(0, 0.7, t);
      dip = 0.78 * k * (A.k === 'sit' ? 1 : 0);
      if (A.k === 'fue') {
        flute(k, t);
        F.t += dt;
        U.uBeat.value = F.t / 1.5; // ゆるやかな曲の拍（music.js の曲は1拍0.75秒）
        while (F.n < 3 && F.t > JOIN[F.n]) {
          const o = inRing()[F.n]?.b.p || hears().filter((p) => p.d < 25)[F.n];
          if (!o) break; // 加わる人が来るまで待つ
          talk.bubble(o, pick(SAY[F.n]));
          fue.join(++F.n);
          if (F.n === 1) bus.emit('deed', { k: 'hayashi' });
        }
      }
    }
    if (A && DUR[A.k] && A.t > DUR[A.k]) A = null;
  }
  eye.nod = nod;
  eye.dip = sugata.out() ? 0 : dip;
  if (sugata.out()) show(eye);
}
// うしろから見ている時の体の動き（people/dou.js のコマの名前と時刻）
const AS = { bow: 'bow', wave: 'wave', pray: 'pray', sit: 'sit', fue: 'fue' };
function show(eye) {
  const b = sugata.body(),
    C = b.H.clips,
    kick = mari.kicking();
  if (!A) return kick != null && sugata.act({ clip: 'kemari', t: kick, smile: true });
  if (A.k !== 'odori') {
    const c = C[AS[A.k]];
    if (c) sugata.act({ clip: AS[A.k], t: LONG[A.k] ? min(A.t, c.hold) : A.t, smile: A.k === 'wave' });
    if (A.k === 'fue') held(b);
    return;
  }
  const c = C['dance' + O.tune] || C.dance0;
  sugata.act({ clip: C['dance' + O.tune] ? 'dance' + O.tune : 'dance0', t: O.x % c.dur, smile: true, fix: true });
  // 曲の途中で一回りする
  const sp = c.spin;
  O.face ??= sugata.heading();
  sugata.face(O.face + (sp ? ease(sp[0], sp[1], O.x % c.dur) * PI * 2 : 0));
  fan(b, c.fan, O.x % c.dur);
}
// 笛を、両手の間に渡す
const P1 = new THREE.Vector3(),
  P2 = new THREE.Vector3();
function held(b) {
  if (!pipe) return;
  const m = b.part,
    [r, l] = m.palms;
  if (m.mouth[0] == null || l == null) return;
  pipe.visible = A.t > 0.35 && b.mesh.visible;
  dou.point(b, r, ...b.mid[r], P1);
  dou.point(b, l, ...b.mid[l], P2);
  dou.point(b, m.head, ...b.mid[m.mouth[0]], V);
  const c = P1.clone().add(P2).multiplyScalar(0.5);
  pipe.position.copy(V).add(c).multiplyScalar(0.5);
  pipe.scale.setScalar(1.6);
  pipe.quaternion.setFromUnitVectors(X1, c.sub(V).normalize());
}
const X1 = new THREE.Vector3(1, 0, 0);
function flute(k, t) {
  if (!pipe) {
    pipe = new THREE.Group();
    const bam = new THREE.MeshLambertMaterial({ color: 0xa8894a }),
      b = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.46, 12).rotateZ(PI / 2), bam);
    pipe.add(b);
    for (let i = 0; i < 7; i++) {
      const h = new THREE.Mesh(new THREE.CircleGeometry(0.0045, 10), new THREE.MeshBasicMaterial({ color: 0x2a1c10 }));
      h.position.set(0.02 + i * 0.028, 0.0125, 0.003);
      h.rotation.x = -PI / 2;
      pipe.add(h);
    }
    scene.add(pipe);
  }
  pipe.visible = true;
  const s = _cam.aspect < 1 ? 0.6 : 1, // 縦長の画面では小さく、真ん中へ寄せる
    ox = s < 1 ? -0.07 : 0,
    oy = s < 1 ? -0.02 : 0;
  pipe.scale.setScalar(s);
  pipe.position.copy(V.set(0.1 * s + ox, (-0.3 + 0.12 * k + sin(t * 1.4) * 0.004) * s + oy, -0.44).applyQuaternion(_cam.quaternion).add(_cam.position));
  pipe.quaternion.copy(_cam.quaternion);
  pipe.rotateX(0.5);
  pipe.rotateZ(-0.12);
  hand(0, null, 0.235 * s + ox, (-0.27 + 0.05 * k + sin(t * 7) * 0.003) * s + oy, -0.45, 0.7, -0.5, 0.72 * s);
  hand(1, null, 0.075 * s + ox, (-0.255 + 0.05 * k + sin(t * 6 + 1) * 0.003) * s + oy, -0.46, -0.55, -0.5, 0.72 * s);
}
function glow(eye, u) {
  light.visible = true;
  const p = light.geometry.attributes.position,
    y = standY(eye.x, eye.z);
  light.userData.seed.forEach(([a, r, v, ph], i) => {
    const w = (u * v + ph) % 1;
    p.setXYZ(i, eye.x + cos(a) * r * (1 - w * 0.4), y + 0.2 + w * 3.4, eye.z + sin(a) * r * (1 - w * 0.4));
  });
  p.needsUpdate = true;
  light.material.opacity = min(1, u * 5) * min(1, (1 - u) * 3) * 0.9;
}
bus.on('talk.start', () => A && stop());
// 町の声の条件：笛を吹いている間・踊っている間。だれが踊っているかは voices.js が見る
quest.word('fue', () => !!F);
quest.word('odori', () => !!O);
export const info = () => ({ A: A && { k: A.k, t: +A.t.toFixed(2) }, F: F && { t: +F.t.toFixed(1), n: F.n, folk: yoru.folk().map((k) => k.m + k.b.look) }, O: O && { t: +O.t.toFixed(1), tune: O.tune, n: joined().length }, act: U.uAct.value.toArray(), flute: hasFlute(), shrines: shrines.length });
