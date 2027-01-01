import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from '../core/core.js';
import * as bus from '../core/bus.js';
import { HOURS } from '../core/ledger.js';
import * as clock from './clock.js';
import { snow } from './rain.js';
import { U } from './air.js';
import { scene } from '../presentation/scatter.js';
import { snap } from './kage.js';
import { moon, settle as tenkyu } from './hoshi.js';
/* 時刻と天気 → 太陽・空・霞・炊煙の強さ。色は台帳の HOURS だけで決まる。
   いつ何時かは clock.js が知らせる（hour・weather）。ここは知らせを受けて描き方を合わせるだけ */
export const sun = new THREE.DirectionalLight(0xffffff, 1),
  hemi = new THREE.HemisphereLight(0xffffff, 0x8a7252, 1),
  sky = { hour: 0, mist: 0, exposure: 1 };
sun.castShadow = true;
sun.shadow.bias = -0.00012; // 白砂と緩い屋根に出る自己影の細い縞を抑える
sun.shadow.normalBias = 0.05; // 0.12 だと影が足もとから離れ、人が浮いて見えた（井内さん 2026-12-23）
scene.add(sun, sun.target, hemi);
// HOURS は春分ごろ（日の出6時・日の入り18時）の表。その日の日の出・日の入りに合わせて、表を引く刻をずらす（今の版と同じ考え方）
const solar = (h, rise, set) => (h < 12 ? 12 - ((12 - h) * 6) / (12 - rise) : 12 + ((h - 12) * 6) / (set - 12));
// 天気の重さ（0＝晴れ・0.55＝曇り・1＝雨）。急に切り替えず、知らせのたびに少しずつ寄せる
let cloud = 0,
  cloudTo = 0,
  last = { h: 6.8, rise: 6, set: 18 };
const CLOUD = { clear: 0, cloudy: 0.55, rain: 1 };
bus.on('hour', ({ h }) => {
  const x = clock.now();
  last = { h, rise: x.sunrise || 6, set: x.sunset || 18 };
  cloud += (cloudTo - cloud) * 0.12;
  const rain = clock.now().weather === 'rain';
  snow.value = clock.now().snow ? 1 : 0;
  U.uRain.value += ((rain ? 1 : 0) - U.uRain.value) * 0.2; // 降り始め・止むときは数分かけて
  const sn = rain && clock.now().snow; // 雪の日は濡れずに積もる
  U.uWet.value = clamp(U.uWet.value + (rain && !sn ? 1 / 30 : -1 / 90), 0, 1); // 知らせは都の1分ごと
  U.uSnowG.value = clamp(U.uSnowG.value + (sn ? 1 / 60 : -1 / 240), 0, 1);
  setHour(h);
});
bus.on('weather', ({ w }) => (cloudTo = CLOUD[w] ?? 0));
// 起動と検査で、天気を寄せる途中を飛ばしてすぐに合わせる
export const settle = () => {
  const w = clock.now().weather;
  cloudTo = cloud = CLOUD[w] ?? 0;
  U.uRain.value = w === 'rain' ? 1 : 0;
  U.uWet.value = w === 'rain' && !clock.now().snow ? 1 : 0;
  U.uSnowG.value = w === 'rain' && clock.now().snow ? 1 : 0;
  snow.value = clock.now().snow ? 1 : 0;
  tenkyu();
  setHour(last.h);
};
function setHour(h) {
  sky.hour = h;
  sky.cloud = cloud;
  h = clamp(solar(h, last.rise, last.set), 0, 23.999);
  let i = 0;
  while (HOURS[i + 1][0] < h) i++;
  const a = HOURS[i],
    b = HOURS[i + 1],
    t = (h - a[0]) / (b[0] - a[0]),
    mix = (j, o) => o.copy(col(a[j])).lerp(col(b[j]), t),
    num = (j) => lerp(a[j], b[j], t);
  const H = ((h - 12) * PI) / 12,
    alt = 0.82 * cos(H),
    night = clamp((0.02 - alt) / 0.16, 0, 1); // 春分ごろの京都。夜は月の向き
  if (alt > -0.02) U.uSun.value.set(-sin(H), max(alt, 0.02), 0.57 * cos(H) + 0.02).normalize();
  else {
    // 夜は月の向き。月が細いか低い時は、月のある側の高い空からの弱い光にする（今の版と同じ考え方）
    const m = moon.dir,
      f = hypot(m.x, m.z) || 1,
      k = clamp((moon.light - 0.085) / 0.12, 0, 1);
    U.uSun.value.set(lerp((m.x / f) * 0.64, m.x, k), lerp(0.76, max(m.y, 0.2), k), lerp((m.z / f) * 0.64, m.z, k)).normalize();
  }
  mix(1, U.uZen.value);
  mix(2, U.uHaze.value);
  U.uHaze.value.lerp(U.uZen.value, 0.3 * clamp(alt / 0.45, 0, 1)).multiplyScalar(lerp(0.94, 1, night)); // 霞に空の青みを混ぜ、少し暗くする（地平の色だけだと土ぼこりのように見えた）
  mix(3, U.uSunC.value);
  sun.color.copy(U.uSunC.value);
  // 日陰：空と地面から回る光を強くし、そのぶん日差しを少し弱める（井内さん 2026-12-28「影が濃すぎる。人や建物が真っ暗になる」）
  const day = 1 - night;
  sun.intensity = num(4) * lerp(1, 0.8, day) * (abs(alt + 0.02) < 0.02 ? 0.25 : 1) * lerp(1, 0.07, cloud) * (alt > -0.02 ? 1 : lerp(0.55, 1.25, moon.light)); // 夜は月の明るさしだい。曇り・雨は日差しが弱い（雨は影がほとんど出ない）
  U.uDens.value = num(6) * lerp(0.6, 1, night) * lerp(1, 2.6, cloud); // 雨の日は遠くが煙る
  U.uCloud.value = cloud;
  { const g = U.uHaze.value, l = g.r * 0.3 + g.g * 0.59 + g.b * 0.11; g.lerp(col(0xffffff).multiplyScalar(l * 0.92), cloud * 0.7); } // 霞の色を灰色へ
  sky.mist = num(7) * lerp(0.6, 1, night);
  hemi.color.copy(U.uZen.value).lerp(U.uHaze.value, lerp(0.38, 0.62, day)).multiplyScalar(1.6);
  hemi.groundColor.copy(U.uHaze.value).multiply(col(0xa08a68)).multiplyScalar(lerp(0.95, 2.6, day));
  // 晴れた昼の回り込みを抑え、日の当たる面と陰の差を残す。
  const cloudy = 1.0 - (1.0 - cloud) * (1.0 - cloud);
  // 太陽が低い晴れた朝夕も、空の明るさをそのまま陰の明るさに使わない。
  const lowSun = day * (1 - cloud) * (1 - THREE.MathUtils.smoothstep(alt, .12, .45));
  const fill = num(5);
  const ambient = lerp(fill, min(fill, .93), lowSun * .96);
  hemi.intensity = ambient * (night > 0.5 ? 4 : lerp(1.9, 2.1, cloudy)) * lerp(1, 1.35, cloud);
  U.uNight.value = night;
  U.uFire.value = clamp((0.12 - alt) / 0.16, 0, 1);
  U.uSmoke.value = max(clamp(1 - abs(h - 6.6) / 1.7, 0, 1), clamp(1 - abs(h - 17.2) / 1.5, 0, 1));
  sky.exposure = lerp(0.92, 1.15, night);
}
export function aim(eye, half, ahead, y) {
  // 影の地図を、目の前の half m 四方に合わせる
  snap(sun.target.position.set(eye.x - sin(eye.yaw) * ahead, y, eye.z - cos(eye.yaw) * ahead), U.uSun.value, (half * 2) / sun.shadow.mapSize.x);
  sun.position.copy(sun.target.position).addScaledVector(U.uSun.value, 500);
  sun.target.updateMatrixWorld();
  U.uFar.value = half * 1.75;
  sun.shadow.normalBias = eye.walk ? 0.05 : max(0.05, (half * 1.4) / sun.shadow.mapSize.x); // 広い地図は升目が大きいので、そのぶん面から離して見る
  const c = sun.shadow.camera;
  if (c.right !== half) {
    c.left = c.bottom = -half;
    c.right = c.top = half;
    c.near = 20;
    c.far = 1100;
    c.updateProjectionMatrix();
  }
}
