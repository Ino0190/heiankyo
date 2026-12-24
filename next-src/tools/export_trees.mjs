// 今の版の木（植栽・並木・庭木・藪・松林）の「形」と「葉の絵」を書き出す。置き場所は export.mjs の green が書き出す。今の版のフォルダには何も書かない
// 使い方: node tools/export_trees.mjs <今の版のフォルダ> <出力先 data/trees> [--explore]
// 仕組み: 今の版をブラウザで動かし、組み上がった場面から、建物・塀・道・川・木の「形」と「置き場所」を名前つきで取り出す
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
const [root, out] = process.argv.slice(2).map((p) => path.resolve(p));
// 出力先は消さない（data/trees を作り直すときは手で空にする）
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
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`,
  exe =
    process.env.CHROME ||
    [
      '/usr/bin/google-chrome',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
    ].find((f) => fs.existsSync(f));
const b = await chromium.launch({
  executablePath: exe,
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--disable-gpu-watchdog',
    `--js-flags=--max-old-space-size=${process.env.EXPORT_HEAP || 4096} --expose-gc`, // 焼き込みが合わない（今の版の形を直した）ときはページで生成し直すので EXPORT_HEAP=16000 などにする
  ],
});
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }),
  p = await ctx.newPage();
p.setDefaultTimeout(0);
p.on('pageerror', (e) => console.log('今の版のエラー', String(e).slice(0, 300)));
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
const explore = process.argv.includes('--explore');
if (!explore) {
  // 草・藪・生垣・小物は書き出さない。桜・梅・松・広葉樹・杉・柳の「幹と枝」と「葉の板」だけ（柳も今の版の形のほうが良い。井内さん 2026-12-23）
  const r = await f.evaluate(async () => {
    const S = __X('scene'),
      T = __X('THREE'),
      TAKE = /(桜|梅|橘|松|広葉樹|屋敷林|庭木|大木|槐|楓|杉|林|鎮守|茂み|柳|街路樹)/,
      SKIP = /草|藪|生垣|社|祠|牛|小道具|ごみ|塵|小石|大岩|葦/,
      geos = new Map(),
      same = new Map(),
      maps = new Map(),
      lists = [];
    S.updateMatrixWorld(true);
    S.traverse((m) => {
      if (!m.isInstancedMesh || !m.count || !m.geometry?.attributes?.position) return;
      let P = '';
      for (let q = m; q; q = q.parent) P = (q.name || '') + '/' + P;
      if (!/植栽|並木|街路樹|庭木|松林|茂み|林|境内/.test(P) || !TAKE.test(m.name) || SKIP.test(m.name)) return;
      const mt = [].concat(m.material)[0],
        g = m.geometry;
      if (!geos.has(g.uuid)) {
        // 今の版は屋敷ごとに同じ形を別々に持っている。中身が同じ形は1つにまとめる
        const n = g.index ? g.toNonIndexed() : g,
          A = (k) => (n.attributes[k] ? Array.from(n.attributes[k].array, (v) => +v.toFixed(4)) : null),
          p = A('position').map((v) => +(v / 10).toFixed(4)),
          key = p.length + ':' + p.filter((_, i) => i % 5 === 0).join(',') + ':' + !!n.attributes.leafSeed;
        let o = same.get(key);
        if (!o) same.set(key, (o = { id: same.size, p, n: A('normal'), uv: A('uv'), c: A('color'), seed: A('leafSeed') })); // seed＝葉の板ごとの数（季節で葉の量を変える。今の版の leafSeed）
        geos.set(g.uuid, o);
      }
      let mapId = null;
      if (mt.map?.image) {
        if (!maps.has(mt.map.uuid)) {
          const im = mt.map.image,
            cv = document.createElement('canvas');
          cv.width = im.width;
          cv.height = im.height;
          cv.getContext('2d').drawImage(im, 0, 0);
          maps.set(mt.map.uuid, { id: maps.size, png: cv.toDataURL('image/png'), rep: mt.map.repeat.toArray(), off: mt.map.offset.toArray() });
        }
        mapId = maps.get(mt.map.uuid).id;
      }
      const M = new T.Matrix4(),
        W = new T.Matrix4(),
        p = new T.Vector3(),
        q = new T.Quaternion(),
        sc = new T.Vector3(),
        e = new T.Euler(),
        inst = [],
        cols = [];
      for (let i = 0; i < m.count; i++) {
        m.getMatrixAt(i, M);
        W.multiplyMatrices(m.matrixWorld, M).decompose(p, q, sc);
        e.setFromQuaternion(q, 'YXZ');
        inst.push(+(p.x / 10).toFixed(2), +(p.y / 10).toFixed(2), +(p.z / 10).toFixed(2), +e.y.toFixed(3), +sc.x.toFixed(3), +sc.y.toFixed(3), +sc.z.toFixed(3));
        if (m.instanceColor) cols.push(...Array.from(m.instanceColor.array.slice(i * 3, i * 3 + 3)).map((v) => +v.toFixed(3)));
      }
      // plant＝季節の種類（今の版の heianPlant。季節の走査の前でも素材に書いてある）
      lists.push({ name: m.name, plant: mt.userData.heianPlantDone || mt.userData.heianPlant || null, geo: geos.get(g.uuid).id, map: mapId, color: mt.color.getHex(), alphaTest: mt.alphaTest || 0, vc: !!mt.vertexColors, inst, cols: cols.length ? cols : null });
    });
    return { geos: [...same.values()], maps: [...maps.values()], lists };
  });
  fs.mkdirSync(out, { recursive: true });
  for (const mp of r.maps) fs.writeFileSync(path.join(out, 'leaf' + mp.id + '.png'), Buffer.from(mp.png.split(',')[1], 'base64'));
  r.maps = r.maps.map(({ png, ...o }) => o);
  const zlib = await import('node:zlib');
  fs.writeFileSync(path.join(out, 'trees.json.gz'), zlib.gzipSync(JSON.stringify(r)));
  const n = r.lists.reduce((s, l) => s + l.inst.length / 7, 0);
  console.log(`書き出しました: 形 ${r.geos.length}・葉の絵 ${r.maps.length}・並び ${r.lists.length}（${n} 本ぶん）`);
  await b.close();
  server.close();
  process.exit(0);
}
const inv = await f.evaluate(() => {
  const S = __X('scene'),
    GREEN = /植栽|並木|庭木|藪|茂み|松林|柳|桜|松|梅|橘|楓|杉|林|鎮守/,
    meshes = [],
    geos = new Map();
  S.traverse((m) => {
    if (!m.isInstancedMesh || !m.geometry?.attributes?.position) return;
    let P = '';
    for (let q = m; q; q = q.parent) P = (q.name || '') + '/' + P;
    if (!GREEN.test(P) || /草の敷き/.test(P)) return;
    const mt = [].concat(m.material)[0],
      g = m.geometry;
    if (!geos.has(g.uuid)) geos.set(g.uuid, { verts: g.attributes.position.count, tri: (g.index ? g.index.count : g.attributes.position.count) / 3, attrs: Object.keys(g.attributes) });
    meshes.push({
      name: m.name,
      path: P.slice(0, 80),
      geo: g.uuid,
      count: m.count,
      mat: mt.type + ' #' + mt.color?.getHexString() + (mt.map ? ' map' + mt.map.image?.width + 'x' + mt.map.image?.height : '') + (mt.alphaTest ? ' at' + mt.alphaTest : '') + (mt.transparent ? ' tr' : '') + (mt.vertexColors ? ' vc' : '') + (m.instanceColor ? ' ic' : '') + (mt.onBeforeCompile && mt.onBeforeCompile.toString().length > 30 ? ' shader' : '') + ' ' + JSON.stringify(mt.userData || {}).slice(0, 60),
    });
  });
  return { meshes, geos: [...geos.entries()] };
});
const byName = {};
for (const m of inv.meshes) {
  const k = m.name.replace(/[0-9０-９]+$/, '');
  (byName[k] ??= { n: 0, inst: 0, geos: new Set(), mats: new Set() }).n++;
  byName[k].inst += m.count;
  byName[k].geos.add(m.geo);
  byName[k].mats.add(m.mat);
}
const G = Object.fromEntries(inv.geos);
for (const [k, v] of Object.entries(byName).sort((a, b) => b[1].inst - a[1].inst))
  console.log(v.inst, k, '| 形', v.geos.size, '三角形', [...v.geos].map((g) => G[g].tri).join('/'), '|', [...v.mats].join(' ; ').slice(0, 220));
await b.close();
server.close();
process.exit(0);
