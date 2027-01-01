import { THREE, col, min, floor, hash } from '../core/core.js';
import { gunzip } from '../core/core.js';
import { Y } from './terrain.js';
import { TREES } from '../core/ledger.js';
import { dress, U } from '../environment/air.js';
import { timberDetails } from '../presentation/cc0-textures.js';
import { base, MAT } from '../presentation/materials.js';
import { PLANT, LEAF } from '../environment/season.js';
import { scatter } from '../presentation/scatter.js';
/* 桜・梅・松・広葉樹・杉と藪は、今の版の形で描く（tools/export_trees.mjs → data/trees/）。
   今の版の木は、葉の形に切り抜いた板（透明な所のある板）を組み合わせて作ってある。遠くでは板の数を少しずつ減らし、残した板を大きくする（今の版の heianCardLite と同じ考え方）。
   前は 70m から先を丸い塊にしていたが、上空からの眺めが変わるのでやめた（井内さん 2026-12-27「樹木は元のほうがいい」）。柳だけは、遠くを green.js の新しい土台の柳にする */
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
// 葉のカードへは掛けず、幹と枝の近景にだけ、写真の濃淡と浅い凹凸を重ねる。
const BARK_PAINT = `
{
  float closeBark=1.-smoothstep(7.,31.,distance(vW,cameraPosition));
  if(closeBark>.002){
    vec2 axis=pow(abs(wn.xz)+vec2(.025),vec2(3.));
    float blend=axis.y/(axis.x+axis.y);
    vec3 xFace=texture2D(uCc0Bark,vec2(vW.z*1.37,vW.y*.71)).rgb-vec3(.502);
    vec3 zFace=texture2D(uCc0Bark,vec2(vW.x*1.37,vW.y*.71)).rgb-vec3(.502);
    vec3 grain=mix(xFace,zFace,blend);
    C*=1.+1.10*closeBark*grain.r;
    vec3 slope=vec3(zFace.g*blend,grain.b,xFace.g*(1.-blend));
    wn=normalize(wn+.57*closeBark*(slope-wn*dot(wn,slope)));
  }
}`;
const WILLOW_PAINT = `{float n=h21(floor(vW.xz*2.3)+floor(vW.y*1.7)*7.),r=length(vL.xz),tip=clamp(1.-vL.y/6.5,0.,1.);
C*=mix(vec3(.95,1.08,.8),vec3(1.5,1.55,.95),n*.7+tip*.45);
C*=mix(.72,1.1,clamp(r/2.6,0.,1.))*mix(1.,.82,smoothstep(4.5,7.,vL.y));
C*=.82+.34*max(dot(wn,uSun),0.);
float back=pow(max(dot(normalize(vW-cameraPosition),uSun),0.),2.);
glow=C*uSunC*(.16+.45*back)*vec3(1.,1.08,.7);}`;
// 葉の板を、間引く順に並べ替える。先の n 枚だけを使えば、どの枚数でも、木の形をまんべんなく覆う
// 遠ざかるほど、うしろの板から縮んで消え、残りが少しずつ大きくなる（MORPH）。段の境目では、もう消えているので、形が急に変わらない
// （井内さん 2026-12-28「空から巡るで見ていると、樹木の形が変わったり、消えたり現れたりする」）
const CARD = 12, // 板1枚の頂点の数
  LEAVES = [36, 14, 5]; // 近く・中ほど・遠くの板の数
const MORPH = `if(aCard.w>999.){float cN=floor(aCard.w/1000.),cr=aCard.w-cN*1000.,cd=distance((modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz,uEye)*uTreeZ,
a=min(cN,${LEAVES[0]}.),b=min(cN,${LEAVES[1]}.),c=min(cN,${LEAVES[2]}.),n=mix(cN,a,smoothstep(45.,${(TREES.near - 9).toFixed(1)},cd));n=mix(n,b,smoothstep(${(TREES.mid * 0.55).toFixed(1)},${(TREES.mid - 10).toFixed(1)},cd));n=mix(n,c,smoothstep(${(TREES.dot * 0.6).toFixed(1)},${(TREES.dot - 15).toFixed(1)},cd));
P=aCard.xyz+(P-aCard.xyz)*clamp(n-cr,0.,1.)*min(3.2,pow(cN/n,.47));}`;
function cards(g) {
  const p = g.attributes.position,
    n = p.count / CARD,
    mid = Array.from({ length: n }, (_, c) => {
      const m = new THREE.Vector3();
      for (let i = 0; i < CARD; i++) m.x += p.getX(c * CARD + i) / CARD, (m.y += p.getY(c * CARD + i) / CARD), (m.z += p.getZ(c * CARD + i) / CARD);
      return m;
    }),
    left = mid.map(() => 1e9),
    order = [];
  // まだ選んでいない中で、選んだ板からいちばん離れている板を、順に選ぶ
  for (let k = 0, c = floor(n / 2); k < n; k++) {
    order.push(c);
    left[c] = -1;
    let next = 0;
    for (let i = 0; i < n; i++) {
      if (left[i] >= 0) left[i] = min(left[i], mid[i].distanceToSquared(mid[c]));
      if (left[i] > left[next]) next = i;
    }
    c = next;
  }
  const out = new THREE.BufferGeometry(),
    at = new Float32Array(n * CARD * 4);
  for (const [k, a] of Object.entries(g.attributes)) {
    const z = a.itemSize,
      v = new Float32Array(n * CARD * z);
    order.forEach((c, i) => v.set(a.array.subarray(c * CARD * z, (c + 1) * CARD * z), i * CARD * z));
    out.setAttribute(k, new THREE.Float32BufferAttribute(v, z));
  }
  order.forEach((c, i) => {
    for (let e = 0; e < CARD; e++) at.set([mid[c].x, mid[c].y, mid[c].z, n * 1000 + i], (i * CARD + e) * 4);
  });
  out.setAttribute('aCard', new THREE.Float32BufferAttribute(at, 4));
  out.computeBoundingBox();
  return out;
}
// 並べ替えた板の、先の n 枚
function few(g, n) {
  const m = n * CARD;
  if (g.attributes.position.count <= m) return g;
  const out = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, new THREE.Float32BufferAttribute(a.array.slice(0, m * a.itemSize), a.itemSize));
  out.computeBoundingBox();
  return out;
}
// 幹と枝の、遠くの形：つながった部品ごとに、両端を結ぶ三角の棒1本にする。most＝太いほうから何本まで残すか
function sticks(g, most) {
  const p = g.attributes.position,
    n = p.count,
    up = Int32Array.from({ length: n }, (_, i) => i),
    root = (i) => {
      while (up[i] !== i) i = up[i] = up[up[i]];
      return i;
    },
    at = new Map(),
    parts = new Map();
  for (let i = 0; i < n; i++) {
    const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1000)).join();
    at.has(k) ? (up[root(i)] = root(at.get(k))) : at.set(k, i);
    if (i % 3) up[root(i)] = root(i - 1);
  }
  for (let i = 0; i < n; i++) parts.has(root(i)) ? parts.get(root(i)).push(i) : parts.set(root(i), [i]);
  const bars = [];
  for (const list of parts.values()) {
    const v = list.map((i) => new THREE.Vector3().fromBufferAttribute(p, i)),
      mid = v.reduce((s, q) => s.add(q), new THREE.Vector3()).divideScalar(v.length),
      a = v.reduce((b, q) => (q.distanceToSquared(mid) > b.distanceToSquared(mid) ? q : b)),
      b = v.reduce((c, q) => (q.distanceToSquared(a) > c.distanceToSquared(a) ? q : c)),
      len = a.distanceTo(b),
      end = (e) => {
        const near = v.filter((q) => q.distanceTo(e) < len * 0.18),
          c = near.reduce((s, q) => s.add(q), new THREE.Vector3()).divideScalar(near.length);
        return [c, min(0.32, near.reduce((s, q) => s + q.distanceTo(c), 0) / near.length)];
      },
      E = [end(a), end(b)].sort((x, y) => x[0].y - y[0].y);
    bars.push({ E, size: len * (E[0][1] + E[1][1]) });
  }
  bars.sort((x, y) => y.size - x.size);
  const pos = [],
    A = new THREE.Vector3(),
    B = new THREE.Vector3(),
    D = new THREE.Vector3();
  for (const { E } of bars.slice(0, most)) {
    D.subVectors(E[1][0], E[0][0]).normalize();
    A.set(1, 0, 0).addScaledVector(D, -D.x).normalize();
    B.crossVectors(D, A);
    const q = (e, k) => {
      const t = (k * 2 * Math.PI) / 3;
      return [0, 1, 2].map((c) => E[e][0].getComponent(c) + (A.getComponent(c) * Math.cos(t) + B.getComponent(c) * Math.sin(t)) * E[e][1]);
    };
    for (let k = 0; k < 3; k++) pos.push(...q(0, k), ...q(0, k + 1), ...q(1, k + 1), ...q(0, k), ...q(1, k + 1), ...q(1, k));
  }
  return geometry({ p: pos });
}
// 藪・低い茂み：広葉樹の葉の板を、低い山の形に寄せて使う。場所と大きさは data/trees.gz のまま
let leaf = null;
export function bushes(list) {
  const g0 = leaf.geo.clone(),
    p = g0.attributes.position,
    b = g0.boundingBox,
    c = b.getCenter(new THREE.Vector3()),
    s = b.getSize(new THREE.Vector3());
  g0.translate(-c.x, -b.min.y, -c.z).scale(2.3 / s.x, 1.25 / s.y, 2.3 / s.z).translate(0, -0.08, 0);
  p.needsUpdate = true;
  const g = cards(g0);
  scatter(
    list.map((o) => ({ ...o, c: [0.42, 0.52, 0.27].map((v) => v * (0.75 + 0.5 * hash(o.x, o.z, 3))) })),
    [[g, TREES.near], [few(g, LEAVES[0]), TREES.mid], [few(g, LEAVES[1]), TREES.dot], [few(g, LEAVES[2]), 1e9]],
    leaf.mat,
    { cell: 960, wide: 960, join: 2900, each: true },
  );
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
      const plant = l.map != null && PLANT[l.plant] ? l.plant : null, // 季節で変わる木（environment/season.js）。常緑は null
        bloom = plant === 'sakura' || plant === 'ume',
        sway = /柳/.test(l.name) && !/幹/.test(l.name), // 柳の枝と葉は風で揺らす（新しい土台の柳と同じ式。下へ垂れた先ほど大きく動く）
        bark = timberDetails && l.map == null && /幹/.test(l.name),
        k = [l.map, l.color, l.alphaTest, plant, sway, bark, /柳|街路樹/.test(l.name)].join();
      if (!mats.has(k)) {
        // 柳は TREES.willow より遠い1本の形を潰す（そこは green.js の柳）。影の地図も同じ（uEye＝見ている目の位置）
        const near = 'uWillowNear',
          yanagi = /柳|街路樹/.test(l.name),
          head = 'uniform vec3 uEye;uniform float ' + near + ';' + (l.map == null ? '' : 'attribute vec4 aCard;uniform float uTreeZ;') + (plant ? LEAF.head : ''),
          hide =
            (l.map == null ? '' : MORPH) +
            (yanagi ? 'if(distance((modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz,uEye)>' + near + ')P=vec3(0.);' : 'if(false);') +
            (sway ? 'else if(P.y>1.){vec3 b=instanceMatrix[3].xyz;float h=max(0.,7.-P.y);P.x+=(sin(uT*.9+b.z*.05+P.x*.6)+.5*sin(uT*2.1+P.z*1.3+b.x))*h*h*.006;P.z+=cos(uT*.7+b.z*.09)*h*h*.004;}' : '') +
            (plant ? LEAF.move : ''),
          two = l.map != null || sway, // 葉の板と柳の枝（垂れた糸）は両面。裏から見ても表と同じ明るさにする（柳の枝が片面だと、下から見上げて黒く見えた）
          m = dress(base({ color: l.color, map: l.map == null ? null : tex[l.map], alphaTest: l.alphaTest || 0, side: two ? 2 : 0 }), { head, move: hide, uni: plant ? PLANT[plant] : null, fhead: (bloom ? LEAF.fhead : '') + (bark ? 'uniform sampler2D uCc0Bark;' : ''),
            paint: (two ? 'wn*=faceDirection;' : '') + (sway ? WILLOW_PAINT : '') + (bark ? BARK_PAINT : '') /* 葉の板は裏から見ても表と同じ明るさ（three が裏の法線を裏返して黒くなるのを戻す・柳と同じ） */ }),
          d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: l.map == null ? null : tex[l.map], alphaTest: l.map == null ? 0 : l.alphaTest || 0.42, side: 2 });
        d.onBeforeCompile = (s) => {
          Object.assign(s.uniforms, U, plant ? PLANT[plant] : null);
          s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + head + (sway ? 'uniform float uT;' : '')).replace('#include <begin_vertex>', 'vec3 P=position;' + hide.replace(LEAF.move, LEAF.depth) + 'vec3 transformed=P;');
        };
        d.customProgramCacheKey = () => 'treeDepth' + (l.map != null) + sway + yanagi + plant;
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
  const far = new Map(); // 遠くの形は、同じ素材の木どうしで1つにまとめる（画面で小さい所で形を分けても見分けがつかず、描く回数だけ増える）
  for (const { l, list } of groups.values()) {
    n += list.length;
    const g = geos[l.geo],
      m = matOf(l);
    if (/柳|街路樹/.test(l.name)) {
      scatter(list, [[g, TREES.willow, m]], MAT.木, { cell: 120, wide: 120, real: true });
      continue;
    }
    const card = l.map != null;
    // どの木も、中ほどまでは自分の形のまま描く。前は、近くを過ぎると、いちばん多い木の形に替えていたので、飛んでいる間に形が変わって見えた
    if (card) {
      const c = cards(g);
      scatter(list, [[c, TREES.near, m], [few(c, LEAVES[0]), TREES.mid, m]], MAT.木, { cell: 480, wide: 480, each: true });
      scatter(list, [[null, TREES.mid], [few(c, LEAVES[1]), TREES.dot, m]], MAT.木, { cell: 960, wide: 960, each: true });
    } else scatter(list, [[g, TREES.near, m], [sticks(g, 14), TREES.mid, m]], MAT.木, { cell: 480, wide: 480, each: true });
    const k = m.uuid;
    if (!far.has(k)) far.set(k, { m, card, green: !PLANT[l.plant], list: [], by: new Map() });
    const f = far.get(k);
    f.by.set(l.geo, (f.by.get(l.geo) || 0) + list.length);
    f.list.push(...list);
  }
  for (const { m, card, green, list, by } of far.values()) {
    // いちばん遠い所は、画面で数画素なので、いちばん多く使われている形で代表させる
    const [top] = [...by].sort((a, b) => b[1] - a[1])[0];
    if (card) scatter(list, [[null, TREES.dot], [few(cards(geos[top]), LEAVES[2]), 1e9, m]], MAT.木, { cell: 1400, wide: 1400, join: 2800, each: true });
    else scatter(list, [[null, TREES.mid], [sticks(geos[top], 4), TREES.dot, m], [sticks(geos[top], 1), 1e9, m]], MAT.木, { cell: 1400, wide: 1400, join: 2800, each: true });
    if (card && green && by.has(22)) leaf = { geo: geos[22], mat: m };
  }
  return n;
}
