import { imported, canInherit, switchSlot, saves } from '../core/save.js';
import { min, lerp } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
/* 始まりの場面：初めて来た時に、なぜこの都を歩くのかを読む（今の版の heianOpeningStart と「そのころの都」の文のまま）
   そのあと初めて地上へ降りる時は、空の高みから自分のいる所へ、ゆっくり降りていく（heianReturnIntro）。その間に、日付と、右大臣が都を追われるまでの日数を出す
   文を読むのは一度だけ（heian2-hajimari）。もう遊んでいる人には出さない。?opening=1 で、もう一度見られる */
const KEY = 'heian2-hajimari',
  Q = new URLSearchParams(location.search),
  FORCE = Q.get('opening') === '1',
  TEST = Q.has('still') && !FORCE;
const TEXT = [
  ['受験の前に手を合わせた天神さま。', 'あの神様はもとは人だった。', '学問ひとつで大臣に上り、間もなくすべてを失う。'],
  ['昌泰三年（900年）の平安京。右大臣・菅原道真は、まだこの都にいる。', 'だが翌年の正月、彼は突然、都を追われる。'],
  ['なぜ、そうなったのか。', '翌年正月二十五日までの都を歩き、人に聞いて確かめよ。', '何があったのか、できるだけ多くの情報を集めよ。'],
];
const FLY = { sec: 5.6, up: 260, back: 320, ahead: 180, line: 6.5 };
const played = ['quest', 'notes', 'jisseki', 'yado', 'bag'].some(k => {
  const v = saves.getItem('heian2-' + k);
  return v && v !== '{}' && v !== '[]';
});
let first = !TEST && (FORCE || (!saves.getItem(KEY) && !played)),
  F = null, // 降りている間 { t, k }
  done = TEST,
  walked = false,
  hush = false;
const ui = document.createElement('div');
ui.innerHTML = `<style>
#hajimari{position:fixed;inset:0;z-index:10;display:grid;place-items:center;overflow:auto;padding:max(24px,env(safe-area-inset-top)) 22px max(24px,env(safe-area-inset-bottom));background:radial-gradient(ellipse at center,rgba(8,6,10,.8),rgba(8,6,10,.58) 70%,rgba(8,6,10,.45));color:#f4eee0;font-family:"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif;text-align:center;opacity:1;transition:opacity .9s}
#hajimari>div{max-width:860px;display:grid;gap:26px;justify-items:center}#hajimari section{display:grid;gap:6px;opacity:0;transition:opacity 1.2s;text-shadow:0 2px 10px #000}
#hajimari section.on{opacity:1}#hajimari p{font-size:clamp(16px,2.1vw,23px);line-height:1.8}#hajimari section:nth-of-type(3) p{font-size:clamp(18px,2.5vw,27px);color:#fff}
#hajimari button{font-family:system-ui,sans-serif;font-size:17px;min-height:48px;padding:0 28px;background:var(--red);border-radius:6px}#hajimari button.skip{position:absolute;top:calc(12px + env(safe-area-inset-top));right:14px;font-size:15px;min-height:44px;padding:0 16px;background:rgba(0,0,0,.45)}
#hajimari article{background:#f4eee0;color:#2b241c;border-radius:10px;padding:26px 28px;text-align:left;max-width:720px}#hajimari article h2{font-size:23px;margin-bottom:10px}#hajimari article p{font-size:17px;margin-top:10px}#hajimari article button{color:#fff;margin:20px 0 0 auto;display:block}
#hinichi{position:fixed;left:50%;top:14vh;transform:translateX(-50%);width:min(860px,92vw);text-align:center;pointer-events:none;color:#fff;text-shadow:0 2px 12px #000,0 0 3px #000;opacity:0;transition:opacity 1.1s;z-index:4;font-family:"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif;line-height:1.7}
#hinichi span,#hajimari p{text-wrap:balance}#hinichi span{word-break:keep-all;overflow-wrap:anywhere}#hinichi b{display:block;font-weight:500;font-size:clamp(21px,2.8vw,33px);letter-spacing:.08em}#hinichi span{display:block;font-size:clamp(17px,2.1vw,24px)}#hinichi i{display:block;font-style:normal;font-size:clamp(15px,1.6vw,18px);opacity:.9}
body.hajimari :is(header,footer,button.snd,#mapBtn,#menuBtn,#qBtn,#bubbles,#actMenu,#sugataBtn,#stick){visibility:hidden}
body.hinichi #bubbles,body.hinichi #talkBtn{opacity:0}#bubbles{transition:opacity .4s}
</style><div id="hinichi" role="status"></div>`;
document.body.append(ui);
const line = ui.querySelector('#hinichi');
const el = (t, x, c) => Object.assign(document.createElement(t), x != null ? { textContent: x } : {}, c ? { className: c } : {});

// ── 文 ──
let wake = null;
const legacy = new Promise((ok) => (wake = ok));
export const ready = (L) => wake(L);
export function start(go) {
  if (!first) return;
  first = false;
  const box = el('section'),
    inner = el('div'),
    end = () => {
      saves.setItem(KEY, '1');
      clearTimeout(timer);
      removeEventListener('keydown', key, true);
      box.style.opacity = 0;
      document.body.classList.remove('hajimari');
      go();
      setTimeout(() => box.remove(), 950);
    };
  let timer = 0;
  box.id = 'hajimari';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', '始まり');
  const skip = el('button', 'とばす', 'skip');
  skip.onclick = end;
  const key = (e) => {
    if (e.code === 'Escape') end();
    e.stopImmediatePropagation();
  };
  addEventListener('keydown', key, true);
  const parts = TEXT.map((ls) => {
    const s = el('section');
    s.append(...ls.map((t) => el('p', t)));
    return s;
  });
  const next = el('button', '次へ');
  next.style.visibility = 'hidden';
  next.onclick = async () => {
    const L = await Promise.race([legacy, new Promise((r) => setTimeout(r, 4000))]),
      T = L?.sonokoroMiyako;
    if (!T) return end();
    const card = el('article'),
      b = el('button', '都へ');
    b.onclick = end;
    card.append(el('h2', T.title.ja), ...T.ja.map((t) => el('p', t)), b);
    inner.replaceChildren(card);
    box.scrollTop = 0;
    b.focus({ preventScroll: true });
  };
  inner.append(...parts, next);
  if (!imported && canInherit()) {
    const inherit = el('button', '旧版の続きで遊ぶ');
    inherit.onclick = switchSlot;
    inner.append(inherit);
  }
  box.append(inner, skip);
  document.body.append(box);
  document.body.classList.add('hajimari');
  let i = 0;
  const more = () => {
    if (i < parts.length) parts[i++].classList.add('on'), (timer = setTimeout(more, 1700));
    else next.style.visibility = 'visible';
  };
  timer = setTimeout(more, 400);
  inner.onclick = (e) => e.target.tagName !== 'BUTTON' && i && i < parts.length && (clearTimeout(timer), more()); // 押すと、次の文を早く出す
}

// ── 日付と日数 ──
const NUM = '〇一二三四五六七八九',
  kanji = (n) => {
    const h = Math.floor(n / 100),
      t = Math.floor((n % 100) / 10),
      o = n % 10;
    return (h ? (h > 1 ? NUM[h] : '') + '百' : '') + (t ? (t > 1 ? NUM[t] : '') + '十' : '') + (o || !n ? NUM[o] : '');
  };
const SEASON = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };
export function today() {
  const x = clock.now(),
    sky = x.drought >= 2 ? '大日照り続き' : x.drought >= 1 ? '日照り続き' : clock.word('snow') ? '雪' : clock.WEATHER_NAME[x.weather];
  return `${SEASON[x.season]}の${sky}。${clock.word('east') ? '東市' : '西市'}が立つ日。`;
}
export function mission() {
  const n = clock.dayOf([901, 1, 25]) - clock.now().day;
  return n > 0 ? `右大臣・菅原道真が都を追われるまで、あと${kanji(n)}日。` : n === 0 ? '今日、右大臣は都を追われる。' : '右大臣は、もう都にいない。';
}
let show = 0; // 日付を出しておく残りの秒
const fade = () => ((show = 0), (line.style.opacity = 0), document.body.classList.remove('hinichi'));
function banner() {
  const l = clock.label();
  line.replaceChildren(el('b', `${l.year}　${l.date}`), el('span', mission()), el('i', today()));
  document.body.classList.add('hinichi');
  line.style.opacity = 1;
  show = FLY.line;
}
bus.on('utsuru', () => (hush = true)); // 地図から移った時は、降りる場面を出さない
bus.on('day', () => walked && !F && !TEST && bus.emit('notice', { t: today() })); // 日が替わると、その日の様子

// ── 空から降りる ──
const stop = () => F && ((F = null), ['keydown', 'pointerdown', 'wheel'].forEach((e) => removeEventListener(e, stop, true)));
export function tick(dt, eye) {
  const now = !!eye.walk && !eye.ride && !eye.room;
  if (now && !walked && !done) {
    done = true;
    if (!hush) {
      F = { t: 0 };
      banner();
      setTimeout(() => F && ['keydown', 'pointerdown', 'wheel'].forEach((e) => addEventListener(e, stop, true)), 400);
    }
  }
  if (show && (!now || (show -= dt) <= 0)) fade();
  walked = now;
  hush = false;
  if (F && (!now || (F.t += dt) >= FLY.sec)) stop();
}
// 目の置き場所を差し替える（main.js。ほかの目の決まりのあと）
export function camera(cam, V) {
  if (!F) return false;
  const t = min(1, F.t / FLY.sec),
    k = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2,
    p = cam.position,
    f = cam.getWorldDirection(V);
  f.y = 0;
  f.normalize();
  const [x, y, z] = [p.x, p.y, p.z],
    q = cam.quaternion.clone(),
    a = lerp(FLY.ahead, 6, k);
  p.set(lerp(x - f.x * FLY.back, x, k), lerp(y + FLY.up, y, k), lerp(z - f.z * FLY.back, z, k));
  cam.lookAt(x + f.x * a, y, z + f.z * a);
  if (k > 0.9) cam.quaternion.slerp(q, (k - 0.9) * 10);
  cam.updateMatrixWorld();
  return true;
}
export const play = () => ((done = false), (walked = false)); // 検査用
export const info = () => ({ F: F && F.t, first, done });
