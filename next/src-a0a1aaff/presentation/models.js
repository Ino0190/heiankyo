import { THREE, gunzip } from '../core/core.js';
import { withVeil } from '../people/tareginu.js';
/* 今の版から書き出した形（tools/export_models.mjs → data/models/）。近くで見る形だけここから使い、遠くは people.js の簡単な形のまま。
   1頂点 12 個: 位置3・法線3・色3・uv2・素材番号1（22 車輪・23/24 牛の脚・32 網代） */
export const M = {};
async function one(name) {
  const f = new Float32Array((await gunzip('models/' + name + '.bin.gz')).buffer),
    n = f.length / 12,
    g = new THREE.BufferGeometry(),
    take = (o, k) => {
      const a = new Float32Array(n * k);
      for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) a[i * k + j] = f[i * 12 + o + j];
      return a;
    };
  g.setAttribute('position', new THREE.BufferAttribute(take(0, 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(take(3, 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(take(6, 3), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(take(9, 2), 2));
  g.setAttribute('aM', new THREE.BufferAttribute(take(11, 1), 1));
  g.computeBoundingSphere();
  M[name] = g;
}
// 人：今の版の群衆の姿を、種類ごとに1人ずつ組んで書き出した形（tools/export_people_shapes.mjs）。官人・庶民・女の、どの形を使うかは KIND で決める
export const PEOPLE = { 官: [], 庶: [], 女: [] };
const KIND = (k) => (/大袖/.test(k) ? '官' : /女性髪/.test(k) ? '女' : '庶');
export async function load() {
  await one('oxcart');
  const list = await (await fetch('data/models/people.json')).json();
  await Promise.all(list.map((p) => one(p.file)));
  // 今の版の部品は胴（衣）の中心が原点。足の裏を 0 にそろえる（新しい土台の人は足もとが原点で、脚と腕はその高さから振る）
  for (const p of list) {
    const g = M[p.file];
    g.computeBoundingBox();
    g.translate(0, -g.boundingBox.min.y, 0);
    g.computeBoundingSphere();
  }
  // 描く回数を増やさないよう、官人は袍の1つ、庶民は無地の1つ、女は1つにする（横縞・文様の袍は数が少なく、分けると描く回数が増えて上限を超えた）
  // 元の笠の下面（足裏を0とした高さと半径）。帽子を外す室内用に元の裸形も残す。
  const hat = M.person1;
  M.市女笠 = withVeil(hat, { x: .401, y: 1.469, z: .427 });
  const USE = ['person0', 'person3', 'person1'];
  for (const p of list) if (USE.includes(p.file)) PEOPLE[KIND(p.kind)].push(p.file === 'person1' ? M.市女笠 : M[p.file]);
}
