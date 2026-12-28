import * as audio from '../environment/audio.js';
import * as clock from '../environment/clock.js';
import { keep } from '../story/utsusu.js';
/* 動画：いま見えている都を、音ごと録る。☰ の「動画」で始め、右下の赤い丸で止める。止めると端末に残せる（長くて12分。今の版と同じ） */
const LONG = 12 * 60;
let R = null,
  parts = [],
  t0 = 0,
  timer = 0,
  mic = null;
const mime = () => (typeof MediaRecorder === 'undefined' ? '' : ['video/mp4;codecs=avc1,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((t) => MediaRecorder.isTypeSupported?.(t)) || '');
const view = document.getElementById('view');
export const can = () => !!mime() && typeof view.captureStream === 'function';
export const on = () => R?.state === 'recording';
document.head.insertAdjacentHTML(
  'beforeend',
  `<style>#rokuga{position:fixed;left:50%;transform:translateX(-50%);top:calc(14px + env(safe-area-inset-top));min-height:48px;padding:0 18px 0 14px;border-radius:24px;background:rgba(30,18,14,.88);font-size:17px;font-variant-numeric:tabular-nums;z-index:8;display:flex;gap:10px;align-items:center}#rokuga[hidden]{display:none}#rokuga i{width:16px;height:16px;border-radius:4px;background:#e0432a}#rokugaBox{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:8;background:#f6efe0;padding:10px;border-radius:8px;width:min(560px,calc(100% - 28px));box-shadow:0 6px 28px rgba(0,0,0,.4)}#rokugaBox video{width:100%;max-height:56vh;display:block;background:#000}#rokugaBox div{display:flex;gap:8px;margin-top:10px}#rokugaBox button{flex:1;min-height:48px;border-radius:24px;background:#d9c8a4;color:#2a1a12}#rokugaBox button:first-child{background:#c4432a;color:#fff}@media (max-width:600px){#rokuga{top:calc(70px + env(safe-area-inset-top));left:calc(14px + env(safe-area-inset-left));transform:none}}</style>`,
);
const btn = document.body.appendChild(Object.assign(document.createElement('button'), { id: 'rokuga', hidden: true, innerHTML: '<i></i><span></span>' }));
btn.setAttribute('aria-label', '録画を止める');
btn.onclick = () => stop();
export function start() {
  if (on() || !can()) return false;
  const s = view.captureStream(30),
    type = mime();
  // 音は、音の出口（audio.js）から分けてもらう
  if (audio.ctx && audio.out) {
    mic ??= audio.ctx.createMediaStreamDestination();
    audio.out.connect(mic);
    for (const a of mic.stream.getAudioTracks()) s.addTrack(a);
  }
  parts = [];
  R = new MediaRecorder(s, { mimeType: type, videoBitsPerSecond: 12e6 });
  R.ondataavailable = (e) => e.data?.size && parts.push(e.data);
  R.onstop = () => save(type.split(';')[0]);
  R.start(1000);
  t0 = performance.now();
  btn.hidden = false;
  timer = setInterval(show, 250);
  show();
  return true;
}
function show() {
  const t = Math.floor((performance.now() - t0) / 1000);
  btn.lastElementChild.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  if (t >= LONG) stop();
}
export function stop() {
  clearInterval(timer);
  btn.hidden = true;
  if (on()) R.stop();
}
let last = null;
async function save(type) {
  if (mic) audio.out.disconnect(mic);
  const f = new File(parts, `平安京 ${clock.label(clock.now().day).date}.${type === 'video/mp4' ? 'mp4' : 'webm'}`, { type });
  parts = [];
  last = { size: f.size, name: f.name };
  if (!f.size) return console.error('録画が空でした');
  // 見返して、残すかどうかを決める
  const url = URL.createObjectURL(f),
    box = document.createElement('section'),
    v = Object.assign(document.createElement('video'), { src: url, controls: true, playsInline: true }),
    row = document.createElement('div'),
    b = (t, fn) => row.append(Object.assign(document.createElement('button'), { textContent: t, onclick: fn })),
    close = () => (box.remove(), URL.revokeObjectURL(url));
  box.id = 'rokugaBox';
  box.setAttribute('aria-label', '録った動画');
  b('保存', async () => (await keep(f)) && close());
  b('閉じる', close);
  box.append(v, row);
  document.body.append(box);
}
export const info = () => ({ can: can(), on: on(), mime: mime(), last });
