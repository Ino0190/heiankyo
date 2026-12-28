import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import * as light from '../environment/light.js';
import { en } from '../core/eigo.js';
/* 都の年表：遷都の前から延長までの19の出来事と、節目の日へ進むボタン。文と日付は今の版の HEIAN_TIMELINE・HEIAN_JUMPS のまま（data/hyou.json）
   いまの年より後の出来事は、薄く「これから先」と出す。節目へは先へ進むだけで、戻れない。押し間違えないように2度押す */
let D = null;
export async function load() {
  D = await (await fetch('data/hyou.json')).json();
}
const el = (t, x, c) => Object.assign(document.createElement(t), { textContent: x ?? '', className: c || '' });
document.head.insertAdjacentHTML(
  'beforeend',
  `<style>#qBox .nen{padding:12px 0;border-bottom:1px solid rgba(255,255,255,.14)}#qBox .nen small{color:#e8b48c;opacity:1}#qBox .nen p{margin:3px 0 0;font-size:16px}#qBox .nen.saki{opacity:.6}#qBox .nen.ima{border-left:3px solid var(--red);padding-left:12px}
#qBox .nen .kk{margin:9px 0 0}#qBox .nen .tell{margin-top:9px;padding:9px 12px;border-left:3px solid #c9973b;background:rgba(201,151,59,.12)}#qBox .nen .tell p{font-size:15px}
#qBox .fushi{display:grid;gap:6px;margin:4px 0 14px}#qBox .fushi button{min-height:46px;padding:8px 14px;border-radius:10px;background:rgba(255,255,255,.12);text-align:left;font-size:15px;line-height:1.5}#qBox .fushi button:disabled{opacity:.4}#qBox .fushi button.kimeru{background:var(--red)}</style>`,
);
export function go(d, h = 6) {
  if (!(d > Math.floor(clock.now().day)) || !Number.isFinite(d)) return false;
  clock.setHour(h);
  clock.setDay(d); // 日が替わった知らせ（ui/hajimari.js）が、新しい日付を出す
  light.settle();
  return true;
}
export function draw(box, L, places, close) {
  const now = clock.now(),
    y = now.y,
    jump = el('div', '', 'fushi');
  for (const j of D.fushi) {
    const d = clock.dayOf(j.d),
      b = el('button', en ? j.en : j.ja);
    b.disabled = d <= Math.floor(now.day) || !Number.isFinite(d) || j.d[0] > D.last;
    b.onclick = () => {
      if (!b.classList.contains('kimeru')) {
        for (const o of jump.children) o.classList.contains('kimeru') && (o.classList.remove('kimeru'), (o.textContent = o.dataset.t));
        b.dataset.t = b.textContent;
        b.classList.add('kimeru');
        b.textContent = en ? 'Press again to move ahead' : 'もう一度押すと進む';
        return;
      }
      if (go(d, j.h ?? 6)) close();
    };
    jump.append(b);
  }
  box.append(el('h2', en ? 'Move ahead to a turning point (you cannot go back)' : '節目の日へ進む（戻れない）'), jump, el('h2', en ? 'Timeline of the capital' : '都の年表'));
  let ima = null;
  for (const e of D.nenpyo) {
    const saki = e.y > y,
      row = el('div', '', 'nen' + (saki ? ' saki' : e.y === y ? ' ima' : '')),
      term = e.term && ((en && L.termsEn?.[e.term]) || L.terms?.[e.term]),
      p = e.go && places[e.go],
      kk = el('div', '', 'kk');
    row.append(el('small', (en ? `${e.y}` : `${e.era}（${e.y}）`) + (e.y === y ? (en ? ' · now' : '　いま') : saki ? (en ? ' · yet to come' : '　これから先') : '')), el('p', en ? e.en : e.ja));
    if (term) {
      const b = el('button', en ? 'More' : 'くわしく');
      let open = null;
      b.setAttribute('aria-expanded', 'false');
      b.onclick = () => {
        b.setAttribute('aria-expanded', String(!open));
        if (open) return open.remove(), (open = null);
        open = el('div', '', 'tell');
        for (const s of [].concat(term.t)) open.append(el('p', s));
        if (term.n) open.append(el('small', term.n, 'faint'));
        row.append(open);
        if (!saki) bus.emit('note', { t: [].concat(term.t).join('') });
      };
      kk.append(b);
    }
    if (p) {
      const b = el('button', '地図');
      b.setAttribute('aria-label', p.name + 'を地図で見る');
      b.onclick = () => (close(), bus.emit('chizu', { key: 'nen', open: true, name: p.name, t: p.about, x: p.x, z: p.z, at: p.spawn, look: p.look }));
      kk.append(b);
    }
    if (kk.children.length) row.append(kk);
    if (e.y <= y) ima = row;
    box.append(row);
  }
}
export const info = () => D && { nenpyo: D.nenpyo.length, fushi: D.fushi.map((j) => clock.dayOf(j.d)) };
