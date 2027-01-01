// aM と iPropFinish の値。既存の5つは焼き込み小物・門の戸と共通。
export const PROP_FINISH = {
  timber: 1, basket: 2, pottery: 3, stone: 4, soil: 5,
  bucket: 6, sieve: 7, charcoal: 8, cartBed: 9, wheel: 10,
  neutral: 11, metal: 12, sack: 13, barkRoof: 14,
};
const { timber, pottery, bucket, sieve, charcoal, cartBed, wheel, neutral } = PROP_FINISH;

// 値は焼き込み時の sRGB 近似値。色は形状と組み合わせて参照する。
const placements = {
  cyl: { 0x896a46: bucket, 0x99794f: timber, 0x795a3b: timber, 0x795c40: timber },
  sphere: { 0x796a56: pottery, 0x6a4b37: pottery, 0x795a42: pottery, 0xb49962: sieve, 0xa78c59: sieve },
  'niguruma/box': { 0x6e5035: cartBed, 0x5e442d: timber, 0x5e4a36: timber, 0x896a46: timber, 0x99794f: timber },
  'niguruma/sphere': { 0x4b382b: wheel, 0x302c2a: charcoal, 0x3b3531: charcoal },
};

// 円筒や球は用途を共用する。実物の分かる配色にだけ固有の模様を割り当てる。
export function placementFinish(kind, color) {
  return placements[kind]?.[color] ?? neutral;
}

export function namedPropFinish(name, kind) {
  if (kind !== 'hokora') return 0;
  if (/屋根|棟/.test(name)) return PROP_FINISH.barkRoof;
  if (/幣串|祠社殿/.test(name)) return timber;
  return 0;
}
