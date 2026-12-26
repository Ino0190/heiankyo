import { THREE, col } from '../core/core.js';
import { gunzip } from '../core/core.js';
import { Y } from './terrain.js';
import { TREES } from '../core/ledger.js';
import { dress, U } from '../environment/air.js';
import { base, MAT } from '../presentation/materials.js';
import { PLANT, LEAF } from '../environment/season.js';
import { scatter } from '../presentation/scatter.js';
/* 桜・梅・松・広葉樹・杉は、近くでは今の版の形を使う（tools/export_trees.mjs → data/trees/）。
   今の版の木は、葉の形に切り抜いた板（透明な所のある板）を組み合わせて作ってあり、近くで見ると新しい土台の丸い塊より木らしい（井内さん 2026-12-23）。
   ここは近く（TREES.near まで）だけ。遠くは green.js の丸い塊（同じ置き場所・同じ区画の距離で切り替わる）。柳も近くは今の版の形（井内さん 2026-12-23「柳は元々の方がいい」）。遠くは green.js の新しい土台の柳 */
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
  G.setAttribute('leafSeed', new THREE.Float32BufferAttribute(g.seed || new Float32Array(n), 1)); // 葉の板ごとの数（季節で葉の量を変える）
  G.computeBoundingBox();
  return G;
}
// 柳の色と光（井内さん 2026-12-23「なんか雑に見える」→ まず色と光だけ直す）
// ・房ごとに、濃い緑から明るい黄緑までばらつかせる（1色だとのっぺりした）
// ・垂れた先ほど明るく黄みに、幹に近い内側と上の方は暗く（房の内側は自分の影になる）
// ・日の当たる側を明るく、日を背にした葉は透けて黄緑に光る
const WILLOW_PAINT = `{float n=h21(floor(vW.xz*2.3)+floor(vW.y*1.7)*7.),r=length(vL.xz),tip=clamp(1.-vL.y/6.5,0.,1.);
C*=mix(vec3(.95,1.08,.8),vec3(1.5,1.55,.95),n*.7+tip*.45);
C*=mix(.72,1.1,clamp(r/2.6,0.,1.))*mix(1.,.82,smoothstep(4.5,7.,vL.y));
C*=.82+.34*max(dot(wn,uSun),0.);
float back=pow(max(dot(normalize(vW-cameraPosition),uSun),0.),2.);
glow=C*uSunC*(.16+.45*back)*vec3(1.,1.08,.7);}`;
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
      const plant = l.map != null && PLANT[l.plant] ? l.plant : null, // 季節で変わる木（environment/season.js）。常緑は null
        bloom = plant === 'sakura' || plant === 'ume',
        sway = /柳/.test(l.name) && !/幹/.test(l.name), // 柳の枝と葉は風で揺らす（新しい土台の柳と同じ式。下へ垂れた先ほど大きく動く）
        k = [l.map, l.color, l.alphaTest, plant, sway, /柳|街路樹/.test(l.name)].join();
      if (!mats.has(k)) {
        // TREES.near より遠い1本は形を潰す（そこは green.js の丸い塊）。影の地図も同じ（uEye＝見ている目の位置）
        const near = /柳|街路樹/.test(l.name) ? 'uWillowNear' : 'uTreeNear',
          head = 'uniform vec3 uEye;uniform float ' + near + ';' + (plant ? LEAF.head : ''),
          hide =
            'if(distance((modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz,uEye)>' + near + ')P=vec3(0.);' +
            (sway ? 'else if(P.y>1.){vec3 b=instanceMatrix[3].xyz;float h=max(0.,7.-P.y);P.x+=(sin(uT*.9+b.z*.05+P.x*.6)+.5*sin(uT*2.1+P.z*1.3+b.x))*h*h*.006;P.z+=cos(uT*.7+b.z*.09)*h*h*.004;}' : '') +
            (plant ? LEAF.move : ''),
          two = l.map != null || sway, // 葉の板と柳の枝（垂れた糸）は両面。裏から見ても表と同じ明るさにする（柳の枝が片面だと、下から見上げて黒く見えた）
          m = dress(base({ color: l.color, map: l.map == null ? null : tex[l.map], alphaTest: l.alphaTest || 0, side: two ? 2 : 0 }), { head, move: hide, uni: plant ? PLANT[plant] : null, fhead: bloom ? LEAF.fhead : '', paint: (two ? 'wn*=faceDirection;' : '') + (sway ? WILLOW_PAINT : '') /* 葉の板は裏から見ても表と同じ明るさ（three が裏の法線を裏返して黒くなるのを戻す・柳と同じ） */ }),
          d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: l.map == null ? null : tex[l.map], alphaTest: l.map == null ? 0 : l.alphaTest || 0.42, side: 2 });
        d.onBeforeCompile = (s) => {
          Object.assign(s.uniforms, U, plant ? PLANT[plant] : null);
          s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + head + (sway ? 'uniform float uT;' : '')).replace('#include <begin_vertex>', 'vec3 P=position;' + hide.replace(LEAF.move, LEAF.depth) + 'vec3 transformed=P;');
        };
        d.customProgramCacheKey = () => 'treeDepth' + (l.map != null) + sway + near + plant;
        m.userData.depth = d;
        if (l.map != null) {
          // 葉の板の縮小（今の版の HEIAN_LEAF_ALPHA_MIP と同じ）: 透明な所の黒が縮小で混ざった分を不透明度で割り戻し、遠くで薄まる不透明度を持ち上げる。
          // 柳は持ち上げを弱く（.05/段）して、遠くでも糸の隙間が残るようにする（今の版 1.98）
          const f0 = m.onBeforeCompile,
            up = /柳|街路樹/.test(l.name) ? '.05' : '.32';
          m.onBeforeCompile = (s) => {
            f0(s);
            s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', `#ifdef USE_MAP\n{vec2 tdx=dFdx(vMapUv*128.),tdy=dFdy(vMapUv*128.);float lod=max(0.,.5*log2(max(dot(tdx,tdx),dot(tdy,tdy))));diffuseColor.rgb/=max(diffuseColor.a,.2);diffuseColor.a*=1.+lod*${up};}\n#endif\n#include <alphatest_fragment>`);
          };
          const ck0 = m.customProgramCacheKey;
          m.customProgramCacheKey = () => ck0() + 'mip' + up;
        }
        if (bloom) {
          // 桜・梅の花（今の版の HEIAN_FLOWER_MAP と同じ式）: 花の頃（uPlantBloom）は葉の絵を明るさだけ残して白へ寄せ、花の色を後で掛ける
          const f = m.onBeforeCompile;
          m.onBeforeCompile = (s) => {
            f(s);
            s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + LEAF.map);
          };
          const ck = m.customProgramCacheKey;
          m.customProgramCacheKey = () => ck() + 'bloom';
        }
        mats.set(k, m);
      }
      return mats.get(k);
    },
    _ = 0;
  // 同じ形・同じ素材の並びを1つにまとめる（今の版は屋敷ごとに分かれていて 6,000 余りある）
  const groups = new Map();
  for (const l of r.lists) {
    const k = [same[l.geo], l.map, l.alphaTest, /桜/.test(l.name), l.plant].join();
    if (!groups.has(k)) groups.set(k, { l: { ...l, geo: same[l.geo], color: 0xffffff }, list: [] });
    const tint = col(l.color); // 素材の色は1本ずつの色へ移す（同じ形で色だけ違う並びを1つにする）
    const out = groups.get(k).list;
    for (let i = 0; i < l.inst.length; i += 7) {
      const [x, up, z, ry, sx, sy, sz] = l.inst.slice(i, i + 7);
      // 高さは新しい土台の地面 Y(x,z)に、その庭の高さ up を足す（up は tools/bake_land.py が入れる）
      out.push({ x, z, y: Y(x, z) + up, r: ry, s: [sx, sy, sz], c: l.cols ? l.cols.slice((i / 7) * 3, (i / 7) * 3 + 3).map((v, j) => v * [tint.r, tint.g, tint.b][j]) : [tint.r, tint.g, tint.b] });
    }
  }
  let n = 0;
  for (const { l, list } of groups.values()) {
    scatter(list, [[geos[l.geo], /柳|街路樹/.test(l.name) ? TREES.willow : TREES.near, matOf(l)]], MAT.木, { cell: 120, wide: 120, real: true });
    n += list.length;
  }
  return n;
}
