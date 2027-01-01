import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

globalThis.document={documentElement:{hasAttribute:()=>false}};
const { THREE } = await import('../src/core/core.js');
const { boatCamera } = await import('../src/player/boat-camera.js');
const deck = JSON.parse(readFileSync(new URL('../../next/data/fune.json',import.meta.url))).hull;
const vertices=[];
for(let i=0;i<deck.length;i+=9)vertices.push(new THREE.Vector3(...deck.slice(i,i+3)));
const ground = () => -1e3;
const open = () => false;

test('第三者視点は向きと画面比率が変わっても舟全体と乗客を映す',()=>{
  for(const aspect of [1.7,.45])for(const heading of [0,1.7,Math.PI]){
    const hull=new THREE.Group();
    hull.position.set(100,-5,120);
    hull.rotation.set(0,heading,.013);
    hull.updateMatrixWorld();
    const cam=new THREE.PerspectiveCamera(55,aspect,.15,150);
    const ride={hull,side:1,bridge:0,boarding:1};
    boatCamera(cam,{yaw:heading,pitch:.05},ride,ground,open);
    for(const p of [...vertices,new THREE.Vector3(0,2,-.55)]){
      const q=p.clone().applyMatrix4(hull.matrixWorld).project(cam);
      assert.ok(Math.abs(q.x)<1&&Math.abs(q.y)<1&&q.z>0,{aspect,heading,q});
    }
  }
});

test('橋の下では視点を下げ、遮蔽物の手前に収める',()=>{
  const hull=new THREE.Group(), cam=new THREE.PerspectiveCamera(55,1.7,.15,150);
  hull.updateMatrixWorld();
  const eye={pitch:0,yaw:0};
  const ride={hull,bridge:0,side:1,boarding:1};
  const afar=boatCamera(cam,eye,ride,ground,open), high=cam.position.y;
  ride.bridge=1;
  const near=boatCamera(cam,eye,ride,ground,open);
  assert.ok(near<afar&&cam.position.y<high-1.5);
  boatCamera(cam,eye,ride,ground,(_x,z)=>z>2.3);
  assert.ok(cam.position.z<2.3&&cam.position.z>0);
  assert.ok(new THREE.Vector3(0,1.4,-.55).project(cam).y<1);
});
