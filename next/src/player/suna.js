import { THREE, sin, cos, min, max, PI } from '../core/core.js';
import { U } from '../environment/air.js';
import { scene } from '../presentation/scatter.js';
/* 砂埃：鉄の童が浮いて走る時の足もとと、三体が降り立った時。数・大きさ・広がり方・色は今の版の runtime.dust のまま（m に直した） */
const N = 110,
  TINT = [0xe9dcc2, 0xffd29b].map((h) => new THREE.Color(h));
let P = null,
  acc = 0;
const list = Array.from({ length: N }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, hot: 0 }));
function make() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  g.setAttribute('q', new THREE.BufferAttribute(new Float32Array(N * 2), 2)); // 大きさ(m)・濃さ
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  P = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      uniforms: { uH: { value: 800 } },
      vertexShader: 'attribute vec2 q;attribute vec3 color;varying vec3 c;varying float a;uniform float uH;void main(){vec4 v=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*v;gl_PointSize=min(400.,q.x*uH*projectionMatrix[1][1]*.5/max(.1,-v.z));c=color;a=q.y;if(q.y<=0.)gl_Position=vec4(2.,2.,2.,1.);}',
      fragmentShader: 'varying vec3 c;varying float a;void main(){float r=length(gl_PointCoord-.5)*2.;float k=pow(max(0.,1.-r),1.3);gl_FragColor=vec4(c,a*k);if(gl_FragColor.a<.004)discard;\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
      transparent: true,
      depthWrite: false,
    }),
  );
  P.frustumCulled = false;
  P.renderOrder = 6;
  const s = new THREE.Vector2();
  P.onBeforeRender = (r) => (P.material.uniforms.uH.value = r.getDrawingBufferSize(s).y);
  scene.add(P);
}
const free = () => list.find((p) => p.life <= 0);
// 降り立った所から、輪に広がる
export function land(x, y, z, k = 1) {
  const n = Math.round(10 + 10 * k),
    ph = Math.random() * 6.28;
  for (let i = 0; i < n; i++) {
    const p = free();
    if (!p) return;
    const a = ph + (i / n) * PI * 2 + (Math.random() - 0.5) * 0.3,
      v = (0.8 + Math.random() * 0.7) * (0.8 + 0.7 * k),
      r = 0.3 + 0.5 * k;
    Object.assign(p, { x: x + cos(a) * r, y: y + 0.2, z: z + sin(a) * r, vx: cos(a) * v, vz: sin(a) * v, vy: 0.12 + Math.random() * 0.2, size: (0.45 + Math.random() * 0.35) * (0.8 + 0.5 * k), hot: 0 });
    p.max = p.life = 0.55 + Math.random() * 0.45;
  }
}
// blow＝0〜1 浮いて吹いている強さ
export function tick(dt, x, y, z, yaw, speed, blow) {
  dt = min(dt, 0.1);
  acc += dt * blow * (speed > 14 ? 58 : 42);
  const fx = sin(yaw),
    fz = cos(yaw);
  for (; acc >= 1; acc--) {
    const p = free();
    if (!p) continue;
    const a = Math.random() * PI * 2,
      v = 1 + Math.random() * 1.6;
    Object.assign(p, { x: x - fx * 0.3 + cos(a) * 0.2, y: y + 0.3, z: z - fz * 0.3 + sin(a) * 0.2, vx: cos(a) * v - fx * speed * 0.1, vz: sin(a) * v - fz * speed * 0.1, vy: 0.2 + Math.random() * 0.3, size: 0.7 + Math.random() * 0.6, hot: speed > 14 ? 1 : 0 });
    p.max = p.life = 1 + Math.random() * 0.9;
  }
  const live = list.some((p) => p.life > 0);
  if (!live) return P && (P.visible = false);
  if (!P) make();
  P.visible = true;
  const { position, q, color } = P.geometry.attributes,
    tone = 1 - 0.85 * U.uNight.value;
  list.forEach((p, i) => {
    if (p.life <= 0) return q.setXY(i, 0, 0);
    p.life -= dt;
    const t = 1 - max(0, p.life) / p.max;
    (p.x += p.vx * dt), (p.y += p.vy * dt), (p.z += p.vz * dt);
    (p.vx *= 1 - dt * 1.8), (p.vz *= 1 - dt * 1.8), (p.vy *= 1 - dt * 1.2);
    position.setXYZ(i, p.x, p.y, p.z);
    q.setXY(i, p.size * (1 + t * 2.6), (p.hot ? 0.5 : 0.36) * sin(PI * min(1, t * 1.2 + 0.08)) * (1 - t * 0.35));
    const c = TINT[p.hot];
    color.setXYZ(i, c.r * tone, c.g * tone, c.b * tone);
  });
  position.needsUpdate = q.needsUpdate = color.needsUpdate = true;
}
export const info = () => list.filter((p) => p.life > 0).length;
