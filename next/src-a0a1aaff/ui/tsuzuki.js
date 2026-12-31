import { saves } from '../core/save.js';
import * as controls from '../player/controls.js';
/* 続きから：前に歩いていた所と向きを覚えておき、次に開いた時はそこから始める（今の版の heianSaveResume・heianResumeWalk）
   覚えるのは、自分の足で地面を歩いている間だけ。楼上や空から眺めて終えた時は、いつもの楼上から始める。日と刻は clock.js が覚えている */
const KEY = 'heian2-tsuzuki',
  Q = new URLSearchParams(location.search),
  OFF = Q.has('still') || Q.get('opening') === '1'; // 絵を撮る時と、始まりの場面を見直す時は使わない
const { eye, view } = controls;
let last = 0;
const save = () => {
  if (OFF || document.body.classList.contains('hajimari')) return;
  if (!eye.walk) {
    if (view.name === '楼上' || view.name === '空') saves.removeItem(KEY);
    return;
  }
  // 遊び・乗り物・部屋・屋根の上にいる間は、その前の所を残す
  if (eye.room || eye.fly || eye.ride || eye.tour || eye.hover || eye.y != null || document.body.classList.contains('playing') || document.body.classList.contains('riding')) return;
  saves.setItem(KEY, JSON.stringify({ x: +eye.x.toFixed(2), z: +eye.z.toFixed(2), yaw: +eye.yaw.toFixed(3) }));
};
export function start() {
  if (OFF) return false;
  try {
    const s = JSON.parse(saves.getItem(KEY));
    if (!s || ![s.x, s.z, s.yaw].every(Number.isFinite)) return false;
    controls.go('大路');
    Object.assign(eye, { x: s.x, z: s.z, yaw: s.yaw });
    // 見学地点のリンクには見上げ・見下ろしの角度と画角も入る。
    if (Number.isFinite(s.pitch)) eye.pitch = Math.max(-1.2, Math.min(1.1, s.pitch));
    if (Number.isFinite(s.fov)) eye.fov = Math.max(25, Math.min(90, s.fov));
    return true;
  } catch {
    return false;
  }
}
let ready = false;
export const watch = () => (ready = true); // 始めの置き方が済んでから覚え始める
export function tick(now) {
  if (ready && now - last > 4000) (last = now), save();
}
addEventListener('pagehide', () => ready && save());
document.addEventListener('visibilitychange', () => ready && document.hidden && save());
