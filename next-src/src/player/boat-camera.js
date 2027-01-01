import { THREE } from '../core/core.js';

const up = new THREE.Vector3(0,1,0);
const target = new THREE.Vector3(), desired = new THREE.Vector3(), point = new THREE.Vector3();
const direction = new THREE.Vector3();
const { clamp, lerp, smoothstep } = THREE.MathUtils;

export function boatCamera(cam, eye, ride, ground, solid) {
  const { hull, bridge, side, boarding } = ride;
  const portrait = cam.aspect < 1;
  const heading = hull.rotation.y;
  const orbit = Math.atan2(Math.sin(eye.yaw-heading),Math.cos(eye.yaw-heading));
  const rear = lerp(portrait ? 10.7 : 8.2,portrait ? 6.2 : 5.3,bridge);
  const height = lerp(4.1+clamp(eye.pitch,-.6,.6)*2,1.45,bridge);
  target.set(0,lerp(1.3,.86,bridge),-.85).applyMatrix4(hull.matrixWorld);
  desired.set(side*lerp(4.5,.85,bridge),height,rear)
    .applyAxisAngle(up,orbit * (1-bridge)).applyMatrix4(hull.matrixWorld);

  // Shorten the boom at the quay or beneath a bridge before the camera reaches masonry.
  direction.copy(desired).sub(target);
  const length = direction.length();
  direction.normalize();
  let distance = length;
  for(let span=.65;span<length;span+=.32){
    point.copy(target).addScaledVector(direction,span);
    if(point.y<ground(point.x,point.z)+.16 || solid(point.x,point.z,point.y-.14,point.y+.10)){
      distance=Math.max(.82,span-.32);
      break;
    }
  }
  desired.copy(target).addScaledVector(direction,distance);
  cam.position.lerp(desired,lerp(.28,1,smoothstep(boarding,0,1)));
  cam.lookAt(target);
  cam.fov = portrait ? 56 : 49;
  cam.near = .12;
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  return distance;
}
