import { playPose } from './play-poses.js';
import { mark } from '../presentation/mado.js';
import { THREE, sin, cos, min, max, floor, bytes, col as hex } from '../core/core.js';
import { dress } from '../environment/air.js';
import { base } from '../presentation/materials.js';
import { scene } from '../presentation/scatter.js';
/* 童の体：鉄の童・鞠の童・土蜘蛛の形と動き（data/dou_tin.bin.gz・dou_mari.bin.gz・dou_kumo.bin.gz。tools/export_dou.mjs が今の版から書き出す）。
   85個の部品を、コマごとの動き（3行4列）で動かす。コマは今の版の姿勢そのもの。体は1つだけ描く
   aM：9＝光る所（目・口）、7＝胸の計器、6＝触角の先の玉、0〜1＝夜に中から灯る強さ（今の版の HEIAN_MARU_LANTERN） */
const SCALE = 0.02, // 今の版の大きさのまま（背丈 2.6m）
  LAMP = [[/^胴\s/, 1], [/^頭\s/, 0.55], [/^腰\s/, 0.3], [/^肩半球/, 0.4], [/^腕玉/, 0.28], [/^脚玉/, 0.28], [/^ランドセル/, 0.2]];
// 鞠の童の塗り分け：胴の前と頭のてっぺん・手のひら・腕と脚の付け根のうず・背の筒（今の版の tinRobotTone の式のまま。p＝動かす前の場所、単位も今の版のまま）
const TONE = [/^胴\s/, /^頭\s/, /^(手首ブロック|ジョー後|中指|薬指)/, /^腕玉 57/, /^脚玉 61/, /^ロケット/],
  v3 = (h) => `vec3(${hex(h).toArray().map((v) => v.toFixed(4))})`,
  SWIRL = (a, b, c, d) => `{vec2 a=vec2(${a},${b}),d=vec2(${c},${d})-a,q=vec2(abs(p.x),p.y)-a;float L=length(d),t=dot(q,d)/(L*L),u=(q.y*d.x-q.x*d.y)/L;s=cos(atan(p.z,u)-(-.2+1.2*clamp(t,0.,1.)))-.05;}`,
  PAINT = `if(vT>.5){vec3 p=vL*uUnit;float s;
if(vT<1.5){float x=abs(p.x),t=clamp((p.y-28.)/60.,0.,1.),xb=4.+20.*pow(sin(t*1.5708),1.6);s=max(max(-p.z-1.,x-xb),p.y-(76.+12.*(x/22.)*(x/22.)));}
else if(vT<2.5)s=min(3.2-abs(p.x),p.y-106.2);else if(vT<3.5)s=abs(p.x)-41.5;
else if(vT<4.5)${SWIRL('26.', '82.2', '40.', '53.2')}else if(vT<5.5)${SWIRL('14.', '35.5', '20.', '9.')}else s=p.y-86.;
float w=max(fwidth(s),1e-4);C=mix(vT>5.5?${v3(0xb9c0ca)}:${v3(0xf3dcc0)},${v3(0xe35e31)},smoothstep(-w,w,s));
if(vT>5.5){float n=60.7-p.y,wn=max(fwidth(n),1e-4);C=mix(C,${v3(0x3a3f47)},smoothstep(-wn,wn,n));}
if(vT<1.5&&p.z>0.){float dm=7.55-length(p.xy-vec2(-13.5,69.)),wm=max(fwidth(dm),1e-4);C=mix(C,${v3(0x15171c)},smoothstep(-wm,wm,dm));}}`;
// 土蜘蛛の塗り分け：前の体・腹・六本の脛の縞（今の版の RINGTONE_S の split・splitB・stripe の式と数のまま）
const num = (v) => (+v).toFixed(5),
  kumoPaint = (bones) => {
    let out = `if(vT>.5){vec3 p=vL*uUnit;float s=0.;`;
    bones.filter((b) => b.opt).forEach((b, i) => {
      const { ab: A, k: K, e: E, y } = b.opt;
      out += `${i ? 'else ' : ''}if(vT<${i + 1}.5)`;
      if (b.tone === 'stripe') out += `{vec2 q=p.xz-vec2(${num(A[0])},${num(A[1])});float t=clamp((${num(K[0])}-p.y)/${num(K[0] - K[1])},0.,1.),o=dot(q,vec2(${num(A[2])},${num(A[3])}))-t*${num(K[2])};float l=dot(vec3(q.x,p.y-${num(K[0])},q.y),vec3(${E.map(num)}));s=min(sin(l*${num(y)}),(o-1.1)*4.);}`;
      else {
        const Pt = [[A[0], A[1]], [A[2], A[3]], [K[0], K[1]], [E[0], E[1]]],
          seg = (a, b) => `mix(${num(a[1])},${num(b[1])},clamp((p.z-(${num(a[0])}))/(${num(b[0] - a[0])}),0.,1.))`;
        out += `{float y=p.z<${num(Pt[1][0])}?${seg(Pt[0], Pt[1])}:p.z<${num(Pt[2][0])}?${seg(Pt[1], Pt[2])}:${seg(Pt[2], Pt[3])};s=-(${b.tone === 'split' ? `min(y-p.y,p.z-(${num(E[2])}))` : `max(min(y-p.y,(p.z-(${num(E[2])}))*.96-(p.y-40.)*.27),p.z-(${num(y)}-.22*(46.-p.y)-.005*p.x*p.x))`});}`; // 体と腹は、上が黄土・下が生成り（縞とは表裏が逆）
      }
    });
    return out + `float w=max(fwidth(s),1e-4);C=mix(${v3(0xece4d0)},${v3(0xebb446)},smoothstep(-w,w,s));}`;
  };
// 胸の計器：鉄の童は黄色で、土手に囲まれたへこみの奥が、控えめに光る（井内さん 2026-12-28）。鞠の童は、へこみの奥で、緑の光がゆっくり明滅する（色・速さ・目盛りは今の版の tinRobotMeterGlow のまま）
const GAUGE = { mari: [0xeaffef, 0x6cf29a, 0x1c8a44, 0x0b3a1c, 0x0a2e17, 0x3fe07a, 1], tin: [0xfff0b8, 0xf6bd3a, 0x8f5d0c, 0x2c1a04, 0x2c1c04, 0xd99a1e, 0.62] }; // 中心から外への色4つ、暗い時・明るい時の光、強さ
const METER = (c) => `vec3 meter=vec3(0.);if(vM>6.5&&vM<7.5){vec2 q=(vL.xy*uUnit-uMeter.xy)/uMeter.z;float r=length(q),a=atan(q.y,q.x),k=clamp(.5+.5*sin(uT*2.4)*(.8+.2*sin(uT*7.3+1.1)),0.,1.),w=fwidth(r)+.015;
vec3 g=mix(${v3(c[0])},${v3(c[1])},smoothstep(.0,.22,r));g=mix(g,${v3(c[2])},smoothstep(.35,.8,r));g=mix(g,${v3(c[3])},smoothstep(.8,1.,r));
float t=abs(fract(a*3.81972+.5)-.5)/3.81972*r,l=(1.-smoothstep(0.,w,t))*step(.76,r)*step(r,.88);l=max(l,1.-smoothstep(0.,w,abs(r-.62)));l=max(l,(1.-smoothstep(0.,w,min(abs(q.x),abs(q.y))))*step(r,.55));
C=g*.4;meter=(g*.3+mix(${v3(c[4])},${v3(c[5])},k)*(1.15-.5*r)+${v3(c[0])}*l*.35)*${c[6].toFixed(2)};${c[6] < 1 ? 'float e=smoothstep(1.02,.72,r);C*=.35+.65*e;meter*=.25+.75*e;' : ''}}`;
// 鉄の童の計器のまわりに、土手を付ける：外から盛り上がり、内がわは計器の面まで落ちこむ輪。計器と同じ動きに付いて動く
function bank(H, { idx, pos, bone, nor, col, nv }) {
  let v0 = 0;
  const b = H.bones.find((q) => /^メーター盤/.test(q.name) || ((v0 += q.n), false));
  if (!b) return { idx, pos, bone, nor, col, nv };
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = v0; i < v0 + b.n; i++) for (let c = 0; c < 3; c++) (lo[c] = min(lo[c], pos[i * 3 + c])), (hi[c] = max(hi[c], pos[i * 3 + c]));
  const cx = (lo[0] + hi[0]) / 2,
    cy = (lo[1] + hi[1]) / 2,
    R = (hi[0] - lo[0]) / 2,
    z = hi[2],
    // 断面 [半径, 高さ]（R に対する割合）：外の裾 → 丸い峰 → 内がわの落ちこみ
    RING = [[1.38, -0.28], [1.37, 0.12], [1.33, 0.26], [1.25, 0.35], [1.16, 0.34], [1.08, 0.24], [1.02, 0.04], [0.98, -0.02]],
    N = 40,
    n = RING.length * (N + 1),
    grow = (a, k, T) => {
      const q = new T(a.length + n * k);
      q.set(a);
      return q;
    },
    P = grow(pos, 3, Int16Array),
    O = grow(nor, 3, Int8Array),
    K = grow(col, 3, Uint8Array),
    J = grow(bone, 1, Float32Array),
    tri = [];
  RING.forEach(([r, h], i) => {
    const [r0, h0] = RING[max(0, i - 1)],
      [r1, h1] = RING[min(RING.length - 1, i + 1)],
      l = Math.hypot(h1 - h0, r1 - r0) || 1,
      nr = (h1 - h0) / l,
      nz = -(r1 - r0) / l,
      shade = hex(i > 5 ? 0x4a3a1c : 0x8b939d).toArray().map((v) => Math.round(Math.sqrt(v) * 255));
    for (let a = 0; a <= N; a++) {
      const k = nv + i * (N + 1) + a,
        t = (a / N) * Math.PI * 2;
      P.set([cx + cos(t) * R * r, cy + sin(t) * R * r, z + h * R].map((v) => max(-32767, min(32767, Math.round(v)))), k * 3);
      O.set([cos(t) * nr * 127, sin(t) * nr * 127, nz * 127], k * 3);
      K.set(shade, k * 3);
      J[k] = bone[v0];
      if (i && a < N) tri.push(k, k - N - 1, k + 1, k + 1, k - N - 1, k - N);
    }
  });
  H.bones.push({ ...b, name: '計器の土手', n });
  const I = new Uint32Array(idx.length + tri.length);
  I.set(idx);
  I.set(tri, idx.length);
  return { idx: I, pos: P, bone: J, nor: O, col: K, nv: nv + n };
}
const all = new Map(); // tin・mari → 読み込んだ体
export async function load(kind) {
  if (all.has(kind)) return all.get(kind);
  const p = read(kind);
  all.set(kind, p);
  p.catch(() => all.delete(kind));
  return p;
}
async function read(kind) {
  const z = new Uint8Array(await new Response(new Blob([await bytes(`dou_${kind}.bin.gz`)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()),
    n = new Uint32Array(z.buffer, 0, 1)[0],
    H = JSON.parse(new TextDecoder().decode(z.subarray(4, 4 + n))),
    { ni } = H,
    B = H.slots; // 動きの数。曲がる部品（胴・腕・脚）は6つずつ持つ
  let o = 4 + n,
    nv = H.nv;
  const cut = (T, len) => {
    const a = new T(z.buffer.slice(o, (o += len * T.BYTES_PER_ELEMENT)));
    return a;
  };
  let idx = cut(Uint32Array, ni);
  let fr = cut(Float32Array, H.frames * B * 12),
    pos = cut(Int16Array, nv * 3),
    bone = Float32Array.from(cut(Uint16Array, nv), (v) => v / 256), // 動きの番号。小数は、次の動きとの間
    nor = cut(Int8Array, nv * 3),
    col = cut(Uint8Array, nv * 3);
  if (kind === 'tin') ({ idx, pos, bone, nor, col, nv } = bank(H, { idx, pos, bone, nor, col, nv }));
  let m = new Float32Array(nv),
    tone = new Float32Array(nv), // 塗り分けの番号（TONE の順。0＝頂点の色のまま）
    face = kind === 'kumo' ? /^(右目|左目|口|[右左](笑い|閉じ|驚き|じと|困り)目|開いた口|驚き口|むっ口|困り口)\s/ : /^(目|閉じ目|笑い目|ピンチ目|口スリット|話す口|困り口)\s/,
    glow = H.bones.map((b) => (face.test(b.name) ? 9 : kind === 'kumo' ? (/ライトのレンズ|アンテナ球/.test(b.name) ? 3 : /テールランプ/.test(b.name) ? 4 : 0) : /^アンテナ球/.test(b.name) ? 6 : /^メーター( |盤)/.test(b.name) ? 7 : kind === 'mari' ? LAMP.find((q) => q[0].test(b.name))?.[1] || 0 : 0));
  const part = new Uint8Array(nv);
  H.bones.reduce((v, b, k) => (part.fill(k, v, v + b.n), v + b.n), 0);
  const opts = H.bones.filter((b) => b.opt),
    kindOf = H.bones.map((b) => (kind === 'mari' ? TONE.findIndex((q) => q.test(b.name)) + 1 : kind === 'kumo' && b.opt ? opts.indexOf(b) + 1 : 0));
  for (let i = 0; i < nv; i++) (m[i] = glow[part[i]]), (tone[i] = kindOf[part[i]]);
  // 鞠の童の目と口は、色が黒で光だけ持つ。光の色を塗っておく（今の版の色 #b8f0ff）
  const eye = hex(0xb8f0ff).toArray().map((v) => Math.round(Math.sqrt(v) * 255));
  for (let i = 0; i < nv; i++) if (m[i] > 8 && !(col[i * 3] + col[i * 3 + 1] + col[i * 3 + 2])) col.set(eye, i * 3);
  const g = new THREE.BufferGeometry();
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3, true));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
  g.setAttribute('aB', new THREE.BufferAttribute(bone, 1));
  g.setAttribute('aT', new THREE.BufferAttribute(tone, 1));
  g.setAttribute('aM', new THREE.BufferAttribute(m, 1));
  const now = new Float32Array(B * 12),
    tex = new THREE.DataTexture(now, B * 3, 1, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  const uni = { uMeter: { value: new THREE.Vector3(0, 0, 1) }, uPose: { value: tex }, uUnit: { value: H.unit } },
    mat = dress(base({ side: 2 }), {
      see: false,
      head: 'attribute float aB,aT;varying float vT;uniform highp sampler2D uPose;uniform float uUnit;',
      fhead: 'varying float vT;uniform float uUnit;uniform vec3 uMeter;',
      move: `vT=aT;int b0=int(aB+.002)*3;float bu=max(0.,aB-float(b0/3));vec4 p4=vec4(P*uUnit,1.),r0=texelFetch(uPose,ivec2(b0,0),0),r1=texelFetch(uPose,ivec2(b0+1,0),0),r2=texelFetch(uPose,ivec2(b0+2,0),0);
if(bu>.003){r0=mix(r0,texelFetch(uPose,ivec2(b0+3,0),0),bu);r1=mix(r1,texelFetch(uPose,ivec2(b0+4,0),0),bu);r2=mix(r2,texelFetch(uPose,ivec2(b0+5,0),0),bu);}
P=vec3(dot(r0,p4),dot(r1,p4),dot(r2,p4));objectNormal=normalize(vec3(dot(r0.xyz,objectNormal),dot(r1.xyz,objectNormal),dot(r2.xyz,objectNormal))+vec3(0.,1e-5,0.));`,
      paint: `C*=C;${kind === 'mari' ? PAINT : kind === 'kumo' ? kumoPaint(H.bones) : ''}C*=.82;vec3 v0=normalize(cameraPosition-vW);float sp=max(dot(wn,normalize(v0+uSun)),0.);
float sunGloss=smoothstep(.045,.47,dot(wn,uSun))*(1.-.84*uCloud)*(1.-.8*uNight);
${METER(GAUGE[kind] || GAUGE.mari)}glow=vM>8.?C*.85:vM>6.5?meter:vM>5.5?C*(.55+.25*sin(uT*2.4))+vec3(1.,.42,.16)*uNight*1.1:vM>3.5?C*(.4+1.3*uNight):vM>2.5?C*(.15+1.6*uNight):C*vec3(1.,.53,.16)*vM*uNight*.75+uSunC*sunGloss*(pow(sp,${kind === 'tin' ? '30.)*.13' : '70.)*.11'});`,
      uni,
    }),
    mesh = new THREE.Mesh(g, mat);
  mark(mat); // 町の人の吹き出しは、この体の奥に隠れる
  mesh.customDepthMaterial = mat.userData.shadow;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.scale.setScalar(SCALE * (kind === 'kumo' ? 2.0588 : 1)); // 土蜘蛛の gameScale は今の版のまま
  mesh.visible = false;
  scene.add(mesh);
  const ix = (re) => H.bones.flatMap((b) => (re.test(b.name) ? [b.slot] : [])),
    mid = Array.from({ length: B }, () => [0, 0, 0]), // 部品の真ん中（動かす前。今の版の単位）
    cnt = new Float32Array(B),
    low = (H.low = []), // 足のいちばん低い点（はねを小さくする時に使う）
    right = (re) => ix(re).find((i) => mid[i][0] > 0); // 扇を持つほうの手
  for (let i = 0; i < nv; i++) {
    const b = H.bones[part[i]].slot;
    cnt[b]++;
    if (/^(足|つま先|踵|靴)/.test(H.bones[part[i]].name) && (!low[b] || pos[i * 3 + 1] < low[b][3])) low[b] = [...[0, 1, 2].map((c) => (pos[i * 3 + c] / 32767) * H.unit), pos[i * 3 + 1]];
    for (let c = 0; c < 3; c++) mid[b][c] += (pos[i * 3 + c] / 32767) * H.unit;
  }
  mid.forEach((q, i) => q.forEach((v, c) => (q[c] = v / max(1, cnt[i]))));
  // 土蜘蛛の六本の脚：腿の付け根（車輪からいちばん遠い所）と膝。体を低くする時に使う
  const legs = (H.wheels || []).map((w) => {
      const thigh = ix(new RegExp('^' + w.key + '腿')),
        far = [];
      for (let i = 0; i < nv; i++) if (H.bones[part[i]].slot === thigh[0]) far.push([0, 1, 2].map((c) => (pos[i * 3 + c] / 32767) * H.unit));
      far.sort((a, b) => Math.hypot(b[0] - w.p[0], b[2] - w.p[2]) - Math.hypot(a[0] - w.p[0], a[2] - w.p[2]));
      const top = far.slice(0, max(1, floor(far.length * 0.08)));
      return { thigh, shin: ix(new RegExp('^' + w.key + '(脛|膝)')), knee: ix(new RegExp('^' + w.key + '膝'))[0], wheel: ix(new RegExp('^' + w.key + '車輪'))[0], hip: [0, 1, 2].map((c) => top.reduce((s, q) => s + q[c], 0) / top.length), axle: w.p };
    }),
    onLeg = new Set((H.wheels || []).flatMap((w) => ix(new RegExp('^' + w.key + '(腿|脛|膝|車輪)'))));
  H.bones.forEach((b, k) => {
    if (!/^メーター( |盤)/.test(b.name)) return;
    const lo = [1e9, 1e9],
      hi = [-1e9, -1e9];
    for (let i = 0; i < nv; i++) if (part[i] === k) for (const c of [0, 1]) (lo[c] = min(lo[c], pos[i * 3 + c])), (hi[c] = max(hi[c], pos[i * 3 + c]));
    const q = H.unit / 32767 / 2;
    uni.uMeter.value.set((lo[0] + hi[0]) * q, (lo[1] + hi[1]) * q, (hi[0] - lo[0]) * q);
  });
  // 名前の合う部品の、いちばんうしろの点
  const end = (re) => {
    let best = null;
    for (let i = 0; i < nv; i++) if (re.test(H.bones[part[i]].name) && (!best || pos[i * 3 + 2] < best[2])) best = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], H.bones[part[i]].slot];
    return best && { at: best[3], p: best.slice(0, 3).map((v) => (v / 32767) * H.unit) };
  };
  steady(kind, H, fr, mid, ix);
  if (kind !== 'kumo' && !H.clips.climb) fr = ladder(H, fr, mid); // 鉄の童は、今の版の「よじ登る」を書き出した物を使う
  if (kind === 'tin') brace(H, fr, mid);
  mesh.add(outline(kind, H, g, uni, { pos, nor, idx, part }));
  return {
    kind, H, fr, now, tex, mesh, B,
    from: new Float32Array(B * 12), // 動きが替わる時の、替わる前の姿
    clip: '', t: 0, w: 1, blink: 3, blinking: 0,
    height: (H.height || 129) * SCALE,
    scale: mesh.scale.x,
    spin: 0, // 車輪の回り（player/sugata.js）
    wheels: (H.wheels || []).map((w) => ({ p: new THREE.Vector3(...w.p), d: new THREE.Vector3(...w.d).normalize(), at: ix(new RegExp('^' + w.key + '車輪')) })),
    mid,
    silk: end(/^腹ポッド/), // 土蜘蛛のお尻の突起の先。糸を出す所
    legs,
    trunk: mid.map((q, i) => (onLeg.has(i) ? 0 : q[2] < -4 ? 2 : 1)), // 1＝前の体、2＝腹、0＝脚
    low: 0, // 速さで低く構える度合い
    dip: 0, // 重さで沈む度合い
    part: kind === 'kumo' ? { head: ix(/^顔の球/)[0], eyes: ix(/^[右左]目\s/), eyesAll: ix(/^([右左]目|[右左](笑い|閉じ)目)\s/), mouth: ix(/^口\s/), palms: ix(/^[右左]掌/), lens: ix(/^[右左]ライトのレンズ/), tail: ix(/^[右左]テールランプ/) } : { ball: ix(/^アンテナ球/), meter: ix(/^メーター( |盤)/),
      head: ix(/^頭\s/)[0], face: ix(/^顔パネル/)[0], torso: ix(/^胴\s/)[0], eyes: ix(/^目\s/), shut: ix(/^閉じ目/), smile: ix(/^笑い目/), mouth: ix(/^口スリット/), talk: ix(/^話す口/), lit: ix(/^(目|閉じ目|笑い目|ピンチ目|口スリット|話す口|困り口)\s/),
      jets: ix(/^ロケット/), // 鞠の童の背の筒（左右）
      wrist: right(/^手首ブロック/), grip: [right(/^ジョー前/), right(/^中指/), right(/^薬指/)], key: [ix(/^ゼンマイ円錐台/)[0], ...ix(/^ゼンマイ(軸|羽)/)], palms: ix(/^ジョー前/), wrists: ix(/^手首ブロック/), fingers: ix(/^(ジョー後|中指|薬指)/),
    },
  };
}
// 歩きとスキップの上体を落ち着かせる：足は動かしたまま、胴の左右のゆれ・傾き・首ふり・はねを小さくする（井内さん 2026-12-27「徒歩、スキップ、走行でガタガタ揺らすのなし」）
// 速く進むほどコマが速く回るので、元のゆれのままだと体が震えて見える
const KEEP = 0.22; // 残すゆれ
function steady(kind, H, fr, mid, ix) {
  const S = H.slots * 12,
    body = ix(kind === 'kumo' ? /^腹ポッド/ : /^胴\s/)[0],
    head = kind === 'kumo' ? null : ix(/^頭\s/)[0],
    p = new THREE.Vector3(),
    q = new THREE.Vector3(),
    M = new THREE.Matrix4(),
    A = new THREE.Matrix4(),
    cut = 1 - KEEP,
    ang = (f, j, a, b) => Math.atan2(fr[f + j * 12 + a], fr[f + j * 12 + b]);
  for (const name of ['walk', 'run']) {
    const C = H.clips[name];
    if (!C) continue;
    const frames = Array.from({ length: C.n }, (_, i) => (C.at + i) * S),
      ys = frames.map((f) => at3(fr.subarray(f, f + S), body, mid[body], p).y),
      floorY = min(...ys);
    // 頭といっしょに動く部品（顔・触角など）
    const rel = (f, j) => get(fr, f + head * 12, new THREE.Matrix4()).invert().multiply(get(fr, f + j * 12, new THREE.Matrix4())).elements,
      withHead = head == null ? [] : Array.from({ length: H.slots }, (_, j) => j).filter((j) => fr[frames[0] + j * 12] && [5, 11, 20].every((k) => rel(frames[0], j).every((v, i) => Math.abs(v - rel(frames[k % C.n], j)[i]) < 0.02)));
    frames.forEach((f, n) => {
      const all = (T) => {
        for (let j = 0; j < H.slots; j++) if (fr[f + j * 12] || fr[f + j * 12 + 1] || fr[f + j * 12 + 2]) put(fr, f + j * 12, get(fr, f + j * 12, M).premultiply(T));
      };
      all(A.makeRotationZ(-ang(f, body, 4, 0) * cut));
      if (kind === 'kumo') all(A.makeRotationY(-ang(f, body, 2, 10) * cut));
      at3(fr.subarray(f, f + S), body, mid[body], p);
      const hop = max(0, ys[n] - floorY); // はねた高さ。足が地面にめりこまない分だけ下げる
      let low = 1e9;
      for (let j = 0; j < H.slots; j++) if (H.low?.[j]) low = min(low, at3(fr.subarray(f, f + S), j, H.low[j], q).y);
      all(A.makeTranslation(-p.x * cut, -min(hop * cut, low < 1e8 ? max(0, low) : 0), 0));
      if (head == null) return;
      at3(fr.subarray(f, f + S), head, [mid[head][0], mid[head][1] - 16, mid[head][2]], p); // 首の付け根
      A.makeTranslation(p.x, p.y, p.z).multiply(W2.makeRotationZ(-ang(f, head, 4, 0) * cut)).multiply(W3.makeRotationY(-ang(f, head, 2, 10) * cut)).multiply(M.makeTranslation(-p.x, -p.y, -p.z));
      const T = A.clone();
      for (const j of withHead) put(fr, f + j * 12, get(fr, f + j * 12, M).premultiply(T));
    });
  }
}
// 鉄の童が浮いて走る構え：腰を落とし、膝を前へ出して足を開き、足の裏を地面へ向ける。上体の前への傾きと腕は今の版の HEIAN_HOVER_POSE のまま（井内さん 2026-12-27「ドムの様にしっかりと腰を入れて構えて姿勢を低く」）
const BRACE = { down: 9, back: 17, lean: 0.12, foot: [27, 9.5, 23], knee: [33, 20, 40], step: 5, out: 0.22 }; // 体の単位。step＝左足を前、右足をうしろへずらす分
function brace(H, fr, mid) {
  const f = H.clips.hover.at * H.slots * 12,
    M = new THREE.Matrix4(),
    legs = new Set(),
    of = (re, s) => H.bones.filter((b) => re.test(b.name) && Math.sign(mid[b.slot][0]) === s).map((b) => b.slot),
    p = new THREE.Vector3();
  for (const s of [1, -1]) {
    const balls = of(/^脚玉/, s).sort((a, b) => mid[b][1] - mid[a][1]),
      feet = of(/^(足|つま先)/, s),
      top = at3(fr.subarray(f), balls[0], mid[balls[0]], p).clone(),
      dz = -s * BRACE.step,
      A = [top.x, top.y - BRACE.down, top.z],
      K = [BRACE.knee[0] * s, BRACE.knee[1], BRACE.knee[2] + dz],
      E = [BRACE.foot[0] * s, BRACE.foot[1], BRACE.foot[2] + dz];
    balls.forEach((j, i) => {
      const t = i / (balls.length - 1),
        q = [0, 1, 2].map((c) => A[c] * (1 - t) ** 2 + 2 * K[c] * t * (1 - t) + E[c] * t * t - mid[j][c]);
      put(fr, f + j * 12, M.makeTranslation(q[0], q[1], q[2] - BRACE.back));
      legs.add(j);
    });
    const a = mid[balls.at(-1)];
    for (const j of feet) {
      put(fr, f + j * 12, M.makeTranslation(E[0], E[1], E[2] - BRACE.back).multiply(W2.makeRotationY(s * BRACE.out)).multiply(W3.makeTranslation(-a[0], -a[1], -a[2])));
      legs.add(j);
    }
  }
  const up = new THREE.Matrix4().makeTranslation(0, 30 - BRACE.down, 13 - BRACE.back).multiply(W2.makeRotationX(BRACE.lean)).multiply(W3.makeTranslation(0, -30, -13));
  for (let j = 0; j < H.slots; j++) if (!legs.has(j) && (fr[f + j * 12] || fr[f + j * 12 + 1] || fr[f + j * 12 + 2])) put(fr, f + j * 12, get(fr, f + j * 12, M).premultiply(up));
}
// 鞠の童が梯子を上る動き（今の版の「よじ登る」と同じ順）：両手をいっしょに高く伸ばして桟をつかみ、体を引き上げながら、足を右・左と掛ける。体の前 DZ の所に、桟が STEP ごとに並んでいるとして作る（1周で一段上がる。player/rou.js）
function ladder(H, fr, mid) {
  const N = 16,
    STEP = 25,
    DZ = 27,
    S = H.slots * 12,
    out = new Float32Array(fr.length + N * S),
    at = fr.length / S;
  out.set(fr);
  const M = new THREE.Matrix4(),
    of = (re, s) => H.bones.filter((b) => re.test(b.name) && Math.sign(mid[b.slot][0]) === s).map((b) => b.slot),
    far = (p) => (a, b) => Math.hypot(...mid[a].map((v, i) => v - p[i])) - Math.hypot(...mid[b].map((v, i) => v - p[i])),
    grip = (u) => (u < 0.62 ? 1 - u / 0.62 : (1 - cos_((u - 0.62) / 0.38)) / 2), // 桟をつかんでいる間は下がり、離して上へ伸ばす
    cos_ = (v) => Math.cos(v * Math.PI);
  for (let n = 0; n < N; n++) {
    const f = (at + n) * S;
    out.copyWithin(f, H.clips.idle.at * S, (H.clips.idle.at + 1) * S);
    for (const s of [1, -1]) {
      const u = (n / N + 0.62) % 1, // 初めに、両手を上へ伸ばす
        w = (n / N + (s > 0 ? 0.3 : 0.1)) % 1,
        limb = (balls, tip, K, E, rot) => {
          const A = mid[balls[0]],
            e = mid[balls.at(-1)];
          balls.forEach((j, i) => {
            const t = i / (balls.length - 1);
            put(out, f + j * 12, M.makeTranslation(...[0, 1, 2].map((c) => A[c] * (1 - t) ** 2 + 2 * K[c] * t * (1 - t) + E[c] * t * t - mid[j][c])));
          });
          for (const j of tip) put(out, f + j * 12, M.makeTranslation(...E).multiply(W2.makeRotationX(rot)).multiply(W3.makeTranslation(-e[0], -e[1], -e[2])));
        },
        arm = of(/^腕玉/, s),
        sh = mid[of(/^肩半球/, s)[0]],
        hand = of(/^(手首ブロック|ジョー|中指|薬指|親指)/, s),
        leg = of(/^脚玉/, s).sort((a, b) => mid[b][1] - mid[a][1]),
        foot = of(/^(足|つま先)/, s),
        hy = 84 + STEP * grip(u),
        fy = 6 + STEP * grip(w);
      arm.sort(far(sh));
      limb(arm, hand, [s * 46, hy - 24, 10], [s * 22, hy - 9, DZ - 8], -2.5);
      limb(leg, foot, [s * 27, fy + 20, 20], [s * 17, fy + 9, DZ - 16], -0.12);
    }
  }
  H.clips.climb = { at, n: N, dur: 1, loop: true };
  H.frames += N;
  return out;
}
// 体のまわりの黒い線：裏返した同じ形を、画面の上で 1.5 画素だけ太らせて、うしろに描く（色・太さ・除く部品は、今の版の tinRobotOutline のまま）
const LINE = { px: 1.5, color: 1709072, no: { tin: /バネ|目|口|顔|メーター|リベット|^PC/, kumo: /目|口|線|グリル|排気|スリット|レンズ|ランプ|ボルト|穴|羽|ヒンジ|取っ手/ } };
function outline(kind, H, g, uni, { pos, nor, idx, part }) {
  const nv = part.length,
    ok = H.bones.map((b) => !(LINE.no[kind] || LINE.no.tin).test(b.name)),
    sum = new Map(),
    keys = new Array(nv),
    on = new Float32Array(nv * 3);
  let v = 0;
  H.bones.forEach((b, k) => {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let i = v; i < v + b.n; i++) for (let c = 0; c < 3; c++) (lo[c] = min(lo[c], pos[i * 3 + c])), (hi[c] = max(hi[c], pos[i * 3 + c]));
    if ((max(...hi.map((h, c) => h - lo[c])) / 32767) * H.unit < 3) ok[k] = false; // 小さな部品には付けない
    v += b.n;
  });
  // 同じ場所の点は、向きを平均する（角で線が切れないように）
  for (let i = 0; i < nv; i++) {
    const k = (keys[i] = part[i] + '_' + pos[i * 3] + '_' + pos[i * 3 + 1] + '_' + pos[i * 3 + 2]),
      s = sum.get(k) || [0, 0, 0];
    for (let c = 0; c < 3; c++) s[c] += nor[i * 3 + c];
    sum.set(k, s);
  }
  for (let i = 0; i < nv; i++) {
    const s = sum.get(keys[i]),
      l = Math.hypot(...s) || 1;
    for (let c = 0; c < 3; c++) on[i * 3 + c] = s[c] / l;
  }
  const tri = [];
  for (let i = 0; i < idx.length; i += 3) if (ok[part[idx[i]]]) tri.push(idx[i], idx[i + 1], idx[i + 2]);
  const h = new THREE.BufferGeometry();
  for (const k of ['position', 'aB']) h.setAttribute(k, g.attributes[k]);
  h.setAttribute('normal', new THREE.BufferAttribute(on, 3));
  h.setIndex(new THREE.BufferAttribute(new Uint32Array(tri), 1));
  const res = new THREE.Vector2(1, 1),
    m = new THREE.ShaderMaterial({
      uniforms: { ...uni, uRes: { value: res }, uPx: { value: 1.5 }, uC: { value: hex(LINE.color) } },
      side: THREE.BackSide,
      vertexShader: `attribute float aB;uniform highp sampler2D uPose;uniform float uUnit,uPx;uniform vec2 uRes;
void main(){int b0=int(aB+.002)*3;float bu=max(0.,aB-float(b0/3));vec4 p4=vec4(position*uUnit,1.),r0=texelFetch(uPose,ivec2(b0,0),0),r1=texelFetch(uPose,ivec2(b0+1,0),0),r2=texelFetch(uPose,ivec2(b0+2,0),0);
if(bu>.003){r0=mix(r0,texelFetch(uPose,ivec2(b0+3,0),0),bu);r1=mix(r1,texelFetch(uPose,ivec2(b0+4,0),0),bu);r2=mix(r2,texelFetch(uPose,ivec2(b0+5,0),0),bu);}
vec3 n=normalize(vec3(dot(r0.xyz,normal),dot(r1.xyz,normal),dot(r2.xyz,normal))+vec3(0.,1e-5,0.)),P=vec3(dot(r0,p4),dot(r1,p4),dot(r2,p4))+n*.11;
vec4 q=modelViewMatrix*vec4(P,1.);gl_Position=projectionMatrix*q;if(gl_Position.w>0.){vec4 e=projectionMatrix*(q+vec4(normalize(normalMatrix*n),0.)*(.05*max(.01,-q.z)));
if(e.w>0.){vec2 d=(e.xy/e.w-gl_Position.xy/gl_Position.w)*uRes;float l=length(d);if(l>1e-4)gl_Position.xy+=d/l*uPx*2./uRes*gl_Position.w;}}}`,
      fragmentShader: 'uniform vec3 uC;void main(){gl_FragColor=vec4(uC,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
    }),
    line = new THREE.Mesh(h, m);
  mark(m);
  line.name = '外形線';
  line.frustumCulled = false;
  line.onBeforeRender = (r) => {
    r.getDrawingBufferSize(res);
    m.uniforms.uPx.value = LINE.px * r.getPixelRatio();
  };
  return line;
}
// 体を1コマ動かす。clip＝動きの名前、t＝その動きの中の秒（loop は何周目かの小数）。face＝{ smile, talk }
export function pose(o, clip, t, dt, face = {}) {
  const C = o.H.clips[clip] || o.H.clips.idle;
  if (clip !== o.clip) {
    o.from.set(o.now);
    o.w = o.clip ? 0 : 1;
    o.clip = clip;
  }
  o.w = min(1, o.w + dt * 6);
  const S = o.B * 12,
    f = C.loop ? (((t % 1) + 1) % 1) * C.n : min(C.n - 1, max(0, (t / C.dur) * (C.n - 1))),
    i = floor(f),
    a = (C.at + min(i, C.n - 1)) * S,
    b = (C.at + (C.loop ? (i + 1) % C.n : min(i + 1, C.n - 1))) * S,
    u = f - i,
    w = o.w * o.w * (3 - 2 * o.w);
  const pose = clip === 'yumi' || clip === 'koma' ? (o.playFrame ??= new Float32Array(S)) : null;
  const played = pose && playPose(o.H, o.kind, clip, t, pose, o.fr.subarray(0,S), face.shake);
  for (let k = 0; k < S; k++) {
    const v = played ? pose[k] : o.fr[a + k] * (1 - u) + o.fr[b + k] * u;
    o.now[k] = w >= 1 ? v : o.from[k] * (1 - w) + v * w;
  }
  if (o.kind === 'kumo') {
    crouch(o);
    wheels(o);
    wink(o, C, dt, face);
    o.tex.needsUpdate = true;
    return;
  }
  // 顔：目と口は頭と同じ動き。まばたき・笑い目・話す口に替える
  const P = o.part,
    h = P.head * 12,
    fwd = (j, z) => {
      for (const k of [0, 4, 8]) o.now[j * 12 + k + 3] += o.now[j * 12 + k + 2] * z;
    },
    set = (list, on) => {
      for (const j of list) {
        for (let k = 0; k < 12; k++) o.now[j * 12 + k] = on ? o.now[h + k] : 0;
        if (on && list !== P.eyes && list !== P.mouth) fwd(j, 5); // 替えの目と口は、いつもは顔の奥にしまってある
      }
    };
  if ((o.blink -= dt) < 0) (o.blink = 2.4 + Math.random() * 3.5), (o.blinking = 0.13);
  o.blinking -= dt;
  if (o.blinking > 0 && o.now[P.eyes[0] * 12]) set(P.eyes, false), set(P.shut, true);
  if (face.smile) set(P.eyes, false), set(P.shut, false), set(P.smile, true);
  if (o.kind === 'tin') windup(o, clip, dt);
  for (const j of P.lit) fwd(j, 1.9); // 顔の前の黒い板（今の版では半分すける）の、すぐ前に出して見せる
  o.tex.needsUpdate = true;
}
// 鉄の童の背中のゼンマイ：いつもゆっくり回る（井内さん 2026-12-28）。浮いて走る間は速く回る（今の版の keySpin）
const KEY = { slow: 1, hover: 25 }, // 1秒に回る角度(rad)
  KEY_Y = 66.2; // 軸の高さ（今の版の単位）
function windup(o, clip, dt) {
  const [base, ...turn] = o.part.key,
    k = (o.keyRate ??= KEY.slow) + ((clip === 'hover' ? KEY.hover : KEY.slow) - o.keyRate) * min(1, dt * 4);
  o.keyRate = k;
  o.key = ((o.key || 0) + k * min(dt, 0.1)) % (Math.PI * 2);
  if (base == null) return;
  // 台は回らないので、台の動きに、軸のまわりの回りを足す
  W2.makeTranslation(0, KEY_Y, 0).multiply(W1.makeRotationZ(o.key)).multiply(W3.makeTranslation(0, -KEY_Y, 0));
  for (const j of turn) put(o.now, j * 12, get(o.now, base * 12, W1).multiply(W2));
}
// 土蜘蛛の体を低くする：車輪は地面に置いたまま、体を下げ、腿と脛をそのぶん曲げる。腹は、うしろを下げる
const V = Array.from({ length: 8 }, () => new THREE.Vector3()),
  QQ = new THREE.Quaternion();
const at3 = (a, j, p, out) => out.set(a[j * 12] * p[0] + a[j * 12 + 1] * p[1] + a[j * 12 + 2] * p[2] + a[j * 12 + 3], a[j * 12 + 4] * p[0] + a[j * 12 + 5] * p[1] + a[j * 12 + 6] * p[2] + a[j * 12 + 7], a[j * 12 + 8] * p[0] + a[j * 12 + 9] * p[1] + a[j * 12 + 10] * p[2] + a[j * 12 + 11]);
function crouch(o) {
  const down = min(4.2, 3.4 * o.low + 3.4 * o.dip);
  if (down < 0.02) return;
  const a = o.now,
    turn = (from, to, p, q) => W1.makeTranslation(q.x, q.y, q.z).multiply(W2.makeRotationFromQuaternion(QQ.setFromUnitVectors(from, to))).multiply(W3.makeTranslation(-p.x, -p.y, -p.z)); // p のまわりに from→to へ回し、p を q へ移す
  for (const L of o.legs) {
    if (!L.thigh.length || L.knee == null) continue;
    const [H0, K0, W0, H1, K1, e, u, v] = V;
    at3(a, L.thigh[0], L.hip, H0);
    at3(a, L.knee, o.mid[L.knee], K0);
    at3(a, L.wheel, L.axle, W0);
    H1.copy(H0).setY(H0.y - down);
    const l1 = H0.distanceTo(K0),
      l2 = K0.distanceTo(W0);
    e.subVectors(W0, H1);
    const d = min(e.length(), l1 + l2 - 0.01),
      s = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    e.normalize();
    u.subVectors(K0, H1).addScaledVector(e, -u.dot(e)).normalize();
    K1.copy(H1).addScaledVector(e, s).addScaledVector(u, Math.sqrt(max(0, l1 * l1 - s * s)));
    const A = new THREE.Matrix4().copy(turn(u.subVectors(K0, H0).normalize(), v.subVectors(K1, H1).normalize(), H0, H1));
    const B = new THREE.Matrix4().copy(turn(u.subVectors(K0, W0).normalize(), v.subVectors(K1, W0).normalize(), W0, W0));
    for (const j of L.thigh) put(a, j * 12, get(a, j * 12, W1).premultiply(A));
    for (const j of L.shin) put(a, j * 12, get(a, j * 12, W1).premultiply(B));
  }
  const belly = new THREE.Matrix4().makeTranslation(0, 30 - down, -4).multiply(W2.makeRotationX(-0.15 * o.low - 0.05 * o.dip)).multiply(W3.makeTranslation(0, -30, 4));
  o.trunk.forEach((k, j) => {
    if (k === 1) a[j * 12 + 7] -= down;
    else if (k === 2 && (a[j * 12] || a[j * 12 + 1] || a[j * 12 + 2])) put(a, j * 12, get(a, j * 12, W1).premultiply(belly));
  });
}
// 土蜘蛛の脚を、足もとの瓦や棟に着ける：六本それぞれの真下の高さ h(x, z) に車輪を合わせ、腿と脛をそのぶん曲げる
// 体は、六本の足の高さの平均に合わせて上げ下げする（井内さん 2026-12-28「棟を跨ぐ時に、脚が屋根や棟のどこかに着地しているように」）
const F1 = new THREE.Matrix4(),
  F2 = new THREE.Matrix4(),
  UP = new THREE.Vector3();
export function plant(o, h, dt) {
  const a = o.now,
    s = o.mesh.scale.x,
    f = o.H.clips.idle.at * o.B * 12;
  o.foot ??= o.legs.map((L) => ({ y: 0, rest: at3(o.fr.subarray(f), L.wheel, L.axle, V[0]).y }));
  o.mesh.updateMatrixWorld();
  F2.copy(o.mesh.matrixWorld).invert();
  let sum = 0,
    n = 0;
  const want = o.legs.map((L, i) => {
    if (!h || !L.thigh.length || L.knee == null) return 0;
    const q = at3(a, L.wheel, L.axle, V[2]),
      lift = max(0, q.y - o.foot[i].rest) * s; // 歩みで上げている分は、そのまま残す
    q.applyMatrix4(o.mesh.matrixWorld);
    const g = h(q.x, q.z),
      d = g == null ? null : g + lift + o.foot[i].rest * s - q.y;
    if (d == null || Math.abs(d) > 1.3) return 0; // 屋根の外：宙に浮かせておく
    sum += d;
    n++;
    return d;
  });
  const body = n ? max(-0.4, min(0.4, sum / n)) : 0;
  o.lifted = (o.lifted || 0) + (body - (o.lifted || 0)) * min(1, dt * 9);
  if (!h && Math.abs(o.lifted) < 0.004 && o.foot.every((q) => Math.abs(q.y) < 0.004)) return;
  o.mesh.position.y += o.lifted;
  UP.set(0, 1, 0).transformDirection(F2).divideScalar(s); // 世界の上向き1mが、体の中ではどちらへどれだけか
  const turn = (from, to, p, q, M) => M.makeTranslation(q.x, q.y, q.z).multiply(W2.makeRotationFromQuaternion(QQ.setFromUnitVectors(from, to))).multiply(W3.makeTranslation(-p.x, -p.y, -p.z));
  o.legs.forEach((L, i) => {
    if (!L.thigh.length || L.knee == null) return;
    const q = o.foot[i];
    q.y += (want[i] - o.lifted - q.y) * min(1, dt * 16);
    if (Math.abs(q.y) < 0.004) return;
    const [H0, K0, W0, T, K1, e, u, v] = V;
    at3(a, L.thigh[0], L.hip, H0);
    at3(a, L.knee, o.mid[L.knee], K0);
    at3(a, L.wheel, L.axle, W0);
    const l1 = H0.distanceTo(K0),
      l2 = K0.distanceTo(W0);
    e.copy(W0).addScaledVector(UP, q.y).sub(H0);
    const d = max(Math.abs(l1 - l2) + 0.5, min(e.length(), l1 + l2 - 0.05)),
      k = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    e.normalize();
    T.copy(H0).addScaledVector(e, d);
    u.subVectors(K0, H0).addScaledVector(e, -u.dot(e)).normalize(); // 膝は、いつもの側へ曲げる
    K1.copy(H0).addScaledVector(e, k).addScaledVector(u, Math.sqrt(max(0, l1 * l1 - k * k)));
    turn(u.subVectors(K0, H0).normalize(), v.subVectors(K1, H0).normalize(), H0, H0, F1);
    for (const j of L.thigh) put(a, j * 12, get(a, j * 12, W1).premultiply(F1));
    turn(u.subVectors(K0, W0).normalize(), v.subVectors(K1, T).normalize(), W0, T, F1);
    for (const j of L.shin) put(a, j * 12, get(a, j * 12, W1).premultiply(F1));
  });
}
// 土蜘蛛の車輪を、進んだぶんだけ回す
const W1 = new THREE.Matrix4(),
  W2 = new THREE.Matrix4(),
  W3 = new THREE.Matrix4();
const get = (a, k, M) => M.set(a[k], a[k + 1], a[k + 2], a[k + 3], a[k + 4], a[k + 5], a[k + 6], a[k + 7], a[k + 8], a[k + 9], a[k + 10], a[k + 11], 0, 0, 0, 1),
  put = (a, k, M) => {
    const e = M.elements;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) a[k + r * 4 + c] = e[c * 4 + r];
  };
function wheels(o) {
  for (const w of o.wheels) {
    if (!w.at.length) continue;
    const m = w.at[0] * 12,
      x = o.now[m] * w.d.x + o.now[m + 1] * w.d.y + o.now[m + 2] * w.d.z, // 車軸が右を向くか左を向くかで、回す向きが替わる
      a = (o.spin % (Math.PI * 2)) * (x < 0 ? -1 : 1);
    W1.makeRotationAxis(w.d, a);
    const p = w.p;
    W2.makeTranslation(p.x, p.y, p.z).multiply(W1).multiply(W3.makeTranslation(-p.x, -p.y, -p.z));
    for (const j of w.at) o.now[j * 12] || o.now[j * 12 + 1] || o.now[j * 12 + 2] ? put(o.now, j * 12, get(o.now, j * 12, W1).multiply(W2)) : 0;
  }
}
// 土蜘蛛のまばたき：閉じた目のコマ（blink）から、頭に対する閉じ目の場所を読んで、いまの頭に付ける
function wink(o, C, dt, face) {
  if ((o.blink -= dt) < 0) (o.blink = 2.4 + Math.random() * 3.5), (o.blinking = 0.13);
  o.blinking -= dt;
  const P = o.part,
    S = o.B * 12,
    use = o.blinking > 0 ? 'blink' : face.smile ? 'smile' : null;
  if (!use || !o.now[P.eyes[0] * 12]) return;
  const f = o.H.clips[use].at * S;
  W2.copy(get(o.now, P.head * 12, W1)).multiply(get(o.fr, f + P.head * 12, W3).invert());
  for (const j of P.eyesAll) put(o.now, j * 12, W1.copy(W2).multiply(get(o.fr, f + j * 12, W3)));
}
// 部品 i の動きで、体の中の点（今の版の単位）を世界の場所にする
export function point(o, i, x, y, z, out) {
  const m = o.now,
    k = i * 12;
  return out.set(m[k] * x + m[k + 1] * y + m[k + 2] * z + m[k + 3], m[k + 4] * x + m[k + 5] * y + m[k + 6] * z + m[k + 7], m[k + 8] * x + m[k + 9] * y + m[k + 10] * z + m[k + 11]).applyMatrix4(o.mesh.matrixWorld);
}
