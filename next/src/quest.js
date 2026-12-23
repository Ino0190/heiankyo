/* 頼みごとの進み具合（{ 名前: 数 }）と、台詞の条件 if・set。保存先は heian2-quest。
   初回だけ、今の版の heian-quest があれば写す（今の版の保存には書き込まない）。
   知らない条件・書き方は、その会話・選択肢を出さずに unknown に名前を記録する（報告用。window.heian.unknown） */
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
      if (m) Q[m[1]] = +m[2];
      else note('set', p.trim());
    }
  save();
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
// 通しの日：新しい土台にはまだ暦が無いので、手元の日付で数える（報告に書く）
export const today = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);

function one(p, ctx) {
  let m;
  if ((m = /^q:(\w+)(>=|<=|=|<|>)(\d+)$/.exec(p))) {
    const a = get(m[1]),
      b = +m[3];
    return m[2] === '>=' ? a >= b : m[2] === '<=' ? a <= b : m[2] === '<' ? a < b : m[2] === '>' ? a > b : a === b;
  }
  if ((m = /^chance:(\d+)$/.exec(p))) return fnv(String(ctx.who || '') + '|' + today()) % 100 < +m[1];
  if (p === 'day') return ctx.hour >= 6 && ctx.hour < 18; // 今の版と同じ区切り
  if (p === 'night') return ctx.hour >= 19 || ctx.hour < 4.5;
  return null;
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
const atText = (t) => [].concat(t ?? []).some((s) => typeof s === 'string' && s.startsWith('@'));
const LATER = ['era', 'from', 'until', 'when', 'tier', 'auto', 'life', 'hid', 'spot']; // まだ扱わない項目

// 人に出す会話を1本選ぶ（今の版の heianDialogFor の、名前のある人の部分と同じ順番）
// ①進行中の頼みごとの節目 ②まだ受けていない入口（q:xxx<1）と keep を、話しかけるたびに順番に ③ふだんの会話
const turn = {};
export function dialogFor(L, charId, ctx, setpieceQ) {
  const names = L.quests || {};
  const mine = L.dialogs.filter((d) => {
    if (d.char !== charId) return false;
    const later = LATER.filter((k) => d[k] != null);
    if (later.length) {
      later.forEach((k) => note('項目', k));
      return false;
    }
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
  if (prog[0]) return prog[0];
  if (rot.length) return rot[(turn[charId] = (turn[charId] ?? -1) + 1) % rot.length];
  return mine.find((d) => !d.if && !d.keep) || null;
}
