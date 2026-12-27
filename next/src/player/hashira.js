import { THREE, min } from '../core/core.js';
import { scene } from '../presentation/scatter.js';
/* 行き先の印：円・広がる波紋・光の柱。形・色・揺れ方は今の版の showHeianWalkTarget のまま（長さは m に直した）。着くまで立っていて、着くと消える */
const VERT = `uniform float uTime,uSway;varying vec2 vUv;varying vec3 vN,vV;
void main(){vUv=uv;vec3 p=position;float hv=uv.y,br=1.+.10*hv*sin(hv*13.+uTime*2.1);p.xz*=br;
p.x+=sin(uTime*1.9+hv*5.)*uSway*hv*hv;p.z+=cos(uTime*1.5+hv*4.3)*uSway*hv*hv;
vec4 mv=modelViewMatrix*vec4(p,1.);vN=normalize(normalMatrix*normal);vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
  FRAG = `uniform float uTime,uOp,uAmp,uK;uniform vec3 uColor;varying vec2 vUv;varying vec3 vN,vV;
float h(float x){return fract(sin(x*127.1)*43758.5453);}
void main(){float v=vUv.y,g=pow(1.-v,.9),f=abs(dot(normalize(vN),normalize(vV))),edge=.12+.88*pow(smoothstep(0.,.9,f),1.5);
vec2 cell=vec2(floor(vUv.x*8.),floor(v*22.));float id=h(cell.x*7.31+cell.y*13.17),tw=.5+.5*sin(uTime*(5.+id*9.)+id*6.2832),tw2=.5+.5*sin(uTime*(11.+id*7.)+h(id)*6.2832);
float flick=1.-uAmp*smoothstep(.05,.85,v)*(.65*tw+.35*tw2),low=1.+.6*(1.-smoothstep(0.,.25,v));
gl_FragColor=vec4(uColor,clamp(uOp*g*flick*edge*low,0.,1.)*uK);}`;
const H = 8.5;
let G = null,
  t = 0,
  k = 0,
  on = false;
function make() {
  G = new THREE.Group();
  const flat = (a, b, n, color, opacity) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(a, b, n).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    m.renderOrder = 8;
    G.add(m);
    return m;
  };
  G.userData.ring = flat(0.4, 0.6, 32, 15778379, 1);
  G.userData.wave = flat(0.54, 0.6, 40, 16771496, 0);
  G.userData.mats = [
    [0.75, 0.55, 0.32, 0.8, 0.16, 16770728, false],
    [0.46, 0.3, 0.55, 0.95, 0.2, 16765530, false],
    [0.12, 0.06, 0.7, 1, 0.07, 16774872, true],
  ].map(([r0, r1, op, amp, sway, color, add]) => {
    const mat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uSway: { value: sway }, uOp: { value: op }, uAmp: { value: amp }, uK: { value: 0 }, uColor: { value: new THREE.Color(color) } }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide, depthWrite: false });
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, H, 40, 24, true), mat);
    m.position.y = H / 2;
    m.renderOrder = 9;
    m.frustumCulled = false;
    G.add(m);
    return mat;
  });
  scene.add(G);
}
export function show(x, y, z) {
  if (!G) make();
  G.position.set(x, y + 0.06, z);
  t = 0;
  on = true;
}
// going＝まだ向かっている間
export function tick(dt, going) {
  if (!G) return;
  t += dt;
  if (on && !going && t > 0.8) on = false;
  k += ((on ? 1 : 0) - k) * min(1, dt * (on ? 9 : 3.5));
  G.visible = k > 0.02;
  if (!G.visible) return;
  const { ring, wave, mats } = G.userData,
    w = (t * 0.9) % 1;
  ring.material.opacity = k;
  wave.scale.setScalar(1 + w * 2.2);
  wave.material.opacity = 0.7 * (1 - w) * k;
  for (const m of mats) (m.uniforms.uTime.value = t), (m.uniforms.uK.value = k);
}
export const info = () => ({ on, k: +k.toFixed(2), at: G?.position.toArray().map((v) => +v.toFixed(1)) });
