// 今の版の「荷舟」（堀川・西堀川の渡し）を書き出す。今の版のフォルダには何も書かない
// 使い方: node tools/export_fune.mjs <今の版のフォルダ> <next-src/data>  → data/fune.json・tsu.bin・tsu.json（鳥羽津の港と南の村の船着場）・matoba.json（遠的）
// 仕組み: 今の版を動かし、舟の形・船着場・岸に上がる所・橋の場所・水の高さを、今の版の関数に答えさせる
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
  const X = (s) => __X(s),
    m = (v) => Math.round(v * 10) / 100,
    r3 = (v) => Math.round(v * 1000) / 1000,
    half = X('HEIAN_CITY_CANAL_OPENING_WIDTH') / 2,
    B = X('heianBoatBuild')();
  const lines = B.lines.map((L) => ({
    name: L.name,
    x: m(L.x),
    bridges: X('heianWaterCrossings')(L.x, half).map((c) => [m(c[0]), m(c[1])]).sort((a, b) => a[0] - b[0]),
    stops: L.stops
      .filter((s) => !/鳥羽|村/.test(s.name))
      .map((s) => {
        const p = X('heianBoatAt')(L.R, s.s),
          b = X('heianBoatBank')(p.x, p.z, p.dx, p.dz),
          pit = X('heianLandingPit')(L.id, s.name);
        return { name: s.name, z: m(p.z), lat: m(s.lat), bank: b && [m(b.x), m(b.z)], pit: pit && [pit.xi, pit.xo, pit.z0, pit.z1, pit.xw].map(m) };
      }),
  }));
  const g = X('heianWasenHull')(),
    a = g.attributes,
    hull = [];
  for (let i = 0; i < a.position.count; i++) hull.push(m(a.position.getX(i)), m(a.position.getY(i)), m(a.position.getZ(i)), r3(a.normal.getX(i)), r3(a.normal.getY(i)), r3(a.normal.getZ(i)), r3(a.color.getX(i)), r3(a.color.getY(i)), r3(a.color.getZ(i)));
  return { half: m(half), water: m(X('HEIAN_CITY_CANAL_WATER_OFFSET')), bed: m(X('HEIAN_CITY_CANAL_BED_OFFSET')), z: X('HEIAN_CITY_CANAL_Z').map(m), under: String(X('heianBoatUnderBridge')), lines, hull };
});
// ── 九条より南：堀川から鴨川へ出て、鳥羽津まで。20mごとの場所と水の高さ [x, z, 水の高さ]
r.south = await f.evaluate(() => {
  const X = (s) => __X(s), m = (v) => Math.round(v * 10) / 100, L = X('heianBoatBuild')().lines.find((q) => q.id === 'hori'), at = X('heianBoatAt'), Y = X('heianBoatWaterY'), path = [];
  for (let q = 0; q <= L.R.len + 199; q += 200) { const p = at(L.R, Math.min(q, L.R.len)); if (p.z > 45250) path.push([m(p.x), m(p.z), m(Y(p.x, p.z))]); }
  return { path, stops: L.stops.filter((s) => /鳥羽|村/.test(s.name)).map((s) => { const p = at(L.R, s.s), b = X('heianBoatBank')(p.x, p.z, p.dx, p.dz); return { name: s.name, x: m(p.x), z: m(p.z), lat: m(s.lat), bank: b && [m(b.x), m(b.z)] }; }) };
});
// 港と村の船着場の形。色ごとの三角形を1つにまとめる（1点＝場所3・向き3・色3 の float32）。水面だけは別にする
const tsu = await f.evaluate(async () => {
  const T = __X('THREE'), S = __X('scene'), out = [], water = [], wall = [], names = {}, V = new T.Vector3(), N = new T.Matrix3(), C = new T.Color(), I = new T.Matrix4(), W = new T.Matrix4();
  S.updateMatrixWorld(true);
  const put = (o) => {
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, mats = [].concat(o.material), k = o.isInstancedMesh ? o.count : 1;
    names[o.name] = (names[o.name] || 0) + k;
    for (let j = 0; j < k; j++) {
      W.copy(o.matrixWorld);
      if (o.isInstancedMesh) o.getMatrixAt(j, I), W.multiply(I);
      N.getNormalMatrix(W);
      const bb = [1e9, 1e9, -1e9, -1e9];
      for (let i = 0; i < p.count; i++) {
        V.fromBufferAttribute(p, i).applyMatrix4(W);
        bb[0] = Math.min(bb[0], V.x); bb[1] = Math.min(bb[1], V.z); bb[2] = Math.max(bb[2], V.x); bb[3] = Math.max(bb[3], V.z);
        const at = [V.x / 10, V.y / 10, V.z / 10];
        V.fromBufferAttribute(n, i).applyMatrix3(N).normalize();
        const gr = g.groups.find((q) => i >= q.start && i < q.start + q.count), M = mats[gr?.materialIndex || 0] || mats[0];
        M.color ? C.copy(M.color) : C.setRGB(1, 1, 1);
        if (c && M.vertexColors) C.multiply(new T.Color(c.getX(i), c.getY(i), c.getZ(i)));
        if (o.isInstancedMesh && o.instanceColor) { const q = new T.Color(); o.getColorAt(j, q); C.multiply(q); }
        out.push(...at, V.x, V.y, V.z, C.r, C.g, C.b);
      }
      const w = bb.map((v) => +(v / 10).toFixed(2));
      if (/壁$|荷台$|水甕|薪|桟橋の板|橋・床板|岸の石積み|川舟|牛小屋の牛|荷車の牛/.test(o.name)) wall.push([o.name, ...w]);
      if (/水面/.test(o.name)) water.push([...w, o.matrixWorld.elements[13] / 10]);
    }
  };
  S.traverse((g) => {
    if (g.name === '鳥羽津の港（推定）' || /^船着場（堀川・南/.test(g.name)) g.traverse((o) => { if (o.isMesh && !/水面/.test(o.name)) put(o); else if (o.isMesh) { const b = new T.Box3().setFromObject(o); water.push([b.min.x, b.min.z, b.max.x, b.max.z, b.min.y].map((v) => v / 10)); } });
  });
  const f32 = new Float32Array(out);
  await fetch('/tsu.bin', { method: 'PUT', body: f32 });
  // 遠的：板・的の絵・土の山
  const mato = [], seen = {};
  S.traverse((o) => { if (o.isMesh && /射場/.test(o.name)) { seen[o.name] = (seen[o.name] || 0) + 1; if (/遠的/.test(o.name)) { const b = new T.Box3().setFromObject(o); mato.push([o.name, ...[b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map((v) => +(v / 10).toFixed(2)), o.material.color?.getHex()]); } } });
  const face = []; S.traverse((o) => { if (o.isMesh && /的の絵/.test(o.name) && o.material.map?.image?.toDataURL && !face.length) face.push(o.material.map.image.toDataURL('image/png')); });
  return { n: out.length / 9, names, wall, water, mato, seen, face: face[0] || null };
});
if (tsu.face) fs.writeFileSync(path.join(out, 'mato.png'), Buffer.from(tsu.face.split(',')[1], 'base64'));
fs.writeFileSync(path.join(out, 'tsu.json'), JSON.stringify({ wall: tsu.wall, water: tsu.water }));
fs.writeFileSync(path.join(out, 'matoba.json'), JSON.stringify(tsu.mato));
console.log('港の点', tsu.n, tsu.names, tsu.seen, 'water', tsu.water, '絵', !!tsu.face);
const { under, ...d } = r;
fs.writeFileSync(path.join(out, 'fune.json'), JSON.stringify(d));
console.log(under.slice(0, 500));
console.log(JSON.stringify({ ...d, hull: d.hull.length / 27 }));
await b.close();
server.close();
process.exit(0);
