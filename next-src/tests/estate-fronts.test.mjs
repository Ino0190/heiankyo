import assert from 'node:assert/strict';
import test from 'node:test';
import { dressTile } from '../src/world/estate-fronts.js';
import { residences, palaces } from '../src/world/estate-layout.js';
import { estate, buildings } from '../src/world/shinden-bays.js';

function empty(far = false) {
  return { pos:new Int16Array(), nor:new Int8Array(), color:new Uint8Array(), idx:new Uint16Array(), ranges:new Uint32Array(far ? 32 : 0) };
}
const origin = (a,b,far=false) => {
  const size=far ? 960 : 240;
  return [(a+.5)*size,0,(b+.5)*size,far ? .016 : .012];
};
function curtains(data,start=0,len=data.idx.length) {
  let count=0;
  for (let i=start;i<start+len;i+=3) if (data.nor[4*data.idx[i]+3]===17) count++;
  return count;
}

test('街の実測棟は重複せず、既存の山吹殿四棟を含む',()=>{
  assert.equal(new Set(residences.map(r=>r[0]+','+r[1])).size,residences.length);
  for (const b of buildings) assert.equal(residences.filter(r=>Math.abs(r[0]-estate.x-b.x)<.1 && Math.abs(r[1]-estate.z-b.z)<.1).length,1);
  assert.ok(residences.every(([x,z,w,d,nx,nz,sx,sz])=>w>0 && d>0 && nx>sx && nz>sz && sx>0 && sz>0));
});

test('240m境界をまたぐ棟でも、遠景の各範囲と中景・近景に同数の御簾が出る',()=>{
  const row=residences.find(([x,z,w,d])=>Math.floor((x-w)/240)!==Math.floor((x+w)/240));
  assert.ok(row);
  const [x,z]=row, a=Math.floor(x/960),b=Math.floor(z/960),far=empty(true);
  dressTile('2_'+a+'_'+b,origin(a,b,true),far);
  assert.ok(curtains(far)>0);
  let at=0;
  for(let j=0;j<4;j++) for(let i=0;i<4;i++){
    const A=a*4+i,B=b*4+j,k=(j*4+i)*2;
    assert.equal(far.ranges[k],at);
    const len=far.ranges[k+1];
    for(const level of [0,1]){
      const near=empty();
      dressTile(level+'_'+A+'_'+B,origin(A,B),near);
      assert.equal(curtains(near),curtains(far,at,len));
      assert.ok(near.idx.every(v=>v<near.pos.length/4));
    }
    at+=len;
  }
  assert.equal(at,far.idx.length);
});

test('清涼殿は東の壁面と箱の蓋だけ開き、脇壁と同色の柱を残す',()=>{
  const [name,x,z,w,d,nx,nz,front,top,low,high]=palaces.find(row=>row[0]==='清涼殿');
  assert.equal(front,'east');
  const a=Math.floor(x/240),b=Math.floor(z/240),o=origin(a,b),data=empty();
  const east=x+w,west=x-w,north=z-d,south=z+d,mid=(high+low)/2;
  const triangles=[
    [[east,low,north],[east,low,south],[east,mid,south]], // 東面
    [[east,mid,north],[west,mid,north],[west,mid,south]], // 旧壁の天板
    [[east,low,north],[west,low,north],[west,mid,north]], // 北側の壁
    [[east-.13,low,south],[east,low,south+.14],[east,mid,south+.14]], // 同じ材の丸柱
  ];
  data.pos=new Int16Array(48);data.nor=new Int8Array(48);data.color=new Uint8Array(48);
  for(const [i,t] of triangles.entries()) for(const [j,p] of t.entries()){
    const k=4*(3*i+j);
    for(let c=0;c<3;c++)data.pos[k+c]=Math.round((p[c]-o[c])/o[3]);
    data.nor[k+(i===1?1:0)]=127;
    data.color.set([70,59,51],k);
  }
  data.idx=Uint16Array.from({length:12},(_,i)=>i);
  dressTile('0_'+a+'_'+b,o,data);
  assert.deepEqual(Array.from(data.idx).filter(v=>v<12),[6,7,8,9,10,11]);
});
