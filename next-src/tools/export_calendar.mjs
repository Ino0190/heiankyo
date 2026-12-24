// 今の版の暦と天気を書き出す（data/calendar.json）。年の名・干支・段（昌泰の世・当日…）・日ごとの月日と天気（降る刻・雪・雷・日照り）・日の出と日の入り
// 使い方: EXPORT_CDN=1 node tools/export_calendar.mjs <今の版のフォルダ> <出力先 data>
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
const cal = await f.evaluate(() => {
  const DOY = __X('heianDayOfYear'), P = __X('heianPlantState'), F = __X('heianFeltSeason'), seasons = ['spring', 'summer', 'autumn', 'winter'], flags = ['ume', 'sakura', 'kouyou', 'wakaba', 'karegi'];
  const C = __X('heianCalendar'), W = __X('heianWeatherOfDay'), D = __X('heianDrought'), S = __X('heianSunTimes'), last = __X('HEIAN_LAST_DAY');
  const years = __X('HEIAN_YEARS').map((y) => [y.y, y.name, y.eto]),
    phases = __X('HEIAN_PHASES').map((p) => [p.id, p.name, __X('heianDayOf')(...p.from)]);
  const kinds = [null, 'all', 'drizzle', 'shower', 'storm', 'yudachi'], ws = ['clear', 'cloudy', 'rain'], days = [];
  for (let d = 1; d <= last; d++) {
    const c = C(d), w = W(d), s = S(d) || {};
    // [年, 月, 閏, 日, 天気, 降り方, 降り始め, 止む, 雪, 雷, 日照り, 日の出, 日の入り, 年の名が昌泰四年のまま]
    const doy = DOY(d), ps = P(doy);
    // [年, 月, 閏, 日, 天気, 降り方, 降り始め, 止む, 雪, 雷, 日照り, 日の出, 日の入り, 年の名が昌泰四年のまま, 雨の続いた日, 雨あがりの日, 夕立, 体で感じる季節, 植物の印, 年の日]
    days.push([c.y, c.month, c.leap ? 1 : 0, c.dom, ws.indexOf(w.w), kinds.indexOf(w.kind), +w.h0.toFixed(2), +w.h1.toFixed(2), w.snow ? 1 : 0, w.thunder ? 1 : 0, D(d), +(s.sunrise ?? 0).toFixed(2), +(s.sunset ?? 0).toFixed(2), c.year === '昌泰四年' ? 1 : 0,
      w.wet, w.after, w.yudachi ? 1 : 0, seasons.indexOf(F(doy)), flags.reduce((m, k, i) => m | (ps[k] ? 1 << i : 0), 0), doy]);
  }
  // 年の日ごとの植物の様子（数の項目だけ。季節の木に使う）
  const plants = [];
  for (let doy = 1; doy <= 366; doy++) { const ps = P(doy); plants.push(Object.fromEntries(Object.entries(ps).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, +v.toFixed(3)]))); }
  return { start: __X('HEIAN_START_DAY'), marketSwitchDay: __X('HEIAN_CLOCK_CONFIG').marketSwitchDay, dayMinutes: __X('HEIAN_CLOCK_CONFIG').dayMinutes, years, phases, weathers: ws, kinds, seasons, plantFlags: flags, days, plants, sunKeys: Object.keys(S(54) || {}) };
});
fs.writeFileSync(path.join(out, 'calendar.json'), JSON.stringify(cal));
console.log(`書き出しました: ${cal.days.length} 日・年 ${cal.years.length}・段 ${cal.phases.length}・日の出の項目 ${cal.sunKeys}`);
await b.close();
server.close();
process.exit(0);
