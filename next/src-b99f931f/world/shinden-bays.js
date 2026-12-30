// 近景タイルで測った丸柱の芯（山吹殿を原点にした m）。東西方向・南北方向の実測柱間数。
// store は北東の塗籠が占める間数。南の戸口は東西で偶数間のとき、中央柱の東側にある。
export const estate = { x: 1605.9, z: 929.9 };
export const buildings = [
  { x: -0.042, z: -7.799, w: 9.036, d: 4.665, nx: 6, nz: 3, store: [2, 1], deck: 1.605, head: 3.78, blind: -1.87, blindW: 6.5, sx: 0.77, sz: 0.65 },
  { x: -0.048, z: -36.950, w: 7.578, d: 4.668, nx: 5, nz: 3, store: [1, 1], deck: 1.50, head: 3.42, blind: -31.02, blindW: 5.45, sx: -0.67, sz: 0.61 },
  { x: -29.196, z: -7.802, w: 4.662, d: 6.120, nx: 3, nz: 4, store: [1, 2], deck: 1.50, head: 3.42, blind: -0.41, blindW: 3.35, sx: 0.54, sz: 0.76 },
  { x: 30.078, z: -7.799, w: 7.584, d: 4.665, nx: 5, nz: 3, store: [1, 1], deck: 1.50, head: 3.42, blind: -1.87, blindW: 5.46 },
];
export const postRadius = 0.18;
export function openings(h) {
  const bays = [];
  for (const side of h.front ? [h.front] : ['south', 'north', 'east', 'west']) {
    const alongX = side === 'south' || side === 'north', n = alongX ? h.nx : h.nz;
    const span = 2 * (alongX ? h.w : h.d) / n;
    for (let i = 0; i < n; i++) {
      // 塗籠の白壁に面した柱間は開口部に数えない。
      if (h.store && ((side === 'north' && i >= n - h.store[0]) || (side === 'east' && i < h.store[1]))) continue;
      const x = alongX ? h.x - h.w + (i + 0.5) * span : h.x + (side === 'east' ? h.w : -h.w);
      const z = alongX ? h.z + (side === 'south' ? h.d : -h.d) : h.z - h.d + (i + 0.5) * span;
      const blind = side === (h.front || 'south');
      bays.push({ x, z, span, side, alongX, blind, entry: blind && i === Math.floor(n / 2) });
    }
  }
  return bays;
}
