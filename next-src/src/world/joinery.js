import { postRadius } from './shinden-bays.js';
export const colors = { wood: 0x856146, postCap: 0x936d4e, plate: 0x674a36, lattice: 0x50392b, bamboo: 0xd4af71, binding: 0x476961, cord: 0x934e3c };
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
  if (!distant) {
    // 柱頭から桁へ荷を渡す舟形の受け。隣の間と柱芯で突き合わせる。
    rail(0, -.08, .16, b.span, .21, .29, palette.plate);
    // 蔀の上から外桁まで渡す化粧垂木。室内からは下面と木口が見える。
    const count = Math.max(2,Math.round(b.span/.40));
    for (let i=0;i<count;i++) {
      const u=((i+.5)/count-.5)*b.span;
      const at=(edge,out,up)=>point(u+edge,-.045-out*.035+up,out);
      const left=-.052, right=.052, root=.18, tip=1.83, h=.115;
      fixed.quad(at(left,root,0),at(right,root,0),at(right,tip,0),at(left,tip,0),wood);
      for (const edge of [left,right])
        fixed.quad(at(edge,root,0),at(edge,tip,0),at(edge,tip,h),at(edge,root,h),palette.plate);
      fixed.quad(at(left,tip,0),at(right,tip,0),at(right,tip,h),at(left,tip,h),palette.postCap);
    }
    for (const side of [-1,1]) {
      const end = side*b.span/2;
      const profile = [[0,-.37],[.19,-.37],[.34,-.29],[.48,-.16],[.48,-.08],[0,-.08]];
      const at = (i,out) => point(end-side*profile[i][0],profile[i][1],out);
      // 正面と背面は凸多角形。下面の折れを見せ、上面は桁の下に納める。
      for (const out of [-.10,.31]) for (let i=1;i<profile.length-1;i++)
        fixed.tri(at(0,out),at(i,out),at(i+1,out),palette.postCap,0);
      for (let i=0;i<4;i++) fixed.quad(at(i,-.10),at(i,.31),at(i+1,.31),at(i+1,-.10),palette.postCap);
    }
  }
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
