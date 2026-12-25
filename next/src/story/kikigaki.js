import { hypot } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import * as quest from './quest.js';
/* 聞き書き帳：聞いた言葉、鉄の童がしたこと、会った人、見つけた場所、調べ書き。画面は「頼みごと」の札（questlist.js）の2つめの面に出す
   書くことは、知らせ note で届く（talk.js・各遊び）。調べ書き・記録の先・都の空気・右大臣をめぐる一年は、今の版の HEIAN_LINES.notebook の条件と文のまま
   保存は heian2-notes（新しい順に400まで）と heian2-found（見つけた場所） */
const KEY = 'heian2-notes',
  FOUND = 'heian2-found',
  MAX = 400;
let L = null,
  places = {},
  N = JSON.parse(localStorage.getItem(KEY) || '[]'), // { d, h, p, w, id, t }
  found = new Set(JSON.parse(localStorage.getItem(FOUND) || '[]')),
  page = 'notes',
  word = '',
  at = null,
  dirty = false,
  after = () => {};
export function load(lines, spots) {
  L = lines;
  places = spots;
}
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
bus.on('note', ({ who, id, t }) => {
  if (!t || t === '…') return;
  const n = clock.now(),
    p = at && near(at.x, at.z, 260);
  if (N.some((q) => q.d === n.day && q.w === (who || null) && q.t === t)) return;
  N.unshift({ d: n.day, h: n.hour, p: p ? places[p].name : '', w: who || null, id: id || null, t });
  N.length = Math.min(N.length, MAX);
  dirty = true;
});
bus.on('quest.set', ({ key, value }) => {
  const q = quest.nameOf(key);
  if (q && (value === 1 || quest.done(key))) bus.emit('note', { t: value === 1 ? `頼みごと「${q}」を受けた。` : `頼みごと「${q}」を済ませた。` });
});
export function tick(eye) {
  at = eye;
  if (eye.walk && !eye.ride && !eye.room) {
    const id = near(eye.x, eye.z, 45);
    if (id && !found.has(id)) {
      found.add(id);
      localStorage.setItem(FOUND, JSON.stringify([...found]));
      bus.emit('notice', { t: `見つけた場所：${places[id].name}` });
    }
  }
  if (dirty) {
    dirty = false;
    localStorage.setItem(KEY, JSON.stringify(N));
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
css.textContent = `#qBox .kk{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}#qBox .kk button{min-height:38px;padding:0 12px;font-size:15px;background:rgba(255,255,255,.1);border-radius:19px;white-space:nowrap}#qBox .kk button[aria-pressed=true]{background:var(--red)}
#qBox input[type=search]{width:100%;min-height:42px;box-sizing:border-box;font:inherit;font-size:16px;color:inherit;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.2);border-radius:6px;padding:0 12px;margin-bottom:6px}
#qBox .memo{padding:10px 0;border-bottom:1px solid rgba(255,255,255,.14)}#qBox .memo small{color:#e8b48c;opacity:1;margin-bottom:3px}#qBox .memo p{margin:0}#qBox .memo .kk{margin:7px 0 0}#qBox .memo .kk button{min-height:34px;font-size:14px}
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
const PAGES = {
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
        ...hit.slice(0, 80).map((q) => {
          const m = memo([when(q), q.p, q.w || '鉄の童'].filter(Boolean).join('　'), q.t);
          chips(m, q.t);
          return m;
        }),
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
  places(box) {
    const all = Object.keys(places);
    box.append(el('p', `${found.size}／${all.length}か所`, 'lead'));
    for (const id of [...found].reverse()) if (places[id]) box.append(memo(places[id].name, places[id].about));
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
    tabs = [['notes', '聞き書き'], ['people', '人物'], ['places', '場所'], ...own.map((p) => [p.id, p.ja])],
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
