import { THREE, sin, cos, PI, hypot, clamp } from '../core/core.js';
import { U } from '../environment/air.js';
import { scene } from '../presentation/scatter.js';
import { Y } from './terrain.js';
import { floorAt } from './solid.js';
/* 篝火：朱雀門・応天門・建礼門・豊楽門の前に2つずつと、鳥羽津に1つ。日が暮れると燃え、近くの人の体と地面を照らす
   場所は、今の版を動かして読んだ heianGateFirePairs の値（m に直した）。台の形と炎の絵は HEIAN_FIRE_STAND のまま */
const AT = [[-14.19, 697.69], [14.19, 697.69], [-10.35, 565.67], [11.66, 565.67], [156.64, 13.93], [174.78, 13.93], [-208.66, 566.63], [-186.67, 566.63], [128, 7230]],
  LEG = 1.3,
  FAR = 1400;
const L = [];
// いま燃えている火（street.js が、近い灯6つに混ぜて、人の体を照らす）
export const fires = () => L.filter((o) => o.lit).map((o) => o.pos);
function flame() {
  const c = Object.assign(document.createElement('canvas'), { width: 64, height: 128 }),
    x = c.getContext('2d');
  for (const [k, a] of [[1, 0.35], [0.78, 0.55], [0.52, 0.9]]) {
    x.save();
    x.translate(32, 122);
    x.scale(k, k);
    x.beginPath();
    x.moveTo(0, 0);
    x.bezierCurveTo(-30, -8, -24, -60, 0, -118);
    x.bezierCurveTo(24, -60, 30, -8, 0, 0);
    const g = x.createLinearGradient(0, 0, 0, -118);
    for (const [t, v] of [[0, `255,236,170,${a}`], [0.35, `255,170,60,${a * 0.9}`], [0.75, `230,90,20,${a * 0.5}`], [1, '200,60,10,0']]) g.addColorStop(t, `rgba(${v})`);
    x.fillStyle = g;
    x.fill();
    x.restore();
  }
  return Object.assign(new THREE.CanvasTexture(c), { colorSpace: THREE.SRGBColorSpace });
}
function glow() {
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }),
    x = c.getContext('2d'),
    g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [t, v] of [[0, '255,190,110,.9'], [0.3, '255,150,70,.45'], [0.65, '255,110,40,.13'], [1, '255,90,20,0']]) g.addColorStop(t, `rgba(${v})`);
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return Object.assign(new THREE.CanvasTexture(c), { colorSpace: THREE.SRGBColorSpace });
}
export function load() {
  const lam = (color) => new THREE.MeshLambertMaterial({ color, side: 2 }),
    wood = lam(4863270),
    iron = lam(2893603),
    coal = new THREE.MeshBasicMaterial({ color: 8006156 }),
    add = (map, opacity) => ({ map, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }),
    F = flame(),
    G = glow();
  for (const [x, z] of AT) {
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * PI * 2,
        p = new THREE.Vector3(cos(a) * 0.42, 0, sin(a) * 0.42),
        q = new THREE.Vector3(cos(a) * 0.16, LEG, sin(a) * 0.16),
        d = q.clone().sub(p),
        m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, d.length(), 7), wood);
      m.position.copy(p).addScaledVector(d, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      g.add(m);
    }
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.22, 0.4, 12, 1, true), iron),
      ember = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.24, 9), coal);
    basket.position.y = LEG + 0.1;
    ember.position.y = LEG + 0.16;
    for (const m of g.children) m.castShadow = true;
    const f = [1, 0.72].map(() => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial(add(F, 0.95)));
        s.center.set(0.5, 0.04);
        return s;
      }),
      halo = new THREE.Sprite(new THREE.SpriteMaterial(add(G, 0.5))),
      pool = new THREE.Mesh(new THREE.CircleGeometry(7, 40).rotateX(-PI / 2), new THREE.MeshBasicMaterial(add(G, 0.55)));
    halo.position.y = LEG + 0.7;
    pool.position.y = 0.06;
    pool.renderOrder = 3;
    g.add(basket, ember, ...f, halo, pool);
    scene.add(g);
    L.push({ x, z, g, f, halo, pool, ember, seed: x * 0.13 + z * 0.07, pos: new THREE.Vector3(), lit: false });
  }
}
export function tick(now, eye, cam) {
  const night = clamp((U.uNight.value - 0.12) / 0.4, 0, 1),
    t = now / 1000;
  for (const o of L) {
    const d = hypot(o.x - cam.position.x, o.z - cam.position.z);
    o.g.visible = d < FAR;
    o.lit = night > 0.02 && d < 60;
    if (!o.g.visible) continue;
    const y = Y(o.x, o.z) + floorAt(o.x, o.z); // 床の表は近づくと届く
    o.g.position.set(o.x, y, o.z);
    o.pos.set(o.x, y + LEG + 0.8, o.z);
    const a = sin(t * 9.1 + o.seed) * 0.5 + sin(t * 17.3 + o.seed * 3) * 0.3 + sin(t * 5.3 + o.seed * 7) * 0.2,
      s = 1 + a * 0.13;
    o.f.forEach((q, i) => {
      q.visible = night > 0.02;
      const k = i ? 0.72 : 1;
      q.position.set(i ? 0.09 * sin(t * 3.1 + o.seed) : 0, LEG + 0.02, 0);
      q.scale.set(0.79 * k * (1 - a * 0.08), 1.57 * k * (1 + a * (i ? -0.16 : 0.16)), 1);
      q.material.opacity = 0.95 * night;
    });
    o.halo.visible = o.pool.visible = o.f[0].visible;
    o.halo.scale.setScalar(4.6 * s);
    o.halo.material.opacity = 0.34 * night;
    o.pool.material.opacity = 0.5 * night * s;
    o.ember.visible = night > 0.02;
  }
}
export const info = () => ({ n: L.length, lit: L.filter((o) => o.lit).length, at: L.map((o) => [o.x, +o.g.position.y.toFixed(2), o.z]) });
