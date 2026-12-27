import { PI } from './core.js';

/* 台帳：手で決める数字はここに集める。単位はメートル、x=東、z=南。建物と木の配置は data/ にあり、ここには書かない */
export const GATE_N = 686,
  GATE_S = 4543.2; // 朱雀門・羅城門の中心
export const AVENUE = { from: 700, to: 4530, half: 42, willowX: 34.5, willowZ: 790, willowStep: 20.6 };
export const HOURS = [
  // 時刻, 天頂, 霞, 光の色, 光の強さ, 空の明るさ, 遠くの霞, 地表の靄
  [0, 0x0a1430, 0x1b2947, 0x9db8e8, 0.95, 0.34, 0.00008, 0.0003],
  [4.6, 0x101c3c, 0x2b3858, 0x9db8e8, 0.9, 0.36, 0.00009, 0.001],
  [5.7, 0x2f4a78, 0xe09a74, 0xff8e4a, 1.5, 0.55, 0.00009, 0.0024],
  [6.8, 0x4a80bc, 0xf2c596, 0xffc288, 5.0, 1.05, 0.00006, 0.0015],
  [9, 0x2f70bb, 0xbfd6e8, 0xffe2b8, 4.4, 0.95, 0.000045, 0.0003],
  [13, 0x2a6cba, 0xb4d0e8, 0xfff2dc, 4.4, 1.0, 0.000035, 0.0001],
  [16, 0x3a72b2, 0xe6cda4, 0xffcd8c, 4.4, 0.85, 0.00005, 0.0002],
  [17.6, 0x40609c, 0xf5a266, 0xff9a58, 4.6, 1.0, 0.00007, 0.0007],
  [18.6, 0x1a2a56, 0x8a5566, 0xc87a70, 0.6, 0.46, 0.00009, 0.001],
  [20, 0x0c1634, 0x1f2c4a, 0x9db8e8, 0.95, 0.34, 0.00008, 0.0004],
  [24, 0x0a1430, 0x1b2947, 0x9db8e8, 0.95, 0.34, 0.00008, 0.0003],
];
export const VIEWS = {
  // y を書くと床の高さ（絶対）、書かないと地面から up だけ上
  楼上: { x: 0, z: 691.0, y: 1.6, up: 1.55, yaw: PI, pitch: -0.03, fov: 58 },
  大路: { x: 7, z: 905, up: 1.6, yaw: PI + 0.1, pitch: 0.03, fov: 58, walk: true },
  羅城門: { x: 20, z: 4470, up: 1.6, yaw: PI - 0.2, pitch: 0.02, fov: 58, walk: true }, // 作業5の試し：泥にはまった牛車のそば
  空: { x: -150, z: 5230, up: 330, yaw: 0.05, pitch: -0.19, fov: 48, fly: true },
};
export const LOD = { near: 110, mid: 620, ditch: 460 }; // 建物の「近」「中」に替える距離。ditch＝堀や側溝を、地面をくり抜いて見せる距離（その先は水の色で塗る。mid より近くする）
export const TALK = { reach: 3, bubbles: 3, bubbleSec: 6 }; // 話せる距離(m)・吹き出しの同時の数・出ている秒
export const EAVES = { reach: 70, fine: 22, step: 4 }; // 軒先の瓦を描く距離、細かい形にする距離、詰め直すまでに動く距離
export const TREES = { near: 70, willow: 45, dot: 1400 }; // 今の版の木の形（葉の板）を使う距離(m)。その先は新しい土台の丸い塊（treeshapes.js）。willow＝柳の距離（今の版の柳は1本 3,600 三角形と重く、70m では楼上で上限を超えた）。dot＝ここから先は、画面で数画素の木を、同じ場所・同じ大きさの、もっと少ない三角形で描く。季節（花・紅葉・落葉）は environment/season.js
export const PERSON = { near: 40, named: 45, mid: 160, far: 900, reach: 260 }; // 人の姿を替える距離(m)。near＝今の版の姿（群衆。建物の見えない分を描かなくしたので、25m から延ばした）、named＝名前のある人の今の版の姿（人数が少ない）、reach＝名前のある人を描く距離
