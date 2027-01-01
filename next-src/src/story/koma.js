import * as player from '../player/sugata.js';
import { spins as motion } from '../people/play-poses.js';
import * as stage from '../player/play-camera.js';
import { saves } from '../core/save.js';
import { THREE, sin, cos, hypot, min, max, PI, clamp } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import { scene } from '../presentation/scatter.js';
import { standY } from '../people/body.js';
import { wallAt } from '../world/solid.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
import * as post from './post.js';
/* 独楽：庶民街区の小路・東市の北門の前・六角堂の前で、童が二人、独楽を回している。長回しと、輪の中でのぶつけ合い。
   押している間に力がためられ、金の帯で離すとよく回る。場所・時刻・回り方・ぶつかり方・台詞は、今の版の HEIAN_KOMA のまま（長さは m に直した）。雨の日は、東市の北門の下だけ */
const SITES = [[303, 2696.9], [727.2, 3161], [1646.2, 1401]],
  SHELTER = [727.2, 3170.6], // 雨の日は、東市の北門の下だけで回す
  X = { hours: [8, 17], near: 160, decay: 0.026, decayK: 0.018, period: 1.8, zone: [0.72, 0.9], minSpin: 0.24, kid: [0.58, 0.94], r: 0.22, h: 0.34, push: 4.8, friction: 0.9, arena: 4.4, hitR: 0.48, gap: 0.3, loss: 0.18 };
const SAY = {
  long: ['長く回したほうが勝ちだ。合図で一緒に放そう', '両手でひねって、よいところで放すんだ'],
  battle: ['輪の中でぶつけ合いだ。向きをよく狙え', '強く回して相手を輪から出したら勝ちだ'],
  good: ['おお、勢いよく回った', 'よいところで放したな'],
  weak: ['あっ、手が早かった', '力が抜けたぞ'],
  hit: ['当たった！', 'どっちが残る'],
  out: ['輪から出た！', '外へはじいたぞ'],
  win: ['負けた〜。もう一番！', '鉄の童の独楽、強いな'],
  lose: ['われの勝ち！', 'あはは、倒れた'],
};
const pick = (a) => a[Math.floor(Math.random() * a.length)],
  KEY = 'heian2-koma';
let S = { best: 0, win: 0, ...JSON.parse(saves.getItem(KEY) || '{}') },
  site = null,
  kids = null,
  mine = null,
  ring = null,
  arrow = null,
  G = null,
  eyeNow = null,
  T0 = 0;
const profile = [[0,0],[.3,.25],[1,.95],[1,1.35],[.72,1.75],[.26,1.95],[.26,2.4],[0,2.4]];
function top(c) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(r * X.r, (y * X.h) / 2.4)),
    g = new THREE.Group(),
    spin = new THREE.Group(),
    body = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), new THREE.MeshLambertMaterial({ color: 12884578 })),
    band = new THREE.Mesh(new THREE.CylinderGeometry(X.r * 1.01, X.r * 1.01, X.h * 0.12, 24, 1, true), new THREE.MeshLambertMaterial({ color: c })),
    mark = new THREE.Mesh(new THREE.BoxGeometry(X.r * 1.5, 0.006, 0.03), new THREE.MeshLambertMaterial({ color: c })); // 回っているのが分かる筋
  band.position.y = X.h * 0.48;
  mark.position.y = X.h * 0.735;
  body.castShadow = true;
  spin.add(body, band, mark);
  g.add(spin);
  scene.add(g);
  return { g, spin, s: 0.6, ang: 0, fall: 0, x: 0, z: 0, vx: 0, vz: 0, home: [0, 0] };
}
function build() {
  const colors = [11879211, 3104122];
  kids = [0, 1].map((j) => {
    const k = { j, sx: j ? 1 : -1, top: top(colors[j]), launch: -9 };
    k.p = post.make({ type: '童', name: '童', robe: [10127970, 7305818][j], open: () => ask(k) });
    return k;
  });
  mine = top(14201402);
  mine.g.visible = false;
  ring = new THREE.Mesh(new THREE.RingGeometry(X.arena - 0.08, X.arena, 72).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0x5a4028, transparent: true, opacity: 0.62, depthWrite: false }));
  arrow = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([[-0.03, 0], [0.03, 0], [0.03, 1.2], [0.1, 1.2], [0, 1.45], [-0.1, 1.2], [-0.03, 1.2]].map((p) => new THREE.Vector2(...p)))).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0xf2c55a, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
  arrow.visible = false;
  scene.add(ring, arrow);
}
function settle(s) {
  site = s;
  const [x, z] = s;
  ring.position.set(x, standY(x, z) + 0.03, z);
  for (const k of kids) {
    post.put(k.p, x + k.sx * 1.6, z, Math.atan2(-k.sx, 0));
    k.launch = -9;
    Object.assign(k.top, { x: x + k.sx * 0.7, z: z + 0.3, home: [x + k.sx * 0.7, z + 0.3], vx: 0, vz: 0, fall: 0, s: 0.5 + Math.random() * 0.4 });
  }
}
function ask(k) {
  talk.begin(k.p, { id: 'koma', only: true, title: '童', start: 's', nodes: { s: { t: ['おお、鉄の童だ！　独楽、やるか？', 'われの独楽、よう回るだろう'], c: [['長回しで勝負', () => start(k, 'long')], ['ぶつけ合い', () => start(k, 'battle')], ['またな', '$end']] } } });
}

const ui = document.createElement('div');
ui.innerHTML = `<style>
#komaBox{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(14px + env(safe-area-inset-bottom));width:min(420px,calc(100% - 20px));padding:12px 14px;background:rgba(30,18,14,.88);border-radius:10px;z-index:5;display:grid;gap:10px}
#komaBox p{margin:0;display:flex;justify-content:space-between;font-size:18px;min-height:26px}#komaBox p b{color:#f2e4b4}
#komaBox .bar{position:relative;height:16px;border-radius:8px;background:rgba(255,255,255,.16);overflow:hidden}#komaBox .bar i{position:absolute;top:0;bottom:0;background:rgba(242,197,90,.65)}#komaBox .bar span{position:absolute;top:0;bottom:0;width:6px;margin-left:-3px;background:#fff;border-radius:3px}
#komaBox .keys{display:flex;gap:8px}#komaBox .keys button{flex:1;min-height:56px;font-size:17px;white-space:nowrap;touch-action:none;user-select:none;-webkit-user-select:none}#komaBox .keys .hit{flex:2.6;font-size:21px;background:#2f6a8f}
#komaBox canvas{width:100%;max-height:132px;display:block;border-radius:5px}
#komaBox[hidden],#komaBox button[hidden]{display:none}
</style><section id="komaBox" hidden aria-label="独楽"><p><b></b><span aria-live="polite"></span></p><canvas width="500" height="158" role="img" aria-label="鉄の童と相手の独楽の回り方"></canvas><div class="bar"><i></i><span></span></div><div class="keys"><button aria-label="左へ向ける">◀</button><button class="hit">ひねる</button><button aria-label="右へ向ける">▶</button><button>やめる</button></div></section>`;
document.body.append(ui);
const box = ui.querySelector('#komaBox'),
  head = ui.querySelector('b'),
  cue = ui.querySelector('p span'),
  bar = ui.querySelector('.bar'),
  dot = ui.querySelector('.bar span'),
  closeup = ui.querySelector('canvas').getContext('2d'),
  [lBtn, hit, rBtn, out] = ui.querySelectorAll('button');
bar.firstChild.style.cssText = `left:${X.zone[0] * 100}%;width:${(X.zone[1] - X.zone[0]) * 100}%`;
function start(k, mode) {
  if (!site || !eyeNow?.walk) return;
  const [x, z] = site;
  G = { k, mode, phase: 'ready', t: 0, turn: 0, hitAt: -9, cue: '', me: { t: 0, alive: true }, op: { t: 0, alive: true } };
  Object.assign(mine, { s: 0, ang: 0, fall: 0, x, z: z + 1.7, vx: 0, vz: 0 });
  Object.assign(k.top, { s: 0, fall: 0, x: k.top.home[0], z: k.top.home[1], vx: 0, vz: 0 });
  mine.g.visible = true;
  Object.assign(eyeNow, { x, z: z + 3.6, yaw: mode === 'battle' ? Math.atan2(x - k.top.x, z + 1.7 - k.top.z) + (Math.random() < 0.5 ? -1 : 1) * (0.25 + Math.random() * 0.2) : 0 });
  document.body.classList.add('playing');
  talk.pause(true);
  talk.bubble(k.p, pick(SAY[mode]));
  hit.textContent = 'ひねる';
  lBtn.hidden = rBtn.hidden = mode !== 'battle';
  box.hidden = false;
}
function leave() {
  G = null;
  if (site && eyeNow.walk) (eyeNow.x = site[0]), (eyeNow.z = site[1] + 2.1); // 童のそばへ戻る
  mine.g.visible = arrow.visible = false;
  box.hidden = true;
  eyeNow.pitch = 0;
  stage.end('koma');
  document.body.classList.remove('playing');
  talk.pause(false);
}
const charge = () => {
  const u = (G.t / X.period) % 2;
  return u <= 1 ? u : 2 - u;
};
function down() {
  if (G?.phase === 'done') return start(G.k, G.mode);
  if (G?.phase !== 'ready') return;
  G.phase = 'charge';
  G.pose = 0;
  G.t = 0;
  hit.textContent = '放す';
}
function release() {
  if (G?.phase !== 'charge' || G.pending) return;
  G.pending = true;
  G.launchPower = charge();
}
function spin() {
  const v = G.launchPower,
    q = clamp(1 - Math.abs(v - (X.zone[0] + X.zone[1]) / 2) / 0.58, 0, 1),
    O = G.k.top;
  Object.assign(G, { phase: 'spin', q, v, t: 0 });
  G.k.launch = T0;
  mine.s = X.minSpin + (1 - X.minSpin) * q;
  O.s = X.kid[0] + Math.random() * (X.kid[1] - X.kid[0]);
  if (G.mode === 'battle') {
    const sp = X.push * (0.55 + 0.45 * q),
      a = Math.atan2(mine.x - O.x, mine.z - O.z),
      ko = X.push * (0.12 + 0.08 * Math.random());
    mine.vx = -sin(eyeNow.yaw) * sp;
    mine.vz = -cos(eyeNow.yaw) * sp;
    O.vx = sin(a) * ko;
    O.vz = cos(a) * ko;
  }
  bus.emit('sfx', { k: 'koma.go' });
  talk.bubble(G.k.p, pick(q < 0.38 ? SAY.weak : SAY.good));
  hit.textContent = 'もう一度';
}
hit.onpointerdown = (e) => (e.preventDefault(), hit.setPointerCapture?.(e.pointerId), down());
hit.onpointerup = hit.onpointercancel = release;
out.onclick = () => G && leave();
for (const [b, s] of [[lBtn, 1], [rBtn, -1]]) {
  b.onpointerdown = () => G && (G.turn = s);
  b.onpointerup = b.onpointerleave = b.onpointercancel = () => G && (G.turn = 0);
}
for (const [ev, on] of [['keydown', true], ['keyup', false]])
  addEventListener(ev, (e) => {
    if (!G) return;
    if (e.code === 'Space' || e.code === 'Enter') on ? e.repeat || down() : release();
    else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') G.turn = on ? (e.code === 'ArrowLeft' ? 1 : -1) : 0;
    else if (on && e.code === 'Escape') leave();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }, true);

function slide(m, dt) {
  const v = hypot(m.vx, m.vz);
  if (v < 0.001 || m.fall) return (m.vx = m.vz = 0);
  const k = max(0, v - X.friction * dt) / v;
  m.vx *= k;
  m.vz *= k;
  if (wallAt(m.x + m.vx * dt, m.z + m.vz * dt) && !wallAt(m.x, m.z)) {
    if (v > 0.4) (m.s = max(0, m.s - 0.1)), bus.emit('sfx', { k: 'koma.hit', x: m.x, z: m.z, v: 0.6 });
    m.vx *= -0.4;
    m.vz *= -0.4;
  } else (m.x += m.vx * dt), (m.z += m.vz * dt);
}
function clash(M, O) {
  const d = hypot(M.x - O.x, M.z - O.z);
  if (d < X.hitR && G.t - G.hitAt > X.gap) {
    G.hitAt = G.t;
    G.flash = T0;
    const dx = (M.x - O.x) / (d || 1),
      dz = (M.z - O.z) / (d || 1),
      a = M.s,
      b = O.s,
      imp = X.loss + 0.08 * min(1, hypot(M.vx - O.vx, M.vz - O.vz) / X.push),
      kick = 1.8 + 2.8 * Math.abs(a - b);
    M.s = max(0, a - imp * (0.65 + b));
    O.s = max(0, b - imp * (0.65 + a));
    const [w, l, s] = a >= b ? [M, O, -1] : [O, M, 1];
    l.vx += dx * kick * s;
    l.vz += dz * kick * s;
    w.vx -= dx * 0.5 * s;
    w.vz -= dz * 0.5 * s;
    bus.emit('sfx', { k: 'koma.hit', x: M.x, z: M.z });
    talk.bubble(G.k.p, pick(SAY.hit));
  }
  for (const [t, side] of [[M, 'me'], [O, 'op']])
    if (t.s > 0 && hypot(t.x - site[0], t.z - site[1]) > X.arena) {
      t.s = 0;
      G[side].out = true;
    }
}
function draw(t, dt) {
  const s = max(0, t.s),
    pre = T0 * (2 + 6 * s),
    wob = max(0, 0.34 - s) * 1.4;
  if (t.fall) {
    t.fall = min(1, t.fall + dt * 2.5);
    t.g.rotation.set(1.25 * t.fall, 0, 0);
  } else {
    t.ang += dt * (6 + 44 * s);
    t.g.rotation.set(cos(pre) * wob, 0, sin(pre) * wob);
  }
  t.spin.rotation.y = t.ang;
  t.g.position.set(t.x, standY(t.x, t.z) + X.r * 0.5 * t.fall, t.z);
}
const wane = (t, dt) => {
  t.s -= (X.decay + X.decayK * t.s) * dt;
  if (t.s <= 0 && !t.fall) (t.s = 0), (t.fall = 0.01);
};
// 左が自分、右が相手。3Dの独楽と同じ速度と傾きを読む。
function drawCloseup() {
  const g=closeup, y=111;
  g.fillStyle='#eaddc0';g.fillRect(0,0,500,158);
  g.fillStyle='#c8b68b';g.fillRect(0,y,500,47);
  const tops=[[mine,132,'鉄の童','#ad8729'],[G.k.top,368,'相手','#a24431']];
  for (const [top,x,name,color] of tops) {
    const strength=clamp(top.s,0,1), fall=clamp(top.fall,0,1),
      tilt=fall*(x<250?-1:1)*1.5 + (fall?0:sin(T0*5)*max(0,.27-strength));
    g.save();
    g.translate(x,y);g.rotate(tilt);
    g.beginPath();
    g.moveTo(0,0);
    for (const [r,h] of profile) g.lineTo(r*44,-h*32);
    for (let i=profile.length-1;i>=0;i--) g.lineTo(-profile[i][0]*44,-profile[i][1]*32);
    g.closePath();g.clip();
    g.fillStyle='#af7e48';g.fillRect(-46,-80,92,81);
    g.fillStyle='#e4ba77';
    for(let j=0;j<8;j++) {
      const a=j*PI/4+top.ang*.55;
      if(cos(a)>0)g.fillRect(sin(a)*44-2,-80,4+3*strength,81);
    }
    g.fillStyle=color;g.fillRect(-46,-45,92,10);
    g.restore();
    g.fillStyle='#624b30';g.fillRect(x-48,119,96,4);
    g.fillStyle=color;g.fillRect(x-48,119,96*strength,4);
    g.font='17px sans-serif';g.textAlign='center';
    g.fillStyle='#392d1e';g.fillText(name,x,146);
  }
  if(T0-(G.flash??-9)<.35) {
    g.font='bold 19px sans-serif';g.fillStyle='#973f24';g.fillText('当たり',250,67);
  }
}
export function tick(dt, eye) {
  eyeNow = eye;
  dt = min(dt, 0.1);
  T0 += dt;
  const h = clock.now().hour,
    s = !eye.room && !eye.fly && h >= X.hours[0] && h < X.hours[1] ? (clock.on('rain') === true ? [SHELTER] : SITES).find(([x, z]) => hypot(x - eye.x, z - eye.z) < X.near) : null;
  if (G && (s !== site || !eye.walk || hypot(eye.x - mine.x, eye.z - mine.z) > 11)) leave();
  if (!s) {
    if (site) {
      site = null;
      ring.visible = false;
      for (const k of kids) post.show(k.p, false), (k.top.g.visible = false);
    }
    return;
  }
  if (!kids) build();
  if (s !== site) settle(s);
  ring.visible = true;
  for (const k of kids) {
    post.show(k.p, true);
    k.top.g.visible = true;
    const pose = k.p.m?.geometry.attributes.iW2;
    if (pose) {
      const since = T0 - k.launch;
      const turn = G?.k === k && (G.phase === 'ready' || G.phase === 'charge') ? 1 : 1 - clamp(since / .7, 0, 1);
      pose.setXY(0, 10, turn);
      pose.needsUpdate = true;
    }
    if (G?.k === k) continue;
    if (k.top.fall >= 1) {
      k.launch = T0;
      Object.assign(k.top, { fall: 0, s: X.kid[0] + Math.random() * (X.kid[1] - X.kid[0]) });
    }
    wane(k.top, dt);
    draw(k.top, dt);
  }
  if (!G) return;
  G.t += dt;
  const O = G.k.top,
    k = min(1, dt * 4);
  eye.pitch += (-0.55 - eye.pitch) * k;
  if (G.mode === 'battle' && G.phase === 'charge' && !G.pending) eye.yaw += G.turn * dt * 0.9;
  const idle = G.phase === 'ready' || G.phase === 'charge';
  if (idle) {
    // 自分の独楽の真後ろに立つ。向きを変えると、独楽のまわりを回る
    eye.x = mine.x + sin(eye.yaw) * 1.9;
    eye.z = mine.z + cos(eye.yaw) * 1.9;
    for (const t of [mine, O]) {
      t.g.rotation.set(0, 0, 0);
      t.g.position.set(t.x, standY(t.x, t.z), t.z);
    }
  } else {
    if (G.mode === 'battle') slide(mine, dt), slide(O, dt), clash(mine, O);
    for (const [t, p] of [[mine, G.me], [O, G.op]]) {
      if (p.alive) {
        wane(t, dt);
        p.t = G.t;
        if (t.s <= 0) p.alive = false;
      }
      draw(t, dt);
    }
    if (G.phase === 'spin' && !(G.me.alive && G.op.alive)) {
      G.phase = 'done';
      G.win = G.me.alive || (!G.op.alive && G.me.t >= G.op.t && !G.me.out);
      S.best = max(S.best, G.me.t);
      bus.emit('note', { t: `童と独楽の${G.mode === 'battle' ? 'ぶつけ合い' : '長回し'}をして、${G.win ? '勝った' : '負けた'}。` });
      talk.bubble(G.k.p, pick(G.me.out || G.op.out ? SAY.out : G.win ? SAY.win : SAY.lose));
      if (G.win && !S.win++) quest.give('栗', 2); // 初めて勝った礼（今の版と同じ）
      saves.setItem(KEY, JSON.stringify(S));
      if (G.win) bus.emit('sfx', { k: 'oh', v: 0.7 });
    }
  }
  const yaw = eye.yaw + PI;
  stage.play('koma',mine.x,standY(mine.x,mine.z)+.18,mine.z,box);
  if (G.pose != null) {
    const limit = G.phase === 'charge' && !G.pending ? motion.hold : motion.end;
    G.pose = min(limit, G.pose+dt);
    if (G.pending && G.pose >= motion.release) { G.pending = false; spin(); }
    player.act({ clip:'koma', t:G.pose, yaw, fix:true });
  } else player.act({ clip:'idle', t:0, yaw, fix:true });
  arrow.visible = idle && G.mode === 'battle';
  if (arrow.visible) {
    arrow.position.set(mine.x - sin(eye.yaw) * 0.3, standY(mine.x, mine.z) + 0.05, mine.z - cos(eye.yaw) * 0.3);
    arrow.rotation.y = eye.yaw;
  }
  drawCloseup();
  head.textContent = G.mode === 'battle' ? 'ぶつけ合い' : idle ? (S.best ? `最高 ${S.best.toFixed(1)}秒` : '長回し') : `${G.me.t.toFixed(1)}秒`;
  cue.textContent = G.phase === 'done' ? (G.win ? '勝ち' : '負け') + (G.me.out || G.op.out ? '（輪の外）' : '') : G.phase === 'spin' && G.t < 1.6 ? (G.q > 0.72 ? 'よい！' : G.q < 0.38 ? '弱い' : '') : '';
  bar.style.visibility = G.phase === 'charge' ? '' : 'hidden';
  if (G.phase === 'charge') dot.style.left = charge() * 100 + '%';
  hit.disabled = G.phase === 'spin';
}
export { SITES, SHELTER };
export const HOURS = X.hours;
export const info = () => ({ site, G: G && { mode: G.mode, phase: G.phase, t: G.t, q: G.q, win: G.win, me: { ...G.me, s: mine.s }, op: { ...G.op, s: G.k.top.s } }, S, charge: G?.phase === 'charge' ? charge() : null });
export { down, release, start, kids as _kids };
