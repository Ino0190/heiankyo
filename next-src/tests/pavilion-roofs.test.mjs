import test from 'node:test';
import assert from 'node:assert/strict';
import { floorAtPoint, floorBlocked, floors } from '../src/world/raised-floors.js';
import { frames, distantGables, vertexRuns } from '../src/world/passage-frames.js';

test('山吹殿の東西の対屋から渡殿を通って、釣殿の中まで同じ床面を歩ける', () => {
  for (const x of [1577.20, 1636.48]) {
    const start = floorAtPoint(x, 927);
    assert.equal(start.kind, 'house');
    assert.equal(floorAtPoint(x, 947).kind, 'link');
    assert.equal(floorAtPoint(x, 968).kind, 'pavilion');
    for (let i = 0; i <= 4100; i++) {
      const z = 927 + i / 100;
      for (const [dx, dz] of [[0, 0], [.3, 0], [-.3, 0], [0, .3], [0, -.3]]) {
        assert.equal(floorAtPoint(x + dx, z + dz)?.y, start.y);
        assert.equal(floorBlocked(x + dx, z + dz), false);
      }
    }
  }
});

test('釣殿と渡殿の軒高は各棟の床を基準にし、近・中・遠景が同じ棟の補正を使う', () => {
  const decks = new Map(floors.map(r => [r.x + ',' + r.z, r]));
  const covered = new Set(), levels = [new Set(), new Set(), new Set()];
  for (const [x, z, lift, , , , , eave] of frames) {
    const r = decks.get(x + ',' + z);
    assert.ok(r.kind === 'pavilion' || r.kind === 'link');
    assert.ok(eave + lift >= (r.kind === 'pavilion' ? 3.05 : 2.90) - .001);
    if (r.kind === 'pavilion') covered.add(r);
  }
  assert.deepEqual(covered, new Set(floors.filter(r => r.kind === 'pavilion')));
  for (const [tile, runs] of Object.entries(vertexRuns)) {
    const lod = Number(tile[0]);
    let end = 0;
    for (let i = 0; i < runs.length; i += 3) {
      const [start, count, index] = [runs[i], runs[i+1], runs[i+2]];
      assert.ok(start >= end && count > 0 && frames[index]);
      end = start + count;
      levels[lod].add(index);
    }
  }
  for (const [index, rise] of distantGables) {
    assert.ok(rise > 0 && !levels[2].has(index));
    levels[2].add(index);
  }
  for (const level of levels) assert.equal(level.size, frames.length);
});
