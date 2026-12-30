import { saves } from '../core/save.js';
import { hypot } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
import * as town from './town.js';
import * as yado from './yado.js';
/* 羅城門の下の流れ者（浜主）との、日を重ねる話。楼上を借りたあと、一日に一つずつ話が進み、名を教えてくれる。26日たつと南へ去り、都で噂が聞ける
   場面・台詞・出る日の決まりは、今の版の quests/serial-hirotari.js（window.HEIAN_HIROTARI_STORY の SCENES・RUMORS と talk・tick）のまま。進み具合は heian2-hama に別に持つ
   西市へ来てもらった時（nm_hama=2）は去らない。南へ行かせた時（3）は、目を離したすきに去る */
const KEY = 'heian2-hama',
  S = { start: null, night1: null, nights: 0, days: [], read: [], rumors: [], last: null, seen: null, back: false, rain: false, later: null, named: false, gone: null, ...JSON.parse(saves.getItem(KEY) || '{}') },
  save = () => saves.setItem(KEY, JSON.stringify(S)),
  today = () => clock.now().day,
  story = () => window.HEIAN_HIROTARI_STORY;
const HID = 'rajo_hirotari',
  STAY = 26, // 去るまでの日数
  GATE = [7, 4539.2]; // 立っている所
const come = (d) => S.days.includes(d) || (S.days.push(d), (S.days = S.days.slice(-64)));
export const label = () => (S.named ? '浜主' : '流れ者');
quest.word('hama:here', () => S.gone == null);
quest.word('hama:gone', () => S.gone != null);
yado.waker.rajo = () => (S.start != null && S.gone == null ? label() : null); // 朝、ねじを巻いてくれた人
bus.on('yado.in', ({ id }) => {
  if (id !== 'rajo' || !yado.has('rajo')) return; // 借りる前に、縁から見に入っただけの時は数えない
  const d = today();
  S.start ??= d;
  if (S.seen != null && d - S.seen >= 3 && !S.read.includes('seat')) S.back = true;
  S.seen = d;
  come(d);
  if (clock.on('rain') === true && S.nights > 0 && !S.read.includes('rain')) S.rain = true;
  save();
});
bus.on('yado.sleep', ({ id }) => {
  if (id !== 'rajo') return;
  S.start ??= today();
  S.nights++;
  S.night1 ??= today();
  save();
});
// 今日の話。一日に一つ
function next() {
  const d = today(),
    un = (k) => !S.read.includes(k);
  if (S.start == null || S.gone != null) return null;
  come(d);
  save();
  if (S.last === d) return null;
  if (S.nights >= 1 && un('winding') && d >= S.night1 + 1) return 'winding';
  if (S.rain && un('rain')) return 'rain';
  if (!S.named && S.days.length >= 3 && d >= S.start + 4 && (S.later == null || d - S.later >= 5)) return 'name';
  if (S.back && un('seat')) return 'seat';
  if (d >= S.start + 12 && un('south')) return 'south';
  return null;
}
const BACK = [['ほかの話', '$start'], ['ではまた', '$end']];
function scene(k) {
  const q = story().SCENES[k];
  return {
    t: q.start.ja,
    c: [
      ...q.choices.map((c) => [
        c.label.ja,
        {
          make() {
            S.last = today();
            if (!c.defer && !S.read.includes(k)) S.read.push(k);
            if (k === 'name' && c.defer) S.later = today();
            if (c.revealsName) S.named = true;
            save();
            return { t: c.reply.ja, c: BACK };
          },
        },
      ]),
      ['また今度', '$end'],
    ],
  };
}
// 去って2日たつと、羅城門のあたりの旅人・河岸の人夫・鳥羽の船頭が噂を知っている
const NEAR = {
  gate: (p, v) => p.who === '旅人' && hypot(v.x, v.z - 4543) < 150,
  porter: (p, v) => !p.id && p.who === '人夫' && Math.abs(v.z - 3299) < 150 && Math.min(Math.abs(Math.abs(v.x) - 860), Math.abs(Math.abs(v.x) - 714)) < 150,
  boat: (p, v) => p.who === '船頭' && hypot(v.x - 128, v.z - 7230) < 250,
};
function rumor(p) {
  if (S.gone == null || today() < S.gone + 2 || p.hid || !p.pos) return null;
  const v = p.pos(),
    k = Object.keys(NEAR).find((k) => !S.rumors.includes(k) && NEAR[k](p, v)),
    q = k && story().RUMORS[k];
  return q && {
    label: '羅城門の下にいた男のことを聞く',
    node: { t: q.start.ja, c: q.choices.map((c) => [c.label.ja, { make: () => (S.rumors.push(k), save(), { t: c.reply.ja, c: BACK }) }]) },
  };
}
talk.offer((p) => {
  if (!story() || p.setpiece) return null;
  if (p.hid !== HID) return rumor(p);
  if (S.start == null && yado.has('rajo')) (S.start = today()), save();
  const k = next();
  return k && { label: '少し話す', node: scene(k) };
});
export function tick(eye) {
  for (const id of ['hama', 'hama_ichi']) for (const o of town.of(id)) o.called = S.named ? '浜主' : null;
  if (S.start > today()) (S.start = today()), save(); // 日付を戻したとき
  if (S.gone != null) return;
  const nm = quest.get('nm_hama');
  if (nm === 2 || (nm < 3 && (S.start == null || today() < S.start + STAY))) return;
  if (hypot(eye.x - GATE[0], eye.z - GATE[1]) < 300 || eye.room || talk.isOpen()) return; // 目の前では去らない
  S.start ??= today();
  S.gone = today();
  save();
}
export const info = () => ({ ...S });
export const _set = (o) => (Object.assign(S, o), save()); // 検査用
