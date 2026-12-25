// 今の版の「居候の部屋」を、中の小道具と人ごと書き出す。今の版のフォルダには何も書かない
// 使い方: node tools/export_yado.mjs <今の版のフォルダ> <next-src/data>  → data/yado/<部屋>.bin.gz（形）・<部屋>.jpg（窓の外の絵）・yado.json
// 仕組み: 今の版を動かし、部屋を組む関数（heianInteriorBuildRoom）をそのまま呼ぶ
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
const [root, out] = process.argv.slice(2).map((p) => path.resolve(p));
fs.mkdirSync(out, { recursive: true });
const T = { '.html': 'text/html;charset=utf-8', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.css': 'text/css' };
const server = http.createServer((q, r) => {
  if (q.method === 'PUT') {
    const f = path.join(out, path.basename(decodeURIComponent(q.url))),
      s = fs.createWriteStream(f, { flags: f.endsWith('.bin') ? 'a' : 'w' });
    q.pipe(s);
    return s.on('finish', () => r.end('ok'));
  }
  let p = path.join(root, path.normalize(decodeURIComponent(q.url.split('?')[0])));
  if (p.endsWith(path.sep)) p += 'index.html';
  if (!p.startsWith(root) || !fs.existsSync(p)) {
    r.writeHead(404);
    return r.end();
  }
  if (p.endsWith(path.join('CadKit', 'index.html'))) {
    // 中の変数に触れるように、描画の入口に1行だけ足して渡す（ファイルは変えない）
    // 公開用（詰めた形）と手元の元の形（function animate(){ のあと改行・requestAnimationFrame は次の行）の両方に合わせる
    const html = fs.readFileSync(p, 'utf8'),
      key = ['function animate(){requestAnimationFrame(animate);', 'function animate(){\n requestAnimationFrame(animate);', 'function animate(){\n  requestAnimationFrame(animate);'].find((k) => html.includes(k));
    if (!key) throw new Error('animate() の書き方が変わっています。export.mjs の key を今の書き方に合わせてください');
    r.writeHead(200, { 'content-type': T['.html'] });
    return r.end(
      html.replace(
        key,
        () =>
          'window.__X=c=>eval(c);{const rr=renderer.render.bind(renderer);renderer.render=(s,c)=>{if(!window.__noR)rr(s,c)}}function animate(){if(window.__hold)return;requestAnimationFrame(animate);',
      ),
    );
  }
  r.writeHead(200, { 'content-type': T[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(r);
});
await new Promise((r) => server.listen(+process.env.EXPORT_PORT || 0, r));
const base = `http://localhost:${server.address().port}`,
  exe =
    process.env.CHROME ||
    [
      '/usr/bin/google-chrome',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
    ].find((f) => fs.existsSync(f));
// EXPORT_PROFILE に Chrome の保存先を渡すと、生成した建物を2回目から使い回せる（番地が変わると使えないので EXPORT_PORT も同じにする）
const b = await chromium.launchPersistentContext(process.env.EXPORT_PROFILE || '', {
  viewport: { width: 1280, height: 720 },
  executablePath: exe,
  args: [
    '--mute-audio',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--disable-gpu-watchdog',
    `--js-flags=--max-old-space-size=${process.env.EXPORT_HEAP || 4096} --expose-gc`, // 焼き込みが合わない（今の版の形を直した）ときはページで生成し直すので EXPORT_HEAP=16000 などにする
  ],
});
const ctx = b,
  p = await ctx.newPage();
p.setDefaultTimeout(0);
p.on('pageerror', (e) => console.log('今の版のエラー', String(e).slice(0, 300)));
if (process.env.EXPORT_LOG) p.on('console', (m) => /HEIAN_|CADKIT_/.test(m.text()) && console.log('  ', m.text().slice(0, 160)));
p.on('crash', () => {
  console.log('メモリ不足で落ちました。ほかのアプリを閉じて、もう一度動かしてください');
  process.exit(1);
}); // 幅が狭いと今の版がスマホ用の処理に入り、終わらない
// 公開版は three.js などを同梱しているので外へは読みに行かない。手元の元の版は配布元から読むので、EXPORT_CDN=1 のときだけ通す
if (!process.env.EXPORT_CDN)
  await ctx.route(
    (u) => u.hostname !== 'localhost' && /^http/.test(u.protocol),
    (r) => r.abort(),
  );
await ctx.addInitScript(() => {
  // 建物を作り直した時、自動操作のブラウザだと今の版の検査が起動を止めるので、ふつうのブラウザとして開く（export.mjs と同じ）
  Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
  localStorage.setItem('heian-quality', 'high');
  window.__noR = true;
});
console.log('今の版を起動しています（1〜3分）');
await p.goto(base + '/heiankyo/index.html?robot=tin');
for (let i = 0; await p.evaluate(() => document.getElementById('walkButton')?.disabled ?? true); i++) {
  await p.waitForTimeout(3000);
  if (i % 10 === 9) console.log('  待っています', await p.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 160)));
}
const f = p.frames().find((f) => /CadKit/.test(f.url()));
await p.evaluate(() => document.getElementById('walkButton').click());
for (let i = 0; i < 30; i++) {
  await p.waitForTimeout(2000);
  const left = await f.evaluate(() => {
    __X('heianEdgeJobs').length = 0;
    return __X('heianLaterJobs.length');
  });
  if (!left && i > 5) break;
} // 後から置かれる小物や塀を待つ
await f.evaluate(() => {
  window.__hold = true;
});
await p.waitForTimeout(3000);
const r = await f.evaluate(() => {
  const T = __X('THREE'),
    X = (s) => __X(s),
    r3 = (v) => Math.round(v * 1000) / 1000,
    m = (v) => r3(v * 0.1),
    out = {};
  for (const [id, key] of [['rajo', 'yado_rajo'], ['ichi', 'yado_ichi'], ['tei', 'yado_tei']]) {
    // 羅城門の楼上は、今の版では門の建物そのものの中にある。ここでは、同じ部屋を1つの部屋として組む形（窓の外は絵）を使う
    const D = { ...X('HEIAN_INTERIORS')[key], inWorld: undefined },
      b = X('heianInteriorBuildRoom')(D),
      parts = new Map(),
      photos = [],
      maps = [];
    b.group.updateMatrixWorld(true);
    b.group.traverse((o) => {
      if (!o.isMesh || !o.visible || o.name === '接地影') return;
      if ([].concat(o.material)[0].opacity === 0) return;
      if (b.photos.includes(o)) {
        const p = o.geometry.parameters;
        return photos.push({ w: m(p.width), h: m(p.height), at: [m(o.position.x), m(o.position.y), m(o.position.z)], uv: /窓/.test(o.name) ? (id === 'rajo' ? [0.3, 0.46, 0.3, 0.17] : [0.38, 0.34, 0.3, 0.2]) : null });
      }
      // 庭の松のように、1つの形を何本も置いてある物は、1本ずつに開く
      const mt = [].concat(o.material)[0],
        e = mt.emissive && mt.emissive.getHex() ? [mt.emissive.r, mt.emissive.g, mt.emissive.b].map(r3) : null,
        t = mt.map && mt.map.image;
      let mi = -1;
      if (t) {
        mi = maps.length;
        maps.push({ src: t.toDataURL('image/webp', 0.9), wrap: [mt.map.wrapS === T.RepeatWrapping, mt.map.wrapT === T.RepeatWrapping], repeat: mt.map.repeat.toArray() });
      }
      const k = JSON.stringify({ map: mi, tr: !!mt.transparent, cut: mt.alphaTest || 0, o: mt.transparent ? r3(mt.opacity) : 1, e, light: /差し込む光/.test(o.name) });
      if (!parts.has(k)) parts.set(k, Object.assign([], { uv: [] }));
      const a = parts.get(k),
        g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry,
        P = g.attributes.position,
        N = g.attributes.normal,
        NM = new T.Matrix3().getNormalMatrix(o.matrixWorld),
        v = new T.Vector3(),
        n = new T.Vector3();
      for (let q = 0; q < (o.isInstancedMesh ? o.count : 1); q++) {
        const W = o.matrixWorld.clone(),
          c = mt.color.clone();
        if (o.isInstancedMesh) {
          const I = new T.Matrix4(),
            k = new T.Color();
          o.getMatrixAt(q, I);
          W.multiply(I);
          if (o.instanceColor) o.getColorAt(q, k), c.multiply(k);
        }
        NM.getNormalMatrix(W);
        for (let i = 0; i < P.count; i++) {
          v.fromBufferAttribute(P, i).applyMatrix4(W);
          n.fromBufferAttribute(N, i).applyMatrix3(NM).normalize();
          a.push(m(v.x), m(v.y), m(v.z), r3(n.x), r3(n.y), r3(n.z), r3(c.r), r3(c.g), r3(c.b));
          if (t) a.uv.push(r3(g.attributes.uv.getX(i)), r3(g.attributes.uv.getY(i)));
        }
      }
    });
    const data = [],
      list = [];
    for (const [k, a] of parts) {
      list.push({ ...JSON.parse(k), at: data.length / 9, n: a.length / 9 });
      for (const v of a) data.push(v);
    }
    // 絵を貼る形の、絵の位置（uv）は後ろにまとめる
    [...parts.values()].forEach((a, i) => {
      if (!a.uv.length) return;
      list[i].uv = data.length;
      for (const v of a.uv) data.push(v);
    });
    const box = (q) => [m(q.minX), m(q.maxX), m(q.minZ), m(q.maxZ)],
      fire = (D.clutter || []).filter((c) => /hibachi|kamado|todai/.test(c[0])).map((c) => [m(c[1]), m(c[2])]);
    out[id] = { data, maps, size: [m(D.W), m(D.D), m(D.H)], parts: list, photos, floors: b.floors.map((q) => [...box(q), m(q.top)]), blocks: [...b.blocks.map(box), ...(D.posts || []).map(([x, z]) => box({ minX: x - 5, maxX: x + 5, minZ: z - 5, maxZ: z + 5 }))], spawn: D.spawn.map(m), look: D.look.map(m), pitch: D.pitch, box: D.box.map(m), slots: X('HEIAN_YADO_DECO_SLOTS')[id].map((q) => q.map(m)), fire };
  }
  // 飾れる品の形
  const deco = {};
  for (const kind of X('HEIAN_YADO_DECO_KINDS')) {
    const g = X('heianYadoDecoMesh')(kind),
      a = [];
    g.scale.setScalar(1.8);
    g.updateMatrixWorld(true);
    g.traverse((o) => {
      if (!o.isMesh) return;
      const q = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry,
        NM = new T.Matrix3().getNormalMatrix(o.matrixWorld),
        c = o.material.color;
      for (let i = 0; i < q.attributes.position.count; i++) {
        const v = new T.Vector3().fromBufferAttribute(q.attributes.position, i).applyMatrix4(o.matrixWorld),
          n = new T.Vector3().fromBufferAttribute(q.attributes.normal, i).applyMatrix3(NM).normalize();
        a.push(m(v.x), m(v.y), m(v.z), r3(n.x), r3(n.y), r3(n.z), r3(c.r), r3(c.g), r3(c.b));
      }
    });
    deco[kind] = a;
  }
  // 凧を揚げている若君と、見上げている人。邸の門の近くを、今の版の決め方のまま選ばせる
  const dl = X('createHeianDailyLifeRuntime')(),
    kites = X('heianKites').map((K) => {
      const p = dl.people[K.i],
        near = dl.people.filter((q) => q.lifeSay === 'kiteSee' && Math.hypot(q.x - K.x, q.z - K.z) < 120);
      const one = (q) => ({ x: m(q.x), z: m(q.z), face: r3(q.face ?? q.yaw ?? q.ry ?? 0), child: !!q.child, female: !!q.female, who: q.who, robe: new T.Color(q.color ?? 0x8a7a5a).getHex() });
      return { gate: [m(K.x), m(K.z)], ph: r3(K.ph), waka: one(p), see: near.map(one), keys: Object.keys(p).join() };
    }),
    kg = X('heianKiteGeometry')(),
    kite = [];
  for (let i = 0; i < kg.attributes.position.count; i++) {
    const a = kg.attributes;
    kite.push(m(a.position.getX(i)), m(a.position.getY(i)), m(a.position.getZ(i)), r3(a.normal.getX(i)), r3(a.normal.getY(i)), r3(a.normal.getZ(i)), r3(a.color.getX(i)), r3(a.color.getY(i)), r3(a.color.getZ(i)));
  }
  return { kites, kite, rooms: out, deco, kashi: m(X('HEIAN_KASHI').z), canal: m(X('HEIAN_CITY_CANAL_X')), gate: m(X('HEIAN_RAJOMON_Z')) };
});
const zlib = await import('node:zlib'),
  dir = path.join(out, 'yado'),
  pack = (a) => zlib.gzipSync(Buffer.from(Float32Array.from(a).buffer), { level: 9 });
fs.mkdirSync(dir, { recursive: true });
const bg = fs.readFileSync(path.join(root, 'heiankyo/terrain/heian-yado-bg.js'), 'utf8'),
  meta = { rooms: {}, deco: {}, kashi: r.kashi, canal: r.canal, gate: r.gate };
for (const id in r.rooms) {
  const { data, maps, ...q } = r.rooms[id];
  fs.writeFileSync(path.join(dir, id + '.bin.gz'), pack(data));
  fs.writeFileSync(path.join(dir, id + '.jpg'), Buffer.from(new RegExp(`"${id}":"data:image/jpeg;base64,([^"]+)"`).exec(bg)[1], 'base64'));
  q.maps = maps.map((t, i) => {
    const f = `${id}_${i}.webp`;
    fs.writeFileSync(path.join(dir, f), Buffer.from(t.src.split(',')[1], 'base64'));
    return { f, wrap: t.wrap, repeat: t.repeat };
  });
  meta.rooms[id] = q;
  console.log(id, '三角形', data.length / 27, '部品', q.parts.length, '絵', JSON.stringify(q.photos), '当たり', q.blocks.length, '床', JSON.stringify(q.floors));
}
fs.writeFileSync(path.join(out, 'kite.json'), JSON.stringify({ shape: r.kite, kites: r.kites.map(({ keys, ...k }) => k) }));
console.log('凧', JSON.stringify(r.kites));
const all = [];
for (const k in r.deco) {
  meta.deco[k] = [all.length / 9, r.deco[k].length / 9];
  for (const v of r.deco[k]) all.push(v);
}
fs.writeFileSync(path.join(dir, 'deco.bin.gz'), pack(all));
fs.writeFileSync(path.join(dir, 'yado.json'), JSON.stringify(meta));
console.log(JSON.stringify(meta).slice(0, 900));
await b.close();
server.close();
process.exit(0);
