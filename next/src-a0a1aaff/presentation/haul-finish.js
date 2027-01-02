import { THREE } from '../core/core.js';
import { dress } from '../environment/air.js';
import { architectureMaterials } from './cc0-textures.js';

export const haulFinish = { boards:73, timber:74, straw:75, rope:76, cloth:77, wicker:78, bronze:79, wheel:80 };
export const haulWoodUniform = architectureMaterials ? 'uniform sampler2D uCc0Wood;' : '';
export const haulPaint = `
if(vM>72.5&&vM<80.5){
  const float tau=6.2831853;
  float nearLoad=1.-smoothstep(7.,37.,distance(cameraPosition,vW));
  vec2 q=vQ;
  if(vM<74.5){
    float row=q.y;
    float id=floor(row), grain=vn(vec2(q.x*1.06,q.y*12.6+1.9*vn(q*vec2(.57,1.6))))-.5;
    float join=1.-smoothstep(.014,.09,abs(fract(row+.5)-.5));
    float plank=1.-smoothstep(.12,.42,fwidth(row));
    float age=h21(vec2(id,17.))-.5;
    ${architectureMaterials?'float wood=texture2D(uCc0Wood,vec2(q.x*.74,q.y*.53)).r-.502;':'float wood=0.;'}
    C*=1.+nearLoad*(.76*wood+.50*grain+step(vM,73.5)*plank*(.26*age-.41*join));
    C+=nearLoad*vec3(.014,.010,.006)*smoothstep(.12,.48,grain+wood);
  }else if(vM<75.5){
    vec2 s=q*vec2(29.,37.);
    float r=sin(tau*(s.y+.24*vn(vec2(s.x*.39,s.y*.32))));
    float fine=1.-smoothstep(.24,.73,fwidth(s.y));
    float f=vn(q*vec2(9.,4.6))-.5;
    C*=1.+nearLoad*(.32*f+.32*fine*r);
    wn=normalize(wn+cross(wn,vec3(1.,0.,0.))*.15*fine*r*nearLoad);
  }else if(vM<76.5){
    float stripe=q.x*18.+q.y*2.1, fade=1.-smoothstep(.2,.68,fwidth(stripe));
    C*=(.89+.18*vn(vW.xz*6.+vW.y))*(1.+.24*cos(tau*stripe)*fade*nearLoad);
  }else if(vM<77.5){
    vec2 yarn=q*vec2(79.,67.);
    float fine=1.-smoothstep(.25,.70,max(fwidth(yarn.x),fwidth(yarn.y)));
    float fold=vn(q*vec2(7.,3.1))-.5;
    float weave=cos(tau*yarn.x)*cos(tau*yarn.y);
    C*=1.+nearLoad*(.34*fold+.17*fine*weave);
    wn=normalize(wn+cross(wn,vec3(1.,0.,0.))*.09*weave*fine*nearLoad);
  }else if(vM<78.5){
    vec2 fibers=q*vec2(53.,31.);
    float fine=1.-smoothstep(.22,.67,max(fwidth(fibers.x),fwidth(fibers.y)));
    float a=sin(tau*fibers.x),b=sin(tau*fibers.y);
    float wicker=mix(a,b,mod(floor(fibers.x)+floor(fibers.y),2.));
    C*=1.+nearLoad*(.28*fine*wicker+.34*(vn(q*8.)-.5));
  }else if(vM<79.5){
    float bronze=pow(max(0.,dot(normalize(cameraPosition-vW+uSun*12.),wn)),24.);
    C*=.80+.30*vn(vL.xy*23.+vL.z*17.);
    glow+=C*vec3(.25,.19,.10)*bronze*nearLoad;
  }else{
    float r=length(q), a=atan(q.y,q.x);
    float rim=smoothstep(.74,.84,r);
    float grain=mix(vn(vec2(r*4.,a*33.)),vn(vec2(a*3.1,r*74.)),rim)-.5;
    float joint=1.-smoothstep(.019,.067,abs(fract(a*1.27324+.5)-.5));
    C*=1.+nearLoad*(.56*grain-.19*rim*joint);
    C+=vec3(.029,.018,.009)*rim*nearLoad*smoothstep(-.14,.40,grain);
  }
}`;
export const haulMaterial = ()=>dress(new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}),
  {fhead:haulWoodUniform,paint:haulPaint});
