import { THREE, sin, cos, min, max, abs, hypot, PI } from '../core/core.js';
import * as bus from '../core/bus.js';
import { scene } from '../presentation/scatter.js';
import { Y } from '../world/terrain.js';
import { openAt } from '../world/water.js';
import { floorAt, wallAt, move } from '../world/solid.js';
import * as yane from '../world/yane.js';
import * as talk from '../story/talk.js';
import * as voices from '../story/voices.js';
import * as sugata from './sugata.js';
import * as rou from './rou.js';
import * as leap from './leap.js';
import { footing, slope, STEP } from './tobu.js';
import { STEP as RIDGE, ahead as beyond } from './tobiishi.js';
/* 土蜘蛛の脚：壁に向かって進み続けると、壁を登る。軒の下では軒裏を伝って縁へ出て、屋根へ上がる。屋根の上は歩ける
   屋根の縁から出ると、糸にぶら下がって降りる。「跳ぶ」で、低い塀や縁側は飛び越える
   速さは今の版の HEIAN_ROBOT_TUNE.spider（登り 5.8m/秒、糸 8m/秒）。町の人は、怖がって道を空ける（HEIAN_SPIDER_FEAR） */
const UP = 5.8,
  DOWN = 8,
  TALL = 1.7, // 平たい体なので、鉄の童より低い
  ROPE = 8, // これより深い所へは糸で、浅い所へは跳んで降りる（今の版の threadDrop）
  JUMP = 7.4,
  G = 13,
  // 今の版の HEIAN_SPIDER_FEAR_LINES
  FEAR = ['土蜘蛛じゃ、道を空けよ！', 'ひっ、六つ脚が来るぞ', '近寄るな、逃げよ！'];
let C = null, // 地面にいない間 { m: 'wall' | 'eave' | 'roof' | 'drop' | 'air', y, vy, d: [x, z] 壁の向き, top }
  DT = 0.016,
  push = 0,
  T = 0,
  eyeNow = null,
  thread = null,
  best = 0,
  told = 0;
export const state = () => C;
const way = leap.pace();
const can = () => eyeNow && !rou.on() && sugata.kumo() && eyeNow.walk && !eyeNow.room && !eyeNow.ride && !talk.isOpen() && !document.body.matches('.playing,.riding,.indoors');

const ui = document.createElement('div');
ui.innerHTML = `<style>#haneru{position:fixed;right:calc(32px + env(safe-area-inset-right));bottom:calc(262px + env(safe-area-inset-bottom));width:84px;height:84px;padding:0;border-radius:50%;font-size:19px;touch-action:none;z-index:3;background:rgba(168,62,30,.95)}#haneru[hidden]{display:none}</style><button id="haneru" hidden>跳ぶ</button>`;
document.body.append(ui);
const btn = ui.querySelector('#haneru');
btn.onpointerdown = (e) => (e.preventDefault(), jump());
addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat || e.target.tagName === 'INPUT' || !can()) return;
  e.preventDefault();
  document.activeElement?.tagName === 'BUTTON' && document.activeElement.blur();
  jump();
});
export function jump() {
  if (!can() || (C && C.m !== 'roof' && C.m !== 'wall')) return;
  const eye = eyeNow;
  if (!yane.ready(eye.x, eye.z)) return;
  if (C?.m === 'wall') return (C.m = 'drop'), rope(); // 壁では、糸で降りる
  C = { m: 'air', y: C ? C.y : Y(eye.x, eye.z) + floorAt(eye.x, eye.z), vy: JUMP, d: null, s: C?.s, slide: way.push() }; // 動いている間は、その向きへ跳ぶ
  bus.emit('sfx', { k: 'kumo.haneru' });
}
// 指した所へ跳ぶ（yubi.js）
export function jumpTo(eye, p, L = null) {
  eyeNow = eye;
  if (!can() || (C && !/roof|wall|eave/.test(C.m))) return false;
  const y = footY(eye);
  if (!yane.ready(p.x, p.z) || (!L && !leap.reach(eye, y, p))) return false; // L＝届く弧を、呼ぶ側で計算してある
  C = { m: 'air', y, vy: 0, d: null, s: C?.s, leap: L || leap.arc(eye, y, p, [], leap.HEAVY) };
  bus.emit('sfx', { k: 'kumo.haneru' });
  return true;
}
// 登る壁が無い所（門の通り道など）：軒先へ糸をかけて、体を巻き上げ、屋根 p の縁へ乗る。eye は軒の外に立っている
export function reel(eye, p) {
  eyeNow = eye;
  if (!can() || (C && C.m !== 'roof')) return false;
  C = { m: 'reel', y: footY(eye), vy: 0, d: null, to: p, s: C?.s }; // 塔では、下の層の屋根の上からも、上の層へ糸をかける
  rope();
  C.anchor = p.y + 0.9;
  return true;
}
// 押した壁の、その高さまで登って、とどまる。q＝{ d 壁の向き, x, z, y }。壁ぎわの地面か、同じ壁の上から
export function cling(eye, q) {
  eyeNow = eye;
  if (!can() || (C && !(C.m === 'wall' && C.d[0] === q.d[0] && C.d[1] === q.d[1]))) return false;
  if (!C) {
    const y = footY(eye);
    C = { m: 'wall', y, d: q.d, s: undefined, base: y, go: 0.2 };
    bus.emit('deed', { k: 'noboru' });
  }
  C.to = q;
  C.hold = false;
  return true;
}
// 押した軒裏へ、真下から糸で上がって、さかさに張りつく
export function hang(eye, u) {
  eyeNow = eye;
  if (!can() || C) return false;
  const y = footY(eye);
  C = { m: 'reel', y, vy: 0, d: null, eave: u - TALL * 0.6 - 0.02 };
  rope();
  C.anchor = u;
  return true;
}
export const still = () => !!C?.hold; // 押した所に着いて、とどまっている
// 壁を、横とたてに伝う
function crawl(dt, eye) {
  const q = C.to,
    [a, b] = [abs(C.d[1]), abs(C.d[0])], // 壁に沿う向き
    s = (q.x - eye.x) * a + (q.z - eye.z) * b,
    v = UP * 1.4 * dt,
    u = yane.under(eye.x, eye.z);
  let h = q.y - C.y;
  if (u != null && C.y < u) h = min(h, u - TALL * 0.6 - 0.05 - C.y);
  const L = hypot(s, h),
    k = L > v ? v / L : 1,
    x = eye.x + a * s * k,
    z = eye.z + b * s * k,
    held = [0.5, 0.8, 1.1].some((r) => yane.solid(x + C.d[0] * r, z + C.d[1] * r, C.y + 0.3, C.y + 1.1));
  const slid = abs(s) > 0.02 && held && clear(x, z, C.y);
  if (slid) (eye.x = x), (eye.z = z);
  C.y += h * k;
  C.go = 0.2;
  if (abs(h) < 0.03 && (abs(s) < 0.05 || !slid)) (C.to = null), (C.hold = true);
}
// 跳んでいる間に押した：同じ向きなら、弧のまま速くなる。違う向きなら、そちらへ勢いを替える
export function dash(ux, uz, v) {
  if (C?.m !== 'air') return;
  const L = C.leap;
  if (L) {
    const dx = L.to.x - L.x,
      dz = L.to.z - L.z,
      d = hypot(dx, dz) || 1;
    if ((dx * ux + dz * uz) / d > 0.6) return void (L.T = max(L.T * 0.6, d / 34));
    loosen();
  }
  const k = max(v * 0.8, 9);
  C.slide = [ux * k, uz * k];
  C.vy = max(C.vy, 2);
  bus.emit('sfx', { k: 'kumo.haneru' });
}
// 弧の途中で、行き先を替える
export function loosen() {
  if (!C?.leap) return;
  const q = leap.loose(C.leap);
  Object.assign(C, { leap: null, vy: q.vy, slide: q.go });
}
export const footY = (eye) => (C ? C.y : ground(eye.x, eye.z));
const clear = (x, z, y) => {
  for (const [a, b] of [[0, 0], [0.32, 0], [-0.32, 0], [0, 0.32], [0, -0.32]]) if (yane.solid(x + a, z + b, y + STEP, y + TALL)) return false;
  return true;
};
// 向かっている壁の向き。壁は東西か南北に立っているので、強く押しているほうの軸で調べる
function wallDir(x, z, dx, dz, y) {
  const s = [Math.sign(dx), Math.sign(dz)],
    L = hypot(dx, dz) || 1,
    list = abs(dx) > abs(dz) ? [0, 1] : [1, 0];
  for (const i of list) {
    const d = i ? [0, s[1]] : [s[0], 0];
    if (abs(i ? dz : dx) / L < 0.55) continue;
    for (const a of [0.45, 0.7, 0.95, 1.2]) {
      const px = x + d[0] * a,
        pz = z + d[1] * a,
        t = yane.top(px, pz);
      if (t != null && t > y + STEP && (y == null || yane.solid(px, pz, y + STEP, y + TALL))) return d;
    }
  }
  return null;
}
// 押している先に屋根があるか。[登りきる高さ, そこまで]。壁の上には屋根がかぶさっているので、手前から順に見る。降り立つ所（0.2m先）が一段高ければ、その高さまで登る
const ahead = (x, z, d) => {
  for (let a = 0.35; a < 1.4; a += 0.25) {
    const t = yane.top(x + d[0] * a, z + d[1] * a);
    if (t != null) return [max(t, yane.top(x + d[0] * (a + 0.2), z + d[1] * (a + 0.2)) ?? t), a];
  }
  return null;
};
// 正面はあいているのに、体の横がすれて進めない時：少し横へずれる
function slip(eye, dx, dz, L) {
  const ok = (x, z) => (C ? clear(x, z, C.y) : ![[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].some(([a, b]) => wallAt(x + a, z + b)) && abs(ground(x, z) - ground(eye.x, eye.z)) < 0.2);
  for (const s of [0.2, -0.2, 0.4, -0.4, 0.7, -0.7]) {
    const x = eye.x - (dz / L) * s,
      z = eye.z + (dx / L) * s;
    if (!ok(x, z) || !ok(x + (dx / L) * 0.3, z + (dz / L) * 0.3)) continue;
    const k = min(1, L / abs(s));
    return (eye.x += (x - eye.x) * k), (eye.z += (z - eye.z) * k);
  }
}
// 歩いて上がれない高さの段（基壇・縁）は脚で登り、細い溝は跳び越える。広い水は越えない
const ground = (x, z) => Y(x, z) + floorAt(x, z);
function over(eye, dx, dz) {
  const L = hypot(dx, dz),
    y = ground(eye.x, eye.z),
    i = abs(dx) > abs(dz) ? [0, 1] : [1, 0];
  for (const k of i) {
    const d = k ? [0, Math.sign(dz)] : [Math.sign(dx), 0];
    if (abs(k ? dz : dx) / L < 0.55) continue;
    const at = (a) => [eye.x + d[0] * a, eye.z + d[1] * a];
    for (const a of [0.45, 0.7, 0.95]) {
      const p = at(a),
        q = at(a + 0.4);
      if (wallAt(...p)) {
        // ひざより低い欄干や柵は、跳び越える
        const t = yane.top(...p);
        if (t == null || t - y > STEP || openAt(...p)) break;
        for (let b = a + 0.3; b < 2.4; b += 0.2) if (!wallAt(...at(b)) && !wallAt(...at(b + 0.35)) && abs(ground(...at(b)) - y) < 1) return { m: 'air', y, vy: 4.2, d: null, hop: [d[0], d[1], b + 0.3] };
        break;
      }
      const h = ground(...p);
      if (h - y > STEP * 0.6 && h - y < 4 && !wallAt(...q)) return { m: 'wall', y, d, ledge: h, far: a + 0.35 };
      if (y - h > 0.2 && y - h < 5 && !wallAt(...q)) return { m: 'air', y, vy: 1.6, d: null, hop: [d[0], d[1], a + 0.45] }; // 縁から飛び降りる
    }
    if (!openAt(...at(0.4)) && !openAt(...at(0.65))) continue;
    for (let a = 0.9; a < 3.2; a += 0.2) {
      if (openAt(...at(a)) || wallAt(...at(a)) || wallAt(...at(a + 0.35))) continue;
      if (abs(ground(...at(a)) - y) < 1) return { m: 'air', y, vy: 4.2, d: null, hop: [d[0], d[1], a + 0.3] };
      break;
    }
  }
  return null;
}
function climb(eye, dx, dz) {
  const along = dx * C.d[0] + dz * C.d[1],
    L = hypot(dx, dz);
  if (along < -0.4 * L) return (C.m = 'drop'), rope(); // 引き返すと、糸で降りる
  if (along < 0.4 * L && C.ledge == null) {
    // 横へ伝う
    const x = eye.x + dx * 0.6,
      z = eye.z + dz * 0.6;
    if (clear(x, z, C.y) && ahead(x, z, C.d)) (eye.x = x), (eye.z = z);
    return;
  }
  const u = yane.under(eye.x, eye.z),
    v = UP * DT;
  C.go = 0.2;
  if (C.ledge != null) {
    if (C.y < C.ledge) return void (C.y = min(C.ledge, C.y + v));
    eye.x += C.d[0] * C.far;
    eye.z += C.d[1] * C.far;
    return off(eye);
  }
  if (u != null && C.y < u && C.y + TALL * 0.6 + v > u) {
    // 軒裏：縁まで、外へ伝う
    C.m = 'eave';
    C.y = max(C.y, u - TALL * 0.6 - 0.02);
    eye.x -= C.d[0] * v * 0.7;
    eye.z -= C.d[1] * v * 0.7;
    C.out = 1;
    return;
  }
  C.m = 'wall';
  // 軒先まで出て、足もとの屋根の高さまで登った
  const own = yane.top(eye.x, eye.z);
  if (own != null && C.y > C.base + 0.2 && own > C.y - 0.05 && own - C.y < STEP) return (C.y = own), (C.m = 'roof'), (C.d = null);
  const a = ahead(eye.x, eye.z, C.d);
  if (!a) return (C.m = 'drop'), rope();
  if (C.y < a[0] - 0.04) return void (C.y += min(v, a[0] - C.y));
  eye.x += C.d[0] * (a[1] + 0.2);
  eye.z += C.d[1] * (a[1] + 0.2);
  C.m = 'roof';
  C.d = null;
  bus.emit('sfx', { k: 'kumo.ashi' });
}
export function step(eye, dx, dz) {
  if (C?.m === 'eave' && C.hold) return (C.m = 'drop'), (C.hold = false), rope(); // 軒裏からは、糸で降りる
  if (C && (C.m === 'wall' || C.m === 'eave')) return (C.to = null), (C.hold = false), climb(eye, dx, dz);
  if (C?.hop || C?.leap || C?.m === 'reel') return;
  if (C?.m === 'air') C.fed = true;
  const want = hypot(dx, dz),
    x0 = eye.x,
    z0 = eye.z;
  if (!C) move(eye, dx, dz);
  else {
    const k = C.m === 'drop' ? 0.3 : 1,
      n = Math.ceil((want * k) / 0.25) || 1,
      stuck = !clear(eye.x, eye.z, C.y),
      // 屋根の上では、棟や谷の段を、止まらずに乗り越える
      ridge = (x, z) => {
        const t = C.m === 'roof' ? yane.top(x, z) : null;
        return t != null && abs(t - C.y) <= RIDGE ? t : null;
      },
      ok = (x, z) => stuck || ridge(x, z) != null || clear(x, z, C.y);
    for (let i = 0; i < n; i++) {
      const px = eye.x,
        pz = eye.z,
        x = eye.x + (dx * k) / n,
        z = eye.z + (dz * k) / n;
      if (ok(x, z)) (eye.x = x), (eye.z = z);
      else if (ok(x, eye.z)) eye.x = x;
      else if (ok(eye.x, z)) eye.z = z;
      else break;
      if (C.m === 'roof') {
        const g = ridge(eye.x, eye.z) ?? footing(eye.x, eye.z, C.y)[0];
        if (eye.keep && g < C.y - STEP && ridge(eye.x, eye.z) == null) {
          // 屋根づたいの道をたどっている間は、縁から降りない。跳ぶのは yubi.js が決める
          (eye.x = px), (eye.z = pz);
          break;
        }
        if (g < C.y - STEP && ridge(eye.x, eye.z) == null) {
          const v = want / DT,
            q = v > 6 && beyond({ x: px, z: pz }, C.y, dx / want, dz / want, v);
          if (q) {
            // ダッシュのまま縁まで来たら、向こうの屋根へ跳び移る
            (eye.x = px), (eye.z = pz);
            jumpTo(eye, q.to, q.L);
            break;
          }
          if (C.y - g < ROPE && want) {
            // 浅い所へは、跳び降りる
            Object.assign(C, { m: 'air', vy: 2.2, fed: false, slide: [(dx / want) * max(4.5, v * 0.8), (dz / want) * max(4.5, v * 0.8)] }); // 走っていた勢いを残す
            break;
          }
          C.m = 'drop'; // 縁から、糸で降りる。体の幅のぶん、軒から離れる
          for (let j = 0; j < 7 && want; j++) {
            const a = eye.x + (dx / want) * 0.25,
              b = eye.z + (dz / want) * 0.25;
            if (!clear(a, b, C.y)) break;
            (eye.x = a), (eye.z = b);
          }
          rope();
          break;
        }
        C.y = g;
      }
    }
  }
  // 進めずに押し続けたら、壁に取りつく
  const got = hypot(eye.x - x0, eye.z - z0);
  if (want > 0.001 && got < want * 0.45 && !eye.keep && C?.m !== 'drop' && yane.ready(eye.x, eye.z)) {
    const y = C ? C.y : Y(eye.x, eye.z) + floorAt(eye.x, eye.z),
      d = wallDir(eye.x, eye.z, dx, dz, y);
    const o = !d && !C && over(eye, dx, dz);
    push = d || o ? push + DT : 0;
    if (!d && !o && got < want * 0.2) slip(eye, dx, dz, want);
    if (o && push > 0.12) {
      push = 0;
      C = { ...o, base: y, go: 0.2 };
      return bus.emit('sfx', { k: o.hop ? 'kumo.haneru' : 'kumo.ashi' });
    }
    if (push > 0.22) {
      push = 0;
      C = { m: 'wall', y, d, s: C?.s, base: y, go: 0.2 };
      bus.emit('sfx', { k: 'kumo.ashi' });
      bus.emit('deed', { k: 'noboru' });
    }
  } else push = 0;
}
// 糸
function rope() {
  if (!thread) {
    thread = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 6), new THREE.MeshBasicMaterial({ color: 0xf2efe6, transparent: true, opacity: 0.8 }));
    scene.add(thread);
  }
  C.anchor = C.y + 0.6;
  C.vy = 0;
  bus.emit('sfx', { k: 'kumo.ito' });
}
function off(eye) {
  if (C?.quiet) talk.pause(false);
  delete eye.y;
  C = null;
}
export function tick(dt, eye) {
  eyeNow = eye;
  DT = dt = min(dt, 0.1);
  T += dt;
  way.tick(eye, dt);
  const ok = can();
  btn.hidden = !ok;
  if (!sugata.kumo() || !eye.walk || eye.room || eye.ride || rou.on()) {
    if (eye.step === step) delete eye.step, delete eye.low, off(eye);
    C = null;
    if (thread) thread.visible = false;
    return;
  }
  if (eye.step !== step) {
    if (C) off(eye); // 場所のボタンで飛んだ時
    if (!eye.step) eye.step = step;
    eye.low = true;
  }
  yane.warm(eye.x, eye.z);
  scare(eye);
  if (thread) thread.visible = false;
  if (!C) return;
  if (C.leap) {
    const end = leap.along(C.leap, dt, eye);
    C.y = C.leap.now;
    C.vy = C.leap.vy;
    if (end) {
      const [g, roof] = footing(eye.x, eye.z, C.y + 0.3);
      bus.emit('sfx', { k: 'kumo.ochiru', v: 1 });
      if (!roof) return off(eye);
      Object.assign(C, { leap: null, m: 'roof', y: g, vy: 0 });
    }
  } else if (C.m === 'air') {
    if (!C.fed && C.slide) {
      const x = eye.x + C.slide[0] * dt,
        z = eye.z + C.slide[1] * dt;
      if (clear(x, z, C.y)) (eye.x = x), (eye.z = z);
    }
    C.fed = false;
    C.vy -= G * dt;
    let y = C.y + C.vy * dt;
    if (C.hop?.[2] > 0) {
      const k = min(C.hop[2], 5.6 * dt); // 溝を越える
      eye.x += C.hop[0] * k;
      eye.z += C.hop[1] * k;
      C.hop[2] -= k;
    }
    const u = yane.under(eye.x, eye.z);
    if (C.vy > 0 && u != null && C.y + 1 < u && y + TALL > u) (y = max(C.y, u - TALL)), (C.vy = 0);
    const [g, roof] = footing(eye.x, eye.z, C.y);
    if (C.vy <= 0 && y <= g) {
      y = g;
      bus.emit('sfx', { k: 'kumo.ochiru', v: min(1, -C.vy / 9) });
      if (!roof || y - ground(eye.x, eye.z) < 0.2) return off(eye);
      C.m = 'roof';
      C.hop = null;
    }
    C.y = y;
  } else if (C.m === 'reel') {
    const up = C.eave ?? C.to.y + 0.5;
    C.vy = min(DOWN * 0.8, C.vy + dt * 9);
    C.y = min(up, C.y + C.vy * dt);
    if (C.eave != null && C.y >= up - 0.01) {
      Object.assign(C, { m: 'eave', y: C.eave, hold: true, go: 0, d: [sin(eye.yaw + PI), cos(eye.yaw + PI)] });
    } else if (C.y >= up - 0.01) {
      const p = C.to,
        y = C.y;
      C = { m: 'air', y, vy: 0, d: null, s: y, leap: leap.arc(eye, y, p, [], { ...leap.HEAVY, wait: 0 }) };
    }
  } else if (C.m === 'drop') {
    C.vy = min(DOWN, C.vy + dt * 9);
    const [g, roof] = footing(eye.x, eye.z, C.y);
    C.y = max(g, C.y - C.vy * dt);
    if (C.y <= g + 0.001) {
      bus.emit('sfx', { k: 'kumo.ochiru', v: 0.4 });
      if (!roof) return off(eye);
      C.m = 'roof';
    }
  } else if (C.m === 'wall' || C.m === 'eave') {
    if (C.to) crawl(dt, eye);
    if ((C.go -= dt) > 0 && (C.tap = (C.tap || 0) - dt) < 0) (C.tap = 0.13), bus.emit('sfx', { k: 'kumo.ashi', v: 0.5 });
    if (C.y <= ground(eye.x, eye.z) - 0.01 && !wallAt(eye.x, eye.z)) return off(eye);
  } else if (C.m === 'roof' && !footing(eye.x, eye.z, C.y)[1] && !(abs((yane.top(eye.x, eye.z) ?? 1e9) - C.y) <= RIDGE)) return off(eye);
  const h = C.y - Y(eye.x, eye.z);
  C.h = h;
  if (h > best) best = h;
  if (C.m === 'roof' && h > 10 && T > told) (told = T + 90), bus.emit('note', { t: `土蜘蛛の姿で、${Math.round(h)}mの高さの屋根へ登った。` });
  C.s = C.s == null ? C.y : C.m === 'roof' ? C.s + (C.y - C.s) * min(1, dt * 14) : C.y;
  eye.y = C.s;
  eye.low = h < 5;
  if (h > 3) talk.pause(true), (C.quiet = true);
  else if (C.quiet) talk.pause(false), (C.quiet = false);
}
// 糸は、お尻の突起（排気口のコーン）から、かけた所までまっすぐ張る。体を置いたあとに呼ぶ
const A = new THREE.Vector3(),
  E = new THREE.Vector3();
export function silk() {
  if (!thread) return;
  const on = (C?.m === 'drop' || C?.m === 'reel') && sugata.seen() && sugata.tail(A);
  thread.visible = false;
  if (!on) return;
  E.set(A.x, C.anchor, A.z);
  const h = E.y - A.y;
  if (h < 0.15) return;
  thread.visible = true;
  thread.scale.y = h;
  thread.position.set(A.x, A.y + h / 2, A.z);
}
// 体の傾き：壁では頭を上に、軒裏ではさかさに、糸では頭を下に。屋根では、屋根の勾配に合わせる（角度は今の版の heianSpiderSurfaceTilt）
// 屋根に乗っている時の、(x, z) の足もとの高さ。乗っていなければ null（脚を着ける所。sugata.js）
export const foot = () => (C?.m === 'roof' ? (x, z) => footing(x, z, C.y)[0] : null);
export function tilt(eye, yaw) {
  if (C?.m === 'wall') return { p: -1.43, r: 0, x: C.d, yaw: Math.atan2(C.d[0], C.d[1]) };
  if (C?.m === 'eave') return { p: -2.97, r: 0, up: TALL * 0.6, yaw: Math.atan2(C.d[0], C.d[1]) };
  if (C?.m === 'drop') return { p: 1.33, r: 0, up: 0.9 };
  if (C?.m === 'reel') return { p: 1.33, r: 0, up: 0.6 };
  if (C?.m === 'air') return { p: -C.vy * 0.03, r: 0 };
  const y = C ? C.y : Y(eye.x, eye.z) + floorAt(eye.x, eye.z),
    g = (a, b) => (C ? footing(eye.x + a, eye.z + b, C.y)[0] : Y(eye.x + a, eye.z + b) + (wallAt(eye.x + a, eye.z + b) ? y - Y(eye.x, eye.z) : floorAt(eye.x + a, eye.z + b)));
  return slope(yaw, y, g, C ? undefined : 0.6); // 地面では、石段で傾かないように
}
// 町の人が怖がる：声を上げる。脇へよけるのは、素材「人」の頂点シェーダーと body.js の aside()（U.uKumo）
const said = new Map();
let next = 0,
  line = 0;
// 牛車と荷車は、その場で止まる（people/yield.js）。牛飼童が牛をなだめ、離れると、また歩かせる
const OX = [['どう、どう。落ち着け', '止まれ、止まれ。牛が怯えておる', 'こらえよ、動くでないぞ'], ['ほれ、行くぞ', 'もうよいぞ。さあ、歩め', 'やれやれ、行ったか']];
let ox = null;
bus.on('kowai', (e) => (ox = { ...e, t: T + 0.4, end: T + 2.5 }));
function calm() {
  if (!ox || T < ox.t) return;
  if (T > ox.end || talk.isOpen()) return (ox = null);
  const p = voices.around().find((q) => (q.who === '牛飼童' || q.who === '人夫') && !q.hidden() && Math.hypot(q.pos().x - ox.x, q.pos().z - ox.z) < 9);
  if (!p) return;
  const l = OX[ox.on ? 0 : 1];
  talk.bubble(p, l[line++ % l.length]);
  said.set(p.key, T + 14);
  next = max(next, T + 2.2);
  ox = null;
}
function scare(eye) {
  calm();
  if (T < next || talk.isOpen() || (C && C.h > 5)) return;
  next = T + 0.7;
  const p = voices.around().find((q) => q.d < 13 && (q.folk || !q.id) && !q.hidden() && !((said.get(q.key) || 0) > T));
  if (!p) return;
  said.set(p.key, T + 14);
  if (said.size > 200) said.clear();
  next = T + 2.2;
  talk.bubble(p, FEAR[line++ % FEAR.length]);
}
// 検査用：その場所の [壁か水か, 地面, 屋根の上, 軒裏]
export const probe = (x, z) => [openAt(x, z) ? '水' : wallAt(x, z) ? '壁' : '', ground(x, z).toFixed(1), yane.top(x, z)?.toFixed(1), yane.under(x, z)?.toFixed(1)].join(',');
export const _put = (eye, y) => ((C = { m: 'air', y, vy: 0, d: null, s: y }), (eye.y = y)); // 検査用：その高さに置く
export const info = () => ({ C: C && { m: C.m, y: +C.y.toFixed(2), h: C.h && +C.h.toFixed(2), d: C.d }, best: +best.toFixed(1), said: said.size });
