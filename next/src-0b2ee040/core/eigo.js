/* 英語の表示。言葉の並びは日本語のまま持ち、画面に出る直前にだけ英語へ替える（条件・保存・帳面は日本語のまま変わらない）。
   表は4つ：この版だけの言葉（eigo_hyou.js・eigo_aisatsu.js）→ 今の版の画面の英訳（data/eigo.json。tools/export_eigo.mjs が書き出す）→ 台詞の英訳（今の版の heian-lines-en.js）→ 台詞のデータの en。
   画面の文字は MutationObserver で拾う。絵に描く字（地図・高札）と吹き出しは、描く側が tr() を呼ぶ。日本語の時は何もしない */
const q = new URLSearchParams(location.search).get('lang');
export const lang = q === 'en' || q === 'ja' ? q : (localStorage.getItem('heian2-lang') || localStorage.getItem('heian-lang')) === 'en' ? 'en' : 'ja'; // 旧版の言語を初期値にする
export const en = lang === 'en';
if (q === 'en' || q === 'ja') localStorage.setItem('heian2-lang', q);
export function choose(l) {
  localStorage.setItem('heian2-lang', l);
  const u = new URL(location.href);
  u.searchParams.delete('lang');
  location.replace(u); // 読み直す。いた所へは「続きから」で戻れる
}
const JP = /[\u3040-\u30ff\u3400-\u9fff]/;
const hand = new Map(),
  rules = []; // [入れかわる所で切った日本語, 英語, 字の数]
let ui = {},
  lines = {},
  near = new Map(),
  memo = new Map();
export const missing = new Set(); // 訳せなかった文（検査用）
// 型（「{}を拾った」）に合えば、入れかわる所を返す。前から順に探すだけにする（正規表現だと、長い文と所の多い型で止まってしまう）
function fit(p, s) {
  const z = p.length - 1;
  if (!s.startsWith(p[0]) || !s.endsWith(p[z])) return null;
  const end = s.length - p[z].length,
    out = [];
  let i = p[0].length;
  for (let k = 1; k <= z; k++) {
    const j = k === z ? end : s.indexOf(p[k], i + 1);
    if (j <= i || j > end) return null;
    out.push(s.slice(i, j));
    i = j + p[k].length;
  }
  return out;
}
export async function load() {
  if (!en) return;
  document.documentElement.lang = 'en';
  const [{ default: T }, { default: G }, j] = await Promise.all([import('./eigo_hyou.js'), import('./eigo_aisatsu.js'), fetch('data/eigo.json').then((r) => r.json())]);
  ui = j;
  for (const l of (T + '\n' + G).split('\n')) {
    const [a, b] = l.split('\t');
    if (!b) continue;
    if (a.includes('{}')) rules.push([a.split('{}'), b, a.replaceAll('{}', '').length]);
    else hand.set(a, b);
  }
  rules.sort((a, b) => b[2] - a[2]);
  watch();
}
// 台詞を読み終えたら、台詞の英訳を足す。en の付いたデータ（頼みごとの名・場所の言葉など）も拾う
export function lend(L, D, ...more) {
  if (!en) return;
  lines = D || {};
  const seen = new Set(),
    add = (a, b) => typeof a === 'string' && typeof b === 'string' && JP.test(a) && !JP.test(b) && !near.has(a) && near.set(a, b),
    walk = (o) => {
      if (!o || typeof o !== 'object' || seen.has(o)) return;
      seen.add(o);
      if (Array.isArray(o)) for (let i = 0; i + 1 < o.length; i++) /^[A-Z“(.…]|[a-z]{2} /.test(o[i + 1]) && add(o[i], o[i + 1]);
      else {
        for (const k of ['ja', 't', 'h', 'lead', 'name', 'label', 'item', 'title']) add(o[k], o.en);
        if (Array.isArray(o.ja) && Array.isArray(o.en)) o.ja.forEach((t, i) => add(t, o.en[i]));
        for (const k in o) add(o[k], o[k + 'En']), add(o[k], o[k + '_en']);
      }
      for (const k in o) walk(o[k]);
    };
  [L, ...more].forEach(walk);
  for (const k in L.mibun?.en || {}) near.set(k, L.mibun.en[k]); // 国と人の名
  // 出典の書き付け。文は「。」の前だけを出すので、その形でも引けるようにする
  for (const o of L.say || []) if (o.n && lines[o.n]) near.set(o.n.split('。')[0], lines[o.n]);
  memo.clear();
  sweep(document.body);
}
// {名} の入る台詞に、名を入れる。英語の時は、先に文を訳してから入れる
export const fill = (t, v) => (en ? word(t) ?? t : t).replace(/\{(\w+)\}/g, (m, k) => (k in v ? (en ? inner(String(v[k]), 0) : v[k]) : m));
// 場所の説明は、最初の一文だけを話に使うことがある（hito.js）
export const places = (P) => {
  if (en) for (const p of Object.values(P)) if (p.about && word(p.about)) near.set(p.about.split('。')[0], word(p.about).split(/(?<=[.!?]) /)[0].replace(/\.$/, ''));
};
const NUM = '〇一二三四五六七八九',
  num = (s) => {
    let n = 0,
      c = 0;
    for (const ch of s) {
      if (ch === '百') (n += (c || 1) * 100), (c = 0);
      else if (ch === '十') (n += (c || 1) * 10), (c = 0);
      else if (ch === '正' || ch === '元') c = 1;
      else c = NUM.indexOf(ch);
    }
    return n + c;
  },
  nth = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'),
  K = '[〇一二三四五六七八九十百正元]',
  ERA = { 昌泰: ['Shotai', 897], 延喜: ['Engi', 900], 寛平: ['Kanpyo', 888], 延長: ['Encho', 922] },
  HOURS = '子丑寅卯辰巳午未申酉戌亥',
  STEM = ['Kinoe', 'Kinoto', 'Hinoe', 'Hinoto', 'Tsuchinoe', 'Tsuchinoto', 'Kanoe', 'Kanoto', 'Mizunoe', 'Mizunoto'],
  BRANCH = ['Ne', 'Ushi', 'Tora', 'U', 'Tatsu', 'Mi', 'Uma', 'Hitsuji', 'Saru', 'Tori', 'Inu', 'I'],
  BEAST = ['Rat', 'Ox', 'Tiger', 'Hare', 'Dragon', 'Snake', 'Horse', 'Sheep', 'Monkey', 'Rooster', 'Dog', 'Boar'],
  hour = (c) => {
    const h = (HOURS.indexOf(c) * 2) % 24;
    return h === 0 ? 'midnight' : h === 12 ? 'noon' : h < 12 ? h + ' a.m.' : h - 12 + ' p.m.';
  };
// 数と暦の言い方
const SAY = [
  [new RegExp(`^(昌泰|延喜|寛平|延長)(${K}+)年(（(.+)）)?$`), (m) => `${ERA[m[1]][0]} ${num(m[2])} (${ERA[m[1]][1] + num(m[2])})`],
  [new RegExp(`^(昌泰|延喜|寛平|延長)(${K}+)年(.*?)(閏?)(${K}+)月(${K}+)日$`), (m) => `${ERA[m[1]][0]} ${num(m[2])} (${ERA[m[1]][1] + num(m[2])}), ${nth(num(m[6]))} of the ${m[4] ? 'leap ' : ''}${nth(num(m[5]))} month`],
  [new RegExp(`^(閏?)(${K}+)月(${K}+)日$`), (m) => `${nth(num(m[3]))} of the ${m[1] ? 'leap ' : ''}${nth(num(m[2]))} month`],
  [new RegExp(`^([${HOURS}])の刻$`), (m) => hour(m[1])],
  [/^([甲乙丙丁戊己庚辛壬癸])([子丑寅卯辰巳午未申酉戌亥])$/, (m) => STEM['甲乙丙丁戊己庚辛壬癸'.indexOf(m[1])] + '-' + BRANCH[HOURS.indexOf(m[2])]],
  [/^([子丑寅卯辰巳午未申酉戌亥])$/, (m) => 'of the ' + BEAST[HOURS.indexOf(m[1])]],
  [/^(\d+)歳$/, (m) => 'age ' + m[1]],
  [new RegExp(`^(${K}{1,5})$`), (m) => String(num(m[1]))],
  [/^([+＋]?\d+(?:\.\d+)?)(町|里|丈|度|人|回|本|枚|つ|個)$/, (m) => m[1] + { 町: ' cho', 里: ' ri', 丈: ' jo', 度: ' times', 人: ' people', 回: ' times', 本: '', 枚: '', つ: '', 個: '' }[m[2]]],
];
const word = (s) => hand.get(s) ?? ui[s] ?? lines[s] ?? near.get(s);
function make(s, deep) {
  const w = word(s);
  if (w != null) return w;
  for (const [re, f] of SAY) {
    const m = re.exec(s);
    if (m) return f(m);
  }
  if (deep > 5) return s;
  // 名の下に「・」や「　」で続く物は、分けて引く
  const parts = (sep, by) => (s.includes(sep) ? s.split(sep).map((p) => (JP.test(p) ? inner(p, deep + 1) : p)).join(by) : null);
  const br = parts('\n', '\n');
  if (br != null) return br;
  let part = null; // 一部だけ訳せた形
  for (const [re, b] of rules) {
    const m = fit(re, s);
    if (!m) continue;
    if (b[0] === '!') return b.slice(1).replace(/\{(~?)(\d)\}/g, (_, raw, n) => (raw ? m[n - 1] : inner(m[n - 1], deep + 1))); // 字を残す文（偏つぎ）。{~1} は替えずに入れる
    const g = m.map((v) => inner(v, deep + 1));
    let i = 0;
    const t = b.replace(/\{(\d*)\}/g, (_, n) => (n ? g[n - 1] : g[i++])).replace(/\{(\d)\}/g, (_, n) => g[n - 1]);
    if (!JP.test(t)) return t;
    part ??= t;
  }
  const sen = s.match(/[^。！？]+[。！？]+[」』）]*|[^。！？]+$/g);
  if (sen?.length > 1) {
    const t = sen.map((p) => inner(p.replace(/。$/, ''), deep + 1).replace(/([^.!?”)])$/, (m) => m + (/。$/.test(p) ? '.' : ''))).join(' ');
    if (!JP.test(t)) return t;
    part ??= t;
  }
  const end = /^(.+)。$/.exec(s);
  if (end) return inner(end[1], deep + 1).replace(/([^.!?”)])$/, '$1.');
  const wrap = /^([（「『【])([^]+)([）」』】])$/.exec(s);
  if (wrap) return { '（': '(', '「': '“', '『': '“', '【': '[' }[wrap[1]] + inner(wrap[2], deep + 1) + { '）': ')', '」': '”', '』': '”', '】': ']' }[wrap[3]];
  for (const [a, b] of [['　', '　'], ['：', ': '], ['、', ', '], ['・', ' · '], ['→', ' → '], ['×', ' × ']]) {
    const t = parts(a, b);
    if (t != null) return part && t.match(/[\u3040-\u9fff]/g)?.length > part.match(/[\u3040-\u9fff]/g).length ? part : t;
  }
  const tail = /^([^]+?)（([^（）]+)）$/.exec(s);
  if (tail) return inner(tail[1], deep + 1) + ' (' + inner(tail[2], deep + 1) + ')';
  const of = /^(.{1,12}?)の(.{1,12})$/.exec(s);
  if (of) {
    const a = inner(of[1], deep + 1),
      b = inner(of[2], deep + 1);
    if (!JP.test(a + b)) return `${b}, ${a}`;
  }
  return part ?? s;
}
function inner(s, deep) {
  if (!JP.test(s) || !s.trim()) return s;
  const [, a, b, c] = /^(\s*)([^]*?)(\s*)$/.exec(s);
  return a + make(b, deep) + c;
}
const PUNCT = { '。': '. ', '、': ', ', '（': ' (', '）': ')', '「': '“', '」': '”', '！': '!', '？': '?', '：': ': ', '〜': '–', '～': '–' };
export function tr(s) {
  if (!en || typeof s !== 'string' || !JP.test(s)) return s;
  if (memo.has(s)) return memo.get(s);
  let t = inner(s, 0);
  if (JP.test(t) && /(鞠|土蜘蛛)の?(童|子|者|旦那|人形|君)?/.test(s) && !s.includes('鉄の')) {
    // 鞠の童・土蜘蛛の姿で聞いた話（帳面）。もとの呼び名に戻して引く
    const u = inner(s.replace(/鞠の(童|子|者|旦那|人形|君)/g, '鉄の$1').replace(/土蜘蛛/g, '鉄の童'), 0);
    if (!JP.test(u)) t = u.replace(/\b([Ii])ron (Child|child|Boy|boy|Kid|kid)\b/g, s.includes('土蜘蛛') ? 'Tsuchigumo' : 'Balloon Girl');
  }
  if (JP.test(t)) missing.add(s);
  else {
    t = t.replace(/[。、（）「」！？：〜～]/g, (c) => PUNCT[c]).replace(/　/g, ' · ').replace(/ +([,.])/g, '$1').replace(/([^.])\.\.(?!\.)/g, '$1.').replace(/  +/g, ' ');
    t = t.replace(/^(\s*[“(]?)([a-zāēīōū])/, (_, a, c) => a + c.toUpperCase());
  }
  if (memo.size > 4000) memo.clear();
  memo.set(s, t);
  return t;
}
export const left = (s) => JP.test(inner(s, 0)); // 訳しきれないか
// ── 画面の文字 ──
const ATTR = ['aria-label', 'placeholder', 'title', 'alt'];
const mine = new WeakMap(); // 文字の節 → 替えたあとの文（訳しきれない文を、くり返し替えない）
function node(n) {
  if (n.nodeType === 3) {
    const s = n.data;
    if (!JP.test(s) || mine.get(n) === s || /^(STYLE|SCRIPT)$/.test(n.parentNode?.nodeName) || n.parentElement?.closest('[lang=ja]')) return; // lang=ja＝字そのものを見せる所（偏つぎの漢字など）
    const t = tr(s);
    mine.set(n, t);
    if (t !== s) n.data = t;
  } else if (n.nodeType === 1) attrs(n), n.childNodes.forEach(node);
}
function attrs(n) {
  for (const a of ATTR) {
    const s = n.getAttribute(a);
    if (s && JP.test(s)) {
      const t = tr(s);
      if (t !== s) n.setAttribute(a, t);
    }
  }
}
export const sweep = (n) => node(n);
function watch() {
  new MutationObserver((l) => {
    for (const m of l) m.type === 'childList' ? m.addedNodes.forEach(node) : m.type === 'characterData' ? node(m.target) : attrs(m.target);
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR });
  document.title = tr(document.title);
  document.body.classList.add('en');
  sweep(document.body);
}
