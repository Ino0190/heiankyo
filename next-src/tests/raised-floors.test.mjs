import test from 'node:test';
import assert from 'node:assert/strict';
import { floors, floorAtPoint, floorBlocked, columnFoot, postBase, postSeat, postToDeck, displacedHeight } from '../src/world/raised-floors.js';
import { driving, steadyHeight } from '../src/player/steady-drive.js';

test('西対・寝殿と内裏の南北・東西の出入口は、人が通る幅で床が連続する', () => {
  for (const [x0,z0,x1,z1] of [[1578,922.64,1601,922.64],[164.85,-70,164.85,-100],[143,-98.23,155,-98.23]]) {
    const level=floorAtPoint(x0,z0).y;
    const steps=Math.ceil(Math.hypot(x1-x0,z1-z0)/.008);
    for(let i=0;i<=steps;i++){
      const x=x0+(x1-x0)*i/steps,z=z0+(z1-z0)*i/steps;
      for(const [dx,dz] of [[0,0],[.3,0],[-.3,0],[0,.3],[0,-.3]]){
        assert.equal(floorAtPoint(x+dx,z+dz)?.y,level);
        assert.equal(floorBlocked(x+dx,z+dz),false);
      }
    }
  }
});
test('柱は渡殿の取付でも礎石に載り、塗籠と脇の室の壁には当たる', () => {
  for(const r of floors.filter(r=>r.kind==='house'))assert.ok(r.home);
  const hall=floors.find(r=>r.label==='仁寿殿');
  const corridor=floors.find(r=>r.kind==='link' && Math.abs(r.z+83)<1 && Math.abs(r.x-165.7)<1);
  for (const [r, posts] of [[hall, [hall.posts[1]]], [corridor, corridor.posts]]) {
    for (const [x, z] of posts) {
      assert.equal(columnFoot(x,z,hall.old-1),postSeat(r));
      assert.equal(floorBlocked(x,z),true);
    }
  }
  const enclosed=floors.find(r=>r.label==='進物所');
  assert.equal(floorBlocked(enclosed.x,enclosed.wall[1]),true);
  const house=floorAtPoint(1605.85,922.10);
  const [cx,cz,w,d]=house.home;
  assert.equal(floorBlocked(cx+w-.4,cz-d+.4),true);
});
test('石の天端からの寸法と新設階段の蹴上げ', () => {
  assert.equal(postToDeck,.4);
  const flight=[929.84,929.46,929.02,928.62].map(z=>floorAtPoint(1606.48,z));
  assert.deepEqual(flight.map(r=>r.kind),['approach','step','step','house']);
  for(let i=1;i<flight.length;i++)assert.ok(flight[i].y>flight[i-1].y && flight[i].y-flight[i-1].y<.5);
  const first=floors.find(r=>r.kind==='stair'&&r.tread===0&&r.flight.label==='仁寿殿');
  assert.ok(first);
  const steps=floors.filter(r=>r.flight===first.flight);
  let level=first.flight.y;
  for(const step of steps){
    assert.ok(step.y<level && level-step.y<=.201);
    level=step.y;
  }
  assert.ok(level-first.soil<=.201);
});
test('高速走行では小さな凹凸を除き、大きな坂には追従する', () => {
  for(const kind of ['kumo','tin','mari']){
    assert.ok(driving(kind,{walk:true,hover:true}));
    assert.ok(driving(kind,{walk:true},15));
    assert.ok(driving(kind,{walk:true,y:5},15,true));
    assert.equal(driving(kind,{walk:true,y:5},15),false);
    assert.equal(driving(kind,{walk:true,room:{}},15),false);
    assert.equal(driving(kind,{walk:true},2),false);
  }
  let y=2;
  for(let i=0;i<120;i++)y=steadyHeight(y,2+.1*Math.sin(i),1/60);
  assert.equal(y,2);
  for(let i=0;i<180;i++)y=steadyHeight(y,3,1/60);
  assert.ok(y>2.86&&y<3);
  assert.equal(steadyHeight(y,20,1/60),20);
});

test('内裏と寝殿は既存の屋根の高さを保ち、礎石と上部の床を分ける', () => {
  const dairi = floors.find(r => r.label === '紫宸殿');
  const shinden = floorAtPoint(1605.85,922.10);
  assert.ok(dairi.structureY-dairi.y >= .419 && dairi.structureY-dairi.y <= .601);
  assert.ok(Math.abs(shinden.y-postSeat(shinden)-.45) < 1e-8);
  for (const r of [dairi, shinden]) {
    assert.equal(r.openFoundation,true);
    assert.ok(r.structureY>r.y);
    assert.ok(postBase(r)<postSeat(r) && postSeat(r)<r.y-.09);
    assert.ok(Math.abs(displacedHeight(r.x,r.z,r.old+5)-(r.structureY+5))<1e-9);
  }
});
