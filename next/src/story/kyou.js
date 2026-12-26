import { hypot, abs } from '../core/core.js';
import * as clock from '../environment/clock.js';
import { U } from '../environment/air.js';
import * as music from '../environment/music.js';
import * as hyakki from './hyakki.js';
import * as fish from './fish.js';
import * as fune from './fune.js';
import * as koma from './koma.js';
import * as sugo from './sugo.js';
import * as tako from './tako.js';
import * as uranai from './uranai.js';
import * as yumi from './yumi.js';
import * as quest from './quest.js';
/* 今日の都：その日その時刻に、都のどこで何をしているか。行の並びと言葉は、今の版の「今日できること」（heianTodayItems）のまま（凧・荷揚げ・夕占は、こちらで足した）
   場所と時刻は、それぞれの遊びの決まりをそのまま読む。画面は「頼みごと」の札（questlist.js）と、地図（chizu.js）の印 */
const KEMARI = [9, 16.5];
let places = {};
export const load = (p) => (places = p);
const H = (h) => {
  const m = Math.round((h % 1) * 60);
  return h === 12 ? '正午' : `${h < 12 ? '午前' : '午後'}${Math.floor(h > 12 ? h - 12 : h)}時${m ? (m === 30 ? '半' : m + '分') : ''}`;
};
export const night = () => U.uNight.value > 0.6;
// いまの場所の名前
const near = (x, z, r = 260) => {
  let n = '',
    d = r;
  for (const [id, p] of Object.entries(places)) if (!/^(watch|fixed|overview)/.test(id) && hypot(p.x - x, p.z - z) < d) (d = hypot(p.x - x, p.z - z)), (n = p.name);
  return n;
};
export function list(eye) {
  const { hour: h, day } = clock.now(),
    rain = clock.word('rain') === true,
    dark = night(),
    out = [],
    first = (l, f) => l.slice().sort((a, b) => hypot(f(a)[0] - eye.x, f(a)[1] - eye.z) - hypot(f(b)[0] - eye.x, f(b)[1] - eye.z))[0],
    later = (sp) => {
      const n = sp.find(([a]) => h < a);
      return n ? H(n[0]) + 'から' : '明日の朝から';
    },
    on = (sp) => sp.some(([a, b]) => h >= a && h < b),
    add = (key, open, name, t, x, z, look, extra) => out.push({ key, open, name, t, x, z, look: look || [x, z - 10], ...extra });
  const m = clock.word('east') ? ['東市', 'eastMarket'] : ['西市', 'westMarket'],
    M = places[m[1]],
    at = M.spawn || [M.x, M.z],
    s = m[0] === '東市' ? 1 : -1;
  if (!dark) {
    const open = clock.word('open', m[1]) === true || clock.word('closing', m[1]) === true;
    add('ichi', open, m[0], open ? `${m[0]}が立っている` : `今日は${m[0]}が開く（${h < 12 ? '正午から' : '今日はもう閉まった'}）`, ...at, M.look, { over: !open && h >= 12 });
    add('niage', on([[6, 18]]), m[0] + 'の河岸', on([[6, 18]]) ? `${m[0]}の河岸で荷揚げをしている。手伝うと、駄賃がもらえる` : `${m[0]}の河岸の荷揚げ（${later([[6, 18]])}）`, s * 851, 3291, [s * 860, 3291]);
  }
  {
    const S = first(yumi.SITES, (q) => [q.x, q.sz]),
      sp = yumi.HOURS;
    add('yumi', on(sp), S.name + 'の射場', on(sp) ? `${S.name}の射場で、${rain ? '雨の中でも' : ''}弓の稽古をしている。射手に頼むと射させてもらえる` : `${S.name}の射場で弓の稽古（${later(sp)}）`, S.x, S.sz + Math.sign(S.sz - S.tz) * 5, [S.x, S.tz]);
  }
  add('kemari', on([KEMARI]), '朝堂院の蹴鞠', on([KEMARI]) ? '朝堂院で官人が蹴鞠をしている。話しかけると、輪に入れる' : `朝堂院の蹴鞠（${later([KEMARI])}）`, -39, 539, [-39, 526]);
  {
    const L = rain ? [koma.SHELTER] : koma.SITES,
      names = rain ? ['東市の北門の下'] : ['庶民街区の小路', '東市の北門の前', '六角堂の前'],
      q = first(L, (c) => c),
      n = names[L.indexOf(q)],
      sp = [koma.HOURS];
    add('koma', on(sp), n + 'の独楽', on(sp) ? `${rain ? '雨なので、' : ''}${n}で童が独楽を回している（話しかけると勝負できる）` : `独楽回し（${later(sp)}）`, q[0], q[1] + 6, [q[0], q[1]]);
  }
  {
    const S = first(fune.stops(), (q) => [q.x, q.z]);
    if (S) add('fune', on([fune.HOURS]), `${S.line}・${S.name}の船着場`, on([fune.HOURS]) ? `${S.line}の${S.name}の船着場に荷舟がいる（船頭に頼むと乗せてもらえる）` : `荷舟（${later([fune.HOURS])}）`, S.x, S.z, [S.wx, S.z]);
  }
  {
    const S = first(sugo.sites(rain), (q) => q),
      sp = [sugo.HOURS];
    if (S) {
      const n = near(S[0], S[1]);
      add('sugo', on(sp), (n || '辻') + 'の盤双六', on(sp) ? `${n ? n + 'の' : rain ? '' : '近くの'}${rain ? '軒下' : '辻'}で盤双六を打っている。代わって打たせてもらえる` : `辻の盤双六（${later(sp)}）`, S[0] + 1.6, S[1] + 1.6, S);
    }
  }
  if (!dark) {
    const S = first(fish.SPOTS.filter((q) => !q.no), (q) => [q.x, q.z]);
    add('tsuri', on([[5, 18]]), S.name, on([[5, 18]]) ? `${S.name}で釣りができる。竿は、そばの釣り人に借りられる` : `釣り（${later([[5, 18]])}）`, S.x, S.z, [S.lx, S.lz]);
    const K = first(tako.info().kites.map((k) => k.waka), (q) => q);
    if (K && !rain) add('tako', on([tako.HOURS]), (near(...K) || '邸') + 'の凧', on([tako.HOURS]) ? '邸の門の前で、若君が凧を揚げている' : `若君の凧（${later([tako.HOURS])}）`, K[0], K[1] + 4, K);
    if (rain) add('hentsugi', true, m[0], '市の軒下で、雨宿りの人と偏つぎ（漢字の遊び）ができる', ...at, M.look);
  }
  const T = uranai.TSUJI;
  if (h >= 12 && h < T.hours[1]) add('yuke', on([T.hours]), '五条大路と西洞院大路の辻', on([T.hours]) ? '夕暮れの辻で、夕占ができる。通る人の声が、答えになる' : `辻の夕占（${later([T.hours])}）`, T.x, T.z + 14, [T.x, T.z]);
  if (dark) {
    const S = first(music.ESTATES, (q) => [q.x, q.z]);
    add('fue', true, S.name + 'の塀の外', `${S.name}の中で、誰かが笛を吹いている。塀の外の通りで聞こえる`, S.x, S.z + S.hd + 8, [S.x, S.z]);
    if (hyakki.isDay(day + (h >= 12 ? 1 : 0))) add('hyakki', h >= 1 && h < 3, '二条大宮の辻', '今夜は夜行日。丑の刻（午前1〜3時）、二条大宮の辻を何かが通るかもしれない', 607, 742, [582, 716]);
    const O = places.onmyoryo,
      clear = clock.word('clear') === true;
    if (O) add('hoshi', clear, O.name, clear ? '晴れた夜。陰陽寮で、陰陽師に星の話を聞ける' : `今夜は${rain ? '雨' : '曇り'}で星が見えない（晴れた夜に陰陽寮で星の話）`, ...O.spawn, O.look, { over: !clear });
  }
  return out.filter((o) => !o.over || o.key === 'ichi').sort((a, b) => b.open - a.open);
}
