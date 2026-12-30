import { saves } from '../core/save.js';
import { THREE, sin, cos, hypot, floor, round, clamp } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import { scene } from '../presentation/scatter.js';
import { standY } from '../people/body.js';
import { wallAt } from '../world/solid.js';
import { en } from '../core/eigo.js';
import * as talk from './talk.js';
import * as hyakki from './hyakki.js';
/* 気配：夜に一人で歩いていると、ときどき誰もいないのに物音がし、遠くに影が立つ。宴の松原・羅城門・河原院・朱雀院の南では多い（今の版の HEIAN_MONONOKE のまま）。
   もう1つ、年表の節目（道真の左遷・改元…）の日が来たら、一度だけ知らせる（今の版の HEIAN_MILESTONE_NOTES のまま） */
const GAP = [28, 55],
  LORE = [[-240, -89, 190], [0, 4543, 70], [2072, 2757, 70], [-170, 1720, 90]], // 出やすい所（x, z, 半径 m）
  SIGNS = [
    ['どこかで、衣擦れの音がした。…誰もいない', 'A rustle of silk somewhere... No one is there'],
    ['後ろで足音が止まった。振り返っても、誰もいない', 'Footsteps stopped behind you. You turn, and no one is there'],
    ['犬が、何もない辻に向かって吠えている', 'A dog is barking at an empty crossroads'],
    ['風もないのに、灯がひとつ消えた', 'There is no wind, yet a light went out'],
    ['遠くで、牛車の車輪の軋む音がした。こんな刻に？', 'Far off, the wheels of an ox carriage creaked. At this hour?'],
    ['生ぬるい風が、首すじを撫でていった', 'A lukewarm wind brushed the back of your neck'],
  ],
  FUSHI = [
    [[901, 1, 25], '昌泰の変', '右大臣 菅原道真さまが大宰府へ移されると、宣命が下った', 'The Shotai Incident', 'An imperial edict sends the Minister of the Right, Sugawara no Michizane, away to Dazaifu'],
    [[901, 7, 15], '改元', '昌泰四年は、今日から延喜元年となった', 'A new era', 'From today the year is called the first year of Engi'],
    [[903, 2, 25], '大宰府から', '道真さまが大宰府で亡くなられたという（都に知らせが届くのはもう少しあと）', 'From Dazaifu', 'Michizane has died at Dazaifu (word reaches the capital a little later)'],
    [[909, 4, 4], '左大臣の死', '左大臣 藤原時平さまが亡くなられた', 'A death at court', 'The Minister of the Left, Fujiwara no Tokihira, has died'],
  ],
  KEY = 'heian2-fushi';
let next = 12,
  last = '',
  age = 99,
  mesh = null,
  tex = null,
  seen = [],
  days = null;
try {
  seen = JSON.parse(saves.getItem(KEY) || '[]');
} catch (e) {
  console.error('節目の記録が読めません', e);
}
const line = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'kehai' }));
line.setAttribute('role', 'status');
document.head.insertAdjacentHTML(
  'beforeend',
  `<style>#kehai{position:fixed;left:50%;top:26%;transform:translateX(-50%);width:max-content;max-width:min(560px,86vw);text-align:center;font-size:17px;line-height:1.8;color:#e9e4f2;text-shadow:0 1px 6px #000,0 0 14px #000;opacity:0;transition:opacity 1.2s;pointer-events:none;z-index:3}</style>`,
);
// 影の姿3つ（丸い頭・角のような耳・うつむいた形）
function shade(k) {
  const v = Object.assign(document.createElement('canvas'), { width: 128, height: 256 }),
    c = v.getContext('2d');
  c.filter = 'blur(3px)';
  c.fillStyle = 'rgba(6,6,10,.92)';
  c.fill(new Path2D(['M64 20C40 60 34 120 30 250L98 250C94 120 88 60 64 20', 'M40 70L46 30L56 62L72 62L82 30L88 70C104 120 102 190 96 250L32 250C26 190 24 120 40 70', 'M78 60C40 50 26 110 34 160C38 200 30 230 24 250L92 250C96 200 100 120 78 60'][k]));
  return Object.assign(new THREE.CanvasTexture(v), { colorSpace: THREE.SRGBColorSpace });
}
const night = (h) => h >= 20 || h < 4;
export function tick(dt, eye, cam) {
  age += dt;
  if (mesh?.visible) {
    const d = cam.position.distanceTo(mesh.position);
    mesh.rotation.y = Math.atan2(cam.position.x - mesh.position.x, cam.position.z - mesh.position.z);
    mesh.material.opacity = clamp(age * 1.5, 0, 1) * clamp((4.5 - age) * 1.5, 0, 1) * clamp((d - 16) / 14, 0, 1) * 0.9;
    if (age > 4.5 || d < 16) mesh.visible = false; // 近づくと、いない
  }
  if (age > 5) line.style.opacity = 0;
  if (!eye.walk || eye.tour || eye.ride || !night(clock.now().hour) || talk.isOpen() || hyakki.on()) return void (next = Math.max(next, 8));
  if ((next -= dt) > 0) return;
  appear(eye);
}
function appear(eye) {
  const lore = LORE.some(([x, z, r]) => hypot(eye.x - x, eye.z - z) < r),
    here = round(eye.x / 80) + ':' + round(eye.z / 80);
  next = (lore ? 0.6 : 1) * (GAP[0] + Math.random() * (GAP[1] - GAP[0]));
  if (last === here && !lore) return; // 立ち止まっている間は続けない
  last = here;
  age = 0;
  const f = 25 + Math.random() * 20,
    s = (Math.random() - 0.5) * 26,
    dx = -sin(eye.yaw) * f + cos(eye.yaw) * s,
    dz = -cos(eye.yaw) * f - sin(eye.yaw) * s;
  if ((lore || Math.random() < 0.5) && [0.2, 0.4, 0.6, 0.8, 1].every((t) => !wallAt(eye.x + dx * t, eye.z + dz * t))) {
    tex ??= [0, 1, 2].map(shade);
    if (!mesh) {
      mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex[0], transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: false }));
      mesh.renderOrder = 8;
      scene.add(mesh);
    }
    mesh.material.map = tex[floor(Math.random() * 3)];
    const h = 5 + Math.random() * 3,
      [x, z] = [eye.x + dx, eye.z + dz];
    mesh.scale.set(h / 2, h, 1);
    mesh.position.set(x, standY(x, z) + h / 2, z);
    mesh.visible = true;
  }
  line.textContent = SIGNS[floor(Math.random() * SIGNS.length)][en ? 1 : 0];
  line.style.opacity = 1;
}
// 日が変わった時に見る。30日より前の節目は、飛ばして来たとみて知らせない
bus.on('hour', ({ day }) => {
  const d = floor(day);
  days ??= FUSHI.map((f) => clock.dayOf(f[0]));
  for (const [i, [at, ...t]] of FUSHI.entries()) {
    const k = at.join('-'),
      m = days[i];
    if (d < m || seen.includes(k)) continue;
    seen.push(k);
    saves.setItem(KEY, JSON.stringify(seen));
    if (d - m <= 30) bus.emit('notice', { t: en ? `${t[2]}: ${t[3]}` : `${t[0]}　${t[1]}` });
  }
});
export const info = () => ({ next, age, on: !!mesh?.visible, at: mesh?.position.toArray(), t: line.textContent, seen });
export const _soon = () => ((next = 0), (last = ''));
