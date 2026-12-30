// 街の既存の三棟へ、同じ邸の調度と住人だけを置く。庭・建物・光・歩行は街が受け持つ。
import { THREE, gunzip, bytes } from '../core/core.js';
import { dress } from '../environment/air.js';
import { scene } from '../presentation/scatter.js';
import { Y } from '../world/terrain.js';
import { patch, blockWhen } from '../world/solid.js';
import { estate, halls, hallDepth, nearEstate } from '../world/shinden.js';
import { buildings, openings, postRadius } from '../world/shinden-bays.js';
import * as talk from './talk.js';

export function furnish(M, names, allowed, drawFaces) {
  const group = new THREE.Group(), obstacles = [];
  let ready = false, loading = false, retry = 0;
  for (const h of buildings) {
    // 焼いた歩行表では吊った御簾の升目も壁。御簾の真下だけ、既存の縁の高さで歩く。
    const x = estate.x + h.x, z = estate.z + h.blind;
    patch(x - h.blindW - 0.3, z - 0.27, x + h.blindW + 0.3, z + 0.62, Y(x, z) + h.deck);
    for (const bay of openings(h)) {
      const bx = estate.x + bay.x, bz = estate.z + bay.z;
      // 柱と塗籠の端を残し、実際に開けた建具の升目だけ床へ戻す。
      const along = bay.span / 2 - postRadius - 0.14, across = 0.66;
      const rx = bay.alongX ? along : across, rz = bay.alongX ? across : along;
      patch(bx - rx, bz - rz, bx + rx, bz + rz, Y(bx, bz) + h.deck);
    }
  }
  const inside = (x, z) => nearEstate(x, z, 52) && halls.some(h => hallDepth(h, x, z) > 0);
  let visiting = false;
  blockWhen((x, z) => {
    if (!nearEstate(x, z, 52)) return false;
    if ((!allowed() || !ready) && inside(x, z)) return true;
    return obstacles.some(([l, r, n, s]) => x > l && x < r && z > n && z < s);
  });
  async function build() {
    const [b, metadata] = await Promise.all([gunzip('odou/chunagon.bin.gz'), bytes('odou/chunagon-fittings.json')]);
    const a = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
    const fittings = JSON.parse(new TextDecoder().decode(metadata));
    const buckets = new Map(), people = [], blocks = [];
    // 固定調度はまとめ、透ける几帳・帳は一具ずつ距離順に描く。
    const buffer = (part, fitting) => {
      const key = M.parts[part].tr ? part + '/' + fitting : part;
      if (!buckets.has(key)) buckets.set(key, { part, data: [] });
      return buckets.get(key).data;
    };
    for (const [i, f] of fittings.entries()) {
      const h = halls[f.hall], floor = M.floors[f.hall];
      const x = estate.x + h.x + (f.x - (floor[0] + floor[1]) / 2) * h.sx;
      const z = estate.z + h.z + (f.z - (floor[2] + floor[3]) / 2) * h.sz;
      const y = Y(x, z) + h.deck;
      const dx = x - f.x, dy = y - floor[4], dz = z - f.z;
      if (f.block >= 0) {
        const [l, r, n, s] = M.blocks[f.block];
        blocks.push([l + dx, r + dx, n + dz, s + dz]);
      }
      if (f.person) {
        const p = M.people.find(p => p.id === f.person), v = new THREE.Vector3(x, y, z);
        people.push({ key: 'odou_' + f.person, id: p.id, name: names[p.id]?.name || p.id, who: names[p.id]?.who, tags: new Set(['any', ...M.tags]),
          pos: () => v, up: p.head - floor[4] - 0.1, hidden: () => !group.visible || !ready || !allowed() || !visiting });
      }
      for (const [part, first, count] of f.ranges) {
        const dest = buffer(part, i), start = (M.parts[part].at + first) * 9;
        for (let i = start; i < start + count * 9; i += 9)
          dest.push(
            a[i] + dx - estate.x, a[i + 1] + dy, a[i + 2] + dz - estate.z,
            a[i + 3], a[i + 4], a[i + 5], a[i + 6], a[i + 7], a[i + 8],
          );
      }
      if (f.person) drawFaces(f.person, (geo, hex) => {
        const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal;
        const c = new THREE.Color(hex), dest = buffer(0);
        for (let i = 0; i < p.count; i++) dest.push(
          p.getX(i) + dx - estate.x, p.getY(i) + dy, p.getZ(i) + dz - estate.z,
          n.getX(i), n.getY(i), n.getZ(i), c.r, c.g, c.b,
        );
      });
    }
    // 波打つ布の陰影と織りの縞。細い縞は遠ざかるにつれて平均色へ戻し、ちらつきを抑える。
    const cloth = `
      float u = abs(wn.x) > abs(wn.z) ? vL.z : vL.x;
      float phase = u * 23.;
      float detail = 1. - smoothstep(.18, 1.3, fwidth(phase));
      C *= 1. - detail * (.08 + .08 * cos(phase));
      vec2 repeatUV = vec2(u * 3.6 + floor(vL.y * 3.) * .5, vL.y * 3.);
      vec2 cell = abs(fract(repeatUV) - .5);
      float motif = (1. - smoothstep(.13, .19, cell.x + cell.y)) * detail;
      C = mix(C, C * vec3(.62, .34, .30), motif * .72);
    `;
    for (const { part, data } of buckets.values()) {
      const p = M.parts[part], verts = new THREE.InterleavedBuffer(new Float32Array(data), 9);
      const g = new THREE.BufferGeometry();
      for (const [i, k] of ['position','normal','color'].entries()) g.setAttribute(k, new THREE.InterleavedBufferAttribute(verts, 3, i * 3));
      const mesh = new THREE.Mesh(g, dress(new THREE.MeshLambertMaterial({
        vertexColors: true, side: p.two || p.tr ? THREE.DoubleSide : THREE.FrontSide,
        opacity: p.o, transparent: p.tr, depthWrite: !p.tr,
      }), { paint: p.tr ? cloth : '' }));
      mesh.castShadow = !p.tr; mesh.receiveShadow = true; group.add(mesh);
    }
    group.position.set(estate.x, 0, estate.z);
    obstacles.push(...blocks);
    people.forEach(talk.add);
    scene.add(group);
    ready = true;
  }
  return {
    tick(now, eye) {
      group.visible = nearEstate(eye.x, eye.z, 120);
      if (group.visible && !ready && !loading && now >= retry) {
        loading = true;
        build().catch(e => {
          retry = performance.now() + 5000;
          console.error('邸の調度を読み込めません', e);
        }).finally(() => { loading = false; });
      }
      visiting = ready && allowed() && eye.walk && eye.y == null && !eye.room && inside(eye.x, eye.z);
      return visiting;
    },
    atDoor: (eye) => eye.walk && eye.y == null && !eye.room && nearEstate(eye.x, eye.z, 52) &&
      halls.some(h => Math.abs(eye.x - estate.x - h.x) < 5 && Math.abs(eye.z - estate.z - h.blind) < 4),
  };
}
