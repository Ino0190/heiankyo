import { THREE, sin, cos, hypot, abs, min, max, PI, clamp, col } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from '../environment/clock.js';
import * as light from '../environment/light.js';
import { scene } from '../presentation/scatter.js';
import { bodies, nearShape } from '../people/body.js';
import * as terrain from '../world/terrain.js';
import { wallAt, floorAt } from '../world/solid.js';
import * as tsu from './tsu.js';
import * as quest from './quest.js';
import * as talk from './talk.js';
/* 荷舟：堀川と西堀川の、二条・四条・市・九条の船着場を結ぶ渡し。船頭に頼むと乗れる。橋の下では頭を下げる。
   舟の形・船着場・橋の場所・船賃・船頭の言葉は、今の版の HEIAN_BOAT のまま（data/fune.json は tools/export_fune.mjs が書き出す）。
   堀川の舟は、九条から堀川の下流と鴨川を下り、南の田の村と鳥羽津まで行く（道筋と水の高さは data/fune.json の south）。港は tsu.js。
   乗っている間は eye.ride を立て、eye.y（舟の床の高さ）と eye.up（座った目の高さ）で目の場所を決める */
export const HOURS = [5, 19],
  SPEED = 4.5,
  FAST = 4, // 「急ぐ」の倍率。今の版は6倍だが、岸の町が流れすぎるので抑えた
  RUN = -0.2, // 走る時の、堀の真ん中からのずれ
  BLEND = 12, // 岸から離れる・岸へ寄る長さ
  SIT = 0.98,
  DUCK = 0.5,
  FLOOR = 0.09,
  STERN = 0.26,
  TILT = 1,
  DRAW = 260;
const SAY = {
  ask: ['どこまで行く？　荷の隙間に座っておれ', '乗るか。橋の下では頭を下げるんだぞ'],
  go: ['よいしょ。出すぞ', '棹を差すぞ。揺れるぞ'],
  duck: ['橋だ、頭を下げい！', 'かがめ、かがめ'],
  arrive: ['着いたぞ。足もとに気をつけてな', 'ほい、着いた'],
  ducked: ['よし、うまく屈んだ', 'そうだ、そのまま'],
  soon: ['橋が来るぞ'],
  paid: ['船賃は米一つ。確かに'],
  free: ['今日はただで乗せてやろう'],
  closed: ['今日の舟はもう仕舞いだ'],
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];
export let hullGeo = null; // 舟の形（河岸につないだ舟 niage.js も使う）
export const lines = () => D.lines;
export const stops = () => boats.map((b) => ({ line: b.L.name, name: b.S.name, wx: b.x, x: b.x + (b.lat > 0 ? 6.2 : -6.2), z: b.z })); // 船着場（kyou.js）
let D = null,
  boats = [],
  R = null, // 乗っている間 { b, to, z0, z1, dir, phase, t, fast, v, duck, … }
  near = null,
  eyeNow = null;

export async function load() {
  D = await (await fetch('data/fune.json')).json();
  south(D.lines[0]);
  await tsu.load();
  const g = new THREE.BufferGeometry(),
    ib = new THREE.InterleavedBuffer(new Float32Array(D.hull), 9);
  ['position', 'normal', 'color'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(ib, 3, i * 3)));
  hullGeo = g;
  const hull = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    lam = (c) => new THREE.MeshLambertMaterial({ color: c }),
    straw = lam(10121538),
    rope = lam(0x6e5a34),
    wood = lam(9072461),
    baleG = new THREE.CylinderGeometry(0.45, 0.45, 1.2, 16),
    ropeG = new THREE.TorusGeometry(0.455, 0.02, 6, 20),
    poleG = new THREE.CylinderGeometry(0.032, 0.032, 4.6, 8);
  D.lines.forEach((L, li) =>
    L.stops.forEach((S) => {
      const i = boats.length,
        o = new THREE.Group(),
        mesh = (geo, mat) => {
          const m = new THREE.Mesh(geo, mat);
          m.castShadow = m.receiveShadow = true;
          return m;
        },
        bale = new THREE.Group(),
        pole = new THREE.Group();
      o.add(mesh(g, hull));
      const b1 = mesh(baleG, straw);
      b1.rotation.z = PI / 2;
      bale.add(b1);
      for (const x of [-0.38, 0, 0.38]) {
        const r = mesh(ropeG, rope);
        r.rotation.y = PI / 2;
        r.position.x = x;
        bale.add(r);
      }
      bale.position.set(0, FLOOR + 0.45, 1);
      const p = mesh(poleG, wood);
      p.position.y = -0.8;
      pole.add(p);
      pole.position.set(0.6, STERN + 1, 2.3);
      pole.rotation.x = -TILT;
      o.add(bale, pole);
      o.visible = false;
      scene.add(o);
      const man = bodies(nearShape('女', 0), 1), // 笠をかぶった姿を借りる
        c = col([8022610, 7301726, 9072728][i % 3]),
        a = man.geometry.attributes;
      a.iW.set([0, 1, 0, 1]);
      a.iC.set([c.r, c.g, c.b, 3]);
      man.visible = false;
      const v = new THREE.Vector3();
      const b = { i, li, L, S, x: river(L, S.z).x, z: S.z, lat: S.lat, dir: -1, o, pole, man, v, yaw: 0, roll: 0, ph: 0, half: 0, stoop: 0 };
      b.p = { key: 'fune' + i, who: '船頭', name: '船頭', tags: new Set(['any']), pos: () => v, hidden: () => !man.visible };
      boats.push(b);
    }),
  );
}
// ── 九条より南 ── 道筋の点 [x, z, 水の高さ, 九条からの長さ]。都の中はまっすぐな堀なので、x は一定
// 津の中は、泊まっている大きな川舟をよけて、真ん中の桟橋の先へ着ける（今の版の道筋は、泊まっている舟を通り抜ける）
const KAMO = 6300; // ここから南は鴨川。川幅が広く、途中では降りられない
const TSU = [[232, 7208, -35.5], [216, 7225.5, -34.5], [181.5, 7230, -34.48]];
function south(L) {
  const P = [[L.x, D.z[1], terrain.Y(L.x, D.z[1]) + D.water], ...D.south.path.filter((p) => p[1] > 4555 && p[0] > 240), ...TSU];
  let s = 0;
  P.forEach((p, i) => (p[3] = i ? (s += hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1])) : 0));
  L.path = P;
  const [m, t] = D.south.stops;
  L.stops.push({ ...m, out: true }, { name: t.name, z: TSU[2][1], lat: 0, bank: [174.4, 7230], out: true });
}
// 川筋の、南北の位置 z の所：{ x, y＝水の高さ, h＝向きのずれ, s＝九条からの長さ }
function river(L, z) {
  const P = L.path;
  if (!P || z <= P[0][1]) return { x: L.x, y: terrain.Y(L.x, z) + D.water, h: 0, s: z - D.z[1] };
  let i = 1;
  while (i < P.length - 1 && P[i][1] < z) i++;
  const a = P[i - 1],
    b = P[i],
    k = min(1, (z - a[1]) / (b[1] - a[1])),
    mix = (j) => a[j] + (b[j] - a[j]) * k;
  return { x: mix(0), y: mix(2), h: Math.atan2(b[0] - a[0], b[1] - a[1]), s: mix(3) };
}
// 川の面は地面と同じ網目で描いていて、傾いた所では terrain.Y と最大1mずれる。乗っている間は、描いてある面を上から測って舟を浮かべる
const ray = new THREE.Raycaster(),
  DOWN = new THREE.Vector3(0, -1, 0);
function surface(x, y, z, h) {
  const g = scene.children.filter((o) => o.isMesh && !o.isInstancedMesh && o.visible && !o.userData.port && o.geometry.boundingSphere?.radius > 60);
  let top = -1e9;
  for (const d of [-3.5, 0, 3.5])
    for (const s of [-0.7, 0.7]) {
      ray.set(V.set(x + d * sin(h) + s * cos(h), y + 6, z + d * cos(h) - s * sin(h)), DOWN);
      top = max(top, ray.intersectObjects(g, false)[0]?.point.y ?? -1e9);
    }
  return top;
}
const far = (L, a, b) => abs(river(L, a).s - river(L, b).s);
const E = new THREE.Euler(0, 0, 0, 'YXZ'),
  M = new THREE.Matrix4(),
  M2 = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  ONE = new THREE.Vector3(1, 1, 1),
  V = new THREE.Vector3();
function place(b) {
  const q = river(b.L, b.z);
  b.h ??= q.h;
  b.h += Math.atan2(sin(q.h - b.h), cos(q.h - b.h)) * (R?.b === b ? b.turn ?? 1 : 1); // 川が曲がる所は、少しずつ向きを変える
  b.x = q.x;
  if (R?.b === b && b.z > D.z[1] + 35 && q.x > 207) {
    if (!(--b.wait > 0)) (b.wait = 6), (b.top = surface(q.x, q.y, b.z, q.h));
    b.off = (b.off || 0) + ((b.top > -1e8 ? clamp(b.top + 0.04 - q.y, -0.5, 2) : 0) - (b.off || 0)) * 0.25;
  } else b.off = (b.off || 0) * 0.95;
  q.y += b.off;
  b.o.position.set(q.x + b.lat * cos(b.h), q.y, b.z - b.lat * sin(b.h));
  b.o.rotation.set(0, (b.dir < 0 ? 0 : PI) + b.h + b.yaw, b.roll);
  b.o.updateMatrixWorld(true);
  // 船頭：艫に立ち、舳先のほうを向く。棹を押すと前へかがみ、橋の下では低くなる
  M2.compose(V.set(0.3, STERN - 0.55 * b.stoop, 2.7), Q.setFromEuler(E.set(b.lean || 0, PI, 0)), ONE);
  M.multiplyMatrices(b.o.matrixWorld, M2);
  b.man.setMatrixAt(0, M);
  b.man.instanceMatrix.needsUpdate = true;
  b.man.computeBoundingSphere();
  b.v.setFromMatrixPosition(M);
}
// 舟の中の場所（x＝右、z＝後ろ）を、都の場所に直す
export const spot = (x, y, z, out = new THREE.Vector3()) => R && out.set(x, y, z).applyMatrix4(R.b.o.matrixWorld);
export const heading = () => (R ? R.b.o.rotation.y : 0);
export const riding = () => !!R;
export function passenger() {
  if (!R || !eyeNow?.ride) return null;
  const { b, dir, phase, t, lat0, up, bridgeView } = R;
  return {
    hull:b.o,
    side:(dir < 0 ? -1 : 1)*Math.sign(lat0 || 1),
    bridge:bridgeView || 0,
    boarding:phase==='board' ? min(1,t/.9) : 1,
    duck:clamp((SIT-up)/(SIT-DUCK),0,1),
  };
}
// Move the boat first so the rider and camera both use this frame's deck transform.
export function advance(dt,eye) {
  if (R && eye.ride) ride(dt,eye);
}
const open = () => clock.now().hour >= HOURS[0] && clock.now().hour < HOURS[1];

// ── 頼む ──
function ask(b) {
  if (!open()) return talk.begin(b.p, { id: 'fune', title: '船頭', start: 's', nodes: { s: { t: pick(SAY.closed), end: true } } });
  talk.begin(b.p, {
    id: 'fune', title: '船頭', start: 's',
    nodes: {
      s: {
        t: pick(SAY.ask) + '\n' + (quest.items()['米'] ? '（船賃は米一つ）' : '（米を持っていない）'),
        c: [
          ...b.L.stops.filter((s) => s !== b.S || abs(b.z - s.z) > 20).map((s) => [
            `${s.name}まで（${(far(b.L, s.z, b.z) / 1000).toFixed(1)}km）`,
            () => {
              const paid = quest.items()['米'] > 0;
              if (paid) quest.give('米', -1);
              board(b, s, { first: pick(paid ? SAY.paid : SAY.free) });
            },
          ]),
          ['やめておく', '$end'],
        ],
      },
    },
  });
}
// 乗る。opt＝{ first（はじめの言葉）, kept（途中で降りない）, fast, end（着いた時に呼ぶ） }
export function board(b, to, opt = {}) {
  if (R || !eyeNow) return false;
  const dir = Math.sign(to.z - b.z) || -1;
  b.dir = dir;
  R = { b, to, dir, z0: b.z, z1: to.out ? to.z : to.z - dir * 1, lat0: b.lat, phase: 'board', t: 0, v: 0, up: SIT, fast: !!opt.fast, opt, from: [eyeNow.x, terrain.Y(eyeNow.x, eyeNow.z) + floorAt(eyeNow.x, eyeNow.z), eyeNow.z] };
  place(b);
  eyeNow.ride = true;
  talk.pause(true);
  document.body.classList.add('riding');
  bus.emit('sfx', { k: 'splash', v: 0.6 });
  return true;
}
// 若君の話（waka.js）用：その堀の、その名の船着場から乗る
export const from = (x, name) => boats.find((b) => Math.sign(b.L.x) === Math.sign(x) && b.S.name === name);
function land(at) {
  const { b, opt, to } = R,
    [x, z] = at,
    done = at === to.bank;
  eyeNow.x = x;
  eyeNow.z = z;
  delete eyeNow.y;
  delete eyeNow.ride;
  eyeNow.up = 1.6;
  b.yaw = b.roll = b.lean = b.stoop = 0;
  if (done) b.lat = to.lat;
  if (done) bus.emit('note', { t: `荷舟に乗って、${to.name}まで行った。` });
  place(b);
  R = null;
  talk.pause(false);
  document.body.classList.remove('riding');
  box.hidden = duckBtn.hidden = true;
  line.textContent = '';
  bus.emit('sfx', { k: 'splash', v: 0.4 });
  talk.bubble(b.p, pick(SAY.arrive));
  opt.end?.();
}
function bank(b) {
  if (b.z > D.z[1]) {
    // 九条より南の川の岸（今の版と同じ、真ん中から11m）
    for (const o of [11, -11, 16, -16]) {
      const x = b.x + o * cos(b.h),
        z = b.z - o * sin(b.h);
      if (b.z < KAMO && !wallAt(x, z)) return [x, z];
    }
    return null;
  }
  for (const s of [1, -1])
    for (const dz of [0, 1.5, -1.5, 3, -3, 5]) {
      const x = b.L.x + s * (D.half + 1.2);
      if (!wallAt(x, b.z + dz) && floorAt(x, b.z + dz) < 0.05) return [x, b.z + dz];
    }
  return null;
}
const bridge = (L, z, m) => L.bridges.some(([a, b]) => z > a - m && z < b + m);

// ── 画面 ──
const ui = document.createElement('div');
ui.innerHTML = `<style>
#funeBtn{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(248px + env(safe-area-inset-bottom));min-height:48px;padding:0 22px;background:#2f6a8f;border-radius:24px;font-size:18px;white-space:nowrap;box-shadow:0 2px 12px rgba(0,0,0,.35)}
#funeBox{position:fixed;left:50%;transform:translateX(-50%);top:calc(76px + env(safe-area-inset-top));display:grid;justify-items:center;gap:6px;z-index:4;width:max-content;max-width:calc(100% - 20px)}
#funeBox p{background:rgba(30,18,14,.82);border-radius:8px;padding:6px 16px;font-size:16px}
#funeBox .say{background:rgba(250,244,232,.96);color:#2a1a12;font-size:17px}#funeBox .say:empty{display:none}
#funeBox div{display:flex;gap:6px}#funeBox div[hidden]{display:none}#funeBox button{background:rgba(30,18,14,.82);border-radius:22px;padding:0 16px;white-space:nowrap}#funeBox button[aria-pressed=true]{background:#2f6a8f}
#duckBtn{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(150px + env(safe-area-inset-bottom));min-height:64px;padding:0 34px;font-size:21px;background:#c4432a;border-radius:32px;z-index:5;white-space:nowrap}
#funeVeil{position:fixed;inset:0;z-index:60;background:#0c1216;opacity:0;transition:opacity .5s;pointer-events:none}
#funeBtn[hidden],#funeBox[hidden],#duckBtn[hidden],#funeBox p[hidden],#funeBox button[hidden]{display:none}
body.riding :is(#talkBtn,#actBtn,#liftBtn,#stick,#yadoDoor,#monBtn,#fishBtn,#tabiBox,footer nav){display:none!important}
@media (max-width:600px){#funeBtn{left:calc(50% - 65px);padding:0 16px;font-size:16px}}
</style><button id="funeBtn" hidden>舟に乗る</button><section id="funeBox" hidden aria-label="荷舟"><p></p><div><button aria-pressed="false">急ぐ</button><button>道のりを省く</button><button>ここで降りる</button></div><p class="say" aria-live="polite"></p></section><button id="duckBtn" hidden>頭を下げる</button><div id="funeVeil"></div>`;
document.body.append(ui);
const $ = (q) => ui.querySelector(q),
  btn = $('#funeBtn'),
  box = $('#funeBox'),
  text = $('#funeBox p'),
  line = $('#funeBox .say'),
  [fastBtn, skipBtn, offBtn] = box.querySelectorAll('button'),
  duckBtn = $('#duckBtn'),
  veil = $('#funeVeil');
btn.onclick = () => near && ask(near);
fastBtn.onclick = () => R && (R.fast = !R.fast);
offBtn.onclick = () => {
  if (R?.phase !== 'go') return;
  const at = bank(R.b);
  at ? land(at) : tell('ここでは岸に上がれん');
};
skipBtn.onclick = () => {
  if (R?.phase !== 'go' || R.skip) return;
  R.skip = true;
  veil.style.opacity = 1;
  setTimeout(() => {
    if (R) {
      const z = R.z1 - R.dir * 45 * (R.to.name === '鳥羽津' ? 0.35 : 1),
        left = far(R.b.L, z, R.b.z);
      if (left > 10) {
        R.b.z = z;
        delete R.b.h;
        clock.setHour(min(23.5, clock.now().hour + left / SPEED / 3600));
        light.settle();
      }
      R.skip = false;
    }
    veil.style.opacity = 0;
  }, 600);
};
const duck = () => R && (R.pressed = true);
duckBtn.onpointerdown = duck;
addEventListener('keydown', (e) => {
  if (R && e.code === 'Space' && !duckBtn.hidden) duck(), e.preventDefault();
});

// 乗っている間の、船頭の言葉。後ろに立っていて頭の上の吹き出しが見えないので、上の札の下に出す
let sayTo = 0;
export function tell(t) {
  line.textContent = `船頭「${t}」`;
  sayTo = performance.now() + 4600;
}

// ── 毎フレーム ──（main.js）
export function tick(now, dt, eye) {
  eyeNow = eye;
  if (!D) return;
  const run = open();
  if (R && !eye.ride) {
    // 場所のボタンで、ほかへ飛んだ
    const b = R.b,
      end = R.opt.lost;
    R = null;
    b.yaw = b.roll = b.lean = b.stoop = 0;
    talk.pause(false);
    document.body.classList.remove('riding');
    box.hidden = duckBtn.hidden = true;
    end?.();
  }
  near = null;
  let bd = 15;
  for (const b of boats) {
    const mine = R?.b === b,
      d = hypot(b.x + b.lat - eye.x, b.z - eye.z),
      taken = !mine && b.z === b.S.z && boats.some((c) => c !== b && c.L === b.L && c.z !== c.S.z && abs(c.z - b.z) < 9); // 乗ってきた舟が着いている間、その船着場の舟は出さない
    b.o.visible = !eye.room && !taken && (mine || d < DRAW);
    b.man.visible = b.o.visible && (mine || run);
    if (mine) continue;
    if (b.z !== b.S.z && d > 120) (b.z = b.S.z), (b.lat = b.S.lat), (b.dir = -1), (b.x = river(b.L, b.z).x), delete b.h; // 見えなくなったら、元の船着場へ
    if (!b.o.visible) continue;
    b.pole.rotation.x = -TILT + sin(now / 1700 + b.i) * 0.04;
    b.roll = sin(now / 1500 + b.i * 2) * 0.008;
    place(b);
    if (eye.walk && d < bd && !R && (d < 11 || b.z > D.z[1])) // 南の川は岸が遠い
      (bd = d), (near = b);
  }
  btn.hidden = !near || talk.isOpen();
}
function ride(dt, eye) {
  const r = R,
    b = r.b;
  r.t += dt;
  const v = r.phase === 'go' ? SPEED * (r.fast ? FAST : 1) : 0;
  r.v += (v - r.v) * min(1, dt * 1.2);
  const here = river(b.L, b.z),
    left = (r.z1 - b.z) * r.dir > 0 ? far(b.L, r.z1, b.z) : 0,
    pace = min(r.v, 1 + left * 0.45); // 着く前にゆっくりになる
  if (r.phase === 'go') {
    b.turn = min(1, dt * (0.5 + pace * 0.06));
    b.z += r.dir * min(left, pace * dt) * cos(here.h);
    const gone = far(b.L, b.z, r.z0),
      m = gone <= left ? r.lat0 : r.to.lat,
      e = clamp(min(gone, left) / BLEND, 0, 1);
    b.lat = RUN * Math.sign(m || 1) + (m - RUN * Math.sign(m || 1)) * (1 - e * e * (3 - 2 * e));
  }
  // 棹
  const go = r.phase === 'go' && left > 1;
  if (go && b.stoop < 0.5) {
    b.ph += dt * 2.2 * (r.fast ? 1.5 : 1);
    const h = Math.floor(b.ph / PI);
    if (h !== b.half) (b.half = h), bus.emit('sfx', { k: h % 2 ? 'sao' : 'creak', v: 0.8 });
  }
  const k = min(1, dt * 3);
  b.pole.rotation.x = b.stoop > 0.5 ? -1.45 : -(TILT + (go ? 0.22 * sin(b.ph - 1.2) : 0));
  b.pole.position.y = STERN + 1 + (go ? max(0, -sin(b.ph)) * 0.3 : 0);
  b.yaw += ((go ? sin(b.ph - 0.6) * 0.03 : 0) - b.yaw) * k;
  b.roll += ((go ? sin(b.ph + 0.4) * 0.014 : 0) - b.roll) * k;
  b.lean = go ? -max(0, sin(b.ph)) * 0.16 : 0;
  // 橋
  const m = 1.4 + r.v * 0.05,
    me = r.phase === 'go' && bridge(b.L, b.z + r.dir * 0.6, m),
    soon = r.phase === 'go' && !me && bridge(b.L, b.z + r.dir * (m + 4 + r.v * 1.1), m + 2 + r.v * 0.6);
  b.stoop += ((bridge(b.L, b.z - r.dir * 2.7, m) ? 1 : 0) - b.stoop) * min(1, dt * 6);
  if (soon && !r.said) (r.said = true), r.quiet || tell(SAY.soon[0]);
  if (me && !r.duck && !r.quiet) tell(pick(r.pressed ? SAY.ducked : SAY.duck));
  if (!me && r.duck) (r.pressed = false), (r.said = false);
  r.duck = me;
  const lowView = r.phase === 'go' && bridge(b.L,b.z,9+r.v*.45);
  r.bridgeView = (r.bridgeView || 0) + (+lowView-(r.bridgeView || 0))*min(1,dt*4);
  duckBtn.hidden = !(soon || me) || !!r.pressed;
  r.up += ((me || r.pressed ? DUCK : SIT) - r.up) * min(1, dt * (r.pressed ? 6 : 9));
  place(b);
  // 目の場所
  const s = spot(0, FLOOR, -0.55, V);
  if (r.phase === 'board') {
    const u = min(1, r.t / 0.9),
      e = u * u * (3 - 2 * u);
    eye.x = r.from[0] + (s.x - r.from[0]) * e;
    eye.z = r.from[2] + (s.z - r.from[2]) * e;
    eye.y = r.from[1] + (s.y - r.from[1]) * e + sin(PI * u) * 0.5;
    eye.up = 1.6 + (SIT - 1.6) * e;
    const y = (r.dir < 0 ? 0 : PI) + b.h;
    eye.yaw += Math.atan2(sin(y - eye.yaw), cos(y - eye.yaw)) * min(1, dt * 5);
    eye.pitch += (0 - eye.pitch) * min(1, dt * 4);
    if (u === 1) (r.phase = 'wait'), (r.t = 0), r.opt.first && tell(r.opt.first);
  } else {
    eye.x = s.x;
    eye.z = s.z;
    eye.y = s.y;
    eye.up = r.up;
    if (r.h != null) eye.yaw += Math.atan2(sin(b.h - r.h), cos(b.h - r.h)); // 舟が曲がれば、目も一緒に回る
    r.h = b.h;
    if (r.phase === 'wait' && r.t > (r.opt.first ? 2.4 : 1.2)) (r.phase = 'go'), (r.t = 0), r.quiet || tell(pick(SAY.go));
    if (r.phase === 'go' && left < 0.3) return (delete b.h, land(r.to.bank));
  }
  if (line.textContent && performance.now() > sayTo) line.textContent = '';
  text.hidden = text.nextElementSibling.hidden = r.phase !== 'go';
  box.hidden = text.hidden && !line.textContent;
  text.textContent = `${r.to.name}まで　あと${left < 950 ? Math.round(left / 10) * 10 + 'm' : (left / 1000).toFixed(1) + 'km'}`;
  fastBtn.setAttribute('aria-pressed', r.fast);
  skipBtn.hidden = left < 120;
  offBtn.hidden = !!r.opt.kept || left < 25 || b.z > KAMO;
}
export const hush = (v) => R && (R.quiet = v); // 若君が話している間、船頭は黙っている
export const hurry = () => R && (R.fast = true);
export const info = () => ({ near: near?.S.name || null, boats: boats.map((b) => [b.L.name, b.S.name, +b.z.toFixed(1), b.o.visible]), ride: R && { phase: R.phase, z: +R.b.z.toFixed(1), to: R.to.name, z1: R.z1, v: +R.v.toFixed(1), fast: R.fast, duck: R.duck, up: +R.up.toFixed(2) } });
