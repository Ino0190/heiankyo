import { saves } from '../core/save.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import * as quest from './quest.js';
/* 実績：都でしたことの積み重ね。名前と条件は今の版の HEIAN_ACH のまま。新しい土台でまだできないこと（童の鞠など）は、ここに並べない
   数は、知らせ deed { k, v } で増える。v があれば、違う種類の数を数える。保存は heian2-jisseki { c:{数}, s:{種類}, got:{id:日} } */
const KEY = 'heian2-jisseki',
  S = { c: {}, s: {}, got: {}, ...JSON.parse(saves.getItem(KEY) || '{}') };
let L = null,
  places = () => ({ found: new Set(), all: 1 }),
  dirty = false;
const C = (k) => S.c[k] || 0,
  K = (k) => (S.s[k] || []).length,
  at = (id) => places().found.has(id),
  found = (n) => places().found.size >= n,
  yado = () => JSON.parse(saves.getItem('heian2-yado') || '{}'),
  quests = () => Object.keys(L.quests).filter((k) => !k.includes(':') && quest.done(k)).length;
let achievements = [];
const LIST = [
  ['rajomon', '都の表玄関', '羅城門を見つけた', () => at('rajomon')],
  ['tour', '天翔ける童', '空の旅を終わりまで見た', () => C('tour') >= 1],
  ['funaoka', '船岡の頂', '船岡山の山頂に登った', () => at('funaokaTop')],
  ['toba', '都の外へ', '鳥羽津まで行った', () => at('tobatsu')],
  ['disc10', '都の歩き始め', '名所を10か所発見した', () => found(10)],
  ['disc30', '都の道に明るい', '名所を30か所発見した', () => found(30)],
  ['discAll', '都のすみずみ', 'すべての名所を発見した', () => found(places().all)],
  ['walk1', '歩き初め', '歩いて1km進んだ', () => C('walk') >= 1000],
  ['walk10', '健脚', '歩いて10km進んだ', () => C('walk') >= 10000],
  ['walk42', '鉄の足', '歩いて42km進んだ', () => C('walk') >= 42000],
  ['hover10', '風を切る童', '浮いて10km走った', () => C('hover') >= 10000],
  ['loop', '京の外回り', '都の四隅（京極と一条・九条の角）をすべて回った', () => K('corner') >= 4],
  ['talk10', '顔見知り', '10人と話した', () => K('talk') >= 10],
  ['talk50', '町の噂好き', '50人と話した', () => K('talk') >= 50],
  ['talk200', '都の顔', '200人と話した', () => K('talk') >= 200],
  ['named30', '名のある人々', '名前のある住人30人と話した', () => K('char') >= 30],
  ['find10', '拾い上手', '落ちている物を10個拾った', () => C('find') >= 10],
  ['find50', '目ざとい童', '落ちている物を50個拾った', () => C('find') >= 50],
  ['koyasu', '南の海の貝', '子安貝を拾った', () => C('koyasu') >= 1],
  ['pray10', '信心深い', '10回拝んだ', () => C('pray') >= 10],
  ['pray50', '願をかける童', '50回拝んだ', () => C('pray') >= 50],
  ['yado1', 'ねぐらの確保', '居候先が1か所できた', () => Object.keys(yado().at || {}).length >= 1],
  ['yado3', '三つの寝床', '居候先が3か所すべてできた', () => Object.keys(yado().at || {}).length >= 3],
  ['sleep1', '巻かれて朝', '居候先で一晩休んだ', () => (yado().slept || 0) >= 1],
  ['sleep10', '居候暮らし', '居候先で10晩休んだ', () => (yado().slept || 0) >= 10],
  ['niage30', '人夫の仲間', '荷揚げで通算30俵を運んだ', () => C('niage') >= 30],
  ['waka5', 'なぞなぞ名人', '若君のなぞなぞ5題すべてに当てた', () => K('waka') >= 5],
  ['trade1', '初めての買い物', '市で品を替えた', () => C('trade') >= 1],
  ['gift10', '贈り上手', '人に10回贈り物をした', () => C('gift') >= 10],
  ['follow5', '追跡者', '牛車・荷車・行列に5回ついていった', () => C('follow') >= 5],
  ['follow20', '影のごとく', '牛車・荷車・行列に20回ついていった', () => C('follow') >= 20],
  ['photo10', '絵師見習い', '都を10枚写した', () => C('photo') >= 10],
  ['tsuri1', '釣り初め', '初めて魚を釣り上げた', () => K('fish') >= 1],
  ['tsuriMany', '釣りの手だれ', '釣った魚が3種になった', () => K('fish') >= 3],
  ['tsuriAll', '川の主', '釣れる魚をすべて釣った（鮎・鮒・ハヤ・鯉・鯰・ドジョウ）', () => K('fish') >= 6],
  ['fue', '笛の音', '笛を吹いた', () => C('fue') >= 1],
  ['hayashi', '囃子を呼ぶ', '笛に囃子方が加わった', () => C('hayashi') >= 1],
  ['kemari20', '蹴鞠の一人前', '蹴鞠が20回続いた', () => C('kemari') >= 20],
  ['kemari30', '鞠の上手', '蹴鞠が30回続いた', () => C('kemari') >= 30],
  ['kemari50', '蹴鞠の名手', '蹴鞠が50回続いた', () => C('kemari') >= 50],
  ['mariball', '鞠の童の鞠', '鞠の童の風船の鞠を出した', () => C('mariball') >= 1],
  ['quest1', '頼まれ事始め', '頼みごとを1本済ませた', () => quests() >= 1],
  ['quest10', '頼れる童', '頼みごとを10本済ませた', () => quests() >= 10],
  ['quest30', '都の頼みの綱', '頼みごとを30本済ませた', () => quests() >= 30],
  ['gates', '門籍三通', '内裏・後宮・邸の門籍がそろった', () => ['dairi', 'kokyu', 'tei'].every((g) => quest.Q.gate?.[g])],
  ['seasons', '四季を巡る', '春・夏・秋・冬を都で過ごした', () => K('season') >= 4],
  ['rain', '雨の中を', '雨の日に都を歩いた', () => C('rain') >= 1],
  ['hyakki', '百鬼に遭う', '百鬼夜行に行き合った', () => !!quest.Q.gate?.hyakki, true],
  ['shotai', '昌泰の変の後', '昌泰四年正月二十五日（昌泰の変）を越えた', () => clock.now().day >= clock.dayOf([901, 1, 25]), true], // true＝果たすまで名を伏せる
];
bus.on('deed', ({ k, v, n = 1, top }) => {
  if (v != null) {
    const l = (S.s[k] ||= []);
    if (l.includes(v)) return;
    l.push(v);
  } else S.c[k] = top ? Math.max(C(k), top) : C(k) + n;
  dirty = true;
});
export function load(lines, f) {
  L = lines;
  places = f;
  achievements = [...LIST];
  for (const a of lines.ach || []) {
    const conditions = [].concat(a.any ?? a.if ?? []).filter(Boolean);
    if (!a.id || !a.ja || !conditions.length || achievements.some(row => row[0] === a.id)) continue;
    achievements.push([a.id, a.ja, a.cj, () => conditions.some(c => quest.cond(c, {}) === true), a.hidden]);
  }
}
const CORNER = [[-2224, -715], [2224, -715], [-2224, 4525], [2224, 4525]];
let last = null;
// 500ms ごと（kikigaki.js）
export function tick(eye) {
  if (eye.walk && !eye.ride && !eye.room) {
    if (last) {
      const d = Math.hypot(eye.x - last[0], eye.z - last[1]);
      if (d > 0.1 && d < 8) bus.emit('deed', { k: eye.hover ? 'hover' : 'walk', n: d });
      if (d > 0.1 && clock.on('rain') === true && !C('rain')) bus.emit('deed', { k: 'rain' });
    }
    last = [eye.x, eye.z];
    CORNER.forEach(([x, z], i) => Math.hypot(eye.x - x, eye.z - z) < 70 && bus.emit('deed', { k: 'corner', v: i }));
  } else last = null;
  const s = clock.now().season;
  if (s && !S.s.season?.includes(s)) bus.emit('deed', { k: 'season', v: s });
  const fresh = achievements.filter((a) => !S.got[a[0]] && a[3]());
  for (const a of fresh) S.got[a[0]] = clock.now().day;
  if (fresh.length) {
    bus.emit('notice', { t: `実績　${fresh[0][1]}${fresh.length > 1 ? `（ほか${fresh.length - 1}件）` : ''}` });
    for (const a of fresh) bus.emit('note', { t: `実績「${a[1]}」。${a[2]}。` });
  }
  if (dirty || fresh.length) (dirty = false), saves.setItem(KEY, JSON.stringify(S));
}
export const list = () => achievements.map(([id, name, how, , hide]) => ({ id, name: hide && !S.got[id] ? '？' : name, how: hide && !S.got[id] ? '' : how, day: S.got[id] || 0 }));
export const info = () => S;
