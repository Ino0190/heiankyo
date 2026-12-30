import { saves } from '../core/save.js';
import * as eigo from '../core/eigo.js';
import { callJa as call } from '../core/yobina.js';
import { hypot } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import * as quest from './quest.js';
import * as jisseki from './jisseki.js';
import * as hito from './hito.js';
import * as utsusu from './utsusu.js';
/* 聞き書き帳：聞いた言葉、鉄の童がしたこと、会った人、見つけた場所、調べ書き。画面は「頼みごと」の札（questlist.js）の2つめの面に出す
   書くことは、知らせ note で届く（talk.js・各遊び）。調べ書き・記録の先・都の空気・右大臣をめぐる一年は、今の版の HEIAN_LINES.notebook の条件と文のまま
   保存は heian2-notes（新しい順に400まで）と heian2-found（見つけた場所） */
const KEY = 'heian2-notes',
  FOUND = 'heian2-found',
  RUMOR = 'heian2-rumors',
  HEARD = 'heian2-heard-places',
  MAX = 400;
const mentioned = new Set(JSON.parse(saves.getItem(HEARD) || '[]'));
const oldDiary = JSON.parse(saves.getItem('heian2-old-diary') || '{}');
let L = null,
  places = {},
  N = JSON.parse(saves.getItem(KEY) || '[]'), // { d, h, p, w, id, t }
  found = new Set(JSON.parse(saves.getItem(FOUND) || '[]')),
  page = 'notes',
  word = '',
  at = null,
  dirty = false,
  after = () => {};
export function load(lines, spots) {
  L = lines;
  places = Object.fromEntries(Object.entries(spots).filter(([id]) => !/^(watch|fixed|overview)/.test(id))); // 眺めのための地点は、場所に数えない
  const knownBefore = mentioned.size;
  const names = new Map(lines.people.map(p => [p.id, p.name]));
  for (const q of N) {
    if (q.id && !q.w) q.w = names.get(q.id) || q.id;
    if (places[q.p]) q.p = places[q.p].name;
    if (q.w) rememberPlaces(q.t, false);
  }
  if (mentioned.size !== knownBefore) saves.setItem(HEARD, JSON.stringify([...mentioned]));
  jisseki.load(lines, () => ({ found, all: Object.keys(places).length }));
  // 噂：史料や説話をもとにした台詞（出典の番号 H・S がある物）。町で聞こえると集まる
  for (const s of L.say) {
    const m = /^([HS]\d{3})・([上中下])?\s*(.*)$/.exec(s.n || '');
    if (m) source.set(s.t, m[3].replace(/。?台詞は創作。?$/, '').replace(/^\s+/, ''));
  }
}
const source = new Map(); // 文 → 出典
let rumors = JSON.parse(saves.getItem(RUMOR) || '[]'); // { d, w, p, t }
bus.on('heard', ({ t, who }) => {
  rememberPlaces(t);
  if (!source.has(t) || rumors.some((r) => r.t === t)) return;
  const p = at && near(at.x, at.z, 260);
  rumors.unshift({ d: clock.now().day, w: who || '', p: p ? places[p].name : '', t });
  saves.setItem(RUMOR, JSON.stringify(rumors));
  if (page === 'rumors') after();
});
export const seen = () => found; // 見つけた場所（chizu.js）
export const hearsay = () => mentioned;
function rememberPlaces(t, save = true) {
  const size = mentioned.size;
  for (const [id, p] of Object.entries(places)) if (t?.includes(p.name)) mentioned.add(id);
  if (save && size !== mentioned.size) saves.setItem(HEARD, JSON.stringify([...mentioned]));
}
export const latest = (f) => N.find(f); // いちばん新しい、合う聞き書き（machi.js）
export const onChange = (f) => (after = f);
const near = (x, z, r) => {
  let best = null,
    bd = r;
  for (const [id, p] of Object.entries(places)) {
    const d = hypot(p.x - x, p.z - z);
    if (d < bd) (bd = d), (best = id);
  }
  return best;
};
bus.on('note', ({ who, id, t, recorded, refer }) => {
  if (!t || t === '…') return;
  t = call(t);
  const n = clock.now(),
    p = at && near(at.x, at.z, 260),
    me = call('鉄の童');
  if (who) rememberPlaces(t);
  let entry = N.find(q => q.d === n.day && q.id === (id || null) && q.w === (who || null) && q.t === t);
  if (!entry) {
    entry = { d: n.day, h: n.hour, p: p ? places[p].name : '', w: who || null, id: id || null, t };
    if (at) entry.pos = [Math.round(at.x), Math.round(at.z)];
    if (refer) entry.refer = refer;
    if (!who && me !== '鉄の童') entry.me = me;
    N.unshift(entry);
    if (N.length > MAX && N.filter(q => !q.pin && !q.inherited).length > MAX) {
      const i = N.findLastIndex(q => !q.pin && !q.inherited);
      if (i > 0) N.splice(i, 1);
    }
    dirty = true;
  }
  recorded?.(entry);

});
bus.on('quest.set', ({ key, value }) => {
  const q = quest.nameOf(key);
  if (q && (value === 1 || quest.done(key))) bus.emit('note', { t: value === 1 ? `頼みごと「${q}」を受けた。` : `頼みごと「${q}」を済ませた。` });
});
export function tick(eye) {
  at = eye;
  jisseki.tick(eye);
  if (eye.walk && !eye.ride && !eye.room) {
    const id = near(eye.x, eye.z, 45);
    if (id && !found.has(id)) {
      found.add(id);
      saves.setItem(FOUND, JSON.stringify([...found]));
      bus.emit('notice', { t: `見つけた場所：${places[id].name}` });
    }
  }
  if (dirty) {
    dirty = false;
    saves.setItem(KEY, JSON.stringify(N));
    if (page === 'notes') after();
  }
}

// ── 画面 ──
const el = (t, x, c) => {
  const e = document.createElement(t);
  if (x != null) e.textContent = x;
  if (c) e.className = c;
  return e;
};
const css = document.createElement('style');
css.textContent = `#qBox .pics{display:flex;flex-wrap:wrap;gap:6px}#qBox .pics img{height:96px;border-radius:3px}#qBox .kk{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}#qBox .kk button{min-height:38px;padding:0 12px;font-size:15px;background:rgba(255,255,255,.1);border-radius:19px;white-space:nowrap}#qBox .kk button[aria-pressed=true]{background:var(--red)}
#qBox input[type=search]{width:100%;min-height:42px;box-sizing:border-box;font:inherit;font-size:16px;color:inherit;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.2);border-radius:6px;padding:0 12px;margin-bottom:6px}
#qBox .memo{padding:10px 0;border-bottom:1px solid rgba(255,255,255,.14)}#qBox .memo small{color:#e8b48c;opacity:1;margin-bottom:3px}#qBox .memo p{margin:0;white-space:pre-line}#qBox .memo .kk{margin:7px 0 0}#qBox .memo .kk button{min-height:34px;font-size:14px}
#qBox .memo .tell{margin-top:7px;padding:9px 12px;border-left:3px solid #c9973b;background:rgba(201,151,59,.12);font-size:15px}#qBox .faint{opacity:.7}#qBox .lead{margin-bottom:8px;opacity:.85}`;
document.head.append(css);
const dateOf = (d) => clock.label(d).date;
const KOKU = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const when = (q) => dateOf(q.d) + '　' + KOKU[Math.floor(((q.h + 1) % 24) / 2)] + 'の刻';
// 言葉の説明（今の版の terms）。文に出てくる名を押すと、その場で開く
const termsIn = (t) => Object.values(L.terms).filter((q) => q.keys.some((k) => t.includes(k)));
function chips(box, t) {
  const T = termsIn(t).slice(0, 4);
  if (!T.length) return;
  const row = el('div', null, 'kk');
  for (const q of T) {
    const b = el('button', q.q);
    let open = null;
    b.onclick = () => {
      if (open) return open.remove(), (open = null);
      open = el('div', null, 'tell');
      for (const s of [].concat(q.t)) open.append(el('p', s));
      if (q.n) open.append(el('small', q.n, 'faint'));
      row.after(open);
    };
    row.append(b);
  }
  box.append(row);
}
const memo = (head, text) => {
  const m = el('div', null, 'memo');
  if (head) m.append(el('small', head));
  if (text) m.append(el('p', text));
  return m;
};
function togglePin(q) {
  q.pin = !q.pin;
  saves.setItem(KEY, JSON.stringify(N));
  return q.pin;
}
bus.on('pin-note', ({ entry }) => togglePin(entry));
function noteCard(q) {
  const m = memo([when(q), q.p, q.w || q.me || '鉄の童'].filter(Boolean).join('　'), q.t);
  const actions = el('div', null, 'kk');
  const pin = el('button', q.pin ? '留めを外す' : '証言を留める');
  pin.setAttribute('aria-pressed', String(!!q.pin));
  pin.onclick = () => { togglePin(q); after(); };
  actions.append(pin);
  const place = Object.values(places).find(p => p.name === q.p);
  if (q.pos || place) {
    const map = el('button', '聞いた場所');
    const [x, z] = q.pos || [place.x, place.z];
    map.onclick = () => bus.emit('chizu', { key: 'note', open: true, name: q.p || '聞いた場所', t: q.t, x, z });
    actions.append(map);
  }
  if (q.refer || q.id) {
    const person = el('button', q.refer ? '紹介された人' : '話した人');
    person.onclick = () => bus.emit('note.person', { id: q.refer || q.id });
    actions.append(person);
  }
  m.append(actions);
  chips(m, q.t);
  return m;
}
const PAGES = {
  pins(box) {
    const pins = N.filter(q => q.pin);
    if (pins.length) box.append(...pins.map(noteCard));
    else box.append(el('p', '会話や聞き書きで「証言を留める」を押すと、ここに並びます。'));
  },
  notes(box) {
    const s = el('input');
    s.type = 'search';
    s.placeholder = '語で探す';
    s.setAttribute('aria-label', '語で探す');
    s.value = word;
    const list = el('div');
    const fill = () => {
      word = s.value.trim();
      const hit = N.filter((q) => !word || q.t.includes(word) || q.w?.includes(word) || q.p.includes(word));
      list.replaceChildren(
        ...hit.slice(0, 80).map(noteCard),
      );
      if (!hit.length) list.append(el('p', N.length ? '見当たらない' : 'まだ何も聞いていない'));
    };
    s.oninput = fill;
    s.onkeydown = (e) => e.stopPropagation();
    fill();
    box.append(s, list);
  },
  people(box) {
    const met = new Map();
    for (const q of N) if (q.id) met.set(q.id, (met.get(q.id) || 0) + 1);
    if (!met.size) box.append(el('p', 'まだ誰とも話していない'));
    for (const id of met.keys()) {
      const p = L.people.find((q) => q.id === id);
      if (!p) continue;
      const m = memo([p.who, p.age && p.age + '歳', p.from].filter(Boolean).join('　'), p.name + (p.work ? '。' + p.work : ''));
      if (p.home) m.append(el('small', p.home, 'faint'));
      box.append(m);
    }
  },
  // 町で耳にした、史料や説話が元の噂
  rumors(box) {
    box.append(el('p', `${rumors.length}／${source.size}`, 'lead'));
    for (const r of rumors) {
      const m = memo([clock.label(r.d).date, r.p, r.w].filter(Boolean).join('　'), r.t);
      if (source.get(r.t) && !(eigo.en && eigo.left(source.get(r.t)))) m.append(el('small', source.get(r.t), 'faint'));
      box.append(m);
    }
  },
  // 日ごとに、会った人としたこと
  diary(box) {
    const days = [...new Set([...N.map(q => q.d), ...Object.keys(oldDiary).map(Number), ...utsusu.days()])].sort((a, b) => b - a);
    if (!days.length) box.append(el('p', 'まだ何も書いていない'));
    for (const d of days) {
      const l = N.filter((q) => q.d === d).reverse(),
        who = [...new Set(l.filter((q) => q.w).map((q) => q.w))],
        where = [...new Set([...(oldDiary[d]?.visits || []).map(id => places[id]?.name || id), ...l.map(q => q.p)].filter(Boolean))];
      box.append(el('h2', clock.label(d).date));
      const old = oldDiary[d];
      if (old) {
        const weather = {clear: '晴れ', cloudy: '曇り', rain: '雨'}[old.w];
        if (weather) box.append(memo('天気', weather));
        if (old.night) box.append(memo('夜', '夜の都を歩いた'));
        if (old.found?.length) box.append(memo('見つけた場所', old.found.map(id => places[id]?.name || id).join('・')));
      }
      if (where.length) box.append(memo('行った所', where.join('・')));
      if (who.length) box.append(memo('話した人', who.join('・')));
      const did = l.filter((q) => !q.w);
      const pics = utsusu.of(d);
      if (pics.length) {
        const m = memo('写した絵'),
          row = el('div', null, 'pics');
        for (const q of pics) row.append(Object.assign(el('img'), { src: q.u, alt: q.t }));
        m.append(row);
        box.append(m);
      }
      if (did.length) box.append(memo('したこと', did.map((q) => q.t).join('\n')));
    }
  },
  deeds(box) {
    const A = jisseki.list();
    box.append(el('p', `${A.filter((a) => a.day).length}／${A.length}`, 'lead'));
    for (const a of A.sort((p, q) => !!q.day - !!p.day)) {
      const m = memo(a.day ? clock.label(a.day).date : '', a.name);
      if (a.how) m.append(el('small', a.how, 'faint'));
      if (!a.day) m.style.opacity = 0.5;
      box.append(m);
    }
  },
  places(box) {
    const all = Object.keys(places);
    box.append(el('p', `${found.size}／${all.length}か所`, 'lead'));
    for (const id of [...found].reverse()) if (places[id]) box.append(memo(places[id].name, places[id].about));
  },
  // 人に聞いた話題と、その深さ
  wadai(box) {
    const A = hito.heard();
    box.append(el('p', `${A.length}／${hito.count()}`, 'lead'));
    for (const dom of [...new Set(A.map((a) => a.dom))]) {
      box.append(el('h2', dom));
      for (const a of A.filter((q) => q.dom === dom).sort((p, q) => q.d - p.d)) {
        const m = memo(a.dots, a.label);
        for (const t of a.lines) m.append(el('p', t));
        box.append(m);
      }
    }
  },
  // 誰が誰をどう見ているか。聞くほど線が増える（chikaraFig）
  chikara(box) {
    const C = L.chikaraFig,
      name = Object.fromEntries(C.people.map((p) => [p.id, p.ja]));
    box.append(el('p', C.lead.ja, 'lead'));
    for (const p of C.people) {
      const rows = C.links.filter((k) => k.a === p.id && (k.base || (k.if && quest.cond(k.if) === true) || k.ifAny?.some((c) => quest.cond(c) === true))),
        m = memo(p.role, p.ja);
      for (const k of rows) m.append(el('p', `${k.dir || '―'} ${name[k.b]}　${k.ja}`, k.faint ? 'faint' : ''));
      box.append(m);
    }
  },
};
const ok = (r) => (!r.if || quest.cond(r.if) === true) && quest.timeOK(r);
// 今の版の帳面のページ（見出し → 行。行の文は、pick があれば条件に合う最初のもの）
function pack(box, P) {
  if (P.lead) box.append(el('p', P.lead, 'lead'));
  let n = 0;
  for (const s of P.sections || []) {
    if (!ok(s)) continue;
    const rows = s.rows.filter(ok).map((r) => [r.sub, r.t ?? r.pick?.find(ok)?.t]).filter((r) => r[1]);
    if (!rows.length) continue;
    n += rows.length;
    box.append(el('h2', s.h));
    for (const [h, t] of rows) {
      const m = memo(h, t);
      chips(m, t);
      box.append(m);
    }
  }
  if (!n && P.empty) box.append(el('p', P.empty));
}
export function draw(box) {
  const own = L.notebook.filter((p) => !p.if || quest.cond(p.if) === true),
    tabs = [['notes', '聞き書き'], ['pins', '留めた証言'], ['people', '人物'], ['places', '場所'], ['wadai', '話題'], ['rumors', '噂'], ['diary', '日録'], ['deeds', '実績'], ...own.map((p) => [p.id, p.ja])],
    row = el('div', null, 'kk');
  if (!tabs.some((t) => t[0] === page)) page = 'notes';
  for (const [id, ja] of tabs) {
    const b = el('button', ja);
    b.setAttribute('aria-pressed', String(id === page));
    b.onclick = () => {
      page = id;
      const y = box.scrollTop;
      after();
      box.scrollTop = Math.min(y, 0);
    };
    row.append(b);
  }
  box.append(row);
  const P = own.find((p) => p.id === page);
  PAGES[page] ? PAGES[page](box) : pack(box, P);
}
export const info = () => ({ n: N.length, found: found.size, page, last: N[0] || null });
