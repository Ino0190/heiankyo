import { THREE, col } from '../core/core.js';
import { nearShape, childShape, kindOf } from '../people/body.js';
import * as itonami from '../people/itonami.js';
import * as cast from '../people/cast.js';
/* 会話の相手の顔：その人が町で着ている姿と衣の色を、胸から上だけ小さな絵にして、会話の窓に出す（今の版の heianDialogPortrait）
   絵は姿と色の組ごとに一度だけ描いて、取っておく。絵の具（renderer）は main.js から受け取る */
const SIZE = 160,
  made = new Map();
let R = null,
  studio = null;
export const load = (renderer) => (R = renderer);
// だれの、どの姿で、何色か。人でない相手（店の札など）は null
function look(p) {
  const o = itonami.byKey(p.key || '');
  if (o) return { type: o.type === '童' ? '庶' : o.type, kid: o.kid, robe: itonami.robeOf(o), n: 0 };
  const c = p.id && cast.person(p.id);
  if (c) return { type: c.look, kid: c.size < 0.88, robe: c.tint, n: 0 };
  if (p.data?.robe != null || p.hid) {
    const d = p.data || {};
    return { type: d.female ? '女' : kindOf(p.who), kid: !!d.child, robe: col(d.robe ?? 0x6b6a45), n: Math.floor(Math.abs(p.x || 0)) };
  }
  const w = /^w([官庶女])/.exec(p.key || '');
  if (w) return { type: w[1], kid: p.who === '童', robe: p.body?.tint && new THREE.Color(...p.body.tint.slice(0, 3)), n: 0 };
  const a = p.m?.geometry?.attributes?.iC; // 持ち場の人（post.js）
  if (a) return { type: kindOf(p.who || p.name), kid: /童/.test(p.who || p.name || ''), robe: new THREE.Color(a.getX(0), a.getY(0), a.getZ(0)), n: 0 };
  return null;
}
function draw(q) {
  if (!studio) {
    const s = new THREE.Scene(),
      sun = new THREE.DirectionalLight(0xfff3dc, 2.2);
    s.add(new THREE.HemisphereLight(0xfff5e8, 0x6a5a48, 2.2));
    sun.position.set(0.8, 2, 3);
    s.add(sun);
    studio = { s, cam: new THREE.PerspectiveCamera(26, 1, 0.1, 40), rt: new THREE.WebGLRenderTarget(SIZE, SIZE, { samples: 4 }), mat: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }) };
    studio.rt.texture.colorSpace = THREE.SRGBColorSpace;
  }
  const src = q.kid ? childShape() : nearShape(q.type, q.n),
    a = src.attributes,
    g = new THREE.BufferGeometry(),
    pos = [],
    nor = [],
    rgb = [],
    n = src.index ? src.index.count : a.position.count,
    at = (i) => (src.index ? src.index.getX(i) : i);
  // 衣（aM 30・39〜41）に色を掛ける。透ける垂れ衣（31）は、顔が隠れるので描かない（素材「人」の色の付け方と同じ番号）
  for (let i = 0; i < n; i += 3) {
    const m = a.aM ? a.aM.getX(at(i)) : 0;
    if (m > 30.5 && m < 31.5) continue;
    const c = (m > 29.5 && m < 30.5) || (m > 39 && m < 41.5) ? q.robe : { r: 1, g: 1, b: 1 };
    for (let j = i; j < i + 3; j++) {
      const v = at(j);
      pos.push(a.position.getX(v), a.position.getY(v), a.position.getZ(v));
      nor.push(a.normal.getX(v), a.normal.getY(v), a.normal.getZ(v));
      rgb.push(a.color.getX(v) * c.r, a.color.getY(v) * c.g, a.color.getZ(v) * c.b);
    }
  }
  for (const [k, l] of [['position', pos], ['normal', nor], ['color', rgb]]) g.setAttribute(k, new THREE.Float32BufferAttribute(l, 3));
  const mesh = new THREE.Mesh(g, studio.mat),
    { s, cam, rt } = studio;
  mesh.rotation.y = -0.32; // 少しだけ横を向く
  s.add(mesh);
  cam.position.set(0, 1.4, 2.35);
  cam.lookAt(0, 1.3, 0);
  cam.updateMatrixWorld();
  const old = R.getRenderTarget(),
    back = R.getClearColor(new THREE.Color()),
    alpha = R.getClearAlpha(),
    shadow = R.shadowMap.autoUpdate,
    buf = new Uint8Array(SIZE * SIZE * 4);
  R.shadowMap.autoUpdate = false;
  R.setRenderTarget(rt);
  R.setClearColor(0, 0);
  R.clear();
  R.render(s, cam);
  R.readRenderTargetPixels(rt, 0, 0, SIZE, SIZE, buf);
  R.setRenderTarget(old);
  R.setClearColor(back, alpha);
  R.shadowMap.autoUpdate = shadow;
  s.remove(mesh);
  g.dispose();
  const cv = document.createElement('canvas');
  cv.width = cv.height = SIZE;
  const x = cv.getContext('2d'),
    img = x.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) img.data.set(buf.subarray((SIZE - 1 - y) * SIZE * 4, (SIZE - y) * SIZE * 4), y * SIZE * 4);
  x.putImageData(img, 0, 0);
  return cv.toDataURL('image/png');
}
export function of(p) {
  if (!R || !p) return null;
  const q = look(p);
  if (!q?.robe) return null;
  const key = [q.type, q.kid ? 1 : 0, q.n % 7, q.robe.getHexString()].join();
  if (!made.has(key)) made.set(key, draw(q));
  return made.get(key);
}
export const info = () => made.size;
