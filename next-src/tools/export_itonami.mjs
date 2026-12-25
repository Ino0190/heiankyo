// 町の営み：働く人・遊ぶ童・役所で書き物をする人の場所と時刻を書き出す。今の版のフォルダには何も書かない
// 使い方: node tools/export_itonami.mjs <今の版のフォルダ> <next-src/data>  → data/itonami.json.gz
// 仕組み: 今の版を動かし、暮らしの人（heianDailyLifeRuntime.people）の全員に答えさせる。双六・射場・鳥羽津の荷運び・釣り・凧は、それぞれのファイルが持つので除く
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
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
  const X = (q) => __X(q),
    H = X('HEIAN_DAILY_LIFE_HOURS'),
    WHO = X('HEIAN_DAILY_LIFE_WHO'),
    m = (v) => +(v / 10).toFixed(2),
    skip = new Set(['sugo', 'sugoW', 'archer', 'haul', 'fish', 'kite', 'kiteSee']),
    P = X('heianDailyLifeRuntime.people').filter((p) => !skip.has(p.role) && !(p.z > 70000) && (Math.abs(p.x) > 10 || Math.abs(p.z) > 10)), // 原点にいるのは、置き場所の無い空き
    roles = [...new Set(P.map((p) => p.role))];
  return {
    // 仕事ごとの { 時刻, 呼び名 }
    roles: Object.fromEntries(roles.map((k) => [k, { h: H[k] || [[7, 17]], who: WHO[k] || '' }])),
    // [仕事, x, z, 向き, y, 印（1 女・2 童・4 年寄り・8 邸や役所の使用人）, 衣, 時刻のずれ, 呼び名, 自分だけの時刻, 動き]
    // 動き：行き来 [先x, 先z, 速さ]、輪になって走る [半径, 始めの角度, 速さ]
    list: P.map((p) => [
      roles.indexOf(p.role), m(p.cx ?? p.x), m(p.cz ?? p.z), +((p.face || 0) % 6.2832).toFixed(2), m(p.y), (p.female ? 1 : 0) + (p.child ? 2 : 0) + (p.elder ? 4 : 0) + (p.servant ? 8 : 0), p.color ?? -1, +(p.shift || 0).toFixed(2),
      p.who || 0, p.hours || 0, p.R ? { r: [m(p.R), +(p.a0 || 0).toFixed(2), +(p.spd || 1).toFixed(2)] } : p.bx != null ? { w: [m(p.ax ?? p.x), m(p.az ?? p.z), m(p.bx), m(p.bz), +((p.spd || 3) / 10).toFixed(2)] } : 0, p.lifeSay || 0,
    ]),
  };
});
fs.writeFileSync(path.join(out, 'itonami.json.gz'), zlib.gzipSync(JSON.stringify(r), { level: 9 }));
console.log('人', r.list.length, '仕事', Object.keys(r.roles).length);
await b.close();
server.close();
process.exit(0);
