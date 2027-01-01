import * as player from '../player/sugata.js';
import * as stage from '../player/play-camera.js';
import { saves } from '../core/save.js';
import { THREE, sin, cos, hypot, min, max, PI } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import { scene } from '../presentation/scatter.js';
import { standY } from '../people/body.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
import * as post from './post.js';
import * as R from './sugo_rule.js';
/* 盤双六：町の辻・市・邸の29か所で、二人が盤を挟み、見物が覗いている（9時〜17時半）。打ち手に話すと、代わって打てる。
   盤の場所と人の並び（data/sugo.json は tools/export_sugo.mjs）、盤と石の大きさ、間合い、台詞は今の版のまま。決まりは sugo_rule.js
   近い盤を3つまで描く。雨の日は、軒下のある市の盤だけ出る */
export const HOURS = [9, 17.5],
  DRAW = 75,
  K = 0.17, // 盤の1目もり
  TURN = 7,
  AT = (i) => 2.4 + i * 1.3; // 石が動き始める秒
let D = null,
  boards = [],
  pool = [],
  P = null, // 打っている間 { b＝盤, phase: roll|move|wait|npc|over, dice, left, sel, t }
  watching = null,
  eyeNow = null;
const pick = (a) => a[Math.floor(Math.random() * a.length)],
  FACE = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
let LINES = null;
export async function load() {
  D = await (await fetch('data/sugo.json')).json();
  boards = D.sugo.map(([x, z, a, rain, who, folk], i) => ({ i, x, z, a, rain, who, folk, G: null }));
  LINES = { 0: { 庶民: post.lines('sugo', '庶民'), 下人: post.lines('sugo', '下人') }, 1: { 庶民: post.lines('sugoW', '庶民'), 下人: post.lines('sugoW', '下人'), 女: post.lines('sugoW', '女') } };
}
// ── 形 ──（盤・石30・賽2・人4）
const box = (w, h, d, c) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: c }));
  m.castShadow = m.receiveShadow = true;
  return m;
};
let pipMap = null;
function dieFace() {
  if (pipMap) return pipMap;
  const SPOT = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, 1], [-1, 1], [1, -1]], 5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] };
  return (pipMap = [1, 2, 3, 4, 5, 6].map((n) => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#f2ecdc';
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = n === 1 ? '#a8231b' : '#241d18';
    for (const [x, y] of SPOT[n]) g.beginPath(), g.arc(32 + x * 17, 32 + y * 17, n === 1 ? 10 : 6.5, 0, 7), g.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshLambertMaterial({ map: t });
  }));
}
function make() {
  const g = new THREE.Group(),
    put = (m, x, y, z) => (m.position.set(x, y, z), g.add(m), m);
  put(box(6.4, 2.1, 3.8, 7030310), 0, 1.05, 0).material.emissive.setHex(0x2c1a0d); // 日陰の側でも木に見える明るさ
  put(box(6, 0.08, 3.4, 11832410), 0, 2.12, 0);
  put(box(0.24, 0.1, 3.4, 4861722), 0, 2.2, 0);
  for (const s of [-1, 1]) for (let i = 1; i < 12; i++) put(box(0.025, 0.04, 1.5, 4861722), -3 + i * 0.5, 2.18, s * 0.85);
  const st = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.21, 0.23, 0.17, 18), new THREE.MeshLambertMaterial(), 30),
    c = new THREE.Color();
  for (let k = 0; k < 30; k++) st.setColorAt(k, c.setHex(k < 15 ? 15854816 : 2367516));
  st.castShadow = true;
  st.frustumCulled = false;
  g.add(st);
  const f = dieFace(),
    dice = [0, 1].map(() => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), [f[2], f[3], f[0], f[5], f[1], f[4]]);
      m.castShadow = true;
      g.add(m);
      return m;
    });
  g.scale.setScalar(K);
  g.visible = false;
  scene.add(g);
  const robes = [0x8c6a45, 0x3f5574, 0x6b6a45, 0x7a3b3a],
    b = { g, st, dice, S: null, folk: [], turn: -1, t: 0, mv: [] };
  b.folk = robes.map((robe, i) => {
    const o = { i };
    o.p = post.make({ type: '庶', name: '町の人', robe, i, open: () => ask(b, o) });
    return o;
  });
  b.lady = { i: 2, p: post.make({ type: '女', name: '女', robe: 0xb5566a, i: 0, open: () => ask(b, b.lady) }) };
  return b;
}
// 石の置き場所（盤の目もり）
function spot(pt, n, c) {
  if (pt === -1) return [0, 2.3 + Math.floor(n / 3) * 0.2, (c ? 1 : -1) * (0.35 + (n % 3) * 0.34)];
  if (pt === 24) return [3.8, 0.12 + n * 0.2, (c ? 1 : -1) * 1.1];
  const far = pt >= 12,
    i = far ? 23 - pt : pt;
  return [-2.75 + i * 0.5, 2.25 + Math.floor(n / 5) * 0.2, (far ? 1 : -1) * (1.45 - (n % 5) * 0.28)];
}
const M = new THREE.Matrix4();
function draw(b) {
  const G = b.S.G,
    mv = b.mv,
    at = G.stones.map((s) => s.pt),
    fly = new Map();
  for (let i = mv.length - 1; i >= 0; i--) {
    const m = mv[i],
      t0 = AT(i);
    if (b.t < t0 + 1.1) {
      at[m.k] = m.from;
      if (m.victim != null) at[m.victim] = m.to;
    }
    if (b.t >= t0 && b.t < t0 + 1.1) fly.set(m.k, [m, (b.t - t0) / 1.1]);
  }
  const n = {},
    slot = (pt, c) => ((n[pt + '/' + c] = (n[pt + '/' + c] || 0) + 1), n[pt + '/' + c] - 1);
  G.stones.forEach((s, k) => {
    if (!fly.has(k)) b.st.setMatrixAt(k, M.makeTranslation(...spot(at[k], slot(at[k], s.c), s.c)));
  });
  for (const [k, [m, u]] of fly) {
    const c = G.stones[k].c,
      A = spot(m.from, 0, c),
      B = spot(m.to, n[m.to + '/' + c] || 0, c),
      e = u * u * (3 - 2 * u);
    b.st.setMatrixAt(k, M.makeTranslation(A[0] + (B[0] - A[0]) * e, A[1] + (B[1] - A[1]) * e + sin(PI * u) * 0.9, A[2] + (B[2] - A[2]) * e));
  }
  b.st.instanceMatrix.needsUpdate = true;
  // 賽：筒から転がり出て、上の面が出た目になる
  b.dice.forEach((m, j) => {
    const v = b.roll?.[j];
    m.visible = !!v && b.t > 1.8;
    if (!m.visible) return;
    const u = min(1, (b.t - 1.8) / 0.6),
      side = b.who ? 1 : -1,
      UP = { 1: [0, 0], 6: [PI, 0], 2: [-PI / 2, 0], 5: [PI / 2, 0], 3: [0, PI / 2], 4: [0, -PI / 2] }[v];
    m.position.set((j ? 0.7 : -0.6) + b.seed[j] * 0.5, 2.36 + Math.abs(sin(u * PI * 2.5)) * (1 - u) * 1.6, side * (0.35 + b.seed[j] * 0.35) + (1 - u) * side * 0.5);
    m.rotation.set(UP[0] + (1 - u) ** 2 * 14, b.seed[j] * 6 * (UP[1] ? 0 : 0), UP[1] + (1 - u) ** 2 * 9);
  });
}
// ── 町の人どうしの一番 ──
function turn(b, d = [R.die(), R.die()]) {
  const G = b.S.G;
  Object.assign(b, { t: 0, said: false, roll: d, seed: [Math.random(), Math.random()], who: G.next ?? G.first });
  b.mv = R.play(G, b.who, ...d);
  G.next = 1 - b.who;
  bus.emit('sfx', { k: 'sugo', x: b.S.x, z: b.S.z });
}
const saying = (b) => {
  const G = b.S.G,
    c = b.who,
    N = ['白', '黒'];
  if (G.win != null) return [c, `${N[c]}「勝った！」`];
  if (b.mv.some((m) => m.hit)) return pick([[c, '切った！'], [1 - c, 'あっ、切られた'], [2, 'おお、切ったぞ']]);
  if (b.roll[0] === b.roll[1]) return [2, 'ぞろ目じゃ'];
  if (b.mv.some((m) => m.to === 24)) return [c, '小賽、小賽'];
  if (!b.mv.length) return [c, '動かせぬ…'];
  if (b.mv.some((m) => m.to >= 0 && m.to < 24 && R.count(G, c, m.to) === 2) && Math.random() < 0.4) return [2, '一荷を作ったな'];
  return null;
};
function speak(b) {
  const s = saying(b),
    o = s && (b.folk[s[0]]?.p.on ? b.folk[s[0]] : b.folk[1 - (P?.b === b ? 0 : b.who)]);
  if (o?.p.on) talk.bubble(o.p, s[1].replace(/^.「|」$/g, ''));
}
const beginGame = (S, short) => {
  S.G = R.fresh(short);
  let a, b;
  do (a = R.die()), (b = R.die());
  while (a === b);
  S.G.first = a > b ? 0 : 1;
  S.G.lot = [a, b];
};
function ask(b, o) {
  const t = LINES[o.i > 1 ? 1 : 0][o === b.lady ? '女' : b.S.who] || LINES[1].庶民;
  talk.begin(o.p, {
    id: 'sugo', title: o.p.name, start: 's',
    nodes: { s: { t, c: [...(P ? [] : [['盤を見る', () => watch(b)], ['代わって打つ', () => sit(b)], ['終いの所から一番', () => sit(b, true)]]), ['またな', '$end']] } },
  });
}

// ── 代わって打つ ──
const ui = document.createElement('div');
ui.innerHTML = `<style>
#sugoBox{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(10px + env(safe-area-inset-bottom));width:min(460px,calc(100% - 12px));padding:10px;background:rgba(30,18,14,.92);border-radius:10px;z-index:5;display:grid;gap:8px}
#sugoBox p{margin:0;display:flex;justify-content:space-between;align-items:center;font-size:16px;min-height:30px;padding:0 4px}#sugoBox p b{font-size:32px;line-height:1;color:#f2e4b4;letter-spacing:4px}
#sugoBox canvas{width:100%;aspect-ratio:13/8;border-radius:6px;touch-action:manipulation;cursor:pointer;display:block}
#sugoBox .keys{display:flex;gap:8px}#sugoBox .keys button{flex:1;min-height:50px;font-size:17px}#sugoBox .keys button:first-child{flex:2.4;background:#c4432a;font-size:19px}#sugoBox .keys button:disabled{opacity:.35}
#sugoBox[hidden],#sugoBox button[hidden],#sugoWatch[hidden]{display:none}#sugoWatch{position:fixed;left:16px;bottom:135px;z-index:4}#sugoHelp{font-size:13px!important;min-height:0!important;line-height:1.45}@media(max-width:600px){#sugoWatch{bottom:220px}}@media (min-width:900px){#sugoBox{left:auto;right:16px;transform:none;width:420px}}
</style><section id="sugoBox" hidden aria-label="盤双六"><p><span aria-live="polite"></span><b></b></p><canvas aria-label="盤双六の盤面"></canvas><p id="sugoHelp"></p><div class="keys"><button>賽を振る</button><button>やめる</button><button>終盤から</button></div></section><button id="sugoWatch" hidden>盤双六を見る</button>`;
document.body.append(ui);
const panel = ui.querySelector('#sugoBox'),
  text = ui.querySelector('p span'),
  eyes = ui.querySelector('p b'),
  cv = ui.querySelector('canvas'),
  help = ui.querySelector('#sugoHelp'),
  watchBtn = ui.querySelector('#sugoWatch'),
  [rollBtn, outBtn, shortBtn] = ui.querySelectorAll('.keys button');
cv.width = 910;
cv.height = 560;
const g2 = cv.getContext('2d'),
  colX = (pt) => {
    const i = pt >= 12 ? pt - 12 : 11 - pt; // 右下が0、左下が11、左上が12、右上が23
    return 10 + (i + 0.5) * 66 + (i > 5 ? 28 : 0);
  };
const WATCH_REACH = 7;
let nearby = null;
function watch(b) {
  if (P || !b.S || !eyeNow?.walk) return;
  watching = { b, S: b.S };
  panel.hidden = false;
}
const unwatch = () => { watching = null; panel.hidden = true; };
watchBtn.onclick = () => nearby && watch(nearby);
shortBtn.onclick = () => watching && sit(watching.b, true);
function sit(b, short) {
  const S = b.S;
  if (!S || !eyeNow?.walk || P && P.b !== b || !short && !P && S.G.win != null) return;
  const restart = !!short || !!P;
  if (restart) beginGame(S, short);
  watching = null;
  Object.assign(b, { mv: [], roll: null, t: 9, said: true });
  const dx = sin(S.pose.a),
    dz = cos(S.pose.a),
    r = innerWidth < 600 ? 1.85 : 1.35;
  P = { b, short: !!short, phase: 'npc', dice: null, left: [], sel: null, t: 0, x: S.pose.x - dx * r, z: S.pose.z - dz * r };
  Object.assign(eyeNow, { x: P.x, z: P.z, yaw: Math.atan2(-dx, -dz) });
  document.body.classList.add('playing');
  talk.pause(true);
  talk.hush();
  talk.bubble(b.folk[1].p, short ? '長いのは疲れるでな。終いの所から一番だけ打とう' : 'ちょっと代わってくれんか。すぐ戻る');
  if (restart) P.note = `白${S.G.lot[0]}・黒${S.G.lot[1]}　${S.G.first ? '黒' : '白'}が先手`;
  (S.G.next ?? S.G.first) ? npc() : mine();
  panel.hidden = false;
}
function leave() {
  const G = P.b.S.G;
  if (G.win != null) bus.emit('note', { t: '辻の盤双六を町の人に代わって打った。' + (G.win === 0 ? '鉄の童の勝ちで、見物が沸いた。' : '相手の黒に先に下ろされて負けた。') });
  if (G.win != null) beginGame(P.b.S), Object.assign(P.b, { mv: [], roll: null, t: 3, said: true });
  else G.next = P.phase === 'npc' ? 0 : P.phase === 'wait' ? 1 : 0;
  eyeNow.up = 1.6;
  eyeNow.pitch = 0;
  P = null;
  panel.hidden = true;
  stage.end('sugo');
  document.body.classList.remove('playing');
  talk.pause(false);
}
const mine = () => Object.assign(P, { phase: 'roll', dice: null, left: [], sel: null, t: 0 });
function npc() {
  P.phase = 'npc';
  P.b.S.G.next = 1;
  turn(P.b);
  Object.assign(P, { dice: P.b.roll, left: [], sel: null, t: 0, said: false });
}
// いま動かせる手。{ 元の点: [手…] }
function options() {
  const out = new Map();
  for (const d of new Set(P.left)) for (const m of R.moves(P.b.S.G, 0, d)) out.set(m.from, [...(out.get(m.from) || []), m]);
  return out;
}
function roll() {
  if (P?.phase === 'over') return sit(P.b, P.short);
  if (P?.phase !== 'roll') return;
  P.dice = [R.die(), R.die()];
  P.left = [...P.dice];
  P.lastMoves=[];
  Object.assign(P.b, { roll: P.dice, seed: [Math.random(), Math.random()], who: 0, mv: [], t: 1.2 });
  P.phase = 'move';
  P.t = 0;
  P.note = '';
  bus.emit('sfx', { k: 'sugo' });
  if (!options().size) (P.note = '動かせぬ…'), rest();
}
const rest = () => Object.assign(P, { phase: 'wait', sel: null, t: 0 });
function move(m) {
  const G = P.b.S.G;
  R.apply(G, m, 0);
  G.moves++;
  P.lastMoves.push({...m});
  bus.emit('sfx', { k: 'sugo.ishi' });
  if (m.hit) talk.bubble(P.b.folk[1].p, 'あっ、切られた');
  P.left.splice(P.left.indexOf(m.d), 1);
  P.sel = null;
  if (R.count(G, 0, 24) === 15) {
    G.win = 0;
    P.phase = 'over';
    talk.bubble(P.b.folk[1].p, 'もう一番じゃ');
    bus.emit('sfx', { k: 'oh', v: 1 });
    if (!saves.getItem('heian2-sugo')) saves.setItem('heian2-sugo', '1'), quest.give('米', 2);
  } else if (!P.left.length || !options().size) rest();
}
rollBtn.onclick = () => watching ? sit(watching.b) : roll();
outBtn.onclick = () => P ? leave() : unwatch();
addEventListener('keydown', (e) => {
  if (!P) {
    if (watching && e.code === 'Escape') {
      unwatch();
      e.preventDefault();
      e.stopPropagation();
    }
    return;
  }
  if (e.code === 'Space' || e.code === 'Enter') e.repeat || roll();
  else if (e.code === 'Escape') leave();
  else return;
  e.preventDefault();
  e.stopPropagation();
}, true);
// 押した所の点（-1＝切られた石、24＝下ろす所）
const hitPoint = (x, y) => {
  if (x > 852) return 24;
  if (x > 406 && x < 434) return -1;
  for (let pt = 0; pt < 24; pt++) if (Math.abs(x - colX(pt)) < 33 && (pt >= 12 ? y < 280 : y >= 280)) return pt;
  return null;
};
cv.onclick = (e) => {
  if (P?.phase !== 'move') return;
  const r = cv.getBoundingClientRect(),
    pt = hitPoint(((e.clientX - r.left) / r.width) * 910, ((e.clientY - r.top) / r.height) * 560),
    opt = options();
  if (P.sel != null) {
    const m = opt.get(P?.sel)?.find((q) => q.to === pt);
    if (m) return move(m);
  }
  if (opt.has(pt)) P.sel = P.sel === pt ? null : pt;
};
function pointOf(pt, c) {
  if (pt === -1) return [420, c ? 223 : 337];
  if (pt === 24) return [878, c ? 85 : 475];
  return [colX(pt), pt < 12 ? 455 : 115];
}
function drawMove(m, i, c) {
  const [x,z] = pointOf(m.from, c), [a,b] = pointOf(m.to, c);
  const angle = Math.atan2(b-z,a-x), tipX = a - 21*cos(angle), tipY = b - 21*sin(angle);
  g2.strokeStyle = g2.fillStyle = '#8c392b';
  g2.lineWidth = 5;
  g2.beginPath();
  g2.moveTo(x,z); g2.lineTo(tipX,tipY);
  g2.lineTo(tipX-16*cos(angle-.55),tipY-16*sin(angle-.55));
  g2.moveTo(tipX,tipY); g2.lineTo(tipX-16*cos(angle+.55),tipY-16*sin(angle+.55));
  g2.stroke();
  g2.font='bold 29px sans-serif';
  g2.fillText(String(i+1), (x+a)/2+12, (z+b)/2-10);
  if (m.hit) {
    const [cx,cy] = pointOf(-1,1-c);
    g2.setLineDash([9,8]);
    g2.beginPath(); g2.moveTo(a,b); g2.lineTo(cx,cy); g2.stroke();
    g2.setLineDash([]);
  }
}
const spoke = m => m.to===24 ? '石を下ろした' : m.hit ? '相手の石を切った' : m.from===-1 ? '切られた石を戻した' : `石を${m.d}つ進めた`;
function paint(b) {
  const G = b.S.G,
    opt = P?.phase === 'move' ? options() : new Map();
  if (P?.phase === 'move' && P.sel == null && opt.has(-1)) P.sel = -1; // 切られた石が先
  const to = new Set((opt.get(P?.sel) || []).map((m) => m.to));
  g2.fillStyle = '#8a5a30';
  g2.fillRect(0, 0, 910, 560);
  g2.fillStyle = '#c99a5e';
  g2.fillRect(8, 8, 838, 544);
  g2.fillStyle = '#4a2f1a';
  g2.fillRect(406, 8, 28, 544);
  g2.fillRect(846, 8, 6, 544);
  for (let pt = 0; pt < 24; pt++) {
    const x = colX(pt),
      top = pt >= 12;
    g2.fillStyle = to.has(pt) ? '#f2c55a' : R.home(0, pt) ? '#d9b27a' : pt % 2 ? '#bd8c50' : '#c99a5e';
    g2.fillRect(x - 32, top ? 10 : 304, 64, 246);
    g2.strokeStyle = '#6b4a2a';
    g2.lineWidth = 2;
    g2.strokeRect(x - 32, top ? 10 : 304, 64, 246);
  }
  if (to.has(24)) (g2.fillStyle = '#f2c55a'), g2.fillRect(854, 8, 52, 544);
  const n = {},
    stone = (x, y, c, on) => {
      g2.beginPath();
      g2.arc(x, y, 26, 0, 7);
      g2.fillStyle = c ? '#24201c' : '#f3ecdc';
      g2.fill();
      g2.lineWidth = on ? 7 : 2;
      g2.strokeStyle = on ? '#e2552f' : c ? '#6d6358' : '#8f8064';
      g2.stroke();
    },
    top = new Map();
  for (const s of G.stones) {
    const k = s.pt + '/' + s.c,
      i = (n[k] = (n[k] || 0) + 1) - 1;
    if (s.pt === 24) {
      g2.fillStyle = s.c ? '#24201c' : '#f3ecdc';
      g2.fillRect(858, s.c ? 14 + i * 17 : 532 - i * 17, 44, 13);
    } else if (s.pt === -1) stone(420, 280 + (s.c ? -1 : 1) * (40 + i * 34), s.c, s.c === 0 && P?.sel === -1);
    else {
      const u = s.pt >= 12,
        y = 38 + (i % 5) * 47 + Math.floor(i / 5) * 23;
      stone(colX(s.pt), u ? y : 560 - y, s.c, false);
      top.set(s.pt, [colX(s.pt), u ? y : 560 - y, s.c]);
    }
  }
  for (const pt of opt.keys()) if (top.has(pt) && (P.sel == null || P.sel === pt)) stone(...top.get(pt), true);
  const watchMode = !P;
  const automated=watchMode||P.phase==='npc';
  const shown=automated ? b.mv.filter((_,i)=>b.t>=AT(i)) : P.phase==='wait' ? P.lastMoves : [];
  for (const [i,m] of shown.entries()) drawMove(m,i,automated?b.who:0);
  // The town player's ranking stays deterministic here; looking at a hint doesn't consume dice.
  const suggested = P?.phase==='move' && [...opt.values()].flat().sort((a,b)=>Number(b.to===24)-Number(a.to===24)||Number(b.hit)-Number(a.hit)||b.d-a.d)[0];
  if (suggested && P.sel==null) {
    const [x,z]=top.get(suggested.from)?.slice(0,2)??pointOf(suggested.from,0);
    g2.strokeStyle='#3a694d'; g2.lineWidth=6;
    g2.beginPath();g2.arc(x,z,36,0,2*PI);g2.stroke();
  }
  help.textContent = shown.length ? shown.map((m,i)=>`${i+1}. ${spoke(m)}`).join('　') :
    suggested ? `おすすめの一手　${suggested.from===-1?'切られた石を戻す':suggested.to===24?'緑の輪の石を下ろす':`緑の輪の石に賽の${suggested.d}を使う`}` : '先に15個の石を盤の外へ下ろすと勝ち';
  const d = watchMode ? (b.t > 1.8 ? b.roll : null) : P.dice;
  eyes.textContent = !d ? '' : !watchMode && ((P.phase === 'npc' && P.t < 1.8) || (P.phase === 'move' && P.t < 0.7)) ?
    FACE[Math.floor(P.t * 14) % 6] + FACE[Math.floor(P.t * 14 + 3) % 6] : d.map((v) => FACE[v - 1]).join('');
  text.textContent = G.win != null ? (G.win === 0 ? '白の勝ち' : '黒の勝ち') :
    watchMode ? '盤双六を見る' : P.note || (P.phase === 'npc' ? '黒' : '白') + (P.phase === 'move' && P.left.length ? '　' + P.left.join('・') : '');
  rollBtn.textContent = watchMode ? '代わって打つ' : P.phase === 'over' ? 'もう一番' : '賽を振る';
  outBtn.textContent = watchMode ? '戻る' : 'やめる';
  shortBtn.hidden = !watchMode;
  rollBtn.disabled = watchMode ? G.win != null : P.phase !== 'roll' && P.phase !== 'over';

}

// ── 毎フレーム ──
function seat(b, S) {
  b.S = S;
  S.pose = clock.on('rain') === true && S.rain ? { x: S.rain[0], z: S.rain[1], a: S.rain[2] } : { x: S.x, z: S.z, a: S.a };
  const { x, z, a } = S.pose,
    da = a - S.a;
  b.g.position.set(x, standY(x, z), z);
  b.g.rotation.y = a;
  b.g.visible = true;
  b.women = S.folk.some((f) => f[4]);
  b.list = S.folk.map(([w, fx, fz, f, girl], i) => {
    const o = girl ? b.lady : b.folk[i],
      dx = fx - S.x,
      dz = fz - S.z,
      px = x + dx * cos(da) + dz * sin(da),
      pz = z - dx * sin(da) + dz * cos(da);
    o.sit = !w;
    o.p.name = girl ? '女' : S.who === '下人' ? '下人' : '町の人';
    post.put(o.p, px, pz, f + da, 0, standY(px, pz) - (w ? 0 : 0.42)); // 打ち手は座っている
    o.p.up = w ? 2 : 1.6;
    return o;
  });
  if (!S.G) {
    beginGame(S);
    for (let i = 0; i < 10 + ((S.i * 13) % 40); i++) S.G.win == null && ((S.G.next = 1 - (S.G.next ?? S.G.first)), R.play(S.G, S.G.next, R.die(), R.die())); // 途中から始まっている
    if (S.G.win != null) beginGame(S);
  }
  Object.assign(b, { t: 3 + Math.random() * 3, mv: [], roll: null, said: true });
}
function clear(b) {
  b.S = null;
  b.g.visible = false;
  for (const o of [...b.folk, b.lady]) post.show(o.p, false);
}
export const sites = (rain) => boards.filter((s) => !rain || s.rain).map((s) => [s.x, s.z]); // kyou.js
export function tick(dt, eye) {
  eyeNow = eye;
  if (!D) return;
  dt = min(dt, 0.1);
  const h = clock.now().hour,
    rain = clock.on('rain') === true,
    on = !eye.room && !eye.fly && h >= HOURS[0] && h < HOURS[1];
  if (P && (!on || !eye.walk || hypot(eye.x - P.x, eye.z - P.z) > 3)) leave();
  const want = on
    ? boards
        .filter((s) => !rain || s.rain)
        .map((s) => [hypot(s.x - eye.x, s.z - eye.z), s])
        .filter((q) => q[0] < DRAW)
        .sort((a, b) => a[0] - b[0])
        .slice(0, 3)
        .map((q) => q[1])
    : [];
  for (const b of pool) if (b.S && (!want.includes(b.S) || b.rain !== rain) && P?.b !== b) clear(b);
  for (const s of want) {
    if (pool.some((b) => b.S === s)) continue;
    let b = pool.find((q) => !q.S);
    if (!b) pool.push((b = make()));
    b.rain = rain;
    seat(b, s);
  }
  for (const b of pool) {
    if (!b.S) continue;
    const me = P?.b === b;
    for (const o of b.list) post.show(o.p, !(me && o === b.list[0]));
    b.t += dt;
    if (!b.said && b.roll && b.t > 3.6) (b.said = true), speak(b);
    if (!me && b.t > TURN) {
      if (b.S.G.win != null && b.t < TURN * 2.5) continue;
      if (b.S.G.win != null) beginGame(b.S);
      turn(b);
    }
    draw(b);
  }
  nearby = eye.walk && !talk.isOpen() && !document.body.matches('.playing,.riding')
    ? pool.find(b=>b.S && hypot(b.S.pose.x-eye.x,b.S.pose.z-eye.z)<WATCH_REACH) : null;
  if (watching && (watching.b.S!==watching.S || !eye.walk || !on || watching.b.rain!==rain ||
      hypot(watching.S.pose.x-eye.x,watching.S.pose.z-eye.z)>10 || document.body.matches('.playing,.riding'))) unwatch();
  watchBtn.hidden = !!(P || watching || !nearby);
  if (!P) {
    if(watching) paint(watching.b);
    return;
  }
  P.t += dt;
  const { x,z,a } = P.b.S.pose;
  stage.play('sugo',x,standY(x,z)+.2,z,panel);
  player.act({ clip:'sit', t:1.1, yaw:a, fix:true });
  const k = min(1, dt * 4);
  eye.up += (1.02 - eye.up) * k;
  eye.pitch += ((innerWidth < 600 ? -0.62 : -0.5) - eye.pitch) * k;
  if (P.phase === 'wait' && P.t > 1.1) npc();
  else if (P.phase === 'npc' && P.t > AT(P.b.mv.length) + 0.4) P.b.S.G.win != null ? (P.phase = 'over') : ((P.note = ''), mine());
  paint(P.b);
}
export const info = () => ({ watching: watching?.S.i ?? null, near: pool.filter((b) => b.S).map((b) => [b.S.i, b.S.x, b.S.z, b.S.G.moves, b.list.length]), P: P && { phase: P.phase, dice: P.dice, left: P.left, sel: P.sel, win: P.b.S.G.win, off: [0, 1].map((c) => R.count(P.b.S.G, c, 24)) } });
// 確かめ用：いま打てる手を1つ打つ
export const _step = () => {
  if (!P) return null;
  if (P.phase === 'roll' || P.phase === 'over') roll();
  else if (P.phase === 'move') {
    const L = [...options().values()].flat();
    move(L[Math.floor(Math.random() * L.length)]);
  }
  return P.phase;
};
