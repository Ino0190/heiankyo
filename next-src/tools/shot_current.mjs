// 今の版を、新しい土台の場面（tools/scenes_*.json の eye・hour）と同じ目の位置で撮る。前後の比べ用
// 使い方: SCENES=scenes_props.json node tools/shot_current.mjs <今の版のフォルダ> <出力先>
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
const here = path.dirname(new URL(import.meta.url).pathname),
  views = JSON.parse(fs.readFileSync(path.join(here, process.env.SCENES || 'scenes.json'), 'utf8')),
  V = { 楼上: { x: 0, z: 691, y: 1.6, up: 1.55, yaw: Math.PI, pitch: -0.03, fov: 58 }, 大路: { up: 1.6, yaw: Math.PI, pitch: 0.03, fov: 58 } };
for (const s of views) {
  const v = { ...(V[s.view] || {}), ...(s.eye || {}) };
  const url = await f.evaluate(([v, hour]) => {
    const cam = __X('camera'), R = __X('renderer'), S = __X('scene'), T = __X('THREE');
    try { if (hour != null) window.__heianSetClock?.(hour); } catch (e) {}
    // 地面の高さは今の版の歩く床（heianWalkGroundYAt。1単位＝0.1m）
    const gy = v.y != null ? v.y * 10 : __X('heianWalkGroundYAt')(v.x * 10, v.z * 10);
    cam.position.set(v.x * 10, gy + (v.up || 1.6) * 10, v.z * 10);
    cam.rotation.set(v.pitch || 0, v.yaw || 0, 0, 'YXZ');
    cam.fov = v.fov || 58;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    window.__noR = false;
    for (let i = 0; i < 3; i++) R.render(S, cam);
    window.__noR = true;
    return R.domElement.toDataURL('image/jpeg', 0.85);
  }, [v, s.hour]);
  fs.writeFileSync(path.join(out, s.name + '.jpg'), Buffer.from(url.split(',')[1], 'base64'));
  console.log('撮りました', s.name);
}
await b.close();
server.close();
process.exit(0);
