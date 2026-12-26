/* 頼みごとの進み具合（{ 名前: 数 }）と、台詞の条件 if・set。保存先は heian2-quest。
   初回だけ、今の版の heian-quest があれば写す（今の版の保存には書き込まない）。
   知らない条件・書き方は、その会話・選択肢を出さずに unknown に名前を記録する（報告用。window.heian.unknown） */
import * as yobina from '../core/yobina.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
const KEY = 'heian2-quest';
function first() {
  const mine = localStorage.getItem(KEY);
  if (mine != null) return JSON.parse(mine);
  const old = localStorage.getItem('heian-quest');
  localStorage.setItem(KEY, old || '{}');
  return JSON.parse(old || '{}');
}
export const Q = first();
const save = () => localStorage.setItem(KEY, JSON.stringify(Q));
export const get = (n) => Q[n] || 0;

// 報告用：知らない物の一覧（名前 → 回数）
export const unknown = {};
export const note = (kind, name) => {
  const k = kind + ' ' + name;
  unknown[k] = (unknown[k] || 0) + 1;
};

export function set(expr) {
  for (const e of [].concat(expr))
    for (const p of String(e).split('&')) {
      const m = /^(\w+)=(\d+)$/.exec(p.trim());
      if (!m) note('set', p.trim());
      else if (get(m[1]) < +m[2]) {
        // 今の版と同じく、進み具合は後ろへ戻らない
        Q[m[1]] = +m[2];
        (Q.at ||= {})[m[1]] = today();
        // だれの姿で進めたか（町の噂「by:…=maru」が使う）
        const by = { tin: 'tin', mari: 'maru', kumo: 'spider' }[yobina.kind()];
        if (by) (Q.by ||= {})[m[1]] = Q.by[m[1] + '@' + m[2]] = by;
        bus.emit('quest.set', { key: m[1], value: +m[2] });
      }
    }
  save();
}
// ほかの頼みごとが済むと、いっしょに済むもの。今の版の手ほどきは、牛車の礼をもらうと終わる
const WITH = [{ if: { lesson_rajomon: 1, kuruma_nukarumi: 9 }, set: 'lesson_rajomon=9' }];
bus.on('quest.set', () => {
  for (const w of WITH) if (Object.entries(w.if).every(([k, v]) => get(k) >= v)) set(w.set);
});
export const DONE = { koi_jama: 15 }; // これだけ終わりの値が違う（今の版の HEIAN_QUEST_DONE）。ほかは 9
export const done = (id) => get(id) >= (DONE[id] || 9);
let names = {};
export const setNames = (q) => (names = q || {});
export const nameOf = (id) => names[id]?.ja;
// 門の許し（門籍）
export function gate(ids) {
  for (const g of [].concat(ids || []))
    if (!Q.gate?.[g]) {
      (Q.gate ||= {})[g] = 1;
      save();
      bus.emit('quest.gate', { id: g });
    }
}
// 持ち物 { 品の名: 数 }。保存先は heian2-bag
const BAG = 'heian2-bag',
  bag = JSON.parse(localStorage.getItem(BAG) || '{}');
export const items = () => ({ ...bag });
// quiet＝「もらった・渡した」の知らせを出さない
export function give(list, k = 1, quiet = false) {
  for (const n of [].concat(list || [])) {
    if (k < 0 && !bag[n]) continue;
    bag[n] = (bag[n] || 0) + k;
    if (bag[n] <= 0) delete bag[n];
    localStorage.setItem(BAG, JSON.stringify(bag));
    bus.emit('quest.item', { name: n, n: k, quiet });
  }
}


// chance:N は「その日・その人で N% だけ当たる」。今の版と同じ FNV ハッシュ（人の id と通しの日）
const fnv = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
// 通しの日（environment/clock.js の暦）
export const today = () => clock.now().day;

function one(p, ctx) {
  let m;
  if ((m = /^q:(\w+)(>=|<=|=|<|>)(\d+)$/.exec(p))) {
    const a = get(m[1]),
      b = +m[3];
    return m[2] === '>=' ? a >= b : m[2] === '<=' ? a <= b : m[2] === '<' ? a < b : m[2] === '>' ? a > b : a === b;
  }
  if ((m = /^chance:(\d+)$/.exec(p))) return fnv(String(ctx.who || '') + '|' + today()) % 100 < +m[1];
  if ((m = /^done>=(\d+)$/.exec(p))) return Object.keys(names).filter((k) => !k.includes(':') && done(k)).length >= +m[1];
  if ((m = /^days:(\w+)>=(\d+)$/.exec(p))) {
    const t = Q.at?.[m[1]];
    if (t == null) return false;
    if (t > today()) Q.at[m[1]] = today(); // 日付を戻したとき・暦が無かったころの保存は、今日から数え直す
    return today() - Q.at[m[1]] >= +m[2];
  }
  if ((m = /^by:(\w+(?:@\d+)?)=(maru|spider|tin)$/.exec(p))) return Q.by?.[m[1]] === m[2];
  // 昔のその頃に起きたことの噂：暦がその日の前後5日なら
  if ((m = /^cal:(\d+)\/(\d+)$/.exec(p))) {
    const n = clock.now(),
      d = Math.abs((n.month - 1) * 30 + n.dom - (+m[1] - 1) * 30 - m[2]);
    return Math.min(d, 360 - d) <= 5;
  }
  if ((m = /^gate:(\w+)$/.exec(p))) return !!Q.gate?.[m[1]];
  if ((m = /^has:(.+)$/.exec(p))) return !!bag[m[1]];
  // 羅城門の下の流れ者が都にいるか（nm_hama の 3・4＝南へ下った）
  if (p === 'hama:here') return get('nm_hama') < 3;
  if (p === 'hama:gone') return get('nm_hama') >= 3;
  if (words[p]) return words[p]();
  if (p === 'robot') return true;
  if ((m = /^robot(Tin|Maru|Spider)$/.exec(p))) return m[1] === { tin: 'Tin', mari: 'Maru', kumo: 'Spider' }[yobina.kind()]; // いまの姿（player/sugata.js）
  // 暦・時刻・天気・季節・市の日の言葉は clock.js（予定・声と同じ答え）
  return clock.word(p, ctx.place ?? null, ctx.day ?? clock.now().day, ctx.hour ?? clock.now().hour);
}
// true／false、知らない語が1つでもあれば null（その会話は出さない）
export function cond(c, ctx) {
  if (!c) return true;
  let ok = true;
  for (let p of String(c).split('&')) {
    p = p.trim();
    const neg = p.startsWith('!');
    const r = one(neg ? p.slice(1) : p, ctx);
    if (r == null) {
      note('条件', (neg ? '!' : '') + (/^[a-zA-Z]+:?/.exec(p.replace(/^!/, ''))?.[0] || p));
      return null;
    }
    if (r === neg) ok = false;
  }
  return ok;
}

// 文に @（プログラムが文を作る印）があるか。あれば、その会話は出さない
// プログラムが作る文のうち、扱えるもの
const MADE = {
  '@tanomiDobu': () => {
    if (get('kazari') < 1) {
      give('撫子');
      set('kazari=1');
    }
    return '子らが摘んできた撫子よ。部屋にでも飾っとくれ';
  },
};
// ほかのファイルが、文を作る印（@…）と条件の言葉を足す口（uranai.js）
export const made = (k, f) => (MADE[k] = f);
const words = {};
export const word = (k, f) => (words[k] = f);
export const said = (t, p) => MADE[t]?.(p) ?? t; // p＝話している相手
const atText = (t) => [].concat(t ?? []).some((s) => typeof s === 'string' && s.startsWith('@') && !MADE[s]);
const LATER = ['life', 'spot']; // ふつうの相手には出さない会話（決まった仕草の人・場所そのもの＝dialogForSpot）

export const bucket = (h) => (h >= 4 && h < 6 ? 'dawn' : h >= 6 && h < 11 ? 'morning' : h >= 11 && h < 14 ? 'noon' : h >= 14 && h < 17 ? 'afternoon' : h >= 17 && h < 19 ? 'dusk' : 'night');
// 出る時期: era（段）・from（その日から）・until（その日の前日まで）・when（時間帯）。会話・声・町の人に共通。今の版の heianEraOK・heianEraDayOf と同じ
const days = new Map(); // 年月日 → 通しの日（暦を毎回さがさない）
const dayOf = (a) => {
  const k = a.join();
  if (!days.has(k)) days.set(k, clock.dayOf(a));
  return days.get(k);
};
export const timeOK = (d, hour = clock.now().hour) => {
  if (d.when && ![].concat(d.when).includes(bucket(hour))) return false;
  if (d.era != null) {
    const e = clock.eraOK(d.era);
    if (e == null) return note('era', String(d.era)), false;
    if (!e) return false;
  }
  if (!d.from && !d.until) return true;
  const t = today();
  return (!d.from || t >= dayOf(d.from)) && (!d.until || t < dayOf(d.until));
};

// 人に出す会話を1本選ぶ（今の版の heianDialogFor の、名前のある人の部分と同じ順番）
// ①進行中の頼みごとの節目 ②まだ受けていない入口（q:xxx<1）と keep を、話しかけるたびに順番に ③ふだんの会話
const turn = {};
// 話すと、頼みごとが進む・品をもらう会話か
const moves = (d) => Object.values(d.nodes || {}).some((n) => n.gate || [].concat(n.set || []).some((e) => ((e = /^(\w+)=(\d+)$/.exec(e)), e && get(e[1]) < +e[2])));
export function dialogFor(L, charId, ctx, setpieceQ) {
  const names = L.quests || {};
  const mine = L.dialogs.filter((d) => {
    if (d.char !== charId) return false;
    const later = LATER.filter((k) => d[k] != null);
    if (later.length) {
      later.forEach((k) => note('項目', k));
      return false;
    }
    if (!timeOK(d, ctx.hour)) return false;
    if (Object.values(d.nodes || {}).some((n) => atText(n.t))) {
      note('@の文', d.id);
      return false;
    }
    return cond(d.if, { ...ctx, who: charId }) === true;
  });
  if (setpieceQ) {
    const re = new RegExp('(^|&)\\s*q:' + setpieceQ + '\\b'),
      sd = mine.find((d) => re.test(String(d.if || '')));
    if (sd) return sd;
  }
  const isEntry = (d) =>
      !!d.if &&
      String(d.if)
        .split('&')
        .some((p) => {
          const m = /^q:(\w+)<1$/.exec(p.trim());
          return !!m && !!names[m[1]];
        }),
    prog = mine.filter((d) => d.if && !isEntry(d) && !d.keep),
    rot = [...mine.filter(isEntry), ...mine.filter((d) => d.keep)];
  // 今の版は、途中の会話があれば必ずそれを先に出す。だが「まだかね」と待つだけの会話が、新しい頼みごとをずっとふさぐことがある。
  // そこで、話すと何かが進む会話だけを先に出し、待つだけの会話は、新しい頼みごとと順番に出す
  const go = prog.find(moves);
  if (go) return go;
  if (prog[0]) rot.push(prog[0]);
  if (rot.length) return rot[(turn[charId] = (turn[charId] ?? -1) + 1) % rot.length];
  return mine.find((d) => !d.if && !d.keep) || null;
}

// 名前のある人ではない相手（物語の人・通行人）に出す会話。c={ hid, who:[役…], tags:Set, key }。今の版の heianDialogFor の後ろ半分
export const entryOf = (L, d) => {
  for (const p of String(d.if || '').split('&')) {
    const m = /^q:(\w+)<1$/.exec(p.trim());
    if (m && L.quests?.[m[1]]) return m[1];
  }
  return null;
};
const usable = (d, hour, who, life) => !LATER.some((k) => d[k] != null && !(k === 'life' && [].concat(d.life).includes(life))) && !Object.values(d.nodes || {}).some((n) => atText(n.t)) && timeOK(d, hour) && cond(d.if, { hour, who }) === true;
// 場所そのものとの会話（kikimimi.js）
export const dialogForSpot = (L, id, hour) => L.dialogs.find((d) => d.spot === id && timeOK(d, hour) && cond(d.if, { hour }) === true) || null;
export function dialogForOther(L, c, hour) {
  const ok = L.dialogs.filter((d) => !d.char && usable(d, hour, c.key, c.life) && (!c.life || d.life));
  if (c.hid) {
    const d = ok.find((d) => d.hid === c.hid && d.if);
    if (d) return d;
  }
  const pool = ok.filter((d) => (!d.who || [].concat(d.who).some((w) => c.who.includes(w))) && (!d.at || [].concat(d.at).some((a) => c.tags.has(a))) && !(d.hid && d.hid !== c.hid && !d.who && !d.at)),
    going = pool.find((d) => d.if && !entryOf(L, d) && moves(d)) || pool.find((d) => entryOf(L, d)) || pool.find((d) => d.if);
  if (going) return going;
  const local = pool.filter((d) => d.at),
    from = local.length ? local : pool;
  return from[Math.floor(Math.random() * from.length)] || null;
}
// 一覧（questlist.js）用：いま話せて、その頼みごとを始める・進める会話
const about = new Map(); // 頼みごと → 条件にその名が出る会話（1度だけ作る）
export function leads(L, id, hour) {
  const v = get(id);
  if (!about.size)
    for (const d of L.dialogs)
      for (const m of new Set([...String(d.if || '').matchAll(/(?:^|&)\s*q:(\w+)/g)].map((m) => m[1]))) about.has(m) ? about.get(m).push(d) : about.set(m, [d]);
  return (about.get(id) || []).filter((d) => {
    if (!usable(d, hour, d.char || d.hid || '', [].concat(d.life || [])[0])) return false;
    if (v < 1) return entryOf(L, d) === id;
    return new RegExp('(^|&)\\s*q:' + id + '\\b').test(String(d.if || '')) && Object.values(d.nodes).some((n) => [].concat(n.set || []).some((e) => new RegExp('^' + id + '=(\\d+)').exec(e)?.[1] > v || !String(e).startsWith(id + '=')));
  });
}
