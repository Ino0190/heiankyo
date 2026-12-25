import { THREE, sin, cos, PI, min, max, hypot } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import * as controls from '../player/controls.js';
import { Y } from '../world/terrain.js';
import * as jisseki from './jisseki.js';
/* 空の旅：都の名所を、上から順に巡る。行き先・回り方・説明は、今の版の HEIAN_DRONE_ROUTE のまま（0.1m単位をmに直した）。
   はじめと終わりの全景だけは、低くした（高さ約2000mより上では、空気の霞の式があふれて画面が黒くなる）。
   名所のまわりを弧で回り、次の名所へは曲線で移る。市は、その日に開いているほうへ行く。どこでも、そこに降りて歩ける */
// [印, 名, x, z, 半径, 高さ, 見る所の高さ, 始めの角度, 回る角度, いる秒, 終わりの半径, 終わりの高さ, 説明]
const ROUTE = [
  ['overviewStart', '平安京全景', 0.0, 2200.0, 2600, 1500, 0.0, 0.8, 0.06, 4.8, 0, 0, '794年に造営された都。碁盤目の街路と朱雀大路を軸に、北端の大内裏から南端の羅城門まで広がる。'],
  ['rajomon', '羅城門', 0.0, 4543.2, 104.4, 25.2, 3.5, 0.7, -1.15, 4.5, 81.2, 17.0, '平安京南端の正門。外国使節を迎え、朱雀大路へ導く都の表玄関。'],
  ['toji', '東寺', 436.3, 4415.5, 152.2, 21.6, 11.0, -0.8, 0.42, 9.5, 137.8, 11.0, '平安京を守る国家鎮護の官寺。のちに空海へ下賜され、真言密教の根本道場となった。'],
  ['eastKorokan', '東鴻臚館', 98.2, 3299.4, 104.4, 25.2, 2.8, 0.35, -1.5, 2.7, 0, 0, '渤海などからの使節を迎え、宿泊・饗応・交易を行った平安京の迎賓施設。'],
  ['eastMarket', '東市', 714.2, 3299.4, 253.8, 76.5, 4.5, -0.9, 0.42, 5.4, 0, 0, '左京の官営市場。各地から届く織物や食料、道具が露店に並び、人と物が集まった。'],
  ['ukyoMarsh', '右京の湿地帯', -1800.0, 3800.0, 377.0, 63.0, 0.5, -0.6, 0.42, 6.2, 0, 0, '右京の特に南西の一帯は、桂川などの河川の氾濫の影響を受けやすく、湿地帯や荒地のまま開発されずに、徐々に農地などへ転用されていくことになる。'],
  ['commoners', '庶民街区', 369.6, 2686.9, 130.5, 27.0, 2.2, -0.6, 0.42, 5.2, 0, 0, '町家や工房が集まり、職人・商人・庶民の日々の暮らしが営まれた街区。'],
  ['nobles', '公卿の屋敷', 850.0, 1500.0, 133.4, 34.2, 4.5, 0.75, -1.51, 7.0, 101.5, 20.0, '上級貴族が暮らした邸宅街。寝殿を中心に対屋・南庭・池を配する寝殿造が営まれた。'],
  ['suzakuin', '朱雀院', -169.7, 1438.0, 246.5, 32.4, 3.8, 0.0, 0.55, 7.8, 0, 0, '宇多法皇の後院。正殿前の白砂南庭では相撲が催され、東の馬場では競馬や騎射が行われた。'],
  ['suzakuRoad', '朱雀大路', 0.0, 1300.0, 130.5, 45.0, 2.8, 1.35, 0.42, 5.6, 0, 0, '羅城門と朱雀門を結ぶ全長約3.9キロメートル、幅約84メートルの中央大路。自然地形は北高南低で、羅城門から都の北端へ約38メートル緩やかに上った。'],
  ['shinsenen', '神泉苑', 436.3, 815.2, 118.9, 28.8, 4.0, 0.9, -1.2, 3.1, 0, 0, '大内裏の南東に接する禁苑。広い池に中島と乾臨閣を構え、天皇の遊宴や祈雨の修法が行われた。'],
  ['kokuso', '穀倉院', -169.7, 863.9, 98.6, 25.2, 2.0, -0.6, 0.42, 4.8, 0, 0, '諸国から納められた穀物を蓄えた官衙。凶作の年には米を放って都の民を救った。'],
  ['suzakumon', '朱雀門', 0.0, 686.0, 110.2, 32.4, 5.5, -0.7, 0.42, 4.3, 0, 0, '朱雀大路の北端に立つ大内裏の正門。都の市街と天皇・官庁の宮城を分けた。'],
  ['otenmon', '応天門', 0.7, 555.3, 75.4, 18.0, 5.5, 0.0, 0.0, 4.8, 58.0, 3.8, '朝堂院の正門。南の翼廊端には、二つの方形身屋が斜めに連なる翔鸞楼・栖鳳楼が対をなした。'],
  ['daigokuden', '大極殿', 0.7, 138.3, 69.6, 5.5, 13.0, 0.0, -3.14159, 13.0, 0, 0, '朝堂院の正殿。高御座を据え、天皇の即位や国家の重要儀式を行った。大屋根は入母屋造で、軒を三手先の組物が支える。'],
  ['burakuin', '豊楽院', -197.6, 224.4, 110.2, 18.0, 7.0, 0.8, -3.3, 14.0, 0, 0, '大内裏の饗宴施設。節会の宴や外国使節を迎える国家的な饗応が行われた。'],
  ['dairi', '内裏（紫宸殿）', 172.5, -93.7, 118.9, 32.4, 6.0, 0.0, 2.4, 11.0, 0, 0, '大内裏の中に置かれた天皇の住まい。紫宸殿、清涼殿、後宮などから成る。'],
  ['kokyu', '後宮', 172.5, -190.0, 92.8, 27.0, 4.5, 0.0, -1.6, 5.6, 0, 0, '内裏の北半分を占める后妃たちの殿舎群。七殿五舎が渡廊で結ばれ、王朝文学の舞台となった。'],
  ['funaoka', '船岡山山頂', 0.0, 400.0, 2600.0, 90.0, 7.0, 3.14159, 0.0, 7.0, 0, 0, 'この山から測量して平安京の敷地を定めたと伝わる。山頂から大内裏と都を南に見渡して旅を締めくくる。'],
];
const FOV = 50,
  CLEAR = 9; // 地面からの、いちばん低い高さ
let P = null, // 旅の計画 { stops, t, i, leg }
  places = {};
export const load = (p) => (places = p);
const ease = (k) => k * k * (3 - 2 * k),
  V = () => new THREE.Vector3();
// 名所 s の、回りはじめて u（0〜1）の所の、目の場所と見る場所
function pose(s, u) {
  const g = Y(s.x, s.z),
    a = s.a + s.turn * u,
    r = s.r + ((s.r1 || s.r) - s.r) * ease(u),
    look = V().set(s.x, g + s.look, s.z);
  if (s.at) return { p: V().set(s.at[0], Y(s.at[0], s.at[1]) + 14 + u * 10, s.at[1]), look };
  const x = s.x + sin(a) * r,
    z = s.z + cos(a) * r,
    y0 = g + s.look + s.up,
    y = s.y1 ? y0 + (g + s.y1 - y0) * ease(u) : y0;
  return { p: V().set(x, max(y, Y(x, z) + CLEAR), z), look };
}
const speed = (s, u) => {
  const e = 0.002,
    a = pose(s, max(0, u - e)),
    b = pose(s, min(1, u + e));
  return b.p.sub(a.p).divideScalar(((min(1, u + e) - max(0, u - e)) * s.stay) || 1);
};
function plan() {
  const west = clock.on('west') === true,
    top = places.funaokaTop,
    stops = ROUTE.map(([id, name, x, z, r, up, look, a, turn, stay, r1, y1, text]) => ({ id, name, x, z, r, up, look, a, turn, stay: max(5, stay), r1, y1, text }));
  const m = stops.find((s) => s.id === 'eastMarket');
  if (west) Object.assign(m, { name: '西市', x: -m.x, a: -m.a, text: places.westMarket?.about || m.text });
  const n = stops.find((s) => s.id === 'nobles'),
    h = places.higashiSanjo;
  if (h) (n.x = h.x), (n.z = h.z); // 今の版と同じに、実在した大きい邸（東三条殿）のまわりを回る
  const f = stops.find((s) => s.id === 'funaoka');
  if (top) f.at = [top.x, top.z - 24];
  const first = stops[0];
  stops.push({ ...first, a: first.a + 0.4, last: true });
  // 次へ移る道：前の弧の終わりの勢いのまま離れ、次の弧の始まりの勢いで入る
  for (let i = 0; i < stops.length - 1; i++) {
    const a = pose(stops[i], 1),
      b = pose(stops[i + 1], 0),
      d = a.p.distanceTo(b.p),
      far = stops[i].r > 2500 || stops[i + 1].r > 2500;
    stops[i].leg = { a, b, T: far ? 11 : min(12, max(5.5, d / 130)), va: speed(stops[i], 1), vb: speed(stops[i + 1], 0) };
  }
  return stops;
}
const ui = document.createElement('div');
ui.innerHTML = `<style>
#tabiGo{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(136px + env(safe-area-inset-bottom));min-height:50px;padding:0 26px;border-radius:25px;font-size:18px;background:#2f5d7c;white-space:nowrap;z-index:3;box-shadow:0 2px 14px rgba(0,0,0,.35)}
#tabiCard{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(16px + env(safe-area-inset-bottom));width:min(560px,calc(100% - 24px));box-sizing:border-box;z-index:5;display:grid;gap:10px;color:#fff;text-shadow:0 1px 6px rgba(0,0,0,.7)}
#tabiCard h2{margin:0;font-size:26px;font-weight:600}#tabiCard p{margin:0;font-size:16px;line-height:1.7;min-height:5.1em}#tabiCard div{display:flex;gap:8px}#tabiCard button{min-height:48px;padding:0 20px;border-radius:24px;font-size:16px;background:rgba(30,18,14,.72)}
#tabiCard .t{transition:opacity .7s;display:grid;gap:4px}#tabiGo[hidden],#tabiCard[hidden]{display:none}
@media (min-width:900px){#tabiCard{left:32px;transform:none}}
</style><button id="tabiGo" hidden>都を巡る</button><section id="tabiCard" hidden aria-live="polite"><div class="t"><h2></h2><p></p></div><div><button>ここで降りる</button><button>やめる</button></div></section>`;
document.body.append(ui);
const goBtn = ui.querySelector('#tabiGo'),
  card = ui.querySelector('#tabiCard'),
  words = card.querySelector('.t'),
  [landBtn, quitBtn] = card.querySelectorAll('button');
goBtn.onclick = () => start();
quitBtn.onclick = () => stop();
landBtn.onclick = () => land();
let shown = null;
function caption(s) {
  if (shown === s) return;
  shown = s;
  words.style.opacity = 0;
  if (!s) return;
  setTimeout(() => {
    if (shown !== s) return;
    card.querySelector('h2').textContent = s.name;
    card.querySelector('p').textContent = s.text;
    words.style.opacity = 1;
  }, 500);
}
export function start() {
  controls.go('空');
  P = { stops: plan(), i: 0, t: 0, leg: false, yaw: null };
  controls.eye.tour = true;
  document.body.classList.add('playing');
  card.hidden = false;
  goBtn.hidden = true;
}
function end() {
  P = null;
  caption(null);
  card.hidden = true;
  delete controls.eye.tour;
  document.body.classList.remove('playing');
}
export function stop() {
  if (!P) return;
  end();
  controls.go('空');
}
// いま見ている名所の、いちばん近い地点へ降りる
function land() {
  if (!P) return;
  const s = P.stops[P.i + (P.leg && P.t > P.stops[P.i].leg.T / 2 ? 1 : 0)];
  let best = null;
  for (const id in places) {
    const p = places[id];
    if (!p.spawn || p.watch || p.fixed || p.overview) continue;
    const d = hypot(p.x - s.x, p.z - s.z) - (p.name === s.name ? 500 : 0);
    if (!best || d < best.d) best = { d, p };
  }
  end();
  controls.go('大路');
  const [x, z] = best.p.spawn,
    [lx, lz] = best.p.look || [best.p.x, best.p.z];
  Object.assign(controls.eye, { x, z, yaw: Math.atan2(x - lx, z - lz), pitch: 0.04 });
  bus.emit('notice', { t: best.p.name });
}
const A = V(),
  D0 = V(),
  D1 = V();
export function tick(dt, eye) {
  goBtn.hidden = !!P || !eye.fly;
  if (!P) return;
  if (!eye.tour || !eye.fly) return end(); // 場所のボタンなどで、よそへ行った
  dt = min(dt, 0.1);
  P.t += dt;
  let s = P.stops[P.i];
  if (P.leg && P.t >= s.leg.T) {
    P.t -= s.leg.T;
    P.leg = false;
    s = P.stops[++P.i];
  } else if (!P.leg && P.t >= s.stay) {
    if (!s.leg) {
      bus.emit('deed', { k: 'tour' });
      bus.emit('note', { t: '空から、都をひと巡りした。' });
      return stop();
    }
    P.t -= s.stay;
    P.leg = true;
  }
  let dir;
  if (!P.leg) {
    const q = pose(s, P.t / s.stay);
    A.copy(q.p);
    dir = D0.copy(q.look).sub(A).normalize();
  } else {
    const L = s.leg,
      k = P.t / L.T,
      k2 = k * k,
      k3 = k2 * k;
    A.set(0, 0, 0).addScaledVector(L.a.p, 2 * k3 - 3 * k2 + 1).addScaledVector(L.va, (k3 - 2 * k2 + k) * L.T).addScaledVector(L.b.p, -2 * k3 + 3 * k2).addScaledVector(L.vb, (k3 - k2) * L.T);
    A.y = max(A.y + 14 * sin(k * PI) ** 2, Y(A.x, A.z) + CLEAR + 16 * sin(k * PI)); // 途中は少し高く
    A.y = min(A.y, Y(A.x, A.z) + 1650);
    D0.copy(L.a.look).sub(A).normalize();
    D1.copy(L.b.look).sub(A).normalize();
    // 向きは、角度で少しずつ移す（まっすぐ混ぜると、真下を向く所ができる）
    const y0 = Math.atan2(-D0.x, -D0.z),
      y1 = Math.atan2(-D1.x, -D1.z),
      e = ease(min(1, k * 1.25)),
      y = y0 + Math.atan2(sin(y1 - y0), cos(y1 - y0)) * e,
      p = Math.asin(D0.y) + (Math.asin(D1.y) - Math.asin(D0.y)) * e;
    dir = D0.set(-sin(y) * cos(p), sin(p), -cos(y) * cos(p));
  }
  const yaw = Math.atan2(-dir.x, -dir.z),
    pitch = Math.asin(dir.y),
    f = P.yaw == null ? 1 : min(1, dt * 3.2);
  // 名所の真上を過ぎる時も、急に振り向かない
  const slow = (d, v) => (P.yaw == null ? d : max(-v * dt, min(v * dt, d * f))),
    dy = slow(Math.atan2(sin(yaw - (P.yaw ?? 0)), cos(yaw - (P.yaw ?? 0))), 1.1),
    dp = slow(pitch - (P.pitch ?? 0), 0.6);
  P.yaw = (P.yaw ?? 0) + dy;
  P.pitch = (P.pitch ?? 0) + dp;
  const g = Y(A.x, A.z);
  Object.assign(eye, { x: A.x, z: A.z, y: g, up: A.y - g, yaw: P.yaw, pitch: P.pitch, fov: FOV });
  caption(P.leg ? (P.t > s.leg.T * 0.72 ? P.stops[P.i + 1] : P.t < s.leg.T * 0.12 ? s : null) : s);
}
export const info = () => P && { i: P.i, n: P.stops.length, name: P.stops[P.i].name, leg: P.leg, t: +P.t.toFixed(1), total: Math.round(P.stops.reduce((q, s) => q + s.stay + (s.leg?.T || 0), 0)) };
export const skip = (i) => P && Object.assign(P, { i, t: 0, leg: false, yaw: null, pitch: null }); // 検査用
