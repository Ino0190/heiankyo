import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from './core/core.js';
import { $ } from './core/core.js';
import * as eigo from './core/eigo.js';
import { GATE_N, GATE_S, TREES, PERSON } from './core/ledger.js';
import { U } from './environment/air.js';
import { scene, pickLevels, touring } from './presentation/scatter.js';
import { loadLocalMaterials } from './presentation/cc0-textures.js';
import * as terrain from './world/terrain.js';
import * as street from './people/street.js';
import * as sound from './environment/sound.js';
import * as music from './environment/music.js';
import * as water from './world/water.js';
import * as land from './world/land.js';
import * as tiles from './world/tiles.js';
import * as facades from './world/facades.js';
import * as eaves from './world/eaves.js';
import * as rows from './world/rows.js';
import * as oni from './world/oni.js';
import * as green from './world/green.js';
import * as props from './world/props.js';
import * as laundry from './world/laundry.js';
import * as body from './people/body.js';
import * as life from './people/life.js';
import * as kanjin from './people/kanjin.js';
import * as light from './environment/light.js';
import * as clock from './environment/clock.js';
import * as season from './environment/season.js';
import * as rain from './environment/rain.js';
import * as hoshi from './environment/hoshi.js';
import * as controls from './player/controls.js';
import { steadyHeight } from './player/steady-drive.js';
import { floorAt, move } from './world/solid.js';
import './environment/sky.js';
import * as models from './presentation/models.js';
import * as treeshapes from './world/treeshapes.js';
import * as cast from './people/cast.js';
import * as toome from './people/toome.js';
import * as legacy from './story/legacy.js';
import * as quest from './story/quest.js';
import * as talk from './story/talk.js';
import * as setpiece from './story/setpiece.js';
import * as voices from './story/voices.js';
import * as town from './story/town.js';
import * as carry from './story/carry.js';
import * as kemari from './story/kemari.js';
import * as fish from './story/fish.js';
import * as rojo from './story/rojo.js';
import * as yado from './story/yado.js';
import * as uranai from './story/uranai.js';
import * as tako from './story/tako.js';
import * as waka from './story/waka.js';
import * as fune from './story/fune.js';
import * as tsu from './story/tsu.js';
import * as post from './story/post.js';
import * as yumi from './story/yumi.js';
import * as koma from './story/koma.js';
import * as mise from './story/mise.js';
import * as sugo from './story/sugo.js';
import * as shigusa from './story/shigusa.js';
import * as kikigaki from './story/kikigaki.js';
import * as itonami from './people/itonami.js';
import * as ikimono from './world/ikimono.js';
import * as hiroi from './story/hiroi.js';
import * as tsuite from './story/tsuite.js';
import * as tabi from './story/tabi.js';
import * as uku from './story/uku.js';
import * as sugata from './player/sugata.js';
import * as tobu from './player/tobu.js';
import * as mari from './story/mari.js';
import * as noboru from './player/noboru.js';
import * as rou from './player/rou.js';
import * as butsukaru from './player/butsukaru.js';
import * as monban from './story/monban.js';
import * as nenpyo from './story/nenpyo.js';
import * as hata from './world/hata.js';
import * as hokora from './world/hokora.js';
import * as kagari from './world/kagari.js';
import * as hana from './world/hana.js';
import * as rokuga from './ui/rokuga.js';
import * as mado from './presentation/mado.js';
import * as oku from './presentation/oku.js';
import * as yomawari from './people/yomawari.js';
import * as hito from './story/hito.js';
import * as machi from './story/machi.js';
import * as hajimari from './ui/hajimari.js';
import * as gekiga from './presentation/gekiga.js';
import * as yubi from './player/yubi.js';
import * as tehodoki from './ui/tehodoki.js';
import * as meguri from './story/meguri.js';
import * as settei from './ui/settei.js';
import * as kage from './environment/kage.js';
import * as kao from './story/kao.js';
import * as odou from './story/odou.js';
import * as mon from './world/mon.js';
import * as ushi from './world/ushi.js';
import * as uma from './world/uma.js';
import * as fuda from './story/fuda.js';
import * as dekigoto from './story/dekigoto.js';
import * as tsuzuki from './ui/tsuzuki.js';
import * as chizu from './story/chizu.js';
import * as kyou from './story/kyou.js';
import * as omakase from './player/omakase.js';
import { kind } from './core/yobina.js';
import * as yane from './world/yane.js';
import * as utsusu from './story/utsusu.js';
import * as yields from './people/yield.js';
import * as hyakki from './story/hyakki.js';
import * as kehai from './story/kehai.js';
import * as niage from './story/niage.js';
import * as hentsugi from './story/hentsugi.js';
import * as tsukai from './story/tsukai.js';
import * as questlist from './story/questlist.js';
import * as kawaru from './story/kawaru.js';
import * as hibi from './story/hibi.js';
import * as hama from './story/hama.js';
import * as kikimimi from './story/kikimimi.js';
import * as orei from './story/orei.js';
import * as hakobu from './story/hakobu.js';
import * as kishitsu from './story/kishitsu.js';
import { follow } from './people/day.js';
import * as tick from './core/tick.js';
import './ui/clock.js';
let story = false; // 今の版の台詞を読み終えたか（画面が出たあとに読む）
const T0 = performance.now(),
  { eye, view } = controls;
const R = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, alpha: true, stencil: true, powerPreference: 'high-performance' }),
  cam = new THREE.PerspectiveCamera(50, 1, 0.15, 24000);
oku.use(R);
R.toneMapping = THREE.ACESFilmicToneMapping;
R.shadowMap.enabled = true;
R.shadowMap.type = THREE.PCFSoftShadowMap;
R.info.autoReset = false;
light.sun.shadow.mapSize.setScalar(settei.quality().map);
let pr = min(devicePixelRatio, settei.quality().max),
  prev = performance.now(),
  slow = 0,
  since = 0,
  fps = 60,
  boot = 0,
  deck = 0,
  glide = 0; // ならした足もとの高さ
const stat = { calls: 0, tris: 0 },
  look = new THREE.Vector3();
function resize() {
  R.setPixelRatio(pr);
  R.setSize(innerWidth, innerHeight, false);
  cam.aspect = innerWidth / innerHeight;
}
settei.onQuality((q) => {
  pr = min(devicePixelRatio, q.max);
  slow = 0;
  if (light.sun.shadow.mapSize.x !== q.map) {
    light.sun.shadow.mapSize.setScalar(q.map);
    light.sun.shadow.map?.dispose();
    light.sun.shadow.map = null;
  }
  resize();
});
addEventListener('resize', resize);
resize();
// 空から見る時の、足もとの影の地図の広さ。低く飛ぶほど狭く、細かくする
const SKY = [130, 210, 420];
let sky = 2;
function skyHalf(up) {
  while (sky < 2 && up > SKY[sky] * 0.42) sky++;
  while (sky > 0 && up < SKY[sky - 1] * 0.34) sky--;
  return SKY[sky];
}
export function frame(now, still) {
  const dt = min(0.1, (now - prev) / 1000);
  prev = now;
  if (chizu.isOpen()) return; // 地図を見ている間は、都の時を止めて、描かない
  U.uT.value = (now / 1000) % 3600;
  if (meguri.on()) meguri.step(dt);
  else if (!still) controls.tick(dt);
  if (story && !meguri.on()) fune.advance(dt,eye);
  monban.check(dt, eye); // 内裏の門で止められたら、目を置く前に戻す
  const ground = terrain.Y(eye.x, eye.z),
    z = view.zoom,
    far = eye.fly,
    half = far ? skyHalf(eye.up) : eye.walk ? 90 : 170;
  U.uGy.value = min(ground, terrain.Y(max(-2200, min(2200, eye.x)), max(-650, min(4500, eye.z)))); // 霞の底は、都の地面。山の上で足もとの高さから測ると、低い都がすっかり霞に沈む
  U.uMist.value = light.sky.mist * (1 - z * 0.8);
  R.toneMappingExposure = light.sky.exposure;
  deck += ((eye.walk ? floorAt(eye.x, eye.z) : 0) - deck) * min(1, dt * 9);
  // 浮いて走る間・六輪で走る間は、地面の細かな起伏と段を、そのまま体に伝えない（井内さん 2026-12-27「ホバー中ガタガタ揺らさないで」）
  const flat = ground + deck,
    play = sugata.kumo() ? 0.14 : 0.32; // 本当の高さから、これより離れない
  const onRoof = noboru.state()?.m === 'roof' || tobu.onRoof();
  const driving = sugata.steady(eye,onRoof);
  if(driving) glide=steadyHeight(glide,eye.y ?? flat,dt);
  else if (eye.hover && eye.walk && eye.y == null && abs(flat - glide) < 1.5) glide = max(flat - play, min(flat + play, glide + (flat - glide) * min(1, dt * 4)));
  else glide = eye.y == null && abs(flat - glide) < 0.4 ? glide + (flat - glide) * min(1, dt * 12) : flat;
  const surface = driving ? glide : (eye.y ?? glide);
  cam.position.set(eye.x, surface + eye.up - (eye.dip || 0) + (eye.lift || 0), eye.z); // dip・nod＝しぐさ（shigusa.js）で沈む・うつむく分
  cam.rotation.set(eye.pitch + (eye.nod || 0), eye.yaw, 0, 'YXZ');
  cam.fov = lerp(eye.fov * (cam.aspect < 1 && !eye.tour ? 1.12 : 1), far ? 16 : 11, z * z * (3 - 2 * z));
  cam.near = far ? max(0.5, min(12, eye.up * 0.02)) : sugata.out() && !eye.room ? 0.4 : 0.15; // 高い空ほど手前を省く。省かないと、遠くの面の前後が見分けられず、屋根の下の朱い梁が瓦の上に出た（井内さん 2026-12-27「瓦屋根があかい」）
  if (eye.room) yado.camera(cam);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  const feet = surface + (eye.lift || 0); // 足の高さ
  U.uEye.value.copy(cam.position);
  if (sugata.camera(cam, eye, feet, dt, z, fune.passenger())) cam.updateMatrixWorld();
  hajimari.tick(dt, eye);
  hajimari.camera(cam, look);
  dekigoto.camera(cam);
  meguri.camera(cam);
  yubi.cam_(cam);
  light.aim(eye, half, kage.ahead(eye, half * 0.82), ground);
  const room = yado.scene() || odou.scene();
  tick.run({ now, dt, eye, cam, zoom: z, far, feet, half }, meguri.on() ? (MEGURI ||= tick.except(meguri.REST)) : room ? INDOOR : null);
  if (room) R.toneMappingExposure = 1.05;
  else touring(!!eye.tour), pickLevels(cam, half);
  if (!room) kage.tick(R, eye, ground);
  R.info.reset();
  if (gekiga.on()) gekiga.render(R, room || scene, cam);
  else R.render(room || scene, cam);
  utsusu.after(R.domElement, eye);
  mado.draw(R, talk.windows(gekiga.on() || rokuga.on()));
  stat.calls = R.info.render.calls;
  stat.tris = R.info.render.triangles;
  if (still) return;
  fps += (1 / max(dt, 0.001) - fps) * 0.06;
  if ((since += dt) > 0.5) {
    since = 0;
    $('stat').textContent = `描画 ${stat.calls}回　三角形 ${round(stat.tris / 1e4)}万　${round(fps)}fps　起動 ${boot.toFixed(1)}秒`;
  }
  slow = dt > 0.028 ? slow + 1 : max(0, slow - 2);
  settei.watch(fps, dt);
  if (slow > 50 && pr > settei.quality().min) {
    pr = max(settei.quality().min, pr * 0.85);
    slow = 0;
    resize();
  } // 重い機種では解像度を下げる
}
// 毎フレームの仕事の一覧（core/tick.js）。上から順に動く。2つ目の数＝何msおきか（0＝毎フレーム）
const told = () => story;
const INDOOR = new Set(['時計', '雨', '音', '曲', '話す相手', '宿', 'お堂', '指した所へ', '姿']);
let MEGURI = null; // 部屋の中にいる間も動かす仕事
tick.every('時計', 0, (f) => clock.tick(f.dt));
tick.every('雨', 250, () => rain.tick());
hoshi.behind(yane.solid); // 建物のうしろの星の名は出さない
tick.every('星', 0, (f) => hoshi.tick(f.dt, f.cam));
tick.every('建物の出し入れ', 200, (f) => tiles.tick(f.now, f.eye, f.far ? f.eye.up : 0, f.zoom, f.half));
tick.every('町と官衙の建具', 150, (f) => facades.tick(f.cam.position));
tick.every('軒先の瓦', 0, (f) => eaves.tick(f.cam.position)); // 目が4m動いたときだけ詰め直す（eaves.js）
tick.every('暮らしの小物', 250, (f) => props.tick(f.cam.position));
tick.every('丸瓦の列', 0, (f) => rows.tick(f.cam.position));
tick.every('鬼瓦', 0, (f) => oni.tick(f.cam.position));
tick.every('洗濯物', 0, (f) => laundry.tick(f.cam, f.now)); // 目が6m動いたときだけ詰め直す（laundry.js）
tick.every('使命の始まり', 500, (f) => monban.tick(f.eye), told);
tick.every('引き止めている人', 0, (f) => body.tick(f.dt));
tick.every('名前のある人', 0, (f) => cast.tick(f.cam.position, clock.now().hour, (c) => clock.on(c))); // 予定の条件（東市の日・雨…）は clock.js が答える
tick.every('置き物の場面', 0, (f) => setpiece.tick(f.now, f.dt, f.eye), told);
tick.every('宮仕えの官人', 500, (f) => kanjin.tick(f.eye));
tick.every('遠目の人', 500, (f) => toome.tick(f.eye, f.cam.position), told);
tick.every('物語の人', 250, (f) => town.tick(f.eye, clock.now().hour), told);
tick.every('羅城門の下の男', 1000, (f) => hama.tick(f.eye), told);
tick.every('日をまたぐ話', 250, (f) => hibi.tick(f.now, f.eye, f.cam), told);
tick.every('手に持つ斧', 0, () => hibi.hands());
tick.every('変わる町の姿', 250, (f) => kawaru.tick(f.now, f.eye), told);
tick.every('聞き耳', 250, (f) => kikimimi.tick(f.eye), told);
tick.every('宮中の荷運び', 0, (f) => hakobu.tick(f.dt, f.eye), told);
tick.every('運ぶ物・拾う物', 0, (f) => carry.tick(f.eye, f.cam), told);
tick.every('釣り', 0, (f) => fish.tick(f.now, f.dt, f.eye, f.cam), told);
tick.every('蹴鞠', 0, (f) => kemari.tick(f.dt, f.eye, f.cam), told);
tick.every('宿', 0, (f) => yado.tick(f.now, f.dt), told);
tick.every('お堂', 0, (f) => odou.tick(f.now, f.dt, f.eye), told);
tick.every('夜の門', 500, (f) => mon.tick(f.eye));
tick.every('動く牛', 0, (f) => ushi.tick(f.now, f.dt, f.eye));
tick.every('馬寮の馬', 0, (f) => uma.tick(f.dt, f.eye));
tick.every('町の営み', 0, (f) => itonami.tick(f.now, f.eye), told);
tick.every('町の声', 0, (f) => voices.tick(f.now, f.eye, f.cam), told); // 「話す相手」より先（出した吹き出しを同じコマで置く）
tick.every('凧', 0, (f) => tako.tick(f.now, f.dt, f.eye), told);
tick.every('荷舟', 0, (f) => fune.tick(f.now, f.dt, f.eye), told);
tick.every('百鬼夜行', 0, (f) => hyakki.tick(f.dt, f.eye, f.cam), told);
tick.every('気配', 0, (f) => kehai.tick(f.dt, f.eye, f.cam), told);
tick.every('落ちている物', 0, (f) => hiroi.tick(f.now, f.eye, f.cam), told);
tick.every('空の旅', 0, (f) => tabi.tick(f.dt, f.eye), told);
tick.every('浮く', 0, (f) => uku.tick(f.dt, f.eye), told);
tick.every('ついていく', 0, (f) => tsuite.tick(f.now, f.dt, f.eye), told);
tick.every('河岸', 0, (f) => niage.tick(f.dt, f.eye), told);
tick.every('鳥羽津', 0, (f) => tsu.tick(f.dt, f.eye), told);
tick.every('射場', 0, (f) => yumi.tick(f.dt, f.eye, f.cam), told);
tick.every('独楽', 0, (f) => koma.tick(f.dt, f.eye), told);
tick.every('盤双六', 0, (f) => sugo.tick(f.dt, f.eye), told);
tick.every('しぐさ', 0, (f) => shigusa.tick(f.dt, f.eye, f.cam), told);
rou.room(yado.enter);
sugata.indoors(() => (yado.scene() ? { scene: yado.scene(), box: yado.box() } : odou.scene() ? { scene: odou.scene(), box: odou.box() } : null));
// 楼の部屋の、窓と戸口の外の景色を1枚写す
const outCam = new THREE.PerspectiveCamera(60, 1, 0.3, cam.far);
yado.outside((at, yaw, fov, aspect) => {
  const T = new THREE.WebGLRenderTarget(aspect > 1.9 ? 1024 : 768, Math.round((aspect > 1.9 ? 1024 : 768) / aspect), { type: THREE.HalfFloatType, samples: 4 }),
    look = U.uSee.value.w;
  outCam.position.set(...at);
  outCam.rotation.set(0, yaw, 0, 'YXZ');
  outCam.fov = fov;
  outCam.aspect = aspect;
  outCam.updateProjectionMatrix();
  outCam.updateMatrixWorld();
  U.uSee.value.w = 0;
  const body = sugata.body()?.mesh,
    vis = body?.visible;
  if (body) body.visible = false;
  R.setRenderTarget(T);
  R.render(scene, outCam);
  R.setRenderTarget(null);
  if (body) body.visible = vis;
  U.uSee.value.w = look;
  const k = R.toneMappingExposure / 1.05; // 部屋の中の明るさに合わせる
  T.texture.addEventListener('dispose', () => T.dispose());
  return { map: T.texture, k };
});
tick.every('門の楼', 0, (f) => rou.tick(f.dt, f.eye), told);
tick.every('飛ぶ', 0, (f) => tobu.tick(f.dt, f.eye), told);
tick.every('登る', 0, (f) => ((U.uKumo.value = kind() === 'kumo' ? 1 : 0), noboru.tick(f.dt, f.eye)), told);
tick.every('指した所へ', 0, (f) => yubi.tick(f.dt), told);
tick.every('手ほどき', 0, (f) => tehodoki.tick(f.dt, f.eye, f.cam), told);
tick.every('おまかせ', 0, (f) => omakase.tick(f.dt, f.eye), told);
tick.every('風船の鞠', 0, (f) => mari.tick(f.dt, f.eye, f.feet), told);
tick.every('ぶつかる', 0, (f) => butsukaru.tick(f.dt, f.eye, f.feet), told);
tick.every('姿', 0, (f) => sugata.tick(f.dt, f.eye, f.feet, tobu.air(), noboru, tobu.tilt, tobu.onRoof(), fune.passenger()));
tick.every('遊びの道具を手に置く', 0, (f) => { yumi.render(f.dt); fish.render(); tako.render(); }, told); // しぐさ・飛ぶ所のあと
tick.every('土蜘蛛の糸', 0, () => noboru.silk());
tick.every('市の高札', 500, (f) => fuda.tick(f.eye), told);
tick.every('町の出来事', 0, (f) => dekigoto.tick(f.dt, f.eye), told);
tick.every('続きから', 1000, (f) => tsuzuki.tick(f.now));
tick.every('聞き書き帳', 500, (f) => kikigaki.tick(f.eye), told);
tick.every('歩いた道', 250, (f) => chizu.tick(f.now, f.eye), told);
tick.every('若君と歩く', 0, (f) => waka.tick(f.dt, f.eye, f.cam), told);
tick.every('夕占', 0, (f) => uranai.tick(f.dt, f.eye), told);
tick.every('篝火', 0, (f) => kagari.tick(f.now, f.eye, f.cam));
tick.every('足もとの草と花', 250, (f) => hana.tick(f.eye));
tick.every('街路の人々', 0, (f) => street.tick(f.now, f.dt, f.eye));
tick.every('生き物', 0, (f) => ikimono.tick(f.now, f.eye));
tick.every('道を譲る', 0, (f) => yields.tick(f.eye, f.dt));
tick.every('音', 0, (f) => sound.tick(f.now, f.dt, f.eye), told);
tick.every('曲', 200, (f) => music.tick(f.eye), told);
tick.every('話す相手', 0, (f) => talk.tick(f.now, f.eye, f.cam), told);
const say = (t) => ($('wait').textContent = t);
await eigo.load();
await Promise.all([terrain.load(), clock.load(), water.load(), loadLocalMaterials()]);
await hoshi.load();
season.settle(); // その日の草木の様子
U.uWillowNear.value = TREES.willow;
U.uSlope.value = (terrain.Y(0, GATE_S) - terrain.Y(0, GATE_N)) / (GATE_S - GATE_N);
await models.load(); // 今の版から書き出した形（牛車・人）。人の形は cast.js が読む前にそろえておく
await Promise.all([
  treeshapes.load(),
  land.load(),
  green.load(),
  facades.load(),
  eaves.load(),
  rows.load(),
  oni.load(),
  cast.load(),
  props.load(),
  tiles.load((p) => say(`都を建てています　${round(p * 100)}％`)),
]);
treeshapes.bushes(green.yabu);
await life.load();
kanjin.load(life.crowd);
await street.load(); // 町の声が人の一覧を読む前に、市の人を足しておく
ikimono.load().catch((e) => console.error('生き物を読めません', e));
mon.load().catch((e) => console.error('門の扉を読めません', e));
ushi.load().catch((e) => console.error('牛を読めません', e));
uma.load().catch((e) => console.error('馬寮の馬を読めません', e));
kagari.load();
toome.add({ d: PERSON.reach, high: true }, (h) => cast.far(h, (c) => clock.on(c)));
toome.add((e) => (e.fly || (e.up || 0) >= 6 ? 0 : 65), itonami.far); // 65＝itonami.js の DRAW
toome.add(160, town.far); // 160＝town.js の DRAW
hokora.load();
hata.load().catch((e) => console.error('旗を読めません', e));
laundry.load().catch((e) => console.error('洗濯物を読めません', e)); // 都の姿には要らないので、待たない
clock.setHour(clock.now().hour); // 保存した時刻（初めては卯の刻 6.8）
light.settle();
controls.go('楼上');
kao.load(R);
tsuzuki.start();
frame(performance.now(), true);
boot = (performance.now() - T0) / 1000;
$('wait').remove();
hajimari.start(() => controls.go('大路'));
tsuzuki.watch();
window.heian = {
  frame,
  eye,
  view,
  stat,
  scene,
  go: controls.go,
  gaze: controls.gaze,
  setHour: (h) => (clock.setHour(h), light.settle()),
  setDay: (d) => (clock.setDay(d), light.settle()),
  clock: clock.now,
  move: (x, z) => move(eye, x, z),
  near: cast.near,
  busy: () => tiles.busy() || eaves.busy() || rows.busy() || props.busy(),
  story: () => story,
  quest: quest.Q,
  unknown: quest.unknown,
  setpieces: setpiece.info,
  voices,
  laundry,
  town,
  carry,
  fish,
  kemari,
  yado,
  rojo,
  tako,
  waka,
  fune,
  tsu,
  yumi,
  koma,
  mise,
  sugo,
  shigusa,
  kikigaki,
  itonami,
  niage,
  hyakki,
  ikimono,
  hiroi,
  tsuite,
  utsusu,
  hoshi,
  kehai,
  tabi,
  uku,
  hentsugi,
  sugata,
  tobu,
  noboru,
  rou,
  butsukaru,
  monban,
  nenpyo,
  rokuga,
  kagari,
  hana,
  chizu,
  hito,
  machi,
  hajimari,
  tsuzuki,
  hama,
  gekiga,
  yubi,
  tehodoki,
  meguri,
  settei,
  kao,
  fuda,
  odou,
  mon,
  ushi,
  uma,
  dekigoto,
  kyou,
  yomawari,
  eigo,
  kawaru,
  hibi,
  kage,
  kikimimi,
  orei,
  hakobu,
  kishitsu,
  talk,
  yields,
  omakase,
  mari,
  yane,
  uranai,
  sound,
  street,
  music,
  questlist,
  tsukai,
  boot: () => boot,
  ticks: tick.report,
  troubles: tick.troubles,
  pixels: R.domElement,
}; // 検査（tools/shot.mjs）用
if (!new URLSearchParams(location.search).has('still')) R.setAnimationLoop(() => {
    // 1コマの失敗で、描く繰り返しごと止まらないようにする（three.js は、例外が出ると次のコマを呼ばない）
    try {
      frame(performance.now());
    } catch (e) {
      tick.tell('描画', e);
    }
  });
// 画面が出たあとに、今の版の台詞・人物・頼みごとを読む（起動を遅くしない）。?story=0 で読まない
if (new URLSearchParams(location.search).get('story') !== '0')
  legacy
    .load()
    .then(async ({ L, P }) => {
      const places = await (await fetch('data/places.json')).json();
      eigo.places(places);
      await Promise.all([monban.load(), nenpyo.load(), rou.load()]);
      monban.place(places.suzakumon);
      talk.ready(L);
      talk.clock(() => clock.now().hour);
      setpiece.load(L);
      quest.setNames(L.quests);
      orei.load(L);
      hajimari.ready(L);
      uranai.load(L);
      const shirushi = await (await fetch('data/shirushi.json')).json();
      voices.mark(shirushi);
      voices.load(L, places, life.crowd);
      town.load(L);
      dekigoto.load(L);
      carry.load(L);
      fish.load(L);
      await yado.load();
      await odou.load(L);
      rojo.load(L);
      await tako.load(L);
      post.load(L);
      kawaru.load(L);
      hibi.load(L);
      kikimimi.load(L);
      yomawari.load(L);
      L.marketFollow?.forEach((id) => follow.add(id));
      mise.load();
      yumi.load();
      kikigaki.load(L, places);
      utsusu.load(places);
      tabi.load(places).catch((e) => console.error('空の旅の道筋を読めません', e));
      hakobu.load(eye);
      voices.more(itonami.folk);
      itonami.partner(talk.partner);
      await itonami.load(shirushi);
      await sugo.load();
      await shigusa.load();
      await fune.load();
      niage.load();
      hentsugi.load();
      await waka.load(L);
      talk.source(town.folk); // 物語の人を先に、通行人を後に
      talk.source(voices.passers);
      talk.helpers({ roles: voices.rolesOf, remark: voices.remark });
      await questlist.load(L, places, eye);
      hito.load(L, places, eye);
      machi.load(L, places);
      sugata.deflate(tobu.falling);
      sugata.flame(() => max(tobu.thrust(), uku.level() * 0.75));
      sugata.load();
      omakase.load(places, shigusa.act);
      await chizu.load(places, eye);
      meguri.load(() => tiles.busy());
      settei.ready();
      story = true;
    })
    .catch((e) => console.error('台詞を読めません', e));
