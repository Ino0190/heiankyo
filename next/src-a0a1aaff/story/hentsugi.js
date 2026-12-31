import { saves } from '../core/save.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
/* 偏つぎ：雨の日に、市の売り子や客とする漢字の遊び。旁（つくり）に合わせて、字になる偏（へん）を4つから選ぶ。5問で、3つ当たると、1日に1度だけ菓子をもらう。
   問いと言葉は今の版の HEIAN_HENTSUGI_Q のまま。[旁, 偏, 字, 読み, 意味, ほかの偏] */
const Q = [
  ['寺', '言', '詩', 'し', '漢詩・うた', '馬鳥魚'],
  ['青', '忄', '情', 'じやう', 'なさけ・心の動き', '馬鳥門'],
  ['可', '氵', '河', 'かは', '大きな川', '鳥門馬'],
  ['工', '氵', '江', 'え', '入り江・大きな川', '鳥門馬'],
  ['反', '飠', '飯', 'めし', 'たいた米・めし', '鳥門馬'],
  ['白', '氵', '泊', 'とまる', '舟をとめて宿る', '鳥門馬'],
  ['古', '木', '枯', 'かる', '草木がかれる', '門馬金'],
  ['寸', '木', '村', 'むら', 'さと・むら', '鳥門馬'],
  ['方', '言', '訪', 'おとづる', 'たずねる・おとなう', '門馬耳'],
  ['同', '金', '銅', 'あかがね', 'あかがね（金属）', '鳥門馬'],
  ['生', '女', '姓', 'かばね', 'うぢ・名字', '鳥門馬'],
  ['皮', '氵', '波', 'なみ', 'みずのなみ', '鳥門馬'],
  ['分', '米', '粉', 'こ', 'こな', '門馬耳'],
  ['占', '魚', '鮎', 'あゆ', '川にすむ魚・あゆ', '鳥門馬'],
  ['者', '犭', '猪', 'ゐのしし', 'いのしし', '鳥門馬'],
  ['由', '氵', '油', 'あぶら', 'あぶら', '鳥門馬'],
  ['兆', '木', '桃', 'もも', 'ももの木・もも', '門耳鳥'],
  ['周', '言', '調', 'しらぶ', 'ととのえる・調の貢ぎ物', '門馬耳'],
  ['里', '魚', '鯉', 'こひ', 'こい（川魚）', '鳥門馬'],
  ['成', '土', '城', 'き・しろ', 'しろ・とりで', '鳥門馬'],
];
const KAN = ['ひとつも', '一', '二', '三', '四', '五'],
  KEY = 'heian2-hentsugi';
const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const el = (t, c, x, ...kids) => {
  const e = document.createElement(t);
  if (c) e.className = c;
  if (x != null) e.textContent = x;
  e.append(...kids);
  return e;
};
document.head.append(
  el('style', '', `#henBox{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(14px + env(safe-area-inset-bottom));width:min(440px,calc(100% - 16px));box-sizing:border-box;padding:16px;background:#f3ead4;color:#2a1a12;border-radius:12px;z-index:6;display:grid;gap:12px;justify-items:center;box-shadow:0 4px 24px rgba(0,0,0,.4)}
#henBox[hidden]{display:none}#henBox p{margin:0;font-size:16px;line-height:1.6;text-align:center}
#henBox .no{justify-self:stretch;display:flex;justify-content:space-between;align-items:center;font-size:15px}#henBox .no button{background:none;color:#6b4a34;min-height:44px;padding:0 6px}
#henBox .ji{display:flex;width:132px;height:132px;background:#fffaf0;border:1px solid #b89a6a;border-radius:6px;font-family:"Hiragino Mincho ProN","Yu Mincho",serif;overflow:hidden}
#henBox .ji span{flex:1;display:grid;place-content:center;font-size:64px;line-height:1}#henBox .ji span:first-child{border-right:1px dashed #c9ad7e}#henBox .ji.go span{font-size:104px;border:0}
#henBox .op{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;justify-self:stretch}#henBox .op button{min-height:72px;font-size:38px;font-family:"Hiragino Mincho ProN","Yu Mincho",serif;background:#fffaf0;color:#2a1a12;border:1px solid #b89a6a;border-radius:8px}
#henBox .op .ok{background:#5b7a3a;color:#fff}#henBox .op .ng{background:#a34a34;color:#fff}#henBox .op button:disabled{opacity:1}
#henBox .end{display:flex;gap:8px;justify-self:stretch}#henBox .end button{flex:1;min-height:50px;font-size:17px}#henBox .main{background:#c4432a;color:#fff;border-radius:25px}#henBox .sub{background:#d9c8a4;color:#2a1a12;border-radius:25px}`),
);
const box = el('section');
box.id = 'henBox';
box.hidden = true;
box.setAttribute('role', 'dialog');
box.setAttribute('aria-label', '偏つぎ');
document.body.append(box);
let H = null; // 遊んでいる間 { set, i, picked, score, who, gift }
const btn = (c, x, f) => Object.assign(el('button', c, x), { type: 'button', onclick: f });
const deal = () => shuffle([...Q]).slice(0, 5).map((q) => ({ q, op: shuffle([q[1], ...q[5]]) }));
function open(p) {
  talk.close();
  H = { set: deal(), i: 0, picked: null, score: 0, p };
  document.body.classList.add('playing');
  draw();
}
function shut() {
  H = null;
  box.hidden = true;
  document.body.classList.remove('playing');
}
function choose(c) {
  if (H.picked || !c) return;
  H.picked = c;
  const ok = c === H.set[H.i].q[1];
  if (ok) H.score++;
  bus.emit('sfx', { k: ok ? 'hen.ok' : 'sugo.ishi' });
  draw();
}
function next() {
  H.picked = null;
  if (++H.i === 5) finish();
  draw();
}
function finish() {
  const n = H.score,
    day = clock.now().day;
  if (n >= 3 && +saves.getItem(KEY) !== day) {
    saves.setItem(KEY, day);
    quest.give('菓子');
    H.gift = true;
  }
  bus.emit('note', { t: n ? `雨宿りの人と偏つぎをした。五つのうち${KAN[n]}つ当たった。` : '雨宿りの人と偏つぎをした。五つとも当たらなかった。' });
}
function draw() {
  box.hidden = false;
  box.replaceChildren();
  if (H.i === 5) {
    const n = H.score;
    box.append(
      el('p', '', '五つのうち　' + (n ? KAN[n] + 'つ正解' : 'ひとつも当たらず')),
      el('p', '', n >= 4 ? '「見事なり。筆の道も遠からじ」' : n >= 2 ? '「なかなかの手なり。いま一度いかに」' : '「初手は皆このやうなもの。また来ませ」'),
      ...(H.gift ? [el('p', '', '褒美に菓子をひとつもらった')] : []),
      el('div', 'end', null, btn('sub', 'もう一度', () => ((H = { set: deal(), i: 0, picked: null, score: 0, p: H.p }), draw())), btn('main', 'おしまい', shut)),
    );
    return;
  }
  const { q, op } = H.set[H.i],
    done = H.picked,
    ok = done === q[1],
    ji = done ? el('div', 'ji go', null, el('span', '', q[2])) : el('div', 'ji', null, el('span', '', ''), el('span', '', q[0]));
  box.append(
    el('div', 'no', null, el('span', '', `${H.i + 1}／5`), btn('', 'やめる', shut)),
    Object.assign(ji, { lang: 'ja' }), // 漢字そのものを当てる遊びなので、英語の時も字は替えない
    Object.assign(el('div', 'op', null, ...op.map((c) => Object.assign(btn(done ? (c === q[1] ? 'ok' : c === done ? 'ng' : '') : '', c, () => choose(c)), { disabled: !!done }))), { lang: 'ja' }),
  );
  if (done) box.append(el('p', '', `${ok ? 'あたり。' : 'はずれ。'}${q[1]}＋${q[0]}　${q[2]}（${q[3]}）　${q[4]}`), el('div', 'end', null, btn('main', H.i === 4 ? '終わり' : '次へ', next)));
}
addEventListener(
  'keydown',
  (e) => {
    if (!H) return;
    const n = /^(?:Digit|Numpad)([1-4])$/.exec(e.code)?.[1];
    if (e.code === 'Escape') shut();
    else if (n && H.i < 5) choose(H.set[H.i].op[n - 1]);
    else if (e.code === 'Enter' && !e.repeat && document.activeElement?.tagName !== 'BUTTON' && H.picked) next();
    else return;
    e.preventDefault();
    e.stopPropagation();
  },
  true,
);
export function load() {
  talk.offer((p) => (clock.on('rain') === true && (p.who === '売り子' || p.who === '客') ? { label: '偏つぎをしよう', node: () => open(p) } : null));
}
export const info = () => H && { i: H.i, score: H.score, ans: H.set[H.i]?.q[1] };
