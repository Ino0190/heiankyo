import { THREE, col } from './core.js';
import { gunzip } from './core.js';
import { TREES } from './ledger.js';
import { dress, U } from './air.js';
import { base, MAT } from './materials.js';
import { scatter } from './scatter.js';
/* 桜・梅・松・広葉樹・杉は、近くでは今の版の形を使う（tools/export_trees.mjs → data/trees/）。
   今の版の木は、葉の形に切り抜いた板（透明な所のある板）を組み合わせて作ってあり、近くで見ると新しい土台の丸い塊より木らしい（井内さん 2026-12-23）。
   ここは近く（TREES.near まで）だけ。遠くは green.js の丸い塊（同じ置き場所・同じ区画の距離で切り替わる）。柳は新しい土台の形のまま */
// 今の版は屋敷ごとに同じ形を別々に持っている（190 → 中身の違う形は 40）。中身で1つにまとめて、描く回数を減らす
const keyOf = (g) => {
  let h = g.p.length;
  for (let i = 0; i < g.p.length; i += 7) h = (h * 31 + Math.round(g.p[i] * 1000)) | 0;
  return h;
};
function geometry(g) {
  const G = new THREE.BufferGeometry(),
    n = g.p.length / 3;
  G.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3));
  if (g.n) G.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3));
  else G.computeVertexNormals();
  G.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv || new Array(n * 2).fill(0), 2));
  G.setAttribute('color', new THREE.Float32BufferAttribute(g.c || new Array(n * 3).fill(1), 3));
  G.setAttribute('aM', new THREE.Float32BufferAttribute(new Float32Array(n), 1));
  G.computeBoundingBox();
  return G;
}
export async function load() {
  const r = JSON.parse(new TextDecoder().decode(await gunzip('trees/trees.json.gz'))),
    geos = r.geos.map(geometry),
    first = new Map(),
    same = r.geos.map((g, i) => {
      const k = keyOf(g);
      if (!first.has(k)) first.set(k, i);
      return first.get(k);
    }),
    tex = await Promise.all(
      r.maps.map(async (m) => {
        const t = new THREE.Texture(await createImageBitmap(await (await fetch(`data/trees/leaf${m.id}.png`)).blob(), { imageOrientation: 'flipY' }));
        t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.fromArray(m.rep);
        t.offset.fromArray(m.off);
        t.anisotropy = 4;
        t.needsUpdate = true;
        return t;
      }),
    ),
    mats = new Map(),
    matOf = (l) => {
      const bloom = l.map != null && /桜/.test(l.name) ? TREES.bloom : 0,
        k = [l.map, l.color, l.alphaTest, bloom].join();
      if (!mats.has(k)) {
        // TREES.near より遠い1本は形を潰す（そこは green.js の丸い塊）。影の地図も同じ（uEye＝見ている目の位置）
        const head = 'uniform vec3 uEye;uniform float uTreeNear;',
          hide = 'if(distance((modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz,uEye)>uTreeNear)P=vec3(0.);',
          m = dress(base({ color: l.color, map: l.map == null ? null : tex[l.map], alphaTest: l.alphaTest || 0, side: l.map == null ? 0 : 2 }), { head, move: hide, paint: l.map == null ? '' : 'wn*=faceDirection;' /* 葉の板は裏から見ても表と同じ明るさ（three が裏の法線を裏返して黒くなるのを戻す・柳と同じ） */ }),
          d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: l.map == null ? null : tex[l.map], alphaTest: l.map == null ? 0 : l.alphaTest || 0.42, side: 2 });
        d.onBeforeCompile = (s) => {
          Object.assign(s.uniforms, U);
          s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + head).replace('#include <begin_vertex>', 'vec3 P=position;' + hide + 'vec3 transformed=P;');
        };
        d.customProgramCacheKey = () => 'treeDepth' + (l.map != null);
        m.userData.depth = d;
        if (bloom) {
          // 桜の花（今の版の HEIAN_FLOWER_MAP と同じ式）: 葉の絵を明るさだけ残して白へ寄せ、1本ずつの色（薄紅）を後で掛ける
          const f = m.onBeforeCompile;
          m.onBeforeCompile = (s) => {
            f(s);
            s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n{float fa=max(diffuseColor.a,.2),fl=dot(diffuseColor.rgb,vec3(.3,.59,.11))/fa;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(min(1.,.35+fl*1.1)*fa),${bloom.toFixed(2)});}`);
          };
          const ck = m.customProgramCacheKey;
          m.customProgramCacheKey = () => ck() + 'bloom' + bloom;
        }
        mats.set(k, m);
      }
      return mats.get(k);
    },
    _ = 0;
  // 同じ形・同じ素材の並びを1つにまとめる（今の版は屋敷ごとに分かれていて 6,000 余りある）
  const groups = new Map();
  for (const l of r.lists) {
    const k = [same[l.geo], l.map, l.alphaTest, /桜/.test(l.name)].join();
    if (!groups.has(k)) groups.set(k, { l: { ...l, geo: same[l.geo], color: 0xffffff }, list: [] });
    const tint = col(l.color); // 素材の色は1本ずつの色へ移す（同じ形で色だけ違う並びを1つにする）
    const out = groups.get(k).list;
    for (let i = 0; i < l.inst.length; i += 7) {
      const [x, , z, ry, sx, sy, sz] = l.inst.slice(i, i + 7);
      // 高さは新しい土台の地面 Y(x,z)（今の版の y は地面の作り方が違い、1m余り浮くことがある）。y は使わない
      out.push({ x, z, r: ry, s: [sx, sy, sz], c: l.cols ? l.cols.slice((i / 7) * 3, (i / 7) * 3 + 3).map((v, j) => v * [tint.r, tint.g, tint.b][j]) : [tint.r, tint.g, tint.b] });
    }
  }
  let n = 0;
  for (const { l, list } of groups.values()) {
    scatter(list, [[geos[l.geo], TREES.near, matOf(l)]], MAT.木, { cell: 120, wide: 120, real: true });
    n += list.length;
  }
  return n;
}
