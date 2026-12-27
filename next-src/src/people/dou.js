import { THREE, min, max, floor, bytes, col as hex } from '../core/core.js';
import { dress } from '../environment/air.js';
import { base } from '../presentation/materials.js';
import { scene } from '../presentation/scatter.js';
/* 童の体：鉄の童・鞠の童・土蜘蛛の形と動き（data/dou_tin.bin.gz・dou_mari.bin.gz・dou_kumo.bin.gz。tools/export_dou.mjs が今の版から書き出す）。
   85個の部品を、コマごとの動き（3行4列）で動かす。コマは今の版の姿勢そのもの。体は1つだけ描く
   aM：9＝光る所（目・口）、0〜1＝夜に中から灯る強さ（今の版の HEIAN_MARU_LANTERN） */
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
// 土蜘蛛の塗り分け：前の体・腹・六本の脛の縞（今の版の LINE_TONE_S の split・splitB・stripe の式と数のまま）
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
    { nv, ni } = H,
    B = H.slots; // 動きの数。曲がる部品（胴・腕・脚）は6つずつ持つ
  let o = 4 + n;
  const cut = (T, len) => {
    const a = new T(z.buffer.slice(o, (o += len * T.BYTES_PER_ELEMENT)));
    return a;
  };
  const idx = cut(Uint32Array, ni),
    fr = cut(Float32Array, H.frames * B * 12),
    pos = cut(Int16Array, nv * 3),
    bone = Float32Array.from(cut(Uint16Array, nv), (v) => v / 256), // 動きの番号。小数は、次の動きとの間
    nor = cut(Int8Array, nv * 3),
    col = cut(Uint8Array, nv * 3),
    m = new Float32Array(nv),
    tone = new Float32Array(nv), // 塗り分けの番号（TONE の順。0＝頂点の色のまま）
    face = kind === 'kumo' ? /^(右目|左目|口|[右左](笑い|閉じ|驚き|じと|困り)目|開いた口|驚き口|むっ口|困り口)\s/ : /^(目|閉じ目|笑い目|ピンチ目|口スリット|話す口|困り口)\s/,
    glow = H.bones.map((b) => (face.test(b.name) ? 9 : kind === 'kumo' ? (/ライトのレンズ|アンテナ球/.test(b.name) ? 3 : /テールランプ/.test(b.name) ? 4 : 0) : kind === 'mari' ? LAMP.find((q) => q[0].test(b.name))?.[1] || 0 : 0));
  const part = new Uint8Array(nv);
  H.bones.reduce((v, b, k) => (part.fill(k, v, v + b.n), v + b.n), 0);
  const opts = H.bones.filter((b) => b.opt),
    kindOf = H.bones.map((b) => (kind === 'mari' ? TONE.findIndex((q) => q.test(b.name)) + 1 : kind === 'kumo' && b.opt ? opts.indexOf(b) + 1 : 0));
  for (let i = 0; i < nv; i++) (m[i] = glow[part[i]]), (tone[i] = kindOf[part[i]]);
  // 鞠の童の目と口は、色が黒で光だけ持つ。光の色を塗っておく（今の版の色 #b8f0ff）
  const eye = hex(0xb8f0ff).toArray().map((v) => Math.round(Math.sqrt(v) * 255));
  for (let i = 0; i < nv; i++) if (m[i] > 5 && !(col[i * 3] + col[i * 3 + 1] + col[i * 3 + 2])) col.set(eye, i * 3);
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
  const uni = { uPose: { value: tex }, uUnit: { value: H.unit } },
    mat = dress(base({ side: 2 }), {
      see: false,
      head: 'attribute float aB,aT;varying float vT;uniform highp sampler2D uPose;uniform float uUnit;',
      fhead: 'varying float vT;uniform float uUnit;',
      move: `vT=aT;int b0=int(aB+.002)*3;float bu=max(0.,aB-float(b0/3));vec4 p4=vec4(P*uUnit,1.),r0=texelFetch(uPose,ivec2(b0,0),0),r1=texelFetch(uPose,ivec2(b0+1,0),0),r2=texelFetch(uPose,ivec2(b0+2,0),0);
if(bu>.003){r0=mix(r0,texelFetch(uPose,ivec2(b0+3,0),0),bu);r1=mix(r1,texelFetch(uPose,ivec2(b0+4,0),0),bu);r2=mix(r2,texelFetch(uPose,ivec2(b0+5,0),0),bu);}
P=vec3(dot(r0,p4),dot(r1,p4),dot(r2,p4));objectNormal=normalize(vec3(dot(r0.xyz,objectNormal),dot(r1.xyz,objectNormal),dot(r2.xyz,objectNormal))+vec3(0.,1e-5,0.));`,
      paint: `C*=C;${kind === 'mari' ? PAINT : kind === 'kumo' ? kumoPaint(H.bones) : ''}C*=.82;vec3 v0=normalize(cameraPosition-vW);float sp=max(dot(wn,normalize(v0+uSun)),0.);
glow=vM>5.?C*.85:vM>3.5?C*(.4+1.3*uNight):vM>2.5?C*(.15+1.6*uNight):C*vec3(1.,.53,.16)*vM*uNight*.75+C*vec3(1.,.8,.62)*.05*(1.-uNight)+uSunC*(pow(sp,${kind === 'tin' ? '26.)*.30' : '70.)*.22'});`,
      uni,
    }),
    mesh = new THREE.Mesh(g, mat);
  mesh.customDepthMaterial = mat.userData.shadow;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.scale.setScalar(SCALE * (kind === 'kumo' ? 2.0588 : 1)); // 土蜘蛛の gameScale は今の版のまま
  mesh.visible = false;
  scene.add(mesh);
  const ix = (re) => H.bones.flatMap((b) => (re.test(b.name) ? [b.slot] : [])),
    mid = Array.from({ length: B }, () => [0, 0, 0]), // 部品の真ん中（動かす前。今の版の単位）
    cnt = new Float32Array(B),
    right = (re) => ix(re).find((i) => mid[i][0] > 0); // 扇を持つほうの手
  for (let i = 0; i < nv; i++) {
    const b = H.bones[part[i]].slot;
    cnt[b]++;
    for (let c = 0; c < 3; c++) mid[b][c] += (pos[i * 3 + c] / 32767) * H.unit;
  }
  mid.forEach((q, i) => q.forEach((v, c) => (q[c] = v / max(1, cnt[i]))));
  return {
    kind, H, fr, now, tex, mesh, B,
    from: new Float32Array(B * 12), // 動きが替わる時の、替わる前の姿
    clip: '', t: 0, w: 1, blink: 3, blinking: 0,
    height: (H.height || 129) * SCALE,
    scale: mesh.scale.x,
    spin: 0, // 車輪の回り（player/sugata.js）
    wheels: (H.wheels || []).map((w) => ({ p: new THREE.Vector3(...w.p), d: new THREE.Vector3(...w.d).normalize(), at: ix(new RegExp('^' + w.key + '車輪')) })),
    mid,
    part: kind === 'kumo' ? { head: ix(/^顔の球/)[0], eyes: ix(/^[右左]目\s/), eyesAll: ix(/^([右左]目|[右左](笑い|閉じ)目)\s/), mouth: ix(/^口\s/), palms: ix(/^[右左]掌/) } : {
      head: ix(/^頭\s/)[0], face: ix(/^顔パネル/)[0], torso: ix(/^胴\s/)[0], eyes: ix(/^目\s/), shut: ix(/^閉じ目/), smile: ix(/^笑い目/), mouth: ix(/^口スリット/), talk: ix(/^話す口/), lit: ix(/^(目|閉じ目|笑い目|ピンチ目|口スリット|話す口|困り口)\s/),
      wrist: right(/^手首ブロック/), grip: [right(/^ジョー前/), right(/^中指/), right(/^薬指/)], palms: ix(/^ジョー前/),
    },
  };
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
  for (let k = 0; k < S; k++) {
    const v = o.fr[a + k] * (1 - u) + o.fr[b + k] * u;
    o.now[k] = w >= 1 ? v : o.from[k] * (1 - w) + v * w;
  }
  if (o.kind === 'kumo') {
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
  for (const j of P.lit) fwd(j, 1.9); // 顔の前の黒い板（今の版では半分すける）の、すぐ前に出して見せる
  o.tex.needsUpdate = true;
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
