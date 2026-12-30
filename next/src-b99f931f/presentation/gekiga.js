import { saves } from '../core/save.js';
import { THREE, max } from '../core/core.js';
/* 劇画の見た目：都を、墨の線と網点だけの白黒の絵にする（今の版の heianGekiga。線の拾い方・濃さ・網点の式と値はそのまま）
   いったん別の絵（色と奥行き）に描いてから、奥行きの段差と明るさの差を線に、暗さを網点に置き換える。遠くの長さだけ、今の版の10分の1（m）に直してある */
const KEY = 'heian2-gekiga';
export const OPT = { on: false, line: 1, tone: 0, ...JSON.parse(saves.getItem(KEY) || '{}') };
const LINES = [
    ['細い', 1, 0.75],
    ['ふつう', 0, 0.75],
    ['太い', 0, 1.5],
  ],
  TONES = ['網点', '線', '砂目'];
export { LINES, TONES };
export const on = () => OPT.on;
export function set(o) {
  Object.assign(OPT, o);
  saves.setItem(KEY, JSON.stringify(OPT));
  mark();
}
// 白地に、題字が埋もれないように
document.head.insertAdjacentHTML('beforeend', '<style>body.gekiga header{color:#1c1712;text-shadow:0 0 6px #f6f3ea,0 0 3px #f6f3ea}</style>');
const mark = () => document.body.classList.toggle('gekiga', OPT.on);
mark();
let G = null;
const FRAG = `precision highp float;
uniform sampler2D tC,tD;uniform vec2 uRes;uniform float uN,uF,uLine,uP,uThin,uTone;varying vec2 vUv;
const float uCrease=.012,uLumE=.09,uFadeN=800.,uFadeF=3000.,uCon=1.5,uMid=.45,uGam=.55,uSky=.05,uGr=.07,uDt=.06;const vec4 uLv=vec4(.72,.54,.36,.16);const vec3 uCov=vec3(.1,.26,.52);
float W(vec2 uv){float d=texture2D(tD,uv).x;return (uF-d*(uF-uN))/(uN*uF);}
float L(vec2 uv){return dot(texture2D(tC,uv).rgb,vec3(.299,.587,.114));}
float dots(float c){if(c<=0.)return 0.;if(c>=1.)return 1.;vec2 p=mat2(.7071,-.7071,.7071,.7071)*gl_FragCoord.xy/uP,f=fract(p)-.5;float dd=length(f),aa=.75/uP;
 if(c<.5){float r=sqrt(c/3.14159);return 1.-smoothstep(r-aa,r+aa,dd);}float r=sqrt((1.-c)/3.14159);return smoothstep(r-aa,r+aa,dd);}
float tone(float c){if(uTone<.5)return dots(c);if(c<=0.)return 0.;if(c>=1.)return 1.;
 if(uTone<1.5){vec2 p=mat2(.7071,-.7071,.7071,.7071)*gl_FragCoord.xy/uP;float f=abs(fract(p.y)-.5),aa=.75/uP;return 1.-smoothstep(c*.5-aa,c*.5+aa,f);}
 vec2 q=floor(gl_FragCoord.xy/max(1.,uP*.22));return step(fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453),c);}
void main(){
 vec2 t=uLine/uRes;vec3 col=texture2D(tC,vUv).rgb;float d0=texture2D(tD,vUv).x;bool sky=d0>=.9999999;float w=W(vUv),z=1./w;
 float sec=max(abs(W(vUv-vec2(t.x,0.))+W(vUv+vec2(t.x,0.))-2.*w),abs(W(vUv-vec2(0.,t.y))+W(vUv+vec2(0.,t.y))-2.*w));
 sec=max(sec,.5*max(abs(W(vUv-t)+W(vUv+t)-2.*w),abs(W(vUv+vec2(-t.x,t.y))+W(vUv+vec2(t.x,-t.y))-2.*w)))/w;
 float thr=uCrease+18e-8*z/uN,fade=1.-smoothstep(uFadeN,uFadeF,z);
 float wa=.25*(W(vUv-vec2(t.x,0.))+W(vUv+vec2(t.x,0.))+W(vUv-vec2(0.,t.y))+W(vUv+vec2(0.,t.y))),nearSide=mix(1.,step(wa,w*(1.+1e-5)),uThin);
 float ink=sky?0.:smoothstep(thr,thr*2.5,sec)*fade*nearSide;
 vec2 t1=1./uRes;float l0=dot(col,vec3(.299,.587,.114)),gl=abs(L(vUv-vec2(t1.x,0.))-L(vUv+vec2(t1.x,0.)))+abs(L(vUv-vec2(0.,t1.y))-L(vUv+vec2(0.,t1.y)));
 float nearF=1.-smoothstep(uFadeN*.15,uFadeN,z),le=mix(uLumE*1.8,uLumE,nearF);
 vec2 t2=1.5/uRes;float la=.25*(L(vUv+vec2(t2.x,0.))+L(vUv-vec2(t2.x,0.))+L(vUv+vec2(0.,t2.y))+L(vUv-vec2(0.,t2.y))),hp=(la-l0)/max(la,.05);
 if(!sky)ink=max(ink,smoothstep(uGr,uGr*2.,hp)*.85*nearF);
 float tx=sky?0.:smoothstep(uDt,uDt*2.5,gl+2.*abs(la-l0))*nearF;
 ink=max(ink,smoothstep(le,le*1.8,gl)*(sky?.45:.75)*mix(.25,1.,nearF)*(1.-.8*tx));
 float lc=clamp((pow(max(l0,0.),uGam)-uMid)*uCon+uMid,0.,1.),c;
 lc=mix(lc,.5+.5*lc,smoothstep(uFadeN*.2,uFadeF,z));
 if(sky){float mx=max(col.r,max(col.g,col.b)),sat=mx>0.?(mx-min(col.r,min(col.g,col.b)))/mx:0.;c=sat>.16?uSky:0.;}
 else c=lc>uLv.x?0.:lc>uLv.y?uCov.x:lc>uLv.z?uCov.y:lc>uLv.w?uCov.z:1.;
 ink=max(ink,tone(c)*(1.-.75*tx));
 gl_FragColor=vec4(mix(vec3(.965,.955,.93),vec3(.07,.065,.06),ink),1.);}`;
function build(w, h) {
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(w, h, THREE.FloatType) });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  rt.isXRRenderTarget = true; // 画面に描く時と同じ明るさの直し方にする
  const v = (value) => ({ value }),
    U = { tC: v(rt.texture), tD: v(rt.depthTexture), uRes: v(new THREE.Vector2(w, h)), uN: v(0.1), uF: v(1e5), uLine: v(1), uP: v(3.4), uThin: v(1), uTone: v(0) },
    q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: U, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: FRAG })),
    s = new THREE.Scene();
  q.frustumCulled = false;
  s.add(q);
  return { rt, U, s, w, h, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
}
const S = new THREE.Vector2();
export function render(R, scene, cam) {
  R.getDrawingBufferSize(S);
  G ||= build(S.x, S.y);
  if (S.x !== G.w || S.y !== G.h) G.rt.setSize((G.w = S.x), (G.h = S.y)), G.U.uRes.value.copy(S);
  const k = max(1, S.y / 900),
    [, thin, line] = LINES[OPT.line - 1] || LINES[0];
  G.U.uN.value = cam.near;
  G.U.uF.value = cam.far;
  G.U.uLine.value = max(1, line * k);
  G.U.uP.value = 3.4 * k;
  G.U.uThin.value = thin;
  G.U.uTone.value = OPT.tone;
  R.setRenderTarget(G.rt);
  R.clear();
  R.render(scene, cam);
  R.setRenderTarget(null);
  R.render(G.s, G.cam);
}
