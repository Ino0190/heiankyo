import assert from 'node:assert/strict';
import test from 'node:test';
import { buildings, openings, postRadius } from '../src/world/shinden-bays.js';

test('南面の十九間は柱の内側に納まり、北東の塗籠は閉じる', () => {
  const widths = [];
  for (const h of buildings) {
    const bays = openings(h), south = bays.filter(b => b.side === 'south');
    widths.push(south.length);
    assert.equal(south.filter(b => b.entry).length, 1);
    for (const [i, b] of south.entries()) {
      assert.ok(Math.abs(b.x - b.span / 2 - (h.x - h.w + i * b.span)) < 1e-6);
      assert.equal(b.z, h.z + h.d);
      assert.ok(b.span - 2 * postRadius > 2.4);
    }
    assert.equal(bays.filter(b => b.side === 'north').length, h.nx - h.store[0]);
    assert.equal(bays.filter(b => b.side === 'east').length, h.nz - h.store[1]);
    assert.ok(bays.filter(b => b.side === 'north').every(b => b.x < h.x + h.w - h.store[0]*b.span));
    assert.ok(bays.filter(b => b.side === 'east').every(b => b.z > h.z - h.d + h.store[1]*b.span));
  }
  assert.deepEqual(widths, [6,5,3,5]);
});

test('垂衣の上端は笠の内側にあり、人体と布を別の素材で描ける', async () => {
  globalThis.document ??= { documentElement: { hasAttribute: () => false } };
  const { THREE } = await import('../src/core/core.js');
  const { withVeil } = await import('../src/people/tareginu.js');
  const body = new THREE.BoxGeometry().toNonIndexed(), count = body.attributes.position.count;
  body.setAttribute('aM', new THREE.Float32BufferAttribute(new Float32Array(count).fill(30),1));
  body.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(count*3).fill(.3),3));
  for (const simple of [false,true]) {
    const rim = { x:.401, z:.427, y:1.469 }, g = withVeil(body,rim,simple);
    const { position,uv,aM,normal } = g.attributes;
    assert.deepEqual(g.groups.map(b => [b.start,b.materialIndex]), [[0,0],[count,1]]);
    assert.equal(g.groups[1].count,position.count-count);
    assert.deepEqual(position.array.slice(0,count*3),body.attributes.position.array);
    let top=0, hem=0;
    for(let i=count;i<position.count;i++){
      assert.equal(aM.getX(i),31);
      assert.ok(Math.abs(Math.hypot(normal.getX(i),normal.getY(i),normal.getZ(i))-1)<.001);
      if(uv.getY(i)===1){
        top++;
        assert.ok(Math.abs(position.getY(i)-rim.y)<1e-5);
        assert.ok(Math.abs(Math.hypot(position.getX(i)/rim.x,position.getZ(i)/rim.z)-.95)<1e-5);
      } else if(uv.getY(i)===0){
        hem++;
        assert.ok(position.getY(i)<rim.y-.65);
      }
    }
    assert.ok(top>0 && hem>0);
  }
});
