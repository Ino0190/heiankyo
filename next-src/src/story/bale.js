import { THREE, PI } from '../core/core.js';
import { join } from '../people/itonami.js';
/* 米俵の形：藁の筒に、縄を5か所。両端は桟俵（さんだわら）でふさぐ。運ぶ俵（carry.js）と、河岸に積む俵（niage.js）で使う。長さ1.2m・太さ0.8m（今の版の俵と同じ） */
export function baleShape() {
  const ring = (x, r = 0.405, t = 0.022) => [new THREE.TorusGeometry(r, t, 6, 20).rotateY(PI / 2).translate(x, 0, 0), 0x6e5a34],
    cap = (s) => [new THREE.SphereGeometry(0.36, 16, 6, 0, PI * 2, 0, PI / 2).scale(1, 0.22, 1).rotateZ((-s * PI) / 2).translate(s * 0.56, 0, 0), 0xa58a4e];
  return join([new THREE.CylinderGeometry(0.4, 0.4, 1.12, 18).rotateZ(PI / 2), 0xb79a5a], ring(-0.42), ring(-0.2), ring(0), ring(0.2), ring(0.42), cap(1), cap(-1));
}
