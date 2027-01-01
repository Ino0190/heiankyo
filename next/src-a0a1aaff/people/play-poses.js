// 今の版の HEIAN_ROBOT_ACTIONS と同じ姿勢・時刻。既存の表示用ボーンへ適用する。
import { THREE } from '../core/core.js';
const { Vector3, Matrix4, MathUtils } = THREE;
export const shots = { hold: 1.4, release: 1.55, end: 2.8 };
export const spins = { hold: .42, release: .62, end: 1.15 };
const keys = {
  yumi: [[0,{},0],[.45,{右肩振り:-150,左肩振り:-150,右肘曲げ:-20,左肘曲げ:-25},0],[.75,{右肩振り:-60,右肩開き:70,左肩振り:-110,左肩開き:-30,左肘曲げ:-40,首回転:40*.6},0],
   [1.4,{右肩開き:96,右肩振り:-5,左肩開き:93,左肩振り:-15,左肘曲げ:-135,首回転:40,首左右:-5,首前後:-4},0],[1.55,{右肩開き:96,右肩振り:-5,左肩開き:108,左肩振り:-5,左肘曲げ:-50,首回転:40,首左右:-5,首前後:-4},0] ,[2.2,{右肩開き:86,左肩開き:96,左肘曲げ:-45,首回転:40,首左右:-5},0],[2.8,{},0]],
  koma: [[0,{},0],[.42,{腰前屈:34,胴ひねり:-22,首前後:14,右肩ひねり:6,左肩ひねり:6,右肩前出し:.8,左肩前出し:.8,右肩振り:-58,左肩振り:-58,右肩開き:-30,左肩開き:-30,右肘曲げ:-16,左肘曲げ:-16,右腕伸縮:.9,左腕伸縮:.9,右手開閉:-14,左手開閉:-14,右股:-28,左股:-28,右膝曲げ:56,左膝曲げ:56,右足首:-28,左足首:-28,ルート上下:-5},0],[.62,{腰前屈:22,胴ひねり:34,右肩前出し:1.1,左肩前出し:1.1,右肩振り:-24,左肩振り:-24,右肩開き:-18,左肩開き:-18,右肘曲げ:-8,左肘曲げ:-8,右腕伸縮:1.2,左腕伸縮:1.2,右手開閉:18,左手開閉:18,右膝曲げ:42,左膝曲げ:42,ルート上下:-4},0],[.82,{腰前屈:12,胴ひねり:10,右肩振り:-4,左肩振り:-4,右肩開き:12,左肩開き:12,右膝曲げ:20,左膝曲げ:20,ルート上下:-2},0],[1.15,{},0]],
};

function anglesAt(frames, t) {
  let i = 0;
  while (i < frames.length - 2 && t >= frames[i+1][0]) i++;
  const [start, from] = frames[i], [end, to] = frames[i+1];
  const u = MathUtils.smoothstep(t, start, end), result = {};
  for (const n of new Set([...Object.keys(from), ...Object.keys(to)]))
    result[n] = MathUtils.lerp(from[n] ?? 0, to[n] ?? 0, u);
  return result;
}

const identity = new Matrix4();
const isHand = /^(手首ブロック|ジョー|中指|薬指)/;
const isHead = /^(頭 |耳|顔|口|目 |閉じ目|笑い目|ピンチ目|困り口|話す口|アンテナ)/;
const isUpper = /^(胴|リベット|ゼンマイ|メーター|ランドセル|ロケット|首バネ|肩半球|腕玉)/;


// Sample the original bend along the six exported pose slots for each flexible part.
export function playPose(H, kind, clip, t, dst, idle, shake = 0) {
  if (!keys[clip]) return false;
  const a = anglesAt(keys[clip], t), maru = kind === 'mari', kumo = kind === 'kumo', upperY = y => y - (maru ? 12.8 : 15.8);
  if (clip === 'yumi' && shake) {
    const q = performance.now()/1000, k = Math.min(shake, 1.6);
    a.右肩開き += Math.sin(q*31)*k*5;
    a.右肩振り += Math.sin(q*23+1)*k*4;
    a.左肘曲げ += Math.sin(q*37+2)*k*7;
    a.首前後 += Math.sin(q*19)*k*2;
  }
  const ops = new Map();
  const bones = H.bones.filter((b,i) => !i || b.slot > H.bones[i-1].slot);
  bones.forEach((b, i) => {
    const name = b.name, sign = name.includes('ミラー') || kumo && name.startsWith('左') ? -1 : 1, side = sign === 1 ? '右' : '左';
    const hand = isHand.test(name), arm = name.startsWith('腕玉'), shoulder = name.startsWith('肩半球');
    const head = isHead.test(name), neck = name.match(/^首バネ(\d)/);
    const leg = name.startsWith('脚玉'), foot = /^(足|つま先)/.test(name);
    const claw = kumo && name.match(/^[右左](肩|肘|二の腕|前腕|手首|掌|指)/);
    const groupKey = hand ? 'hand' : arm ? name : shoulder ? 'shoulder' : head ? 'head' : neck ? name : leg ? name : foot ? 'foot' : name;
    const count = (bones[i+1]?.slot ?? H.slots) - b.slot;
    for (let slot = 0; slot < count; slot++) {
      const offset = (b.slot + slot) * 12;
      if (!idle[offset] && !idle[offset+5] && !idle[offset+10]) {
        dst.fill(0, offset, offset + 12);
        continue;
      }
      const cache = groupKey + ':' + sign + ':' + slot;
      let M = ops.get(cache);
      if (!M) {
        M = identity.clone();
        const joint = (amount, x, y, axis, z = 0) => {
          if (!amount) return;
          const pivot = new Vector3(x,y,z).applyMatrix4(M), v = new Vector3(...axis).transformDirection(M);
          M.premultiply(new Matrix4().makeRotationAxis(v, MathUtils.degToRad(amount)).setPosition(
            pivot.clone().sub(pivot.clone().applyAxisAngle(v, MathUtils.degToRad(amount)))));
        };
        const slide = (amount, axis) => {
          if (!amount) return;
          const v = new Vector3(...axis).transformDirection(M).multiplyScalar(amount);
          M.premultiply(new Matrix4().makeTranslation(v.x,v.y,v.z));
        };
        const xAxis = [1,0,0], yAxis = [0,1,0], zAxis = [0,0,1];
        if (kumo && claw) {
          const angle = 24*Math.PI/180;
          const x = sign*Math.sin(angle)*8.5*1.3, z = 8+Math.cos(angle)*8.5;
          joint(a[side+'肩振り'],x,13.5,xAxis,z);
          joint(a[side+'肩開き'],x,13.5,[0,0,sign],z);
          if (/前腕|手首|掌|指/.test(claw[1]))
            joint(a[side+'肘曲げ'],x+sign*2,9.5,xAxis,z+8);
        }
        slide(kumo ? 0 : a.ルート上下, yAxis);
        if (!kumo && (head || neck || hand || isUpper.test(name))) {
          const flexible = /^(胴 |リベット|メーター(盤|針)|ロケット|ランドセル)/.test(name);
          const weight = flexible ? MathUtils.smoothstep(slot/Math.max(1,count-1), maru ? .2 : 0, maru ? .85 : 1) : /^ゼンマイ/.test(name) ? .56 : 1;
          joint((a.腰前屈||0)*weight, 0,43,xAxis);
          joint((a.胴ひねり||0)*weight,0,45,yAxis);
        }
        if (!kumo && (head || neck)) {
          const neckWeight = neck ? +neck[1]/6 : 1;
          joint((a.首回転||0)*neckWeight,0,upperY(102),yAxis);
          joint((a.首前後||0)*neckWeight,0,upperY(102),xAxis);
          joint((a.首左右||0)*neckWeight,0,upperY(102),zAxis);
        }
        if (arm || hand || shoulder) {
          slide(a[side+'肩前出し'], zAxis);
          joint(a[side+'肩ひねり'],0,upperY(94),[0,-sign,0]);
          if (!shoulder) {
            joint(a[side+'肩振り'],sign*26,upperY(maru?95:94),xAxis);
            joint(a[side+'肩開き'],sign*26,upperY(maru?95:94),[0,0,sign]);
            const bead = arm ? +name.match(/^腕玉 (\d+)/)[1]-(maru?57:39) : 0;
            const u = maru && count > 1 ? slot/(count-1) : bead / (maru?3:5);
            slide((a[side+'腕伸縮']||0)*(hand?1:u), [0,-1,0]);
            const w = maru ? MathUtils.smoothstep(u,13/29-.17,13/29+.17) : Math.max(0,(bead-1)/4);
            joint((a[side+'肘曲げ']||0)*(hand?1:w),sign*(maru ? 26+14*13/29 : 40),upperY(82),xAxis);
            if (/^ジョー/.test(name))
              joint((a[side+'手開閉']||0)*(name.startsWith('ジョー前')?1:-1),sign*40,upperY(63),xAxis,name.startsWith('ジョー前')?4.25:-4.25);
          }
        }
        if (leg || foot) {
          joint(a[side+'股'],sign*14,35.5,xAxis);
          const bead = leg ? +name.match(/^脚玉 (\d+)/)[1]-(maru?61:45) : 0;
          const w = maru && count > 1 ? MathUtils.smoothstep(slot/(count-1),15/26.5-.17,15/26.5+.17) : Math.max(0,(bead-1)/4);
          joint((a[side+'膝曲げ']||0)*(foot?1:w),sign*20,20.5,xAxis);
          if (foot)joint(a[side+'足首'],sign*20,9,xAxis);
        }
        ops.set(cache,M);
      }
      const pose = new Matrix4().set(...idle.subarray(offset,offset+12),0,0,0,1);
      const e = pose.premultiply(M).elements;
      dst.set([e[0],e[4],e[8],e[12],e[1],e[5],e[9],e[13],e[2],e[6],e[10],e[14]],offset);
    }
  });
  return true;
}
