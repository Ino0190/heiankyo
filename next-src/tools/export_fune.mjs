// 今の版の「荷舟」（堀川・西堀川の渡し）を書き出す。今の版のフォルダには何も書かない
// 使い方: node tools/export_fune.mjs <今の版のフォルダ> <next-src/data>  → data/fune.json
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
const { under, ...d } = r;
fs.writeFileSync(path.join(out, 'fune.json'), JSON.stringify(d));
console.log(under.slice(0, 500));
console.log(JSON.stringify({ ...d, hull: d.hull.length / 27 }));
await b.close();
server.close();
process.exit(0);
