import { imported, hasSnapshot, canInherit, switchSlot, saves } from '../core/save.js';
import { en, choose } from '../core/eigo.js';
import * as gekiga from '../presentation/gekiga.js';
import * as tehodoki from './tehodoki.js';
import * as meguri from '../story/meguri.js';
import * as talk from '../story/talk.js';
import * as controls from '../player/controls.js';
import * as hoshi from '../environment/hoshi.js';
import * as rokuga from './rokuga.js';
/* ☰ の窓：画質・劇画の見た目・見どころめぐり・練習（今の版の ☰ の品書きのうち、こちらに無かった物） */
const KEY = 'heian2-gashitsu';
// max＝画素の細かさの上限、min＝重い時に下げる下限、map＝影の絵の大きさ
export const QUALITY = {
  low: { ja: '軽量', max: 1, min: 0.7, map: 1024 },
  mid: { ja: '標準', max: matchMedia('(pointer:coarse)').matches ? 1.6 : 2, min: 0.8, map: matchMedia('(pointer:coarse)').matches ? 1536 : 2048 },
  high: { ja: '高画質', max: 3, min: 1, map: 2048 },
};
let q = QUALITY[saves.getItem(KEY)] ? saves.getItem(KEY) : 'mid',
  apply = () => {};
export const quality = () => QUALITY[q];
export const onQuality = (f) => (apply = f);
export function setQuality(k) {
  q = k;
  saves.setItem(KEY, k);
  apply(QUALITY[k]);
  draw();
}
document.head.insertAdjacentHTML(
  'beforeend',
  `<style>#menuBtn{position:fixed;top:calc(14px + env(safe-area-inset-top));right:calc(306px + env(safe-area-inset-right));width:48px;padding:0;background:var(--pane);font-size:22px}
#menu{position:fixed;right:calc(14px + env(safe-area-inset-right));top:calc(72px + env(safe-area-inset-top));width:min(360px,calc(100% - 28px));max-height:calc(100vh - 100px);overflow:auto;padding:16px;background:rgba(30,18,14,.94);border-radius:10px;z-index:7;display:grid;gap:8px}#menu[hidden]{display:none}
#menu h3{font-size:16px;font-weight:500;color:#e8b48c;margin-top:6px}#menu .row{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:6px}#menu button{min-height:48px;padding:0 8px;background:rgba(255,255,255,.1);border-radius:8px;font-size:17px;white-space:nowrap}#menu button[aria-pressed=true]{background:var(--red)}
#omoi{position:fixed;left:50%;transform:translateX(-50%);top:calc(130px + env(safe-area-inset-top));width:min(420px,calc(100% - 28px));padding:14px 16px;background:rgba(250,244,232,.96);color:#2b1d14;border-radius:8px;z-index:6;font-size:17px;line-height:1.6}#omoi button{margin:10px 8px 0 0;min-height:46px;padding:0 18px;background:#7a5634;font-size:17px}
@media (max-width:520px){#menuBtn{top:calc(70px + env(safe-area-inset-top));right:calc(84px + env(safe-area-inset-right))}#menu{top:calc(128px + env(safe-area-inset-top));max-height:calc(100vh - 150px)}}</style>`,
);
const btn = Object.assign(document.createElement('button'), { id: 'menuBtn', textContent: '☰', hidden: true }),
  box = Object.assign(document.createElement('section'), { id: 'menu', hidden: true });
btn.setAttribute('aria-label', 'メニュー');
btn.setAttribute('aria-controls', box.id);
btn.setAttribute('aria-expanded', 'false');
box.setAttribute('aria-label', 'メニュー');
document.body.append(btn, box);
const el = (t, x) => Object.assign(document.createElement(t), { textContent: x });
function row(list) {
  const r = el('div', '');
  r.className = 'row';
  for (const [t, on, f, lang] of list) {
    const b = el('button', t);
    if (on != null) b.setAttribute('aria-pressed', !!on);
    if (lang) b.lang = lang;
    b.onclick = f;
    r.append(b);
  }
  return r;
}
function draw() {
  if (box.hidden) return;
  const G = gekiga.OPT,
    set = (o) => () => (gekiga.set(o), draw());
  const language = en ? 'Language' : '表示言語';
  const languages = row([
    ['日本語', !en, () => en && choose('ja'), 'ja'],
    ['English', en, () => !en && choose('en'), 'en'],
  ]);
  languages.setAttribute('role', 'group');
  languages.setAttribute('aria-labelledby', 'menu-language');
  box.replaceChildren(
    Object.assign(el('h3', language), { id: 'menu-language' }),
    languages,
    ...(imported || canInherit() ? [
      el('h3', imported ? 'プレイ記録（旧版から引き継ぎ）' : 'プレイ記録'),
      ...(!imported && !hasSnapshot() ? [el('p', '初回に旧版の記録をコピーします。以後は別々に保存します。')] : []),
      row([[imported ? 'いつものNext版へ' : hasSnapshot() ? '引き継いだ記録を開く' : '旧版の続きで遊ぶ', null, switchSlot]]),
    ] : []),
    el('h3', '画質'),
    row(Object.entries(QUALITY).map(([k, v]) => [v.ja, k === q, () => setQuality(k)])),
    el('h3', '見た目'),
    row([['ふつう', !G.on, set({ on: false })], ['劇画', G.on, set({ on: true })]]),
    ...(G.on ? [row(gekiga.LINES.map(([t], i) => ['線 ' + t, G.line === i + 1, set({ line: i + 1 })])), row(gekiga.TONES.map((t, i) => [t, G.tone === i, set({ tone: i })]))] : []),
    el('h3', '夜空'),
    row([['星だけ', !hoshi.seiza(), () => (hoshi.setSeiza(false), draw())], ['星座も出す', hoshi.seiza(), () => (hoshi.setSeiza(true), draw())]]),
    el('h3', '町の声'),
    row(Object.entries(talk.VOICES).map(([k, v]) => [v.ja, k === talk.voice().k, () => (talk.setVoice(k), draw())])),
    el('h3', '見回す向き'),
    row([['ふつう', !controls.LOOK.inv, () => (controls.setLook(false), draw())], ['逆', controls.LOOK.inv, () => (controls.setLook(true), draw())]]),
    ...(rokuga.can() ? [el('h3', '動画'), row([rokuga.on() ? ['録画を止める', true, () => (rokuga.stop(), open(false))] : ['録画する', null, () => (rokuga.start(), open(false))]])] : []),
    el('h3', '案内'),
    row([['見どころめぐり', null, () => (open(false), meguri.start())], ['練習', null, () => (open(false), tehodoki.start())]]),
  );
}
export function open(v = box.hidden) {
  box.hidden = !v;
  btn.setAttribute('aria-expanded', String(v));
  draw();
}
btn.onclick = () => open();
addEventListener('keydown', (e) => e.code === 'Escape' && !box.hidden && open(false));
addEventListener('pointerdown', (e) => !box.hidden && !e.target.closest('#menu,#menuBtn') && open(false), true);
export const ready = () => (btn.hidden = false);
// 重い時に一度だけ聞く（今の版の heianQualityTip）
let bad = 0;
export function watch(fps, dt) {
  if (q !== 'mid' || saves.getItem(KEY) || saves.getItem(KEY + '-tip')) return;
  bad = fps < 20 ? bad + dt : Math.max(0, bad - dt);
  if (bad < 12 || document.body.matches('.playing,.riding,.hajimari,.meguri') || tehodoki.on()) return;
  saves.setItem(KEY + '-tip', '1');
  const d = el('div', '動きが重いようです。画質を「軽量」にすると軽くなります（☰ の「画質」でいつでも戻せます）');
  d.id = 'omoi';
  d.setAttribute('role', 'status');
  const p = el('div', ''),
    b = (t, f) => {
      const x = el('button', t);
      x.onclick = () => (f?.(), d.remove());
      p.append(x);
    };
  b('軽量にする', () => setQuality('low'));
  b('このまま');
  d.append(p);
  document.body.append(d);
}
export const info = () => ({ q, gekiga: { ...gekiga.OPT }, bad });
