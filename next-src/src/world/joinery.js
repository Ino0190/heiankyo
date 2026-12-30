import { postRadius } from './shinden-bays.js';
export const colors = { wood: 0x856146, lattice: 0x50392b, bamboo: 0xd4af71, binding: 0x476961, cord: 0x934e3c };
export function addBay(b, y, fixed, reeds, distant, palette) {
  const outward = b.side === 'west' || b.side === 'north' ? -1 : 1;
  const { wood, lattice, bamboo, binding, cord } = palette;
  const point = (u, v, out) => b.alongX ? [b.x + u, y + v, b.z + out * outward] : [b.x + out * outward, y + v, b.z + u];
  const rail = (u, v, out, width, height, depth, c) => {
    const [x, base, z] = point(u, v, out);
    fixed.box(x, base, z, b.alongX ? width : depth, height, b.alongX ? depth : width, c, 0, 'nsewtb');
  };
  const half = b.span / 2 - postRadius - 0.035;
  rail(0, -0.12, 0, b.span - 0.18, 0.15, 0.16, wood);
  // 外に跳ね上げた上半分の蔀。下面の格子は殿内から見上げても見える。
  const lid = (a, c, near, far, lift, color) => {
    const at = (u, v) => point(u, -0.09 - v * 0.19 + lift, v);
    fixed.quad(at(a, near), at(c, near), at(c, far), at(a, far), color);
  };
  lid(-half, half, 0.08, 1.30, 0, wood);
  if (!distant) {
    for (let k = 0; k <= 8; k++) {
      const x = -half + 0.027 + (2 * half - 0.054) * k / 8;
      lid(x - 0.025, x + 0.025, 0.08, 1.30, -0.028, lattice);
    }
    for (const out of [0.09, 0.48, 0.87, 1.25]) lid(-half, half, out, out + 0.045, -0.034, lattice);
    // 吊り金具は戸先と軒下を結ぶ。
    for (const u of [-half + 0.22, half - 0.22]) rail(u, -0.32, 1.24, .025, .51, .025, lattice);
  }
  if (!b.blind) return;
  const top = -0.14, drop = b.entry ? 0.57 : 1.14, end = top - drop, z = -0.08;
  const sheet = distant ? fixed : reeds;
  sheet.quad(point(-half, end, z), point(half, end, z), point(half, top, z), point(-half, top, z), bamboo, 17, half * 2, drop);
  if (distant) return;
  const ribbon = .046;
  for (const u of [-half + ribbon / 2, half - ribbon / 2]) rail(u, end, z, ribbon, drop, .025, binding);
  rail(0, top - ribbon, z, half * 2, ribbon, .038, binding);
  // 一巻きの下端と、それを抱える二筋の紐。巻いた竹の円い断面も両端から見える。
  const radius = b.entry ? .118 : .093;
  const roll = (a, c, r, color) => {
    const at = (u, i) => point(u, end + r * Math.sin(i * Math.PI / 6), z + r * Math.cos(i * Math.PI / 6));
    for (let i = 0; i < 12; i++) {
      fixed.quad(at(a, i), at(c, i), at(c, i + 1), at(a, i + 1), color);
      if (r === radius) {
        fixed.tri(point(a, end, z), at(a, i), at(a, i + 1), wood, 0);
        fixed.tri(point(c, end, z), at(c, i + 1), at(c, i), wood, 0);
      }
    }
  };
  roll(-half, half, radius, bamboo);
  for (const u of [-half * .62, half * .62]) {
    roll(u - .014, u + .014, radius + .004, cord);
    for (const side of [-1,1]) rail(u, end, z + side * radius, .023, drop + .04, .014, cord);
    rail(u, end - radius - .14, z + .02, .031, .16, .022, cord);
  }
}
