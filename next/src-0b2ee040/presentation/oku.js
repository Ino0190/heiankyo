import { THREE } from '../core/core.js';
import { scene } from './scatter.js';
/* 奥行き：画面の1点に見えている物までの、世界の場所を読む。その1点だけを、もう一度小さな絵に描いて、深さを取り出す
   遠くの屋根は、屋根の高さの表（world/yane.js）がまだ届いていないので、見えている絵から場所を決める（player/yubi.js） */
let R = null,
  S = null;
export const use = (r) => (R = r);
const cam = new THREE.PerspectiveCamera(),
  V = new THREE.Vector3(),
  out = new Float32Array(4);
function build() {
  const rt = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1, THREE.FloatType) }),
    to = new THREE.WebGLRenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: false }),
    m = new THREE.ShaderMaterial({ uniforms: { tD: { value: rt.depthTexture } }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform highp sampler2D tD;void main(){gl_FragColor=vec4(texelFetch(tD,ivec2(0),0).r,0.,0.,1.);}' }),
    q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m),
    s = new THREE.Scene();
  q.frustumCulled = false;
  s.add(q);
  return { rt, to, s, c: new THREE.Camera() };
}
// (px, py)＝画面の場所(px)、eye＝いまのカメラ、hide＝数えない物。空なら null
export function at(px, py, eye, hide) {
  if (!R) return null;
  S ||= build();
  cam.copy(eye, false);
  cam.setViewOffset(innerWidth, innerHeight, px, py, 1, 1);
  cam.updateMatrixWorld();
  const vis = hide?.visible,
    was = R.getRenderTarget(),
    auto = R.shadowMap.autoUpdate;
  if (hide) hide.visible = false;
  R.shadowMap.autoUpdate = false;
  R.setRenderTarget(S.rt);
  R.clear();
  R.render(scene, cam);
  R.setRenderTarget(S.to);
  R.render(S.s, S.c);
  R.readRenderTargetPixels(S.to, 0, 0, 1, 1, out);
  R.setRenderTarget(was);
  R.shadowMap.autoUpdate = auto;
  if (hide) hide.visible = vis;
  if (!(out[0] < 0.9999999)) return null;
  return V.set(0, 0, out[0] * 2 - 1).unproject(cam).clone();
}
