import { THREE, sin, cos, min, max, hypot, lerp, clamp } from '../core/core.js';
import { U } from '../environment/air.js';
import { scene } from '../presentation/scatter.js';
import * as dou from '../people/dou.js';
/* 土蜘蛛の灯：夜だけ。肩の二つの前照灯と、うしろの二つの赤い灯の尾
   前照灯は、左右のレンズから出る光を environment/air.js の heads() が計算し、地面・壁・屋根・人をそのまま照らす（明かりの絵を地面に置くと、起伏で切れる。井内さん 2026-12-27）
   赤い尾は、速く走っている間だけ、灯の通った所に残る。本数・長さ・色は今の版の HEIAN_SPIDER_TAIL のまま（長さは m に直した） */
const TAIL = { count: 20, slow: 9, fast: 25.6, sample: 0.025, life: [0.12, 0.34], width: 0.09 };
let beams = null,
  tails = null,
  last = 0,
  life = TAIL.life[0];
const P = new THREE.Vector3(),
  D = new THREE.Vector3(),
  A = new THREE.Vector3(),
  B_ = new THREE.Vector3(),
  C_ = new THREE.Vector3(),
  Z = new THREE.Vector3(0, 0, 1);
function make() {
  // 光の筋：レンズから前へ広がる、薄い円すい
  const g = new THREE.CylinderGeometry(1.7, 0.1, 9, 28, 1, true).rotateX(Math.PI / 2).translate(0, 0, 4.5),
    mat = new THREE.ShaderMaterial({
      uniforms: { uK: { value: 0 } },
      vertexShader: 'varying float vZ;varying vec3 vN,vV;void main(){vZ=position.z/9.;vec4 q=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=-q.xyz;gl_Position=projectionMatrix*q;}',
      fragmentShader: 'uniform float uK;varying float vZ;varying vec3 vN,vV;void main(){float e=pow(abs(dot(normalize(vN),normalize(vV))),1.6);gl_FragColor=vec4(vec3(1.,.9,.7)*uK*.16*e*pow(1.-vZ,1.7)*smoothstep(0.,.03,vZ),1.);}',
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  beams = [0, 1].map(() => {
    const m = new THREE.Mesh(g, mat);
    m.renderOrder = 6;
    m.frustumCulled = false;
    m.visible = false;
    scene.add(m);
    return m;
  });
  tails = [0, 1].map(() => {
    const N = TAIL.count,
      geo = new THREE.BufferGeometry(),
      idx = [];
    for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    m.renderOrder = 7;
    m.frustumCulled = false;
    m.visible = false;
    scene.add(m);
    return { m, hist: [] };
  });
}
export function off() {
  U.uHeadA.value[0].w = U.uHeadA.value[1].w = 0;
  if (!beams) return;
  for (const b of beams) b.visible = false;
  for (const t of tails) (t.m.visible = false), (t.hist.length = 0);
}
// body＝いまの体（dou.js）、yaw＝体の向き、pitch＝前への傾き、speed＝m/秒、now＝秒、cam＝見ている目の場所
export function tick(body, yaw, pitch, speed, now, cam) {
  const night = U.uNight.value;
  if (night < 0.05) return off();
  if (!beams) make();
  beams.forEach((b, i) => {
    const j = body.part.lens[i],
      side = body.mid[j][0] > 0 ? 1 : -1, // 体の右か左か（前を向いて +z、右の灯は x が大きい側）
      a = yaw + side * 0.1; // 左右へ少し開いて、二つの明かりに見せる
    dou.point(body, j, ...body.mid[j], P);
    D.set(sin(a), -0.13 - sin(pitch) * 0.5, cos(a)).normalize();
    P.addScaledVector(D, 0.12);
    U.uHeadA.value[i].set(P.x, P.y, P.z, night);
    U.uHeadD.value[i].copy(D);
    b.visible = true;
    b.position.copy(P);
    b.quaternion.setFromUnitVectors(Z, D);
    b.material.uniforms.uK.value = night;
  });
  // 赤い尾
  const k = clamp((speed - TAIL.slow) / (TAIL.fast - TAIL.slow), 0, 1),
    on = speed > TAIL.slow,
    take = on && now - last >= TAIL.sample;
  if (on) life = lerp(...TAIL.life, k);
  tails.forEach((t, i) => {
    const j = body.part.tail[i],
      p = t.m.geometry.attributes.position,
      c = t.m.geometry.attributes.color;
    dou.point(body, j, ...body.mid[j], P);
    if (t.hist.length && t.hist.at(-1).p.distanceToSquared(P) > 25) t.hist.length = 0; // よそへ移った
    if (take && (!t.hist.length || t.hist.at(-1).p.distanceToSquared(P) > 0.0036)) t.hist.push({ p: P.clone(), t: now });
    t.hist = t.hist.filter((e) => now - e.t < life).slice(-(TAIL.count - 1));
    const L = t.hist.length ? [...t.hist, { p: P, t: now }] : []; // いまの灯まで、すきまなくつなぐ
    L.forEach((e, n) => {
      const v = clamp(1 - (now - e.t) / life, 0, 1);
      A.subVectors(L[min(L.length - 1, n + 1)].p, L[max(0, n - 1)].p);
      B_.subVectors(cam, e.p);
      C_.crossVectors(A, B_);
      if (C_.lengthSq() < 1e-8) C_.set(1, 0, 0);
      C_.normalize().multiplyScalar(TAIL.width * (0.35 + 0.65 * v));
      p.setXYZ(n * 2, e.p.x + C_.x, e.p.y + C_.y, e.p.z + C_.z);
      p.setXYZ(n * 2 + 1, e.p.x - C_.x, e.p.y - C_.y, e.p.z - C_.z);
      for (const q of [0, 1]) c.setXYZ(n * 2 + q, v * night * 1.6, 0.035 * v * v, 0.012 * v * v);
    });
    t.m.geometry.setDrawRange(0, max(0, L.length - 1) * 6);
    p.needsUpdate = c.needsUpdate = true;
    t.m.visible = L.length > 1;
  });
  if (take) last = now;
}
export const info = () => tails && { 尾: tails.map((t) => t.hist.length), 灯: U.uHeadA.value.map((v) => +v.w.toFixed(2)) };
