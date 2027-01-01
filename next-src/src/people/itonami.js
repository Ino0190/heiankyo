import { THREE, abs, sin, cos, hypot, min, max, floor, PI, hash } from '../core/core.js';
import { gunzip, col } from '../core/core.js';
import { PERSON } from '../core/ledger.js';
import { U } from '../environment/air.js';
import * as clock from '../environment/clock.js';
import { scene } from '../presentation/scatter.js';
import { propMaterial } from '../presentation/materials.js';
import { PROP_FINISH } from '../presentation/prop-finishes.js';
import { auditedDetails } from '../presentation/cc0-textures.js';
import { bodies, childShape, courtShape, nearShape, variants, standY, ROBES, dancing } from './body.js';
import { person } from './people.js';
import { near as named } from './cast.js';
import { wallAt } from '../world/solid.js';
/* 町の営み：洗い女・井戸端・炊事・掃除・立ち話・走る童・大工・写経・役所の書き物・武芸の稽古など、約2200人。
   場所・時刻・仕事は今の版のまま（data/itonami.json.gz は tools/export_itonami.mjs）。近い人だけを、使い回しの入れ物に入れて描く
   しぐさは素材「人」の頂点シェーダーが作る（iW2＝しぐさの番号）。ここは「だれを・どこに」だけを決める。道具は同じ式で手もとに置く
   話す・ひとりごとは story/voices.js（life＝仕事の名） */
const DRAW = 65,
  NEAR = 17, // 今の版の姿で見せる距離
  CAP = 56, // 同時に描く人
  ARM = 0.35, // 近くの姿の、腕の付け根から手のひらまで
  KINDS = ['女', '庶', '官', '童', '僧', '房0', '房1', '房2', '房3']; // 房＝後宮の女官（重ねの色ごと）
// 仕事 → [しぐさの番号, 座る・しゃがむ深さ(m), 道具, 雨でも外にいる]
const JOB = {
  talk: [4, 0], play: [0, 0], wash: [1, 0.3, 'tub'], well: [3, 0, 'pail'], gaze: [0, 0], groom: [6, 0], sweep: [2, 0, 'broom'], cook: [1, 0.26, 'kama', 1], drill: [5, 0, 'spear'], drillLead: [4, 0], meal: [6, 0.42, 'bowl', 1],
  unload: [7, 0, 'sack'], commute: [0, 0], kid: [0, 0], potter: [6, 0.4, 0, 1], stack: [6, 0], saw: [6, 0], hammer: [3, 0.26, 'mallet'], carry: [7, 0, 'sack'], raft: [6, 0], paper: [1, 0], dry: [1, 0], herb: [1, 0.3], wait: [0, 0], sit: [0, 0.42],
  weave: [6, 0.42, 0, 1], sew: [6, 0.42, 0, 1], riceCarry: [7, 0, 'sack'], 'carry-timber': [7, 0, 'beam'], 'carry-sake': [7, 0, 'sack'], 'carry-leaf': [7, 0, 'sack'], sakeStir: [6, 0, 0, 1], gateClerk: [6, 0], messenger: [0, 0], chop: [3, 0, 'axe'],
  guard: [0, 0, 'yumi', 1], tatsu: [0, 0], yuku: [0, 0], court0: [0, 0, 0, 1], court1: [0, 0, 0, 1], court2: [0, 0, 0, 1], court3: [0, 0, 0, 1],
};
export const jobOf = (role) => JOB[role] || DESK;
const DESK = [6, 0.42, 'desk', 1]; // 役所の書き物・読み物・薬など、ほかの仕事はみな手もとの仕事
let D = null,
  list = [],
  cell = new Map(),
  pools = null,
  tools = null,
  shown = [],
  nextPick = 0;
// 重ねの色 [表着, 中, 裳]（今の版の layerColors）
const KASANE = [[9390701, 12750198, 14267533], [5860176, 9016172, 12691565], [7034491, 10319249, 13673101], [5401976, 7967904, 12365454]];
// 役ごとの、外にいる時刻。門の衛士は夜も立つ
const HOURS = { 僧: [4, 19], 馬部: [5, 19], 庶民: [5, 20] };
// 門と陣に立つ衛士36人、後宮の渡廊を行き来する女官8人、役所の門前の史生・馬寮の馬部・大学寮の儒者・東寺と西寺の僧など（data/shirushi.json）。町の営みの名簿の後ろに足す
function miyabito(d, { eji, nyokan, hito }) {
  const names = Object.keys(d.roles),
    all = [[0, 24]],
    add = (role, who, ...rest) => {
      if (!d.roles[role]) (d.roles[role] = { h: all, who }), names.push(role);
      d.list.push([names.indexOf(role), ...rest]);
    };
  for (const [, x, z, face] of eji) add('guard', '衛士', x, z, face, 0, 0, 13616296, 0, 0, 0, 0, 0);
  for (const [who, x, z, face, c, axis, half, v] of hito) {
    const w = half ? { w: axis === 'x' ? [x - half, z, x + half, z, v] : [x, z - half, x, z + half, v] } : 0;
    add(w ? 'yuku' : 'tatsu', who, x, z, face, 0, 0, c, 0, who, [HOURS[who] || [6, 18]], w, 0);
  }
  nyokan.forEach(([ax, az, bx, bz], i) => {
    const k = i >> 1; // 1つの廊に2人
    add('court' + k, '女房', (ax + bx) / 2, (az + bz) / 2, 0, 0, 1, KASANE[k][0], 0, 0, 0, { w: [ax, az, bx, bz, 1], half: i % 2 }, 0);
  });
}
export async function load(shirushi) {
  const d = JSON.parse(new TextDecoder().decode(await gunzip('itonami.json.gz')));
  miyabito(d, shirushi);
  const names = Object.keys(d.roles);
  const away = names.indexOf('riceCarry'); // 米を運ぶ人は、動いて運ぶ（story/hakobu.js）
  list = d.list.filter((q) => q[0] !== away).map(([r, x, z, face, y, f, c, shift, who, hours, mv, say], i) => {
    const role = names[r],
      J = JOB[role] || DESK,
      kid = !!(f & 2),
      lady = !!(f & 1),
      call = who || d.roles[role].who || (kid ? '童' : lady ? '女' : '庶民'),
      type = kid ? '童' : /^court/.test(role) ? '房' + role[5] : lady || /女/.test(call) ? '女' : call === '僧' ? '僧' : /官|儒者|舎人|兵|衛士|史生|博士|生$|師$|教官/.test(call) ? '官' : '庶',
      o = { i, role, J, x, z, y, face, kid, type, who: kid ? '童' : lady && !/女/.test(call) ? '女' : call, servant: !!(f & 8), elder: !!(f & 4), h: hours || d.roles[role].h, shift: shift * 0.8, mv, seed: hash(x, z, 3), seed2: hash(x, z, 11), c: c >= 0 ? col(c) : null, v: new THREE.Vector3() };
    o.p = {
      key: 'i' + i, who: o.who, name: { 庶民: '町の人', 施しを受ける人: '施しを受ける人', 女房: '女官' }[o.who] || o.who, life: /^(guard|court|tatsu|yuku)/.test(role) ? null : say || role, // 仕事の無い人（門の衛士・女官）は、役と場所の会話が出る
      servant: o.servant, ...(/^court/.test(role) && { called: '女官' }), tags: new Set(['any']), up: (kid ? 1.4 : 2) - J[1], pos: () => o.v, hidden: () => !o.on,
    };
    const k = floor(x / 60) + '_' + floor(z / 60);
    cell.has(k) ? cell.get(k).push(o) : cell.set(k, [o]);
    return o;
  });
  D = d;
}
// ── 入れ物 ── 種類ごとに、近くの姿（形2つまで）と遠めの姿
function build() {
  pools = {};
  for (const t of KINDS) {
    const lady = t[0] === '房' && KASANE[t[1]],
      T = t === '童' ? '庶' : lady ? '女' : t,
      own = t === '童' ? childShape : lady ? () => courtShape(lady[1], lady[2]) : null,
      nv = own ? 1 : min(2, variants(T));
    pools[t] = { near: Array.from({ length: nv }, (_, v) => bodies(own ? own() : nearShape(T, v), 14)), far: bodies(person(T).geo(), 40) };
    for (const m of [...pools[t].near, pools[t].far]) (m.frustumCulled = false), (m.count = 0);
    pools[t].far.castShadow = false;
  }
  const { timber, bucket, sack, soil, metal, pottery } = PROP_FINISH;
  const T = {
      broom: [join([new THREE.CylinderGeometry(0.014, 0.014, 1.25, 6).translate(0, 0.75, 0), 0x9a7a4a], [new THREE.CylinderGeometry(0.03, 0.12, 0.38, 9).translate(0, 0.17, 0), 0x7d6234])],
      spear: [join([new THREE.CylinderGeometry(0.016, 0.016, 2.5, 6).rotateX(PI / 2), 0x5a3a22], [new THREE.ConeGeometry(0.035, 0.26, 4).rotateX(PI / 2).translate(0, 0, 1.36), 0x8f979c])],
      mallet: [join([new THREE.CylinderGeometry(0.014, 0.014, 0.34, 6).translate(0, 0.1, 0), 0x9a7a4a], [new THREE.CylinderGeometry(0.05, 0.05, 0.17, 10).rotateX(PI / 2).translate(0, 0.29, 0), 0x6d4a2a])],
      tub: [join([new THREE.CylinderGeometry(0.3, 0.26, 0.2, 18, 1, true).translate(0, 0.1, 0), 0x8a6238, bucket], [new THREE.CircleGeometry(0.28, 18).rotateX(-PI / 2).translate(0, 0.14, 0), 0x3f6b86], [new THREE.SphereGeometry(0.14, 10, 6).scale(1.2, 0.5, 0.9).translate(0.04, 0.17, 0), 0xd8cfb8])],
      pail: [join([new THREE.CylinderGeometry(0.15, 0.125, 0.24, 14).translate(0, 0.12, 0), 0x8a6238, bucket], [new THREE.TorusGeometry(0.14, 0.008, 5, 16, PI).translate(0, 0.24, 0), 0x4a3420, metal])],
      sack: [join([new THREE.CylinderGeometry(0.17, 0.17, 0.58, 12).rotateZ(PI / 2), 0xb79a5a, sack], [new THREE.TorusGeometry(0.173, 0.012, 5, 14).rotateY(PI / 2).translate(-0.15, 0, 0), 0x6e5a34, sack], [new THREE.TorusGeometry(0.173, 0.012, 5, 14).rotateY(PI / 2).translate(0.15, 0, 0), 0x6e5a34, sack])],
      beam: [join([new THREE.BoxGeometry(0.14, 0.14, 2.6), 0xa9824c, timber])],
      desk: [join([new THREE.BoxGeometry(0.72, 0.035, 0.36).translate(0, 0.27, 0), 0x6d4526, timber], [new THREE.BoxGeometry(0.03, 0.26, 0.32).translate(-0.31, 0.13, 0), 0x5a371e, timber], [new THREE.BoxGeometry(0.03, 0.26, 0.32).translate(0.31, 0.13, 0), 0x5a371e, timber], [new THREE.BoxGeometry(0.34, 0.006, 0.24).translate(-0.05, 0.291, 0), 0xefe8d6], [new THREE.BoxGeometry(0.09, 0.02, 0.12).translate(0.24, 0.297, 0), 0x25211f])],
      yumi: [yumi()],
      // 土の竈と鍋：口に火が見える
      kama: [join([new THREE.CylinderGeometry(0.27, 0.34, 0.42, 22).scale(1, 1, 0.85).translate(0, 0.21, 0), 0x8a6f56, soil], [new THREE.CylinderGeometry(0.2, 0.2, 0.03, 20).translate(0, 0.43, 0), 0x2a2420, metal], [new THREE.SphereGeometry(0.2, 20, 8, 0, PI * 2, PI / 2, PI / 2).translate(0, 0.5, 0), 0x241f1c, metal], [new THREE.CylinderGeometry(0.215, 0.2, 0.05, 20, 1, true).translate(0, 0.51, 0), 0x3a322c, metal], [new THREE.CircleGeometry(0.18, 20).rotateX(-PI / 2).translate(0, 0.505, 0), 0xd8cfb6], [new THREE.CircleGeometry(0.11, 14, 0, PI).rotateY(PI).translate(0, 0.02, -0.283), 0x1a100c], [new THREE.CircleGeometry(0.07, 12, 0, PI).rotateY(PI).translate(0, 0.02, -0.29), 0xe07a2a])],
      bowl: [join([new THREE.SphereGeometry(0.075, 12, 6, 0, PI * 2, PI / 2, PI / 2).translate(0, 0.07, 0), 0x6e2a1c, pottery], [new THREE.CircleGeometry(0.07, 12).rotateX(-PI / 2).translate(0, 0.065, 0), 0xefe6d0])],
    };
  tools = {};
  for (const k in T) {
    const geometry = T[k][0];
    const material = geometry.hasAttribute('aM') ? propMaterial({ side: THREE.DoubleSide })
      : new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const m = new THREE.InstancedMesh(geometry, material, 24);
    m.frustumCulled = false;
    m.castShadow = true;
    m.count = 0;
    scene.add(m);
    tools[k] = m;
  }
}
// 衛士の持ち物：左手の弓、背の靫（矢筒）、腰の太刀。弓の反りは今の版の heianYumiCurve
function yumi() {
  const at = Array.from({ length: 26 }, (_, i) => {
      const s = i / 25,
        u = s < 1 / 3 ? (s - 1 / 3) * 3 : (s - 1 / 3) * 1.5,
        e = min(1, max(0, (u - 0.72) / 0.28)),
        t = e * e * (3 - 2 * e);
      return new THREE.Vector3(0.36, 0.1 + 2.05 * s, 0.06 - (2.1 * u * u - 1.1 * t * t) * 0.089);
    }),
    rod = (p, q, r, r2 = r) => {
      const v = q.clone().sub(p);
      return new THREE.CylinderGeometry(r2, r, v.length(), 7).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, v.clone().normalize())).translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
    },
    P = (x, y, z) => new THREE.Vector3(x, y, z);
  return join(
    [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(at), 40, 0.013, 7), 0x3a1c14],
    [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(at.slice(7, 11)), 6, 0.017, 7), 0x8a7250],
    [rod(at[0], at[25], 0.0035), 0xd8cfb4],
    [rod(P(-0.08, 0.72, -0.25), P(-0.17, 1.2, -0.27), 0.075, 0.095), 0x8a7250],
    ...[0, 1, 2, 3, 4].flatMap((i) => [
      [rod(P(-0.12 - i * 0.02, 1.0, -0.25 - (i % 2) * 0.03), P(-0.15 - i * 0.025, 1.44, -0.27 - (i % 2) * 0.03), 0.006), 0x9a7a4a],
      [new THREE.BoxGeometry(0.03, 0.11, 0.004).rotateY(i).translate(-0.148 - i * 0.025, 1.37, -0.268 - (i % 2) * 0.03), 0xe8e0cc],
    ]),
    [rod(P(0.27, 0.8, 0.16), P(0.31, 0.62, -0.42), 0.02), 0x1f1a17],
    [rod(P(0.265, 0.84, 0.3), P(0.27, 0.8, 0.17), 0.017), 0xc9b27a],
  );
}
export function join(...parts) {
  const v = { position: [], normal: [], color: [] };
  const finishes = auditedDetails && parts.some(([, , tag]) => tag) ? [] : null;
  for (const [g, hex, tag = 0] of parts) {
    const n = g.index ? g.toNonIndexed() : g,
      c = new THREE.Color(hex);
    for (const k of ['position', 'normal']) v[k].push(...n.attributes[k].array);
    for (let i = 0; i < n.attributes.position.count; i++) {
      v.color.push(c.r, c.g, c.b);
      if (finishes) finishes.push(tag);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const k in v) g.setAttribute(k, new THREE.Float32BufferAttribute(v[k], 3));
  if (finishes) g.setAttribute('aM', new THREE.Float32BufferAttribute(finishes, 1));
  return g;
}
const works = (o, h, rain) => (!rain || o.J[3]) && o.h.some(([a, b]) => h >= a + o.shift && h < b + o.shift);
let speaker = () => null; // 話している相手（story/talk.js）
export const partner = (f) => (speaker = f);

// ── 土蜘蛛から逃げる ── 話を断った人（story/machi.js）と、こわがりな人は、近づかれると走って離れる。離れてしばらくすると、来た道を歩いて持ち場へ戻る
// 今の版（heianSpiderFleeTarget）は全員が32m手前から退くが、それでは話しかけられないので、こわがりは4割にした。うまく話せた人は、その日は逃げない
const FEAR = { near: 11, told: 24, home: 34, sec: 9, run: 3.4, back: 1.25, rest: 2.5 },
  TURN = [0, 0.52, -0.52, 1.02, -1.02, 1.55, -1.55],
  calm = new Set();
export const soothe = (key) => calm.add(key);
export const scare = (key) => {
  const o = byKey(key || '');
  if (o) calm.delete(key), (o.told = U.uT.value + FEAR.sec);
};
const timid = (o) => o.seed2 < 0.4 && !/官|儒者|史生|馬部|兵|衛士|舎人|僧/.test(o.who);
const clear = (x, z, a, d) => {
  for (let r = 0.5; r <= d; r += 0.5) if (wallAt(x + sin(a) * r, z + cos(a) * r)) return false;
  return true;
};
// 持ち場からのずれ o.f＝{ x, z いまの所, a 走る向き, way 曲がった所, next 向きを決め直す時, still 休む時, go 1＝走る -1＝戻る 0＝立ちすくむ }
function flee(o, eye, T, dt, home) {
  const f = o.f,
    x = f ? f.x : home[0],
    z = f ? f.z : home[1],
    d = hypot(x - eye.x, z - eye.z),
    told = o.told > T && o.told - T <= FEAR.sec,
    afraid = U.uKumo.value > 0.5 && eye.walk && !calm.has(o.p.key) && abs(eye.y != null ? eye.y - o.y : 0) < 8 && (told ? d < FEAR.told : timid(o) && d < (f?.go > 0 ? FEAR.near + 4 : FEAR.near));
  if (!f && !afraid) return null;
  const q = f || (o.f = { x, z, a: 0, way: [], next: 0, still: 0, go: 0 });
  if (afraid) {
    q.still = T + FEAR.rest;
    if (T >= q.next || T < q.next - 1) {
      q.next = T + 0.32;
      const out = Math.atan2(x - eye.x, z - eye.z) + (((o.i * 37) % 9) - 4) * 0.035,
        t = TURN.find((t) => hypot(x + sin(out + t) * 2 - home[0], z + cos(out + t) * 2 - home[1]) < FEAR.home && clear(x, z, out + t, 2.4));
      if (t == null) q.go = 0;
      else {
        if (q.go <= 0 || abs(out + t - q.a) > 0.2) q.way.push([x, z]);
        q.a = out + t;
        q.go = 1;
      }
    }
    if (q.go > 0) {
      const s = FEAR.run * (o.kid ? 0.9 : 1) * dt;
      if (clear(x, z, q.a, 0.5)) (q.x += sin(q.a) * s), (q.z += cos(q.a) * s);
      else q.next = 0;
    }
    return q.go > 0 ? [q.x, q.z, q.a, 2.6] : [q.x, q.z, Math.atan2(eye.x - q.x, eye.z - q.z), 0]; // 行き止まりでは、こちらを向いて立ちすくむ
  }
  if (T < q.still && q.still - T <= FEAR.rest) return [x, z, Math.atan2(eye.x - x, eye.z - z), 0]; // ひと息ついて、ふり返る
  q.go = -1;
  const to = q.way.length > 1 ? q.way[q.way.length - 1] : home,
    l = hypot(to[0] - x, to[1] - z),
    s = FEAR.back * dt;
  if (l <= max(s, 0.12)) {
    if (q.way.length > 1) q.way.pop();
    else o.f = null;
    return [x, z, home[3], 0];
  }
  const a = Math.atan2(to[0] - x, to[1] - z);
  q.x += sin(a) * s;
  q.z += cos(a) * s;
  return [q.x, q.z, a, 1.1];
}
let before = 0;

// ── いる所 ── 行き来する人・輪になって走る童は、時刻から決まる
function where(o, T) {
  let { x, z, y, face } = o,
    v = 0;
  if (o.mv?.w) {
    const [ax, az, bx, bz, s] = o.mv.w,
      L = hypot(bx - ax, bz - az) || 1,
      u = ((T * s) / L + (o.mv.half ?? o.seed * 2)) % 2,
      k = u < 1 ? u : 2 - u;
    x = ax + (bx - ax) * k;
    z = az + (bz - az) * k;
    face = Math.atan2(bx - ax, bz - az) + (u < 1 ? 0 : PI);
    v = s * 2.2;
    y = standY(x, z);
  } else if (o.mv?.r && o.mv.r[0] > 0.1) {
    const [R, a0, s] = o.mv.r,
      a = a0 + T * s * 0.62;
    x += sin(a) * R;
    z += cos(a) * R;
    face = a + PI / 2;
    v = 1.9;
    y = standY(x, z);
  } else if (o.role === 'play') face = T * 0.5;
  else if (o.role === 'talk' || o.role === 'wait' || o.role === 'sit' || o.role === 'gaze') face += sin(T * 0.45 + o.seed * 20) * 0.12;
  return [x, z, y, face, v];
}
const M = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  UP = new THREE.Vector3(0, 1, 0),
  S = new THREE.Vector3(),
  P = new THREE.Vector3(),
  E = new THREE.Euler(0, 0, 0, 'YXZ');
function choose(eye) {
  const h = clock.now().hour,
    rain = clock.on('rain') === true || clock.on('snow') === true,
    near = [],
    a = floor(eye.x / 60),
    b = floor(eye.z / 60);
  for (let i = -2; i <= 2; i++)
    for (let j = -2; j <= 2; j++)
      for (const o of cell.get(a + i + '_' + (b + j)) || []) {
        const d = hypot(o.x - eye.x, o.z - eye.z);
        if (d < DRAW && works(o, h, rain) && !named.some((q) => hypot(q.now.x - o.x, q.now.z - o.z) < 0.8)) near.push([d, o]); // 名のある人が同じ所に立つ間は、ゆずる
      }
  near.sort((p, q) => p[0] - q[0]);
  for (const o of shown) o.on = false;
  const was = shown;
  shown = near.slice(0, CAP).map(([d, o]) => ((o.d = d), (o.on = true), (o.y = standY(o.x, o.z)), o)); // 高さは新しい土台の床に合わせる（役所の中は、今の版より床が低い）
  for (const o of was) if (!o.on) o.f = null; // 描かなくなった人は、持ち場へ戻す
}
export function tick(now, eye) {
  if (!D) return;
  const on = !eye.room && !eye.fly && (eye.up || 0) < 6;
  if (!on) {
    if (shown.length) {
      for (const o of shown) o.on = false;
      shown = [];
      for (const t of KINDS) for (const m of [...pools[t].near, pools[t].far]) m.count = 0;
      for (const k in tools) tools[k].count = 0;
    }
    return;
  }
  if (now > nextPick) (nextPick = now + 300), choose(eye);
  if (!shown.length && !pools) return;
  if (!pools) build();
  const T = U.uT.value,
    who = speaker(),
    dt = min(0.1, max(0, (now - before) / 1000));
  before = now;
  for (const t of KINDS) for (const m of [...pools[t].near, pools[t].far]) m.count = 0;
  for (const k in tools) tools[k].count = 0;
  for (const o of shown) {
    let [x, z, y, face, v] = where(o, T);
    const post = [x, z, y, face],
      ran = who === o.p ? null : flee(o, eye, T, dt, post);
    if (ran) ([x, z, face, v] = ran), (y = standY(x, z));
    else if (o.f) (x = o.f.x), (z = o.f.z), (y = standY(x, z)); // 走ったあとで話しかけられた人
    const off = !!ran || !!o.f;
    if (who === o.p) (face = Math.atan2(eye.x - x, eye.z - z)), (v = 0);
    o.v.set(x, y, z);
    const pool = pools[o.type],
      close = hypot(x - eye.x, z - eye.z) < NEAR;
    let m = close ? pool.near[floor(o.seed * 97) % pool.near.length] : pool.far;
    if (m.count >= m.instanceMatrix.count) m = pool.far;
    if (m.count >= m.instanceMatrix.count) continue;
    const i = m.count++,
      sink = off ? 0 : o.J[1],
      size = (o.kid ? 0.72 : 0.94) + o.seed * 0.1,
      g = m.geometry.attributes;
    m.setMatrixAt(i, M.compose(P.set(x, y - sink, z), Q.setFromAxisAngle(UP, face), S.setScalar(size)));
    g.iW.setXYZW(i, v, 1, o.seed, 1);
    const c = robeOf(o);
    g.iC.setXYZW(i, c.r, c.g, c.b, off ? 3.2 : 3); // 3.2＝自分で逃げている人（materials.js の、こちらをよける動きを重ねない）
    g.iW2.setX(i, who === o.p || off ? 0 : o.J[0]);
    if (off) {
      if (close && /^(tub|desk|pail|bowl)$/.test(o.J[2])) hold(o, post[0], post[2], post[1], post[3], T); // 置いて逃げた道具は、その場に残る
    } else if (close && o.J[2] && who !== o.p && (o.J[2] === 'tub' || o.J[2] === 'desk' || !dancing(o.seed, x, z))) hold(o, x, y, z, face, T);
  }
  for (const t of KINDS)
    for (const m of [...pools[t].near, pools[t].far]) {
      m.visible = m.count > 0;
      if (!m.visible) continue;
      m.instanceMatrix.needsUpdate = true;
      for (const k of ['iW', 'iC', 'iW2']) m.geometry.attributes[k].needsUpdate = true;
    }
  for (const k in tools) (tools[k].visible = tools[k].count > 0), (tools[k].instanceMatrix.needsUpdate = true);
}
// 槌や斧を振る右の手のひら [前へ, 高さ, 柄の傾き]。腕を a だけ上げてから、体ごと b だけ前へ折った先（腕の先より少し手前）
export function palm(w) {
  const q = (w * 0.62) % 1,
    e = (t) => t * t * (3 - 2 * t),
    a = q < 0.6 ? 0.7 + 1.6 * e(q / 0.6) : 2.3 - 1.6 * e(min(1, (q - 0.6) / 0.16)),
    b = 0.3 - 0.09 * a,
    ay = 0.97 - 0.6 - ARM * cos(a),
    az = ARM * sin(a);
  return [ay * sin(b) + az * cos(b), 0.6 + ay * cos(b) - az * sin(b), PI / 2 - a + b];
}
// 道具。体と同じ式（materials.js の w）で、手もとに置く
function hold(o, x, y, z, face, T) {
  const m = tools[o.J[2]];
  if (m.count >= m.instanceMatrix.count) return;
  const w = T * (0.85 + 0.3 * ((o.seed * 3.7) % 1)) + o.seed * 60;
  let f = 0.5, // 前へ
    r = 0, // 右へ
    up = 0,
    rx = 0,
    ry = 0,
    rz = 0;
  if (o.J[2] === 'broom') {
    const a = 0.38 * sin(w * 2.4);
    (f = 0.52 * cos(a)), (r = 0.52 * sin(a)), (rx = -0.42), (rz = 0.1);
  } else if (o.J[2] === 'spear') {
    const a = max(0, sin(w * 1.7)) ** 2;
    (f = 0.75 + 0.28 * a), (r = -0.12), (up = 0.95), (rx = -0.06);
  } else if (o.J[2] === 'yumi') f = 0;
  else if (o.J[2] === 'mallet') {
    const k = 0.94 + o.seed * 0.1;
    [f, up, rx] = palm(w);
    (f *= k), (r = -0.3 * k), (up = up * k - o.J[1]);
  } else if (o.J[2] === 'sack' || o.J[2] === 'beam') (f = o.J[2] === 'beam' ? 0.1 : -0.02), (r = -0.2), (up = 1.33), (ry = o.J[2] === 'beam' ? 0 : 0.25);
  else if (o.J[2] === 'desk') f = 0.56;
  else if (o.J[2] === 'bowl') (f = 0.36), (up = 0.36);
  else if (o.J[2] === 'pail') (f = 0.42), (r = 0.18), (up = 0);
  else if (o.J[2] === 'kama') f = 0.66;
  else f = 0.62;
  P.set(x + sin(face) * f + cos(face) * r, y + up, z + cos(face) * f - sin(face) * r);
  E.set(rx, face + ry, rz);
  m.setMatrixAt(m.count++, M.compose(P, Q.setFromEuler(E), S.setScalar(1)));
}
export const folk = (r) => shown.filter((o) => o.on && hypot(o.v.x - U.uEye.value.x, o.v.z - U.uEye.value.z) < r).map((o) => o.p);
export const robeOf = (o) => o.c || col(ROBES[{ 童: '庶', 房: '女' }[o.type[0]] || o.type][floor(o.seed * 50) % 5]); // 衣の色
export const all = () => list; // 家をまとめるのに使う（story/machi.js）
export const byKey = (k) => (/^i\d+$/.test(k) ? list[+k.slice(1)] : null);
export const info = () => ({ all: list.length, shown: shown.length, jobs: shown.reduce((m, o) => ((m[o.role] = (m[o.role] || 0) + 1), m), {}) });
export const find = (role) => list.filter((o) => o.role === role).map((o) => [o.x, o.z, o.face, o.h]);

// 遠目の一覧（toome.js）
export function* far(h, eye) {
  const rain = clock.on('rain') === true || clock.on('snow') === true;
  for (const list of cell.values()) {
    if (abs(list[0].x - eye.x) > 960 || abs(list[0].z - eye.z) > 960) continue;
    for (const o of list) if (works(o, h, rain)) yield { x: o.x, z: o.z, yaw: o.face, look: { 童: '庶', 房: '女' }[o.type[0]] || o.type, tint: robeOf(o), s: (o.kid ? 0.72 : 0.94) + o.seed * 0.1, sink: o.J[1] };
  }
}
