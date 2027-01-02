import { THREE, floor, hypot, hash } from '../core/core.js';
import { TALK } from '../core/ledger.js';
import { wallAt } from '../world/solid.js';
import { walkAt } from '../people/day.js';
import { aside, clockOf, indoors, standY, cowers, dancing } from '../people/body.js';
import * as cast from '../people/cast.js';
import * as street from '../people/street.js';
import * as clock from '../environment/clock.js';
import * as quest from './quest.js';
import * as hito from './hito.js';
import * as bus from '../core/bus.js';
import * as talk from './talk.js';
import * as kishitsu from './kishitsu.js';
import * as eigo from '../core/eigo.js';
import * as itonami from '../people/itonami.js';
/* 町の声と、近くの人の反応。だれが・どこで・いつ・何を言うかを選ぶだけで、描くのは talk.js の bubble()。
   台詞は今の版の HEIAN_LINES の say（ひとこと）と talk（立ち話）を、元のまま使う。選び方も今の版と同じ考え方
   （場所の近さ → 条件の合う台詞 → まだ聞いていないもの）。長さは今の版の 0.1m 単位を m に直してある。
   条件（東市の日・雨・花の頃…）は quest.cond → clock.word が、時期（段・年月日）は quest.timeOK が答える */
export const VOICE = {
  reach: 75, // この中の人が話す(m)
  near: 25, // こちらに気づいて話す(m)
  close: 5, // ここまで寄ると、すぐ声をかけてくる(m)
  scan: 400, // 人を集め直す間(ms)
  spawn: 2000, // 次の声までの間(ms)
  again: [20, 34], // 同じ人が次に話すまで(秒)
  pair: 6, // 立ち話をする2人の間(m)
  talk: 0.2, // 立ち話になる割合
};

const { bucket } = quest;
// 文の中の言葉から、言ってよい時間帯を決める（今の版の HEIAN_SPEECH_TIME_WORDS と同じ）
const WORDS = [
  [/今朝|お早う|朝のうち|朝の鐘|朝餉|夜明け/, ['dawn', 'morning']],
  [/昼寝|日が高|昼の鐘|昼飯|日差し/, ['morning', 'noon', 'afternoon']],
  [/日が暮れ|日暮れ|夕餉|夕方|塒|日が傾/, ['afternoon', 'dusk']],
  [/夜更け|寝ましょう|寝よう|もう寝る|この刻限|灯を持って|星が|望の夜|今夜|今宵|夜の|夜番|昨夜は眠/, ['dusk', 'night']],
];
const whenOK = (s, b) => {
  if (s.when) return [].concat(s.when).includes(b);
  const t = s.t || s.lines[0][1],
    w = WORDS.find(([re]) => re.test(t));
  return !w || w[1].includes(b);
};

// 条件。robot は「歩いている自分（鉄の童）に気づいた」で、近くの人だけ。ほかは会話と同じ（知らない語があれば、その台詞は出さない）
// waiting（門前で主人を待っている）・kugyo（主人のいる車の供）は、街路の人々（people/street.js）の人が自分で答える
const danceOf = (p) => {
  if (!p.pos) return false; // 噂・夕占の声（その場にいない人の言葉）
  const v = p.pos(),
    o = p.body?.walk?.[2] ?? itonami.byKey(p.key)?.seed;
  return o != null && dancing(o, v.x, v.z);
};
// odoriSelf＝つられて踊っている本人、odoriMiru＝それを見ている人、fueSelf＝笙や篳篥で加わった人（別に作った人なので shigusa.js が受け持ち、町の声には出ない）
const OWN = { odoriSelf: danceOf, odoriMiru: (p) => quest.cond('odori', {}) === true && !danceOf(p), fueSelf: () => false, waiting: (p) => p.waiting, kugyo: (p) => p.master, passingCart: (p) => p.master && !p.lord && !p.waiting, kugyoWait: (p) => p.master && p.waiting };
const cond = (c, at, hour, p) => {
  const words = String(c || '').split('&').map((w) => w.trim()).filter(Boolean);
  if (words.some((w) => OWN[w] && !OWN[w](p))) return false;
  return world(words.filter((w) => !OWN[w]).join('&'), at, hour, p);
};
const world = (c, at, hour, p) => !c || !(/(^|&)\s*robot(Tin|Maru|Spider)?\s*(&|$)/.test(c) && p.d >= VOICE.near) && quest.cond(c, { hour, who: p.key, place: at }) === true;

// ── 場所の印 ──
const ALIAS = { suzakuRoad: 'suzaku', daigokudenWalk: 'daigokuden', burakudenWalk: 'burakuin', dairiWalk: 'dairi', otenmonWalk: 'otenmon', onmyoryo: 'onmyo' },
  WIDE = /^(street|daidairi|sakyo|ukyo|kitabe|minamibe|kamo|soshi)$/,
  rank = (a) => (a === 'any' ? 0 : WIDE.test(a) ? 1 : 2);
// 敷地の広い所は、中にいれば必ずその印（x, z, 幅の半分, 奥行きの半分）
const SITES = { eastMarket: [728, 3299, 120, 120], westMarket: [-728, 3299, 120, 120], toji: [436, 4250, 127, 256], saiji: [-436, 4250, 127, 256] };
let SPOTS = [],
  SHIRUSHI = { rects: [], rounds: [] }; // 役所の敷地・公卿の邸・辻の祠・双六の盤など（data/shirushi.json は tools/export_shirushi.mjs）
export const mark = (d) => (SHIRUSHI = d);
// hour を渡すと、その時刻だけの印（双六・蹴鞠）も付く。立っている所が変わらない人は、時刻なしで一度だけ引く
export function tagsAt(x, z, hour) {
  const t = new Set(['any']),
    palace = Math.abs(x) < 563 && Math.abs(z) < 690;
  t.add(palace ? 'daidairi' : 'street');
  if (Math.abs(x) < 45 && z > 690 && z < 4540) t.add('suzaku');
  if (hypot(x, z - 686) < 70) t.add('suzakumon');
  if (!palace) {
    t.add(x < 0 ? 'ukyo' : 'sakyo');
    if (z < 1400) t.add('kitabe');
    if (z > 3100) t.add('minamibe');
    if (x > 2050) t.add('kamo');
  }
  if (z > 4555) t.add('south');
  for (const id in SITES) if (Math.abs(x - SITES[id][0]) < SITES[id][2] && Math.abs(z - SITES[id][1]) < SITES[id][3]) t.add(id);
  for (const [names, cx, cz, w, d] of SHIRUSHI.rects) if (Math.abs(x - cx) < w && Math.abs(z - cz) < d) for (const n of names) t.add(n);
  for (const [n, cx, cz, r, from, to] of SHIRUSHI.rounds) if (hypot(x - cx, z - cz) < r && (from == null || (hour >= from && hour < to))) t.add(n);
  let best = null,
    bd = 110;
  for (const s of SPOTS) {
    const d = hypot(s.x - x, s.z - z);
    if (d < bd) (bd = d), (best = s);
  }
  if (best) t.add(best.id);
  return t;
}
const atHit = (s, tags) => {
  let best = null;
  for (const a of [].concat(s.at)) if (tags.has(a) && (best == null || rank(a) > rank(best))) best = a;
  return best;
};

// ── 話す人 ──
// 役ごとに、借りてよい台詞の役（今の版の HEIAN_SPEECH_WHO）。名前のある人の細かい役もここで近い役に寄せる
const WHO = {
  庶民: ['庶民', '家司', '旅人'],
  女: ['女', '庶民', '女房'],
  客: ['客', '庶民'],
  人夫: ['人夫', '庶民'],
  旅人: ['旅人', '庶民'],
  行商: ['行商', '庶民'],
  従者: ['従者', '庶民'],
  牛飼童: ['牛飼童', '童'],
};
let L = null,
  walkers = [],
  cands = [],
  SAY = {}, // 役 → 台詞
  LIFE = {}; // 仕草 → その仕草の人だけの台詞（people/itonami.js）
// ほかのファイルが、近くにいる人を足す口。f(届く距離) → [{ key, who, name, life, pos(), hidden() }]
const extras = [];
export const more = (f) => extras.push(f);
const heard = new Map(), // 文 → 聞いた回数
  recent = [],
  rest = new Map(), // 人 → 次に話してよい時
  met = new Set(), // すぐ声をかけてきた人
  live = [], // 出ている町の声 { until, p }
  chats = []; // 進んでいる立ち話 { lines, who:[人], i, next }
let scanned = -1e9,
  spoke = 0;

// crowd＝people/life.js の通行人 { 官:[…], 庶:[…], 女:[…] }
export function load(lines, places, crowd) {
  L = lines;
  SPOTS = Object.entries(places)
    .filter(([id, p]) => !/^(watch|fixed|overview)/.test(id) && Number.isFinite(p.x) && !['daidairi', 'suzaku'].includes(id))
    .map(([id, p]) => ({ id: ALIAS[id] || id, x: p.x, z: p.z }));
  // 決まった仕草の人だけの台詞（life）は LIFE へ。顔のある人だけの台詞は kishitsu.js が出す
  const moved = (kishitsu.load(L), kishitsu.moved());
  SAY = {};
  LIFE = {};
  const makeWay = { at:'any', who:'従者', if:'passingCart', t:'道を開けよ、お車のお通りだ' };
  for (const s of [...L.say, makeWay]) {
    if (moved.has(s.t)) continue;
    if (s.life != null) for (const k of [].concat(s.life)) (LIFE[k] ||= []).push(s);
    if (s.life != null) continue;
    for (const w of [].concat(s.who)) (SAY[w] ||= []).push(s);
  }
  walkers = [];
  for (const look in crowd)
    crowd[look].forEach((o, i) => {
      const r = hash(o.x, o.z, 5),
        kid = look === '童' || (look === '女' && o.s < 0.9);
      walkers.push({ o, look, r, kid, key: 'w' + look + i, v: new THREE.Vector3(), reach: (o.walk[1] / 2 + o.walk[3]) * o.s + 1 });
    });
}
const roleOf = (w, tags) => {
  if (w.o.who) return w.o.who; // 市の売り子
  if (w.kid) return '童';
  if (w.look !== '庶') return w.look === '官' ? '官人' : '女';
  const m = ['eastMarket', 'westMarket'].find((a) => tags.has(a));
  if (m && (clock.word('open', m) || clock.word('closing', m))) return '客'; // 市が開いている間だけ
  if (w.r < 0.25) return '人夫';
  return w.r > 0.8 && (tags.has('rajomon') || tags.has('suzaku')) ? '旅人' : '庶民';
};
// 歩いている人は、行く手にこちらがいると脇へよける。materials.js の「人」の頂点シェーダーと同じ式（片方を直したら、もう片方も直す）
const step = (a, b, x) => ((x = Math.min(1, Math.max(0, (x - a) / (b - a)))), x * x * (3 - 2 * x));
const place = (w) => {
  const q = walkAt(w.o, clockOf(w.o));
  if (w.o.walk[0] > 0.01) aside(q, w.o.cart != null);
  return w.v.set(q.x, standY(q.x, q.z), q.z);
};
function collect(eye) {
  cands = [];
  for (const w of walkers) {
    if (hypot(w.o.x - eye.x, w.o.z - eye.z) > VOICE.reach + w.reach || indoors(w.o)) continue;
    const v = place(w),
      d = hypot(v.x - eye.x, v.z - eye.z);
    if (d > VOICE.reach) continue;
    const tags = tagsAt(v.x, v.z, clock.now().hour);
    cands.push((w.p = Object.assign(w.p || { key: w.key, pos: () => place(w), hidden: () => indoors(w.o) || (cowers(w.v.x, w.v.z)), body: w.o }, { d, tags, who: roleOf(w, tags), female: w.look === '女', ware: w.o.ware })));
    w.p.name = w.p.who === '庶民' ? '町の人' : w.p.who;
  }
  // 街路の人々（検非違使・人夫・行商・牛車のお供）
  for (const p of street.folk(VOICE.reach)) {
    const v = p.pos();
    p.d = hypot(v.x - eye.x, v.z - eye.z);
    if (p.d > VOICE.reach) continue;
    p.tags = tagsAt(v.x, v.z, clock.now().hour);
    const h = clock.now().hour;
    if (p.id) p.doing = h >= 5 && h < 11 ? '朝' : h >= 11 && h < 16 ? '昼' : h >= 16 && h < 19 ? '夕' : '夜';
    cands.push(p);
  }
  // 町で働く人・遊ぶ童
  for (const f of extras)
    for (const p of f(VOICE.reach)) {
      const v = p.pos();
      p.d = hypot(v.x - eye.x, v.z - eye.z);
      if (p.d > VOICE.reach) continue;
      p.tags = tagsAt(v.x, v.z, clock.now().hour);
      cands.push(p);
    }
  for (const n of cast.near) {
    if (n.d > VOICE.reach || n.now.doing === '寝る') continue;
    const tags = tagsAt(n.now.x, n.now.z, clock.now().hour);
    if (n.now.place) tags.add(ALIAS[n.now.place] || n.now.place);
    const id = n.p.id,
      v = new THREE.Vector3(n.now.x, n.y, n.now.z);
    cands.push({
      key: id,
      id,
      who: n.p.who,
      doing: n.now.doing,
      d: n.d,
      tags,
      pos: () => {
        const m = cast.near.find((q) => q.p.id === id);
        return m ? v.set(m.now.x, m.y, m.now.z) : v;
      },
      hidden: () => !cast.near.some((q) => q.p.id === id),
    });
  }
  kishitsu.assign(cands, tagsAt(eye.x, eye.z, clock.now().hour), clock.now().day);
}

// ── 選ぶ ──
const fresh = (t) => (recent.includes(t) ? 0.04 : 1) / (1 + (heard.get(t) || 0)) ** 2;
function weighted(list, w) {
  let sum = 0;
  const acc = list.map((q) => (sum += w(q)));
  if (!(sum > 0)) return null;
  const r = Math.random() * sum;
  return list[Math.max(0, acc.findIndex((x) => x >= r))];
}
// 名前のある人：その人の「していること」の台詞。こちらに気づく近さなら、名乗りを順に
function charLine(p) {
  const c = L.people.find((q) => q.id === p.id);
  if (!c) return null;
  const t = p.d < VOICE.near / 2 && hito.near(p.id);
  if (t) return t;
  const ls = c.lines?.[p.doing];
  const free = (ls || []).filter((t) => !recent.includes(t));
  return free.length ? weighted(free, fresh) : null; // 言うことを言い終えた人は、しばらく黙る
}
// 売り子は、自分の店の品の台詞だけ
// 「檳榔毛のお車」の台詞は、その車の供だけ
const sells = (p, s) => kishitsu.suits(p, s) && (!s.t?.includes('{master}') || !!p.lord) && (!/檳榔毛のお車/.test(s.t || '') || !/牛飼童|従者/.test(p.who) || p.biro) && goodsOK(p, s);
const goodsOK = (p, s) => p.who !== '売り子' || !s.ware || [].concat(s.ware).some((w) => [].concat(p.ware || []).includes(w));
export function lineFor(p, hour, only) {
  const b = bucket(hour);
  let pool = [];
  if (!only) {
    const t = kishitsu.line(p, recent, (c, at) => cond(c, at, hour, p), (s) => whenOK(s, b));
    if (t) return t;
  }
  // 仕事をしている人は、まずその仕事の台詞から
  if (p.life && !only && Math.random() < 0.75) {
    const own = (LIFE[p.life] || []).filter((s) => [].concat(s.who).some((w) => (WHO[p.who] || [p.who]).includes(w)) && kishitsu.suits(p, s) && whenOK(s, b) && quest.timeOK(s, hour) && atHit(s, p.tags) != null && cond(s.if, atHit(s, p.tags), hour, p));
    const s = weighted(own.filter((q) => !recent.includes(q.t)), (q) => fresh(q.t));
    if (s) return s.t;
  }
  for (const w of WHO[p.who] || [p.who])
    for (const s of SAY[w] || []) {
      if (only && s.if !== only) continue;
      if (!sells(p, s)) continue;
      if (!whenOK(s, b) || !quest.timeOK(s, hour)) continue;
      const at = atHit(s, p.tags);
      if (at != null && cond(s.if, at, hour, p)) pool.push([s, rank(at)]);
    }
  const fresher = pool.filter(([s]) => !recent.includes(s.t)); // さっき聞いた文は、ほかに無いときだけ
  if (fresher.length) pool = fresher;
  if (!pool.length) return null;
  // その場所だけの台詞を6割、広い場所の台詞を残り
  const groups = [2, 1, 0].map((r) => pool.filter((q) => q[1] === r)).filter((g) => g.length),
    g = groups[Math.random() < 0.6 || groups.length < 2 ? 0 : 1 + floor(Math.random() * (groups.length - 1))];
  const s = weighted(g, ([s]) => fresh(s.t) * kishitsu.weight(p, s) * (s.if ? 3 : 1) * (s.when ? 4 : 1) * (s.if === 'robot' && !met.has(p.key) ? 4 : /^robot(Maru|Spider)$/.test(s.if) ? 1.6 : 1));
  if (s?.[0].if === 'robot') met.add(p.key);
  return s && (p.lord ? eigo.fill(s[0].t, { master: p.lord }) : s[0].t);
}

// ── 出す ──
const V = new THREE.Vector3();
const screen = (p, cam) => {
  V.copy(p.pos()).y += 2;
  V.project(cam);
  return V.z > 1 || Math.abs(V.x) > 0.92 || Math.abs(V.y) > 0.85 ? null : [(V.x * 0.5 + 0.5) * innerWidth, (-V.y * 0.5 + 0.5) * innerHeight];
};
// 間に壁があると、壁の向こうの声になるので出さない（床の表で、目から相手まで1mごとに見る）
const seen = (p, eye) => {
  const v = p.pos(),
    n = floor(hypot(v.x - eye.x, v.z - eye.z));
  for (let i = 1; i < n; i++) if (wallAt(eye.x + ((v.x - eye.x) * i) / n, eye.z + ((v.z - eye.z) * i) / n)) return false;
  return true;
};
const free = (p, cam, eye) => {
  if (p.hidden()) return false;
  const a = screen(p, cam);
  const q = a && talk.bodyBox(eye, cam);
  if (q && a[1] > q[2] && a[1] < q[3] && Math.abs(a[0] - (q[0] + q[1]) / 2) < (q[1] - q[0]) * 0.4) return false; // ロボットの真うしろの声は、ほとんど隠れて読めない
  const edge = Math.min(100, innerWidth * 0.13); // 吹き出しが画面の端で切れない所にいる人だけ
  return !!a && a[0] > edge && a[0] < innerWidth - edge && live.every((b) => b.p === p || !b.at || Math.abs(b.at[0] - a[0]) > Math.min(210, innerWidth * 0.28) || Math.abs(b.at[1] - a[1]) > 46) && seen(p, eye);
};
function speak(p, t, now, cam) {
  if (live.some((b) => b.t === t && b.p !== p)) return; // 同じ言葉を、二人から同時に出さない
  if (talk.voice().max) talk.bubble(p, t, kishitsu.nameOf(p)); // 「出さない」でも、声は聞こえたことにする（噂や手がかりは残る）
  bus.emit('heard', { t, who: p.name || p.who });
  heard.set(t, (heard.get(t) || 0) + 1);
  recent.push(t);
  if (recent.length > 120) recent.shift();
  live.push({ p, t, until: now + Math.min(TALK.bubbleSec, 2.2 + t.length * 0.11) * 1000, at: screen(p, cam) });
  const [a, b] = VOICE.again;
  rest.set(p.key, now + (a + Math.random() * (b - a)) * 1000 * (talk.voice().max > 1 ? 0.15 : 1)); // にぎやかな時は、同じ人も早くまた話す
  spoke = now;
  last.push({ n: ++total, t });
  if (last.length > 20) last.shift();
  log.push({ who: p.who, key: p.key, d: p.d, t });
  if (log.length > 200) log.shift();
}
export const log = []; // 検査用：話した人と文

function chat(now, hour, ok) {
  const b = bucket(hour);
  const list = L.talk
    .filter((t) => whenOK(t, b) && quest.timeOK(t, hour) && !recent.includes(t.lines[0][1]))
    .map((t) => [t, Math.random() * fresh(t.lines[0][1]) * (/^(any|street)$/.test(t.at) ? 1 : 2)])
    .sort((a, b) => b[1] - a[1]);
  const can = (p, w) => !p.id && (WHO[p.who] || [p.who]).includes(w);
  const goods = (p, t, w) => can(p, w) && sells(p, t);
  for (const [t] of list) {
    for (const a of ok) {
      const at = goods(a, t, t.who[0]) ? atHit(t, a.tags) : null;
      if (at == null || !cond(t.if, at, hour, a)) continue;
      const who = [a];
      for (let i = 1; i < t.who.length; i++) {
        const q = ok.find((q) => !who.includes(q) && goods(q, t, t.who[i]) && q.pos().distanceTo(V.copy(a.pos())) < VOICE.pair * (i > 1 ? 1.5 : 1));
        if (!q) break;
        who.push(q);
      }
      if (who.length < t.who.length) continue;
      log.push({ chat: t.who.join('と') });
      chats.push({ lines: t.lines, who, i: 0, next: now });
      return true;
    }
  }
  return false;
}
// 話しかけられる通行人（talk.js が、手の届く所だけ見る）。台詞が無いときのひとことも、ここから出す
export const around = () => cands; // 近い順の、声の届く人（hyakki.js）
// 名前のある人どうしの、決まった立ち話を始める（story/hibi.js）。みんなが画面の中にいて、ほかに立ち話が無ければ true
export function among(ids, lines, now, cam) {
  const who = ids.map((id) => cands.find((p) => p.id === id));
  if (chats.length || who.some((p) => !p || p.hidden() || !screen(p, cam) || live.some((b) => b.p === p))) return false;
  chats.push({ lines, who, i: 0, next: now });
  return true;
}
// (x, z) のまわりの、道を歩く人（shigusa.js）
export const walkersNear = (x, z, r) => walkers.filter((w) => hypot(w.o.x - x, w.o.z - z) < r).map((w) => w.o);
export const passers = () => cands.filter((p) => (!p.id || p.folk) && p.d < 12);
export const remark = (p) => (p.data?.says ? p.data.says[floor(Math.random() * p.data.says.length)] : lineFor(p, clock.now().hour));
// 夕占（uranai.js）用：これまでに出た声の数、それより後に出た最初の声、だれも話さない時に耳へ入る声
let total = 0,
  last = [];
export const said = () => total;
export const after = (n) => last.find((q) => q.n > n)?.t || null;
export function overhear(eye) {
  const near = cands.filter((p) => !p.id && p.d < 45).sort((a, b) => a.d - b.d);
  for (const p of [...near, { who: '庶民', key: 'yuura', tags: tagsAt(eye.x, eye.z, clock.now().hour) }]) {
    const t = lineFor(p, clock.now().hour);
    if (t) return t;
  }
  return null;
}
export const rolesOf = (who) => WHO[who] || [who];
export function tick(now, eye, cam) {
  if (!L || eye.fly) return;
  if (now - scanned > VOICE.scan) {
    scanned = now;
    collect(eye);
  }
  for (let i = live.length - 1; i >= 0; i--) if (now > live[i].until) live.splice(i, 1);
  if (talk.isOpen()) return void (chats.length = 0); // 話を聞いている間は、まわりは黙る
  // 進んでいる立ち話
  for (let i = chats.length - 1; i >= 0; i--) {
    const c = chats[i];
    if (now < c.next) continue;
    const l = c.lines[c.i++],
      p = l && c.who[l[0]];
    if (!p || p.hidden() || !screen(p, cam)) {
      chats.splice(i, 1);
      continue;
    }
    speak(p, l[1], now, cam);
    c.next = now + Math.min(TALK.bubbleSec, 2.2 + l[1].length * 0.09) * 1000;
  }
  if (chats.length && talk.voice().max < 2) return; // にぎやかな時は、立ち話のそばで、ほかの人の声もする
  const e = clock.now().hour,
    ok = (q) => (rest.get(q.key) || 0) < now && !chats.some((c) => c.who.includes(q)) && free(q, cam, eye);
  // 近くまで寄った人は、間をおかずに声をかけてくる（1人1回）
  if (now - spoke > (talk.voice().gap > 1 ? 6000 : 700) && live.length < talk.voice().max + (talk.voice().max > 1 ? 1 : 0)) {
    const p = cands.find((q) => !q.id && !met.has(q.key) && q.pos().distanceTo(V.set(eye.x, q.pos().y, eye.z)) < VOICE.close && ok(q));
    if (p) {
      const t = lineFor(p, e, 'robot');
      met.add(p.key);
      if (t) return speak(p, t, now, cam);
    }
  }
  if (live.length >= Math.max(1, talk.voice().max) || now - spoke < VOICE.spawn * talk.voice().gap || (eye.step && !eye.low)) return; // 飛んでいる間・屋根の上には、町の話し声は届かない
  const list = cands.filter(ok);
  if (!list.length) return;
  const named = list.filter((q) => q.id).sort((a, b) => a.d - b.d)[0];
  if (named && Math.random() < 0.7) {
    const t = charLine(named);
    if (t) return speak(named, t, now, cam);
  }
  if (chats.length < 2 && Math.random() < VOICE.talk && chat(now, e, list)) return;
  const p = weighted(
      list.filter((q) => !q.id),
      (q) => 1 / (q.d + 12),
    ),
    t = p && lineFor(p, e);
  if (t) speak(p, t, now, cam);
  else if (p) rest.set(p.key, now + 2500);
}
