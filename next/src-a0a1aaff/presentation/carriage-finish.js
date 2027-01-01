import { REED_WEAVE, REED_LIGHT } from './reed-screen.js';

export const CARRIAGE_REED = `
if(vM>88.5&&vM<89.5){
  ${REED_WEAVE}${REED_LIGHT}
  if(fine>.52&&rib<.21&&yarn<.28)discard;
}`;

export const carriageWood = (wheelTag) => `
if(abs(vM-float(${wheelTag}))<.5||(vM>91.5&&vM<94.5)){
 float close=1.-smoothstep(8.,30.,distance(vW,cameraPosition));
 if(close>.002){
   bool wheel=abs(vM-float(${wheelTag}))<.5;
   vec2 q=vL.zy-vec2(0.,.95);
   float r=length(q), a=atan(q.y,q.x);
   float rim=wheel?smoothstep(.835,.90,r):0.;
   vec2 uv=wheel?mix(vec2(r*1.10,a*.3183099),vec2(a*.7957747,r*3.),rim):vec2(vL.z*.68,(vL.x+vL.y)*2.);
   if(!wheel&&vM<92.5)uv=vec2(vL.y*.82,(vL.x+vL.z)*3.4);
   float grain=texture2D(uCc0Wood,uv).r-.502;
   float fiber=vn(vec2(uv.x*.8,uv.y*9.2))-.5;
   C*=1.+close*(1.48*grain+.43*fiber);
   C+=vec3(.022,.015,.009)*close*smoothstep(.05,.32,grain+.61*fiber);
   float wear=rim*close*clamp(.34+1.55*grain,0.,1.);
   C=mix(C,vec3(.074,.051,.033),wear*.74);
 }
}`;
