import { saves } from '../core/save.js';
import { floor, hypot } from '../core/core.js';
import { kind } from '../core/yobina.js';
import * as eigo from '../core/eigo.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import * as itonami from '../people/itonami.js';
import * as talk from './talk.js';
import * as hito from './hito.js';
import * as kikigaki from './kikigaki.js';
import * as shiki from './shiki.js';
/* 町の人（名前のない人）との会話：身の上と家族、相づち、向こうからの問いかけ、「珍しい話を聞かせてくれ」
   身の上は、その人の印（key）と場所から決まるので、いつ聞いても同じ。近くの家の者どうしは、互いの名と、いま何をしているかを知っている
   文と決め方は、今の版の heianProfile・heianHouseBuild・heianTalkMore… と L.mibun・L.shopLife・L.talkMore のまま
   保存は heian2-machi { day, react, ask, tell }（一日に一度ずつ） */
const KEY = 'heian2-machi',
  S = { day: 0, react: {}, ask: {}, tell: {}, ...JSON.parse(saves.getItem(KEY) || '{}') },
  save = () => saves.setItem(KEY, JSON.stringify(S));
let L = null,
  places = {};
const rnd = (a) => a[floor(Math.random() * a.length)];
const today = () => {
  const d = clock.now().day;
  if (S.day !== d) Object.assign(S, { day: d, react: {}, ask: {}, tell: {} }), menu.clear();
};
// 身の上のある相手か（名のある人・置き物の場面の人・物語の人は、それぞれの会話を持つ）
const plain = (p) => !!p && !p.id && !p.setpiece && !p.hid && !p.open && !!p.key && !/怪しい者|旅の者|船頭/.test(p.who || '');
const keyOf = (p) => p.id || p.key;

// ── 決まった乱数 ──
const seed = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) (h ^= s.charCodeAt(i)), (h = Math.imul(h, 16777619));
  return h >>> 0;
};
const mix = (s, n) => {
  let h = Math.imul((s | 0) + n * 374761393, 668265263);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489917);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

// ── 家 ── 30m四方に住む人を、5人までずつ一つの家にまとめる
const CELL = 30,
  WORK = new Set('drill drillLead archer meal commute riceCarry riceCarryLoaded riceCarryEmpty riceCarryWait riceClerk riceRecv haul sakeStir sakeElder sakeYoung kuraban gateClerk stack unload potter weave sew sewRecv vend stall sugo raft saw hammer carry paper'.split(' ')),
  DOES = { wash: '洗濯しとる', cook: '煮炊きしとる', well: '水を汲んどる', play: '遊んどる', kid: '遊んどる', talk: '話し込んどる', sweep: '掃いとる', chop: '薪を割っとる', ash: '灰をかき出しとる', dry: '干し物をしとる', herb: '草を摘んどる', gaze: 'ぼんやりしとる', fish: '釣りをしとる' };
let homes = null; // その人 → 家
function build() {
  homes = new Map();
  const M = L.mibun,
    cells = new Map();
  for (const o of itonami.all()) {
    if (WORK.has(o.role) || o.servant || (o.type === '官' && !o.kid)) continue;
    const k = floor(o.x / CELL) + ',' + floor(o.z / CELL);
    cells.has(k) ? cells.get(k).push(o) : cells.set(k, [o]);
  }
  for (const [k, l] of cells) {
    l.sort((a, b) => a.x + a.z - (b.x + b.z));
    const near = [];
    for (let s = 0; s < l.length; s += 5) {
      const h = { mem: [], near };
      let wife = null,
        man = null;
      l.slice(s, s + 5).forEach((o, n) => {
        const f = o.type === '女',
          rel = o.kid ? 'ko' : o.elder ? 'oya' : f ? (wife ? 'imoto' : ((wife = o), 'tsuma')) : man ? 'ani' : ((man = o), 'otto'),
          pool = o.kid ? M.warawa : f ? M.onna : M.otoko;
        let j = floor(mix(seed(Math.round(o.x) + ',' + Math.round(o.z)), n + 1) * pool.length);
        for (let t = 0; t < pool.length && h.mem.some((q) => q.name === pool[j]); t++) j = (j + 1) % pool.length;
        h.mem.push({ o, rel, name: pool[j], f });
      });
      near.push(h);
      for (const m of h.mem) homes.set(m.o, h);
    }
  }
}

// ── 身の上 ──
const JO = [[-715, '一条'], [715.8, '二条'], [1259.9, '三条'], [1804.1, '四条'], [2348.3, '五条'], [2892.4, '六条'], [3436.6, '七条'], [3980.8, '八条'], [4525, '九条']],
  home = (x, z) => `${x < 0 ? '右京' : '左京'}の${JO.filter((j) => j[0] <= z).at(-1)?.[1] || '一条の北'}の家`;
const LIFE = { wash: '人の家の洗い物を引き受けて食うておる', cook: '家の煮炊きはわれの役目', well: '水汲みと家の仕事で一日が終わる', sweep: 'このあたりを掃くのも仕事のうち', chop: '薪を割って売っておる', dry: '物干しの手間仕事をしておる', herb: '薬草を摘んで市へ売りに行く', fish: '川で魚を獲って売っておる' },
  OFF = ['民部省', '大蔵省', '式部省', '木工寮', '修理職', '内蔵寮', '主殿寮', '大炊寮'],
  JOB = ['日雇いで荷を担いで食うておる', '市で青物を売っておる', '木工の手伝いをしておる', '壁塗りの手伝いをしておる', '堀川で材木を引いておる', '東市の店の手伝いだ'],
  FJOB = ['針仕事を請け負うておる', '市で麻布を売っておる', '麦や豆を挽いて売っておる'];
const who = new Map(),
  step = new Map();
function prof(p) {
  if (who.has(p.key)) return who.get(p.key);
  if (!homes) build();
  const M = L.mibun,
    o = itonami.byKey(p.key),
    q = o ? { x: o.x, z: o.z } : p.body || p.pos(),
    sd = seed(p.key + '@' + Math.round(q.x) + ',' + Math.round(q.z)),
    R = (n) => mix(sd, n),
    hh = o && homes.get(o),
    me = hh?.mem.find((m) => m.o === o),
    call = p.who || '',
    f = o ? o.type === '女' : /^(女|女房|母|乳母)$/.test(call) || /^w女/.test(p.key),
    child = o ? o.kid : /童/.test(call) && call !== '牛飼童',
    age = child ? 'young' : o?.elder ? 'old' : R(1) < 0.18 ? 'old' : R(1) < 0.38 ? 'young' : 'adult',
    cls = child ? 'ko' : p.servant || /下人|従者|牛飼|雑色/.test(call) ? 'ge' : /僧/.test(call) ? 'so' : /衛士|兵衛|舎人|検非違使|火長/.test(call) || p.life === 'drill' ? 'hei' : /官人|史生/.test(call) ? 'kan' : 'min',
    lands = M.kuni.filter((k) => !(cls === 'hei' && k[0] === '京'));
  let r = R(2) * lands.reduce((s, k) => s + k[1], 0),
    land = lands[0];
  for (const k of lands) if ((r -= k[1]) <= 0) { land = k; break; }
  const used = new Set(hh ? hh.mem.map((m) => m.name) : []),
    take = (a, n) => {
      let j = floor(R(n) * a.length);
      for (let t = 0; t < a.length && used.has(a[j]); t++) j = (j + 1) % a.length;
      used.add(a[j]);
      return a[j];
    },
    name = me?.name || take(child ? M.warawa : f ? M.onna : M.otoko, 3),
    mate = child ? null : hh?.mem.find((m) => m.rel === (f ? 'otto' : 'tsuma'))?.name || (age !== 'young' && R(4) < 0.7 ? take(f ? M.otoko : M.onna, 5) : null),
    kids = hh ? hh.mem.filter((m) => m.rel === 'ko' && m !== me).map((m) => m.name) : age !== 'young' && R(6) < 0.75 ? [take(M.warawa, 7), ...(R(8) < 0.5 ? [take(M.warawa, 9)] : [])] : [],
    next = hh?.near.find((h) => h !== hh)?.mem.find((m) => m.rel === 'ko' && !used.has(m.name))?.name || take(M.warawa, 10) + (R(11) < 0.5 ? 'のとこの子' : ''),
    P = { f, child, age, cls, kuni: land[0], region: land[2], home: home(q.x, q.z), name, mate, kids, next, oya: land[0] === '京' ? (R(12) < 0.5 ? 'with' : 'dead') : R(12) < 0.45 ? 'kuni' : R(12) < 0.75 ? 'with' : 'dead', ani: take(M.otoko, 13), hh, me, sd };
  P.say = pieces(P, p, q);
  who.set(p.key, P);
  return P;
}
function pieces(P, p, q) {
  const M = L.mibun,
    R = (n) => mix(P.sd, 100 + n),
    fill = (t) => eigo.fill(t, { kuni: P.kuni, ani: P.ani, ko: P.kids[0] || '子', tsuma: P.mate || '', tonari: P.next, ichi: q.x < 0 ? '西市' : '東市' }),
    ok = (o) => !(P.kuni === '京' && o.t.includes('{kuni}')) && (!o.c || o.c.includes(P.cls)) && (!o.s || o.s === (P.f ? 'f' : 'm')) && (!o.age || (o.age === 'adult' ? P.age !== 'young' : o.age === P.age)) && (!o.r || o.r.includes(P.region)) && (!o.need || o.need.every((k) => (k === 'ko' ? P.kids.length : k === 'tsuma' ? !!P.mate : true))),
    one = (l, n) => {
      const a = (l || []).filter(ok);
      let r = R(n) * a.reduce((s, o) => s + (o.w || 1), 0);
      return a.find((o) => (r -= o.w || 1) <= 0) || a.at(-1) || null;
    },
    born = P.kuni === '京' ? '京の生まれ' : P.kuni + 'の生まれ',
    off = OFF[floor(R(1) * OFF.length)],
    ware = [].concat(p.ware || [])[0],
    W = ware && L.shopLife ? L.shopLife.ware[ware] || L.shopLife.ware['*'] : null,
    out = [];
  if (W) {
    const s = (l, n) => one((l || []).filter((o) => (!o.ware || o.ware.includes(ware)) && (!o.nw || !o.nw.includes(ware))), n),
      hm = s(L.shopLife.home, 20),
      jb = s(W.job, 21);
    out.push(`${born}。${hm ? fill(hm.t) + '。' : ''}${jb ? fill(jb.t) : ''}`);
    for (const o of [s(L.shopLife.crew, 22), s(W.carry || L.shopLife.carry, 24)]) if (o) out.push(fill(o.t));
  } else
    out.push(
      P.cls === 'ko' ? `われは${P.name}。${P.home}の子だ`
      : P.cls === 'kan' ? (P.f ? `${born}。夫は${off}の下級の官人でね、${P.home}に住んでおるの` : `${born}。${off}の史生だ。${P.home}に住んでおる`)
      : P.cls === 'ge' ? `${born}。お屋敷にお仕えしておる`
      : P.cls === 'hei' ? `${P.kuni}から上番してきた。宮の門や衛府に詰めておる`
      : P.cls === 'so' ? `${born}。${R(2) < 0.5 ? '東寺' : '西寺'}で修行しておる`
      : `${born}。${P.home}に住んでおる。${LIFE[p.life] || (P.f ? FJOB : JOB)[floor(R(3) * (P.f ? FJOB : JOB).length)]}`,
    );
  for (const o of [one(M.ie, 4), P.kuni === '京' ? null : one(M.kunimoto, 5), P.child ? null : one(M.mukashi, 6), one(M.nayami, 7)]) if (o) out.push(fill(o.t));
  return out;
}
// 女の人の言い回し
const voice = (P, t) => (!P.f || P.child || eigo.en ? t : t.replace(/わし/g, 'わたし').replace(/じゃった/g, 'だった').replace(/じゃ(?=[。、]|$)/g, 'よ').replace(/おらん/g, 'いない').replace(/しておる/g, 'している').replace(/住んでおる/g, '住んでいる').replace(/食うて(おる|いる)/g, '食べている').replace(/おる(?=[。、]|$)/g, 'いる'));
const REL = { tsuma: '女房', otto: '亭主', oya: '親', ko: '子', imoto: '妹', ani: '兄' },
  KID = { tsuma: 'おっかあ', otto: 'おっとう', oya: 'じいさま', ko: 'きょうだい', imoto: '姉', ani: '兄' };
function family(P) {
  const l = P.hh ? P.hh.mem.filter((m) => m !== P.me) : [];
  if (l.length) {
    const t = l.slice(0, 3).map((m) => {
      const rel = m.rel === 'oya' ? (P.child ? (m.f ? 'ばあさま' : 'じいさま') : m.f ? '母' : '父') : P.child ? KID[m.rel] : m.rel === 'otto' && !P.f ? '兄' : m.rel === 'tsuma' && P.f ? '姉' : REL[m.rel],
        v = DOES[m.o.role];
      return m.o.on && v ? `あそこで${v}のが、${rel}の${m.name}` : `${rel}の${m.name}は、いま出ておる`;
    });
    const no = P.me.rel === 'tsuma' && !P.hh.mem.some((m) => m.rel === 'otto') ? (P.mate ? `。亭主の${P.mate}は、仕事に出ておる` : P.age === 'young' ? '' : '。亭主には先立たれた') : P.me.rel === 'otto' && !P.hh.mem.some((m) => m.rel === 'tsuma') ? (P.mate ? `。女房の${P.mate}は、市へ出ておる` : P.age === 'young' ? '' : '。女房はおらん') : '';
    return t.join('。') + no + (P.oya === 'kuni' && !P.child ? `。親は${P.kuni}におる` : '');
  }
  if (P.child) return `おっとうとおっかあと、${P.kids.length ? `きょうだいの${P.kids[0]}と` : ''}住んでおる`;
  if (P.age === 'young' && !P.mate) return `まだ独り身だ。${P.oya === 'kuni' ? `親は${P.kuni}におる` : P.oya === 'with' ? '親と一緒に暮らしておる' : '親はもう亡くなった'}`;
  return `${P.mate ? (P.f ? '亭主は' : '女房は') + P.mate : P.f ? '亭主には先立たれた' : '女房はおらん'}。${P.kids.length ? `子は${['', '一人、', '二人、'][P.kids.length]}${P.kids.join('と')}` : '子はおらん'}。${P.oya === 'kuni' ? `親は${P.kuni}におる` : P.oya === 'with' ? '年寄りの親も一緒だ' : '親はもう亡くなった'}`;
}
const BACK = ['ほかの話', '$start'],
  BYE = ['ではまた', '$end'];
function mine(p) {
  const P = prof(p),
    i = step.get(p.key) || 0;
  step.set(p.key, i + 1);
  menu.set(p.key, (menu.get(p.key) || 0) + 1);
  return { t: i < P.say.length ? voice(P, P.say[i]) : P.f ? '話はこれくらいよ' : '話はこれくらいだ', c: [...(i + 1 < P.say.length ? [['もっと聞く', { make: () => mine(p) }]] : []), ['家の者のことを聞く', { make: () => fam(p) }], ...react('mine', p), BACK, BYE] };
}
function fam(p) {
  const P = prof(p);
  return { t: voice(P, family(P)), c: [['身の上を聞く', { make: () => mine(p) }], ...react('fam', p), BACK, BYE] };
}

// ── 相づちと、向こうからの問いかけ ──
const TOPIC = { area: 'area', lore: 'lore', rumor: 'rumor', hour: 'hour', market: 'market' },
  menu = new Map(); // 今日、その人に聞いた話の数
const fits = (q, w) => !q.kinds || q.kinds.includes('any') || q.kinds.includes(w);
function react(topic, p) {
  const T = L.talkMore;
  if (!T || !plain(p)) return [];
  today();
  const k = p.key + '|' + topic,
    bank = T.react[topic] || {},
    out = [];
  if (!S.react[k])
    [...(bank[p.who] || []), ...(bank.any || []), ...(bank['*'] || [])].filter((q) => q?.r?.length).slice(0, S.ask[p.key] ? 2 : 1).forEach((q) =>
      out.push([q.c.ja, { make: () => ((S.react[k] = 1), save(), { t: rnd(q.r).ja, c: [BACK, BYE] }) }]),
    );
  const ask = S.ask[p.key] ? [] : (T.ask[kind()] || []).filter((q) => !q.gate && q.a?.length && fits(q, p.who));
  if (ask.length) {
    const q = rnd(ask);
    out.push(['（相手が何か言いたげだ）', { make: () => ((S.ask[p.key] = 1), save(), { t: q.q.ja, c: [...q.a.slice(0, 3).map((a) => [a.c.ja, { make: () => ({ t: a.r.ja, c: [BACK, BYE] }) }]), BYE] }) }]);
  }
  return out;
}

// ── 話を聞かせる ── こちらが聞き尽くすと、向こうが「珍しい話を」と言う。行った所・ほかの人から聞いた話・自分のことを話せる
const by = (m, w) => (m?.[w]?.length ? m[w] : m?.any?.length ? m.any : null);
function tell(p, d) {
  const T = L.talkMore?.tell,
    w = p.id ? hito.roleOf(p.id) : p.who,
    k = keyOf(p);
  if (!T || p.setpiece || ['takemaru', 'inumaru'].includes(p.id) || p.hid || /(^|&)\s*!?q:/.test(d.if || '')) return null;
  today();
  if (S.tell[k] || (p.id ? hito.leftOf(p) > 0 : (menu.get(k) || 0) < 3)) return null;
  const ask = (T.ask || []).filter((q) => q?.t && fits(q, w));
  if (!ask.length) return null;
  const q = p.pos(),
    far = [...kikigaki.seen()].map((id) => places[id]).filter(Boolean).sort((a, b) => hypot(b.x - q.x, b.z - q.z) - hypot(a.x - q.x, a.z - q.z))[0],
    h = kikigaki.latest((n) => n.w && n.w !== (p.name || '') && n.id !== p.id && n.w !== p.who),
    self = T.self?.[kind()]?.length ? rnd(T.self[kind()]) : null,
    c = [],
    done = (t, note) => ({
      make: () => {
        S.tell[k] = 1;
        save();
        if (p.id) hito.add(p.id, 0.5);
        if (note) bus.emit('note', { t: note }), bus.emit('deed', { k: 'tell' });
        return { t: t(), c: [BYE], quiet: true };
      },
    });
  if (far) c.push([`${far.name}の話をする`, done(() => eigo.fill(rnd(by(T.place, w) || [])?.r.ja || 'ほう、{place}か。よい所だ', { place: far.name }), `${far.name}の話をした。`)]);
  if (h) {
    const n = h.id || !h.p || h.p.length > 4 ? h.w : `${h.p}の${h.w}`,
      one = h.t.split('\n')[0].replace(/\s+|^…/g, ''),
      gist = eigo.en ? eigo.tr(one).slice(0, 48) + (eigo.tr(one).length > 48 ? '…' : '') : one.length > 20 ? one.slice(0, 20) + '…' : one;
    c.push([`${n}から聞いた話を伝える`, done(() => eigo.fill(rnd(by(T.heard, w) || [])?.r.ja || 'ほう、{who}がそのような話を', { who: n, gist }), `${n}から聞いた話を伝えた。`)]);
  }
  if (self?.c) c.push([self.c.ja, done(() => self.r.ja, '自分のことを話した。')]);
  if (!c.length) return null;
  return { t: rnd(ask).t.ja, c: [...c, ['何もない', done(() => rnd(T.none || [{ ja: 'ふむ、また聞かせてくれ' }]).ja, null)]], quiet: true };
}
// ── 土蜘蛛の姿で話しかけた時 ── 怖がる人は、うまく返せないと話してくれない
const calm = new Set();
function gate(p, d) {
  const T = L.talkMore,
    w = p.id ? hito.roleOf(p.id) : p.who,
    k = keyOf(p);
  if (kind() !== 'kumo' || !T || calm.has(k) || p.setpiece || p.hid || d.hid || ['takemaru', 'inumaru'].includes(p.id) || /(^|&)\s*!?q:/.test(d.if || '') || (p.id && hito.level(p.id) >= 2)) return null;
  const go = ['話を続ける', '$start'];
  if (T.spider?.brave?.includes(w)) {
    const f = (T.spider.first || []).filter((q) => fits(q, w));
    calm.add(k);
    itonami.soothe(p.key);
    return f.length ? { t: rnd(f).t.ja, c: [go, BYE], quiet: true } : null;
  }
  const l = (T.ask?.spider || []).filter((q) => q.gate && q.a?.length && fits(q, w));
  if (!l.length) return null;
  const q = rnd(l);
  return { t: q.q.ja, quiet: true, c: q.a.map((a) => [a.c.ja, { make: () => (a.ok ? (calm.add(k), itonami.soothe(p.key), { t: a.r.ja, c: [go, BYE] }) : (itonami.scare(p.key), { t: a.r.ja, end: true })) }]) };
}

// ── ふだんの会話 ── 役ごとの会話が無い人は、これになる（今の版の HEIAN_CHAT_DIALOG）
const chat = (p) => ({
  id: 'chat:' + p.key,
  title: p.name,
  start: 's',
  nodes: {
    s: { t: '@greet', c: [['このあたりのことを聞く', 'area'], ['言い伝えを聞く', 'lore'], ['噂を聞く', 'rumor'], ['今の刻を聞く', 'hour'], ['今日の市を聞く', 'market'], ['ではまた', 'bye']] },
    lore: { t: '@lore', c: [['ほかの言い伝え', 'lore'], BACK, ['ではまた', 'bye']] },
    area: { t: '@area', c: [BACK, ['ではまた', 'bye']] },
    rumor: { t: '@rumor', c: [['もっと聞く', 'rumor'], BACK, ['ではまた', 'bye']] },
    hour: { t: '@omenHour', c: [BACK, ['ではまた', 'bye']] },
    market: { t: '@market', c: [BACK, ['ではまた', 'bye']] },
    bye: { t: ['ではな', '気をつけてな', 'またな'], end: true },
  },
});
export function load(lines, p) {
  L = lines;
  places = p;
  talk.townsfolk({
    chat: (q) => (plain(q) ? chat(q) : null),
    first: (q, d) => gate(q, d) || tell(q, d),
    more: (d, id, q) => (TOPIC[id] && plain(q) ? (menu.set(q.key, (menu.get(q.key) || 0) + 1), react(TOPIC[id], q)) : []),
  });
  talk.offer((q) => (plain(q) && L.mibun ? { label: '身の上を聞く', node: { make: () => mine(q) } } : null));
  talk.offer((q) => {
    const w = q.id ? hito.roleOf(q.id) : q.who;
    return shiki.kindOf(w) !== 'onmyo' && !q.setpiece ? { label: 'わたしの世の今日を占ってほしい', node: { make: () => ({ t: shiki.yo({ who: w }), c: [BACK, ['かたじけない', '$end']] }) } } : null;
  });
}
export const info = () => ({ ...S, homes: homes && new Set(homes.values()).size });
export const _prof = prof, _family = (p) => voice(prof(p), family(prof(p))), _voice = voice; // 検査用
