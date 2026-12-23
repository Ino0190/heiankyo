import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from './core.js';
import { $ } from './core.js';
import { HOURS } from './ledger.js';
import { U } from './air.js';
import { scene } from './scatter.js';
/* 時刻 → 太陽・空・霞・かがり火・炊煙の強さ。色は台帳の HOURS だけで決まる */
export const sun = new THREE.DirectionalLight(0xffffff, 1),
  hemi = new THREE.HemisphereLight(0xffffff, 0x8a7252, 1),
  sky = { hour: 0, mist: 0, exposure: 1 };
sun.castShadow = true;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.12;
scene.add(sun, sun.target, hemi);
export function setHour(h) {
  sky.hour = h;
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
  else U.uSun.value.set(-0.35, 0.62, 0.7).normalize();
  mix(1, U.uZen.value);
  mix(2, U.uHaze.value);
  mix(3, U.uSunC.value);
  sun.color.copy(U.uSunC.value);
  sun.intensity = num(4) * (abs(alt + 0.02) < 0.02 ? 0.25 : 1);
  U.uDens.value = num(6);
  sky.mist = num(7);
  hemi.color.copy(U.uZen.value).lerp(U.uHaze.value, 0.38).multiplyScalar(1.6);
  hemi.groundColor.copy(U.uHaze.value).multiply(col(0xa08a68)).multiplyScalar(0.75);
  hemi.intensity = num(5) * (night > 0.5 ? 3.2 : 1.55);
  U.uNight.value = night;
  U.uFire.value = clamp((0.12 - alt) / 0.16, 0, 1);
  U.uSmoke.value = max(clamp(1 - abs(h - 6.6) / 1.7, 0, 1), clamp(1 - abs(h - 17.2) / 1.5, 0, 1));
  sky.exposure = lerp(0.92, 1.15, night);
  $('clock').textContent = '子丑寅卯辰巳午未申酉戌亥'[floor(((h + 1) % 24) / 2)] + 'の刻';
  $('hour').value = h;
}
export function aim(eye, half, ahead, y) {
  // 影の地図を、目の前の half m 四方に合わせる
  const st = half / 512;
  sun.target.position.set(round((eye.x - sin(eye.yaw) * ahead) / st) * st, y, round((eye.z - cos(eye.yaw) * ahead) / st) * st);
  sun.position.copy(sun.target.position).addScaledVector(U.uSun.value, 500);
  sun.target.updateMatrixWorld();
  U.uFar.value = half * 1.75;
  const c = sun.shadow.camera;
  if (c.right !== half) {
    c.left = c.bottom = -half;
    c.right = c.top = half;
    c.near = 20;
    c.far = 1100;
    c.updateProjectionMatrix();
  }
}
