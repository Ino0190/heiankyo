import * as eigo from '../core/eigo.js';
import { sin, cos, PI, hypot, floor } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import { U } from '../environment/air.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
import * as voices from './voices.js';
import * as questlist from './questlist.js';
/* 名のある人との会話：決まった会話が無い時に、身の上・近ごろ見たもの・望み・知り合い・言い伝えを聞ける。
   話題（HEIAN_KB の75個）は「○○のこと、知ってる？」と聞く。人によって知っている深さと言い分が違い、知らない人は、知っていそうな人の名を教える
   会えば会うほどなじみになり、かけてくれる言葉と、一日に聞ける話の数が増える
   会話の形・言い回し・数は、今の版の heianCharDialog・heianDialogFn・heianKb…・heian-director.js のまま。話の中身は今の版の台詞の一覧（L.people）から取る
   保存は heian2-hito { intro:{名乗りをどこまで聞いたか}, kb:{話題:深さ}, naji:{なじみ}, day, used:{今日聞いた数} } */
const KEY = 'heian2-hito',
  S = { intro: {}, kb: {}, naji: {}, day: 0, used: {}, ...JSON.parse(localStorage.getItem(KEY) || '{}') },
  save = () => localStorage.setItem(KEY, JSON.stringify(S));
let L = null,
  places = {},
  eye = null;
const who = (id) => L.people.find((q) => q.id === id),
  rnd = (a) => a[floor(Math.random() * a.length)];
// 前に聞いた文ほど、出にくくする
const told = new Map(),
  fresh = (a, f = (t) => t) => {
    const w = a.map((t) => 1 / (1 + (told.get(f(t)) || 0)) ** 2);
    let r = Math.random() * w.reduce((p, q) => p + q, 0),
      i = 0;
    while (i < a.length - 1 && (r -= w[i]) > 0) i++;
    const t = f(a[i]);
    told.set(t, (told.get(t) || 0) + 1);
    return t;
  };

// ── なじみ ──
const rec = (id) => (S.naji[id] ||= { p: 0, last: 0, met: 0, talk: 0, line: 0, away: false });
const RAW = [1, 3, 6, 10, 15]; // なじみの点 → 段
export function level(id) {
  const n = RAW.filter((v) => rec(id).p >= v).length,
    il = who(id)?.intro?.length || 0;
  return il && (S.intro[id] || 0) < il ? Math.min(n, 2) : n;
}
function meet(id, talked) {
  const r = rec(id),
    d = clock.now().day;
  if (r.last && d > r.last) r.away = d - r.last >= 7;
  if (r.met !== d) (r.p += 0.25), (r.met = d);
  if (talked && r.talk !== d) (r.p += 0.5), (r.talk = d);
  r.last = d;
  save();
}
export const roleOf = (id) => who(id)?.who || '庶民';
export const leftOf = (p) => left(p);
export const add = (id, p) => ((rec(id).p += p), save()); // 使いを果たすと、なじみになる（tsukai.js）
// なじみの人の、一日に一度のひとこと
function najimi(id) {
  const g = who(id)?.najimi,
    r = rec(id),
    d = clock.now().day;
  if (!g || r.line === d || (eigo.en && eigo.left(g.lv[0]))) return null; // なじみの挨拶は、まだ英訳が無い
  const n = level(id),
    t = r.away && g.away ? g.away : n ? g.lv[n - 1] : null;
  if (!t) return null;
  if (r.away) r.away = false;
  r.line = d;
  save();
  return t;
}
// 近くを通った時の声（voices.js）：まず名乗りを順に、済んだら、なじみのひとこと
export function near(id) {
  const c = who(id);
  if (!c) return null;
  meet(id);
  const k = S.intro[id] || 0;
  if (!c.intro?.[k]) return najimi(id);
  S.intro[id] = k + 1;
  save();
  return c.intro[k];
}

// ── 一日に聞ける話の数 ──
const CAP = [2, 2, 3, 4, 5, 5];
const left = (p) => {
  const d = clock.now().day;
  if (S.day !== d) (S.day = d), (S.used = {});
  return CAP[level(p.id)] - (S.used[p.id] || 0);
};
const use = (p) => (left(p), (S.used[p.id] = (S.used[p.id] || 0) + 1), save());
const TIRED = ['今日はこのへんにしておこう。また来なされ', 'ずいぶん話し込んでしもうた。続きはまた今度', '今日はもう、話すことが無いのう'];

// ── 共通の言葉 ──（今の版の heianDialogFn）
const DIRS = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'];
const LORE = /三代実録|日本紀略|続日本後紀|古今|伊勢物語|竹取|延喜式|菅家文草|江談抄|今昔|十訓抄|長谷雄草紙|説話|縁起|意見封事|御請来目録|亭子院歌合|応天門の変|御霊会|請雨|祈雨|撰集抄|本朝文粋/;
const at = (p) => p?.pos?.() || eye,
  ats = (s) => [].concat(s.at || []);
const spots = () => Object.entries(places).filter(([id]) => !/^(watch|fixed|overview)/.test(id));
function area(p) {
  const q = at(p);
  let best = null,
    bd = 140;
  for (const [, l] of spots()) if (hypot(l.x - q.x, l.z - q.z) < bd) (bd = hypot(l.x - q.x, l.z - q.z)), (best = l);
  const s = best?.about?.split('。')[0];
  return best ? `このあたりは${best.name}だ。${s ? s + '。' : ''}` : 'このあたりのことは、われもよう知らん';
}
function lore(p) {
  const all = L.say.filter((s) => s.n && !s.if && LORE.test(s.n) && ats(s).some((a) => a !== 'any' && a !== 'street')),
    cite = (s) => {
      const n = s.n.split('。')[0];
      return eigo.en && eigo.left(n) ? s.t : `${s.t}\n（${n}）`; // 英訳の無い出典は、英語の時は出さない
    },
    q = at(p),
    tags = voices.tagsAt(q.x, q.z),
    here = all.filter((s) => ats(s).some((a) => tags.has(a)) && !told.has(cite(s)));
  if (here.length) return fresh(here, cite);
  // ここの話が尽きたら、いちばん近い、話のある所のこと
  const far = spots()
    .filter(([id]) => !tags.has(id) && !tags.has(id.replace(/Walk$/, '')))
    .map(([id, l]) => [hypot(l.x - q.x, l.z - q.z), l, all.filter((s) => (ats(s).includes(id) || ats(s).includes(id.replace(/Walk$/, ''))) && !told.has(cite(s)))])
    .filter((o) => o[2].length)
    .sort((a, b) => a[0] - b[0])[0];
  return far ? `${far[1].name}の話だがな。${fresh(far[2], cite)}` : 'さて、この土地の言い伝えは、よう知らんのう';
}
let said = []; // 近ごろ言った6つは、続けて言わない
const say = (t) => ((said = [t, ...said].slice(0, 6)), t);
function rumor(p) {
  const q = at(p),
    tags = voices.tagsAt(q.x, q.z),
    w = p?.who || who(p?.id)?.who || '庶民',
    wide = /^(庶民|官人|女|僧|衛士|童|学生|女房|従者)$/.test(w) || p?.id ? w : /女/.test(w) ? '女' : '庶民', // 仕事の役（洗い女など）は、台詞がその仕事の話だけなので、噂は町の人として話す
    me = { ...p, who: wide, tags, life: null };
  for (let i = 0; i < 8; i++) {
    const t = talk.remarkOf(i < 4 ? me : { key: 'uwasa', who: '庶民', tags });
    if (t && !said.includes(t)) return say(t);
  }
  return '噂か…近ごろは静かなもんだ';
}
// 星：いま高さ9度より上にある星の話だけをする。[赤経（時）, 赤緯（度）] は900年頃のおよその値
const STAR = { 北斗: 0, 北極星: 0, 帝: 0, 房宿: [15.1, -25], 心宿: [15.5, -25], 尾宿: [15.9, -33], 箕宿: [17.2, -30], 斗宿: [17.8, -27], 織女: [18, 38], 河鼓: [18.9, 7], 天津: [19.9, 43], 室宿: [22.1, 9], 壁宿: [23.2, 9], 牛宿: [19.4, -17], 参宿: [4.7, -3], 弧矢: [6.3, -28], 南河: [6.7, 7], 北河: [6.6, 33], 井宿: [5.5, 23], 鬼宿: [7.6, 21], 軒轅: [9.2, 17], 軫宿: [11.3, -12], 角宿一: [12.5, -5], 大角: [13.4, 25], 貫索: [14.8, 31], 虚宿: [20.6, -10], 危宿: [21.2, -5], 北落師門: [22, -35], 昴: [2.7, 20], 畢宿五: [3.7, 14], 五車二: [4, 45], 天狼: [5.9, -16], 觜宿一: [4.6, 9], 星宿一: [8.6, -4], 翼宿一: [9.9, -12], 五帝座一: [10.9, 20] };
function hoshi() {
  const D = L.hoshiDay || [],
    { day, hour } = clock.now();
  if (U.uNight.value < 0.5) return rnd([D[0], D[3]]);
  if (clock.word('rain') || clock.word('snow')) return D[2];
  if (!clock.word('clear')) return D[1];
  const lst = hour + ((day + 37 - 265) / 365.25) * 24, // 通しの1日目は、いまの暦で2月のはじめ
    up = ([ra, de]) => sin((35 * PI) / 180) * sin((de * PI) / 180) + cos((35 * PI) / 180) * cos((de * PI) / 180) * cos(((lst - ra) * PI) / 12) > 0.15,
    ls = Object.entries(L.hoshiLore || {}).flatMap(([n, o]) => (STAR[n] === 0 || (STAR[n] && up(STAR[n])) ? o.t || [] : []));
  return ls.length ? fresh(ls) : D[1];
}
const WOMAN = /^(北の方|姫君|女房|乳母|女|売り子|塩売り|介添えの女|母)$/;
const office = (c) => /^(.+?)の[^（の]+（[^）]*説明役/.exec(c?.model || '')?.[1] || null;
const FN = {
  greet: (p) => say(talk.remarkOf(p) || rnd(['何か用か', 'おや、鉄の童か', 'どうなされた'])),
  area,
  lore,
  rumor,
  hoshi,
  omenDir() {
    const d = clock.now().day,
      a = (d * 5 + 3) % 8,
      b = (d * 3 + 6) % 8 === a ? (d * 3 + 7) % 8 : (d * 3 + 6) % 8;
    return `今日の吉方は${DIRS[a]}。${DIRS[b]}は塞がっておる。${DIRS[b]}へ行くなら、いったん別の家に泊まって方を違えなされ`;
  },
  omenImi: () => ['今日は物忌みの日だ。門を閉じ、客を入れず、簾に札を掛けて籠もりなされ', 0, 0, '物忌みには当たらぬが、夜の外歩きは慎まれよ'][clock.now().day % 6] || '今日は物忌みに当たらぬ。安心して出歩かれよ',
  omenHour() {
    const { hour: h } = clock.now();
    return `今日は${clock.label().date}、今は${clock.koku(h)}。${h < 6 ? 'まだ暗い。百鬼の行列に出会わぬよう' : h < 12 ? '出仕の刻限だ' : h < 17 ? '日のあるうちに用を済ませなされ' : '日が落ちた。灯を持って歩かれよ'}`;
  },
  market() {
    const e = clock.word('east');
    return `今日は${e ? '東市' : '西市'}の開く日だ。午の刻に開いて、日の入る前に鼓で閉まる。${e ? '西市は月の後半（十六日以降）に開く' : '東市は月の前半（一日〜十五日）に開く'}`;
  },
  hot: (p) => eigo.en ? 'ぼちぼちさ' : fresh(L.WARE_HOT?.[[].concat(p?.ware || [])[0]] || L.WARE_HOT?.['*'] || ['ぼちぼちさ']),
  charGreet(p) {
    const o = office(who(p.id));
    return najimi(p.id) || rnd(o ? [`ここは${o}の門前だ。何か聞きたいことでも？`, `おお、鉄の童。${o}のことなら話せるぞ`, `どうした。${o}に用か？`] : WOMAN.test(who(p.id).who) ? ['あら、鉄の童。', '何かご用？', 'まあ、また来たのね。'] : ['おお、また会うたな。', '何か聞きたいことでも？', 'どうした、鉄の童。']);
  },
  charOffice(p) {
    const c = who(p.id),
      o = office(c),
      l = [...(c.lines?.門前 || []), ...(c.lines?.帳 || []), ...(c.intro || []).filter((s) => s.includes(o) && !s.includes(c.name))];
    return l.length ? fresh([...new Set(l)]) : `ここは${o}だ`;
  },
  charIntro(p) {
    const c = who(p.id),
      k = S.intro[p.id] || 0;
    if (c.intro?.[k]) return (S.intro[p.id] = k + 1), save(), c.intro[k];
    const l = [...(c.story || '').split('。').filter(Boolean).map((s) => s + '。'), ...(c.recent || []).map((r) => `近ごろは、${r}…`), c.wants && `望みは、${c.wants}。`, c.from && `生まれは${c.from}。`, c.family && `家の者は、${c.family}。`, c.work && c.work.split('。')[0] + '。'].filter(Boolean);
    return l.length ? fresh(l) : '話はこれくらいだ';
  },
  charRecent: (p) => fresh(who(p.id).recent || ['特に無いのう'], (t) => `近ごろ見たもの？ ${t}…だな`),
  charWants: (p) => `望みか。${who(p.id).wants || '今日を無事に過ごすことよ'}`,
  charKnows: (p) => (Object.values(who(p.id).knows || {}).length ? fresh(Object.values(who(p.id).knows)) : '知り合いの話は、また今度な'),
};
for (const k in FN) quest.made('@' + k, FN[k]);

// ── ふだんの会話 ──
const BACK = ['ほかの話', '$start'],
  BYE = ['ではまた', 'bye'];
export function dialog(p) {
  const c = who(p.id);
  if (!c) return null;
  const node = (t, ...cs) => ({ t, c: [...cs, BACK, BYE], count: true }),
    o = office(c);
  return {
    id: 'char:' + p.id,
    title: p.name,
    house: c.axis?.house,
    start: 's',
    nodes: {
      s: { t: '@charGreet', c: [...(o ? [['この役所のことを聞く', 'office']] : []), ['身の上を聞く', 'story'], ['近ごろ見たものを聞く', 'recent'], ['望みを聞く', 'wants'], ['知り合いのことを聞く', 'knows'], ['この土地の言い伝えを聞く', 'lore'], BYE] },
      lore: node('@lore', ['ほかの言い伝え', 'lore']),
      office: node('@charOffice', ['もっと聞く', 'office']),
      story: node('@charIntro', ['もっと聞く', 'story']),
      recent: node('@charRecent'),
      wants: node('@charWants'),
      knows: node('@charKnows'),
      bye: { t: ['またな', '気をつけて行きなされ', 'またいつでも'], end: true },
    },
  };
}
// 話しすぎた日は、別れの言葉だけになる（talk.js が、節を出す前に聞く）
export const tired = (p, d, n) => p.id && n?.count && left(p) <= 0;
export const enough = (p) => (use(p), left(p) < 0);

// ── 話題 ── 聞き書き帳に ●○ で深さが残る
const KB = () => window.HEIAN_KB;
const ONLY = { beni: 'q:beni>=1&q:beni<9', red_tassel: 'q:bk_kogiku>=2&q:beni<9', yami_nie: 'q:yamiichi>=1&q:yamiichi<9' };
const known = new Map();
function knows(id) {
  if (!known.has(id)) {
    const h = (s) => [...s].reduce((v, c) => (v * 31 + c.charCodeAt(0)) >>> 0, 0),
      all = Object.keys(KB().TOPICS).map((t) => ({ t, d: KB().depth(id, t), r: h(id + '|' + t) })),
      deep = all.filter((x) => x.d >= 2).sort((a, b) => b.d - a.d || a.r - b.r).slice(0, 6),
      thin = all.filter((x) => x.d === 1).sort((a, b) => a.r - b.r).slice(0, 2);
    known.set(id, new Set([...deep, ...thin].slice(0, 8).map((x) => x.t)));
  }
  return known.get(id);
}
let asked = new Set();
bus.on('talk.start', ({ id }) => ((asked = new Set()), id && meet(id, true)));
function topics(p, n) {
  if (!KB() || !p.id || n <= 0 || left(p) <= 0) return [];
  return Object.entries(KB().TOPICS)
    .filter(([t]) => !asked.has(t) && (ONLY[t] ? quest.cond(ONLY[t]) === true : knows(p.id).has(t) || ((S.kb[t] || 0) > 0 && KB().depth(p.id, t) > (S.kb[t] || 0))))
    .map(([t, o]) => ({ t, o, v: (ONLY[t] ? 3 : 0) + KB().depth(p.id, t) + ((S.kb[t] || 0) < 3 ? 1 : 0) + Math.random() * 0.5 }))
    .sort((a, b) => b.v - a.v)
    .slice(0, n)
    .map(({ t, o }) => [`${o.label}のこと、知ってる？`, { make: () => ask(p, t) }]);
}
const dots = (n) => '●'.repeat(n) + '○'.repeat(3 - n);
function ask(p, t) {
  asked.add(t);
  use(p);
  const o = KB().TOPICS[t],
    a = KB().ask(p.id, t) || { depth: 0, text: 'さあ、知らんな' },
    was = S.kb[t] || 0,
    ref = a.refer && who(a.refer);
  if (a.depth > was) (S.kb[t] = a.depth), save();
  const s = ref && questlist.whereIs(a.refer);
  return {
    t: a.text,
    sub: `聞き書き帳：${o.label} ${dots(Math.max(was, a.depth))}${a.tachiba ? `　${a.tachiba}の言い分` : ''}${a.guarded ? '　主家への義理で口が堅い' : ''}${a.depth && a.n ? `\n（${a.n}）` : ''}`,
    c: [...(s?.x != null ? [[`${ref.name}のいる所を見る`, () => bus.emit('chizu', { key: 'hito', open: true, name: ref.name, t: `${o.label}のことを知っていそうな人`, x: s.x, z: s.z, look: [s.x, s.z] })]] : []), ...topics(p, ref ? 1 : 2), BACK, ['ではまた', '$end']],
  };
}
// 聞き書き帳の「話題」の面（kikigaki.js）
export function heard() {
  if (!KB()) return [];
  return Object.entries(S.kb)
    .filter(([t]) => KB().TOPICS[t])
    .map(([t, d]) => ({ label: KB().TOPICS[t].label, dom: KB().DOM[KB().TOPICS[t].dom] || '', dots: dots(d), d, lines: [1, 2, 3].slice(0, d).map((i) => KB().TOPICS[t].v[i]).filter(Boolean) }));
}
export const count = () => (KB() ? Object.keys(KB().TOPICS).length : 0);
export function load(lines, p, e) {
  L = lines;
  [places, eye] = [p, e];
  talk.fallback(dialog, tired, enough, () => rnd(TIRED));
  talk.offer((q) => {
    if (!q.id || q.setpiece || !who(q.id) || office(who(q.id))) return null;
    const k = topics(q, 1)[0];
    return k && { label: k[0], node: k[1] };
  });
}
export const info = () => ({ kb: { ...S.kb }, naji: Object.fromEntries(Object.entries(S.naji).map(([k, r]) => [k, r.p])), used: S.used, topics: count() });
