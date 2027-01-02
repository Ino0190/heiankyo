// 旧版の穀倉院で荷車の荷台を描いた位置。z は轅と反対側にある荷台の中心ではなく車体の原点。
export const granaryCarts = [
  { x:-91.68, z:820.44, path:[[-94.05,820.9],[-94.1,816],[-93.68,813],[-93.68,809.18]] },
  { x:-188.68,z:857.44, path:[[-186.35,858.4],[-183.8,852.5],[-172.6,851.8],[-169.68,849],[-169.68,846.20]] },
  { x:-113.68,z:894.44, path:[[-116,895.7],[-120,899.7],[-130.1,900.8],[-131.68,903.2],[-131.68,906.30]] },
];

// 旧版で小規模用途の箱・球として書き出した荷車。色と三辺の寸法は q_*.gz の値（mm）。
const urbanPieces = new Map([
  [0x4b392a,{'2200:90:4600':'deck','160:160:4600':'body','100:50:3200':'body'}],
  [0x2e3336,{'90:860:860':'body'}],
  [0x897251,{'1700:440:880':'load'}],
  [0x668349,{'740:320:900':'load'}],
  [0xb76f3f,{'740:320:900':'load'}],
  [0x7e994b,{'740:320:900':'load'}],
  [0xa27241,{'740:320:900':'load'}],
  [0x997044,{'350:250:350':'basket'}],
]);
export function urbanCartPart(name,row,o) {
  if(name!=='小規模用途・box' && name!=='小規模用途・sphere') return;
  const rgb=(row.getUint8(o+16)<<16)|(row.getUint8(o+17)<<8)|row.getUint8(o+18);
  const sizes=urbanPieces.get(rgb);
  return sizes?.[row.getInt16(o+10,true)+':'+row.getInt16(o+12,true)+':'+row.getInt16(o+14,true)];
}

const granaryTiles = new Set(['0_-1_3','1_-1_3','2_-1_0']);
export function stripGranaryCarts(name,origin,data) {
  if(!granaryTiles.has(name)) return 0;
  const { idx, ranges, pos, color } = data;
  const [ox,oy,oz,unit] = origin;
  const corners = granaryCarts.map(({x,z})=>[
    (x-1.275-ox)/unit,(x+1.275-ox)/unit,(z-4.52-oz)/unit,(z+3.39-oz)/unit,
  ]);
  const low=(-9.37-oy)/unit, high=(-7.40-oy)/unit;
  const vertex = (p,[left,right,north,south]) =>
    pos[p]>left && pos[p]<right && pos[p+1]>low && pos[p+1]<high && pos[p+2]>north && pos[p+2]<south;
  const shade = p => color[p]===201 && color[p+1]===169 && color[p+2]===119;
  let written=0;
  for (let cell=0;cell<Math.max(1,ranges.length/2);cell++) {
    const start=ranges.length?ranges[2*cell]:0, end=start+(ranges.length?ranges[2*cell+1]:idx.length);
    const next=written;
    for(let i=start;i<end;i+=3) {
      const a=idx[i]*4, b=idx[i+1]*4, c=idx[i+2]*4;
      if(shade(a)&&shade(b)&&shade(c)&&corners.some(rect=>vertex(a,rect)&&vertex(b,rect)&&vertex(c,rect))) continue;
      idx[written++]=idx[i]; idx[written++]=idx[i+1]; idx[written++]=idx[i+2];
    }
    if(ranges.length) {
      ranges[cell*2]=next;
      ranges[cell*2+1]=written-next;
    }
  }
  const removed=(idx.length-written)/3;
  data.idx=idx.subarray(0,written);
  return removed;
}
