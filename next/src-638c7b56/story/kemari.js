import { THREE, sin, cos, hypot, min, max, floor, clamp, lerp, col, PI, abs } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import { scene } from '../presentation/scatter.js';
import { bodies, nearShape, variants, standY } from '../people/body.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
import { mari } from '../player/sugata.js';
/* 蹴鞠：西朝集堂の東で、昼の間、官人6人が鞠を回している。輪に入ると、こちらへ来た鞠を、落ちてくる時に合わせて蹴り返す。
   場所・時刻・回し方・間合い・台詞は、今の版の蹴鞠（HEIAN_KEMARI・heianKemariRingStep）のまま。長さは m に直した
   見物の官人（頼みごと「鞠の会」の入口）は town.js の MORE */
const CX = -39,
  CZ = 526,
  R = [5, 4.2], // 6人の輪
  SLOT = [6, 5], // こちらが入る所
  HOURS = [9, 16.5],
  DRAW = 160,
  NEAR = 12;
// early＝蹴れる始まり（鞠の道のりの割合）、grace＝遅れてよい秒、sweet＝「よい」になる秒
const X = { early: 0.82, grace: 0.55, sweet: 0.16, toMe: 0.4, toMeDur: 1.7, drop: 2.4, hitAt: 0.2, leave: 3.4 };
const TALK = {
  join: ['おう、入れ入れ。落とすでないぞ', '鉄の童も蹴るか。よし、輪に入れ'],
  good: ['見事！', 'よう蹴った', 'ありゃ、上手いのう', 'なかなかうまいではないか'],
  drop: ['あっ', '惜しい', '鉄の足でも落とすか'],
  early: '早い早い。落ちてくるのを待て',
  late: '鞠が落ちてきたところで蹴るのだ',
  leave: ['またおいで', '楽しかったぞ'],
  count: { 10: '十まで続いたぞ', 20: '二十！　今日は調子がよい', 30: '三十！　これは珍しい' },
};
const ROBE = [0x8f2f2a, 0x24405f, 7692359, 5860176, 7753839, 9071935],
  N = ROBE.length,
  ME = N; // K.h・K.to の「自分」
const rnd = Math.random,
  pick = (a) => a[floor(rnd() * a.length)];

const ui = document.createElement('div');
ui.innerHTML = `<style>
#kemariBtn{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(248px + env(safe-area-inset-bottom));min-height:48px;padding:0 22px;background:#2f6a8f;border-radius:24px;font-size:18px;box-shadow:0 2px 12px rgba(0,0,0,.35)}
#kemariBox{position:fixed;left:50%;transform:translateX(-50%);top:calc(76px + env(safe-area-inset-top));width:min(360px,calc(100% - 24px));padding:10px 16px 14px;background:rgba(30,18,14,.88);border-radius:8px;z-index:5;pointer-events:none}
#kemariBox.now{outline:3px solid #ffd27a}#kemariBox div{display:flex;justify-content:space-between;align-items:baseline;min-height:34px;font-size:18px}
#kemariBox b{font-size:24px;color:#f2e4b4}#kemariBox p{position:relative;height:12px;margin:6px 0 0;border-radius:4px;background:rgba(255,255,255,.16)}
#kemariBox p *{position:absolute;top:0;bottom:0}#kemariBox i{background:rgba(110,190,120,.35)}#kemariBox u{background:#6ebe78}#kemariBox s{width:16px;height:16px;top:-2px!important;margin-left:-8px;border-radius:50%;background:#fff}
#kemariKeys{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(14px + env(safe-area-inset-bottom));width:min(420px,calc(100% - 24px));display:flex;gap:8px;z-index:5}
#kemariKeys button{flex:1;min-height:60px;font-size:18px;background:rgba(30,18,14,.88)}#kemariKeys button:first-child{flex:2.4;font-size:22px;background:#2f6a8f;touch-action:none}
#kemariBox[hidden],#kemariKeys[hidden]{display:none}
@media (max-width:600px){#kemariBtn{left:calc(50% - 65px);padding:0 16px;font-size:16px;white-space:nowrap}}
</style><button id="kemariBtn" hidden>輪に入って蹴る</button><section id="kemariBox" hidden aria-label="蹴鞠"><div><b aria-live="polite"></b><span></span></div><p><i></i><u></u><s></s></p></section><div id="kemariKeys" hidden><button>蹴る</button><button>輪を出る</button></div>`;
document.body.append(ui);
const $ = (q) => ui.querySelector(q),
  btn = $('#kemariBtn'),
  box = $('#kemariBox'),
  keys = $('#kemariKeys'),
  count = $('#kemariBox b'),
  cue = $('#kemariBox span'),
  meter = $('#kemariBox p'),
  [zone, sweet, dot] = meter.children,
  [kickBtn, outBtn] = keys.children;

let P = null, // 6人
  ball = null,
  foot = null,
  K = null, // 鞠の動き { kind: self|pass|drop, h＝蹴る人, to＝受ける人, t0, dur, hi＝上がる高さ, … }
  t = 0,
  J = null, // 輪に入っている間だけ { on: walk|in, x, z, rally, best, mine }
  eyeNow = null,
  footAt = -9;
const place = (i) => (i === ME ? J : P[i]);
// 蹴る足の先。自分は、足もとが画面に入るように少し前で受ける
const footOf = (p, me) => {
  const dx = CX - p.x,
    dz = CZ - p.z,
    l = hypot(dx, dz) || 1,
    k = (me ? 1.1 : 0.6) / l;
  return { x: p.x + dx * k, z: p.z + dz * k };
};
function build() {
  P = ROBE.map((c, i) => {
    const m = bodies(nearShape('官', i % variants('官')), 1),
      k = col(c),
      a = (i * PI) / 3;
    m.geometry.attributes.iW.set([0, 1, 0, 0]);
    m.geometry.attributes.iC.set([k.r, k.g, k.b, 4]); // 4＝片足で蹴る人（materials.js）。iW.w が足の角度
    const p = { m, x: CX + cos(a) * R[0], z: CZ + sin(a) * R[1], v: new THREE.Vector3() };
    p.say = { pos: () => p.v, hidden: () => !m.visible };
    return p;
  });
  ball = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), new THREE.MeshLambertMaterial({ color: 14207397 }));
  ball.castShadow = true;
  foot = new THREE.Group();
  const iron = new THREE.MeshLambertMaterial({ color: 0x8b9298 });
  foot.add(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.5, 12).translate(0, 0.27, -0.1), iron), new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.32), iron));
  scene.add(ball, foot);
}
const sfx = (k, p, v) => bus.emit('sfx', { k, x: p.x, z: p.z, v });
const say = (i, text) => talk.bubble(P[i].say, text);

// ── 鞠を回す ──
function step() {
  const inR = J?.on === 'in';
  if (K && !inR && (K.h === ME || K.to === ME)) K = null;
  K ||= { h: 0, to: 0, kind: 'self', t0: t, dur: 0.9, n: 1, k: 2, prev: -1, hi: 2 };
  for (let guard = 0; guard < 30; guard++) {
    if (K.kind === 'pass' && K.to === ME) {
      if (t <= K.t0 + K.dur + X.grace) break;
      const f = footOf(J, true),
        a = rnd() * PI * 2;
      J.rally = 0;
      sfx('kemari.drop', f);
      say(floor(rnd() * N), J.early === K.t0 ? TALK.early : rnd() < 0.5 ? TALK.late : pick(TALK.drop));
      Object.assign(K, { kind: 'drop', h: ME, t0: t, dur: X.drop, from: f, rest: { x: f.x + cos(a) * 0.9, z: f.z + sin(a) * 0.9 } });
      break;
    }
    if (t <= K.t0 + K.dur) break;
    const t0 = K.t0 + K.dur;
    if (t - t0 < 0.3) sfx('kemari.kick', ball.position);
    if (K.kind === 'drop') {
      // いちばん近い人が拾って、また始める
      const d = P.map((p) => hypot(p.x - K.rest.x, p.z - K.rest.z)),
        j = d.indexOf(min(...d));
      Object.assign(K, { h: j, to: j, kind: 'self', t0, dur: 0.9, n: 1, k: 1 + floor(rnd() * 2), prev: -1, hi: 1.8, from: null });
      continue;
    }
    if (K.kind === 'pass') Object.assign(K, { prev: K.h, h: K.to, n: 0, k: 1 + floor(rnd() * 3) });
    K.n++;
    if (inR) best(++J.rally);
    if (K.n <= K.k) Object.assign(K, { kind: 'self', to: K.h, t0, dur: 0.8 + rnd() * 0.25, hi: 1.6 + rnd(), from: null });
    else {
      let j = K.h;
      if (inR && K.prev !== ME && rnd() < X.toMe) j = ME;
      else while (j === K.h || j === K.prev) j = floor(rnd() * N);
      Object.assign(K, { kind: 'pass', to: j, t0, dur: (j === ME ? X.toMeDur : 1.5) + rnd() * 0.4, hi: 3 + rnd() * 1.5, from: null });
    }
  }
}
function draw(cam) {
  const ph = clamp((t - K.t0) / K.dur, 0, 1),
    b = ball.position;
  if (K.kind === 'drop') {
    const u = t - K.t0,
      m = min(1, u / 1.2),
      o = min(1, u / 1.1),
      x = lerp(K.from.x, K.rest.x, m),
      z = lerp(K.from.z, K.rest.z, m);
    b.set(x, standY(x, z) + 0.18 + abs(sin(o * PI * 2)) * 0.3 * (1 - o), z);
  } else {
    const a = K.from || footOf(place(K.h), K.h === ME),
      c = footOf(place(K.to), K.to === ME),
      x = lerp(a.x, c.x, ph),
      z = lerp(a.z, c.z, ph),
      late = K.kind === 'pass' && K.to === ME ? max(0, t - K.t0 - K.dur) : 0;
    b.set(x, standY(x, z) + 0.4 + sin(PI * ph) * K.hi - min(0.22, late), z);
  }
  P.forEach((p, i) => {
    const self = K.kind === 'self',
      up = i === K.h && K.kind !== 'drop' && ph < 0.35 ? sin((PI * ph) / 0.35) : 0,
      go = up * (self ? 0.4 : 0.8) + (!self && K.kind === 'pass' && i === K.to && ph > 0.6 ? sin((min(1, (ph - 0.6) / 0.4) * PI) / 2) * 0.5 : 0),
      dx = CX - p.x,
      dz = CZ - p.z,
      l = hypot(dx, dz),
      x = p.x + (dx / l) * go,
      z = p.z + (dz / l) * go;
    p.v.set(x, standY(x, z), z);
    p.m.setMatrixAt(0, M.compose(p.v, Q.setFromAxisAngle(UP, Math.atan2(b.x - x, b.z - z)), ONE));
    p.m.instanceMatrix.needsUpdate = true;
    p.m.computeBoundingSphere();
    p.m.geometry.attributes.iW.array[3] = up * (self ? 0.8 : 1.15);
    p.m.geometry.attributes.iW.needsUpdate = true;
  });
  // 自分の足（蹴る間だけ。鞠の童は橙の靴）
  foot.children[0].material.color.set(mari() ? 0xe35e31 : 0x8b9298);
  const f = (t - footAt) / 0.45;
  foot.visible = !!J && f >= 0 && f < 1;
  if (foot.visible) {
    const w = sin(PI * f),
      yaw = eyeNow.yaw + PI;
    foot.position.set(cam.position.x + sin(yaw) * (0.35 + 0.65 * w), standY(J.x, J.z) + 0.08 + 0.42 * w, cam.position.z + cos(yaw) * (0.35 + 0.65 * w));
    foot.rotation.set(-0.9 * w, yaw, 0, 'YXZ');
  }
}
const M = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  UP = new THREE.Vector3(0, 1, 0),
  ONE = new THREE.Vector3(1, 1, 1);

// ── 輪に入る・蹴る・出る ──
function best(n) {
  J.best = max(J.best, n);
  if (quest.get('kemari_kai') >= 1 && n > quest.get('km_best')) quest.set('km_best=' + n); // 若成に習い始めてからの数が、頼みごとの条件になる
  if (TALK.count[n]) say(K.to === ME ? floor(rnd() * N) : K.to, TALK.count[n]);
  if (n === 10 && !quest.get('km_nuno')) (quest.set('km_nuno=1'), quest.give('布')); // 初めて十続いた礼（今の版と同じ）
}
function join() {
  if (J || !eyeNow) return;
  const a0 = Math.atan2((eyeNow.z - CZ) / SLOT[1], (eyeNow.x - CX) / SLOT[0]),
    a = PI / 6 + Math.round((a0 - PI / 6) / (PI / 3)) * (PI / 3); // 人と人の間で、いちばん近い所
  J = { on: 'walk', x: CX + cos(a) * SLOT[0], z: CZ + sin(a) * SLOT[1], rally: 0, best: 0, mine: 0, fb: '', fbAt: -9 };
  document.body.classList.add('playing');
  talk.pause(true);
}
function leave() {
  if (J.on === 'in') say(floor(rnd() * N), pick(TALK.leave));
  if (J.best) bus.emit('deed', { k: 'kemari', top: J.best });
  if (J.best) bus.emit('note', { t: `蹴鞠の輪に入った。いちばん続いたのは${J.best}度。` });
  J = null;
  box.hidden = keys.hidden = true;
  foot.visible = false;
  document.body.classList.remove('playing');
  talk.pause(false);
}
function kick() {
  if (J?.on !== 'in') return;
  footAt = t;
  const end = K.t0 + K.dur,
    note = (s) => Object.assign(J, { fb: s, fbAt: t });
  if (K.kind !== 'pass' || K.to !== ME) return;
  if (t < K.t0 + K.dur * X.early) {
    J.early = K.t0;
    return note('早い！');
  }
  const good = abs(t - end) < X.sweet;
  let j = floor(rnd() * N);
  if (j === K.h) j = (j + 1) % N;
  const b = ball.position;
  Object.assign(K, { prev: K.h, h: ME, to: j, t0: t, dur: 1.5 + rnd() * 0.4, hi: 3 + rnd() * 1.5, from: { x: b.x, z: b.z } });
  J.mine++;
  sfx('kemari.mine', b);
  const hit = TALK.count[J.rally + 1];
  if (hit || (good && rnd() < 0.75)) sfx('oh', b, hit ? 1 : 0.75);
  note(good ? 'よい！' : t < end ? '少し早い' : '少し遅い');
  best(++J.rally);
  if (good && !TALK.count[J.rally] && rnd() < 0.6) say(j, pick(TALK.good));
}
btn.onclick = join;
kickBtn.onpointerdown = kick;
outBtn.onclick = () => J && leave();
addEventListener(
  'keydown',
  (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (J && ['Space', 'Enter', 'KeyF'].includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) kick();
    } else if (J && e.code === 'Escape') leave();
    else if (!J && e.code === 'KeyF' && !btn.hidden) join();
    else return;
    e.stopPropagation();
  },
  true,
);
function panel() {
  box.hidden = keys.hidden = false;
  const come = K.kind === 'pass' && K.to === ME,
    f = (t - K.t0) / K.dur,
    now = come && f >= X.early,
    span = 1.35,
    pc = (v) => (clamp(v / span, 0, 1) * 100).toFixed(1) + '%',
    put = (e, a, b) => ((e.style.left = pc(a)), (e.style.width = pc(b - a)));
  count.textContent = J.rally ? J.rally + ' 続いた！' : J.best ? '最高 ' + J.best : '';
  cue.textContent = t - J.fbAt < 1.1 ? J.fb : K.kind === 'drop' ? '落とした…' : now ? '今！' : come ? '来るぞ' : '';
  box.classList.toggle('now', now);
  meter.style.visibility = come ? '' : 'hidden';
  if (come) {
    put(zone, X.early, 1 + X.grace / K.dur);
    put(sweet, 1 - X.sweet / K.dur, 1 + X.sweet / K.dur);
    dot.style.left = pc(f);
  }
}
export function tick(dt, eye, cam) {
  eyeNow = eye;
  const h = clock.now().hour,
    d = hypot(eye.x - CX, eye.z - CZ),
    on = d < (eye.fly || eye.y != null ? 700 : DRAW) && h >= HOURS[0] && h < HOURS[1];
  if (!on || (J && !eye.walk)) {
    if (J) leave();
    if (P) for (const p of P) p.m.visible = false;
    if (ball) ball.visible = foot.visible = false;
    btn.hidden = true;
    if (!on) return;
  }
  if (!P) build();
  for (const p of P) p.m.visible = true;
  ball.visible = true;
  t += min(dt, 0.1);
  if (J?.on === 'walk') {
    const dx = J.x - eye.x,
      dz = J.z - eye.z,
      l = hypot(dx, dz),
      s = min(l, dt * 5);
    if (l > 0.02) ((eye.x += (dx / l) * s), (eye.z += (dz / l) * s));
    else {
      J.on = 'in';
      say(floor(rnd() * N), pick(TALK.join));
    }
  } else if (J && hypot(eye.x - J.x, eye.z - J.z) > X.leave) leave(); // 歩いて離れたら、輪を出る
  step();
  draw(cam);
  if (J) {
    // 目で鞠を追う
    const b = ball.position,
      dx = b.x - eye.x,
      dz = b.z - eye.z,
      far = hypot(dx, dz),
      k = min(1, dt * 4),
      turn = Math.atan2(-dx, -dz) - eye.yaw;
    if (far > 1.6) eye.yaw += Math.atan2(sin(turn), cos(turn)) * k;
    eye.pitch += (clamp(Math.atan2(b.y - standY(eye.x, eye.z) - 1.6, far), -0.55, 0.32) - eye.pitch) * k;
    if (J.on === 'in') panel();
  }
  btn.hidden = !!J || !eye.walk || d > NEAR || talk.isOpen();
}
quest.word('kemariIn', () => J?.on === 'in'); // 町の声の条件：輪に入って蹴っている間
export const info = () => ({ on: J?.on, rally: J?.rally, best: J?.best, mine: J?.mine, kind: K?.kind, toMe: K?.kind === 'pass' && K.to === ME, left: K && K.t0 + K.dur - t, ball: ball?.position.toArray() });
