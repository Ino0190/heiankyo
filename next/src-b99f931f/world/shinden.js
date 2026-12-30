import { clamp } from '../core/core.js';
import { buildings, estate } from './shinden-bays.js';
export { estate };
export const halls = buildings.filter(h => h.sx !== undefined); // 屋内調度と入邸条件がある棟
export function nearEstate(x, z, radius) {
  return Math.abs(x - estate.x) < radius && Math.abs(z - estate.z) < radius;
}
export function hallDepth(h, x, z) {
  return Math.min(h.w - Math.abs(x - estate.x - h.x), h.d - Math.abs(z - estate.z - h.z));
}
// 軒下を通る間に少しずつ切り替える。屋根の上や飛行中は屋外の大きさ。
export function shelter(eye) {
  if (eye.room) return 1;
  if (!eye.walk || eye.y != null || !nearEstate(eye.x, eye.z, 52)) return 0;
  let depth = -Infinity;
  for (const h of halls) depth = Math.max(depth, hallDepth(h, eye.x, eye.z));
  const t = clamp((depth + 3.2) / 3.8, 0, 1);
  return t * t * (3 - 2 * t);
}
export const bodyScale = (cover) => 1 - 0.08 * cover;

// 開いた建具に置き換える面だけを全LODで外す。遠景タイルの区画別インデックスを保つ。
export function openFronts(tile, data, half) {
  const [cx, , cz, unit] = tile;
  if (Math.abs(cx - estate.x) > half + 42 || Math.abs(cz - estate.z) > half + 46) return;
  const { pos, color, nor, idx } = data, skip = new Uint8Array(pos.length / 4);
  for (let i = 0; i < pos.length; i += 4) {
    const blind = nor[i + 3] === 0 && color[i] === 168 && color[i + 1] === 137 && color[i + 2] === 79;
    const shutter = nor[i + 3] === 6 && color[i] === 143 && color[i + 1] === 111 && color[i + 2] === 76;
    if (!blind && !shutter) continue;
    const x = cx + pos[i] * unit - estate.x, z = cz + pos[i + 2] * unit - estate.z;
    for (const h of buildings) {
      const dx = Math.abs(x - h.x), dz = Math.abs(z - h.z);
      if (blind ? dx < h.blindW + 0.22 && Math.abs(z - h.blind) < 0.22 :
          dx <= h.w + 0.25 && dz <= h.d + 0.25 && (Math.abs(dx - h.w) < 0.25 || Math.abs(dz - h.d) < 0.25)) {
        skip[i / 4] = 1;
        break;
      }
    }
  }
  for (let i = 0; i < idx.length; i += 3) {
    if (skip[idx[i]] && skip[idx[i + 1]] && skip[idx[i + 2]]) idx[i + 1] = idx[i + 2] = idx[i];
  }
}
