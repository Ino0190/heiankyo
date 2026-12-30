import { saves } from '../core/save.js';
import { THREE, sin, cos, hypot, min, max, PI, clamp } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import * as light from '../environment/light.js';
import { scene } from '../presentation/scatter.js';
import { bodies, childShape, standY } from '../people/body.js';
import { col } from '../core/core.js';
import { move } from '../world/solid.js';
import * as quest from './quest.js';
import * as hama from './hama.js';
import * as talk from './talk.js';
import * as tako from './tako.js';
import * as fune from './fune.js';
/* 連作「凧より遠くへ」：若君と都を歩く。邸の門→市→東寺→羅城門→（足が痛む）→九条の船着場→舟→邸の門。
   話の場面と台詞は、今の版の quests/serial-waka-adventure.js（window.HEIAN_WAKA_ADVENTURE）をそのまま読む。進み具合は、こちらの heian2-waka に別に持つ。
   道のりは、今の版の道案内が選んだもの（data/waka.json。tools/export_waka.mjs が書き出す）
   今の版と違う所：門の前から歩き始める。市が開く前に着いたら、開くまで待つ。舟は fune.js */
const KEY = 'heian2-waka',
  NEW = { ph: 'idle', k: -1, s: 0, ride: false, walk: false, day: 0, seen: {} },
  S = { ...NEW, ...JSON.parse(saves.getItem(KEY) || '{}') },
  save = () => saves.setItem(KEY, JSON.stringify(S));
const SPEED = 3.1, // 若君の歩み(m/秒)。今の版は1.5だが、こちらの足（4.2）が待ちどおしくないようにした
  SLOW = 1.6, // 足が痛んだあと
  WAIT = 24, // これより離れると、立ち止まって待つ
  TALKS = 8,
  SIT = 0.3; // 船着場までの道の、ここで座り込む
const LEG = { market: 0, toji: 1, rajomon: 2, tired: 3, shoulder: 3, pier: 3, home: 4 },
  NEXT = { market: 'toji', toji: 'rajomon', rajomon: 'tired' },
  SCENE = { market: 'market', toji: 'temple', rajomon: 'gate', tired: 'tired', pier: 'pier', home: 'return' };
const CHAT = ['こっちだ、ついて参れ', 'まだ先だ。遅れるでないぞ', 'お前の足は速いのう'],
  CHATHOME = ['もうすぐ邸だ。……家司には内緒だぞ', '足が棒のようだ'];
const SEE = { toji: [512.3, 4460.5, 0.1], rajomon: [0, 4543, 0.12] }; // 五重塔・羅城門
const pick = (a) => a[Math.floor(Math.random() * a.length)];
let D = null, // 道のり
  A = null, // 今の版の話
  G = null, // 若君の形
  legs = null, // 肩に乗せた時の、目の前に下がる足
  eyeNow = null,
  follow = false,
  arrived = false,
  hush = 0,
  chatAt = 25,
  savedAt = 0,
  veiled = false,
  level = 0,
  yaw = 0;
const P = { x: 0, z: 0 };
const kid = { key: 'waka-tabi', who: '童', name: '若君', up: 1.45, tags: new Set(['any']), v: new THREE.Vector3(), pos: () => kid.v, hidden: () => !G?.visible && !S.ride, open: () => speak(true) };
const on = () => S.ph !== 'idle' && S.ph !== 'done';

export async function load(L) {
  A = window.HEIAN_WAKA_ADVENTURE;
  D = await (await fetch('data/waka.json')).json();
  for (const k of D)
    for (const l of k.legs) {
      l.cum = [0];
      l.path.forEach((p, i) => i && l.cum.push(l.cum[i - 1] + hypot(p[0] - l.path[i - 1][0], p[1] - l.path[i - 1][1])));
      l.L = l.cum.at(-1);
    }
  talk.source(() => (on() && !S.ride ? [kid] : []));
  tako.choices((i) => {
    if (!A) return [];
    if (S.ph === 'done') return [['家司の頼みを聞く', { t: A.SCENES.steward.lines[clock.now().day % 3][1], c: [['また今度', '$end']] }]];
    return S.ph === 'idle' && clock.now().hour < 13 ? [['（若君が何か言いたそうだ）', () => invite(i)]] : [];
  });
  tako.greet(() => S.ph === 'done' && A.SCENES.after.lines[clock.now().day % 3][1]);
  if (on()) begin(true);
}
const leg = () => D[S.k].legs[LEG[S.ph]];
const at = (l, s) => {
  let i = 1;
  while (i < l.cum.length - 1 && l.cum[i] < s) i++;
  const a = l.path[i - 1],
    b = l.path[i],
    t = clamp((s - l.cum[i - 1]) / (l.cum[i] - l.cum[i - 1] || 1), 0, 1);
  return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, yaw: Math.atan2(b[0] - a[0], b[1] - a[1]) };
};
const end = () => (S.ph === 'tired' || S.ph === 'shoulder' ? leg().L * SIT : leg().L);
const market = (i) => (D[i].legs[0].path.at(-1)[0] > 0 ? ['東市', 'east'] : ['西市', 'west']);
const place = () => ({ market: market(S.k)[0], toji: '東寺', rajomon: '羅城門', tired: '九条の船着場', shoulder: '九条の船着場', pier: '九条の船着場', home: '邸' })[S.ph];

// ── 会話 ──（今の版と同じく、2行ずつ）
function pages(id, last, extra = []) {
  const all = [...A.SCENES[id].lines, ...extra],
    nodes = {},
    n = Math.ceil(all.length / 2);
  for (let i = 0; i < n; i++) {
    const t = all
      .slice(i * 2, i * 2 + 2)
      .map(([w, s]) => (w === '若君' ? s : `${w}「${s}」`))
      .join('\n');
    nodes['s' + i] = { t, c: i < n - 1 ? [['（聞く）', 's' + (i + 1)]] : last };
  }
  S.seen[id] = 1;
  save();
  return { id: 'waka-' + id, title: '若君', start: 's0', nodes };
}
const open = (id, last, extra) => talk.begin(on() ? kid : tako.boy(S.k), pages(id, last, extra));
function invite(i) {
  const p = tako.boy(i),
    [name, half] = market(i),
    ask = () => {
      const t = A.SCENES.invitation.lines.map((l) => l[1]).join('\n'),
        today = clock.word(half) === true;
      S.seen.invitation = 1;
      save();
      talk.begin(p, {
        id: 'waka-invite', title: '若君', start: 's',
        nodes: {
          s: today
            ? { t, c: [['一緒に行こう', () => depart(i)], ['また今度', '$end']] }
            : { t: t.replace(/今日だけ[\s\S]*$/, '') + `……今日は${name}が立たぬ日か。次の市の日に、連れていってくれぬか`, c: [['次の市の日に', '$end']] },
        },
      });
    };
  if (S.seen.family) return ask();
  talk.begin(p, pages('family', [['（若君の顔を見る）', ask]]));
}
function depart(i) {
  veil(() => {
    Object.assign(S, NEW, { seen: S.seen, k: i, ph: 'market', day: clock.now().day });
    save();
    begin();
    const a = at(leg(), 0);
    Object.assign(eyeNow, { x: a.x, z: a.z, yaw: a.yaw + PI, pitch: 0 });
    S.s = 3;
    follow = true;
  }, () => talk.bubble(kid, 'まろが先に行く。お前はついて参れ'));
}
function begin(back) {
  if (!G) {
    G = bodies(childShape(), 1);
    const a = G.geometry.attributes,
      c = col(6123414);
    a.iW.set([0, 1, 0, 1]);
    a.iC.set([c.r, c.g, c.b, 3]);
    legs = new THREE.Group();
    // 肩から前へ膝が出て、すねが下がる
    const robe = new THREE.MeshLambertMaterial({ color: 6123414 }),
      skin = new THREE.MeshLambertMaterial({ color: 0xc99a76 }),
      shoe = new THREE.MeshLambertMaterial({ color: 0x1a1412 }),
      put = (geo, mat, x, y, z, rx = 0) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.rotation.x = rx;
        legs.add(m);
        return m;
      };
    for (const s of [-1, 1]) {
      put(new THREE.CylinderGeometry(0.052, 0.058, 0.44, 16), robe, s * 0.17, -0.225, -0.2, PI / 2 + 0.06);
      put(new THREE.SphereGeometry(0.055, 16, 12), robe, s * 0.17, -0.215, -0.42);
      put(new THREE.CylinderGeometry(0.052, 0.062, 0.17, 16), robe, s * 0.17, -0.31, -0.425);
      put(new THREE.CylinderGeometry(0.032, 0.034, 0.14, 12), skin, s * 0.17, -0.45, -0.425);
      put(new THREE.SphereGeometry(0.05, 12, 8), shoe, s * 0.17, -0.53, -0.455).scale.set(0.9, 0.7, 1.7);
    }
    legs.visible = false;
    scene.add(legs);
  }
  tako.away(S.k, true);
  G.visible = !S.ride;
  arrived = false;
  const a = S.ph === 'boat' ? { x: 0, z: 0, yaw: 0 } : at(leg(), S.s);
  P.x = a.x;
  P.z = a.z;
  yaw = a.yaw;
  if (back && S.ph === 'boat') (S.ph = 'pier'), (S.s = leg().L);
}
function go(ph) {
  S.ph = ph;
  if (ph !== 'shoulder' && ph !== 'pier') S.s = 0;
  arrived = false;
  hush = 3;
  save();
}
// 着いた所の場面を開く。自分から話しかけた時（asked）は、道の途中ならひとこと
function speak(asked) {
  const ph = S.ph;
  if (ph === 'shoulder') return offer();
  if (!arrived) return asked && talk.bubble(kid, pick(ph === 'home' ? CHATHOME : CHAT));
  follow = false;
  if (ph === 'market') {
    if (clock.word('open', market(S.k)[1] + 'Market') === false && clock.now().hour < 12)
      return talk.begin(kid, {
        id: 'waka-mada', title: '若君', start: 's',
        nodes: { s: { t: '何だ、誰もおらぬではないか。……昼の鼓が鳴るまで、ここで待つぞ', c: [['（並んで待つ）', () => veil(() => (clock.setHour(12.1), light.settle()), () => speak())]] } },
      });
    return open('market', [['先へ行こう', () => (go(NEXT.market), (follow = true))]]);
  }
  if (ph === 'toji') return open('temple', [['先へ行こう', () => (go(NEXT.toji), (follow = true))]]);
  if (ph === 'rajomon') {
    const near = quest.cond('hama:here') === true && hama.info().nights > 0;
    return open('gate', [['帰ろう', () => (go(NEXT.rajomon), (follow = true))]], near ? [[hama.label(), '……都の外か。道は、ずっと続いとるよ']] : []);
  }
  if (ph === 'tired') return open('tired', [['（隣に座って休む）', () => (go('shoulder'), offer())]]);
  if (ph === 'pier') return open('pier', [['舟に乗る', boat]]);
  if (ph === 'home') return open('return', [['（うなずく）', finish]]);
}
function offer() {
  talk.begin(kid, {
    id: 'waka-kata', title: '若君', start: 's',
    nodes: {
      s: {
        t: '（若君は膝を抱えて座り込んでいる。まだ立てそうにない）',
        c: [
          ['（肩に乗せる）', () => (go('pier'), lift(true), open('shoulder', [['船着場へ行こう', '$end']]))],
          ['（並んでゆっくり歩く）', () => (go('pier'), (S.walk = follow = true), save(), talk.bubble(kid, '……うむ。ゆっくりなら、まだ歩ける'))],
        ],
      },
    },
  });
}
function lift(v) {
  if (v) level = 2;
  S.ride = v;
  follow = false;
  if (!v) {
    // 降ろした所から、いちばん近い道の上へ
    const l = leg();
    let b = S.s,
      bd = 1e9;
    for (let s = l.L * SIT; s <= l.L; s += 2) {
      const a = at(l, s),
        d = hypot(a.x - eyeNow.x, a.z - eyeNow.z);
      if (d < bd) (bd = d), (b = s);
    }
    S.s = b;
    S.walk = true;
  }
  G.visible = !v;
  legs.visible = v;
  save();
}
// 舟：九条の船着場から、邸に近い船着場まで。水の上で、若君が話す
let words = [],
  wordAt = 0;
function boat() {
  const b = fune.from(leg().path.at(-1)[0], '九条'),
    to = b.L.stops.find((s) => s.name === D[S.k].at);
  if (S.ride) lift(false);
  S.ph = 'boat';
  save();
  words = A.SCENES.boat.lines.slice();
  wordAt = 3;
  fune.board(b, to, {
    kept: true,
    end: () => {
      go('home');
      S.s = 2;
      follow = true;
      eyeNow.yaw = at(leg(), 2).yaw + PI;
      setTimeout(() => talk.bubble(kid, '着いた！ ……邸まで、もう少しだ'), 900);
    },
    // 途中でほかの場所へ飛んだら、船着場からやり直す
    lost: () => {
      S.ph = 'pier';
      S.s = leg().L;
      arrived = true;
      save();
    },
  });
  fune.hush(true);
}
function aboard(dt) {
  if (!fune.riding()) return;
  // 舳先に、こちらを向いて座る
  fune.spot(0, 0.09 - 0.3, -2.25, kid.v);
  yaw = fune.heading();
  G.setMatrixAt(0, M.compose(kid.v, Q.setFromAxisAngle(UP, yaw), Z));
  G.instanceMatrix.needsUpdate = true;
  G.computeBoundingSphere();
  G.visible = true;
  P.x = kid.v.x;
  P.z = kid.v.z;
  if ((wordAt -= dt) > 0) return;
  const w = words.shift();
  if (w) {
    w[0] === '若君' ? talk.bubble(kid, w[1]) : fune.tell(w[1]);
    wordAt = 6.2;
  } else if (wordAt > -9) {
    // 話し終えたら、船頭がまた口をひらき、舟を急がせる
    fune.hush(false);
    fune.hurry();
    wordAt = -10;
  }
}
function finish() {
  S.ph = 'done';
  follow = false;
  save();
  veil(() => {
    G.visible = false;
    tako.away(S.k, false);
  });
}

// ── 画面 ──
const ui = document.createElement('div');
ui.innerHTML = `<style>
#tabiBox{position:fixed;left:50%;transform:translateX(-50%);top:calc(76px + env(safe-area-inset-top));display:grid;justify-items:center;gap:6px;z-index:4;width:max-content;max-width:calc(100% - 20px)}
#tabiBox p{background:rgba(30,18,14,.82);border-radius:8px;padding:6px 16px;font-size:16px}
#tabiBox div{display:flex;gap:6px}#tabiBox button{background:rgba(30,18,14,.82);border-radius:22px;padding:0 16px;white-space:nowrap}#tabiBox button[aria-pressed=true]{background:#5b4a7a}
#tabiVeil{position:fixed;inset:0;z-index:60;display:grid;place-content:center;background:#0c1216;opacity:0;transition:opacity .6s;padding:0 24px}
#tabiVeil p{max-width:24em;font-size:21px;line-height:1.9;text-align:center;text-wrap:balance;color:#ece4d0;opacity:0;transition:opacity .4s}
#tabiBox[hidden],#tabiVeil[hidden],#tabiBox button[hidden]{display:none}body.playing #tabiBox,body.indoors #tabiBox{display:none}
#talkBox p{white-space:pre-line}
</style><section id="tabiBox" hidden aria-label="凧より遠くへ"><p></p><div><button>ついて行く</button><button>道のりを省く</button><button></button></div></section><div id="tabiVeil" hidden role="status"><p></p></div>`;
document.body.append(ui);
const box = ui.querySelector('#tabiBox'),
  text = box.querySelector('p'),
  [followBtn, skipBtn, rideBtn] = box.querySelectorAll('button'),
  dark = ui.querySelector('#tabiVeil'),
  line = dark.firstElementChild,
  wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function veil(mid, after, lines, last) {
  if (veiled) return;
  veiled = true;
  line.style.opacity = 0;
  dark.hidden = false;
  await wait(30);
  dark.style.opacity = 1;
  await wait(650);
  mid?.();
  for (const t of lines || []) {
    line.textContent = t;
    line.style.opacity = 1;
    let next;
    const tap = new Promise((ok) => (next = ok));
    dark.onclick = next;
    await Promise.race([wait(1800 + t.length * 110), tap]);
    line.style.opacity = 0;
    await wait(400);
  }
  dark.onclick = null;
  last?.();
  await wait(250);
  dark.style.opacity = 0;
  await wait(620);
  dark.hidden = true;
  veiled = false;
  after?.();
}
followBtn.onclick = () => (follow = !follow);
rideBtn.onclick = () => (S.ride ? lift(false) : lift(true));
skipBtn.onclick = () => {
  const l = leg(),
    left = S.ride ? hypot(l.path.at(-1)[0] - eyeNow.x, l.path.at(-1)[1] - eyeNow.z) : end() - S.s;
  veil(() => {
    S.s = max(S.s, end() - 2.5);
    const b = at(l, max(0, S.s - 5));
    Object.assign(eyeNow, { x: b.x, z: b.z, yaw: b.yaw + PI, pitch: 0 });
    clock.setHour(min(23.5, clock.now().hour + left / 1.4 / 3600)); // 今の版と同じ、歩いたぶんだけ刻が進む
    light.settle();
    follow = !S.ride;
    save();
  });
};

// ── 毎フレーム ──（main.js）
const M = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  Z = new THREE.Vector3(0.78, 0.78, 0.78),
  UP = new THREE.Vector3(0, 1, 0),
  V = new THREE.Vector3();
export function tick(dt, eye, cam) {
  eyeNow = eye;
  if (D && G && S.ph === 'boat') aboard(dt);
  if (!D || !G || !on() || S.ph === 'boat') return void (box.hidden = true);
  const l = leg(),
    e = end(),
    busy = talk.isOpen() || veiled,
    gone = !eye.walk;
  hush -= dt;
  // 話している間：塔や門の話ではそちらを、ほかは若君の顔を見る
  if (talk.isOpen() && talk.partner() === kid && !S.ride) {
    const look = SEE[S.ph],
      [x, z, up] = look || [P.x, P.z, 0],
      d = max(0.8, hypot(x - eye.x, z - eye.z)),
      k = min(1, dt * 2.2),
      t = Math.atan2(eye.x - x, eye.z - z),
      sat = S.ph === 'shoulder' || S.ph === 'tired';
    eye.yaw += Math.atan2(sin(t - eye.yaw), cos(t - eye.yaw)) * k;
    eye.pitch += ((look ? up : Math.atan2((sat ? 0.75 : 1.05) - 1.6, d) - 0.2) - eye.pitch) * k;
  }
  legs.visible = S.ride && !gone;
  if ((level -= dt) > 0) eye.pitch += (0.03 - eye.pitch) * min(1, dt * 3); // 肩に乗せた時は、前を向く
  if (S.ride) {
    S.s = l.L;
    legs.position.copy(cam.position);
    legs.rotation.set(0, eye.yaw, 0);
    P.x = eye.x - sin(eye.yaw) * 1.6;
    P.z = eye.z - cos(eye.yaw) * 1.6;
    kid.v.set(P.x, cam.position.y - 1.35, P.z);
    const p = l.path.at(-1);
    if (hypot(p[0] - eye.x, p[1] - eye.z) < 7 && !busy) {
      lift(false);
      S.s = l.L - 0.1;
      arrived = true;
      speak();
    }
  } else {
    const sat = S.ph === 'shoulder' || (S.ph === 'tired' && arrived),
      d = hypot(P.x - eye.x, P.z - eye.z),
      v = !busy && !gone && S.s < e && d < WAIT && !sat ? (S.walk ? SLOW : SPEED) : 0;
    S.s = min(e, S.s + v * dt);
    const a = at(l, S.s);
    P.x = a.x;
    P.z = a.z;
    const see = busy && SEE[S.ph],
      to = v ? a.yaw : see ? Math.atan2(see[0] - P.x, see[1] - P.z) : Math.atan2(eye.x - P.x, eye.z - P.z);
    yaw += Math.atan2(sin(to - yaw), cos(to - yaw)) * min(1, dt * 6);
    kid.v.set(P.x, standY(P.x, P.z) - (sat ? 0.3 : 0), P.z);
    G.setMatrixAt(0, M.compose(kid.v, Q.setFromAxisAngle(UP, yaw), Z));
    G.instanceMatrix.needsUpdate = true;
    G.computeBoundingSphere();
    G.visible = !gone;
    const w = G.geometry.attributes.iW;
    if (w.array[0] !== v) (w.array[0] = v), (w.needsUpdate = true);
    if (S.s >= e - 0.05 && !arrived) {
      arrived = true;
      if (S.ph === 'tired') talk.bubble(kid, '……少し待て。足が痛む');
    }
    if (((arrived && d < TALKS) || (S.ph === 'shoulder' && d < TALKS)) && !busy && !gone && hush < 0) speak();
    // ついて行く：若君の少し後ろを、同じ速さで
    if (follow && !busy && !gone && d > 2.6) {
      const b = at(l, max(0, S.s - 2.4)),
        far = hypot(b.x - eye.x, b.z - eye.z),
        k = min(far, dt * clamp(far * 1.6, 0, 9));
      if (far > 0.05) move(eye, ((b.x - eye.x) / far) * k, ((b.z - eye.z) / far) * k);
      const t = Math.atan2(eye.x - P.x, eye.z - P.z);
      eye.yaw += Math.atan2(sin(t - eye.yaw), cos(t - eye.yaw)) * min(1, dt * 1.2);
    }
    if (v && d < 12 && (chatAt -= dt) < 0) {
      chatAt = 45 + Math.random() * 40;
      talk.bubble(kid, pick(S.ph === 'home' ? CHATHOME : S.walk ? CHATHOME.slice(1) : CHAT));
    }
  }
  if ((savedAt += dt) > 3) (savedAt = 0), save();
  // 表示
  const rest = S.ride ? hypot(l.path.at(-1)[0] - eye.x, l.path.at(-1)[1] - eye.z) : e - S.s,
    lost = !S.ride && hypot(P.x - eye.x, P.z - eye.z) > WAIT;
  const halt = S.ph === 'shoulder' || arrived; // 着いた所・座り込んだ所で待っている
  box.hidden = busy || gone || (halt && !lost);
  text.textContent = `${S.ride ? '若君を肩に乗せて' : '若君と'}${place()}へ　あと${rest < 950 ? Math.round(rest / 10) * 10 + 'm' : (rest / 1000).toFixed(1) + 'km'}${lost ? '　若君が待っている' : ''}`;
  followBtn.hidden = S.ride || halt;
  followBtn.setAttribute('aria-pressed', follow);
  skipBtn.hidden = rest < 60 && !lost;
  skipBtn.textContent = halt ? '若君の所へ行く' : '道のりを省く';
  if (halt) text.textContent = '若君が待っている';
  rideBtn.hidden = !(S.ph === 'pier' && (S.ride || hypot(P.x - eye.x, P.z - eye.z) < 6));
  rideBtn.textContent = S.ride ? '肩から降ろす' : '肩に乗せる';
}
export const info = () => ({ ...S, arrived, follow, veiled, kid: [+P.x.toFixed(1), +P.z.toFixed(1)], end: D && on() && S.ph !== 'boat' ? +end().toFixed(1) : null });
export const legsOf = () => D;
export const reset = () => (Object.assign(S, NEW, { seen: {} }), save()); // 検査用
