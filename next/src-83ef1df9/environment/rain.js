import { THREE, hash } from '../core/core.js';
import { U } from './air.js';
import { scene } from '../presentation/scatter.js';
/* 雨の筋。目のまわり 40m の箱に細い板を並べ、時間で落とす（箱ごと目について動くので、都のどこでも同じ数）。
   強さは U.uRain（light.js が天気の知らせから決める）。降っていない時は描かない。雪の日は同じ箱で、ゆっくり舞う白い粒にする */
const N = 2400,
  g = new THREE.InstancedBufferGeometry();
g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
g.setIndex([0, 1, 2, 0, 2, 3]);
g.setAttribute('h', new THREE.InstancedBufferAttribute(new Float32Array(N * 3).map((_, i) => hash(i, 91)), 3));
g.instanceCount = N;
export const snow = { value: 0 };
const m = new THREE.Mesh(
  g,
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: 2,
    uniforms: { ...U, uSnow: snow },
    vertexShader: `uniform float uT,uRain,uSnow;attribute vec3 h;varying float a;
void main(){vec3 b=vec3(40.,22.,40.),sp=mix(vec3(-1.2,-9.,-.6),vec3(sin(uT*.3+h.x*9.)*.4,-1.1,cos(uT*.25+h.z*7.)*.3),uSnow);
vec3 c=mod(h*b+sp*uT-cameraPosition,b)-b*.5;float len=mix(.55,.05,uSnow),wid=mix(.012,.05,uSnow);
vec3 f=normalize(vec3(c.x,0.,c.z)+1e-3),r=vec3(-f.z,0.,f.x);vec3 p=cameraPosition+c+r*position.x*wid+normalize(-sp)*-position.y*len;
a=step(h.y,uRain)*smoothstep(20.,4.,length(c))*smoothstep(.3,2.,length(c));gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform vec3 uSunC,uZen,uHaze;uniform float uNight,uSnow;varying float a;void main(){if(a<.01)discard;
gl_FragColor=vec4(mix(uHaze*1.2+uZen*.2,vec3(.95),uSnow)*mix(1.,.3,uNight),a*mix(.42,.8,uSnow));
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
  }),
);
m.frustumCulled = false;
m.renderOrder = 6;
scene.add(m);
// 毎フレーム（main.js の tick.every）。降っていない時は描かない
export function tick() {
  m.visible = U.uRain.value > 0.02;
}
