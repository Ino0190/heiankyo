import { hypot, $ } from '../core/core.js';
import * as bus from '../core/bus.js';
import { call } from '../core/yobina.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
/* 門衛：内裏と後宮は、門籍に名が載るまで入れない。守る所と言葉は今の版の HEIAN_QUEST_ZONES のまま（data/hyou.json）
   止められると、頼みごと「恋文」の手がかりになる（koibumi 1→2）。後宮は、文を届ける役を受けていれば通してくれる
   外から歩いて入ろうとした時だけ止める。地図などで中へ移った時と、中にいる時は止めない（今の版と同じ） */
let Z = [],
  was = null, // 前のコマの場所
  next = 0,
  T = 0,
  gone = 0;
export async function load() {
  Z = (await (await fetch('data/hyou.json')).json()).mon;
}
document.head.insertAdjacentHTML(
  'beforeend',
  `<style>#monban{position:fixed;left:50%;top:22%;transform:translateX(-50%);width:max-content;max-width:min(440px,calc(100% - 32px));text-align:center;z-index:6;pointer-events:none;background:rgba(250,244,232,.95);color:#2a1a12;border-radius:8px;padding:12px 18px;opacity:0;transition:opacity .35s}
#monban b{font-size:16px}#monban p{margin:6px 0 0;font-size:17px;line-height:1.7}#monban small{display:block;margin-top:6px;font-size:14px;line-height:1.6;opacity:.8}
#suzaku{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(248px + env(safe-area-inset-bottom));min-height:48px;padding:0 22px;background:var(--red);border-radius:24px;font-size:18px;white-space:nowrap;z-index:3}#suzaku[hidden]{display:none}body:is(.playing,.riding,.indoors,.hajimari,.meguri) #suzaku{display:none}</style>`,
);
const card = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'monban' }));
card.setAttribute('role', 'status');
// 口添えを得る道（今の版の heianGuardHint）
function hint(gate) {
  const k = quest.get('koibumi');
  if (gate !== 'dairi' && gate !== 'kokyu') return '';
  return k < 1 ? '町で頼みごとを聞くと、口添えで門籍に名が載る。大学寮（朱雀門の南東）の学生・文麻呂が、内裏の奥へ届けたい文を抱えている' : k < 4 ? '文麻呂の頼みの続き。口添えのできる人を、大学寮の門のあたりで探そう' : '';
}
const inside = (q, x, z) => x > q.at[0] && x < q.at[2] && z > q.at[1] && z < q.at[3];
function shut(q) {
  if (quest.Q.gate?.[q.gate]) return false;
  if (q.gate === 'kokyu' && quest.get('koibumi') >= 4 && quest.get('koibumi') < 9) return quest.gate(['kokyu']), false;
  return true;
}
function say(q) {
  if (T < next) return;
  next = T + 4;
  const el = (t, x) => Object.assign(document.createElement(t), { textContent: x }),
    h = hint(q.gate);
  card.replaceChildren(el('b', q.who), el('p', call(q.t[Math.floor(Math.random() * q.t.length)])), ...(h ? [el('small', h)] : []));
  card.style.opacity = 1;
  gone = T + 6.5;
  if (q.gate === 'dairi' && quest.get('koibumi') === 1) quest.set('koibumi=2');
}
// 動いたあと、目を置く前に呼ぶ（main.js の frame）
export function check(dt, eye) {
  T += dt;
  if (gone && T > gone) (card.style.opacity = 0), (gone = 0);
  const p = was;
  was = eye.walk && !eye.room && !eye.ride && !eye.tour ? [eye.x, eye.z] : null;
  if (!p || !was || hypot(eye.x - p[0], eye.z - p[1]) > 5) return;
  for (const q of Z) {
    if (!inside(q, eye.x, eye.z) || inside(q, ...p) || !shut(q)) continue;
    // 塀や門に沿っては、すべって歩ける
    if (!inside(q, eye.x, p[1])) eye.z = p[1];
    else if (!inside(q, p[0], eye.z)) eye.x = p[0];
    else [eye.x, eye.z] = p;
    was = [eye.x, eye.z];
    bus.emit('tomaru', {});
    return say(q);
  }
}
// ── 使命の始まり ── 始まりの話を聞いたあと、最初の話し手のいる朱雀門の前へ移れる（今の版の heianSuzOfferTick）
const go = document.body.appendChild(Object.assign(document.createElement('button'), { id: 'suzaku', textContent: '朱雀門へ移る', hidden: true }));
let spot = null;
export const place = (p) => (spot = p);
go.onclick = () => {
  quest.set('sm_suz=1');
  go.hidden = true;
  bus.emit('iku', { name: spot.name, spawn: spot.spawn, look: spot.look });
};
export function tick(eye) {
  go.hidden = !(spot && eye.walk && !eye.room && !eye.ride && !eye.y && !talk.isOpen() && quest.get('sm_op') >= 1 && quest.get('shimei') < 1 && quest.get('sm_suz') < 1);
}
export const info = () => ({ Z, card: card.style.opacity === '1' ? card.innerText : null, offer: !go.hidden });
