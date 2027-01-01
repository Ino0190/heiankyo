import * as player from '../player/sugata.js';
import * as stage from '../player/play-camera.js';
import { saves } from '../core/save.js';
import { THREE, sin, cos, hypot, min, max, floor, PI, clamp, lerp } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import { scene } from '../presentation/scatter.js';
import { standY } from '../people/body.js';
import { view } from '../player/controls.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
import * as town from './town.js';
import * as yado from './yado.js';
/* 若君の凧（紙鳶）：邸の庭で若君が揚げ、門の外で町の人が見上げている。手伝うと、下働きの長屋の部屋を借りられる。
   場所・時刻・形・糸の長さ・揺れ方・台詞・なぞなぞは、今の版の heianKites・HEIAN_WAKA_Q のまま（data/kite.json は tools/export_yado.mjs が書き出す）。
   今の版では、手伝うと凧が20秒だけ高く上がる。ここでは自分で糸を持ち、引く・出すを繰り返して高く揚げる */
export const HOURS = [9, 16],
  WIND = [0.6, 0.8], // 風の向き（x・z）
  LEN = 42, // ふだんの糸の長さ
  ELEV = 0.95, // ふだんの糸の角度
  SCALE = 1.7,
  SAG = 2.2,
  FAR = 900; // これより遠い凧は点にもならないので描かない
const LIFE = {
  waka: ['見て、鳶がほんとうに飛んでおるようだろう', '糸を引くと、ぐっと上がるのだ', '風が止むと落ちてしまう。今日はよい風だ', '唐の国から来た遊びだと、父君が言うておった'],
  see: ['あれは鳥か？　いや、紙の鳶だ', 'お屋敷の若君が揚げておられるのだろう', 'ほんものの鳶が寄ってきたら、喧嘩になるぞ'],
  seeKid: ['われも揚げてみたいなあ', 'あんなに高う上がって、糸が切れぬかのう'],
};
const RIDDLES = [
  ['天に張り弓、なあに？', ['月（弓張月）', '虹', '鳶'], '当たり！ 弓の形の月だ。……これは昔、内裏の女房たちが掛け合うた題なんだって'],
  ['足は無いのに、都じゅうを走るもの、なあに？', ['噂', '牛車', '堀川の水'], '当たり！ 噂は一晩で九条まで走るって、乳母が言うてた'],
  ['背中に家を負うて、雨の日に出かけるもの、なあに？', ['かたつむり', '亀', '蓑を着た人'], '当たり！ 雨の日は庭の石の上によう出てくるよ'],
  ['切っても切っても、すぐつながるもの、なあに？', ['水', '糸', '餅'], '当たり！ 遣り水を扇で切っても、すぐ元どおり'],
  ['昼は寝ていて、夜になると目をあける、羅城門の主、なあに？', ['梟', '鬼', '門番'], '当たり！ 鬼だと思う者が多いんだ。鉄の童は賢いのう'],
];
const CHEER = [
  [48, '高い高い！ 鳶より高いぞ'],
  [62, '見て見て、雲に届きそう！'],
  [85, 'もう、邸の屋根が豆粒に見えておろうなあ'],
];
const GOAL = 62, // 家司が出てくる高さ
  LINE = 130; // 糸はここまで
const KEY = 'heian2-tako',
  S = { best: 0, paid: 0, ask: [0, []], ...JSON.parse(saves.getItem(KEY) || '{}') },
  save = () => saves.setItem(KEY, JSON.stringify(S));
const pick = (a) => a[floor(Math.random() * a.length)];
let K = [], // 凧 { gate, waka, see, ph, m（形）, l（糸）, p（若君）, len, elev, on }
  F = null; // 糸を持っている間 { k, on, len, elev, h, top, t, tip, said }

// ── 人 ──（town.js が立たせる）
export async function load(L) {
  const d = await (await fetch('data/kite.json')).json(),
    a = d.shape,
    g = new THREE.BufferGeometry(),
    b = new THREE.InterleavedBuffer(new Float32Array(a), 9);
  ['position', 'normal', 'color'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(b, 3, i * 3)));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, color: 0xe8e2d4 }),
    lm = new THREE.LineBasicMaterial({ color: 0x6a5f4f, transparent: true, opacity: 0.55, depthWrite: false });
  K = d.kites.map((q, i) => {
    const m = new THREE.Mesh(g, mat),
      lg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(17 * 3), 3)),
      l = new THREE.Line(lg, lm);
    m.scale.setScalar(SCALE);
    m.castShadow = true;
    m.frustumCulled = l.frustumCulled = false;
    m.visible = l.visible = false;
    scene.add(m, l);
    return { ...q, i, m, l, len: LEN, elev: ELEV, on: false };
  });
  // 今の版は長さが 0.1m 単位なので、town.js に渡す時は 10 倍にする
  const one = (q, name, hid, life) => ({ x: q.x * 10, z: q.z * 10, who: q.who, name, hid, child: q.child, female: q.female, robe: q.robe, face: q.face, says: life });
  for (const k of K) quest.word('waka:home' + k.i, () => !k.away);
  town.add(
    K.map((k) => ({
      id: 'tako' + k.i,
      hours: HOURS,
      showIf: '!rain&!snow',
      people: [{ ...one(k.waka, '若君', 'waka' + k.i, null), showIf: 'waka:home' + k.i }, ...k.see.map((q) => one(q, q.child ? '童' : q.female ? '女' : '庶民', null, q.child ? LIFE.seeKid : LIFE.see))],
    })),
  );
  L.dialogs.push(...K.map((k) => dialog(k)));
}
// 続きの話（waka.js）が使う口：凧と若君を引っこめる・若君に足す選択肢・挨拶の差し替え
let more = () => [],
  greeting = () => null;
export const choices = (f) => (more = f);
export const greet = (f) => (greeting = f);
export const away = (i, v) => K[i] && (K[i].away = v);
export const boy = (i) => who(K[i]);
const lent = () => !!yado.info().at.tei;
quest.word('tako:lent', lent);
quest.made('@wakaHello', () => greeting() || (lent() ? '鉄の童、来たか！ 今日は何して遊ぶ？' : pick(LIFE.waka)));
const dialog = (k) => ({
  id: 'waka' + k.i, hid: 'waka' + k.i, title: '若君', start: 's', if: 'robot',
  nodes: {
    s: {
      t: '@wakaHello',
      c: [
        ['凧を揚げるのを手伝う', () => fly(k), { if: '!tako:lent' }],
        ['凧を一緒に揚げる', () => fly(k), { if: 'tako:lent' }],
        ['なぞなぞをする', () => riddle(k), { if: 'tako:lent' }],
        ['また今度', '$end'],
      ],
      more: () => (lent() && here(k) ? more(k.i) : []),
    },
  },
});
// 部屋を貸してくれた邸の若君か
const here = (k) => Math.abs((yado.info().at.tei?.x ?? 1e9) - k.gate[0]) < 1;
const who = (k) => (k.p ||= town.find('waka' + k.i));
// 一日に一度、家司から唐菓子
function pay() {
  if (S.paid === clock.now().day) return;
  S.paid = clock.now().day;
  save();
  setTimeout(() => {
    bus.emit('notice', { t: '家司「若君のお相手、ご苦労であった。これを取らせよう」' });
    quest.give('菓子');
  }, 1200);
}
function riddle(k) {
  const day = clock.now().day;
  if (S.ask[0] !== day) S.ask = [day, []];
  const again = [['凧を一緒に揚げる', () => fly(k)], ['また今度', '$end']],
    used = S.ask[1],
    open = (nodes) => talk.begin(who(k), { id: 'nazo', title: '若君', start: 's', nodes });
  if (used.length >= RIDDLES.length) return open({ s: { t: 'もう、なぞなぞが尽きてしもうた。明日までに考えておくね', c: again } });
  let i = (day * 3) % RIDDLES.length;
  while (used.includes(i)) i = (i + 1) % RIDDLES.length;
  used.push(i);
  save();
  const [q, a, ok] = RIDDLES[i],
    more = [['もう一問', () => riddle(k)], ...again],
    c = a.map((t, j) => [t, j ? 'no' : 'ok']).sort(() => Math.random() - 0.5);
  c.forEach((o) => {
    if (o[1] === 'ok') o[1] = () => (pay(), bus.emit('deed', { k: 'waka', v: i }), talk.begin(who(k), { id: 'nazo', title: '若君', start: 's', nodes: { s: { t: ok, c: more } } }));
  });
  open({ s: { t: q, c }, no: { t: `ちがうよ〜。答えは「${a[0]}」だ`, c: more } });
}

// ── 糸を持つ ──
const ui = document.createElement('div');
ui.innerHTML = `<style>
#takoBox{position:fixed;left:50%;transform:translateX(-50%);top:calc(76px + env(safe-area-inset-top));width:min(300px,calc(100% - 24px));padding:8px 16px 12px;background:rgba(30,18,14,.82);border-radius:8px;z-index:5}
#takoBox div{display:flex;justify-content:space-between;align-items:baseline;font-size:17px}#takoBox b{font-size:24px;color:#f2e4b4}
#takoBox p{position:relative;height:12px;margin:6px 0 0;border-radius:4px;background:linear-gradient(90deg,#8a3324 0 22%,rgba(110,190,120,.55) 34% 72%,#a5772e 92%)}
#takoBox i{position:absolute;top:-3px;width:18px;height:18px;margin-left:-9px;border-radius:50%;background:#f6ecdb;box-shadow:0 0 6px #000}
#takoKeys{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(14px + env(safe-area-inset-bottom));width:min(420px,calc(100% - 24px));display:flex;gap:8px;z-index:5}
#takoKeys button{flex:1;min-height:64px;font-size:18px;background:rgba(30,18,14,.88);user-select:none;-webkit-user-select:none}#takoKeys button:first-child{flex:2.4;font-size:22px;background:#2f6a8f;touch-action:none}#takoKeys button.on{background:#c4432a}
#takoBox[hidden],#takoKeys[hidden]{display:none}
</style><section id="takoBox" hidden aria-label="凧"><div><b></b><span></span></div><p><i></i></p></section><div id="takoKeys" hidden><button>糸を引く</button><button>糸を返す</button></div>`;
document.body.append(ui);
const $ = (q) => ui.querySelector(q),
  box = $('#takoBox'),
  num = $('#takoBox b'),
  top = $('#takoBox span'),
  dot = $('#takoBox i'),
  keys = $('#takoKeys'),
  [pullBtn, outBtn] = keys.children;
const pull = (v) => (e) => {
  e?.preventDefault?.();
  if (F) F.on = v;
};
pullBtn.addEventListener('pointerdown', pull(true));
for (const n of ['pointerup', 'pointercancel', 'pointerleave']) pullBtn.addEventListener(n, pull(false));
outBtn.onclick = () => done();
addEventListener('keydown', (e) => {
  if (!F) return;
  if (e.code === 'Space' || e.code === 'KeyE') pull(true)(e), e.stopImmediatePropagation();
  if (e.code === 'Escape') done();
}, true);
addEventListener('keyup', (e) => F && (e.code === 'Space' || e.code === 'KeyE') && pull(false)(e), true);
let eyeNow = null;
export function fly(k) {
  if (F || !k.on || !eyeNow) return;
  const p = who(k).pos(),
    a = Math.atan2(eyeNow.x - p.x, eyeNow.z - p.z);
  F = { k, fov: eyeNow.fov, on: false, len: k.len, elev: k.elev, t: 0, h: 0, best: 0, tip: 2, said: 0, x: p.x + sin(a) * 1.5, z: p.z + cos(a) * 1.5, end: 0, v: 0 };
  view.zoomTo = 0;
  talk.pause(true);
  document.body.classList.add('playing');
  box.hidden = keys.hidden = false;
  bus.emit('sfx', { k: 'tako' });
}
function done() {
  if (!F) return;
  const { k, best, fov } = F,
    m = floor(best);
  k.len = F.len;
  k.elev = F.elev;
  F = null;
  eyeNow.fov = fov;
  if (m > S.best) (S.best = m), save();
  box.hidden = keys.hidden = true;
  pullBtn.classList.remove('on');
  stage.end('tako');
  document.body.classList.remove('playing');
  talk.pause(false);
  if (best < GOAL) return;
  if (!lent())
    talk.begin(who(k), {
      id: 'waka-yado', title: '家司', start: 's',
      nodes: {
        s: {
          t: '若君があのようにお笑いになるのは久しぶりだ。ときどき若君のお相手をしてくれるなら、下働きの長屋の三の間を使うがよい',
          c: [['かたじけない', () => yado.lend('tei', { x: k.gate[0], z: k.gate[1], r: 15 })], ['また今度', '$end']],
        },
      },
    });
  else pay();
}
const V = new THREE.Vector3(),
  B = new THREE.Vector3();
// 糸を引けば立って高くなり、出せば伸びるが寝てくる。寝すぎると落ちる
function play(dt, eye) {
  const w = 1 + 0.32 * sin(F.t * 0.55 + F.k.ph) + 0.18 * sin(F.t * 1.37);
  F.t += dt;
  if (F.end) {
    // 落ちる
    F.v += dt * 0.35;
    F.elev = max(0.06, F.elev - F.v * dt);
    if ((F.end -= dt) <= 0) done();
  } else if (F.on) {
    F.len = max(18, F.len - 0.9 * dt);
    F.elev = min(1.32, F.elev + 0.34 * w * dt);
  } else {
    F.len = min(LINE, F.len + 4.1 * w * dt * clamp((F.elev - 0.35) * 2.2, 0, 1));
    F.elev -= (0.135 / w) * dt * (F.elev > 1.1 ? 1.6 : 1);
  }
  if (!F) return;
  F.h = F.len * sin(F.elev) + 1.2;
  F.best = max(F.best, F.end ? 0 : F.h);
  num.textContent = `高さ ${(F.h / 2.96).toFixed(0)}丈`;
  top.textContent = S.best ? `いちばん ${floor(S.best / 2.96)}丈` : '';
  dot.style.left = clamp(((F.elev - 0.25) / 1.07) * 100, 2, 98) + '%';
  pullBtn.classList.toggle('on', F.on);
  const c = who(F.k);
  if (!F.end && F.elev < 0.33) {
    F.end = 2.6;
    F.on = false;
    talk.bubble(c, 'あっ、落ちる！');
    return;
  }
  const next = CHEER[F.said];
  if (!F.end && next && F.h > next[0]) {
    F.said++;
    talk.bubble(c, next[1]);
    F.tip = 5;
    if (next[0] >= GOAL) bus.emit('sfx', { k: 'oh', v: 0.6 });
  } else if (!F.end && (F.tip -= dt) < 0) {
    const t = F.elev < 0.62 ? pick(['引け、引け！', '糸を引くのだ！']) : F.elev > 1.2 && F.on ? pick(['糸を出せ！ もっと遠くへやるのだ', '引きすぎだ、ゆるめて！']) : F.t < 6 ? '糸を引くと、ぐっと上がるのだ' : null;
    F.tip = t ? 4.5 : 1;
    if (t) talk.bubble(c, t);
  }
  // 遠くへ行くほど、目をこらす
  eye.fov += (clamp(38 * (LEN / F.len), 13, 58) - eye.fov) * min(1, dt * 1.5);
  // 立つ所へ寄り、凧を目で追う
  eye.x += (F.x - eye.x) * min(1, dt * 3);
  eye.z += (F.z - eye.z) * min(1, dt * 3);
}

// ── 門 ──（昼も閉まっている。たたくと入れてもらえる。中からは、いつでも出られる）
const monBtn = document.createElement('button'),
  veil = document.createElement('div');
monBtn.id = 'monBtn';
monBtn.hidden = true;
monBtn.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(248px + env(safe-area-inset-bottom));min-height:48px;padding:0 22px;background:#5b4a7a;border-radius:24px;font-size:18px;white-space:nowrap;box-shadow:0 2px 12px rgba(0,0,0,.35)';
veil.style.cssText = 'position:fixed;inset:0;z-index:9;background:#120b06;opacity:0;pointer-events:none;transition:opacity .45s';
document.body.append(monBtn, veil);
let M = null; // { k, inside }
monBtn.onclick = () => {
  if (!M || !eyeNow) return;
  const { k, inside } = M,
    e = eyeNow;
  monBtn.disabled = true;
  bus.emit('sfx', { k: 'mon' });
  veil.style.opacity = 1;
  setTimeout(() => {
    e.x = inside ? k.gate[0] + 2.2 : k.waka.x + 8;
    e.z = k.gate[1];
    e.yaw = inside ? -PI / 2 : PI / 2;
    e.pitch = 0;
    veil.style.opacity = 0;
    monBtn.disabled = false;
    if (!inside) bus.emit('notice', { t: lent() ? '門番「おお、鉄の童か。通れ」' : '門番「若君が、入れてやれと仰せだ。……物を壊すでないぞ」' });
  }, 700);
};
function gate(e) {
  M = null;
  if (e.walk && !e.room && !F && !talk.isOpen())
    for (const k of K) {
      const dx = e.x - k.gate[0],
        inside = dx < -4.5;
      if (Math.abs(e.z - k.gate[1]) > 5 || dx > 7 || dx < -10.5) continue;
      const home = yado.info().at.tei;
      if (inside || k.on || (home && Math.abs(home.x - k.gate[0]) < 1)) M = { k, inside };
    }
  monBtn.hidden = !M;
  if (M) monBtn.textContent = M.inside ? '門を出る' : '門をたたく';
}

// ── 凧の動き ──（main.js の毎フレーム）
export function tick(now, dt, eye) {
  eyeNow = eye;
  if (F && (!eye.walk || eye.room || !F.k.on || hypot(eye.x - F.x, eye.z - F.z) > 25)) done();
  if (F) play(dt, eye);
  gate(eye);
  const h = clock.now().hour,
    fine = h >= HOURS[0] && h < HOURS[1] && clock.now().weather !== 'rain';
  for (const k of K) {
    k.on = fine && !k.away;
    const near = k.on && hypot(k.waka.x - eye.x, k.waka.z - eye.z) < FAR;
    k.m.visible = k.l.visible = near;
    if (!near) continue;
    if (F?.k === k) (k.len = F.len), (k.elev = F.elev);
    else (k.len += (LEN - k.len) * min(1, dt * 0.25)), (k.elev += (ELEV - k.elev) * min(1, dt * 0.4));
    const T = now / 1000 + k.ph,
      wide = clamp(k.len / LEN, 0.5, 2.2),
      calm = F?.k === k && F.end ? 0.3 : 1,
      sw = (sin(T * 0.42) * 3.4 + sin(T * 1.1) * 0.8) * wide * calm,
      bob = (sin(T * 0.8) * 1.4 + sin(T * 2.3) * 0.4) * calm,
      hor = k.len * cos(k.elev);
    if (F?.k === k) B.set(eye.x - sin(eye.yaw) * 0.45 + cos(eye.yaw) * 0.14, standY(eye.x, eye.z) + 1.28 + (F.on ? 0.1 : 0), eye.z - cos(eye.yaw) * 0.45 - sin(eye.yaw) * 0.14);
    else B.set(k.waka.x + 0.1, standY(k.waka.x, k.waka.z) + 1.05, k.waka.z + 0.3);
    V.set(B.x + WIND[0] * hor - WIND[1] * sw, max(standY(B.x, B.z) + 0.3, B.y + k.len * sin(k.elev) + bob), B.z + WIND[1] * hor + WIND[0] * sw);
    k.m.position.copy(V);
    k.m.lookAt(B);
    k.m.rotateX(-PI / 2 + 0.35);
    k.m.rotateZ(sin(T * 0.42 + 1.2) * 0.35);
    const a = k.l.geometry.attributes.position,
      sag = SAG * (F?.k === k ? (F.on ? 0.35 : 1.5) : 1) * wide;
    for (let j = 0; j < 17; j++) {
      const s = j / 16;
      a.setXYZ(j, lerp(B.x, V.x, s), lerp(B.y, V.y, s) - sag * 4 * s * (1 - s), lerp(B.z, V.z, s));
    }
    a.needsUpdate = true;
    if (F?.k === k) {
      stage.play('tako',V.x,V.y,V.z,box);
      player.act({ clip:'lift', t:F.on ? .72 : .55, yaw:Math.atan2(V.x-eye.x,V.z-eye.z), fix:true });
      const y = Math.atan2(eye.x - V.x, eye.z - V.z),
        p = Math.atan2(V.y - standY(eye.x, eye.z) - 1.6, hypot(V.x - eye.x, V.z - eye.z)),
        q = min(1, dt * (F.t < 1.5 ? 2.5 : 7)); // 遠くの凧は目を細めて見るので、遅れずに追う
      eye.yaw += Math.atan2(sin(y - eye.yaw), cos(y - eye.yaw)) * q;
      eye.pitch += (min(1.4, p) - eye.pitch) * q;
    }
  }
}
export function render() {
  if (!F?.k.m.visible) return;
  const hand = player.hands()[0];
  if (!hand) return;
  const a = F.k.l.geometry.attributes.position;
  const dx = hand.x-a.getX(0), dy = hand.y-a.getY(0), dz = hand.z-a.getZ(0);
  for (let i=0;i<a.count;i++) {
    const s = 1-i/(a.count-1);
    a.setXYZ(i,a.getX(i)+dx*s,a.getY(i)+dy*s,a.getZ(i)+dz*s);
  }
  a.needsUpdate = true;
}
export const info = () => ({ kites: K.map((k) => ({ on: k.on, seen: k.m.visible, at: k.m.position.toArray().map((v) => +v.toFixed(1)), waka: [k.waka.x, k.waka.z] })), fly: F && { h: F.h, elev: F.elev, len: F.len, end: F.end, t: F.t }, ...S });
export const start = (i) => fly(K[i]); // 検査用
export const hold = (v) => pull(v)(); // 検査用
