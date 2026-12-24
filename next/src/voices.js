import { THREE, sin, cos, floor, hypot, hash } from './core.js';
import { U } from './air.js';
import { Y } from './terrain.js';
import { floorAt, wallAt } from './solid.js';
import { walkAt } from './day.js';
import { TALK } from './ledger.js';
import * as quest from './quest.js';
import * as cast from './cast.js';
import * as talk from './talk.js';
/* 町の声と、近くの人の反応。だれが・どこで・いつ・何を言うかを選ぶだけで、描くのは talk.js の bubble()。
   台詞は今の版の HEIAN_LINES の say（ひとこと）と talk（立ち話）を、元のまま使う。選び方も今の版と同じ考え方
   （場所の近さ → 条件の合う台詞 → まだ聞いていないもの）。長さは今の版の 0.1m 単位を m に直してある。
   つなぎ方：load(台詞, 場所, 通行人)、tick(now, eye, cam)、env(関数)。env は暦と天気ができたら差し替える */
export const VOICE = {
  reach: 60, // この中の人が話す(m)
  near: 25, // こちらに気づいて話す(m)
  close: 5, // ここまで寄ると、すぐ声をかけてくる(m)
  scan: 400, // 人を集め直す間(ms)
  spawn: 2000, // 次の声までの間(ms)
  again: [20, 34], // 同じ人が次に話すまで(秒)
  pair: 6, // 立ち話をする2人の間(m)
  talk: 0.2, // 立ち話になる割合
  max: 2, // 町の声が同時に出る数
};

// いまの都のようす（季節・天気・市の日・時代）は quest.js の world() にそろえてある
const { eraOK, bucket } = quest;
export const env = quest.env;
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

// 条件1つ。true／false、知らない語は null
function one(c, at, e, p) {
  if (/^(q:|chance:)/.test(c)) return quest.cond(c, { hour: e.hour, who: p.key });
  const h = e.hour,
    day = e.open === (at === 'westMarket' ? 'west' : 'east');
  switch (c) {
    case 'marketDay':
      return day;
    case 'offDay':
      return !day;
    case 'open':
      return day && h >= 12 && h < 16;
    case 'closing':
      return day && h >= 16 && h < 17.5;
    case 'spring':
    case 'summer':
    case 'autumn':
    case 'winter':
      return e.season === c;
    case 'night':
      return h >= 19 || h < 4.5;
    case 'day':
      return h >= 6 && h < 18;
    case 'dawn':
      return h >= 4 && h < 6;
    case 'dusk':
      return h >= 17 && h < 19;
    case 'rain':
    case 'snow':
    case 'cloudy':
    case 'clear':
      return e.weather === c;
    case 'dry':
      return e.weather !== 'rain';
    case 'robot':
      return p.d < VOICE.near; // 歩いている自分（鉄の童）に気づいた人
  }
  return c in e ? !!e[c] : null; // ume・kouyou・hideri などは、env が真偽を渡したときだけ使う
}
function cond(c, at, e, p) {
  for (let q of String(c || '').split('&').filter(Boolean)) {
    q = q.trim();
    const neg = q[0] === '!',
      r = one(neg ? q.slice(1) : q, at, e, p);
    if (r == null || r === neg) return false;
  }
  return true;
}

// ── 場所の印 ──
const ALIAS = { suzakuRoad: 'suzaku', daigokudenWalk: 'daigokuden', burakudenWalk: 'burakuin', dairiWalk: 'dairi', otenmonWalk: 'otenmon', onmyoryo: 'onmyo' },
  WIDE = /^(street|daidairi|sakyo|ukyo|kitabe|minamibe|kamo|soshi)$/,
  rank = (a) => (a === 'any' ? 0 : WIDE.test(a) ? 1 : 2);
// 敷地の広い所は、中にいれば必ずその印（x, z, 幅の半分, 奥行きの半分）
const SITES = { eastMarket: [728, 3299, 120, 120], westMarket: [-728, 3299, 120, 120], toji: [436, 4250, 127, 256], saiji: [-436, 4250, 127, 256] };
let SPOTS = [];
export function tagsAt(x, z) {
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
};
let L = null,
  walkers = [],
  cands = [],
  SAY = {}; // 役 → 台詞
const heard = new Map(), // 文 → 聞いた回数
  recent = [],
  rest = new Map(), // 人 → 次に話してよい時
  met = new Set(), // すぐ声をかけてきた人
  live = [], // 出ている町の声 { until, p }
  chats = []; // 進んでいる立ち話 { lines, who:[人], i, next }
let scanned = -1e9,
  spoke = 0,
  hidden = () => false;

// crowd＝life.js の通行人 { 官:[…], 庶:[…], 女:[…] }。gone(o)＝いま描いていない人（雨で減らすときなど）
export function load(lines, places, crowd, gone) {
  L = lines;
  if (gone) hidden = gone;
  SPOTS = Object.entries(places)
    .filter(([id, p]) => !/^(watch|fixed|overview)/.test(id) && Number.isFinite(p.x) && !['daidairi', 'suzaku'].includes(id))
    .map(([id, p]) => ({ id: ALIAS[id] || id, x: p.x, z: p.z }));
  // 決まった仕草の人だけの台詞（life）、年月日の決まった台詞、主人の名を入れる台詞は、まだ相手がいないので外す
  SAY = {};
  for (const s of L.say) {
    if (s.life != null || s.from || s.until || s.kishitsu != null || s.t.includes('{')) continue;
    for (const w of [].concat(s.who)) (SAY[w] ||= []).push(s);
  }
  walkers = [];
  for (const look in crowd)
    crowd[look].forEach((o, i) => {
      const r = hash(o.x, o.z, 5),
        kid = look === '女' && o.s < 0.9;
      walkers.push({ o, look, r, kid, key: 'w' + look + i, v: new THREE.Vector3(), reach: (o.walk[1] / 2 + o.walk[3]) * o.s + 1 });
    });
}
const roleOf = (w, tags, h) => {
  if (w.kid) return '童';
  if (w.look !== '庶') return w.look === '官' ? '官人' : '女';
  if (h >= 12 && h < 17.5 && (tags.has('eastMarket') || tags.has('westMarket'))) return '客'; // 市が開いている間だけ
  if (w.r < 0.25) return '人夫';
  return w.r > 0.8 && (tags.has('rajomon') || tags.has('suzaku')) ? '旅人' : '庶民';
};
// 歩いている人は、行く手にこちらがいると脇へよける。materials.js の「人」の頂点シェーダーと同じ式（片方を直したら、もう片方も直す）
const step = (a, b, x) => ((x = Math.min(1, Math.max(0, (x - a) / (b - a)))), x * x * (3 - 2 * x));
// 話している間だけ、その通行人の時計を止める（materials.js の「人」が同じ値を見る）。話し終えたら、少し急いで元の歩みに追いつく
const stop = (U.uStop = { value: new THREE.Vector4(1e9, 1e9, 0, -99) }).value;
let held = null,
  heldAt = 0;
function hold(w, on) {
  if (on) {
    const v = place(w),
      E = U.uEye.value;
    held = w;
    heldAt = U.uT.value - (w.o.x === stop.x && w.o.z === stop.y ? stop.z : 0); // 追いつく途中の人なら、いまの所で止める
    stop.set(w.o.x, w.o.z, U.uT.value - heldAt, Math.atan2(E.x - v.x, E.z - v.z));
  } else {
    held = null;
    stop.w = -99;
  }
}
function easeStop(dt) {
  if (held) stop.z = Math.max(0, U.uT.value - heldAt);
  else if (stop.z > 0) stop.z = Math.max(0, stop.z - dt * 1.2);
}
const place = (w) => {
  const q = walkAt(w.o, U.uT.value - (w.o.x === stop.x && w.o.z === stop.y ? stop.z : 0)),
    E = U.uEye.value;
  if (w.o.walk[0] > 0.01) {
    const f = [sin(q.yaw), cos(q.yaw)],
      dx = q.x - E.x,
      dz = q.z - E.z,
      e = dx * f[1] - dz * f[0],
      k = Math.max(0, 1.05 - Math.abs(e)) * (1 - step(1.2, 4, Math.abs(dx * f[0] + dz * f[1]))) * (e < 0 ? -1 : 1);
    q.x += f[1] * k;
    q.z -= f[0] * k;
  }
  return w.v.set(q.x, Y(q.x, q.z) + floorAt(q.x, q.z), q.z);
};
function collect(eye) {
  cands = [];
  for (const w of walkers) {
    if (hypot(w.o.x - eye.x, w.o.z - eye.z) > VOICE.reach + w.reach || hidden(w.o)) continue;
    const v = place(w),
      d = hypot(v.x - eye.x, v.z - eye.z);
    if (d > VOICE.reach) continue;
    const tags = tagsAt(v.x, v.z);
    cands.push((w.p = Object.assign(w.p || { key: w.key, pos: () => place(w), hidden: () => hidden(w.o), stop: (on) => hold(w, on) }, { d, tags, who: roleOf(w, tags, hourNow()) })));
    w.p.name = w.p.who === '庶民' ? '町の人' : w.p.who;
  }
  for (const n of cast.near) {
    if (n.d > VOICE.reach || n.now.doing === '寝る') continue;
    const tags = tagsAt(n.now.x, n.now.z);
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
const intro = {};
function charLine(p) {
  const c = L.people.find((q) => q.id === p.id);
  if (!c) return null;
  const k = intro[p.id] || 0;
  if (p.d < VOICE.near / 2 && c.intro?.[k]) {
    intro[p.id] = k + 1;
    return c.intro[k];
  }
  const ls = c.lines?.[p.doing];
  const free = (ls || []).filter((t) => !recent.includes(t));
  return free.length ? weighted(free, fresh) : null; // 言うことを言い終えた人は、しばらく黙る
}
export function lineFor(p, e, only) {
  const b = bucket(e.hour);
  let pool = [];
  for (const w of WHO[p.who] || [p.who])
    for (const s of SAY[w] || []) {
      if (only && s.if !== only) continue;
      if (!whenOK(s, b) || !eraOK(s.era, e.era)) continue;
      const at = atHit(s, p.tags);
      if (at != null && cond(s.if, at, e, p)) pool.push([s, rank(at)]);
    }
  const fresher = pool.filter(([s]) => !recent.includes(s.t)); // さっき聞いた文は、ほかに無いときだけ
  if (fresher.length) pool = fresher;
  if (!pool.length) return null;
  // その場所だけの台詞を6割、広い場所の台詞を残り
  const groups = [2, 1, 0].map((r) => pool.filter((q) => q[1] === r)).filter((g) => g.length),
    g = groups[Math.random() < 0.6 || groups.length < 2 ? 0 : 1 + floor(Math.random() * (groups.length - 1))];
  const s = weighted(g, ([s]) => fresh(s.t) * (s.if ? 3 : 1) * (s.when ? 4 : 1) * (s.if === 'robot' && !met.has(p.key) ? 4 : 1));
  if (s?.[0].if === 'robot') met.add(p.key);
  return s && s[0].t;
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
  const edge = Math.min(145, innerWidth * 0.32); // 吹き出しが画面の端で切れない所にいる人だけ
  return !!a && a[0] > edge && a[0] < innerWidth - edge && live.every((b) => b.p === p || !b.at || Math.abs(b.at[0] - a[0]) > 290 || Math.abs(b.at[1] - a[1]) > 56) && seen(p, eye);
};
function speak(p, t, now, cam) {
  talk.bubble(p, t);
  heard.set(t, (heard.get(t) || 0) + 1);
  recent.push(t);
  if (recent.length > 120) recent.shift();
  live.push({ p, t, until: now + TALK.bubbleSec * 1000, at: screen(p, cam) });
  const [a, b] = VOICE.again;
  rest.set(p.key, now + (a + Math.random() * (b - a)) * 1000);
  spoke = now;
  log.push({ who: p.who, key: p.key, d: p.d, t });
  if (log.length > 200) log.shift();
}
export const log = []; // 検査用：話した人と文

function chat(now, e, ok) {
  const b = bucket(e.hour);
  const list = L.talk
    .filter((t) => whenOK(t, b) && eraOK(t.era, e.era) && !t.from && !t.until && !recent.includes(t.lines[0][1]))
    .map((t) => [t, Math.random() * fresh(t.lines[0][1]) * (/^(any|street)$/.test(t.at) ? 1 : 2)])
    .sort((a, b) => b[1] - a[1]);
  const can = (p, w) => !p.id && (WHO[p.who] || [p.who]).includes(w);
  for (const [t] of list) {
    for (const a of ok) {
      const at = can(a, t.who[0]) ? atHit(t, a.tags) : null;
      if (at == null || !cond(t.if, at, e, a)) continue;
      const who = [a];
      for (let i = 1; i < t.who.length; i++) {
        const q = ok.find((q) => !who.includes(q) && can(q, t.who[i]) && q.pos().distanceTo(V.copy(a.pos())) < VOICE.pair * (i > 1 ? 1.5 : 1));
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
export const passers = () => cands.filter((p) => !p.id && p.d < 12);
export const remark = (p) => lineFor(p, quest.world(hourNow()));
export const rolesOf = (who) => WHO[who] || [who];
let before = 0;
export function tick(now, eye, cam) {
  easeStop(Math.min(0.2, (now - before) / 1000));
  before = now;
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
  if (chats.length) return;
  const e = quest.world(hourNow()),
    ok = (q) => (rest.get(q.key) || 0) < now && free(q, cam, eye);
  // 近くまで寄った人は、間をおかずに声をかけてくる（1人1回）
  if (now - spoke > 700 && live.length < VOICE.max + 1) {
    const p = cands.find((q) => !q.id && !met.has(q.key) && q.pos().distanceTo(V.set(eye.x, q.pos().y, eye.z)) < VOICE.close && ok(q));
    if (p) {
      const t = lineFor(p, e, 'robot');
      met.add(p.key);
      if (t) return speak(p, t, now, cam);
    }
  }
  if (live.length >= VOICE.max || now - spoke < VOICE.spawn) return;
  const list = cands.filter(ok);
  if (!list.length) return;
  const named = list.filter((q) => q.id).sort((a, b) => a.d - b.d)[0];
  if (named && Math.random() < 0.7) {
    const t = charLine(named);
    if (t) return speak(named, t, now, cam);
  }
  if (Math.random() < VOICE.talk && chat(now, e, list)) return;
  const p = weighted(
      list.filter((q) => !q.id),
      (q) => 1 / (q.d + 12),
    ),
    t = p && lineFor(p, e);
  if (t) speak(p, t, now, cam);
  else if (p) rest.set(p.key, now + 5000);
}
let hourNow = () => 12;
export const clock = (f) => (hourNow = f);
