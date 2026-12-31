import { THREE } from '../core/core.js';

// 笠の下面に沿わせる一枚の薄絹。正面の割れは裾へ向かって開き、肩の先では布が少し内へ落ちる。
export function withVeil(body, rim, simple = false) {
  const cloth = new THREE.PlaneGeometry(1, 1, simple ? 16 : 48, simple ? 3 : 6);
  const p = cloth.attributes.position, uv = cloth.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i), t = 1 - uv.getY(i);
    const slit = 0.055 + 0.24 * t * t;
    const a = slit + u * (Math.PI * 2 - 2 * slit);
    const fall = 0.82 - 0.11 * Math.cos(a) + 0.025 * Math.sin(3 * a);
    const fold = (0.032 * Math.cos(8 * a + t) + 0.016 * Math.sin(13 * a - 2 * t)) * t;
    const radius = 0.95 - 0.26 * Math.sin(t * Math.PI * 0.85) + 0.045 * t;
    p.setXYZ(i, (rim.x * radius + fold) * Math.sin(a),
      rim.y - t * fall + 0.018 * t * t * Math.cos(7 * a),
      (rim.z * radius + fold) * Math.cos(a) - 0.065 * t * t);
  }
  cloth.computeVertexNormals();
  const veil = cloth.toNonIndexed(), out = new THREE.BufferGeometry();
  const count = body.attributes.position.count, n = veil.attributes.position.count;
  // 二つの描画グループは、同じインスタンス位置と歩行・お辞儀の変形を使う。
  for (const [key, attr] of Object.entries(body.attributes)) {
    const size = attr.itemSize, data = new Float32Array((count + n) * size);
    data.set(attr.array);
    if (veil.attributes[key]) data.set(veil.attributes[key].array, count * size);
    else if (key === 'aM') data.fill(31, count * size);
    else if (key === 'color') data.fill(1, count * size);
    out.setAttribute(key, new THREE.BufferAttribute(data, size));
  }
  out.addGroup(0, count, 0);
  out.addGroup(count, n, 1);
  out.userData.tareginu = true;
  out.computeBoundingSphere();
  return out;
}
