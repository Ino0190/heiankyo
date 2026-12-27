import * as bus from '../core/bus.js';
import { THREE, hypot, hash } from '../core/core.js';
import { PERSON } from '../core/ledger.js';
import { robe, standY, nearShape, farShape, bodies, aside } from './body.js';
import { whereAt } from './day.js';
/* 名前のある人を、予定どおりの場所に描く。どこで何をしているかは day.js が答え、ここは描くだけ */
// 描く距離は PERSON.reach、今の版の姿にする距離は PERSON.named（core/ledger.js）。姿・色・立つ高さは body.js
const LOOKS = ['官', '庶', '女', '僧'];
let world;
const meshes = {};
// away＝いまは別の場所（置き物の場面など）にいる人の id。hold＝話していて引き止めている人の id（1人だけ。立ち止まってこちらを向く）
const away = new Set(),
  hold = { id: null };
// 話している人を引き止める・場面に使われている人をいつもの場所に出さない（知らせは story/talk.js・setpiece.js から）
bus.on('talk.start', ({ id, setpiece }) => { if (!setpiece) Object.assign(hold, { id, at: null }); });
bus.on('talk.end', () => Object.assign(hold, { id: null, at: null }));
bus.on('scene.take', ({ who }) => away.add(who));
bus.on('scene.free', ({ who }) => away.delete(who));
// 予定より先に決まる立ち方。id → f(時) → { x, z, yaw, job:[しぐさ, 沈む深さ, 道具] }（story/hibi.js）。null なら予定のまま
export const stands = new Map();
export const near = []; // いま描いている人：{ p=人のデータ, now=いま, d=カメラからの距離 }。近い順。話しかける・声を出す・よける、はここから選ぶ
export async function load() {
  world = await (await fetch('data/people.json')).json();
  for (const p of world.people) {
    const k = [...p.id].reduce((s, q) => (s * 31 + q.charCodeAt(0)) % 9973, 7);
    if (/^(僧|沙弥)$/.test(p.who)) p.look = '僧';
    p.tint = robe(p.look, (k % 97) / 97);
    p.seed = hash(k, p.plan.length);
    p.size = p.age && p.age < 16 ? 0.72 + p.age * 0.013 : 0.96 + p.seed * 0.08;
  }
  for (const look of LOOKS)
    meshes[look] = [false, true].map((far) => {
      const m = bodies(far ? farShape(look) : nearShape(look), world.people.length); // 近くは今の版の姿
      m.frustumCulled = false;
      m.count = 0;
      return m;
    });
}
export const person = (id) => world?.people.find((p) => p.id === id); // 姿と衣の色（story/kao.js）
const M = new THREE.Matrix4(),
  P = new THREE.Vector3(),
  Q = new THREE.Quaternion(),
  S = new THREE.Vector3(),
  UP = new THREE.Vector3(0, 1, 0);
export function tick(cam, hour, on) {
  near.length = 0;
  for (const look in meshes) for (const m of meshes[look]) m.count = 0;
  for (const p of world.people) {
    if (away.has(p.id)) continue;
    const now = whereAt(p, hour, on, world);
    if (!now || now.hidden) continue;
    Object.assign(now, stands.get(p.id)?.(hour));
    if (now.hidden) continue;
    if (hold.id === p.id) {
      if (hold.at) Object.assign(now, hold.at);
      else {
        if (now.walking) aside(now); // よけている途中なら、その場で止まる
        hold.at = { x: now.x, z: now.z };
        Object.assign(now, hold.at);
      }
      now.walking = false;
      now.job = null; // 話している間は、手を止めて立つ
      now.yaw = Math.atan2(cam.x - now.x, cam.z - now.z);
    } // 話し終えたら hold.id を null にし、予定の場所へ戻す
    const y = standY(now.x, now.z),
      d = hypot(now.x - cam.x, y + 1.4 - cam.y, now.z - cam.z);
    if (d > PERSON.reach) continue;
    near.push({ p, now, d, y });
    const m = meshes[p.look][d < PERSON.named ? 0 : 1],
      i = m.count++,
      g = m.geometry.attributes,
      face = now.yaw ?? (d < 4 ? Math.atan2(cam.x - now.x, cam.z - now.z) : p.seed * 6.28); // 近くへ来た人には向く
    M.compose(P.set(now.x, y - (now.job?.[1] || 0), now.z), Q.setFromAxisAngle(UP, face), S.setScalar(p.size));
    m.setMatrixAt(i, M);
    g.iW.setXYZW(i, now.walking ? world.speed : 0, 1, p.seed, 1);
    g.iW2.setX(i, now.job?.[0] || 0);
    g.iC.setXYZW(i, p.tint.r, p.tint.g, p.tint.b, 3);
  }
  near.sort((a, b) => a.d - b.d);
  for (const look in meshes)
    for (const m of meshes[look]) {
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = m.geometry.attributes.iW.needsUpdate = m.geometry.attributes.iC.needsUpdate = m.geometry.attributes.iW2.needsUpdate = true;
    }
}

// 遠目の一覧（toome.js）
export const far = (hour, on) =>
  world.people.flatMap((p) => {
    if (away.has(p.id)) return [];
    const now = whereAt(p, hour, on, world);
    if (!now || now.hidden) return [];
    Object.assign(now, stands.get(p.id)?.(hour));
    return now.hidden ? [] : [{ x: now.x, z: now.z, yaw: now.yaw ?? p.seed * 6.28, look: p.look, tint: p.tint, s: p.size, sink: now.job?.[1] }];
  });
