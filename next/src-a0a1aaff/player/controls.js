import { saves } from '../core/save.js';
import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from '../core/core.js';
import { $ } from '../core/core.js';
import { VIEWS, GATE_S } from '../core/ledger.js';
import { bodyScale, shelter } from '../world/shinden.js';
import { move } from '../world/solid.js';
import { kind } from '../core/yobina.js';
import { pace } from './soju.js';
import * as bus from '../core/bus.js';
/* 見る場所・歩く・見回す・眺める */
export const eye = { x: 0, z: 0, yaw: 0, pitch: 0 },
  view = { name: '', zoom: 0, zoomTo: 0 };
export const LOOK = { inv: saves.getItem('heian2-look') === '1' };
export const setLook = (v) => ((LOOK.inv = v), saves.setItem('heian2-look', v ? '1' : '0'));
const keys = {},
  stick = { x: 0, y: 0 };
export function go(name) {
  view.name = name;
  for (const k of ['y', 'walk', 'fly', 'ride', 'tour', 'hover', 'step', 'rush', 'rushTo', 'pose']) delete eye[k];
  Object.assign(eye, VIEWS[name]);
  view.zoomTo = 0;
  document.querySelectorAll('[data-go]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.go === name));
  $('stick').hidden = !eye.walk;
}
export function gaze() {
  view.zoomTo = view.zoomTo ? 0 : 1;
  if (view.zoomTo && !eye.fly) {
    eye.yaw = PI - Math.atan2(-eye.x, GATE_S - eye.z) * -1;
    eye.pitch = eye.walk ? 0.004 : -0.008;
  }
} // 羅城門のほうへ寄る
document.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => go(b.dataset.go)));
$('gaze').onclick = gaze;
{
  let last = null;
  const c = $('view');
  c.onpointerdown = (e) => {
    last = [e.clientX, e.clientY];
    c.setPointerCapture(e.pointerId);
  };
  c.onpointermove = (e) => {
    if (!last) return;
    // 指では景色をつかんで動かし、マウスでは見たい方へ動かす（今の版の lookSign と同じ）。☰ で逆にできる
    const s = 0.0034 * lerp(1, 0.3, view.zoom) * (e.pointerType === 'mouse' ? -1 : 1) * (LOOK.inv ? -1 : 1);
    eye.yaw += (e.clientX - last[0]) * s;
    eye.pitch = clamp(eye.pitch + (e.clientY - last[1]) * s, -1.2, 1.1);
    last = [e.clientX, e.clientY];
  };
  c.onpointerup = c.onpointercancel = () => (last = null);
  const k = $('stick'),
    n = k.firstElementChild,
    set = (e) => {
      const b = k.getBoundingClientRect();
      let x = ((e.clientX - b.x) / b.width) * 2 - 1,
        y = ((e.clientY - b.y) / b.height) * 2 - 1;
      const l = max(1, hypot(x, y));
      stick.x = x / l;
      stick.y = y / l;
      n.style.transform = `translate(${stick.x * 34}px,${stick.y * 34}px)`;
    };
  k.onpointerdown = (e) => {
    k.setPointerCapture(e.pointerId);
    set(e);
  };
  k.onpointermove = (e) => {
    if (k.hasPointerCapture(e.pointerId)) set(e);
  };
  k.onpointerup = k.onpointercancel = () => {
    stick.x = stick.y = 0;
    n.style.transform = '';
  };
  addEventListener('keydown', (e) => {
    if (e.target.tagName !== 'INPUT') keys[e.code] = 1;
  });
  addEventListener('keyup', (e) => (keys[e.code] = 0));
  addEventListener('blur', () => {
    for (const q in keys) keys[q] = 0;
  });
}
export function tick(dt) {
  view.zoom += (view.zoomTo - view.zoom) * min(1, dt * 1.6);
  if (eye.fly && !eye.tour) {
    // tour＝空の旅（story/tabi.js）が動かす
    eye.z -= dt * 26 * cos(eye.yaw);
    eye.x -= dt * 26 * sin(eye.yaw);
  }
  const f = (keys.KeyW || keys.ArrowUp || 0) - (keys.KeyS || keys.ArrowDown || 0) - stick.y,
    s = (keys.KeyD || keys.ArrowRight || 0) - (keys.KeyA || keys.ArrowLeft || 0) + stick.x;
  const shift = !!(keys.ShiftLeft || keys.ShiftRight),
    held = hypot(stick.x, stick.y) > 0.93 || (shift && !!(f || s));
  eye.down = shift; // 飛んでいる間は、急いで降りる（tobu.js）
  if (eye.wheel?.(clamp(f, -1, 1), clamp(s, -1, 1), !!(stick.x || stick.y))) return void ((full = 0), (eye.rush = false)); // 自動で進んでいる間の舵（yubi.js）
  // Shift で、スキップ。棒をいっぱいに倒し続けるか、Shift のまま進み続けると、2秒で浮いて走り、4.5秒で全速になる
  full = held && !eye.room ? full + dt * (eye.y != null && eye.step ? 3 : 1) : 0; // 屋根の上は短いので、早く速くなる
  eye.rush = full > 2;
  if (!(eye.walk || eye.room) || eye.ride || eye.dizzy || eye.pop || !(f || s)) return void (go_ = null); // dizzy＝ぶつかって、よろけている（butsukaru.js）
  // ride＝舟の上（story/fune.js）
  const v = eye.room ? 4.2 : pace(eye.hover ? (full > 4.5 ? 3 : 2) : shift ? 1 : 0), // 歩く・スキップ・浮いて走る（六輪）・全速（soju.js）
    w = [(-sin(eye.yaw) * f + cos(eye.yaw) * s) * v, (-cos(eye.yaw) * f - sin(eye.yaw) * s) * v],
    k = min(1, dt * (eye.hover ? 3.5 : 12));
  go_ = go_ ? [go_[0] + (w[0] - go_[0]) * k, go_[1] + (w[1] - go_[1]) * k] : eye.hover ? w.map((q) => q * 0.3) : w; // 速いほど、向きも速さもなめらかに替わる
  const [dx, dz] = go_.map((q) => q * dt);
  if (eye.room) eye.room.move(dx * 0.7, dz * 0.7); // 部屋の中（story/yado.js）
  else if (eye.step) eye.step(eye, dx, dz); // 飛んでいる間・屋根の上（tobu.js）
  else {
    const [x, z] = [eye.x, eye.z];
    move(eye, dx, dz, 0.3 * bodyScale(shelter(eye)));
    // 走っていて、正面から当たった（斜めに当たった時は、壁に沿ってすべる）
    const fast = eye.hover;
    if (fast && ran > 0.5 && hypot(eye.x - x, eye.z - z) < hypot(dx, dz) * 0.3) (ran = 0), bus.emit('butsukaru', { x, z, go: go_ }), (go_ = null);
    ran = fast ? ran + dt : 0;
  }
}
let full = 0; // 棒をいっぱいに倒している秒
let go_ = null; // いまの勢い [x, z]（m/秒）
let ran = 0; // 走り続けている秒
