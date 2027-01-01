import { THREE } from '../core/core.js';

const { Vector3, Quaternion, MathUtils } = THREE;
// 現行版の射手の手の位置を、cm から m へ。+x が的側の手。
const poses = [
  [0,   [.29,.93,.14], [-.29,.90,0]],
  [.32, [.32,1.17,.22], [.14,1.21,.22]],
  [.5,  [.32,1.17,.22], [.14,1.21,.22]],
  [1,   [.22,1.79,.22], [.06,1.85,.20]],
  [1.9, [.70,1.55,0],  [-.20,1.39,0]],
  [2.4, [.70,1.55,0],  [-.20,1.39,0]],
  [2.65,[.68,1.35,0],  [-.34,1.37,-.06]],
  [3.2, [.68,1.35,0],  [-.34,1.37,-.06]],
  [3.8, [.29,.93,.14], [-.29,.90,0]],
];
const up = new Vector3(0,-1,0), v = new Vector3(), normal = new Vector3();
const records = new WeakMap();

function arm(attrs, sign) {
  const points = [];
  const { position, normal, aM } = attrs;
  const glove = sign > 0 ? 43 : 42;
  for (let i=0;i<position.count;i++) {
    const id = aM.getX(i);
    if (id !== glove && id !== glove-2) continue;
    points.push([i,new Vector3().fromBufferAttribute(position,i),new Vector3().fromBufferAttribute(normal,i)]);
  }
  const anchor = new Vector3(sign*.26,1.31,.015);
  const palm = new Vector3();
  let count = 0;
  for (const [i,p] of points) if (aM.getX(i)===glove) { palm.add(p); count++; }
  if (count) palm.divideScalar(count);
  else palm.set(sign*.28,.89,.035);
  const rest = palm.clone().sub(anchor);
  return { points, anchor, rest:rest.normalize(), length:palm.distanceTo(anchor), q:new Quaternion() };
}
function bend(attrs, limb, end) {
  const { points, anchor, rest, length, q } = limb;
  v.copy(end).sub(anchor);
  const scale = v.length()/length;
  q.setFromUnitVectors(length > .1 ? rest : up, v.normalize());
  for (const [i,p,n] of points) {
    v.copy(p).sub(anchor);
    v.addScaledVector(rest,v.dot(rest)*(scale-1)).applyQuaternion(q).add(anchor);
    normal.copy(n).applyQuaternion(q);
    attrs.position.setXYZ(i,v.x,v.y,v.z);
    attrs.normal.setXYZ(i,normal.x,normal.y,normal.z);
  }
}

export function archers(person, time) {
  const attrs = person.m.geometry.attributes;
  let record = records.get(person);
  if (!record) {
    record = { arms:[arm(attrs,1),arm(attrs,-1)], hands:[new Vector3(),new Vector3()] };
    records.set(person,record);
  }
  const t = Math.min(time,poses.at(-1)[0]);
  const pull = time < 2.4 ? MathUtils.smoothstep(time,.35,.66) : 0;
  if (record.t===t && record.x===person.v.x && record.z===person.v.z && record.yaw===person.yaw)
    return {grip:record.hands[0],draw:record.hands[1],pull};
  Object.assign(record,{t,x:person.v.x,z:person.v.z,yaw:person.yaw});
  let i = 1;
  while (t > poses[i][0]) i++;
  const [a,...from] = poses[i-1], [b,...to] = poses[i];
  const q = MathUtils.smoothstep(t,a,b), { hands, arms } = record;
  hands.forEach((hand,k) => {
    hand.fromArray(from[k]).lerp(v.fromArray(to[k]),q);
    bend(attrs,arms[k],hand);
    hand.applyAxisAngle(THREE.Object3D.DEFAULT_UP,person.yaw).add(person.v);
  });
  attrs.position.needsUpdate = attrs.normal.needsUpdate = true;
  return { grip:hands[0], draw:hands[1], pull };
}
