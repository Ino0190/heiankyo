import { floor } from '../core/core.js';
import { $ } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
/* 右下の時計と時刻の帯、左上の暦。時刻・日・天気の知らせを受けて表示を合わせ、帯を動かしたら時刻へ飛ぶ */
const HOUR = '子丑寅卯辰巳午未申酉戌亥';
function show() {
  const x = clock.now(),
    l = clock.label(x.day),
    w = x.weather === 'rain' && x.snow ? 'snow' : x.weather;
  $('clock').textContent = l.date + '　' + HOUR[floor(((x.hour + 1) % 24) / 2)] + 'の刻　' + clock.WEATHER_NAME[w];
  $('hour').value = x.hour;
  $('era').textContent = l.year + '（' + l.eto + '）';
}
bus.on('hour', show);
bus.on('day', show);
bus.on('weather', show);
$('hour').oninput = (e) => clock.setHour(+e.target.value);
