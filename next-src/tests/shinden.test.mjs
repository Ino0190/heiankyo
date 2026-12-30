import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';

const asset = (name) => readFileSync(new URL('../data/odou/' + name, import.meta.url));
const room = JSON.parse(asset('odou.json')).chunagon;
const items = JSON.parse(asset('chunagon-fittings.json'));

test('街の三棟に元の調度・住人と同じ頂点と当たりを置ける', () => {
  const data = gunzipSync(asset('chunagon.bin.gz'));
  assert.deepEqual(new Set(items.map(item => item.hall)), new Set([0, 1, 2]));
  assert.deepEqual(items.filter(item => item.person).map(item => item.person).sort(), room.people.map(person => person.id).sort());
  for (const item of items) {
    const [x0, x1, z0, z1] = room.floors[item.hall];
    assert.ok(item.x >= x0 && item.x <= x1 && item.z >= z0 && item.z <= z1);
    if (item.block >= 0) {
      const [left, right, rear, front] = room.blocks[item.block];
      assert.ok(Math.abs((left + right) / 2 - item.x) < 0.01 && Math.abs((rear + front) / 2 - item.z) < 0.01);
    }
    assert.ok(item.ranges.length);
    for (const [part, start, n] of item.ranges) {
      const p = room.parts[part];
      assert.ok(start >= 0 && n > 0 && n % 3 === 0 && start + n <= p.n);
      // 庭や建物の範囲を誤って拾うと、同じ場所にもう一つの床や柱が現れる。
      for (let j = p.at + start; j < p.at + start + n; j++) {
        const x = data.readFloatLE(j * 36), z = data.readFloatLE(j * 36 + 8);
        assert.ok(Math.abs(x - item.x) < 2.2 && Math.abs(z - item.z) < 2.2);
      }
    }
  }
});
