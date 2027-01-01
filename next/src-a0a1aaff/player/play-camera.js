// 遊びの対象と、手前に立つロボットを同じ画面に入れる。
import { THREE } from '../core/core.js';
const { Vector3, MathUtils } = THREE;
const position = new Vector3(), local = new Vector3(), direction = new Vector3();
const view = new THREE.PerspectiveCamera();
const settings = {
  yumi: [7.2, 2.6, 2.7, 37, 1.2],
  kemari: [4, 1.9, 2.7, 45, .4],
  koma: [3.1, 1.6, 2.5, 42, .7],
  fish: [5, 2.3, 2.8, 44, .7],
  tako: [7, 1.7, 2.8, 47, 1],
  sugo: [2.6, 1.4, 2.5, 47, .65],
};
let active;
export const current = () => active;
export function play(game, x, y, z, panel) {
  active = { game, x, y, z, panel };
}
export function end(game) {
  if (active?.game === game) active = null;
}
export function frame(cam, eye, feet, bodyHeight, ground) {
  const { game, x, y, z, panel } = active;
  const [back, side, up, startFov, targetSize] = settings[game];
  local.set(x - eye.x, 0, z - eye.z);
  if (local.lengthSq() < .25) local.set(-Math.sin(eye.yaw), 0, -Math.cos(eye.yaw));
  local.normalize();
  const portrait = cam.aspect < 1, s = side * (portrait ? .72 : 1);
  position.set(eye.x - local.x * back - local.z * s, feet + up, eye.z - local.z * back + local.x * s);
  position.y = Math.max(position.y, ground(position.x, position.z) + .55);

  view.position.copy(position);
  view.rotation.order = 'YXZ';
  const radius = game === 'yumi' ? 1.65 : 1.15;
  const height = game === 'yumi' ? Math.max(4,bodyHeight) : bodyHeight;
  const points = [];
  for (const dx of [-radius,radius]) for (const dz of [-radius,radius])
    points.push([eye.x+dx,feet,eye.z+dz],[eye.x+dx,feet+height,eye.z+dz]);
  points.push([x-targetSize,y-targetSize,z],[x+targetSize,y+targetSize,z]);
  // fit in camera space, leaving the measured control panel below the image
  let left = Infinity, right = -Infinity;
  for (const [px, , pz] of points) {
    let a = Math.atan2(position.x - px, position.z - pz);
    if (left !== Infinity) a = left + Math.atan2(Math.sin(a-left), Math.cos(a-left));
    left = Math.min(left, a); right = Math.max(right, a);
  }
  const yaw = (left + right) / 2;
  view.rotation.set(0, yaw, 0);
  view.updateMatrixWorld();
  let bottom = Infinity, top = -Infinity;
  for (const point of points) {
    const p = view.worldToLocal(direction.set(...point));
    const a = Math.atan2(p.y, -p.z);
    bottom = Math.min(bottom, a); top = Math.max(top, a);
  }
  const panelRatio = panel?.hidden ? 0 : (panel?.getBoundingClientRect().height || 0) / innerHeight;
  const cleared = Math.max(.52, 1 - Math.min(.44, panelRatio) - .05);
  const vertical = Math.max(0, top - bottom) / cleared;
  const horizontal = 2 * Math.atan(Math.tan((right-left)/2) / Math.max(.2, cam.aspect)) * 1.25;
  const fov = Math.min(100, Math.max(startFov, MathUtils.radToDeg(Math.max(vertical, horizontal)) * 1.13));
  cam.position.copy(position);
  cam.rotation.set((top + bottom) / 2 - MathUtils.degToRad(fov) * (1-cleared) / 2, yaw, 0, 'YXZ');
  cam.fov = fov;
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
}
