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
  uMoon: new THREE.Vector4(0, -1, 0, 0), // 月の向きと、見える濃さ（hoshi.js）
  uMoonS: new THREE.Vector3(1, 0, 0), // 月の面で、日に照らされている側の向き
  uMoonF: -1, // 満ち欠け（1＝新月・-1＝満月）
  uKage: null, // 遠い建物の影の地図（kage.js）
  uKageM: new THREE.Matrix4(), // 都の位置 → その地図の上の位置
  uKageT: 0, // 1升の長さ(m)。0＝まだ無い
  uSee: new THREE.Vector4(), // うしろから見る時の、体の場所と、透かす強さ（player/sugata.js）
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
  uHeadA: Array.from({ length: 2 }, () => new THREE.Vector4()), // 土蜘蛛の前照灯（場所と、明るさ）。player/tomoshi.js が書く
  uHeadD: Array.from({ length: 2 }, () => new THREE.Vector3(0, 0, 1)), // その向き
  uHalt: Array.from({ length: 4 }, () => new THREE.Vector4()), // 朱雀大路の牛車16台が、土蜘蛛を恐れて止まっていた秒（4台ずつ。people/yield.js が書く）
  uPace: Array.from({ length: 4 }, () => new THREE.Vector4(1, 1, 1, 1)), // その牛車の歩み（1 歩く〜0 止まる）
  uActR: 60, // しぐさに返す人の届く広さ(m)。整列の前では、後ろの列まで届くように広げる
  uDanceP: 0.85, // 近くの人のうち、踊る人の割合
  uNori: new THREE.Vector4(1e9, 1e9, 1e9, 1e9), // 笛や踊りにのる人（x・z＝こちらの場所…の y は z 座標、z＝始めた時刻 uT、w＝やめた時刻）。story/shigusa.js が書き、人の素材と people/body.js の noriAt() が読む
  uBeat: 0, // 踊りの拍（1＝手足が左右1回）
  uStop: new THREE.Vector4(1e9, 1e9, 0, -99), // 話していて引き止めている人（x・z＝形を置いた場所、z＝止めている秒、w＝向く方角）。people/body.js が書く
  uEye: new THREE.Vector3(), // 見ている目の位置（影の地図を描くときの cameraPosition は光の位置になるので、別に持つ）
  uTreeZ: 1, // 望遠で寄っている度合い（木の形を決める距離に掛ける。presentation/scatter.js）
  uWillowNear: 45, // 柳はここまで（TREES.willow）
};
for (const k in U) U[k] = { value: U[k] };
U.uSunV = { value: U.uSun.value }; // 頂点の側で使う日の向き（uSun と同じ物）
export const AIR = `
uniform float uT,uDens,uMist,uGy,uFire,uNight,uFar,uSlope,uCloud,uRain,uWet,uSnowG; uniform vec3 uSun,uSunC,uZen,uHaze;
float h21(vec2 p){p=mod(p,289.);vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.;a*=.5;}return s;}
vec3 air(vec3 c,vec3 p){vec3 e=cameraPosition,v=p-e;float d=length(v);vec3 v0=v/d;v.y-=uSlope*(clamp(p.z,690.,4600.)-clamp(e.z,690.,4600.));v/=d;const float b=.055;float q=v.y*b*d;
  float bh=b*max(0.,cameraPosition.y-uGy),k=abs(q)<1e-3?exp(-bh)*d:(exp(-bh)-exp(min(20.,-bh-q)))/(v.y*b); // 先に掛けておく（分けて計算すると、高い空から見下ろした時にあふれて、画面が黒くなる）
  float od=uDens*d+uMist*k;
  return mix(c,uHaze+uSunC*pow(max(dot(v0,uSun),0.),6.)*.16,1.-exp(-1.15*(1.-exp(-od/1.15))));}`;
// 遠い影。足もとの影の地図の端へ近づくほど、広いほうの地図の答えに替える
const KAGE = `
uniform highp sampler2D uKage;uniform mat4 uKageM;uniform float uKageT;
float kage(vec3 n){
  vec3 w=cameraPosition+(-vViewPosition)*mat3(viewMatrix);w+=n*mat3(viewMatrix)*(uKageT*1.3+.35)+uSun*(uKageT*1.1+.35);
  vec3 q=(uKageM*vec4(w,1.)).xyz;vec2 e=abs(q.xy-.5);float out_=smoothstep(.42,.495,max(e.x,e.y));if(out_>=1.||q.z>=1.)return 1.; // 地図の奥行きの外は、影ではない
  
  vec2 p=q.xy*2048.-.5,f=fract(p);ivec2 i=ivec2(floor(p));
  #define KG(x,y) step(q.z,texelFetch(uKage,clamp(i+ivec2(x,y),ivec2(0),ivec2(2047)),0).r)
  float s=mix(mix(KG(0,0),KG(1,0),f.x),mix(KG(0,1),KG(1,1),f.x),f.y);return mix(s,1.,out_);}
float bothKage(float near,vec4 c,vec3 n){if(uKageT<=0.)return near;vec2 e=abs(c.xy/c.w-.5);float k=smoothstep(.38,.485,max(e.x,e.y));return k<=0.?near:mix(near,kage(n),k);}
`,
  LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(/(\(\s*directLight\.visible && receiveShadow \) \? )(getShadow\( directionalShadowMap[^;]*?vDirectionalShadowCoord\[ i \] \))( : 1\.0;)/, '$1bothKage($2,vDirectionalShadowCoord[i],geometryNormal)$3');
// 日がすれすれに当たる壁は、影の地図の升目が斜めの縞になって出る。立っている面だけ、面から離して見る（地面を離すと、足もとの影がずれる）
// 屋根の面は、焼いたデータでは向きが裏返っている物がある（両面を描くので見た目には出ない）。ずらす向きは、面の向きではなく日の側にそろえる。裏返ったままだと屋根の内側へずれて、屋根が自分の影で真っ黒になった（井内さん 2026-12-27「四角い影」）
const FACE = /(vec3 shadowWorldNormal = [^;]*;)/;
if (!FACE.test(THREE.ShaderChunk.shadowmap_vertex)) throw new Error('three.js の影の書き方が変わっています。air.js の FACE を合わせてください');
const LEAN = THREE.ShaderChunk.shadowmap_vertex.replace(FACE, '$1if(dot(shadowWorldNormal,uSunV)<0.)shadowWorldNormal=-shadowWorldNormal;').replace('directionalLightShadows[ i ].shadowNormalBias', 'directionalLightShadows[ i ].shadowNormalBias * (1. + 2.2 * (1. - abs(shadowWorldNormal.y)))');
if (!LEAN.includes('2.2')) throw new Error('three.js の影の書き方が変わっています。air.js の LEAN を合わせてください');
if (!LIGHTS.includes('bothKage')) throw new Error('three.js の影の書き方が変わっています。air.js の LIGHTS を合わせてください');
// 素材1つに、空気・動きを着せる。新しい物を足すときも、これを通すだけ
// uni＝この素材だけが持つ uniform（季節の木の PLANT[種類] など）
// うしろの目と体の間にある物を、細かい網の目に抜いて透かす（体が建物に隠れている時だけ。player/sugata.js の hidden）。目のすぐそばの物と、目から体への太い筒の中の物が対象。影はそのまま残る
const SEE = `
uniform vec4 uSee;
void seeThrough(vec3 w){if(uSee.w<=0.)return;vec3 e=cameraPosition;if(w.y<uSee.y-.98&&e.y>uSee.y-1.1)return; /* 足もとより下の床や壇は、体を隠さないので透かさない */ vec3 a=uSee.xyz-e,p=w-e;float L=length(a);a/=L;float t=dot(p,a);if(t>L-.55)return;
  float r=length(p-a*t),wide=mix(3.6,1.6,smoothstep(.35,1.,t/L)),k=1.-smoothstep(wide*.72,wide,r);k=max(k,1.-smoothstep(1.4,2.6,length(p)));k*=smoothstep(L-.55,L-1.1,t)*uSee.w;
  if(k<=0.)return;float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));if(n<k*1.02)discard;}
`;
// 土蜘蛛の二つの前照灯：車の前照灯のように、横に広く、上は途中で切れる明かり。どの素材も、その場で照らされる
const HEADS = `
uniform vec4 uHeadA[2];uniform vec3 uHeadD[2];
vec3 heads(vec3 p,vec3 n,vec3 c){vec3 s=vec3(0.);if(uHeadA[0].w<=0.)return s;
  for(int i=0;i<2;i++){vec3 v=p-uHeadA[i].xyz,D=uHeadD[i];float d=length(v);if(d>75.||d<.05)continue;v/=d;float f=dot(v,D);if(f<.2)continue;
    vec3 r=normalize(vec3(-D.z,0.,D.x));float a=dot(v,r)/f,u=(v.y-D.y)/f;
    float w=exp(-a*a/.036)+.22*exp(-a*a/.25),h=(1.-smoothstep(.05,.2,u))*exp(-pow(max(0.,-u)/.42,2.));
    s+=vec3(1.,.90,.70)*w*h*uHeadA[i].w*pow(max(dot(n,-v),0.),.5)*(1.-smoothstep(30.,75.,d))*5.5/(1.+d*d*.012);}
  return s*(c*.95+.012);}
`;
export function dress(m, { head = '', fhead = '', move = '', paint = '', tile = false, uni = null, see = true } = {}) {
  m.onBeforeCompile = (s) => {
    const lit = s.fragmentShader.includes('#include <lights_fragment_begin>');
    if (lit) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', LIGHTS).replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>' + KAGE);
    Object.assign(s.uniforms, U, uni);
    s.vertexShader = s.vertexShader
      .replace('#include <shadowmap_vertex>', LEAN)
      .replace(
        '#include <common>',
        `#include <common>
attribute float aM;varying float vM;varying vec3 vW,vL;varying vec2 vQ;varying float vI,vH;uniform float uT;uniform vec3 uSunV;${tile ? 'attribute float aH;' : ''}${head}`,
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
varying vec3 vW,vL;varying float vM,vI,vH;varying vec2 vQ;${AIR}${HEADS}${see ? SEE : ''}${fhead}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `${see ? 'seeThrough(vW);' : ''}vec3 wn=inverseTransformDirection(normal,viewMatrix),glow=vec3(0.);vec3 C=diffuseColor.rgb;${paint}
diffuseColor.rgb=C;normal=normalize((viewMatrix*vec4(wn,0.)).xyz);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `outgoingLight+=glow+heads(vW,wn,diffuseColor.rgb);outgoingLight=air(outgoingLight,vW);
#include <opaque_fragment>`,
      );
  };
  m.userData.shadow = head && move ? shadowOf(head, move, uni) : null;
  m.customProgramCacheKey = () => head + fhead + move + paint + tile + see;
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
