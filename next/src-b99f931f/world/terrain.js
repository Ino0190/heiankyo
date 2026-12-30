import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from '../core/core.js';
import { gunzip } from '../core/core.js';
/* 地形：国土地理院の標高を整えた、今の版と同じ50m格子。Y(x,z) は今の版の terrainMeshYAt と同じ補間 */
export const STEP = 50,
  COLS = 401,
  ROWS = 601,
  X0 = -10000,
  Z0 = -15000;
export const H = new Float32Array(COLS * ROWS);
export async function load() {
  const b = await gunzip('terrain.gz'),
    n = COLS * ROWS;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0, v = 0; c < COLS; c++) {
      const i = r * COLS + c;
      v = ((v + (b[i] | (b[n + i] << 8))) << 16) >> 16;
      H[i] = v / 20;
    }
}
export function Y(x, z) {
  const gx = clamp((x - X0) / STEP, 0, COLS - 1.001),
    gz = clamp((z - Z0) / STEP, 0, ROWS - 1.001),
    c = floor(gx),
    r = floor(gz),
    u = gx - c,
    v = gz - r,
    i = r * COLS + c;
  const a = H[i],
    b = H[i + 1],
    d = H[i + COLS],
    e = H[i + COLS + 1];
  return u + v <= 1 ? a + (b - a) * u + (d - a) * v : e + (d - e) * (1 - u) + (b - e) * (1 - v);
}
