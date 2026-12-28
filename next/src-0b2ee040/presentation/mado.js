import { THREE } from '../core/core.js';
/* 窓：町の人の吹き出しは、描いた絵（canvas）の奥に置いてある。描き終えたあと、吹き出しの所だけ絵を透かして見せる。
   ロボットの形には印（ステンシル）が付いていて、そこは透かさないので、吹き出しはロボットの奥に隠れる（井内さん 2026-12-28） */
export const mark = (m) => Object.assign(m, { stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp });
const scene = new THREE.Scene(),
  cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
  plane = new THREE.PlaneGeometry(2, 2),
  flat = { depthTest: false, depthWrite: false, transparent: true, toneMapped: false, blending: THREE.CustomBlending },
  add = (m, order) => {
    const q = new THREE.Mesh(plane, m);
    q.frustumCulled = false;
    q.renderOrder = order;
    scene.add(q);
    return q;
  };
// 絵の濃さをすべて1にそろえる（空や水の素材が、濃さを書いていても透けないように）
add(new THREE.ShaderMaterial({ ...flat, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'void main(){gl_FragColor=vec4(0.,0.,0.,1.);}' }), 0);
const holes = [];
const hole = () => {
  const m = new THREE.ShaderMaterial({
    ...flat,
    uniforms: { uR: { value: new THREE.Vector4() }, uS: { value: new THREE.Vector3() }, uO: { value: 0 } }, // uR＝真ん中と半分の幅・高さ(px)、uS＝画面の幅・高さと角の丸み
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: THREE.NotEqualStencilFunc,
    vertexShader: 'uniform vec4 uR;uniform vec3 uS;varying vec2 q;void main(){q=position.xy*(uR.zw+1.);vec2 p=(uR.xy+q)/uS.xy*2.-1.;gl_Position=vec4(p.x,-p.y,0.,1.);}',
    fragmentShader: 'uniform vec4 uR;uniform vec3 uS;uniform float uO;varying vec2 q;void main(){vec2 d=abs(q)-uR.zw+uS.z;float s=length(max(d,0.))+min(max(d.x,d.y),0.)-uS.z;gl_FragColor=vec4(0.,0.,0.,uO*(1.-smoothstep(-1.,0.,s)));}',
    side: THREE.DoubleSide,
  });
  return add(m, 1);
};
// list＝[{ x, y, w, h（真ん中と半分の大きさ px）, r 角の丸み, o 濃さ }]
export function draw(R, list) {
  while (holes.length < list.length) holes.push(hole());
  holes.forEach((q, i) => {
    const b = list[i],
      u = q.material.uniforms;
    if (!(q.visible = !!b)) return;
    u.uR.value.set(b.x, b.y, b.w, b.h);
    u.uS.value.set(innerWidth, innerHeight, b.r);
    u.uO.value = b.o;
  });
  const was = R.autoClear;
  R.autoClear = false;
  R.render(scene, cam);
  R.autoClear = was;
}
