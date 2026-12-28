import { THREE, sin, cos, min, round } from '../core/core.js';
import { U } from './air.js';
const { tan } = Math;
/* 遠い建物の影：足もとの影の地図（light.js）の外を、広い影の地図1枚で受け持つ。無いと、近づいた時に屋根へ影が急に出る（井内さん 2026-12-26）
   影を落とすのは建物の遠い形だけ（world/tiles.js の shade）。都の建物は動かないので、日が動いた時と、大きく移った時だけ描き直す
   2枚の境目は air.js の fragment で少しずつ混ぜる */
const SIZE = 2048,
  WIDE = [900, 1700, 3200, 4600], // 地図の幅の半分(m)。歩く時・低く飛ぶ時・高く飛ぶ時・都ぜんぶを見下ろす時
  RISE = [450, 750, 950], // この高さ(m)を越えたら、ひとつ広い地図へ
  CITY = [0, 1650], // 都の真ん中。いちばん広い地図は、目の先ではなく、ここに合わせて都をすっぽり覆う（目の先に合わせると、影のある所が四角く切れて見えた。井内さん 2026-12-27）
  TURN = Math.cos(0.006); // 日の向きがこれだけ動いたら描き直す（約0.35度。都の時で1分あまり）
export const set = new THREE.Scene(); // 影を落とす物
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 10, 15000),
  at = new THREE.Vector3(),
  X = new THREE.Vector3(),
  Z = new THREE.Vector3(),
  W = new THREE.Vector3(),
  last = { sun: new THREE.Vector3(), at: new THREE.Vector3(1e9, 0, 0), n: -1 };
let target = null,
  n = 0;
set.overrideMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
set.matrixWorldAutoUpdate = false;
// 影の地図の升目に合わせて、中心を置く。升目がずれると、動くたびに影の縁がちらつく
export function snap(p, sun, texel) {
  X.set(0, 1, 0).cross(sun).normalize();
  Z.copy(sun).cross(X).normalize();
  const a = p.dot(X),
    b = p.dot(Z);
  return p.addScaledVector(X, round(a / texel) * texel - a).addScaledVector(Z, round(b / texel) * texel - b);
}
// 目の先の、地面の上の点（空から見下ろす時は、見ている所）
export const ahead = (eye, most) => (eye.fly && eye.pitch < -0.02 ? min(most, eye.up / tan(-eye.pitch)) : most);
export function tick(R, eye, ground) {
  const sun = U.uSun.value,
    up = eye.fly ? eye.up : 0;
  while (n < WIDE.length - 1 && up > RISE[n]) n++;
  while (n > 0 && up < RISE[n - 1] * 0.8) n--;
  const half = WIDE[n],
    a = ahead(eye, half * 0.55);
  if (n === WIDE.length - 1) at.set(CITY[0], 0, CITY[1]);
  else at.set(eye.x - sin(eye.yaw) * a, ground, eye.z - cos(eye.yaw) * a);
  if (last.n === n && last.sun.dot(sun) > TURN && last.at.distanceTo(at) < half * 0.16) return;
  if (!set.children.length) return;
  last.n = n;
  last.sun.copy(sun);
  last.at.copy(at);
  if (!target) {
    target = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthTexture: new THREE.DepthTexture(SIZE, SIZE, THREE.UnsignedIntType), generateMipmaps: false });
    target.depthTexture.minFilter = target.depthTexture.magFilter = THREE.NearestFilter;
  }
  const texel = (half * 2) / SIZE;
  snap(W.copy(at), sun, texel);
  cam.left = cam.bottom = -half;
  cam.right = cam.top = half;
  cam.position.copy(W).addScaledVector(sun, 7000);
  cam.up.set(0, 1, 0);
  cam.lookAt(W);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  const was = R.getRenderTarget(),
    auto = R.shadowMap.autoUpdate;
  R.shadowMap.autoUpdate = false;
  R.setRenderTarget(target);
  R.clear();
  R.render(set, cam);
  R.setRenderTarget(was);
  R.shadowMap.autoUpdate = auto;
  U.uKage.value = target.depthTexture;
  U.uKageM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  U.uKageT.value = texel;
  drawn++;
}
let drawn = 0;
export const info = () => ({ drawn, half: WIDE[n], casters: set.children.length });
