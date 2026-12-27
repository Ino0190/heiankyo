import { THREE, sin, cos, PI, floor, hypot, clamp, $, bytes } from '../core/core.js';
import * as bus from '../core/bus.js';
import * as clock from './clock.js';
import { AIR, U } from './air.js';
import { scene } from '../presentation/scatter.js';
import { en } from '../core/eigo.js';
import EN from '../core/eigo_hoshi.js';
/* 星と月：九〇一年の都から見える空。星の場所・天の川・惑星の軌道・月の道と満ち欠けは、今の版と同じ表と同じ式（data/hoshi.json。tools/export_hoshi.mjs）。
   月の丸い形は sky.js が描き、ここは「月がどこにあって、どれだけ照らすか」を決める。夜の光の向きは light.js が moon から受け取る。
   夜の空の星を押すと、その星官の線と名を少しの間だけ見せる */
const RAD = PI / 180,
  T3 = (x, y, z) => new THREE.Vector3(x, y, z),
  step = (v, a, b) => ((v = clamp((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
export const moon = { dir: T3(-0.35, 0.62, 0.7).normalize(), light: 0, illum: 0, phase: 0 };
let D = null,
  P = null, // 歳差：二〇〇〇年の星の場所を、九〇一年の場所へ
  spin = new THREE.Matrix4(), // 天の向き → 都の空の向き
  sky = null,
  lines = null,
  planets = [],
  names = [],
  planetDay = -1,
  shown = 0, // 名を見せている残りの秒
  who = null,
  tag = null;
// 赤経・赤緯（度）→ 九〇一年の天の上の向き
function vec(ra, dec) {
  const a0 = ra * RAD + P.zeta,
    d0 = dec * RAD,
    st = sin(P.theta),
    ct = cos(P.theta),
    A = cos(d0) * sin(a0),
    B = ct * cos(d0) * cos(a0) - st * sin(d0),
    C = clamp(st * cos(d0) * cos(a0) + ct * sin(d0), -1, 1),
    a = Math.atan2(A, B) + P.z,
    c = Math.sqrt(1 - C * C);
  return T3(c * cos(a), c * sin(a), C);
}
const jdOf = (day) => D.day0 + floor(day) - 1,
  yearDay = (day) => floor(((((jdOf(day) - 2049817) % 365.2422) + 365.2422) % 365.2422) / 365.2422 * 360) + 1,
  sunLon = (day) => yearDay(day) - D.equinox + D.lon0;
// 黄道の上の点（太陽と月）→ 赤経・赤緯
function ecl(lon) {
  const l = lon * RAD,
    e = D.eps * RAD;
  return [Math.atan2(sin(l) * cos(e), cos(l)) / RAD, Math.asin(sin(l) * sin(e)) / RAD];
}
function orbit(el, T) {
  const a = el[0] + el[1] * T,
    e = el[2] + el[3] * T,
    i = (el[4] + el[5] * T) * RAD,
    L = el[6] + el[7] * T,
    peri = el[8] + el[9] * T,
    node = el[10] + el[11] * T;
  const M = ((((L - peri) % 360) + 540) % 360 - 180) * RAD;
  let E = M;
  for (let k = 0; k < 6; k++) E -= (E - e * sin(E) - M) / (1 - e * cos(E));
  const x = a * (cos(E) - e),
    y = a * Math.sqrt(1 - e * e) * sin(E),
    [cw, sw, co, so, ci, si] = [cos((peri - node) * RAD), sin((peri - node) * RAD), cos(node * RAD), sin(node * RAD), cos(i), sin(i)];
  return [(cw * co - sw * so * ci) * x - (sw * co + cw * so * ci) * y, (cw * so + sw * co * ci) * x + (cw * co * ci - sw * so) * y, sw * si * x + cw * si * y];
}
function planet(el, day) {
  const T = (jdOf(day) - 2451545) / 36525,
    p = orbit(el, T),
    g = orbit(D.earth, T),
    e = D.eps * RAD,
    [x, a, b] = p.map((v, i) => v - g[i]),
    y = a * cos(e) - b * sin(e),
    z = a * sin(e) + b * cos(e);
  return vec(Math.atan2(y, x) / RAD, Math.asin(z / hypot(x, y, z)) / RAD);
}
// 天の川と名のない暗い星：場所は、今の版と同じ種から出る同じ並び
function seeded(s) {
  return () => (s = (s * 1103515245 + 12345) & 2147483647) / 2147483647;
}
function river(n, seed) {
  const r = seeded(seed),
    out = [];
  while (out.length < n) {
    const l = r() * 360;
    if (r() > 0.35 + 0.65 * (cos(l * RAD) * 0.5 + 0.5)) continue;
    const b = (r() + r() + r() - 1.5) * 9 * RAD,
      L = l * RAD,
      g = [cos(b) * cos(L), cos(b) * sin(L), sin(b)],
      x = -0.0548756 * g[0] + 0.4941094 * g[1] - 0.8676661 * g[2],
      y = -0.8734371 * g[0] - 0.4448296 * g[1] - 0.1980764 * g[2],
      z = -0.483835 * g[0] + 0.7469822 * g[1] + 0.4559838 * g[2];
    out.push([Math.atan2(y, x) / RAD, Math.asin(clamp(z, -1, 1)) / RAD, r() < 0.15 ? 0xfff1c2 : 0xf6fbff, 0.07 + r() * 0.13]);
  }
  return out;
}
function dim(n, seed) {
  const r = seeded(seed);
  return Array.from({ length: n }, () => {
    const dec = Math.asin(2 * r() - 1) / RAD;
    return [r() * 360, dec, r() < 0.18 ? 0xfff5d6 : 0xffffff, 0.09 + r() * 0.21];
  });
}
document.head.insertAdjacentHTML('beforeend', `<style>#hoshi{position:fixed;left:0;top:0;display:grid;justify-items:center;gap:2px;width:max-content;max-width:min(300px,70vw);text-align:center;color:#e8edff;text-shadow:0 1px 5px #000,0 0 12px #000;opacity:0;pointer-events:none;z-index:3}#hoshi b{font-size:17px}#hoshi small{font-size:13px;line-height:1.5}</style>`);
const SKY = `uniform mat4 uSpin;uniform float uPx,uLamp;${AIR}
// 雲に隠れる分（sky.js の雲と同じ式）
float hid(vec3 v){if(v.y<.012)return 1.;vec2 p=v.xz/(v.y+.09);float f=fbm(p*vec2(.55,1.5)+vec2(uT*.004,0.));return smoothstep(.50-.42*uCloud,.86-.3*uCloud,f+.12*fbm(p*4.))*smoothstep(.0,.16,v.y);}
vec4 put(vec3 v){vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(v,1.);return p.xyww;}`;
const UNI = { ...U, uSpin: { value: spin }, uPx: { value: 1 }, uLamp: { value: 0 } };
// 透ける物の列ではなく、空のすぐあと（建物より先）に描く。加算なので transparent は要らない
const like = (o) => ({ uniforms: UNI, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, ...o });
function points(list) {
  const n = list.length,
    pos = new Float32Array(n * 3),
    c = new Float32Array(n * 3),
    q = new Float32Array(n * 3),
    K = new THREE.Color();
  list.forEach((e, i) => {
    vec(e[0], e[1]).toArray(pos, i * 3);
    K.set(e[2]).multiplyScalar(e[3]).toArray(c, i * 3);
    q.set(e[4], i * 3); // 大きさ・濃さ・暮れてから見え出す遅さ
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('q', new THREE.BufferAttribute(q, 3));
  return new THREE.Points(
    g,
    new THREE.ShaderMaterial(
      like({
        vertexShader: `attribute vec3 color,q;varying vec3 c;varying float big,o;${SKY}
void main(){vec3 v=(uSpin*vec4(position,0.)).xyz;gl_Position=put(v);gl_PointSize=q.x*uPx;big=step(12.,q.x);
 float tw=.82+.18*sin(uT*(2.+3.*h21(position.xy*91.))+position.z*700.);c=color;o=q.y*pow(uLamp,q.z)*mix(tw,1.,big)*(1.-hid(v))*(1.-uCloud)*(1.-uCloud)*smoothstep(.01,.12,v.y);if(uLamp<.01||v.y<0.)gl_Position=vec4(2.,2.,2.,1.);}`,
        fragmentShader: `varying vec3 c;varying float big,o;void main(){float r=length(gl_PointCoord-.5)*2.;float a=mix(1.-smoothstep(.34,.72,r),.26*pow(max(1.-r,0.),1.6),big);gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
gl_FragColor.rgb*=a*o;}`,
      }),
    ),
  );
}
export async function load() {
  D = JSON.parse(new TextDecoder().decode(await bytes('hoshi.json')));
  const T = (D.epoch - 2451545) / 36525,
    as = RAD / 3600;
  P = { zeta: (2306.2181 * T + 0.30188 * T * T + 0.017998 * T ** 3) * as, z: (2306.2181 * T + 1.09468 * T * T + 0.018203 * T ** 3) * as, theta: (2004.3109 * T - 0.42665 * T * T - 0.041833 * T ** 3) * as };
  const white = new THREE.Color(0xffffff),
    real = D.stars.map(([ra, dec, mag, c]) => {
      const L = mag > 2.9 ? [4, 0.9, 1.5] : mag > 1.7 ? [5.5, 0.95, 1.2] : [8, 1, 1];
      return [ra, dec, new THREE.Color(c ?? 0xffffff).lerp(white, 0.58).getHex(), clamp(2 ** ((1.4 - mag) * 0.82), 0.09, 1.7), L];
    }),
    layer = (l, q) => l.map((e) => [...e, q]);
  sky = points([
    ...layer(river(2600, 7801).map(([a, b]) => [a, b, 0xc4d6ff, 1]), [13, 0.018, 2.8]),
    ...layer(river(13000, 901), [2.4, 0.5, 2.4]),
    ...layer(dim(4200, 20260830), [3, 0.68, 2]),
    ...real,
    ...D.planets.map((p) => [0, 0, new THREE.Color(p.color).getHex(), 1, [p.size * 520, 0.95, 1]]),
  ]);
  const s = [];
  names = [];
  D.seikan.forEach((a, k) => {
    const v = a.pts.map(([ra, dec]) => vec(ra, dec));
    for (const [i, j] of a.seg) for (const n of [i, j]) s.push(...v[n].toArray(), k);
    names.push({ ...a, k, v: v.reduce((m, q) => m.add(q), T3(0, 0, 0)).normalize(), all: v });
  });
  for (const n of D.named) names.push({ ...n, k: -1, v: vec(n.ra, n.dec) });
  const g = new THREE.BufferGeometry(),
    b = new THREE.InterleavedBuffer(new Float32Array(s), 4);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(b, 3, 0));
  g.setAttribute('k', new THREE.InterleavedBufferAttribute(b, 1, 3));
  lines = new THREE.LineSegments(
    g,
    new THREE.ShaderMaterial(
      like({
        uniforms: { ...UNI, uK: { value: -1 }, uAll: { value: 0 }, uShow: { value: 0 }, uC: { value: new THREE.Color(D.line) } },
        vertexShader: `attribute float k;uniform float uK,uAll,uShow;varying float o;${SKY}void main(){vec3 v=(uSpin*vec4(position,0.)).xyz;gl_Position=put(v);o=max(step(abs(k-uK),.5)*uShow,uAll)*step(0.,v.y);}`,
        fragmentShader: 'uniform vec3 uC;varying float o;void main(){gl_FragColor=vec4(uC*o,1.);\n#include <colorspace_fragment>\n}',
      }),
    ),
  );
  lines.visible = false;
  for (const m of [sky, lines]) {
    m.frustumCulled = false;
    m.renderOrder = -0.9; // 空（-1）のあと
    scene.add(m);
  }
  planets = D.planets.map((p) => ({ ...p, k: -1, v: T3(0, 0, 1) }));
  turn(clock.now());
}
const M1 = new THREE.Matrix4();
// 天を、その刻の向きまで回す。日が変わったら惑星を動かす
function turn({ hour, day }) {
  if (!D) return;
  const s = vec(...ecl(sunLon(day))),
    lst = Math.atan2(s.y, s.x) / RAD + 177.3 + hour * 15 * 1.0027379,
    p = D.lat * RAD;
  // 天の軸を北へ倒す（x=東、y=上、z=南）
  spin.set(0, 1, 0, 0, cos(p), 0, sin(p), 0, sin(p), 0, -cos(p), 0, 0, 0, 0, 1).multiply(M1.makeRotationZ(-lst * RAD));
  const sunV = s.clone().transformDirection(spin),
    alt = Math.asin(clamp(sunV.y, -1, 1)) / RAD,
    ph = clock.moonAge(day),
    m = vec(...ecl(sunLon(day) + ph * 360)).transformDirection(spin);
  UNI.uLamp.value = 1 - step(alt, -8, 0);
  moon.dir.copy(m);
  moon.phase = ph;
  moon.illum = (1 - cos(ph * PI * 2)) / 2;
  moon.light = moon.illum * step(Math.asin(clamp(m.y, -1, 1)) / RAD, 3, 35);
  U.uMoon.value.set(m.x, m.y, m.z, Math.max(UNI.uLamp.value, moon.illum * 0.5) * step(moon.illum, 0.01, 0.08));
  U.uMoonS.value.copy(sunV).addScaledVector(m, -sunV.dot(m)).normalize(); // 月から見た日の側
  U.uMoonF.value = cos(ph * PI * 2);
  if (planetDay !== floor(day)) {
    planetDay = floor(day);
    const a = sky.geometry.attributes.position;
    planets.forEach((q, i) => {
      q.v.copy(planet(q.el, day));
      a.setXYZ(a.count - planets.length + i, q.v.x, q.v.y, q.v.z);
    });
    a.needsUpdate = true;
  }
}
bus.on('hour', () => turn(clock.now()));
export const settle = () => turn(clock.now());
// 画面の点に近い星の名。夜で、雲が薄い時だけ
const V = T3(0, 0, 0);
export function point(px, py, cam) {
  if (!D || UNI.uLamp.value < 0.3 || U.uCloud.value > 0.7) return false;
  const at = (v) => {
    V.copy(v).transformDirection(spin);
    if (V.y < 0.035) return null;
    V.add(cam.position).project(cam);
    return V.z < 1 && Math.abs(V.x) < 1 && Math.abs(V.y) < 1 ? hypot((V.x * 0.5 + 0.5) * innerWidth - px, (0.5 - V.y * 0.5) * innerHeight - py) : null;
  };
  let best = null,
    bd = 44; // 今の版と同じ広さ
  const tsuki = U.uMoon.value.w > 0.05 && { n: '月', yomi: 'つき', note: `輝面 ${Math.round(moon.illum * 100)}%`, k: -1, v: moon.dir.clone().transformDirection(M1.copy(spin).transpose()) };
  for (const e of [tsuki, ...planets, ...names]) {
    if (!e) continue;
    for (const v of e.all ? [e.v, ...e.all] : [e.v]) {
      const d = at(v);
      if (d != null && d < bd) (bd = d), (best = e);
    }
  }
  if (!best) return false;
  who = best;
  shown = 6;
  tag ??= document.body.appendChild(Object.assign(document.createElement('div'), { id: 'hoshi' }));
  tag.replaceChildren(
    ...((en && EN[best.n]) || [best.n + (best.yomi ? `（${best.yomi}）` : ''), best.wa ? '和名　' + best.wa : '', (best.note || '').replace(/^🚫\s*/, '')])
      .filter(Boolean)
      .map((t, i) => Object.assign(document.createElement(i ? 'small' : 'b'), { textContent: t })),
  );
  lines.material.uniforms.uK.value = best.k;
  return true;
}
// ── 星座を出す ── 二十の星官の線と、星官・名のある星の名（今の版の「星座を出す」）。☰ で切り替える
let all = false,
  box = null,
  tags = [],
  turnN = 0,
  solid = () => false;
export const behind = (f) => (solid = f);
export const seiza = () => all;
export function setSeiza(v) {
  all = !!v;
  if (all && UNI.uLamp.value < 0.6) clock.setHour(21); // 昼に出したら、夜にする（今の版と同じ）
  lines.visible = all || shown > 0;
}
document.head.insertAdjacentHTML('beforeend', `<style>#seiza{position:fixed;inset:0;overflow:hidden;pointer-events:none}#seiza[hidden]{display:none}#seiza div{position:absolute;left:0;top:0;white-space:nowrap;text-align:center;font-size:14px;line-height:1.3;color:#d6e3ff;text-shadow:0 1px 4px rgba(0,0,0,.95);transition:opacity .3s}#seiza .k{color:#eef3ff;font-weight:700}#seiza small{display:block;font-size:13px;font-weight:400;color:#a9bde0}</style>`);
// 目からその向きへ、建物に当たるか
function hiddenBy(o, d) {
  const f = hypot(d.x, d.z);
  for (let t = 1; t < 150; t += 0.8 + t * 0.05) {
    const y = o.y + d.y * t;
    if (y > o.y + 45) return false;
    if (solid(o.x + d.x * t, o.z + d.z * t, y - 0.2, y + 0.2)) return true;
  }
  return f > 0.999;
}
function labels(cam) {
  const lamp = UNI.uLamp.value * (1 - U.uCloud.value) ** 2,
    on = all && lamp > 0.02;
  lines.material.uniforms.uAll.value = on ? 0.42 * lamp ** 1.4 : 0;
  if (!on) return box && (box.hidden = true);
  if (!box) {
    box = document.body.insertBefore(Object.assign(document.createElement('div'), { id: 'seiza' }), $('view').nextSibling); // ボタンや吹き出しより下
    tags = names.map((e) => {
      const el = box.appendChild(document.createElement('div')),
        t = en && EN[e.n] ? EN[e.n][0].split(' · ') : [e.n, e.wa || e.mod || ''];
      el.className = e.k >= 0 ? 'k' : '';
      el.append(t[0]);
      if (t[1]) el.append(Object.assign(document.createElement('small'), { textContent: t[1] }));
      return { e, el, hid: true, w: 0 };
    });
  }
  box.hidden = false;
  turnN = (turnN + 3) % tags.length;
  const taken = [];
  tags.forEach((g, i) => {
    V.copy(g.e.v).transformDirection(spin);
    const up = V.y > 0.035;
    if (up && (i - turnN + tags.length) % tags.length < 3) g.hid = hiddenBy(cam.position, V);
    V.add(cam.position).project(cam);
    let show = up && !g.hid && V.z < 1 && Math.abs(V.x) < 0.98 && Math.abs(V.y) < 0.94;
    if (show) {
      const x = (V.x * 0.5 + 0.5) * innerWidth + (g.e.k >= 0 ? 0 : 22),
        y = (0.5 - V.y * 0.5) * innerHeight + (g.e.k >= 0 ? 18 : 14);
      // 名が重なる時は、先の物（星官）だけ出す
      g.w ||= g.el.offsetWidth;
      if (g.at && !g.on ? taken.some((q) => Math.abs(q[0] - x) < (q[2] + g.w) / 2 + 6 && Math.abs(q[1] - y) < 40) : taken.some((q) => Math.abs(q[0] - x) < (q[2] + g.w) / 2 && Math.abs(q[1] - y) < 34)) show = false;
      else taken.push([x, y, g.w]), (g.el.style.transform = `translate(${x}px,${y}px) translate(-50%,0)`), (g.at = true);
    }
    g.on = show;
    g.el.style.opacity = show ? lamp * (g.e.k >= 0 ? 1 : 0.88) : 0;
  });
}
export function tick(dt, cam) {
  if (!D) return;
  UNI.uPx.value = $('view').width / innerWidth;
  labels(cam);
  if (shown <= 0) return;
  shown -= dt;
  const k = clamp(Math.min(shown, 1, (6 - shown) * 3), 0, 1);
  lines.visible = shown > 0 || all;
  lines.material.uniforms.uShow.value = 0.42 * k * UNI.uLamp.value;
  V.copy(who.v).transformDirection(spin).add(cam.position).project(cam);
  const on = shown > 0 && V.z < 1;
  tag.style.opacity = on ? k : 0;
  if (on) tag.style.transform = `translate(${clamp((V.x * 0.5 + 0.5) * innerWidth, 90, innerWidth - 90)}px,${clamp((0.5 - V.y * 0.5) * innerHeight, 70, innerHeight - 120)}px) translate(-50%,26px)`;
}
// いま高さ9度より上に見えている星官と星の名（story/hito.js の星の話）
export const visible = () => names.filter((e) => V.copy(e.v).transformDirection(spin).y > 0.15).map((e) => e.n);
export const info = () => ({ lamp: +UNI.uLamp.value.toFixed(2), moon: { ...moon, dir: moon.dir.toArray().map((v) => +v.toFixed(3)) }, planets: planets.map((p) => [p.n, ...V.copy(p.v).transformDirection(spin).toArray().map((v) => +v.toFixed(2))]), stars: sky?.geometry.attributes.position.count, who: who?.n, shown, all, labels: tags.filter((g) => g.on).map((g) => g.e.n), at: (n) => names.find((e) => e.n === n)?.v.clone().transformDirection(spin).toArray() });
