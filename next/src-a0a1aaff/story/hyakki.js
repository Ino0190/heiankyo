import { THREE, sin, cos, PI, abs, max, min, hypot, floor } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import { U } from '../environment/air.js';
import { scene } from '../presentation/scatter.js';
import { standY } from '../people/body.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
import * as voices from './voices.js';
/* 百鬼夜行：夜行日（月ごとに決まった十二支の日）の丑の刻（午前1〜3時）に、二条大宮の辻を、影の行列と鬼火が通る。夜行日のうち、通るのは3度に1度。
   日の決め方・道・顔ぶれ・大きさ・言葉は、今の版の HEIAN_HYAKKI のまま（0.1m単位をmに直した）。間近で見ると gate:hyakki が立つ（陰陽師の頼みごとが、これを見る） */
const JD1 = 2049817, // 通しの1日目のユリウス日
  IMI = [0, 0, 6, 6, 5, 5, 10, 10, 7, 7, 4, 4], // 月ごとの夜行日の支
  BRANCH = '子丑寅卯辰巳午未申酉戌亥',
  TSUJI = { x: 581.76, z: 715.76 },
  PATH = [[583, 550], [583, 708], [590, 715.76], [860, 715.76]],
  KINDS = [1, 3, 4, 0, 2, 3, 5, 1, 4, 2, 0, 3, 1, 5, 2, 4],
  SIZE = [5.2, 3.6, 3, 2, 1.8, 1.8],
  NEAR = 150,
  FAR = 400,
  HIDE = 90,
  SPEED = 2.2;
const SIGN = '大路の北から、ざわざわと何かが来る。車の軋みに似て、車ではない…',
  LINES = ['…尊勝陀羅尼、尊勝陀羅尼…', 'のうぼう ばぎゃばてい たれいろきゃ…', '見るな。目を伏せて、陀羅尼を唱えよ', '今夜は夜行日だ。出歩くなと言うたのに', '息を殺せ。気づかれたら、終わりだ', '車の音がする…いや、車ではない', '灯を消せ。伏せて、通り過ぎるのを待て', '札を…尊勝陀羅尼の札を、どこへやった'];
const branch = (d) => (((JD1 + d - 1 + 49) % 60) + 60) % 60 % 12,
  isDay = (d) => branch(d) === IMI[clock.monthOf(d) - 1],
  comes = (d) => {
    const v = sin(d * 12.9898 + 78.233) * 43758.5453;
    return isDay(d) && v - floor(v) < 1 / 3;
  };
// ── 影の形（今の版の絵のまま）──
function shade(k){const cv=document.createElement("canvas");cv.width=128;cv.height=256;const c=cv.getContext("2d");c.filter="blur(2.5px)";c.shadowColor="rgba(120,150,210,.65)";c.shadowBlur=16;c.fillStyle="rgba(8,8,16,.92)";c.beginPath();const ell=(x,y,rx,ry)=>{c.moveTo(x+rx,y);c.ellipse(x,y,rx,ry,0,0,Math.PI*2)};if(k===0){ell(64,26,12,14);c.moveTo(54,40);c.bezierCurveTo(46,90,40,170,42,250);c.lineTo(86,250);c.bezierCurveTo(88,170,82,90,74,40);c.closePath();c.moveTo(54,46);c.bezierCurveTo(36,80,26,130,24,182);c.lineTo(31,184);c.bezierCurveTo(35,134,45,92,58,58);c.closePath();c.moveTo(74,46);c.bezierCurveTo(92,80,102,130,104,182);c.lineTo(97,184);c.bezierCurveTo(93,134,83,92,70,58);c.closePath()}else if(k===1){c.moveTo(46,76);c.lineTo(38,40);c.lineTo(57,68);c.closePath();c.moveTo(82,76);c.lineTo(90,40);c.lineTo(71,68);c.closePath();ell(64,92,22,22);c.moveTo(38,108);c.bezierCurveTo(20,150,22,200,30,250);c.lineTo(98,250);c.bezierCurveTo(106,200,108,150,90,108);c.closePath()}else if(k===2){ell(86,128,14,13);c.moveTo(78,124);c.bezierCurveTo(40,112,24,160,30,200);c.bezierCurveTo(32,225,28,240,26,250);c.lineTo(90,250);c.bezierCurveTo(94,220,100,160,80,132);c.closePath()}else if(k===3){c.moveTo(58,150);c.lineTo(64,124);c.lineTo(71,150);c.closePath();ell(64,168,24,22);c.moveTo(46,186);c.bezierCurveTo(40,210,40,235,42,250);c.lineTo(86,250);c.bezierCurveTo(88,235,88,210,82,186);c.closePath()}else if(k===4){ell(64,198,34,26);ell(64,166,8,6);c.rect(34,168,60,9);c.moveTo(46,214);c.lineTo(40,250);c.lineTo(47,250);c.lineTo(53,216);c.closePath();c.moveTo(82,214);c.lineTo(88,250);c.lineTo(81,250);c.lineTo(75,216);c.closePath();c.moveTo(31,192);c.lineTo(14,176);c.lineTo(17,172);c.lineTo(32,184);c.closePath();c.moveTo(97,192);c.lineTo(114,176);c.lineTo(111,172);c.lineTo(96,184);c.closePath()}else{c.moveTo(64,118);c.bezierCurveTo(32,138,28,204,64,216);c.bezierCurveTo(100,204,96,138,64,118);c.closePath();c.rect(60,70,8,52);c.moveTo(60,72);c.lineTo(46,58);c.lineTo(52,52);c.lineTo(68,70);c.closePath();c.moveTo(52,210);c.lineTo(46,250);c.lineTo(53,250);c.lineTo(59,212);c.closePath();c.moveTo(76,210);c.lineTo(82,250);c.lineTo(75,250);c.lineTo(69,212);c.closePath()}c.fill();if(k===1||k===3){c.filter="none";c.shadowBlur=6;c.shadowColor="rgba(170,210,255,.9)";c.fillStyle="rgba(195,225,255,.85)";const y=k===1?92:170;for(const x of[55,73]){c.beginPath();c.arc(x,y,2.6,0,Math.PI*2);c.fill()}}const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;return t}
function onibi(){const cv=document.createElement("canvas");cv.width=cv.height=64;const c=cv.getContext("2d"),g=c.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,"rgba(240,250,255,1)");g.addColorStop(.22,"rgba(160,215,255,.9)");g.addColorStop(.55,"rgba(70,130,255,.28)");g.addColorStop(1,"rgba(40,80,255,0)");c.fillStyle=g;c.fillRect(0,0,64,64);const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;return t}
const L = [0];
PATH.forEach((p, i) => i && L.push(L[i - 1] + hypot(p[0] - PATH[i - 1][0], p[1] - PATH[i - 1][1])));
const END = L[L.length - 1];
function at(s) {
  let i = 1;
  while (i < PATH.length - 1 && L[i] < s) i++;
  const k = max(0, min(1, (s - L[i - 1]) / (L[i] - L[i - 1])));
  return [PATH[i - 1][0] + (PATH[i][0] - PATH[i - 1][0]) * k, PATH[i - 1][1] + (PATH[i][1] - PATH[i - 1][1]) * k];
}
const r = (i, n) => {
  const v = sin(i * 91.7 + n * 17.3) * 43758.5453;
  return v - floor(v);
};
let root = null,
  figs = [],
  fires = [],
  LEN = 0,
  H = null, // 通っている間 { s, t, seen, say, creak }
  doneDay = 0,
  check = 0;
function build() {
  root = new THREE.Group();
  const tex = [0, 1, 2, 3, 4, 5].map(shade),
    geo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0),
    geoC = new THREE.PlaneGeometry(1, 1),
    mat = (map, o) => new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: false, ...o }),
    mesh = (g, m, order) => {
      const q = new THREE.Mesh(g, m);
      q.renderOrder = order;
      q.frustumCulled = false;
      root.add(q);
      return q;
    };
  figs = KINDS.map((k, i) => {
    const m = mesh(geo, mat(tex[k]), 8),
      h = SIZE[k] * (0.9 + r(i, 1) * 0.25),
      f = { m, off: LEN, lane: (r(i, 2) - 0.5) * 11, ph: r(i, 3) * 6.28, hop: k >= 3 };
    m.scale.set(h * 0.5, h, 1);
    LEN += 2.6 + r(i, 4) * 2.2 + (k === 0 ? 1 : 0);
    return f;
  });
  const ot = onibi();
  fires = Array.from({ length: 7 }, (_, i) => ({ m: mesh(geoC, mat(ot, { blending: THREE.AdditiveBlending }), 9), off: ((i + 0.5) * LEN) / 7 + (r(i, 7) - 0.5) * 2, lane: (r(i, 8) - 0.5) * 15, h: 1.8 + r(i, 9) * 1.8, size: 1.5 + r(i, 10) * 0.8, ph: r(i, 11) * 6.28 }));
  scene.add(root);
}
export function start() {
  if (!root) build();
  H = { s: 0, t: 0, seen: false, say: 3, creak: 0 };
  root.visible = true;
  bus.emit('notice', { t: SIGN });
}
function end() {
  H = null;
  root.visible = false;
  U.uYako.value.w = 0;
}
export { isDay };
export const on = () => !!H;
export function tick(dt, eye, cam) {
  const c = clock.now();
  if (!H) {
    if ((check += dt) < 1 || !eye.walk || eye.room) return;
    check = 0;
    if (doneDay === c.day || c.hour < 1 || c.hour >= 3 || hypot(eye.x - TSUJI.x, eye.z - TSUJI.z) > NEAR || !comes(c.day)) return;
    doneDay = c.day;
    start();
    return;
  }
  dt = min(dt, 0.1);
  H.t += dt;
  H.s += SPEED * dt;
  const mid = at(max(0, min(END, H.s - LEN / 2))),
    d = hypot(eye.x - mid[0], eye.z - mid[1]);
  if (H.s - LEN > END + 2 || d > FAR + 150 || c.hour >= 5) return end();
  U.uYako.value.set(mid[0], mid[1], HIDE + LEN / 3, 1); // 近くの通行人は、家に隠れて見えなくなる
  root.visible = d < FAR && !eye.room;
  if (!root.visible) return;
  const T = H.t;
  let shown = 0;
  const place = (o, s, lane) => {
    if (s < 0 || s > END) return (o.m.visible = false);
    const a = at(s),
      b = at(min(END, s + 2)),
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      l = hypot(dx, dz) || 1,
      x = a[0] - (dz / l) * lane,
      z = a[1] + (dx / l) * lane;
    if (o.gx == null || abs(x - o.gx) + abs(z - o.gz) > 0.8) (o.gx = x), (o.gz = z), (o.gy = standY(x, z));
    o.y = (o.y ?? o.gy) + (o.gy - (o.y ?? o.gy)) * min(1, dt * 6);
    o.m.visible = true;
    o.m.position.set(x, o.y, z);
    o.fade = max(0, min(1, s / 12, (END - s) / 16));
    return true;
  };
  for (const f of figs) {
    if (!place(f, H.s - f.off, f.lane + sin(T * 0.6 + f.ph) * 0.8)) continue;
    f.m.position.y += f.hop ? abs(sin(T * 5 + f.ph)) * 0.3 : sin(T * 1.7 + f.ph) * 0.08;
    f.m.rotation.y = Math.atan2(cam.position.x - f.m.position.x, cam.position.z - f.m.position.z);
    f.m.material.opacity = 0.82 * f.fade * (0.8 + 0.2 * sin(T * 7.3 + f.ph) * sin(T * 3.1 + f.ph * 2));
    shown++;
  }
  for (const f of fires) {
    if (!place(f, H.s - f.off, f.lane + sin(T * 0.9 + f.ph) * 1.4)) continue;
    f.m.position.y += f.h + sin(T * 1.3 + f.ph) * 0.4;
    f.m.quaternion.copy(cam.quaternion);
    f.m.scale.setScalar(f.size * (0.85 + 0.25 * sin(T * 9 + f.ph)));
    f.m.material.opacity = f.fade * (0.7 + 0.3 * sin(T * 13 + f.ph * 3));
  }
  if ((H.creak -= dt) < 0) {
    H.creak = 0.9 + Math.random() * 1.3;
    const f = figs[floor(Math.random() * figs.length)];
    if (f.m.visible) bus.emit('sfx', { k: 'yako', x: f.m.position.x, z: f.m.position.z });
  }
  if ((H.say -= dt) < 0) {
    H.say = 5 + Math.random() * 4;
    const p = voices.around().find((q) => !q.hidden() && q.d < 40);
    if (p) talk.bubble(p, LINES[floor(Math.random() * LINES.length)]);
  }
  if (!H.seen && shown >= 3 && d < NEAR) {
    H.seen = true;
    quest.gate(['hyakki']);
    bus.emit('deed', { k: 'hyakki' });
    bus.emit('note', { t: '丑の刻に、二条大宮の辻で百鬼夜行に行き合った。' });
  }
}
// ── 占いと噂 ── 次の夜行日を答える（今の版の omenHyakki・rumorHyakki のまま）
function omen() {
  const { day: d0 } = clock.now();
  for (let d = d0; d < d0 + 360; d++)
    if (isDay(d)) {
      const n = d - d0;
      return `${clock.label(d).date}、${BRANCH[branch(d)]}の日は夜行日だ。物の怪が歩くなら、${n <= 0 ? '今夜' : n === 1 ? '明日の夜' : n + '日ほど先'}、丑の刻であろう`;
    }
  return '…式盤に、何も見えぬ';
}
quest.made('@omenHyakki', omen);
quest.made('@rumorHyakki', () => '噂だがね、' + omen());
quest.word('hyakki', () => !!H);
export const info = () => ({ on: !!H, s: H?.s, len: LEN, end: END, seen: H?.seen, days: Array.from({ length: 360 }, (_, i) => i + 1).filter(comes), omen: omen() });
