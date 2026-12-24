import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from './core.js';
import { $ } from './core.js';
import { GATE_N, GATE_S, TREES } from './ledger.js';
import { U } from './air.js';
import { scene, pickLevels } from './scatter.js';
import * as terrain from './terrain.js';
import * as land from './land.js';
import * as tiles from './tiles.js';
import * as eaves from './eaves.js';
import * as rows from './rows.js';
import * as oni from './oni.js';
import * as green from './green.js';
import * as life from './life.js';
import * as light from './light.js';
import * as controls from './controls.js';
import { floorAt, move } from './solid.js';
import './sky.js';
import * as models from './models.js';
import * as treeshapes from './treeshapes.js';
import * as cast from './cast.js';
import * as legacy from './legacy.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
import * as setpiece from './setpiece.js';
import * as voices from './voices.js';
import * as laundry from './laundry.js';
import * as town from './town.js';
import * as questlist from './questlist.js';
import * as carry from './carry.js';
let story = false; // 今の版の台詞を読み終えたか（画面が出たあとに読む）
const T0 = performance.now(),
  { eye, view } = controls,
  phone = matchMedia('(pointer:coarse)').matches;
const R = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' }),
  cam = new THREE.PerspectiveCamera(50, 1, 0.15, 24000);
R.toneMapping = THREE.ACESFilmicToneMapping;
R.shadowMap.enabled = true;
R.shadowMap.type = THREE.PCFSoftShadowMap;
R.info.autoReset = false;
light.sun.shadow.mapSize.setScalar(phone ? 1536 : 2048);
let pr = min(devicePixelRatio, phone ? 1.6 : 2),
  prev = performance.now(),
  slow = 0,
  since = 0,
  fps = 60,
  boot = 0,
  deck = 0;
const stat = { calls: 0, tris: 0 };
function resize() {
  R.setPixelRatio(pr);
  R.setSize(innerWidth, innerHeight, false);
  cam.aspect = innerWidth / innerHeight;
}
addEventListener('resize', resize);
resize();
export function frame(now, still) {
  const dt = min(0.1, (now - prev) / 1000);
  prev = now;
  U.uT.value = (now / 1000) % 3600;
  if (!still) controls.tick(dt);
  const ground = terrain.Y(eye.x, eye.z),
    z = view.zoom,
    far = eye.fly,
    half = far ? 420 : eye.walk ? 90 : 170;
  U.uGy.value = ground;
  U.uMist.value = light.sky.mist * (1 - z * 0.8);
  R.toneMappingExposure = light.sky.exposure;
  deck += ((eye.walk ? floorAt(eye.x, eye.z) : 0) - deck) * min(1, dt * 9);
  cam.position.set(eye.x, (eye.y ?? ground + deck) + eye.up, eye.z);
  cam.rotation.set(eye.pitch, eye.yaw, 0, 'YXZ');
  cam.fov = lerp(eye.fov * (cam.aspect < 1 ? 1.12 : 1), far ? 16 : 11, z * z * (3 - 2 * z));
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  U.uEye.value.copy(cam.position);
  light.aim(eye, half, far ? 760 : half * 0.82, ground);
  tiles.tick(now, eye, far ? eye.up : 0, z);
  eaves.tick(cam.position);
  rows.tick(cam.position);
  oni.tick(cam.position);
  laundry.tick(cam, now);
  cast.tick(cam.position, light.sky.hour, (c) => c === 'east'); // 日付ができるまでは、いつも東市の日
  if (story) {
    setpiece.tick(now, dt, eye);
    town.tick(eye, light.sky.hour);
    carry.tick(eye, cam);
    voices.tick(now, eye, cam); // talk.tick より先（出した吹き出しを同じコマで置く）
    talk.tick(now, eye, cam);
  }
  pickLevels(cam);
  R.info.reset();
  R.render(scene, cam);
  stat.calls = R.info.render.calls;
  stat.tris = R.info.render.triangles;
  if (still) return;
  fps += (1 / max(dt, 0.001) - fps) * 0.06;
  if ((since += dt) > 0.5) {
    since = 0;
    $('stat').textContent = `描画 ${stat.calls}回　三角形 ${round(stat.tris / 1e4)}万　${round(fps)}fps　起動 ${boot.toFixed(1)}秒`;
  }
  slow = dt > 0.028 ? slow + 1 : max(0, slow - 2);
  if (slow > 50 && pr > 0.8) {
    pr = max(0.8, pr * 0.85);
    slow = 0;
    resize();
  } // 重い機種では解像度を下げる
}
const say = (t) => ($('wait').textContent = t);
await terrain.load();
U.uTreeNear.value = TREES.near;
U.uSlope.value = (terrain.Y(0, GATE_S) - terrain.Y(0, GATE_N)) / (GATE_S - GATE_N);
await models.load(); // 今の版から書き出した形（牛車・人）。人の形は cast.js が読む前にそろえておく
await Promise.all([
  treeshapes.load(),
  land.load(),
  green.load(),
  eaves.load(),
  rows.load(),
  oni.load(),
  cast.load(),
  tiles.load((p) => say(`都を建てています　${round(p * 100)}％`)),
]);
life.load();
laundry.load().catch((e) => console.error('洗濯物を読めません', e)); // 都の姿には要らないので、待たない
light.setHour(6.8);
controls.go('楼上');
frame(performance.now(), true);
boot = (performance.now() - T0) / 1000;
$('wait').remove();
window.heian = {
  frame,
  eye,
  view,
  stat,
  scene,
  go: controls.go,
  gaze: controls.gaze,
  setHour: light.setHour,
  move: (x, z) => move(eye, x, z),
  near: cast.near,
  busy: () => tiles.busy() || eaves.busy() || rows.busy(),
  story: () => story,
  quest: quest.Q,
  unknown: quest.unknown,
  setpieces: setpiece.info,
  voices,
  laundry,
  town,
  carry,
  talk,
  questlist,
  boot: () => boot,
  pixels: R.domElement,
}; // 検査（tools/shot.mjs）用
if (!new URLSearchParams(location.search).has('still')) R.setAnimationLoop(() => frame(performance.now()));
// 画面が出たあとに、今の版の台詞・人物・頼みごとを読む（起動を遅くしない）。?story=0 で読まない
if (new URLSearchParams(location.search).get('story') !== '0')
  legacy
    .load()
    .then(async ({ L, P }) => {
      const places = await (await fetch('data/places.json')).json();
      talk.ready(L);
      talk.clock(() => light.sky.hour);
      setpiece.load(L);
      voices.clock(() => light.sky.hour);
      voices.load(L, places, life.crowd);
      quest.setNames(L.quests);
      town.load(L, () => light.sky.hour);
      carry.load(L, () => light.sky.hour, questlist.toast);
      talk.source(town.folk); // 物語の人を先に、通行人を後に
      talk.source(voices.passers);
      talk.helpers({ roles: voices.rolesOf, remark: voices.remark });
      questlist.load(L, places, () => light.sky.hour, eye);
      story = true;
    })
    .catch((e) => console.error('台詞を読めません', e));
