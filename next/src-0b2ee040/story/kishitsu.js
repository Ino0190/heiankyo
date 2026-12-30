import { saves } from '../core/save.js';
import * as clock from '../environment/clock.js';
/* 気質と、町でよく会う人。
   気質：町の人は、噂好き・働き者・慎重・皮肉屋・信心・遊び好き のどれか。気質で、選ぶ話の種類（KISHITSU_TOPIC）と、その気質だけの台詞が変わる
   よく会う人（faces 42人）：名前や国や事情を持つ人。同じ日・同じ所では同じ人に割り当て、話を順に聞ける。2つ聞くと、吹き出しに名が出る
   割り当て方・割合・台詞は今の版のまま（heianKishitsuAssign・heianFaceAssign・heianFaceLine）。聞いた数は heian2-faces に残る */
const KEY = 'heian2-faces';
let L = null,
  place = '',
  of = new Map(); // 人の key → 顔のある人
const seen = JSON.parse(saves.getItem(KEY) || '{}');
const hash = (s) => {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
};
export const load = (lines) => (L = lines);
export const moved = () => new Set(L.FACE_MOVED || []); // 顔のある人だけが言う台詞
export function assign(cands, tags, day) {
  if (!L) return;
  const at = [...tags].filter((t) => t !== 'any').sort().join('|') + '#' + day;
  if (at !== place) of.clear(), (place = at);
  const live = new Set(cands.map((c) => c.key));
  for (const k of of.keys()) if (!live.has(k)) of.delete(k);
  const used = new Set([...of.values()].map((f) => f.id));
  for (const c of cands) {
    if (!c.id && !c.hid && !c.data) {
      let f = of.get(c.key);
      if (f && f.who !== c.who) of.delete(c.key), (f = null);
      if (!f && /^[wmi]/.test(c.key)) {
        const ok = (L.faces || []).filter((q) => !used.has(q.id) && q.who === c.who && (q.sex !== 'f' || c.female) && (q.sex !== 'm' || !c.female) && (!q.at || [].concat(q.at).some((a) => tags.has(a))) && (!q.ware || [].concat(c.ware || []).includes(q.ware)));
        if (ok.length) of.set(c.key, (f = ok[hash(at + '#' + c.key) % ok.length])), used.add(f.id);
      }
      c.face = f || null;
    }
    c.kishitsu = c.face?.kukuri?.kishitsu || (c.id && L.KISHITSU?.[c.id]) || mix(c);
  }
}
const mixed = new Map();
function mix(c) {
  const k = c.who + c.key;
  if (mixed.has(k)) return mixed.get(k);
  const es = Object.entries(L.KISHITSU_MIX?.[c.who] || L.KISHITSU_MIX?.['既定'] || {});
  let r = ((hash('k#' + c.key) % 10007) / 10007) * es.reduce((a, [, w]) => a + w, 0),
    out = es.at(-1)?.[0];
  for (const [n, w] of es) if ((r -= w) < 0) { out = n; break; }
  mixed.set(k, out);
  return out;
}
export const suits = (p, s) => s.kishitsu == null || [].concat(s.kishitsu).includes(p.kishitsu);
export const weight = (p, s) => (s.kind && p.kishitsu ? (L.KISHITSU_TOPIC?.[p.kishitsu]?.[s.kind] ?? 1) : 1);
// 顔のある人の、次のひとこと。cond(条件, 所) と whenOK は voices.js から
export function line(p, recent, cond, whenOK) {
  const f = p.face;
  if (!f) return null;
  const at = [].concat(f.at || 'any')[0];
  for (const [k, t] of Object.entries(f.react || {})) if (!recent.includes(t) && Math.random() < 0.4 && cond(k, at)) return t;
  const later = Object.entries(f.era || {}).find(([k]) => clock.eraOK(k) === true)?.[1], // 右大臣の左遷のあとなど、時の段が変わると言うことも変わる
    ls = later?.lines || f.lines || [],
    from = seen[f.id] || 0;
  for (let i = 0; i < ls.length; i++) {
    const k = (from + i) % ls.length,
      o = typeof ls[k] === 'string' ? { t: ls[k] } : ls[k];
    if (!whenOK(o) || (o.if && !cond(o.if, at)) || recent.includes(o.t)) continue;
    seen[f.id] = k + 1;
    seen[f.id + '#n'] = (seen[f.id + '#n'] || 0) + 1;
    saves.setItem(KEY, JSON.stringify(seen));
    return o.t;
  }
  return null;
}
export const nameOf = (p) => (p.face && seen[p.face.id + '#n'] >= 2 ? (p.face.name ? p.face.name + '・' + p.face.who : p.face.call) : null);
export const info = () => [...of].map(([k, f]) => [k, f.id, seen[f.id + '#n'] || 0]);
