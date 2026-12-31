// 高速走行中は小さな起伏を遊びの範囲に収め、坂と段差には滑らかに追従する。
// dt に依存しない。場面移動の高さは元の位置に補間しない。
export function driving(kind,eye,speed=0,onRoof=false) {
  return (kind==='tin'||kind==='kumo'||kind==='mari') && !!eye.walk && !eye.room && !eye.ride && (eye.y==null || onRoof) &&
    (!!eye.hover || !!eye.rush || !!eye.rushTo || speed>=(onRoof && kind==='kumo' ? 6.5 : 10));
}
export function steadyHeight(previous,surface,dt) {
  const delta=surface-previous;
  if(!Number.isFinite(previous)||Math.abs(delta)>3)return surface;
  const beyond=Math.max(0,Math.abs(delta)-.12);
  return previous+Math.sign(delta)*Math.min(beyond,beyond*(1-Math.exp(-dt*5)) + Math.max(0,beyond-.36)*Math.min(1,dt*9));
}
