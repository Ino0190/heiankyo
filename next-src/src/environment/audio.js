import { saves } from '../core/save.js';
/* 音の出口：AudioContext 1つと、音・曲の入り切りのボタン。sound.js（音）と music.js（曲）が使う
   鳴り始めるのは、画面に初めて触れてから（ブラウザの決まり）。両方切った時と、画面が隠れた時は止める */
export let ctx = null,
  out = null; // ここへつなぐ。大きすぎる音を抑える（今の版と同じ値）
const all = [];
const css = document.createElement('style');
css.textContent = `button.snd[aria-pressed]{position:fixed;top:calc(14px + env(safe-area-inset-top));width:48px;padding:0;background:var(--pane);display:grid;place-items:center}.snd svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}.snd[aria-pressed=true] .off,.snd[aria-pressed=false] .on{display:none}`;
document.head.append(css);
function wake() {
  const want = !document.hidden && all.some((s) => s.on);
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!want || !C) return;
    ctx = new C();
    out = ctx.createDynamicsCompressor();
    for (const [k, v] of Object.entries({ threshold: -12, ratio: 6, knee: 10, attack: 0.006, release: 0.18 })) out[k].value = v;
    out.connect(ctx.destination);
  }
  if (want) ctx.state === 'running' || ctx.resume();
  else ctx.state === 'running' && ctx.suspend();
}
// 右上の入り切りのボタン。right＝右端からの遠さ(px)。戻り値の on が、いま鳴らすかどうか
export function button({ id, label, key, right, icon }) {
  const s = { on: saves.getItem(key) !== '0' },
    b = document.createElement('button');
  all.push(s);
  b.id = id;
  b.className = 'snd';
  b.style.right = `calc(${right}px + env(safe-area-inset-right))`;
  b.setAttribute('aria-label', label);
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`;
  const show = () => b.setAttribute('aria-pressed', s.on);
  show();
  b.onclick = () => {
    s.on = !s.on;
    saves.setItem(key, s.on ? '1' : '0');
    show();
    wake();
  };
  document.body.append(b);
  return s;
}
for (const e of ['pointerdown', 'pointerup', 'keydown']) addEventListener(e, (q) => q.target.closest?.('.snd') || wake());
document.addEventListener('visibilitychange', () => ctx && wake());
export const running = () => ctx?.state === 'running';
