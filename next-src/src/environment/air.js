import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from '../core/core.js';

/* ───────── 3. 光と空気（全部の素材がこの1組を共有する） ───────── */
export const U = {
  uT: 0,
  uSun: new THREE.Vector3(0, 1, 0),
  uSunC: col(0xffffff),
  uZen: col(0),
  uHaze: col(0),
  uDens: 0,
  uMist: 0,
  uGy: 0,
  uFire: 0,
  uNight: 0,
  uFar: 0,
  uSlope: 0,
  uSmoke: 0,
  uCloud: 0, // 雲の多さ（0＝晴れ・1＝雨。light.js）
  uRain: 0, // いま降っている強さ（0〜1。light.js）
  uSnowG: 0, // 地面に積もった雪（0〜1。light.js）
  uWet: 0, // 地面の濡れ具合（0〜1。降ると30分、止むと1時間半かけて変わる。light.js）
  uAct: new THREE.Vector4(1e9, 1e9, 0, 0), // しぐさに返す人（x・z＝こちらの場所、z＝始めた時刻 uT、w＝0 なし・1 お辞儀・2 手を振る）。story/shigusa.js が書き、人の素材が読む
  uDance: new THREE.Vector4(1e9, 1e9, 1e9, 0), // つられて踊る人（x・z＝こちらの場所…の y は z 座標、z＝踊り出す人が出始める時刻 uT、w＝終わる時刻）。story/shigusa.js が書き、人の素材と body.js の dancing() が読む
  uKumo: 0, // 1＝こちらが土蜘蛛（人が大きくよける）。main.js が毎フレーム書く
  uYako: new THREE.Vector4(0, 0, 0, 0), // 百鬼夜行（x・z＝列の真ん中の場所、z＝この内の通行人は隠れる距離、w＝1 通っている）。story/hyakki.js が書く
  uCar: Array.from({ length: 4 }, () => new THREE.Vector4(1e9, 1e9, 0, 0)), // 近くを行く牛車と荷車（x・z＝場所の x・z、z・w＝進む向き）。people/yield.js が書き、歩く人が道を譲る
  uHi: Array.from({ length: 6 }, () => new THREE.Vector4(0, -1e6, 0, 0)), // 近い松明6本（炎の場所と、明るさ）。street.js が書き、人と牛車の体を照らす
  uHalt: Array.from({ length: 4 }, () => new THREE.Vector4()), // 朱雀大路の牛車16台が、土蜘蛛を恐れて止まっていた秒（4台ずつ。people/yield.js が書く）
  uPace: Array.from({ length: 4 }, () => new THREE.Vector4(1, 1, 1, 1)), // その牛車の歩み（1 歩く〜0 止まる）
  uBeat: 0, // 踊りの拍（1＝手足が左右1回）
  uStop: new THREE.Vector4(1e9, 1e9, 0, -99), // 話していて引き止めている人（x・z＝形を置いた場所、z＝止めている秒、w＝向く方角）。people/body.js が書く
  uEye: new THREE.Vector3(), // 見ている目の位置（影の地図を描くときの cameraPosition は光の位置になるので、別に持つ）
  uWillowNear: 45, // 柳はここまで（TREES.willow）
  uTreeNear: 70, // ここより近い桜・松・雑木は今の版の形（treeshapes.js）、遠いものは丸い塊（ledger.js の TREES.near と同じ値を main.js が入れる）
};
for (const k in U) U[k] = { value: U[k] };
export const AIR = `
uniform float uT,uDens,uMist,uGy,uFire,uNight,uFar,uSlope,uCloud,uRain,uWet,uSnowG; uniform vec3 uSun,uSunC,uZen,uHaze;
float h21(vec2 p){p=mod(p,289.);vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.;a*=.5;}return s;}
vec3 air(vec3 c,vec3 p){vec3 e=cameraPosition,v=p-e;float d=length(v);vec3 v0=v/d;v.y-=uSlope*(clamp(p.z,690.,4600.)-clamp(e.z,690.,4600.));v/=d;const float b=.055;float q=v.y*b*d;
  float k=abs(q)<1e-3?d:(1.-exp(-q))/(v.y*b);
  float od=uDens*d+uMist*exp(-b*max(0.,cameraPosition.y-uGy))*k;
  return mix(c,uHaze+uSunC*pow(max(dot(v0,uSun),0.),6.)*.16,1.-exp(-1.15*(1.-exp(-od/1.15))));}`;
// 素材1つに、空気・動きを着せる。新しい物を足すときも、これを通すだけ
// uni＝この素材だけが持つ uniform（季節の木の PLANT[種類] など）
export function dress(m, { head = '', fhead = '', move = '', paint = '', tile = false, uni = null } = {}) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, uni);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aM;varying float vM;varying vec3 vW,vL;varying vec2 vQ;varying float vI,vH;uniform float uT;${tile ? 'attribute float aH;' : ''}${head}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
vec3 P=position;float I=0.;
#ifdef USE_INSTANCING
I=fract(sin(dot(instanceMatrix[3].xz,vec2(12.9898,78.233)))*43758.5453);
#endif
${move}`,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed=P;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vec4 w4=vec4(transformed,1.);
#ifdef USE_INSTANCING
w4=instanceMatrix*w4;
#endif
vW=(modelMatrix*w4).xyz;vL=position;vM=aM;vQ=uv;vI=I;vH=${tile ? 'aH*.01' : 'P.y'};`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vW,vL;varying float vM,vI,vH;varying vec2 vQ;${AIR}${fhead}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `vec3 wn=inverseTransformDirection(normal,viewMatrix),glow=vec3(0.);vec3 C=diffuseColor.rgb;${paint}
diffuseColor.rgb=C;normal=normalize((viewMatrix*vec4(wn,0.)).xyz);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `outgoingLight+=glow;outgoingLight=air(outgoingLight,vW);
#include <opaque_fragment>`,
      );
  };
  m.userData.shadow = head && move ? shadowOf(head, move, uni) : null;
  m.customProgramCacheKey = () => head + fhead + move + paint + tile;
  return m;
}
// 影の地図に描くときの素材。頂点シェーダーで動く物（歩く人・牛車）は、これが無いと影だけ元の場所に残る
export function shadowOf(head, move, uni = null) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: 2 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, uni);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aM;uniform float uT;${head}`)
      .replace('#include <begin_vertex>', `vec3 P=position,objectNormal=vec3(0.);float I=0.;\n#ifdef USE_INSTANCING\nI=fract(sin(dot(instanceMatrix[3].xz,vec2(12.9898,78.233)))*43758.5453);\n#endif\n${move}\nvec3 transformed=P;`);
  };
  m.customProgramCacheKey = () => 'shadow' + head + move;
  return m;
}
