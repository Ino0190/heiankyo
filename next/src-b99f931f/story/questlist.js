import { call } from '../core/yobina.js';
import { hypot, round, $ } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import { whereAt } from '../people/day.js';
import * as orei from './orei.js';
import { leading } from '../people/yomawari.js';
import * as quest from './quest.js';
import * as town from './town.js';
import * as carry from './carry.js';
import * as yado from './yado.js';
import * as uranai from './uranai.js';
import * as tsukai from './tsukai.js';
import * as kikigaki from './kikigaki.js';
import * as kyou from './kyou.js';
import * as nenpyo from './nenpyo.js';
/* 頼みごとの一覧：受けている頼みごとと、次に会う人。まだ受けていない頼みごとの、近くの入口も出す。
   次に会う人は書き置きを持たず、会話の条件（quest.leads）から毎回さがす。進んだことの知らせ（受けた・手がかり・済ませた・品）もここ */
const ui = document.createElement('div');
ui.innerHTML = `<style>
#qBtn{position:fixed;top:calc(14px + env(safe-area-inset-top));right:calc(14px + env(safe-area-inset-right));background:var(--pane);padding:0 16px}
#qBox{position:fixed;top:calc(66px + env(safe-area-inset-top));right:calc(14px + env(safe-area-inset-right));width:min(360px,calc(100% - 28px));max-height:min(62vh,560px);overflow:auto;background:rgba(30,18,14,.92);border-radius:8px;padding:14px 16px;z-index:6}
#qBox.tall{max-height:min(74vh,720px)}#qBox h2{font-size:16px;color:#e8b48c;margin:14px 0 4px}#qBox h2:first-child{margin-top:0}
#qBox p{font-size:15px;line-height:1.6}#qBox li{list-style:none;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.14);font-size:17px}
#qBox ul{padding:0}#qBox li.ky{display:flex;gap:10px;align-items:center;justify-content:space-between;font-size:16px;line-height:1.5}#qBox li.ky button{flex:none;background:var(--red)}#qBox li.off{opacity:.6}#qBox small{display:block;font-size:14px;opacity:.85}
#qToast{position:fixed;top:calc(74px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);display:grid;gap:6px;justify-items:center;pointer-events:none;z-index:7;width:max-content;max-width:calc(100% - 28px)}
#qToast div{background:rgba(250,244,232,.96);color:#2a1a12;border-radius:8px;padding:8px 16px;font-size:16px}
</style><button id="qBtn" hidden aria-expanded="false" aria-controls="qBox">調査帳</button><section id="qBox" hidden aria-label="調査帳"></section><div id="qToast" role="status"></div>`;
document.body.append(ui);
const btn = $('qBtn'),
  box = $('qBox');
let L, places, eye, world;
const away = new Set(); // 置き物の場面に出ている人
bus.on('scene.take', ({ who }) => away.add(who));
bus.on('scene.free', ({ who }) => away.delete(who));
btn.onclick = () => {
  box.hidden = !box.hidden;
  btn.setAttribute('aria-expanded', String(!box.hidden));
  if (!box.hidden) draw();
};
export async function load(lines, spots, e) {
  [L, places, eye] = [lines, spots, e];
  world = await (await fetch('data/people.json')).json();
  tsukai.load(L, world);
  btn.hidden = false;
  kyou.load(spots);
}
function toast(t) {
  const el = document.createElement('div');
  el.textContent = call(t);
  $('qToast').append(el);
  setTimeout(() => el.remove(), 4200);
}
let side = 'note';
addEventListener('keydown', e => {
  if (e.code === 'Escape' && !box.hidden) {
    box.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    btn.focus({preventScroll: true});
    return;
  }
  if (e.code !== 'KeyN' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || btn.hidden ||
      /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || document.body.matches('.hajimari,.playing,.meguri') ||
      document.querySelector('#chizu:not([hidden]),#talkBox:not([hidden])')) return;
  e.preventDefault();
  if (!box.hidden && side !== 'note') { side = 'note'; draw(); }
  else { side = 'note'; btn.click(); }
});
bus.on('note.person', ({ id }) => {
  const s = whereIs(id);
  if (s?.x == null) return toast(s?.away || '今は居場所がわからない');
  bus.emit('chizu', { ...s, key: 'person', open: true });
});
bus.on('map.open', () => { box.hidden = true; btn.setAttribute('aria-expanded', 'false'); });
const again = () => box.hidden || side === 'note' || side === 'nen' || draw();
kikigaki.onChange(() => box.hidden || side !== 'note' || box.querySelector('input:focus') || draw());
bus.on('notice', ({ t }) => toast(t));
bus.on('quest.item', ({ name, n, quiet }) => (quiet || toast(n > 0 ? `${name}をもらった` : `${name}を渡した`), again()));
bus.on('quest.gate', ({ id }) => toast(id === 'hyakki' ? '百鬼夜行に行き合った' : '門籍に名が載った'));
bus.on('quest.set', ({ key, value }) => {
  if (quest.nameOf(key)) toast(`${quest.done(key) ? '頼みごとを済ませた' : value === 1 ? '頼みごとを受けた' : '手がかりを得た'}：${quest.nameOf(key)}`);
  again();
});
const DIRS = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'];
// 会話の相手が、いまどこにいるか
function spot(d) {
  const h = clock.now().hour;
  if (d.char) {
    const p = world.people.find((q) => q.id === d.char),
      now = p && whereAt(p, h, (c) => clock.on(c) === true, world);
    if (!p) return null;
    const lead = leading(p.id);
    if (lead) return { name: p.name, ...lead };
    // 置き物の場面（泥にはまった牛車など）に出ている間は、その場所
    const sp = away.has(d.char) && Object.values(L.setpieces || {}).find((s) => (s.parts || []).some((q) => q.who === d.char));
    if (sp) return { name: p.name, x: sp.at.x * 0.1, z: sp.at.z * 0.1 };
    return now && !now.hidden ? { name: p.name, x: now.x, z: now.z } : { name: p.name, away: '今は会えない。時刻を変えてみよう' };
  }
  if (d.hid) {
    const o = town.whereIs(d.hid);
    if (o) return { name: o.name, x: o.x, z: o.z };
  }
  // 決まった役・仕草の人（闇市の売り手・紙を数える官人など）
  const roles = [].concat(d.who || []),
    one = town.whereIs((q) => !q.hid && roles.includes(q.who) && (d.life ? [].concat(d.life).includes(q.life) : q.who === '闇市の売り手'));
  if (one) return { name: one.name, x: one.x, z: one.z };
  if (roles.includes('闇市の売り手')) return { name: '闇市の売り手', away: '七条の辻に、夜（戌の刻を過ぎて）' };
  if (!d.who || d.life) return null;
  const at = [].concat(d.at || []).find((a) => places[a]);
  return { name: [].concat(d.who)[0], x: places[at]?.x, z: places[at]?.z, any: true, place: places[at]?.name };
}
const far = (s) => (s.x == null ? Infinity : hypot(s.x - eye.x, s.z - eye.z));
function way(s) {
  if (s.away) return s.away;
  if (s.x == null) return '町のどこかで';
  const d = far(s),
    k = DIRS[(round((Math.atan2(s.x - eye.x, eye.z - s.z) / Math.PI) * 4) + 8) % 8];
  return (s.place ? s.place + 'のあたり。' : '') + (d < 15 ? 'すぐ近く' : `${k}へ ${d < 1000 ? round(d / 10) * 10 + 'm' : (d / 1000).toFixed(1) + 'km'}`);
}
export function next(id) {
  const s = quest
    .leads(L, id, clock.now().hour)
    .map(spot)
    .filter(Boolean)
    .sort((a, b) => far(a) - far(b));
  return s[0] || null;
}
export const whereIs = (id) => spot({ char: id }); // 名のある人の、いまの居所
export const title = (id) => quest.nameOf(id);
export function lists() {
  const ids = Object.keys(L.quests).filter((k) => !k.includes(':')),
    going = ids.filter((k) => quest.get(k) > 0 && !quest.done(k)).map((id) => ({ id, s: next(id), c: carry.hint(id) || yado.hint(id) || uranai.hint(id) })),
    fresh = ids
      .filter((k) => quest.get(k) < 1)
      .map((id) => ({ id, s: next(id) }))
      .filter((q) => q.s && q.s.x != null)
      .sort((a, b) => far(a.s) - far(b.s))
      .filter((q, i, l) => l.findIndex((o) => o.s.name === q.s.name) === i); // 同じ人は1度だけ
  return { going, fresh, done: ids.filter(quest.done), all: ids.length };
}
function draw() {
  const { going, fresh, done } = lists(),
    el = (t, x) => Object.assign(document.createElement(t), { textContent: x }),
    row = (a, b) => {
      const li = el('li', a);
      li.append(el('small', b));
      return li;
    },
    list = (rows) => {
      const u = document.createElement('ul');
      u.append(...rows);
      return u;
    };
  // 2つの面：頼みごと・聞き書き帳
  const tabs = el('div');
  tabs.className = 'kk';
  for (const [k, ja] of [['quest', '頼みごと'], ['kyou', '今日の都'], ['note', '聞き書き帳'], ['nen', '年表']]) {
    const b = el('button', ja);
    b.setAttribute('aria-pressed', String(side === k));
    b.onclick = () => ((side = k), draw(), (box.scrollTop = 0));
    tabs.append(b);
  }
  box.replaceChildren(tabs);
  box.classList.toggle('tall', side === 'note' || side === 'nen');
  if (side === 'note') return kikigaki.draw(box);
  if (side === 'nen') return nenpyo.draw(box, L, places, () => ((box.hidden = true), btn.setAttribute('aria-expanded', 'false')));
  if (side === 'kyou') {
    const u = document.createElement('ul');
    for (const o of kyou.list(eye)) {
      const li = el('li', o.t),
        b = el('button', '地図');
      li.className = 'ky' + (o.open ? '' : ' off');
      b.setAttribute('aria-label', o.name + 'を地図で見る');
      b.onclick = () => ((box.hidden = true), btn.setAttribute('aria-expanded', 'false'), bus.emit('chizu', o));
      li.append(b);
      u.append(li);
    }
    return box.append(u);
  }
  box.append(el('h2', '受けている頼みごと'));
  box.append(going.length ? list(going.map((q) => row(quest.nameOf(q.id), q.c ? `${q.c.text}。${way(q.c)}` : q.s ? `${q.s.name}に会う。${way(q.s)}` : '今は進められない。時刻や日が変わると進むことがある'))) : el('p', 'まだありません'));
  // 使い：預かっていれば届ける先、いなければ頼みたい人
  const c = tsukai.carrying(),
    who = c ? [c] : tsukai.asking(),
    at = (id) => spot({ char: id });
  if (who.length)
    box.append(
      el('h2', c ? '預かっている物' : '使いを頼みたい人'),
      list(
        who
          .map((q) => [q, at(c ? q.to : q.from)])
          .filter((q) => q[1])
          .sort((a, b) => far(a[1]) - far(b[1]))
          .map(([q, s]) => row(c ? `${q.item} → ${s.name}` : s.name, way(s))),
      ),
    );
  box.append(el('h2', '近くで困っている人'), fresh.length ? list(fresh.slice(0, 5).map((q) => row(q.s.name, way(q.s)))) : el('p', '今の時刻にはいません'));
  const it = Object.entries(quest.items());
  if (it.length) box.append(el('h2', '持ち物'), el('p', it.map(([n, k]) => n + (k > 1 ? '×' + k : '')).join('、')));
  const rei = orei.list();
  if (rei.length) box.append(el('h2', '礼の品'), el('p', rei.map((g) => (g.from ? `${g.name}（${g.from}）` : g.name)).join('、')));
  box.append(el('h2', `済ませた頼みごと ${done.length}`));
  if (done.length) box.append(el('p', done.map(quest.nameOf).join('、')));
}
setInterval(again, 3000); // 年表は、開いた説明が閉じないように描き直さない
