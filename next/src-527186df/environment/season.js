import { THREE, clamp, col } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from './clock.js';
/* 草木の季節。日が替わったら、その年の日の植物の様子（今の版の heianPlantState を書き出した表）から、種類ごとの数を決める。
   木の素材は PLANT[種類] を uniform として持つだけで、ここが値を書き換える（今の版の heianApplyPlants と同じ式）。
   種類: deciduous（広葉樹）・kaede（楓）・willow（柳）・sakura（桜）・ume（梅）。松・杉などの常緑は季節で変えない
   uPlantLeaf＝葉の板の残る割合（板ごとの数 leafSeed がこれより大きい板は描かない）、uPlantAutumn＝紅葉の進み、uPlantTint＝若葉の色、
   uPlantBloom＝花の盛り（葉の絵を白へ寄せる）、uPlantC・uPlantK＝木の色をこの色へ寄せる量（桜の花色→葉桜の緑→紅葉） */
const KINDS = ['deciduous', 'kaede', 'willow', 'sakura', 'ume'];
export const PLANT = Object.fromEntries(
  KINDS.map((k) => [
    k,
    { uPlantLeaf: { value: 1 }, uPlantAutumn: { value: 0 }, uPlantTint: { value: new THREE.Color(1, 1, 1) }, uPlantRed: { value: k === 'kaede' ? 1 : 0 }, uPlantBloom: { value: 0 }, uPlantC: { value: new THREE.Color(1, 1, 1) }, uPlantK: { value: 0 } },
  ]),
);
// 遠くの丸い塊（green.js）も同じ値を見る。桜の塊は花の色、広葉樹の塊は若葉・紅葉の色になる
export const kindOfName = (name) => (/楓/.test(name) ? 'kaede' : /柳/.test(name) ? 'willow' : /桜/.test(name) ? 'sakura' : /梅/.test(name) ? 'ume' : null);
const R = (d, a, b) => THREE.MathUtils.smoothstep(d, a, b);
let doy = -1;
function apply() {
  const x = clock.now();
  if (x.doy === doy) return;
  doy = x.doy;
  const s = clock.plants(doy),
    P = PLANT;
  P.deciduous.uPlantLeaf.value = s.leaf;
  P.deciduous.uPlantAutumn.value = s.autumn;
  P.deciduous.uPlantTint.value.setRGB(1 + 0.14 * s.young, 1 + 0.12 * s.young, 1 - 0.28 * s.young); // 若葉は黄緑に明るく
  P.kaede.uPlantLeaf.value = s.leafOut * (1 - R(doy, 292, 326));
  P.kaede.uPlantAutumn.value = R(doy, 250, 280);
  P.kaede.uPlantTint.value.setRGB(1 + 0.16 * s.young, 1 + 0.14 * s.young, 1 - 0.3 * s.young);
  const wy = R(doy, 22, 40) * (1 - R(doy, 80, 110));
  P.willow.uPlantLeaf.value = s.willow;
  P.willow.uPlantAutumn.value = s.autumn * 0.55;
  P.willow.uPlantTint.value.setRGB(1 + 0.12 * wy, 1 + 0.1 * wy, 1 - 0.25 * wy);
  // 桜: 枯れ枝→花（葉より先）→葉桜→紅葉→落葉。梅: 花は枝だけの頃に咲き、散ってから葉
  P.sakura.uPlantLeaf.value = Math.max(s.sakuraBloom * 0.95, s.sakuraLeaf);
  P.ume.uPlantLeaf.value = Math.max(s.umeBloom * 0.72, s.umeLeaf);
  const flower = s.sakuraBloom > s.sakuraLeaf,
    fb = clamp((s.sakuraBloom / (s.sakuraBloom + s.sakuraLeaf || 1)) * 1.4, 0, 1);
  P.sakura.uPlantBloom.value = flower ? fb : 0;
  P.sakura.uPlantC.value.copy(flower ? col(0x7ea35c).lerp(col(0xf7c6d4), fb) : col(0x7ea35c).lerp(col(0xc8703f), s.autumn));
  P.sakura.uPlantK.value = 1;
  const umeFlower = s.umeBloom > s.umeLeaf;
  P.ume.uPlantBloom.value = umeFlower ? 1 : 0;
  P.ume.uPlantC.value.copy(col(0x86a864).lerp(col(0xb79a48), s.autumn));
  P.ume.uPlantK.value = umeFlower ? 0 : 1; // 花の頃は1本ずつの色（白梅・紅梅）のまま
  bus.emit('season', { doy });
}
bus.on('day', apply);
export const settle = apply;
/* 葉の板の素材に足す式。head・move は頂点（板を潰す・色を季節へ）、fhead・map は色（花の白）。
   vColor は three が頂点の色と1本ずつの色を掛けた物。紅葉は板ごとに黄・橙・紅のどれかへずらしながら移る（今の版の HEIAN_PLANT_V_COLOR と同じ） */
export const LEAF = {
  head: 'attribute float leafSeed;uniform float uPlantLeaf,uPlantAutumn,uPlantRed,uPlantK;uniform vec3 uPlantTint,uPlantC;',
  move: `if(leafSeed>=uPlantLeaf-.0001)P=vec3(0.);
#if defined(USE_COLOR)||defined(USE_INSTANCING_COLOR)
{vColor.rgb=mix(vColor.rgb,uPlantC*max(dot(vColor.rgb,vec3(.3,.59,.11))*1.6,.35),uPlantK);
float s2=fract(leafSeed*13.17+.31),a=clamp(uPlantAutumn*1.7-s2*.7,0.,1.),lum=dot(vColor.rgb,vec3(.3,.59,.11)),s3=mix(s2,.7+s2*.3,uPlantRed);
vec3 au=s3<.4?vec3(1.05,.78,.2):(s3<.75?vec3(1.0,.5,.14):mix(vec3(.86,.2,.1),vec3(.92,.12,.08),uPlantRed));vColor.rgb=mix(vColor.rgb*uPlantTint,au*max(lum,.3)*2.6,a);}
#endif
`,
  depth: 'if(leafSeed>=uPlantLeaf-.0001)P=vec3(0.);',
  fhead: 'uniform float uPlantBloom;',
  map: '{float fa=max(diffuseColor.a,.2),fl=dot(diffuseColor.rgb,vec3(.3,.59,.11))/fa;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(min(1.,.35+fl*1.1)*fa),uPlantBloom);}',
};
