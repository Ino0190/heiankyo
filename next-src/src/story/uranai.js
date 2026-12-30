import { saves } from '../core/save.js';
import { sin, cos, hypot, min, max, floor, PI, hash } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
import * as voices from './voices.js';
/* 二つの占いの頼みごと。今の版には題名とお礼の品しか無かったので、話はここで書いた創作（井内さん 2026-12-25 了承）。
   夕占（yuura）：夕暮れの辻に黙って立ち、初めに聞こえた言葉を占いにする。聞こえるのは、町の人が実際に話す台詞（voices.js）
   - 衢で夕占を問うことは『万葉集』2506・3811。黄楊の櫛を持つことは伴信友『正卜考』（19世紀）が引く書、唱え歌は『二中歴』（13世紀）。900年に櫛と歌があったかは推定
   雨の御卜（amagoi_mi）：亀の甲に火を当て、ひびを読み、明日の空を答える。当たり外れは暦の本当の天気で決まる
   - 火の順（下→上→左→右、終わりに水）と「ト・ホ・カミ・エミ・タメ」は『新撰亀相記』ほかによる（國分篤志「史料・神事にみる卜占の手法」）。ひびの枝の向きで雨を読むのは創作 */
const KEY = 'heian2-uranai',
  S = { q: null, word: null, ama: null, ...JSON.parse(saves.getItem(KEY) || '{}') },
  save = () => saves.setItem(KEY, JSON.stringify(S));
export const TSUJI = { x: 1130, z: 2350, r: 10, hours: [16.8, 19.2] }, // 五条大路と西洞院大路の辻
  WAIT = [4, 9]; // 言葉が聞こえるまでの秒（早くて・遅くて）
export const PEOPLE = [{ id: 'tsuji_ouna', hours: [9, 21], stay: 30, people: [{ x: 11205, z: 23420, who: '女', name: '辻の媼', hid: 'tsuji_ouna', female: true, old: true, robe: 0x5d5a52, face: PI * 0.25 }] }];
const say = (t) => bus.emit('notice', { t });

// ── 夕占の読み。聞こえた言葉の中身で読みを、問うたことと吉凶で結びを選ぶ ──
const ASK = ['探し物は見つかるか', '待ち人は来るか', 'この都に居てよいか'];
const READ = [
  [/鉄|四角い|光る目/, 0, 'おや、おぬしのことを言うておる。答えは、おぬしの内にあるそうな'],
  [/盗|焼|死|病|疫|鬼|物の怪|怖|恐|熱が出|祟|泣/, -1, 'ひやりとする言葉じゃな。急くな、ということよ'],
  [/帰|戻|着い|来る|来た|迎え|下がった/, 1, '足の向く言葉じゃ。離れたものが、こちらへ寄ってきておる'],
  [/雨|水|川|池|舟|井戸/, 1, '水の言葉じゃ。流れるものは、めぐって元へ戻る'],
  [/米|飯|餅|酒|魚|粥|汁|腹|うま|旨|菜|瓜/, 1, '食い物の話は吉じゃ。足りておる者の口から出る'],
  [/値|銭|布|絹|売|買|高う|安い/, 0, '値の話じゃな。欲しいものには、相応のものを差し出せ、と'],
  [/眠|寝|疲|暇|待つ|待た|長引/, 0, '待て、と言うておる。待つのも、問いのうちじゃ'],
  [/花|桜|梅|月|星|笛|歌|舞|香/, 1, 'きれいな言葉が来たの。こういうのは、覚えておくだけでよい'],
  [/寺|仏|経|僧|神|祭|祈|社/, 1, '神仏の名が混じっておる。粗末にはされておらぬ、ということじゃ'],
  [/子|童|娘|母|父|妻|兄|婆|媼|爺/, 1, '人の家の言葉じゃ。答えは、おぬしのそばの者が持っておる'],
  [/牛|馬|犬|猫|鳥|烏|鷺|虫/, 0, '獣の話か。獣は先を案じぬ。それを見ならえ、と'],
  [/門|道|辻|橋|車|大路|旅|越え/, 1, '道の言葉じゃ。塞がってはおらぬ。行けば通れる'],
  [/暑|寒|風|雪|霜|曇|晴|涼|日が/, 0, '空の具合は、待てば変わる。今日の答えが、明日の答えとは限らぬ'],
  [/殿|官|役|宮|帝|大臣|位|納言|文書|帳/, 0, 'お上の話じゃな。手の届かぬことは、手の届かぬままにしておけ、と'],
  [/直|作|織|打つ|塗|染|掘|普請|仕事|働/, 1, '手を動かす者の言葉じゃ。黙って続けておれば、形になる'],
];
const DUNNO = [
  [0, 'さて。……すぐには解けぬ言葉じゃ。いつか、ああこれのことかと思う時が来る'],
  [1, '何でもない言葉ほど、よう当たる。軽う出た言葉には、裏が無いからの'],
  [0, '半分しか聞こえておらぬのかもしれんの。残りの半分は、おぬしが足すのじゃ'],
];
const END = {
  1: ['探し物は、もう近くにある。足もとから見てみい', '待ち人は来る。おぬしが思うより、遅いがの', '居てよい。都のほうが、おぬしに慣れてきたわ'],
  0: ['探し物は、探すのをやめた時に出てくる', '来るとも来ぬとも言うておらん。まず、おぬしが行ってみい', '居てよいかは、占いに問うことではないの'],
  '-1': ['今日は探すな。日を改めれば、また違う言葉が来る', '来られぬわけがあるのじゃろう。責めてやるな', '居てよい。ただ、夜の辻には気をつけい'],
};
export const read = (w) => READ.find((r) => r[0].test(w))?.slice(1) || DUNNO[w.length % 3];
quest.made('@yuuraWord', () => `『${S.word}』とな。……ふむ`);
quest.made('@yuuraRead', () => read(S.word || '')[1]);
quest.made('@yuuraEnd', () => {
  const t = END[read(S.word || '')[0]][S.q || 0];
  S.word = S.q = null;
  save();
  return t;
});
quest.word('yuura:heard', () => !!S.word);
quest.word('yuura:asked', () => S.q != null && !S.word);
const ask = (i) => () => {
  S.q = i;
  S.word = null;
  save();
  if (quest.get('yuura') < 1) quest.set('yuura=1');
};
const asks = ASK.map((t, i) => [t, ask(i)]);

// ── 雨の御卜 ──
quest.word('ama:out', () => {
  const n = clock.now();
  return !!S.ama && (n.day > S.ama.day || (n.day === S.ama.day && n.weather === 'rain')); // 降らぬ日は、暮れきるまで分からない
});
quest.word('ama:hit', () => !!S.ama && clock.rained(S.ama.day) === !!S.ama.say);
quest.made('@amaAsk', () =>
  clock.now().drought >= 1
    ? '日照りが続いて、雨はいつかと上から急かされておる。……手が足りん。鉄の童、火を持てるか。その指なら、焼けても困るまい'
    : '明日は神事だ。幣を濡らすわけにはいかん。降るか降らぬか、甲に問う。……手が足りん。鉄の童、火を持てるか。その指なら、焼けても困るまい',
);
// 甲の言うたこと（sign）に従ったか、逆らったかでも、言葉が変わる
const fell = () => (clock.rained(S.ama.day) ? '降ったな。' : '降らなんだな。'),
  heeded = () => !!S.ama.say === !!S.ama.sign;
quest.made('@amaHit', () => fell() + (heeded() ? '甲の言うたとおり、おまえの読んだとおりだ' : '……甲は逆を言うておった。おまえ、甲でなく空を読んだな'));
quest.made('@amaHit2', () =>
  heeded() ? '甲は嘘をつかん。つくのは、読む者だ。……欲が混じると、枝が見たい向きに見える。おまえには、それが無かった' : '甲は嘘をつかん、と言うてきたのだがな。……上には、甲が当てたと申しておく',
);
quest.made('@amaMiss', () => fell() + (heeded() ? '……甲のほうが違えた。時には、こういうこともある' : '……甲は、そう言うておったのだがな'));

const DIALOGS = [
  {
    id: 'yuura-teach', hid: 'tsuji_ouna', title: '辻の媼', start: 's', if: 'q:yuura<1', tier: 1,
    nodes: {
      s: { t: '問いたいことのある顔じゃな。……鉄でも、顔に出るものよ', c: [['何をしているの？', 'a'], ['また今度', '$end']] },
      a: { t: '夕占じゃ。日暮れの辻に黙って立つ。初めに耳へ入った言葉が、答えになる', c: [['だれの言葉？', 'b'], ['やってみる', 'q']] },
      b: { t: 'だれでもよい。通りすがりの、何も知らぬ者の言葉がよい。知らぬから、嘘が混じらん', c: [['やってみる', 'q'], ['また今度', '$end']] },
      q: { t: '櫛の歯を三度鳴らして、こう唱える。「ふなどさへ、夕占の神に物問はば、道行く人よ、占まさにせよ」。……さて、何を問う', c: asks },
    },
  },
  {
    id: 'yuura-wait', hid: 'tsuji_ouna', title: '辻の媼', start: 's', if: 'q:yuura>=1&yuura:asked',
    nodes: { s: { t: ['日が傾いたら、この辻の真ん中に立つのじゃ。口をきいてはならぬ。動いてもならぬ', '最初の言葉だけを持っておいで。二つ目からは、ただの世間話じゃ'], c: [['問いを変える', 'q'], ['わかった', '$end']] }, q: { t: '何を問う', c: asks } },
  },
  {
    id: 'yuura-read', hid: 'tsuji_ouna', title: '辻の媼', start: 's', if: 'q:yuura=2&yuura:heard',
    nodes: {
      s: { t: '聞こえたかえ。……言うてみい', c: [['聞こえた言葉を言う', 'w']] },
      w: { t: '@yuuraWord', c: [['……', 'r']] },
      r: { t: '@yuuraRead', c: [['つまり？', 'e']] },
      e: { t: '@yuuraEnd', c: [['かたじけない', 'g']] },
      g: { t: '夕占に使うた櫛じゃ。やろう。……言葉を聞きたいときに、また辻へ立つがよい', give: '黄楊の櫛', set: 'yuura=9', end: true },
    },
  },
  {
    id: 'yuura-read2', hid: 'tsuji_ouna', title: '辻の媼', start: 's', if: 'q:yuura>=9&yuura:heard',
    nodes: { s: { t: '@yuuraWord', c: [['……', 'r']] }, r: { t: '@yuuraRead', c: [['つまり？', 'e']] }, e: { t: '@yuuraEnd', end: true } },
  },
  {
    id: 'yuura-again', hid: 'tsuji_ouna', title: '辻の媼', start: 's', if: 'q:yuura>=9&!yuura:heard&!yuura:asked',
    nodes: { s: { t: ['また問いに来たか。櫛は持っておるの', '夕占は、日に一つがよい。……まあ、わしは数えておらんがの'], c: [['問いを立てる', 'q'], ['また今度', '$end']] }, q: { t: '何を問う', c: asks } },
  },
  {
    id: 'am-start', char: 'urabe', title: '卜部兼道', start: 's', if: 'q:amagoi_mi<1&done>=4', tier: 4,
    nodes: {
      s: { t: '@amaAsk', c: [['どう占うの？', 'a'], ['また今度', '$end']] },
      a: { t: '甲の裏に、町を彫ってある。下、上、左、右と火を当てる。唱えは、ト、ホ、カミ、エミ。終わりに水を垂らして、タメだ', c: [['どう読むの？', 'b']] },
      b: { t: '水で、ひびの枝が浮く。枝が下へ垂れておれば、降る。上へ反っておれば、降らぬ。……わが家の読みだ。よその家では違う', c: [['火を持つ', 'ok'], ['また今度', '$end']] },
      ok: { t: '枝がそろわぬ時もある。その時は、多いほうを取れ。……唱えは、われがやる', set: 'amagoi_mi=1', c: [['火を当てる', () => burn()]] },
    },
  },
  {
    id: 'am-burn', char: 'urabe', title: '卜部兼道', start: 's', if: 'q:amagoi_mi=1',
    nodes: { s: { t: '甲は、まだ置いてある。枝が下へ垂れれば降る、上へ反れば降らぬ、だ', c: [['火を当てる', () => burn()], ['また今度', '$end']] } },
  },
  {
    id: 'am-wait', char: 'urabe', title: '卜部兼道', start: 's', if: 'q:amagoi_mi=2&!ama:out',
    nodes: { s: { t: ['答えは空が出す。暮れきるまでは、分からん', '一晩寝て待て。甲を何度見ても、ひびは変わらん'], end: true } },
  },
  {
    id: 'am-hit', char: 'urabe', title: '卜部兼道', start: 's', if: 'q:amagoi_mi=2&ama:out&ama:hit',
    nodes: { s: { t: '@amaHit', c: [['亀の甲は嘘をつかない？', 'a']] }, a: { t: '@amaHit2', c: [['かたじけない', 'g']] }, g: { t: '雨を占うた亀の甲だ。縁起物に持って行け', give: '卜の亀甲', set: 'amagoi_mi=9', end: true } },
  },
  {
    id: 'am-miss', char: 'urabe', title: '卜部兼道', start: 's', if: 'q:amagoi_mi=2&ama:out&!ama:hit',
    nodes: { s: { t: '@amaMiss', c: [['申し訳ない', 'a']] }, a: { t: '謝るな。占いは、結果より読み方よ。われも若いころは、よう外した。外した甲ほど、長う手もとに置いて見返したものだ', c: [['かたじけない', 'g']] }, g: { t: 'その甲だ。持って行け。……次は、われより先に枝を読め', give: '卜の亀甲', set: 'amagoi_mi=9', end: true } },
  },
];
export const load = (L) => L.dialogs.push(...DIALOGS);
// 頼みごとの一覧（questlist.js）用
export function hint(id) {
  if (id === 'yuura' && quest.get(id) === 1 && S.q != null && !S.word) return { text: '日暮れの辻に立つ', x: TSUJI.x, z: TSUJI.z };
  return null;
}

// ── 画面 ──
const ui = document.createElement('div');
ui.innerHTML = `<style>
#tsujiBtn{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(248px + env(safe-area-inset-bottom));min-height:48px;padding:0 22px;background:#5b4a7a;border-radius:24px;font-size:18px;white-space:nowrap;box-shadow:0 2px 12px rgba(0,0,0,.35)}
#tsujiDim{position:fixed;inset:0;z-index:4;pointer-events:none;display:grid;place-content:center;padding:0 24px;opacity:0;transition:opacity 1.4s;background:radial-gradient(ellipse at center,rgba(12,8,20,.18) 20%,rgba(12,8,20,.86) 85%)}
#tsujiDim p{max-width:22em;font-size:26px;line-height:1.8;text-align:center;text-wrap:balance;text-shadow:0 1px 12px #000,0 0 3px #000;opacity:0;transition:opacity .7s}
#kameBox{position:fixed;inset:0;z-index:8;display:grid;place-content:center;justify-items:center;gap:14px;background:rgba(14,8,5,.94);padding:12px}
#kameBox canvas{width:min(420px,calc(100vw - 32px),calc(100dvh - 170px));aspect-ratio:1;touch-action:none;cursor:pointer}
#kameBox div{display:flex;gap:10px;min-height:54px}#kameBox button{min-height:54px;padding:0 26px;font-size:19px;background:#6b3a22;border-radius:27px;touch-action:none;user-select:none;-webkit-user-select:none}
#tsujiBtn[hidden],#tsujiDim[hidden],#kameBox[hidden],#kameBox button[hidden]{display:none}
@media (max-width:600px){#tsujiBtn{left:calc(50% - 65px);padding:0 16px;font-size:16px}#tsujiDim p{font-size:22px}}
</style><button id="tsujiBtn" hidden>辻に立つ</button><div id="tsujiDim" hidden role="status"><p></p></div>
<section id="kameBox" hidden aria-label="亀の甲"><canvas width="840" height="840" aria-label="火を当てる亀の甲"></canvas><div><button>火を当てる</button><button hidden>降る</button><button hidden>降らぬ</button></div></section>`;
document.body.append(ui);
const $ = (q) => ui.querySelector(q),
  btn = $('#tsujiBtn'),
  dim = $('#tsujiDim'),
  line = $('#tsujiDim p'),
  box = $('#kameBox'),
  cv = $('#kameBox canvas'),
  [fireBtn, wetBtn, dryBtn] = box.querySelectorAll('button');

// ── 辻に立つ ──
let T = null; // 立っている間 { x, z, t, n }
btn.onclick = () => stand();
const ready = (eye) => {
  const h = clock.now().hour;
  return eye.walk && !eye.room && S.q != null && !S.word && !talk.isOpen() && h >= TSUJI.hours[0] && h < TSUJI.hours[1] && hypot(eye.x - TSUJI.x, eye.z - TSUJI.z) < TSUJI.r;
};
let eyeNow = null;
function stand() {
  if (T || !eyeNow || !ready(eyeNow)) return;
  T = { x: eyeNow.x, z: eyeNow.z, t: 0, n: voices.said(), word: null };
  btn.hidden = true;
  talk.pause(true);
  line.style.opacity = 0;
  dim.hidden = false;
  requestAnimationFrame(() => (dim.style.opacity = 1));
  bus.emit('sfx', { k: 'kushi' });
}
function up() {
  T = null;
  talk.pause(false);
  dim.style.opacity = 0;
  setTimeout(() => T || (dim.hidden = true), 1500);
}
// 毎フレーム（main.js）
export function tick(dt, eye) {
  eyeNow = eye;
  btn.hidden = !!T || !ready(eye);
  if (!T) return;
  T.t += dt;
  if (hypot(eye.x - T.x, eye.z - T.z) > 1 || !eye.walk) {
    if (!T.word) say('動いてしまった。言葉が逃げた');
    return up();
  }
  if (!T.word) {
    if (T.t < WAIT[0]) return void (T.n = voices.said()); // 唱えている間の声は数えない
    const w = voices.after(T.n) || (T.t > WAIT[1] && voices.overhear(eye));
    if (!w) return;
    T.word = S.word = w;
    T.end = T.t + 5;
    save();
    line.textContent = `「${w}」`;
    line.style.opacity = 1;
    if (quest.get('yuura') < 2) quest.set('yuura=2');
  } else if (T.t > T.end) up();
}

// ── 亀の甲を焼く ──
const G = cv.getContext('2d'),
  SPOT = [[420, 610, 'ト'], [420, 230, 'ホ'], [245, 420, 'カミ'], [595, 420, 'エミ'], [420, 420, 'タメ']];
let K = null; // { step, heat, on, br, last }
function burn() {
  const day = clock.now().day + 1,
    truth = clock.rained(day),
    sign = hash(day, 3.7) < 0.82 ? truth : !truth, // 甲は、だいたい当たる
    odd = hash(day, 9.1) < 0.55 ? floor(hash(day, 5.3) * 3) : -1; // 3本のうち1本だけ、向きの違う枝が混じる日がある
  K = { day, step: 0, heat: 0, on: false, wet: 0, shake: 0, last: performance.now(), br: [0, 1, 2].map((i) => (sign !== (i === odd) ? 1 : -1)) };
  fireBtn.hidden = false;
  fireBtn.textContent = '火を当てる';
  wetBtn.hidden = dryBtn.hidden = true;
  box.hidden = false;
  fireBtn.focus();
  bus.emit('talk.start', { id: null, pos: null }); // 焼いている間は、時が止まる
  requestAnimationFrame(draw);
}
const hold = (v) => (e) => {
  e.preventDefault();
  if (K) K.on = v;
};
for (const el of [cv, fireBtn]) {
  el.addEventListener('pointerdown', hold(true));
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(n, hold(false));
}
fireBtn.addEventListener('keydown', (e) => (e.code === 'Space' || e.code === 'Enter') && hold(true)(e));
addEventListener('keyup', (e) => K && (e.code === 'Space' || e.code === 'Enter') && (K.on = false));
addEventListener('keydown', (e) => {
  if (!K) return;
  if (e.code === 'Escape') shut();
  e.stopImmediatePropagation();
}, true);
function shut() {
  K = null;
  box.hidden = true;
  bus.emit('talk.end', {});
}
const answer = (v) => () => {
  S.ama = { day: K.day, say: v, sign: K.br.reduce((a, b) => a + b, 0) > 0 };
  save();
  shut();
  quest.set('amagoi_mi=2');
  say(v ? '「降る」と答えた。明日の空が答えを出す' : '「降らぬ」と答えた。明日の空が答えを出す');
};
wetBtn.onclick = answer(1);
dryBtn.onclick = answer(0);
// でこぼこの線。k＝どこまで伸びたか（0〜1）
function crack(x0, y0, x1, y1, k, w, seed, c) {
  const n = 14,
    L = hypot(x1 - x0, y1 - y0),
    nx = -(y1 - y0) / L,
    ny = (x1 - x0) / L;
  G.beginPath();
  G.moveTo(x0, y0);
  for (let i = 1; i <= n * k; i++) {
    const t = i / n,
      j = (hash(i, seed) - 0.5) * L * 0.07;
    G.lineTo(x0 + (x1 - x0) * t + nx * j, y0 + (y1 - y0) * t + ny * j);
  }
  G.lineWidth = w;
  G.strokeStyle = c;
  G.stroke();
}
function shell() {
  const g = G.createRadialGradient(360, 320, 40, 420, 420, 420);
  g.addColorStop(0, '#d9b878');
  g.addColorStop(0.65, '#b88a4c');
  g.addColorStop(1, '#7a5229');
  G.fillStyle = g;
  G.beginPath();
  G.moveTo(420, 40);
  G.bezierCurveTo(640, 40, 770, 210, 765, 410);
  G.bezierCurveTo(760, 640, 610, 800, 420, 800);
  G.bezierCurveTo(230, 800, 80, 640, 75, 410);
  G.bezierCurveTo(70, 210, 200, 40, 420, 40);
  G.fill();
  G.save();
  G.clip();
  // 甲の継ぎ目と、年を重ねた筋
  for (const y of [190, 330, 510, 660]) crack(60, y + 14, 780, y - 6, 1, 5, y, 'rgba(84,50,20,.55)');
  crack(420, 40, 420, 190, 1, 5, 2, 'rgba(84,50,20,.55)');
  crack(420, 660, 420, 800, 1, 5, 3, 'rgba(84,50,20,.55)');
  for (let i = 0; i < 90; i++) {
    G.fillStyle = `rgba(${hash(i, 1) < 0.5 ? '92,56,24' : '240,214,160'},${0.05 + hash(i, 2) * 0.08})`;
    G.beginPath();
    G.ellipse(80 + hash(i, 3) * 680, 50 + hash(i, 4) * 740, 8 + hash(i, 5) * 34, 3 + hash(i, 6) * 9, hash(i, 7) * 3, 0, 7);
    G.fill();
  }
  // 彫った町
  G.fillStyle = 'rgba(70,40,16,.42)';
  G.fillRect(190, 175, 460, 490);
  G.fillStyle = 'rgba(214,176,112,.92)';
  G.fillRect(200, 187, 446, 474);
  for (const [a, b, c, d] of [[420, 230, 420, 610], [245, 420, 595, 420]]) {
    G.beginPath();
    G.moveTo(a, b);
    G.lineTo(c, d);
    G.lineWidth = 12;
    G.strokeStyle = 'rgba(96,60,26,.38)';
    G.stroke();
  }
  G.restore();
}
function draw(now) {
  if (!K) return;
  const dt = min(0.05, (now - K.last) / 1000);
  K.last = now;
  if (K.step < 5) {
    if (K.on) K.heat += dt / (K.step < 4 ? 1.25 : 0.7);
    else if (K.step < 4) K.heat = max(0, K.heat - dt * 0.35);
    if (K.on && now - (K.tickAt || 0) > 260) (K.tickAt = now), bus.emit('sfx', { k: K.step < 4 ? 'jiri' : 'juu' });
    if (K.heat >= 1) {
      if (K.step < 4) bus.emit('sfx', { k: 'hibi' }), (K.shake = 1);
      K.step++;
      K.heat = 0;
      K.on = false; // 1か所ずつ、押し直す
      if (K.step === 4) fireBtn.textContent = '水を垂らす';
      if (K.step === 5) fireBtn.hidden = true;
    }
  } else if (K.wet < 1) {
    K.wet = min(1, K.wet + dt / 1.8);
    if (K.wet === 1) {
      wetBtn.hidden = dryBtn.hidden = false;
      wetBtn.focus();
    }
  }
  K.shake *= 0.86;
  G.setTransform(1, 0, 0, 1, sin(now / 9) * 7 * K.shake, cos(now / 7) * 5 * K.shake);
  G.clearRect(-20, -20, 880, 880);
  shell();
  G.lineCap = G.lineJoin = 'round';
  // 焦げ
  SPOT.slice(0, 4).forEach(([x, y], i) => {
    const h = i < K.step ? 1 : i === K.step ? K.heat : 0;
    if (!h) return;
    const g = G.createRadialGradient(x, y, 2, x, y, 58);
    g.addColorStop(0, `rgba(30,12,4,${0.9 * h})`);
    g.addColorStop(0.5, `rgba(74,34,10,${0.55 * h})`);
    g.addColorStop(1, 'rgba(90,48,16,0)');
    G.fillStyle = g;
    G.fillRect(x - 60, y - 60, 120, 120);
  });
  // ひび：真ん中から、火を当てた所へ走る。水で濃くなる
  const ink = `rgba(24,10,4,${0.62 + 0.38 * K.wet})`;
  SPOT.slice(0, 4).forEach(([x, y], i) => i < K.step && crack(420, 420, x, y, 1, 5 + 3 * K.wet, i + 11, ink));
  // 枝。下へ垂れる＝雨、上へ反る＝晴れ
  if (K.wet > 0) {
    const w = G.createRadialGradient(420, 420, 10, 420, 420, 260);
    w.addColorStop(0, `rgba(70,96,110,${0.3 * K.wet})`);
    w.addColorStop(1, 'rgba(70,96,110,0)');
    G.fillStyle = w;
    G.fillRect(200, 187, 446, 474);
    [[320, -1], [505, 1], [560, 1]].forEach(([x, s], i) => {
      const L = 118 - i * 14 + (i === 0 ? 14 : 0);
      crack(x, 420, x + s * L * 0.5, 420 + K.br[i] * L, max(0, min(1, K.wet * 2 - i * 0.4)), 6, i + 31, ink);
    });
  }
  // 火と水
  if (K.step < 5) {
    const [x, y] = SPOT[K.step],
      f = 0.8 + 0.2 * sin(now / 70),
      r = K.step < 4 ? 26 + 30 * (K.on ? f : 0.25 + 0.15 * sin(now / 300)) : 30 + 6 * sin(now / 300),
      g = G.createRadialGradient(x, y, 0, x, y, r * 1.6),
      a = K.on ? 1 : 0.55;
    if (K.step < 4) {
      g.addColorStop(0, `rgba(255,236,170,${a})`);
      g.addColorStop(0.35, `rgba(255,140,40,${0.8 * a})`);
    } else {
      g.addColorStop(0, `rgba(210,238,250,${a})`);
      g.addColorStop(0.35, `rgba(120,180,210,${0.7 * a})`);
    }
    g.addColorStop(1, 'rgba(255,90,20,0)');
    G.fillStyle = g;
    G.fillRect(x - 100, y - 100, 200, 200);
  }
  // 唱え
  G.fillStyle = 'rgba(58,24,10,.9)';
  G.font = "700 46px 'Shippori Mincho','Hiragino Mincho ProN','Yu Mincho',serif";
  G.textAlign = 'center';
  SPOT.forEach(([x, y, t], i) => {
    if (i < K.step) G.fillText(t, i === 2 ? 150 : i === 3 ? 696 : i === 4 ? 345 : 480, i === 0 ? 735 : i === 1 ? 140 : i === 4 ? 610 : 436);
  });
  requestAnimationFrame(draw);
}
export const info = () => ({ ...S, standing: !!T, kame: K && { step: K.step, wet: K.wet, br: K.br, day: K.day } });
