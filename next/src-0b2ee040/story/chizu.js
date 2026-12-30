import { saves } from '../core/save.js';
import { VIEWS } from '../core/ledger.js';
import { min, max, abs, hypot, floor, round, clamp } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as controls from '../player/controls.js';
import * as omakase from '../player/omakase.js';
import * as yubi from '../player/yubi.js';
import { wallAt } from '../world/solid.js';
import { openAt } from '../world/water.js';
import * as tiles from '../world/tiles.js';
import * as talk from './talk.js';
import * as kikigaki from './kikigaki.js';
import * as questlist from './questlist.js';
import { en, tr } from '../core/eigo.js';
import * as sugata from '../player/sugata.js';
import { kind } from '../core/yobina.js';
import * as kyou from './kyou.js';
/* 都の地図：下絵（data/chizu.webp。tools/bake_chizu.py）の上に、歩いた道・通りの名前・名所・今日の催し・頼みごとの相手・いまの場所を描く。キーは M
   印や地図の好きな所を押すと、行き方を選べる：歩いて行く（player/omakase.js の道さがし）、急いで行く（鞠は飛び、鉄は浮いて走り、蜘蛛は跳び越える。player/yubi.js）、すぐ移る
   歩いた道は6mのマスで残す。歩いていない所は少し暗い。マスの大きさ・上限・暗さは、今の版の heianTrail… のまま。保存は heian2-ato
   開いている間は、都の時は止まる（main.js の frame が isOpen() を見る） */
const KEY = 'heian2-ato',
  CELL = 6,
  MAX = 40000,
  FOG = 94; // 歩いた所のまわり、明るくなる広さ
const START = ['rajomon', 'suzaku', 'suzakuRoad', 'suzakuGateApron', 'eastMarket', 'westMarket'];
const S = { research: false, on: 1, cells: [], ...JSON.parse(saves.getItem(KEY) || '{}') },
  cells = new Set(S.cells);
let M = null, // 下絵の置き場所
  img = null,
  fog = null,
  stale = true,
  places = {},
  eye = null,
  V = { x: 0, z: 1900, s: 0.1 }, // 真ん中と、1m が何画素か
  marks = [],
  pick = null, // 選んだ印
  foot = null, // さいごに歩いていた所
  today = [],
  saveAt = 0,
  last = null;
// ── 通りの名前 ── 位置は今の版の道の軸（平安京の大路の幅と町の大きさから決まる）
const XN = [['西京極大路', -2224.02], ['木辻大路', -1678.62], ['道祖大路', -1133.22], ['西大宮大路', -581.8], ['朱雀大路', 0], ['大宮大路', 581.8], ['西洞院大路', 1133.22], ['東洞院大路', 1678.62], ['東京極大路', 2224.02]],
  XW = [24.2, 24.2, 24.2, 36.4, 84.8, 36.4, 24.2, 24.2, 24.2],
  XS = '無差 山 菖蒲 恵止利 馬代 宇多 野寺 西堀川 西靫負 西櫛笥 皇嘉門大路 西坊城 坊城 壬生大路 櫛笥 猪隈 堀川 油 町 室町 烏丸 高倉 万里 富'.split(' '),
  Z2 = 715.76,
  ZT = (4525 - Z2) / 7,
  ZN = [['一条大路', -715], ['土御門大路', -427.4], ['近衛大路', -142.2], ['中御門大路', 143.1], ['大炊御門大路', 429.7], ...'二三四五六七八九'.split('').map((n, i) => [n + '条大路', Z2 + ZT * i])],
  ZW = [51.5, 24.2, 24.2, 24.2, 24.2, 24.2, 24.2, 36.4],
  ZS = '押 三条坊門 姉 六角 四条坊門 錦 綾 五条坊門 高辻 樋口 六条坊門 楊梅 左女牛 七条坊門 北 塩 八条坊門 梅 針 九条坊門 信濃'.split(' '),
  ko = (n) => (n.endsWith('大路') ? n : n + '小路');
const STREETS = [...XN.map(([n, x]) => ({ n, x, big: 1 })), ...ZN.map(([n, z]) => ({ n, z, big: 1 }))];
const between = (a, wa, b, wb, k) => {
  const d = (b - wb / 2 - a - wa / 2 - 36) / 4;
  return a + wa / 2 + k * d + (k - 1) * 12 + 6;
};
XS.forEach((n, i) => STREETS.push({ n: ko(n), x: between(XN[floor(i / 3)][1], XW[floor(i / 3)], XN[floor(i / 3) + 1][1], XW[floor(i / 3) + 1], (i % 3) + 1), south: n === '西櫛笥' || (i > 9 && i < 15) }));
ZS.forEach((n, i) => STREETS.push({ n: ko(n), z: between(Z2 + ZT * floor(i / 3), ZW[floor(i / 3)], Z2 + ZT * floor(i / 3 + 1), ZW[floor(i / 3) + 1], (i % 3) + 1) }));
'正親町 鷹司 勘解由 春日 冷泉'.split(' ').forEach((n, i) => STREETS.push({ n: ko(n), z: (ZN[i][1] + ZN[i + 1][1]) / 2 }));

// ── 画面 ──
const ui = document.createElement('div');
ui.innerHTML = `<style>
#mapBtn{position:fixed;top:calc(14px + env(safe-area-inset-top));right:calc(234px + env(safe-area-inset-right));background:var(--pane);padding:0 14px}
#chizu{position:fixed;inset:0;z-index:8;background:#cbbc94;touch-action:none;user-select:none;-webkit-user-select:none}
#chizu nav{max-width:calc(100% - 20px);display:flex;flex-wrap:wrap;justify-content:flex-end}#chizu canvas{position:absolute;inset:0;width:100%;height:100%;cursor:grab}
#chizu nav{position:absolute;top:calc(10px + env(safe-area-inset-top));right:calc(10px + env(safe-area-inset-right));background:rgba(30,18,14,.88)}
#chizuCard{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(14px + env(safe-area-inset-bottom));width:min(420px,calc(100% - 20px));max-height:44vh;overflow:auto;padding:14px 16px;background:rgba(30,18,14,.94);border-radius:10px}
#chizuCard h2{font-size:18px;color:#f0c49c;padding-right:44px}#chizuCard .x{position:absolute;top:6px;right:6px;width:40px;height:40px;padding:0;background:none;font-size:20px}#chizuCard p{font-size:15px;line-height:1.6;margin-top:4px}
#chizuCard div{display:flex;gap:8px;margin-top:12px}#chizuCard button{flex:1;background:rgba(255,255,255,.12)}#chizuCard .ways{flex-wrap:wrap}#chizuCard .ways button{flex:1 1 30%;padding:6px 8px;line-height:1.3;white-space:nowrap}#chizuCard small{display:block;font-size:12px;opacity:.8}#chizuCard button.main{background:var(--red)}
#maku{position:fixed;inset:0;background:#0d0906;opacity:0;transition:opacity .45s;z-index:9}
#chizu[hidden],#maku[hidden],#chizuCard[hidden]{display:none}
@media (max-width:520px){#mapBtn{top:calc(70px + env(safe-area-inset-top));right:calc(14px + env(safe-area-inset-right))}#chizu nav button{padding:0 11px}}
</style><button id="mapBtn" hidden>地図</button><section id="chizu" hidden role="dialog" aria-label="平安京の地図"><canvas></canvas><nav><button data-a="mode" aria-label="地図の見方">都を眺める</button><button data-a="ato">歩いた道</button><button data-a="out" aria-label="縮小">－</button><button data-a="in" aria-label="拡大">＋</button><button data-a="all">全体</button><button data-a="close">閉じる</button></nav><div id="chizuCard" hidden></div></section><div id="maku" hidden></div>`;
document.body.append(ui);
const $ = (q) => ui.querySelector(q),
  box = $('#chizu'),
  cv = $('canvas'),
  g = cv.getContext('2d'),
  card = $('#chizuCard'),
  maku = $('#maku');
export const isOpen = () => !box.hidden;
const sx = (x) => cv.clientWidth / 2 + (x - V.x) * V.s,
  sy = (z) => cv.clientHeight / 2 + (z - V.z) * V.s;
const fit = () => min((cv.clientWidth - 16) / 4700, (cv.clientHeight - 90) / 5500);
function bound() {
  V.s = clamp(V.s, min(cv.clientWidth / 5400, fit()) * 0.98, 2.4);
  V.x = clamp(V.x, -2700, 2700);
  V.z = clamp(V.z, -2100, 7500);
}
export function open(o) {
  if (!M || !box.hidden || !eye || document.body.matches('.playing') || talk.isOpen()) return;
  box.hidden = false;
  bus.emit('map.open');
  today = kyou.list(eye).filter((q) => q.open);
  pick = null;
  V = { x: 0, z: 1950, s: fit() };
  if (o) {
    V = { x: o.x, z: o.z, s: max(0.35, fit()) };
    today = [...today.filter((q) => q.key !== o.key), o];
    pick = { ...o, kind: 'kyou' };
  } else if (eye.walk && abs(eye.x) < 2700 && eye.z > -2100 && eye.z < 7500 && (eye.z < -760 || eye.z > 4700)) V.z = eye.z;
  bound();
  gather();
  show();
  draw();
}
export function close() {
  box.hidden = true;
  document.activeElement?.blur?.();
}
bus.on('chizu', (o) => open(o));
bus.on('iku', (to) => jump(to)); // すぐ移る（monban.js）
// 印を集める
function gather() {
  const seen = kikigaki.seen();
  marks = [];
  for (const o of today) {
    if (!S.research || o.key === pick?.key) marks.push({ ...o, kind: 'kyou' });
  }
  for (const q of questlist.lists().going) if (q.s?.x != null) marks.push({ kind: 'quest', name: q.s.name, x: q.s.x, z: q.s.z, t: `頼みごと「${questlist.title(q.id)}」`, look: [q.s.x, q.s.z] });
  const heard = kikigaki.hearsay();
  for (const [id, p] of Object.entries(places)) {
    if (/^(watch|fixed|overview)/.test(id)) continue;
    const kind = seen.has(id) ? 'got' : heard.has(id) ? 'heard' : 'yet';
    if (S.research && kind === 'yet' && !START.includes(id)) continue;
    marks.push({ kind, id, name: p.name, x: p.x, z: p.z, t: kind === 'got' ? p.about : kind === 'heard' ? '人から聞いた場所' : '', at: p.spawn, look: p.look });
  }
}
function show() {
  card.hidden = !pick;
  if (!pick) room();
  $('[data-a=ato]').setAttribute('aria-pressed', String(!!S.on));
  const mode = $('[data-a=mode]');
  mode.textContent = S.research ? '聞いた場所をたどる' : '都を眺める';
  mode.setAttribute('aria-pressed', String(S.research));
  mode.setAttribute('aria-label', S.research ? '都を眺める地図に切り替える' : '聞いた場所をたどる地図に切り替える');
  if (!pick) return;
  const el = (t, x, c) => Object.assign(document.createElement(t), { textContent: x, className: c || '' }),
    row = document.createElement('div'),
    from = eye.walk ? [eye.x, eye.z] : foot || [VIEWS.大路.x, VIEWS.大路.z], // 空や楼上から見ている時は、さっきまで歩いていた所から
    d = hypot(pick.x - from[0], pick.z - from[1]),
    to = { name: pick.name, spawn: pick.at || [pick.x, pick.z], look: pick.look || [pick.x, pick.z] };
  if (!eye.ride && !eye.room) {
    // 行き方は三つ：歩いて行く・急いで行く・すぐ移る。急ぐ時は、鞠の童は飛んで、鉄の童は浮いて走って、土蜘蛛は塀も家も跳び越えて行く（井内さん 2026-12-28）
    const who = kind(),
      P = omakase.paces(),
      far = d * 1.25, // 道のりは、まっすぐより長い
      time = (s) => (s < 90 ? `${max(5, round(s / 5) * 5)}秒` : `${round(s / 60)}分`),
      go = (gear, o) => () => (close(), set(from, { x: to.spawn[0], z: to.spawn[1] }, gear, o)),
      add = (t, sub, f, c = '') => {
        const b = el('button', t, c);
        b.append(el('small', sub));
        b.onclick = f;
        row.append(b);
      };
    row.className = 'ways';
    add('歩いて行く', time(far / P[0][1]), go(0, { road: to.name }), 'main');
    if (pick.key === 'niage' && pick.open) add('鞠の童で河岸へ飛ぶ', '着いたら河岸の人に話す', async () => {
      if (!sugata.mari()) await sugata.choose('mari');
      if (!sugata.mari()) return bus.emit('notice', { t: '鞠の童の準備ができたら、もう一度押してください。' });
      bus.emit('wharf.flight', { x: to.spawn[0], z: to.spawn[1] });
      go(3, { sky: true })();
    });
    add('急いで行く', time(who === 'mari' ? d / 22 + 4 : who === 'kumo' ? d / 24 + 3 : far / P[3][1]), go(3, who === 'mari' ? { sky: true } : who === 'kumo' ? { bound: true } : { road: to.name }));
  }
  const j = el('button', 'すぐ移る');
  j.onclick = () => jump(to);
  if (!eye.ride && !eye.room) row.append(j);
  const x = el('button', '×', 'x');
  x.setAttribute('aria-label', '札を閉じる');
  x.onclick = () => ((pick = null), show(), draw());
  card.replaceChildren(x, el('h2', pick.name), ...(pick.t ? [el('p', pick.t)] : []), row);
  room();
  const over = sy(pick.z) + 30 - cv.clientHeight; // 地図の下の端に隠れる時は、上へずらす
  if (over > 0) V.z += over / V.s;
}
// 札が出ている間は、地図を札の上までに縮める。札の下になって押せない所を作らない（井内さん 2026-12-28）
function room() {
  const all = V.s <= fit() * 1.02,
    was = cv.clientHeight,
    want = card.hidden ? '' : `${box.clientHeight - card.offsetHeight - 24}px`;
  if (cv.style.height === want) return;
  cv.style.height = want;
  if (all) V.s = fit(); // 全体を見ていた時は、縮めた中に全体を収める
  else V.z += (cv.clientHeight - was) / 2 / V.s; // 寄っている時は、見えている所を動かさない
  bound();
}
// 行き先を渡す。歩いていない眺めからは、先に地上へ降りる
async function set(from, p, gear, o) {
  if (!eye.walk) {
    bus.emit('utsuru', p);
    controls.go('大路');
    Object.assign(eye, { x: from[0], z: from[1], yaw: Math.atan2(from[0] - p.x, from[1] - p.z), pitch: -0.03 });
    last = null;
  }
  for (let i = 0; i < 40; i++) {
    yubi.to(p, gear, o);
    if (yubi.going() || omakase.on()) return;
    await wait(150);
  }
}
// ── すぐ移る ── 幕の間に場所を替え、町ができてから開ける
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const free = (x, z) => ![[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].some(([a, b]) => wallAt(x + a, z + b) || openAt(x + a, z + b));
async function jump(to) {
  if (!maku.hidden) return;
  maku.hidden = false;
  await wait(20);
  maku.style.opacity = 1;
  await wait(480);
  close();
  omakase.stop();
  bus.emit('utsuru', to);
  controls.go('大路');
  const face = (x, z) => Object.assign(eye, { x, z, yaw: Math.atan2(x - to.look[0], z - to.look[1]), pitch: -0.03 });
  face(...to.spawn);
  last = null;
  for (let i = 0; i < 60; i++) {
    await wait(100);
    if (i > 8 && !tiles.busy()) break;
  }
  // 建物や溝の中なら、いちばん近い空いた所へ
  out: for (let r = 0; r < 16; r += 0.8)
    for (let a = 0; a < 16; a++) {
      const x = to.spawn[0] + Math.cos((a * Math.PI) / 8) * r,
        z = to.spawn[1] + Math.sin((a * Math.PI) / 8) * r;
      if (!free(x, z)) continue;
      face(x, z);
      break out;
    }
  await wait(250);
  maku.style.opacity = 0;
  await wait(480);
  maku.hidden = true;
}

// ── 描く ──
function mist() {
  const k = 12; // 12m を1画素
  fog ??= Object.assign(document.createElement('canvas'), { width: 5400 / k, height: 9600 / k });
  const c = fog.getContext('2d');
  c.globalCompositeOperation = 'source-over';
  c.clearRect(0, 0, fog.width, fog.height);
  c.fillStyle = 'rgba(38,32,24,.36)';
  c.fillRect(0, 0, fog.width, fog.height);
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = '#fff';
  c.beginPath();
  for (const q of cells) {
    const [a, b] = q.split(',').map(Number),
      x = (a * CELL + 2700) / k,
      y = (b * CELL + 2100) / k;
    c.moveTo(x + FOG / k, y);
    c.arc(x, y, FOG / k, 0, 7);
  }
  c.fill();
  stale = false;
}
const COLOR = { kyou: '#d8891c', quest: '#2f6a8f', got: '#a83e1e', heard: '#58744a', yet: '#7a6a52' };
function text(t, x, y, size, color, bold, halo = 'rgba(250,244,228,.92)') {
  t = tr(t);
  g.font = `${bold ? 700 : 500} ${size}px "Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif`;
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.strokeStyle = halo;
  g.strokeText(t, x, y);
  g.fillStyle = color;
  g.fillText(t, x, y);
}
function draw() {
  if (box.hidden) return;
  const w = cv.clientWidth,
    h = cv.clientHeight,
    q = min(devicePixelRatio || 1, 2);
  if (cv.width !== round(w * q) || cv.height !== round(h * q)) (cv.width = round(w * q)), (cv.height = round(h * q));
  g.setTransform(q, 0, 0, q, 0, 0);
  g.fillStyle = '#cbbc94';
  g.fillRect(0, 0, w, h);
  const L = sx(M.x),
    T = sy(M.z),
    W = M.w * M.s * V.s,
    H = M.h * M.s * V.s;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, L, T, W, H);
  if (S.on) {
    if (stale) mist();
    g.drawImage(fog, L, T, W, H);
    g.fillStyle = 'rgba(200,68,47,.8)';
    const r = max(1.3, CELL * V.s * 0.45);
    g.beginPath();
    for (const c of cells) {
      const i = c.indexOf(','),
        x = sx(+c.slice(0, i) * CELL),
        y = sy(+c.slice(i + 1) * CELL);
      if (x < -5 || y < -5 || x > w + 5 || y > h + 5) continue;
      g.moveTo(x + r, y);
      g.arc(x, y, r, 0, 7);
    }
    g.fill();
  }
  const kept = [],
    hit = (a) => kept.some((b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]),
    keep = (x0, y0, x1, y1) => (hit([x0, y0, x1, y1]) ? false : kept.push([x0, y0, x1, y1]));
  const top = 62;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // 印（形だけ先に場所を取る）
  const R = V.s > 0.25 ? 7 : 5;
  const on = marks.filter((m) => ((m.sx = sx(m.x)), (m.sy = sy(m.z)), m.sx > -20 && m.sy > -20 && m.sx < w + 20 && m.sy < h + 20));
  kept.push([sx(eye.x) - 13, sy(eye.z) - 13, sx(eye.x) + 13, sy(eye.z) + 13]);
  for (const m of on) kept.push([m.sx - R, m.sy - R, m.sx + R, m.sy + R]);
  for (const m of [...on].reverse()) {
    g.beginPath();
    if (m.kind === 'kyou' || m.kind === 'quest') {
      const r = R + 3;
      g.moveTo(m.sx, m.sy - r), g.lineTo(m.sx + r, m.sy), g.lineTo(m.sx, m.sy + r), g.lineTo(m.sx - r, m.sy), g.closePath();
    } else g.arc(m.sx, m.sy, R - (m.kind === 'yet' ? 1.5 : 0), 0, 7);
    g.fillStyle = m.kind === 'yet' ? 'rgba(250,244,228,.9)' : COLOR[m.kind];
    g.strokeStyle = m.kind === 'yet' ? COLOR.yet : '#fff8e8';
    g.lineWidth = 1.6;
    g.fill();
    g.stroke();
  }
  if (pick) {
    g.beginPath();
    g.arc(sx(pick.x), sy(pick.z), R + 8, 0, 7);
    g.strokeStyle = '#a83e1e';
    g.lineWidth = 3;
    g.stroke();
  }
  // 名所の名前：入る所だけ。選んだ物・催し・頼みごと・見つけた所の順
  const order = { kyou: 1, quest: 1, got: 2, yet: 3 };
  for (const m of [...on].sort((a, b) => (order[a.kind] - order[b.kind]))) {
    const z = m.kind === 'yet' ? 12 : 13;
    g.font = `${z}px serif`;
    const tw = (en ? g.measureText(tr(m.name)).width : m.name.length * z) + 6;
    for (const [dx, dy] of [[0, -R - 11], [0, R + 12], [tw / 2 + R + 3, 0], [-tw / 2 - R - 3, 0]]) {
      const x = m.sx + dx,
        y = m.sy + dy;
      if (x - tw / 2 < 2 || x + tw / 2 > w - 2 || y < top || !keep(x - tw / 2, y - 9, x + tw / 2, y + 9)) continue;
      text(m.name, x, y, z, m.kind === 'yet' ? '#5a4a36' : m.kind === 'got' ? '#5c1f0e' : m.kind === 'quest' ? '#1c435c' : '#7a4606', m.kind !== 'yet');
      break;
    }
  }
  // 通りの名前：東西は両端の近く、南北は上の端の近くに置く
  for (const r of STREETS) {
    if (!r.big && V.s < 0.42) continue;
    const z = r.big ? 13 : 11,
      c = r.big ? '#4a3a28' : '#6b5a44';
    if (r.z != null) {
      const y = sy(r.z),
        tw = en ? tr(r.n).length * z * 0.52 : r.n.length * z;
      if (y < top || y > h - 12) continue;
      const x = clamp(sx(-2380), tw / 2 + 6, w - tw / 2 - 6);
      if (keep(x - tw / 2, y - 8, x + tw / 2, y + 8)) text(r.n, x, y, z, c, r.big);
    } else {
      const x = sx(r.x),
        th = en ? tr(r.n).length * z * 0.52 : r.n.length * (z + 1);
      if (x < 10 || x > w - 10) continue;
      const y = clamp(max(sy(r.south || (r.big && r.x === 0) ? 780 : -640) + (V.s > 0.2 ? th / 2 : 0), top + th / 2), top + th / 2, h - th / 2 - 6);
      if (!keep(x - 9, y - th / 2, x + 9, y + th / 2)) continue;
      if (en) {
        // 英語は、横に寝かせて道にそわせる
        g.save();
        g.translate(x, y);
        g.rotate(-Math.PI / 2);
        text(r.n, 0, 0, z, c, r.big);
        g.restore();
      } else [...r.n].forEach((ch, i) => text(ch, x, y - th / 2 + (i + 0.5) * (z + 1), z, c, r.big));
    }
  }
  // いまの場所
  const x = sx(eye.x),
    y = sy(eye.z);
  g.save();
  g.translate(x, y);
  g.rotate(-eye.yaw);
  g.beginPath();
  g.moveTo(0, -14), g.lineTo(9, 10), g.lineTo(0, 5), g.lineTo(-9, 10), g.closePath();
  g.fillStyle = '#1f1712';
  g.strokeStyle = '#fff8e8';
  g.lineWidth = 2.4;
  g.stroke();
  g.fill();
  g.restore();
}
// ── 指 ── 1本で動かす、2本で拡大。動かさずに離したら、印を選ぶ
const P = new Map();
let moved = 0;
function zoom(f, x, y) {
  const wx = V.x + (x - cv.clientWidth / 2) / V.s,
    wz = V.z + (y - cv.clientHeight / 2) / V.s;
  V.s *= f;
  bound();
  V.x = wx - (x - cv.clientWidth / 2) / V.s;
  V.z = wz - (y - cv.clientHeight / 2) / V.s;
  bound();
  draw();
}
cv.onpointerdown = (e) => {
  cv.setPointerCapture(e.pointerId);
  if (!P.size) moved = 0;
  P.set(e.pointerId, [e.clientX, e.clientY]);
};
cv.onpointermove = (e) => {
  const p = P.get(e.pointerId);
  if (!p) return;
  const n = [e.clientX, e.clientY],
    o = [...P.entries()].find(([k]) => k !== e.pointerId)?.[1];
  moved += hypot(n[0] - p[0], n[1] - p[1]);
  if (o) {
    const k = hypot(n[0] - o[0], n[1] - o[1]) / (hypot(p[0] - o[0], p[1] - o[1]) || 1);
    V.x -= (n[0] - p[0]) / 2 / V.s;
    V.z -= (n[1] - p[1]) / 2 / V.s;
    zoom(k, (n[0] + o[0]) / 2, (n[1] + o[1]) / 2);
  } else {
    V.x -= (n[0] - p[0]) / V.s;
    V.z -= (n[1] - p[1]) / V.s;
    bound();
    draw();
  }
  P.set(e.pointerId, n);
};
cv.onpointerup = cv.onpointercancel = (e) => {
  const one = P.size === 1;
  P.delete(e.pointerId);
  if (e.type !== 'pointerup' || !one || moved > 8) return;
  pick = marks.map((m) => [hypot(m.sx - e.clientX, m.sy - e.clientY), m]).filter((q) => q[0] < 26).sort((a, b) => a[0] - b[0])[0]?.[1] || null;
  if (!pick) anywhere(V.x + (e.clientX - cv.clientWidth / 2) / V.s, V.z + (e.clientY - cv.clientHeight / 2) / V.s);
  show();
  draw();
};
// 印の無い所を押した時：そこから近い道の上を、行き先にする。呼び名は、近くの名所のあたり
async function anywhere(x, z) {
  const p = await omakase.stand(x, z);
  if (!p || pick || !isOpen()) return;
  const n = marks.filter((m) => m.kind !== 'quest').map((m) => [hypot(m.x - p[0], m.z - p[1]), m.name]).sort((a, b) => a[0] - b[0])[0];
  pick = { kind: 'free', name: n && n[0] < 420 ? `${n[1]}のあたり` : '指した所', x: p[0], z: p[1], look: [p[0], p[1] - 40] };
  show();
  draw();
}
cv.onwheel = (e) => (e.preventDefault(), zoom(Math.exp(-e.deltaY * 0.0014), e.clientX, e.clientY));
ui.querySelectorAll('[data-a]').forEach((b) => {
  b.onclick = () => {
    const a = b.dataset.a;
    if (a === 'close') return close();
    if (a === 'mode') {
      S.research = !S.research;
      pick = null;
      save(); gather(); show(); draw();
      return;
    }
    if (a === 'ato') (S.on = S.on ? 0 : 1), save(), show();
    if (a === 'all') (V = { x: 0, z: 1950, s: fit() }), bound();
    if (a === 'in' && V.s < fit() * 1.05 && eye.walk) (V.x = eye.x), (V.z = eye.z); // 全体から寄る時は、いまの場所へ
    if (a === 'in' || a === 'out') return zoom(a === 'in' ? 1.5 : 1 / 1.5, cv.clientWidth / 2, cv.clientHeight / 2);
    draw();
  };
});
$('#mapBtn').onclick = () => open();
addEventListener('resize', () => (bound(), draw()));
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (isOpen() && (e.code === 'Escape' || e.code === 'KeyM')) return e.stopImmediatePropagation(), close();
  if (e.code === 'KeyM') open();
});

// ── 歩いた道 ──
const save = () => saves.setItem(KEY, JSON.stringify({ research: S.research, on: S.on, cells: [...cells] }));
export function tick(now, e) {
  eye = e;
  if (!e.walk || e.ride || e.room) return (last = null);
  foot = [e.x, e.z];
  if (last) {
    const d = hypot(e.x - last[0], e.z - last[1]);
    if (d < 0.5) return;
    if (d < 60)
      for (let i = 0, n = max(1, Math.ceil(d / (CELL / 2))); i <= n; i++) {
        const k = round((last[0] + ((e.x - last[0]) * i) / n) / CELL) + ',' + round((last[1] + ((e.z - last[1]) * i) / n) / CELL);
        if (cells.size < MAX && !cells.has(k)) cells.add(k), (stale = true), (saveAt ||= now + 4000);
      }
  }
  last = [e.x, e.z];
  if (saveAt && now > saveAt) (saveAt = 0), save();
}
export async function load(p, player) {
  eye = player;
  places = p;
  const [m, i] = await Promise.all([
    fetch('data/chizu.json').then((r) => r.json()),
    new Promise((ok, ng) => {
      const q = new Image();
      q.onload = () => ok(q);
      q.onerror = ng;
      q.src = 'data/chizu.webp';
    }),
  ]);
  [M, img] = [m, i];
  $('#mapBtn').hidden = false;
}
export const info = () => ({ open: isOpen(), n: cells.size, marks: marks.map((m) => [m.kind, m.name, round(m.sx), round(m.sy)]), pick: pick?.name, V });
