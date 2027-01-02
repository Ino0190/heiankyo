import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

globalThis.location ??= new URL('https://example.invalid/heiankyo/next/');
globalThis.addEventListener ??= () => {};
globalThis.Worker ??= class {};


const element = () => ({
  style: {}, dataset: {}, classList: { add() {}, remove() {}, contains: () => false },
  addEventListener() {}, append() {}, after() {}, insertAdjacentHTML() {}, prepend() {}, remove() {},
  appendChild(child) { return child; }, querySelectorAll: () => Array.from({ length: 18 }, element), getContext: () => ({}),
  get children() { return [element(), element(), element(), element(), element()]; },
  get firstChild() { return element(); }, get firstElementChild() { return element(); },
  setAttribute() {}, getAttribute: () => null, querySelector: () => element(),
});
globalThis.document ??= {
  documentElement: { hasAttribute: () => false },
  createElement: element, body: element(), head: element(), addEventListener() {},
  getElementById: element, querySelector: element, querySelectorAll: () => [],
};
globalThis.window ??= { localStorage: { getItem: () => null } };
Object.defineProperty(globalThis, 'localStorage', { value: window.localStorage });
globalThis.fetch = async url => new Response(readFileSync(new URL('../' + url, import.meta.url)));
const { THREE } = await import('../src/core/core.js');
const { shapeOf, load, all, folk } = await import('../src/people/street.js');
const { cabin, entrancePlane, footboard } = await import('../src/people/carriage-body.js');
const { freightDeck, freightWheel, freightGeometry } = await import('../src/people/freight.js');
const { Mesh3 } = await import('../src/presentation/mesh.js');
const { addRiceBale, riceBaleGeometry } = await import('../src/people/haul-shapes.js');
const repeat = globalThis.setInterval;
globalThis.setInterval = (...args) => repeat(...args).unref();
const voices = await import('../src/story/voices.js').finally(() => { globalThis.setInterval = repeat; });
const { haulFinish } = await import('../src/presentation/haul-finish.js');
const clock = await import('../src/environment/clock.js');
await clock.load();
await load();

function vertices(geometry, material) {
  const { aM, position } = geometry.attributes;
  return Array.from({ length: aM.count }, (_, i) => i)
    .filter(i => aM.getX(i) === material)
    .map(i => [position.getX(i), position.getY(i), position.getZ(i)]);
}

test('網代車と檳榔毛車の前後の柱は、すべての距離で床から垂直に立つ', () => {
  for (const name of ['網代車', '檳榔車', '網代車空御簾', '檳榔車空御簾']) {
    for (const lod of [0,1,2]) {
      const shape = shapeOf(name, lod, true);
      const posts = vertices(shape, 92);
      for (const xSide of [-1,1]) for (const zSide of [-1,1]) {
        const corners = posts.filter(([x,,z]) => x*xSide > .66 && Math.abs(x)<cabin.halfWidth &&
          Math.abs(z - zSide * (entrancePlane - cabin.endPostDepth/2)) < .05);
        const atHeight = h => new Set(corners.filter(([,y]) => Math.abs(y - h) < 1e-5).map(([x,,z]) => [x,z].join(',')));
        const lower = atHeight(cabin.floor);
        assert.equal(lower.size, 4, name);
        assert.deepEqual(lower, atHeight(cabin.beam), name);
      }
      const reeds = vertices(shape, 89);
      assert.equal(reeds.some(([,y]) => y < 1.49), name.endsWith('御簾'));
      assert.ok(reeds.every(([, , z]) => Math.abs(z) < entrancePlane));
    }
  }
});

test('屋根の端と乗降口には20 cmの奥行きがあり、頂部は両端で反る', () => {
  for (const [name, material] of [['網代車',97],['檳榔車',96]]) {
    for (const lod of [0,1,2]) {
      const shape = shapeOf(name,lod,true);
      const cover = vertices(shape,material);
      const center = cover.filter(([,y,z]) => Math.abs(z) < 1e-4 && y >= cabin.beam - .073);
      const crown = Math.max(...center.map(([,y])=>y));
      const face = cabin.halfLength+cabin.endPostDepth/2;
      assert.ok(Math.abs(Math.max(...cover.map(([, ,z]) => Math.abs(z))) - face) < 1e-5);
      assert.ok(Math.max(...cover.map(([x]) => Math.abs(x))) < cabin.halfWidth + .045);
      for (const side of [-1,1]) {
        const shoulder = center.filter(([x,y]) => x*side > cabin.halfWidth-.10 && y < crown-.065);
        assert.ok(new Set(shoulder.map(([,y]) => y.toFixed(3))).size >= 2, name);
        const ends = cover.filter(([, ,z]) => Math.abs(z*side-face) < 1e-5);
        const rise = Math.max(...ends.map(([,y])=>y)) - crown;
        assert.ok(rise > .15 && rise < .18, name);
        const frame = vertices(shape,92).filter(([,y,z]) => y < cabin.beam+.001 && z*side > .90);
        const opening = Math.max(...frame.map(([, ,z]) => z*side));
        assert.ok(Math.abs(face-opening-.20) < 1e-5);
        assert.ok(Math.abs(opening-entrancePlane) < 1e-5);
        const { position, aM, normal } = shape.attributes;
        let faceVertices = 0;
        for(let i=0;i<position.count;i++){
          if(aM.getX(i)===material && position.getY(i)>cabin.beam && side*normal.getZ(i)>.999 &&
              Math.abs(position.getZ(i)*side-opening)<1e-5) faceVertices++;
        }
        assert.ok(faceVertices>=18, name);
      }
    }
  }
});

test('棟が屋根の中心を通り、平らな頂部の前後27 cmだけが反る', () => {
  for (const [name,material] of [['網代車',97],['檳榔車',96]]) {
    for (const lod of [0,1,2]) {
      const shape = shapeOf(name,lod,true);
      const face = cabin.halfLength+cabin.endPostDepth/2;
      const cover = vertices(shape,material).filter(([x,y])=>Math.abs(x)<1e-5&&y>cabin.beam+.06);
      const crowns = new Map();
      for (const [,y,z] of cover) crowns.set(z,Math.max(y,crowns.get(z)??0));
      const crown = Math.max(...[...crowns].filter(([z])=>Math.abs(z)<1e-5).map(([,y])=>y));
      assert.ok([...crowns].filter(([z])=>Math.abs(z)<face-.27-1e-5).every(([,y])=>Math.abs(y-crown)<1e-5));
      const ridge = vertices(shape,94).filter(([x,y])=>Math.abs(x)<.035&&y>crown);
      for (const side of [-1,1]) {
        const upturn = [...crowns].filter(([z,y])=>side*z>face-.27+1e-5&&side*z<face-1e-5&&y>crown+.002);
        assert.ok(upturn.length>=2);
        const end = ridge.filter(([, ,z])=>z*side>face+.036);
        assert.ok(end.length>5);
        assert.ok(Math.max(...end.map(([, ,z])=>z*side))<face+.09);
        assert.ok(end.every(([,y])=>y>crown+.16));
      }
    }
  }
});

test('網代車で左右から見える柱は窓の両端に二本ずつある', () => {
  for (const lod of [0,1,2]) {
    const exterior = name => vertices(shapeOf(name,lod,true),92).filter(([x])=>Math.abs(x)>cabin.halfWidth+.015);
    const posts = exterior('網代車');
    for (const side of [-1,1]) {
      const ends = new Set(posts.filter(([x,y])=>x*side>0&&y>2.51).map(([, ,z])=>z.toFixed(3)));
      assert.deepEqual([...ends].sort(),['-0.723','-0.783','0.723','0.783']);
    }
    assert.equal(exterior('檳榔車').length,0);
  }
});

test('網代車の物見は車輪より上にあり、檳榔毛車の側面は閉じている', () => {
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const nearSide = (mesh, y, z) => {
    const ray = new THREE.Raycaster(new THREE.Vector3(2.2,y,z),new THREE.Vector3(-1,0,0),0,1.47);
    return ray.intersectObject(mesh).length>0;
  };
  for (const lod of [0,1,2]) {
    const open = new THREE.Mesh(shapeOf('網代車',lod,true),mat);
    const closed = new THREE.Mesh(shapeOf('網代車空御簾',lod,true),mat);
    const biro = new THREE.Mesh(shapeOf('檳榔車',lod,true),mat);
    for (const z of [-.62,.62]) {
      assert.ok(nearSide(open,1.915,z));
      assert.ok(!nearSide(open,2.108,z));
      assert.ok(nearSide(closed,2.108,z));
      assert.ok(nearSide(biro,2.108,z));
    }
  }
});

test('檳榔毛車の下簾には両端の御簾より奥に布があり、開いた場合は脇へ寄る', () => {
  for (const lod of [0,1,2]) {
    for (const [name,closed] of [['檳榔車',false],['檳榔車空御簾',true]]) {
      const shape = shapeOf(name,lod,true);
      const cloth = vertices(shape,haulFinish.cloth);
      const reeds = vertices(shape,89);
      assert.ok(cloth.length>30);
      assert.ok(Math.max(...cloth.map(([, ,z])=>Math.abs(z))) < Math.min(...reeds.map(([, ,z])=>Math.abs(z))));
      for (const side of [-1,1]) {
        const hem = cloth.filter(([,y,z])=>y<1.66 && z*side>0);
        assert.ok(hem.length>4);
        const crossesCenter = hem.some(([x])=>x*side<.17) && hem.some(([x])=>x*side>0);
        assert.equal(crossesCenter,closed);
      }
    }
  }
});

test('前後の二枚布は車室の床から踏板を越え、間を空けて垂れる', () => {
  const mat = new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  for (const name of ['出衣松重','出衣紅の薄様']) {
    for (const lod of [0,1,2]) {
      const shape = shapeOf(name,lod,true);
      const cloth = vertices(shape,haulFinish.cloth);
      const mesh = new THREE.Mesh(shape,mat);
      assert.ok(cloth.length>40);
      assert.ok(Math.max(...cloth.map(([x])=>Math.abs(x))) < .62);
      for (const side of [-1,1]) {
        const edge = side>0 ? footboard.front : footboard.rear;
        assert.ok(cloth.some(([,y,z])=>Math.abs(y-footboard.top)<.008 && Math.abs(z*side-edge)<.018));
        const folds = cloth.filter(([,y,z])=>y<1.17 && z*side>0);
        assert.ok(folds.length>12);
        assert.ok(folds.every(([, ,z])=>z*side>edge));
        for (const x of [-.30,0,.30]) {
          const outside = new THREE.Raycaster(new THREE.Vector3(x,.901,side*2.18),new THREE.Vector3(0,0,-side),0,.9);
          assert.equal(outside.intersectObject(mesh).length,x===0?0:1);
          const inside = new THREE.Raycaster(new THREE.Vector3(x,1.47,side*.778),new THREE.Vector3(0,-1,0),0,.19);
          const hits = inside.intersectObject(mesh);
          assert.equal(hits.length,x===0?0:1);
          if(hits.length) assert.ok(Math.abs(hits[0].point.y-cabin.floor-.054)<1e-6);
        }
      }
    }
  }
});

test('轅は車体の縁で平行に通り、牛に近づくと軛の幅へ狭まる', () => {
  const mat = new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  for (const name of ['網代車','檳榔車']) {
    for (const lod of [0,1,2]) {
      const mesh = new THREE.Mesh(shapeOf(name,lod,true),mat);
      for (const side of [-1,1]) {
        const track = z => {
          const ray = new THREE.Raycaster(new THREE.Vector3(side*1.09,1.13,z),new THREE.Vector3(-side,0,0),0,.75);
          const hits = ray.intersectObject(mesh).map(({point})=>point.x*side);
          assert.equal(hits.length,2);
          return (hits[0]+hits[1])/2;
        };
        const near = track(.42);
        assert.ok(near>.79 && near<.83);
        assert.ok(Math.abs(track(1.52)-near)<.002);
        assert.ok(track(3.30)<near-.04);
        const last = track(5.02);
        assert.ok(last>.54 && last<.57);
      }
    }
  }
});

test('牛車の輪木は径を保ちながら、内側と車軸方向に厚くなる', () => {
  for (const name of ['網代車','檳榔車']) {
    for (const lod of [0,1,2]) {
      const shape = shapeOf(name,lod,false);
      const rim = vertices(shape,95).filter(([x,y,z])=>Math.abs(x)>1.07&&Math.abs(x)<1.34&&
        Math.hypot(y-.95,z)>.74);
      for (const side of [-1,1]) {
        const wheel = rim.filter(([x])=>x*side>0);
        const radii = wheel.map(([,y,z])=>Math.hypot(y-.95,z));
        assert.ok(Math.max(...radii)>.946&&Math.max(...radii)<.957);
        assert.ok(Math.min(...radii)<.795);
        const x = wheel.map(([x])=>x*side);
        assert.ok(Math.max(...x)-Math.min(...x)>.152);
      }
      assert.ok(shape.attributes.aH2.array.includes(5));
    }
  }
});

test('軛は肩の頂部に合い、檳榔毛車と東三条殿の牛に赤い帯が付く', () => {
  const cart = shapeOf('網代車',0,true);
  const ox = shapeOf('牛ame',0,true);
  const mat = new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  const height = (geometry,z) => {
    const ray = new THREE.Raycaster(new THREE.Vector3(.011,1.66,z),new THREE.Vector3(0,-1,0),0,.40);
    return ray.intersectObject(new THREE.Mesh(geometry,mat)).map(hit=>hit.point.y);
  };
  const shoulder = Math.max(...height(ox,.372));
  const yoke = height(cart,5.572);
  assert.ok(shoulder>1.39);
  assert.ok(yoke.length>=2);
  assert.ok(Math.min(...yoke)-shoulder > -.021 && Math.min(...yoke)-shoulder < .032);
  for (const lod of [0,1,2]) {
    const decoration=shapeOf('牛の飾り',lod,true);
    const strap=vertices(decoration,haulFinish.cloth);
    const prize=vertices(decoration,haulFinish.bronze);
    assert.ok(strap.some(([x,y,z])=>x>.42&&y>1.03&&z<.25));
    assert.ok(strap.some(([x,y,z])=>x<-.42&&y>1.03&&z<.25));
    assert.ok(prize.some(([x,,z])=>Math.abs(x)<.03&&z>1.17));
  }
  const processions=all().filter(t=>t.gyoretsu);
  for(const t of processions){
    const wearing=t.biro||t.gyoretsu.id==='tt_higashisanjo';
    assert.equal(t.m.some(([name])=>name==='牛の飾り'),wearing);
    assert.ok(!t.parked.some(([name])=>name==='牛の飾り'));
  }
  assert.ok(all().filter(t=>t.name.includes('荷車')).every(t=>!t.m.some(([name])=>name==='牛の飾り')));
});

test('荷車は荷台との隙間に軸が通り、走る車輪だけが車軸を中心に回る', () => {
  for (const name of ['荷車','空荷車']) {
    for (const lod of [0,1,2]) {
      const shape = shapeOf(name, lod, false);
      const { aM, aG, aH2, position } = shape.attributes;
      const wheels = vertices(shape, haulFinish.wheel);
      assert.ok(wheels.length > 100);
      assert.ok(Math.min(...wheels.map(([x]) => Math.abs(x))) > 1.18);
      const rim = wheels.filter(([x,y,z])=>Math.abs(Math.abs(x)-freightWheel.halfTrack)>.058 &&
        Math.hypot(y-freightWheel.y,z-freightWheel.z)>.60);
      const radii = rim.map(([,y,z])=>Math.hypot(y-freightWheel.y,z-freightWheel.z));
      assert.ok(Math.abs(Math.max(...radii)-freightWheel.radius)<.001);
      assert.ok(Math.min(...radii)<.76);
      assert.ok(Math.max(...rim.map(([x])=>Math.abs(Math.abs(x)-freightWheel.halfTrack)))>.088);
      const spokes = wheels.filter(([, y, z]) => Math.hypot(y - freightWheel.y,z - freightWheel.z) < .20);
      assert.ok(spokes.length > 80, name);
      assert.ok(spokes.some(([x]) => x > 0) && spokes.some(([x]) => x < 0));
      const exposed = vertices(shape, haulFinish.timber).some(([x,y,z]) =>
        x > 1.20 && Math.abs(y - freightWheel.y) < .08 && Math.abs(z - freightWheel.z) < .08);
      assert.ok(exposed, name);
      for (let i=0; i<position.count; i++) {
        if (aM.getX(i) === haulFinish.wheel) {
          assert.equal(aH2.getY(i), 5);
          assert.ok(Math.abs(aG.getX(i) - freightWheel.y) < 1e-6);
          assert.ok(Math.abs(aG.getY(i) - freightWheel.z) < 1e-6);
        } else assert.notEqual(aH2.getY(i), 5);
      }
      assert.ok(!shapeOf(name,lod,true).attributes.aH2.array.includes(5));
      const straw = vertices(shape, haulFinish.straw);
      if (!lod && name === '荷車') assert.ok(straw.length > 100);
      if (name === '空荷車') assert.equal(straw.length, 0);
    }
  }
});

test('走る荷車と置く荷車は、同じ車体と積荷の頂点を使う', () => {
  for (const [name,cargo] of [['荷車','mixed'],['空荷車',null]]) {
    for (const lod of [0,1,2]) {
      const frozen = shapeOf(name,lod,true);
      const shared = freightGeometry(cargo,lod);
      assert.deepEqual(frozen.attributes.position.array,shared.attributes.position.array);
      assert.deepEqual(frozen.attributes.aM.array,shared.attributes.aM.array);
    }
  }
  const empty = freightGeometry(null,1).attributes.position.array;
  for(const kind of ['rice','rice-light','rice-heavy','charcoal']) {
    const cargo = freightGeometry(kind,1).attributes.position.array;
    assert.deepEqual(cargo.subarray(0,empty.length),empty);
  }
});

test('肩を太くしても蹄の高さが揃い、青毛、栗毛、赤みのある毛が区別できる', () => {
  const oxen = ['牛kuro','牛cha','牛ame'].map(name => shapeOf(name,0,false));
  const span = vertices(oxen[0],85).filter(([,y,z]) => y > 1.12 && Math.abs(z - .20) < .19);
  assert.ok(Math.max(...span.map(([,y]) => y)) > 1.40);
  const samples = oxen.map(g => {
    const { color, aM, aH2, position } = g.attributes;
    assert.ok(aH2.array.includes(6));
    assert.ok(Math.abs(Math.min(...Array.from({length:position.count},(_,i)=>position.getY(i)))) < .018);
    return color.getX(aM.array.indexOf(85));
  });
  assert.ok(samples[0] < samples[1] && samples[1] < samples[2]);
});

test('牛車の表皮を側面・妻・屋根の向きに沿わせる', () => {
  const close = (x,y) => Math.abs(x-y)<1e-5;
  for(const [name,material] of [['網代車',97],['檳榔車',96]]) for(const lod of [0,1,2]) {
    const { position, normal, uv, aM } = shapeOf(name,lod,true).attributes;
    const counts = {side:0,end:0,roof:0};
    for(let i=0;i<position.count;i++) {
      if(aM.getX(i)!==material) continue;
      const x=position.getX(i), y=position.getY(i), z=position.getZ(i);
      if(y<cabin.beam-.08 && Math.abs(normal.getX(i))>.995) {
        assert.ok(close(uv.getX(i),z) && close(uv.getY(i),y-(cabin.beam-.071)));
        counts.side++;
      } else if(close(Math.abs(z),entrancePlane) && Math.abs(normal.getZ(i))>.999) {
        assert.ok(close(uv.getX(i),x));
        counts.end++;
      } else if(y>cabin.beam+.06 && Math.abs(x)<.58 && Math.abs(z)<.93) {
        assert.ok(close(uv.getX(i),z) && close(uv.getY(i),x));
        counts.roof++;
      }
    }
    assert.ok(Object.values(counts).every(n=>n>0),name);
  }
});

test('荷台の俵は人夫が担ぐ俵の寸法と揃え、見る距離が変わっても並ぶ数を保つ', () => {
  const carried = riceBaleGeometry();
  carried.computeBoundingBox();
  const expected = carried.boundingBox.getSize(new THREE.Vector3());
  const close = (a,b) => Math.abs(a-b)<.035;
  for(const lod of [0,1,2]) {
    const bunch=freightGeometry(null,lod).attributes.position.count;
    for(const [kind,n,baleLod] of [
      ['rice-light',6,Math.max(1,lod)], ['rice',12,Math.max(1,lod)],
      ['rice-heavy',22,Math.max(1,lod)], ['mixed',4,lod],
    ]) {
      const single=new Mesh3();
      addRiceBale(single,0,0,0,baleLod);
      const size=single.m.length;
      const { position } = freightGeometry(kind,lod).attributes;
      if(kind!=='mixed') assert.equal(position.count,bunch+n*size);
      const centers = new Set();
      for(let j=0;j<n;j++) {
        const box=new THREE.Box3();
        for(let i=bunch+j*size;i<bunch+(j+1)*size;i++)
          box.expandByPoint(new THREE.Vector3().fromBufferAttribute(position,i));
        const span=box.getSize(new THREE.Vector3()), p=box.getCenter(new THREE.Vector3());
        assert.ok(close(span.x,expected.x) && close(span.y,expected.y) && close(span.z,expected.z),
          [kind,lod,...span,...expected].join(' '));
        assert.ok(box.min.y>=freightDeck.top-.02);
        centers.add([p.x,p.y,p.z].map(v=>v.toFixed(2)).join());
      }
      assert.equal(centers.size,n);
    }
  }
});

test('牛車の供は行列番号や街路名を呼ばず、名のある車だけ主人の呼び名を使う', () => {
  voices.load({ say: [{ at:'any', who:'従者', if:'kugyo', t:'道をあけよ、{master}のお車である' }] },{}, {});
  const groups=all().filter(t=>t.gyoretsu);
  const state=groups.map(t=>[t.seen,t.d,t.form]);
  try {
    for(const t of groups) Object.assign(t,{ seen:true,d:0,form:'m' });
    for(const p of folk(20).filter(p=>p.master && p.who==='従者')) {
      p.tags=new Set(['any']);
      if(p.body.troupe.gyoretsu.id) {
        assert.equal(p.lord,p.body.troupe.gyoretsu.name);
        assert.equal(voices.lineFor(p,10,'passingCart'),null);
        assert.equal(voices.lineFor(p,10,'kugyo'),'道をあけよ、'+p.lord+'のお車である');
      } else {
        assert.equal(p.lord,undefined);
        assert.equal(voices.lineFor(p,10,'kugyo'),null);
        assert.equal(voices.lineFor(p,10,'passingCart'),'道を開けよ、お車のお通りだ');
      }
    }
  } finally {
    groups.forEach((t,i)=>[t.seen,t.d,t.form]=state[i]);
  }
});
