import { saves } from '../core/save.js';
import { THREE, sin, cos, hypot, clamp, lerp, max, min, PI, gunzip } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import * as light from '../environment/light.js';
import { eye } from '../player/controls.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
import * as rojo from './rojo.js';
import * as rosu from './rosu.js';
import * as tsukai from './tsukai.js';
/* 宿：寝泊まりする所を借りて、部屋に入り、物を飾り、朝まで（昼は日暮れまで）休む。
   借りる相手・台詞・部屋の形と小道具・飾る場所と飾れる品・休む時刻は、今の版の「居候の部屋」のまま（data/yado は tools/export_yado.mjs が書き出す）。
   部屋は都とは別の場面（room）に組み、入っている間は main.js がそちらを描く。eye は入った所に残し、部屋の中の位置は eye.room が持つ。
   今の版の部屋は外から見下ろす作りで、手前の壁と天井が無い。目の高さで中に立つので、手前の壁・戸口・天井はここで足した（部屋の寸法・色はそのまま） */
const KEY = 'heian2-yado',
  S = { at: {}, deco: {}, box: {}, slept: 0, ...JSON.parse(saves.getItem(KEY) || '{}') },
  save = () => saves.setItem(KEY, JSON.stringify(S));
const EN = 0.4, // 壁から離れる長さ
  NIGHT = [18, 5],
  WAKE = 6,
  REACH = 3;
const HOMES = {
  rajo: {
    name: '羅城門の楼上',
    who: '羅城門の流れ者',
    ask: '住む所が無いんだ',
    match: (p) => p.id === 'rajomon_otoko' || (!p.id && /^(庶民|人夫|旅人|乞食|流れ者)$/.test(p.who) && hypot(p.pos().x, p.pos().z - meta.gate) < 150),
    offer: (p) =>
      p.id === 'rajomon_otoko'
        ? '住む所が無い？　われはこの楼の下で寝起きしとるが、上は雨漏りがひどうて誰も使わん。上を使えよ。烏もおるが、屋根の下には違いない'
        : '住む所が無い？　……なら、われらと一緒にこの門の上を使えよ。雨漏りはするし烏もおるが、屋根の下には違いない',
    door: () => ({ x: 0, z: meta.gate - 11, r: 20 }),
    first: '埃と藁のにおい。……今夜からここが寝床だ',
    floor: 'wood',
    wake: [
      ['旅人', '夜中に目の灯が消えかけとったでな。背中のねじを巻いたら、ぴかりと戻ったわい'],
      ['旅人', '止まっとったぞ。背中の鍵、ぎりぎりまで巻いといた。……これで合うとるのか？'],
      ['庶民', '烏より先に起きたか。夜のうちに巻いといてやったぞ'],
    ],
  },
  ichi: {
    name: '市の人夫小屋',
    who: '市の人夫小屋',
    ask: '寝る所を探している',
    match: (p) => (p.id === 'ichitsukasa' && clock.on('east') === true) || (p.id === 'nishi_toji' && clock.on('west') === true),
    offer: (p) => (p.id === 'ichitsukasa' ? '見回りの途中だ、手短にな。……寝る所が無いのか。' : '寝る所か。') + '河岸の荷揚げを手伝うなら、人夫の小屋を使うてよい。その大きな体なら、俵も軽かろう',
    door: (p) => ({ x: (p.id === 'ichitsukasa' ? 1 : -1) * (meta.canal - 7), z: meta.kashi, r: 17 }),
    first: '俵と縄のにおい。人夫たちが寝息を立てている',
    floor: 'sand',
    wake: [
      ['人夫', '夜明け前に巻いといた。俵を担ぐより、よっぽど軽い仕事だ'],
      ['人夫', '背中の鍵を回すとキリキリ鳴るのが面白うてな。皆で代わる代わる巻いたぞ'],
      ['人夫', 'よう止まって寝とったのう。巻いといたから、今日も荷揚げを頼むぞ'],
    ],
  },
  // 若君の凧を手伝うと、家司が貸してくれる（tako.js）
  tei: {
    name: '下働きの長屋の三の間',
    match: () => false,
    first: '小さな板の間。壁には若君の凧が掛けてある',
    floor: 'sand',
    dawn: '……夜が明けるころ、廊を駆けてくる小さな足音。キリ、キリ、キリ……',
    wake: [
      ['若君', 'おはよう、鉄の童！ わたしが巻いたんだ。……乳母には内緒ぞ'],
      ['若君', '朝いちばんに来て巻いてやったぞ。今日も凧を揚げような'],
      ['若君', '鉄の童は、巻かぬと動かぬのだな。明日もわたしが巻いてやる'],
    ],
  },
};
// 楼の中で調べられる物（今の版の HEIAN_LOFT_TEXT のまま）
const LOOK = [
  { id: 'graffiti', x: 9, z: 3.94, r: 2.2, name: '柱の刻みを調べる', t: ['古い文字が刻まれている。誰かの名だろうか。', '「清人」と読める。日を数えた棒が、その下に四本並んでいる。'] },
  { id: 'comb', x: -3.2, z: 4.6, r: 2.2, name: '古い櫛を調べる', t: ['古い櫛が落ちている。歯が欠けていて、誰かが長く使ったようだ。', '櫛の背に小さな刻みがある。柱の字と、手が似ているような気もする。', '櫛は、変わらずそこにある。'] },
  { id: 'cloth', x: -2.4, z: -2.2, r: 1.8, name: '布切れを調べる', t: ['小さな布切れだ。巣の材料にしたのだろう。'] },
];
// 楼の上の部屋。宿として借りていなくても、縁の戸口から入れる（player/rou.js）。朱雀門と応天門は、見るだけ
const ROU = {
  suzaku: { name: '朱雀門の楼上', floor: 'wood', wall: 5914154 },
  oten: { name: '応天門の楼上', floor: 'wood', wall: 5914154 },
};
const homeOf = (id) => HOMES[id] || ROU[id];
let view = null; // 窓と戸口の外の景色を写す関数（main.js）。(場所, 向き, 縦の画角, 横縦の比) → { map, k }
export const outside = (f) => (view = f);
const say = (t) => bus.emit('notice', { t });
let meta = null,
  I = null, // いま入っている部屋
  near = null, // 近くの入口
  slot = -1,
  spot = -1,
  asleep = false,
  decoPos = null;
const built = {};

const ui = document.createElement('div');
ui.innerHTML = `<style>
#yadoDoor{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(248px + env(safe-area-inset-bottom));min-height:48px;padding:0 22px;background:#5b4a7a;border-radius:24px;font-size:18px;white-space:nowrap;box-shadow:0 2px 12px rgba(0,0,0,.35)}
#yadoDoor.up{bottom:calc(306px + env(safe-area-inset-bottom))}
#yadoKeys{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(76px + env(safe-area-inset-bottom));display:flex;gap:8px;z-index:4}
#yadoKeys button{min-height:48px;padding:0 18px;border-radius:24px;background:rgba(30,18,14,.88);white-space:nowrap}
#yadoDeco{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(136px + env(safe-area-inset-bottom));width:min(420px,calc(100% - 24px));max-height:44vh;overflow:auto;padding:14px 16px;background:rgba(30,18,14,.92);border-radius:8px;z-index:6}
#yadoDeco p{font-size:17px;margin-bottom:10px}#yadoDeco div{display:flex;flex-wrap:wrap;gap:8px}#yadoDeco .end{margin-top:12px}#yadoDeco div+p{margin-top:12px}#yadoDeco button{background:rgba(255,255,255,.12)}
#yadoNight{position:fixed;inset:0;z-index:60;display:grid;place-content:center;background:#05070c;opacity:0;transition:opacity .9s;padding:0 24px}
#yadoNight p{max-width:34em;font-size:18px;line-height:1.9;text-align:center;text-wrap:balance;transition:opacity .5s;color:#ece4d0}
#yadoDoor[hidden],#yadoKeys[hidden],#yadoDeco[hidden],#yadoNight[hidden]{display:none}
body.indoors #talkBtn{bottom:calc(136px + env(safe-area-inset-bottom))}
body.indoors :is(#actBtn,#liftBtn,#kemariBtn,#fishBtn,#tsujiBtn,#monBtn,#yadoDoor,footer nav){display:none!important}
@media (max-width:600px){#yadoDoor{left:calc(50% - 65px);padding:0 16px;font-size:16px}#yadoKeys button{padding:0 14px}
body.indoors #talkBtn{bottom:calc(196px + env(safe-area-inset-bottom))}#yadoKeys{flex-wrap:wrap;justify-content:center;width:calc(100% - 20px)}body.indoors #stick{bottom:calc(200px + env(safe-area-inset-bottom))}#yadoDeco{bottom:calc(196px + env(safe-area-inset-bottom))}}
</style><button id="yadoDoor" hidden></button><div id="yadoKeys" hidden><button>外へ出る</button><button hidden>飾る</button><button></button><button hidden></button><button hidden>葛籠</button></div><section id="yadoDeco" hidden aria-label="飾る"></section><div id="yadoNight" hidden role="status"><p></p></div>`;
document.body.append(ui);
const $ = (q) => ui.querySelector(q),
  doorBtn = $('#yadoDoor'),
  keys = $('#yadoKeys'),
  [outBtn, decoBtn, restBtn, lookBtn, boxBtn] = keys.children,
  panel = $('#yadoDeco'),
  dark = $('#yadoNight');
doorBtn.onclick = () => enter(near);
outBtn.onclick = () => leave();
decoBtn.onclick = () => (panel.hidden || panel.dataset.k !== 'deco' ? draw() : (panel.hidden = true));
restBtn.onclick = () => rest();
boxBtn.onclick = () => (panel.hidden || panel.dataset.k !== 'box' ? chest() : (panel.hidden = true));
lookBtn.onclick = () => {
  const q = LOOK[spot],
    n = (I.looked[q.id] = (I.looked[q.id] || 0) + 1);
  say(q.t[min(n, q.t.length) - 1]);
};
addEventListener('keydown', (e) => {
  if (e.repeat || e.target.tagName === 'INPUT' || asleep) return;
  if (I) {
    if (talk.isOpen()) return;
    if (e.code === 'KeyF') leave();
    if (e.code === 'KeyG' && !decoBtn.hidden) decoBtn.click();
    if (e.code === 'KeyZ') rest();
    if (e.code === 'KeyE' && !lookBtn.hidden && document.getElementById('talkBtn').hidden) lookBtn.click();
    if (e.code === 'Escape') panel.hidden = true;
  } else if (e.code === 'KeyF' && !doorBtn.hidden) enter(near);
});

// ── 借りる ──
talk.offer((p) => {
  for (const [id, H] of Object.entries(HOMES))
    if (meta && !S.at[id] && !p.setpiece && H.match(p))
      return {
        label: H.ask,
        node: { t: H.offer(p), c: [['お願いする', () => take(id, p)], ['ほかの話', '$start'], ['また今度', '$end']] },
      };
});
export const waker = {}; // 部屋 → 朝にねじを巻いてくれた人の名を返す関数（hama.js）。無ければ、下の wake に書いた人
const take = (id, p) => lend(id, HOMES[id].door(p));
export function lend(id, door) {
  S.at[id] = door;
  save();
  say(HOMES[id].name + 'に寝泊まりできるようになった');
}
// 頼みごとの一覧（questlist.js）用：飾る部屋がある所。まだ無ければ、貸してくれる人の所
export function hint(id) {
  if (id !== 'kazari' || quest.get(id) !== 1 || !meta) return null;
  const at = Object.entries(S.at).sort((a, b) => hypot(a[1].x - eye.x, a[1].z - eye.z) - hypot(b[1].x - eye.x, b[1].z - eye.z))[0];
  return at ? { text: HOMES[at[0]].name + 'の部屋に飾る', x: at[1].x, z: at[1].z } : { text: '寝泊まりする所を探す。羅城門の下の人に聞いてみる', x: 0, z: meta.gate };
}

// ── 部屋を組む ──
const geo = (a, from, n) => {
  const g = new THREE.BufferGeometry(),
    b = new THREE.InterleavedBuffer(a.subarray(from * 9, (from + n) * 9), 9);
  ['position', 'normal', 'color'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(b, 3, i * 3)));
  return g;
};
const floats = async (f) => new Float32Array((await gunzip('yado/' + f + '.bin.gz')).buffer);
export async function load() {
  meta = await (await fetch('data/yado/yado.json')).json();
  meta.deco['黄楊の櫛'] = meta.deco['櫛']; // 夕占の礼の櫛も飾れる
}
async function build(id) {
  const M = meta.rooms[id],
    a = await floats(id),
    s = new THREE.Scene(),
    [w, d, h] = M.size,
    R = { id, M, s, photos: [], windows: [], shafts: [], fires: [], hills: [], looked: {} },
    pics = await Promise.all(M.maps.map((q) => new THREE.TextureLoader().loadAsync('data/yado/' + q.f)));
  pics.forEach((t, i) => {
    const q = M.maps[i];
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    if (q.wrap[0]) t.wrapS = THREE.RepeatWrapping;
    if (q.wrap[1]) t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...q.repeat);
  });
  for (const p of M.parts) {
    if (!p.o) continue;
    if (p.o === 0.22) p.o = 0.07; // 蜘蛛の巣。近くで見ると板に見えるので薄くする
    const g = geo(a, p.at, p.n);
    if (p.uv) g.setAttribute('uv', new THREE.BufferAttribute(a.subarray(p.uv, p.uv + p.n * 2), 2));
    const m = new THREE.Mesh(
      g,
      new THREE.MeshLambertMaterial({ vertexColors: true, map: pics[p.map] || null, alphaTest: p.cut || 0, polygonOffset: p.tr && p.o === 1, polygonOffsetFactor: -2, side: p.o < 1 || p.cut ? THREE.DoubleSide : THREE.FrontSide, transparent: p.tr, opacity: p.o, depthWrite: !p.tr, emissive: p.e ? new THREE.Color(...p.e) : 0 }),
    );
    s.add(m);
    if (p.light) (m.userData.o = p.o), R.shafts.push(m);
  }
  const tex = ROU[id] ? null : await new THREE.TextureLoader().loadAsync('data/yado/' + id + '.jpg');
  if (tex) tex.colorSpace = THREE.SRGBColorSpace;
  for (const p of M.photos) {
    const t = tex?.clone();
    if (t && p.uv) t.offset.set(p.uv[0], p.uv[1]), t.repeat.set(p.uv[2], p.uv[3]);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), new THREE.MeshBasicMaterial({ map: t || null, fog: false }));
    m.position.set(...p.at);
    s.add(m);
    (tex ? R.photos : R.windows).push(m);
  }
  shell(R, w, d, h);
  R.sky = new THREE.HemisphereLight(0xffffff, 0x6a5238, 1);
  R.sun = new THREE.DirectionalLight(0xffffff, 1);
  R.sun.position.set(6, 9, 14);
  s.add(R.sky, R.sun);
  for (const [x, z] of M.fire) {
    const l = new THREE.PointLight(0xff9a4a, 0, 24, 1.4);
    l.position.set(x, 1.3, z);
    s.add(l);
    R.fires.push(l);
  }
  s.background = new THREE.Color();
  s.fog = new THREE.Fog(0xffffff, 40, id === 'rajo' ? 2600 : 420);
  s.add((R.deco = new THREE.Group()));
  if (id === 'rajo') rosu.dress(s);
  return R;
}
// 今の版には無い、手前の壁・戸口・天井
function shell(R, w, d, h) {
  const g = [],
    wood = new THREE.MeshLambertMaterial({ vertexColors: true }),
    hw = w / 2,
    hd = d / 2,
    box = (x, y, z, sx, sy, sz, c, rx = 0) => {
      const b = new THREE.BoxGeometry(sx, sy, sz).toNonIndexed();
      b.rotateX(rx);
      b.translate(x, y, z);
      const k = new THREE.Color(c),
        n = b.attributes.position.count,
        C = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) C.set([k.r, k.g, k.b], i * 3);
      b.setAttribute('color', new THREE.BufferAttribute(C, 3));
      g.push(b);
    },
    ruin = R.id === 'rajo',
    wall = { rajo: 6965814, ichi: 8020552, tei: 9073494 }[R.id] || ROU[R.id].wall,
    DARK = 3812386,
    door = ruin ? 2.2 : 1.7, // 戸口の幅の半分
    top = ruin ? 3.6 : 3;
  // 手前の壁。板を1枚ずつ並べ、色を少し変える。両脇の隙間は柱でふさぐ
  for (const s of [-1, 1]) box(s * (hw + 0.1), h / 2, hd + 0.1, 0.5, h + 0.3, 0.4, DARK);
  const n = Math.round(w / 0.5);
  for (let i = 0; i < n; i++) {
    const x = -hw + (i + 0.5) * (w / n),
      c = new THREE.Color(wall).multiplyScalar(0.86 + 0.24 * Math.abs(sin(i * 12.9)));
    if (Math.abs(x) < door) box(x, (h + top) / 2, hd + 0.15, w / n, h - top, 0.12, c);
    else box(x, h / 2, hd + 0.15, w / n - 0.012, h, 0.12, c);
  }
  // 板の継ぎ目の後ろ（空が線になって見えないように）
  for (const s of [-1, 1]) box((s * (hw + door)) / 2, h / 2, hd + 0.25, hw - door, h, 0.05, 0x20140c);
  if (ROU[R.id]) {
    // 南の戸口の外：いまの都の眺めを写した板。目を動かすと少しずれて見えるよう、戸口から離して置く
    const m = new THREE.Mesh(new THREE.PlaneGeometry(30, 18), new THREE.MeshBasicMaterial({ fog: false }));
    m.rotation.y = Math.PI;
    m.position.set(0, 1.6, hd + 9);
    // 縁の欄干
    for (const y of [0.3, 0.62, 0.95]) box(0, y, hd + 1.9, door * 2 + 3, y > 0.9 ? 0.13 : 0.08, y > 0.9 ? 0.13 : 0.08, 0x8a2f1c);
    for (let x = -4; x <= 4; x += 2) box(x, 0.48, hd + 1.9, 0.12, 0.96, 0.12, 0x8a2f1c);
    R.s.add(m);
    R.windows.push(m);
    box(0, -0.1, hd + 1.1, door * 2 + 3, 0.1, 1.9, 0x6a4a30); // 縁の床
  }
  if (ruin) {
    // 戸口から見える、京の外の野と山
    box(0, -20, 1500, 7000, 0.5, 2960, 0x8c8a5c);
    for (const [z, h0, c] of [[1500, 34, 0x5d7050], [2000, 78, 0x57694f], [2500, 130, 0x55644f]]) {
      const P = [],
        hill = (x) => -20 + h0 * (0.75 + 0.3 * sin(x * 0.0021 + z) + 0.2 * sin(x * 0.0057 + z * 2) + 0.07 * sin(x * 0.016));
      for (let x = -3600; x < 3600; x += 40) P.push(x, -20, z, x, hill(x), z, x + 40, hill(x + 40), z, x, -20, z, x + 40, hill(x + 40), z, x + 40, -20, z);
      const m = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
      R.s.add(m);
      R.hills.push([m, new THREE.Color(c)]);
    }
  }
  for (const s of [-1, 1]) {
    box(s * door, top / 2, hd + 0.1, 0.26, top, 0.3, DARK);
    if (ruin) box(s * (door + 1.2), top / 2, hd - 0.06, 2.1, top, 0.09, 0x5a3a24); // 開けてある戸
  }
  box(0, top, hd + 0.1, door * 2 + 0.3, 0.24, 0.3, DARK);
  box(0, h - 0.2, hd, w, 0.36, 0.36, DARK);
  // 屋根裏。楼は平らな板、小屋は棟の上がった板屋根
  const rise = ruin ? 0.5 : ROU[R.id] ? 1.2 : 2.4,
    a = Math.atan2(rise, hd),
    L = hypot(rise, hd) + 0.5;
  for (const s of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const c = new THREE.Color(ruin ? 0x4a3322 : 0x5a4028).multiplyScalar(0.8 + 0.3 * Math.abs(sin(i * 7.7 + s)));
      box(-hw + (i + 0.5) * (w / n), h + rise / 2 + 0.12, (s * hd) / 2, w / n, 0.06, L, c, s * a);
    }
    for (let x = -hw + 1; x < hw; x += 1.5) box(x, h + rise / 2, (s * hd) / 2, 0.14, 0.16, L, DARK, s * a);
  }
  box(0, h + rise - 0.05, 0, w, 0.3, 0.3, DARK);
  if (!ruin)
    // 妻の壁（屋根の三角）
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) box(s * (hw + 0.1), h + (k + 0.5) * (rise / 5), 0, 0.2, rise / 5, d * (1 - k / 5) + 0.6, new THREE.Color(wall).multiplyScalar(0.9 + 0.05 * (k % 2)));
  for (const b of g) R.s.add(new THREE.Mesh(b, wood));
  merge(R.s, wood);
}
// 同じ材の形を1つにまとめる
function merge(s, mat) {
  const ms = s.children.filter((m) => m.material === mat),
    g = new THREE.BufferGeometry();
  for (const [k] of [['position'], ['normal'], ['color']]) {
    const A = new Float32Array(ms.reduce((n, m) => n + m.geometry.attributes[k].array.length, 0));
    let o = 0;
    for (const m of ms) A.set(m.geometry.attributes[k].array, o), (o += m.geometry.attributes[k].array.length);
    g.setAttribute(k, new THREE.BufferAttribute(A, 3));
  }
  s.remove(...ms);
  s.add(new THREE.Mesh(g, mat));
}

// ── 飾る ──
const ofRoom = () => (S.deco[I.id] ||= [null, null, null]);
function show() {
  I.deco.clear();
  ofRoom().forEach((k, i) => {
    if (!k || !meta.deco[k]) return;
    const m = new THREE.Mesh(geo(decoPos, ...meta.deco[k]), I.decoMat || (I.decoMat = new THREE.MeshLambertMaterial({ vertexColors: true })));
    const [x, z, y] = I.M.slots[i];
    m.position.set(x, y, z);
    m.rotation.y = i * 0.7;
    I.deco.add(m);
  });
}
function draw() {
  const D = ofRoom(),
    cur = D[slot],
    bag = quest.items(),
    p = document.createElement('p'),
    row = document.createElement('div'),
    b = (t, f) => {
      const e = document.createElement('button');
      e.textContent = t;
      e.onclick = f;
      row.append(e);
    },
    put = (k) => {
      D[slot] = k;
      save();
      show();
    };
  if (cur)
    b('片づける', () => {
      put(null);
      quest.give(cur, 1, true);
      draw();
    });
  else
    for (const k of Object.keys(meta.deco))
      if (bag[k] > 0)
        b(k + 'を飾る', () => {
          put(k);
          quest.give(k, -1, true);
          panel.hidden = true;
          if (quest.get('kazari') < 9) quest.set('kazari=9');
        });
  p.textContent = cur ? cur + 'を飾っている' : row.children.length ? 'ここはまだ空いている' : '飾れる物を持っていない。花や貝、土器、櫛、布などを飾れる';
  b('閉じる', () => (panel.hidden = true));
  panel.replaceChildren(p, row);
  panel.dataset.k = 'deco';
  panel.hidden = false;
}
// 葛籠：持ち物を預ける・出す。預けた物は、この部屋に残る
function chest() {
  const B = (S.box[I.id] ||= {}),
    bag = quest.items(),
    col = (title, src, go) => {
      const p = document.createElement('p'),
        d = document.createElement('div'),
        list = Object.entries(src).filter(([, n]) => n > 0);
      p.textContent = title;
      for (const [k, n] of list) {
        const b = document.createElement('button');
        b.textContent = k + (n > 1 ? '×' + n : '');
        b.onclick = () => (go(k), save(), chest());
        d.append(b);
      }
      if (!list.length) d.textContent = 'なし';
      return [p, d];
    },
    close = document.createElement('button');
  close.textContent = '閉じる';
  close.className = 'end';
  close.onclick = () => (panel.hidden = true);
  panel.replaceChildren(
    ...col('持ち物から預ける', bag, (k) => (quest.give(k, -1, true), (B[k] = (B[k] || 0) + 1))),
    ...col('葛籠から出す', B, (k) => ((B[k] -= 1), B[k] || delete B[k], quest.give(k, 1, true))),
    close,
  );
  panel.dataset.k = 'box';
  panel.hidden = false;
}

// ── 出入り ──
export const scene = () => (I ? I.s : null);
export const box = () => I && [-I.M.size[0] / 2, I.M.size[0] / 2, -I.M.size[1] / 2, I.M.size[1] / 2, I.M.size[2]]; // 部屋の中の広さ（うしろの目が、壁の外へ出ないように）
export const has = (id) => !!S.at[id];
// from＝楼の縁から入る時の { x, z（部屋の真ん中）, y, at（部屋の中の、立つ所） }
export async function enter(id, from = null) {
  if (I || asleep || !(S.at[id] || from)) return false;
  doorBtn.disabled = true;
  try {
    decoPos ||= await floats('deco');
    I = built[id] ||= await build(id);
  } catch (e) {
    console.error('部屋を読めません', e);
    return false;
  } finally {
    doorBtn.disabled = false;
  }
  I.back = [eye.yaw, eye.pitch];
  if (from && view)
    for (const m of I.windows) {
      // 北の窓は北を、戸口は南を写す
      const south = m.rotation.y !== 0,
        q = m.geometry.parameters,
        w = view([from.x + (south ? 0 : m.position.x), from.y + 1.6, from.z + (south ? 1 : -1) * (I.M.size[1] / 2 + 2)], south ? Math.PI : 0, south ? 74 : 40, q.width / q.height);
      m.material.map?.dispose?.();
      m.material.map = w.map;
      m.material.color.setScalar(w.k);
      m.material.needsUpdate = true;
    }
  const [x, z] = from?.at || I.M.spawn;
  eye.room = { x, z, y: 0, floor: homeOf(id).floor, move, hit, box: box() };
  eye.yaw = from?.yaw ?? 0;
  eye.pitch = -0.08;
  document.body.classList.add('indoors');
  keys.hidden = false;
  talk.hush();
  rojo.enter(id, I.s, I.M.blocks, S.at[id] || from);
  show();
  lamp(true);
  bus.emit('yado.in', { id });
  if (S.at[id] && !S.seen?.[id]) {
    (S.seen ||= {})[id] = 1;
    save();
    say(HOMES[id].first);
  }
  return true;
}
export function leave() {
  if (!I || asleep) return;
  if (talk.isOpen()) talk.close();
  talk.hush();
  rojo.leave();
  eye.yaw = I.back[0];
  eye.pitch = I.back[1];
  delete eye.room;
  I = null;
  document.body.classList.remove('indoors');
  keys.hidden = panel.hidden = true;
  bus.emit('yado.out', {});
}
// 歩く。壁と小道具（今の版の当たり）を、軸ごとにすべって避ける
const hit = (x, z) => {
  const [w, d] = I.M.size;
  if (Math.abs(x) > w / 2 - EN || Math.abs(z) > d / 2 - EN) return true;
  return I.M.blocks.some((b) => x > b[0] - 0.25 && x < b[1] + 0.25 && z > b[2] - 0.25 && z < b[3] + 0.25);
};
function move(dx, dz) {
  const r = eye.room;
  if (asleep) return;
  if (!hit(r.x + dx, r.z)) r.x += dx;
  if (!hit(r.x, r.z + dz)) r.z += dz;
}

// ── 明るさ ──
const C = new THREE.Color(),
  C2 = new THREE.Color();
let lampAt = 0;
function lamp(now) {
  const t = performance.now();
  if (!now && t - lampAt < 300) return;
  lampAt = t;
  const c = clock.now(),
    up = c.sunrise || 6,
    dn = c.sunset || 18,
    h = c.hour,
    alt = min(h - up, dn - h), // 日の出・日の入りからの時間
    d = clamp((alt + 0.7) / 1.6, 0, 1) * (c.weather === 'clear' ? 1 : c.weather === 'cloudy' ? 0.8 : 0.62),
    warm = d > 0 ? (1 - clamp(alt / 2, 0, 1)) * 0.75 : 0;
  I.day = d;
  C.setRGB(1, 1, 1).lerp(C2.setRGB(1, 0.62, 0.42), warm);
  I.sun.color.copy(C);
  I.sun.intensity = 1.5 * d;
  I.sky.color.copy(C).lerp(C2.setRGB(0.45, 0.55, 0.85), 1 - d);
  I.sky.intensity = lerp(1.05, 1.7, d);
  const ph = C.multiplyScalar(0.14 + 0.86 * d).lerp(C2.setRGB(0.12, 0.14, 0.24), (1 - d) * 0.85);
  for (const m of I.photos) m.material.color.copy(ph);
  for (const [m, c] of I.hills) m.material.color.copy(c).multiply(ph);
  I.s.background.setRGB(0.72, 0.76, 0.78).multiply(ph);
  I.s.fog.color.copy(I.s.background);
  for (const m of I.shafts) m.visible = d > 0.35;
  I.low = lerp(34, 7, d);
}

// ── 休む ──
const night = () => clock.now().hour >= NIGHT[0] || clock.now().hour < NIGHT[1],
  wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function line(t) {
  const p = dark.firstElementChild;
  p.style.opacity = 0;
  await wait(450);
  p.textContent = t;
  p.style.opacity = 1;
}
export async function rest() {
  if (!I || asleep || !S.at[I.id]) return; // 借りていない部屋では休まない
  asleep = true;
  panel.hidden = keys.hidden = true;
  const dusk = !night(),
    H = HOMES[I.id];
  dark.firstElementChild.textContent = '';
  dark.style.background = dusk ? '#140d06' : '#05070c';
  dark.hidden = false;
  await wait(60);
  dark.style.opacity = dusk ? 0.92 : 1;
  await wait(900);
  if (dusk) {
    await line('（壁ぎわに座って目の灯を落とし、日が傾くのを待つ）');
    await wait(2600);
    clock.setHour(NIGHT[0]);
    await line('……日が暮れてきた');
    await wait(2000);
  } else {
    await line('（ゼンマイがほどけきって、目の灯が細くなる。鉄の童は座ったまま止まった）');
    await wait(3000);
    await line(H.dawn || '……夜のうちに、だれかが背中の鍵を回している。キリ、キリ、キリ……');
    bus.emit('sfx', { k: 'neji' });
    bus.emit('yado.sleep', { id: I.id });
    await wait(3400);
    if (clock.now().hour >= WAKE) clock.setDay(clock.now().day + 1);
    clock.setHour(WAKE);
    const [w, t] = H.wake[S.slept++ % H.wake.length],
      who = waker[I.id]?.() || w;
    save();
    await line(`${who}「${t}」`);
    await wait(3600);
  }
  light.settle();
  lamp(true);
  dark.style.opacity = 0;
  await wait(900);
  dark.hidden = true;
  asleep = false;
  keys.hidden = !I;
  if (I && !dusk) {
    await wait(900);
    const r = eye.room;
    if (I && r && !talk.isOpen()) tsukai.morning(I.id, { key: 'yado-tsukai', plain: true, pos: () => new THREE.Vector3(r.x, r.y, r.z), hidden: () => false });
  }
}

// 毎フレーム。外では入口を探し、中では部屋の明かりと飾る場所を見る
export function tick(now, dt) {
  if (I) {
    const r = eye.room,
      f = I.M.floors.find((q) => r.x > q[0] && r.x < q[1] && r.z > q[2] && r.z < q[3]);
    r.y += ((f ? f[4] : 0) - r.y) * 0.18;
    lamp();
    rojo.tick(dt, r, eye.yaw, asleep);
    if (I.id === 'rajo') rosu.tick(dt, r);
    keys.hidden = asleep || talk.isOpen();
    if (keys.hidden) panel.hidden = true;
    const k = 0.86 + 0.14 * sin(now / 90) * sin(now / 173);
    for (const l of I.fires) l.intensity = I.low * k;
    let b = -1,
      bd = REACH;
    I.M.slots.forEach(([x, z], i) => {
      const d = hypot(r.x - x, r.z - z);
      if (d < bd) (bd = d), (b = i);
    });
    if (b !== slot) (slot = b), panel.dataset.k === 'deco' && (panel.hidden = true);
    const chestNear = !!S.at[I.id] && hypot(r.x - I.M.box[0], r.z - I.M.box[1]) < 3.2;
    boxBtn.hidden = !chestNear;
    if (!chestNear && panel.dataset.k === 'box') panel.hidden = true;
    decoBtn.hidden = slot < 0 || !S.at[I.id];
    spot = I.id === 'rajo' ? LOOK.findIndex((q) => (q.id !== 'cloth' || rosu.cloth()) && hypot(r.x - q.x, r.z - q.z) < q.r) : -1;
    lookBtn.hidden = spot < 0;
    if (spot >= 0 && lookBtn.textContent !== LOOK[spot].name) lookBtn.textContent = LOOK[spot].name;
    restBtn.hidden = !S.at[I.id];
    restBtn.textContent = night() ? '朝まで休む' : '日暮れまで休む';
    return;
  }
  near = null;
  if (eye.walk) for (const id in S.at) if (hypot(S.at[id].x - eye.x, S.at[id].z - eye.z) < S.at[id].r) near = id;
  doorBtn.hidden = !near || talk.isOpen();
  // 持ち上げる・釣りなどのボタンが出ている時は、その上へ
  if (near) doorBtn.classList.toggle('up', ['liftBtn', 'fishBtn', 'kemariBtn', 'monBtn'].some((q) => document.getElementById(q)?.hidden === false));
  if (near && doorBtn.dataset.id !== near) doorBtn.textContent = HOMES[(doorBtn.dataset.id = near)].name + 'へ入る';
}
// 部屋の中の目
export const camera = (cam) => {
  const r = eye.room;
  cam.position.set(r.x, r.y + 1.6, r.z);
  cam.rotation.set(eye.pitch, eye.yaw, 0, 'YXZ');
  cam.fov = 58 * (cam.aspect < 1 ? 1.12 : 1);
};
export const info = () => ({ in: I?.id || null, room: eye.room && { ...eye.room }, slot, asleep, at: S.at, deco: S.deco, day: I?.day });
