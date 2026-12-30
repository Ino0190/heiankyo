import { saves } from '../core/save.js';
import { floor, clamp } from '../core/core.js';
import { gunzip } from '../core/core.js';
import * as bus from '../core/bus.js';
/* 暦・時刻・天気。都の「いま」を持つのはここだけ。ほかのファイルは now() と on() で聞き、変わったことは知らせで受ける。
   暦と天気は今の版から書き出した物（tools/export_calendar.mjs → data/calendar.json.gz）。同じ日は今の版と同じ月日・同じ天気になる。
   - 都の1日＝実時間480分（1時間＝20分。今の版と同じ。人の歩く速さ 1.3m/秒 はこれに合わせてある）
   - 話している間は止まる。時刻の帯を動かしたら、その時刻へ飛ぶ
   - 日付と時刻は heian2-clock に保存する（検査の時は読まない・書かない）
   知らせ: hour { h, day }（時刻が1分以上動いた）・day { day }（日が替わった）・weather { w }（いまの天気が替わった） */
let C,
  day = 54,
  hour = 6.8,
  talking = false,
  weather = 'clear',
  sentHour = -1,
  savedAt = 0;
const KEY = 'heian2-clock',
  test = navigator.webdriver || new URLSearchParams(location.search).has('still');
// 1日ぶん: { y, month, leap, dom, w, kind, h0, h1, snow, thunder, drought, sunrise, sunset, ..., season, felt, plants, doy }
const row = (d) => {
  const r = C.days[clamp(floor(d), 1, C.days.length) - 1];
  return {
    y: r[0], month: r[1], leap: !!r[2], dom: r[3], w: C.weathers[r[4]], kind: C.kinds[r[5]], h0: r[6], h1: r[7], snow: !!r[8], thunder: !!r[9],
    drought: r[10], sunrise: r[11], sunset: r[12], shotai4: !!r[13], wet: r[14], after: r[15], yudachi: !!r[16],
    felt: C.seasons[r[17]], plants: r[18], doy: r[19],
    season: r[1] <= 3 ? 'spring' : r[1] <= 6 ? 'summer' : r[1] <= 9 ? 'autumn' : 'winter', // 当時の暦: 正〜三月が春
  };
};
// その日・その刻の天気。降る日は降る刻だけ雨でほかは曇り、夕立の日は15〜17時だけ雨（今の版の heianWeatherNow と同じ）
const weatherAt = (d, h) => {
  const x = row(d);
  if (x.w === 'rain') return h >= x.h0 && h < x.h1 ? 'rain' : 'cloudy';
  return x.yudachi && h >= 15 && h < 17 ? 'rain' : x.w;
};
export async function load() {
  C = JSON.parse(new TextDecoder().decode(await gunzip('calendar.json.gz')));
  day = C.start;
  const q = new URLSearchParams(location.search);
  if (!test)
    try {
      const s = JSON.parse(saves.getItem(KEY) || 'null');
      if (s && Number.isFinite(s.day) && Number.isFinite(s.hour)) (day = s.day), (hour = s.hour);
    } catch (e) {
      console.error('保存した日付が読めません', e);
    }
  if (q.has('day')) day = +q.get('day');
  if (q.has('hour')) hour = +q.get('hour');
  weather = weatherAt(day, hour);
}
bus.on('talk.start', () => (talking = true));
bus.on('talk.end', () => (talking = false));
function changed(force) {
  const w = weatherAt(day, hour);
  if (w !== weather) (weather = w), bus.emit('weather', { w });
  if (force || Math.abs(hour - sentHour) >= 1 / 60) (sentHour = hour), bus.emit('hour', { h: hour, day });
  if (!test && performance.now() - savedAt > 5000) {
    savedAt = performance.now();
    saves.setItem(KEY, JSON.stringify({ day, hour: Math.round(hour * 100) / 100 }));
  }
}
// 毎フレーム（main.js の tick.every）。dt＝実時間の秒
export function tick(dt) {
  if (talking || test) return;
  hour += (dt / (C.dayMinutes * 60)) * 24;
  if (hour >= 24) {
    hour -= 24;
    day = Math.min(day + 1, C.days.length);
    bus.emit('day', { day });
  }
  changed(false);
}
// 時刻へ飛ぶ（時刻の帯・検査）。日は変えない
export function setHour(h) {
  hour = ((h % 24) + 24) % 24;
  changed(true);
}
export function setDay(d) {
  day = clamp(floor(d), 1, C.days.length);
  bus.emit('day', { day });
  changed(true);
}
// 月の満ち欠け（0＝朔・0.5＝望）。その月が29日か30日かで割る（今の版の heianLunarPhase と同じ）
export const moonAge = (d) => {
  const dom = row(d).dom;
  let k = 1;
  while (k < 31 && floor(d) + k <= C.days.length && row(d + k).dom !== 1) k++;
  return (dom - 1) / (floor(d) + k > C.days.length ? 30 : dom + k - 1);
};
export const monthOf = (d) => row(d).month;
// その日に降るか（雪・夕立も）。雨の御卜（story/uranai.js）の答え合わせ
export const rained = (d) => row(d).w === 'rain' || row(d).yudachi;
// 年の日の植物の様子（今の版の heianPlantState。季節の木は season.js）
export const plants = (doy) => C.plants[clamp(floor(doy), 1, C.plants.length) - 1];
// いまの都：{ day, hour, weather, ...その日の暦 }
export const now = () => ({ day, hour, weather, ...row(day) });
// 暦の言葉。年の名（昌泰四年七月十四日までは「昌泰四年」と呼ぶ）・月日・刻
const NUM = (n) => {
  const d = '〇一二三四五六七八九';
  if (n <= 10) return n === 10 ? '十' : d[n];
  if (n < 20) return '十' + d[n - 10];
  return d[floor(n / 10)] + '十' + (n % 10 ? d[n % 10] : '');
};
export function label(d = day) {
  const x = row(d),
    y = C.years.find((v) => v[0] === x.y);
  return { year: x.shotai4 ? '昌泰四年' : y[1], eto: y[2], date: (x.leap ? '閏' : '') + (x.month === 1 ? '正' : NUM(x.month)) + '月' + NUM(x.dom) + '日' };
}
// 刻の名（子の刻…）
export const koku = (h) => '子丑寅卯辰巳午未申酉戌亥'[floor(((h + 1) % 24) / 2)] + 'の刻';
export const WEATHER_NAME = { clear: '晴れ', cloudy: '曇り', rain: '雨', snow: '雪' };
// 話の段（昌泰の世・当日・延喜の世…）。いまの段の番号
export const phase = (d = day) => {
  let i = 0;
  for (let k = 0; k < C.phases.length; k++) if (C.phases[k][2] <= d) i = k;
  return i;
};
export const phaseIndex = (id) => C.phases.findIndex((p) => p[0] === id);
// era の書き方（今の版の heianEraOK と同じ）: 'engi'・['tojitsu','chokugo']・'>=engi'・'<tojitsu'
export function eraOK(spec, d = day) {
  if (spec == null) return true;
  const cur = phase(d),
    one = (s) => {
      const m = /^(>=|<=|<|>)?(\w+)$/.exec(String(s)),
        i = m ? phaseIndex(m[2]) : -1;
      if (i < 0) return null;
      return m[1] === '>=' ? cur >= i : m[1] === '<=' ? cur <= i : m[1] === '<' ? cur < i : m[1] === '>' ? cur > i : cur === i;
    },
    r = [].concat(spec).map(one);
  return r.includes(null) ? null : r.some(Boolean);
}
// [年, 月, 日, 閏?] → 通しの日。表より先の年はずっと先、前の年はずっと前
export function dayOf(a) {
  const [y, m, dm, leap] = a,
    i = C.days.findIndex((r) => r[0] === y && r[1] === m && r[3] === dm && !!r[2] === !!leap);
  return i >= 0 ? i + 1 : y > C.days[C.days.length - 1][0] ? Infinity : -Infinity;
}
/* 条件の言葉。予定（people.json）・会話の if・声のどれも、ここで答える。知らない言葉は null（使う側が報告に書く）
   place＝地点の印（'westMarket' なら西市の日で考える） */
const PLANT = ['ume', 'sakura', 'kouyou', 'wakaba', 'karegi'];
export function word(w, place = null, d = day, h = hour) {
  const x = row(d),
    wx = d === day && h === hour ? weather : weatherAt(d, h),
    east = x.dom <= C.marketSwitchDay,
    md = place === 'westMarket' ? !east : east;
  switch (w) {
    case 'east': return east; // 月の1〜15日は東市、16日からは西市（『延喜式』）
    case 'west': return !east;
    case 'marketDay': return md;
    case 'offDay': return !md;
    case 'open': return md && h >= 12 && h < 16; // 関市令: 午の時に開き、日の入る前に鼓で散る
    case 'closing': return md && h >= 16 && h < 17.5;
    case 'day': return h >= 6 && h < 18;
    case 'night': return h >= 19 || h < 4.5;
    case 'dawn': return h >= 4 && h < 6;
    case 'dusk': return h >= 17 && h < 19;
    case 'rain': return wx === 'rain' && !x.snow; // 雪の日は雨の台詞を出さない
    case 'snow': return wx === 'rain' && x.snow;
    case 'cloudy': case 'clear': return wx === w;
    case 'dry': return wx !== 'rain';
    case 'spring': case 'summer': case 'autumn': case 'winter': return x.season === w || x.felt === w; // 暦の季節か、体で感じる季節（境の月は両方）
    case 'koyomiSpring': case 'koyomiSummer': case 'koyomiAutumn': case 'koyomiWinter': return x.season === w.slice(6).toLowerCase();
    case 'fullMoon': return x.dom >= 13 && x.dom <= 17;
    case 'newMoon': return x.dom >= 29 || x.dom <= 2;
    case 'ume': case 'sakura': case 'kouyou': case 'wakaba': case 'karegi': return !!(x.plants & (1 << PLANT.indexOf(w)));
    case 'hideri': return x.drought >= 1;
    case 'ohideri': return x.drought >= 2;
    case 'yudachi': return x.yudachi && h >= 14 && h < 17.5;
    case 'michiae': return (x.month === 6 || x.month === 12) && x.dom >= 26 && x.dom <= 28; // 道饗祭
    case 'nagaame': return x.wet >= 3;
    case 'ameagari': return x.after >= 2;
  }
  for (const f of asks) {
    const r = f(w);
    if (r != null) return r;
  }
  return null;
}
// ほかのファイルが条件の言葉を足す口。f(言葉) → true／false、知らなければ null（story/hibi.js）
const asks = [];
export const more = (f) => asks.push(f);
// 「a&!b」の形。合えば true、合わなければ false、知らない言葉があれば null
export function on(c, place = null) {
  if (!c) return true;
  let ok = true;
  for (let p of String(c).split('&')) {
    p = p.trim();
    const neg = p.startsWith('!'),
      r = word(neg ? p.slice(1) : p, place);
    if (r == null) return null;
    if (r === neg) ok = false;
  }
  return ok;
}
