import { saves } from '../core/save.js';
import { hypot, abs, sin, cos } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
/* 写す：いま見えている都を1枚の絵にする。小さい絵は12枚まで残し、聞き書き帳の日録に貼る。大きい絵は「保存」で端末に残せる */
const KEY = 'heian2-utsusu',
  MAX = 12;
let L = JSON.parse(saves.getItem(KEY) || '[]'), // { d 日, t 何を写したか, u 小さい絵 }
  places = {},
  want = false,
  big = null;
export const load = (p) => (places = p);
const archive = JSON.parse(saves.getItem('heian2-old-pictures') || '[]');
export const days = () => [...L, ...archive].map(q => q.d);
export const of = d => [...L, ...archive].filter(q => q.d === d);
export const shoot = () => (want = true);
const ui = document.createElement('div');
ui.innerHTML = `<style>
#utsuBox{position:fixed;left:50%;top:calc(74px + env(safe-area-inset-top));transform:translateX(-50%);z-index:7;background:#f6efe0;color:#2a1a12;padding:10px 10px 12px;border-radius:6px;box-shadow:0 6px 28px rgba(0,0,0,.45);display:grid;gap:8px;justify-items:center;width:min(340px,calc(100% - 40px));box-sizing:border-box}
#utsuBox[hidden]{display:none}#utsuBox img{max-width:100%;max-height:46vh;display:block}#utsuBox p{margin:0;font-size:16px}#utsuBox div{display:flex;gap:8px;justify-self:stretch}
#utsuBox button{flex:1;min-height:46px;border-radius:23px;font-size:16px;background:#d9c8a4;color:#2a1a12}#utsuBox button:first-child{background:#c4432a;color:#fff}
#utsuFlash{position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:6;transition:opacity .35s}
</style><div id="utsuFlash"></div><section id="utsuBox" hidden aria-label="写した絵"><img alt=""><p></p><div><button>保存</button><button>閉じる</button></div></section>`;
document.body.append(ui);
const box = ui.querySelector('#utsuBox'),
  img = ui.querySelector('img'),
  text = ui.querySelector('p'),
  flash = ui.querySelector('#utsuFlash'),
  [saveBtn, closeBtn] = ui.querySelectorAll('button');
closeBtn.onclick = () => ((box.hidden = true), (big = null));
saveBtn.onclick = async () => {
  if (!big) return;
  if (await keep(new File([big.blob], big.name, { type: 'image/jpeg' }))) closeBtn.onclick();
};
// 端末に残す。残せたら true（動画 ui/rokuga.js も使う）
export async function keep(f) {
  try {
    if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer:coarse)').matches) await navigator.share({ files: [f] }); // スマホは、写真に入れる・送るを選べる
    else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(f);
      a.download = f.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 9000);
    }
    return true;
  } catch (e) {
    if (e.name !== 'AbortError') console.warn('保存できません', e);
    return false;
  }
}
// 画面の真ん中あたりに見えている名所。無ければ、いまいる所のそば
function subject(eye) {
  let best = null;
  for (const id in places) {
    const p = places[id];
    if (p.watch || p.fixed || p.overview) continue;
    const dx = p.x - eye.x,
      dz = p.z - eye.z,
      d = hypot(dx, dz),
      a = abs(Math.atan2(sin(Math.atan2(-dx, -dz) - eye.yaw), cos(Math.atan2(-dx, -dz) - eye.yaw)));
    if (d > 900 || (d > 60 && a > 0.42)) continue;
    const s = d * (1 + a * 3);
    if (!best || s < best.s) best = { s, name: p.name };
  }
  return best?.name || '都';
}
// 描き終えた直後に呼ばれる（main.js の frame）。描いた絵は、このコマの中でしか読めない
export function after(canvas, eye) {
  if (!want) return;
  want = false;
  const c = document.createElement('canvas'),
    k = 320 / Math.max(canvas.width, canvas.height),
    name = subject(eye),
    d = clock.now().day;
  c.width = canvas.width * k;
  c.height = canvas.height * k;
  c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
  L.unshift({ d, t: name, u: c.toDataURL('image/jpeg', 0.72) });
  L = L.slice(0, MAX);
  for (;;)
    try {
      saves.setItem(KEY, JSON.stringify(L));
      break;
    } catch {
      if (!L.length) break;
      L.pop(); // 入りきらない時は、古い絵から消す
    }
  big = null;
  canvas.toBlob((blob) => (big = { blob, name: `平安京 ${name} ${clock.label(d).date}.jpg` }), 'image/jpeg', 0.93);
  img.src = L[0]?.u || '';
  img.alt = text.textContent = `${name}　${clock.label(d).date}`;
  box.hidden = false;
  flash.style.transition = 'none';
  flash.style.opacity = 0.8;
  requestAnimationFrame(() => requestAnimationFrame(() => ((flash.style.transition = ''), (flash.style.opacity = 0))));
  bus.emit('sfx', { k: 'utsusu' });
  bus.emit('deed', { k: 'photo' });
  bus.emit('note', { t: `${name}を写した。` });
}
export const info = () => ({ n: L.length, last: L[0] && [L[0].t, L[0].u.length], big: big && [big.name, big.blob.size] });
