import { saves } from '../core/save.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import { $ } from '../core/core.js';
import * as quest from './quest.js';
import * as hito from './hito.js';
import * as talk from './talk.js';
/* 小さな使い：名前のある人から物を預かり、別の人へ届ける。毎日3人が頼みごとを持っている。一度に預かれるのは1つ。
   中身（だれから・だれへ・何を・言葉）は、今の版の HEIAN_LINES.chores のまま。その日の3件の選び方も、今の版と同じ計算
   宿の同居人の使い（YADO）は、宿で朝まで休んだ時に、日に一度頼まれる（yado.js） */
const PER_DAY = 3,
  KEY = 'heian2-tsukai';
export const YADO = {
  rajo: { from: 'yado:rajo', who: '流れ者', to: 'shakyosei', item: '経の切れ端', ask: '門の下で経の切れ端を拾うた。東寺のあたりの写経生のものだろう。返してやってくれんか', thanks: 'ああ、これは私の……！ 風に飛ばされたのです。かたじけない' },
  ichi: { from: 'yado:ichi', who: '人夫', to: 'ichitsukasa', item: '荷の数の書付', ask: '市司さまに、今朝揚げた荷の数の書付を届けてくれ。われらは字が書けんが、数は確かだ', thanks: '人夫小屋からか。……ふむ、俵の数は合うておる。ご苦労' },
  tei: { from: 'yado:tei', who: '家司', to: 'kamiya', item: '家司の文', ask: '紙屋院の紙麻呂どのに、この文を届けてくだされ。若君の凧の紙のことでな', thanks: '家司どのからか。凧の紙だな。よし、薄くて丈夫なのを取っておこう' },
};
let S = { day: null, picked: [], prev: [], carry: null, done: [], yado: {}, n: 0, ...JSON.parse(saves.getItem(KEY) || '{}') },
  L = null,
  people = new Map(), // id → 今の版の人のデータ
  here = new Set(); // 新しい土台にもいる人
const save = () => saves.setItem(KEY, JSON.stringify(S)),
  key = (c) => c.from + '>' + c.to + '|' + c.item,
  all = () => [...L.chores, ...Object.values(YADO)],
  find = (k) => all().find((c) => key(c) === k) || null,
  name = (id) => people.get(id)?.name || id;

export function load(lines, world) {
  L = lines;
  people = new Map(L.people.map((p) => [p.id, p]));
  here = new Set(world.people.map((p) => p.id));
  roll();
  talk.offer(offer);
  badge();
}
const dayOK = (c) => {
  const n = clock.now();
  if (c.mk && !clock.word(c.mk === 'west' ? 'west' : 'east')) return false;
  if ((c.season && n.season !== c.season) || (c.month && n.month !== c.month)) return false;
  if (c.gate && quest.cond('gate:' + c.gate) !== true) return false;
  return quest.timeOK({ era: c.era, from: c.fromDay, until: c.until }) && here.has(c.from) && here.has(c.to);
};
function roll() {
  const day = clock.now().day;
  if (S.day === day) return;
  const prev = S.day === day - 1 ? S.picked : [];
  let seed = (day * 2654435761) >>> 0;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0), seed / 4294967296),
    ok = L.chores.filter((c) => dayOK(c)),
    fresh = ok.filter((c) => !prev.includes(key(c))),
    pool = (fresh.length >= PER_DAY ? fresh : ok).slice(),
    picked = [],
    froms = new Set();
  while (pool.length && picked.length < PER_DAY) {
    const c = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
    if (froms.has(c.from)) continue;
    froms.add(c.from);
    picked.push(key(c));
  }
  Object.assign(S, { day, picked, prev, done: [], carry: S.carry && find(S.carry) ? S.carry : null });
  save();
}
bus.on('day', () => L && roll());
const hourOK = (c) => !c.h || (clock.now().hour >= c.h[0] && clock.now().hour < c.h[1]);
const today = () => S.picked.map(find).filter((c) => c && !S.done.includes(key(c)));

function take(c) {
  S.carry = key(c);
  save();
  badge();
  bus.emit('notice', { t: `預かった：${c.item}` });
}
function offer(p) {
  if (!p.id || p.setpiece || !L) return null;
  roll();
  const c = S.carry && find(S.carry);
  if (c?.to === p.id) return { label: `${c.item}を届けに来た`, node: () => give(p, c) };
  if (c?.from === p.id)
    return {
      label: 'やはり、使いには行けない',
      node: () => {
        S.carry = null;
        save();
        badge();
        talk.begin(p, { id: 'tsukai', title: p.name, start: 's', nodes: { s: { t: 'そうか。……ほかの者に頼むとしよう', end: true } } });
      },
    };
  if (c) return null;
  const q = today().find((c) => c.from === p.id && hourOK(c));
  return q && { label: '何か届ける物は？', node: { t: q.ask, c: [['行ってくる', () => take(q)], ['また今度', '$end']] } };
}
function give(p, c) {
  S.carry = null;
  S.done.push(key(c));
  hito.add(c.from, 1);
  hito.add(c.to, 1);
  S.n++;
  save();
  badge();
  const to = people.get(c.to),
    office = /(官|省|寮|司|府|将|大夫|蔵人|史生|舎人|納言|参議|大臣)/.test((to?.model || '') + (to?.name || ''));
  talk.begin(p, { id: 'tsukai', title: p.name, start: 's', nodes: { s: { t: c.thanks, give: office ? '布' : '米', end: true } } });
}
// 宿で朝まで休んだあと、同居人が頼む。p＝話す相手の形（yado.js が作る）
export function morning(id, p) {
  const c = YADO[id],
    day = clock.now().day;
  if (!L || !c || S.carry || S.done.includes(key(c)) || S.yado[id] === day || (day * 7 + id.length) % 3 === 2 || !here.has(c.to)) return false;
  S.yado[id] = day;
  save();
  talk.begin({ ...p, who: c.who, name: c.who }, { id: 'tsukai', title: c.who, start: 's', nodes: { s: { t: c.ask, c: [['行ってくる', () => take(c)], ['また今度', '$end']] } } });
  return true;
}

// 預かっている物の札。題字の下に出す
const tag = document.createElement('p');
tag.id = 'tsukai';
tag.setAttribute('aria-live', 'polite');
$('era').after(tag);
function badge() {
  const c = L && S.carry && find(S.carry);
  tag.textContent = c ? `${c.item} → ${name(c.to)}` : '';
}
// 頼みごとの一覧（questlist.js）用
export const carrying = () => (L && S.carry ? find(S.carry) : null);
export const asking = () => (L ? (roll(), S.carry ? [] : today().filter(hourOK)) : []);
export const info = () => ({ ...S, picked: S.picked.map(find).map((c) => c && [c.from, c.to, c.item, c.h || null]) });
