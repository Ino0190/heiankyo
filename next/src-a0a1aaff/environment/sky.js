import { THREE, sin, cos, PI, abs, min, max, floor, hypot, round, clamp, lerp, hash, col } from '../core/core.js';
import { AIR, U } from './air.js';
import { scene } from '../presentation/scatter.js';
/* 空・太陽・雲・月。星は hoshi.js */
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(1, 48, 24),
  new THREE.ShaderMaterial({
    side: 1,
    depthWrite: false,
    depthTest: false,
    uniforms: U,
    vertexShader: 'varying vec3 r;void main(){r=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
    fragmentShader: `varying vec3 r;uniform vec4 uMoon;uniform vec3 uMoonS;uniform float uMoonF;${AIR}
void main(){vec3 v=normalize(r);float h=max(v.y,0.);vec3 c=mix(uHaze,uZen,1.-exp(-h*6.));float s=max(dot(v,uSun),0.);
c+=uSunC*(pow(s,6.)*.16+pow(s,40.)*.25+pow(s,400.)*.9)*(1.-uNight)*(1.-uCloud*.85);c+=uSunC*smoothstep(.99985,.99993,s)*30.*(1.-uNight)*(1.-uCloud);
if(v.y>.012){vec2 p=v.xz/(v.y+.09);float f=fbm(p*vec2(.55,1.5)+vec2(uT*.004,0.)),k=smoothstep(.50-.42*uCloud,.86-.3*uCloud,f+.12*fbm(p*4.))*smoothstep(.0,.16,v.y);c=mix(c,mix(uHaze,vec3(1.),.35-.2*uCloud)*(.75+.35*(1.-uNight))*mix(1.,.08,uNight)*mix(1.,.72,uCloud)+uSunC*pow(s,3.)*.22*(1.-uCloud),k*mix(.62,.95,uCloud));}
c=mix(c,vec3(dot(c,vec3(.3,.59,.11))),uCloud*.55); /* 曇り・雨は空の青みが抜ける */
if(uMoon.w>.01&&uMoon.y>-.03){float m=dot(v,uMoon.xyz);vec2 q=vec2(dot(v,uMoonS),dot(v,cross(uMoon.xyz,uMoonS)))/.0185;float r=length(q),e=uMoonF*sqrt(max(1.-q.y*q.y,0.));
 float lit=smoothstep(e-.05,e+.05,q.x)*(1.-smoothstep(.96,1.02,r))*step(0.,m),ill=.5-.5*uMoonF,seen=uMoon.w*(1.-.9*uCloud)*smoothstep(-.02,.03,v.y);
 c+=vec3(1.,.95,.82)*(lit*(.8+.2*vn(q*3.+7.))*mix(.5,3.2,uNight)+pow(max(m,0.),260.)*.2*ill*uNight)*seen;} /* 月。場所と満ち欠けは hoshi.js */
gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
  }),
);
sky.frustumCulled = false;
sky.renderOrder = -1;
scene.add(sky);
