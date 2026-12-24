// 今の版の群衆の人の形を、姿の種類ごとに1人ずつ組み上げて書き出す（今の版は部品ごとの InstancedMesh を毎コマ動かしている）。今の版のフォルダには何も書かない
// 使い方: node tools/export_people_shapes.mjs <今の版のフォルダ> <出力先 data/models>
// 仕組み: 今の版をブラウザで動かし、組み上がった場面から、建物・塀・道・川・木の「形」と「置き場所」を名前つきで取り出す
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
const [root, out] = process.argv.slice(2).map((p) => path.resolve(p));
fs.mkdirSync(out, { recursive: true });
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
const r = await f.evaluate(() => {
  const S = __X('scene'),
    T = __X('THREE'),
    root = S.getObjectByName('平安京群衆'),
    parts = [];
  root.updateMatrixWorld(true);
  root.traverse((m) => {
    if (m.isInstancedMesh && !m.isLineSegments && !m.isLine && m.geometry?.attributes?.position && m.material && ![].concat(m.material)[0].isLineBasicMaterial && !/足元影/.test(m.name)) parts.push(m);
  });
  const body = parts.find((m) => m.name === '群衆・衣'),
    A = new T.Matrix4(),
    B = new T.Matrix4(),
    p = new T.Vector3(),
    q = new T.Quaternion(),
    s = new T.Vector3(),
    on = (m, i) => (m.getMatrixAt(i, A), A.decompose(p, q, s), s.x * s.y * s.z > 1e-6);
  // 姿の種類＝どの部品が見えているか。多い順に8種類まで
  const sig = {},
    n = body.count;
  for (let i = 0; i < n; i++) {
    if (!on(body, i)) continue;
    const k = parts.filter((m) => /大袖|女性髪|市女笠|頭上装具|横縞|もじゃ|烏帽子|束帯|襴|平緒|文様|水玉|蓑/.test(m.name) && on(m, i)).map((m) => m.name.replace('群衆・', '')).join('+');
    (sig[k] ??= []).push(i);
  }
  const kinds = Object.entries(sig).sort((a, b) => b[1].length - a[1].length).slice(0, 8);
  // 素材番号（新しい土台の materials.js の 人 と同じ）: 脚 20/21・腕と大袖 40/41 は歩くと振れる（x>0 が 20・41）。衣・襴 30 と腕・大袖は1人ずつの色で染めるので白にしておく
  const LEG = /脚|足$/,
    ARM = /腕|大袖/,
    ROBE = /・衣$|襴/;
  const out = kinds.map(([k, ids]) => {
    const i = ids[0],
      a = [];
    body.getMatrixAt(i, B);
    const inv = B.clone().invert(),
      sc = new T.Matrix4().makeScale(0.1, 0.1, 0.1);
    for (const m of parts) {
      if (!on(m, i)) continue;
      m.getMatrixAt(i, A);
      const M = sc.clone().multiply(inv).multiply(A),
        NM = new T.Matrix3().getNormalMatrix(M),
        g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry,
        P = g.attributes.position,
        N = g.attributes.normal,
        mt = [].concat(m.material)[0],
        c = mt.color.clone();
      if (m.instanceColor) c.multiply(new T.Color().fromArray(m.instanceColor.array, i * 3));
      const v = new T.Vector3(),
        nn = new T.Vector3(),
        cx = new T.Box3().setFromBufferAttribute(P).applyMatrix4(M).getCenter(new T.Vector3()).x,
        id = LEG.test(m.name) ? (cx > 0 ? 20 : 21) : ARM.test(m.name) ? (cx > 0 ? 41 : 40) : ROBE.test(m.name) ? 30 : 0;
      if (id === 30 || id >= 40) c.setRGB(1, 1, 1);
      for (let j = 0; j < P.count; j++) {
        v.fromBufferAttribute(P, j).applyMatrix4(M);
        nn.fromBufferAttribute(N, j).applyMatrix3(NM).normalize();
        a.push(v.x, v.y, v.z, nn.x, nn.y, nn.z, c.r, c.g, c.b, 0, 0, id);
      }
    }
    // 1人ずつの色の元：この人の衣の色（染めない時の見本。life.js の色の表とは別）
    const robe = body.instanceColor ? Array.from(body.instanceColor.array.slice(i * 3, i * 3 + 3)) : [1, 1, 1];
    return { kind: k, count: ids.length, robe, a };
  });
  return out;
});
const zlib = await import('node:zlib');
for (const [j, k] of r.entries()) {
  fs.writeFileSync(path.join(out, 'person' + j + '.bin.gz'), zlib.gzipSync(Buffer.from(Float32Array.from(k.a).buffer)));
  console.log('person' + j, k.count + '人', k.kind, '三角形', k.a.length / 36);
fs.writeFileSync(path.join(out, 'people.json'), JSON.stringify(r.map(({ a, ...o }, j) => ({ file: 'person' + j, ...o }))));
}
await b.close();
server.close();
process.exit(0);
