// 生き物：鳥・鶏・雀・猫・犬の形と居場所を書き出す。今の版のフォルダには何も書かない
// 使い方: node tools/export_ikimono.mjs <今の版のフォルダ> <next-src/data>  → data/ikimono.json.gz
// 仕組み: 今の版を動かし、町の生き物（buildHeianFauna）の形と、鶏の囲い・猫と犬の居場所を読む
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
    T = X('THREE'),
    m = (v) => +(v / 10).toFixed(2),
    q3 = (v) => +v.toFixed(3);
  let root = null;
  X('scene').traverse((o) => o.name === '鳥・雀（地面）' && (root = o.parent));
  root.updateWorldMatrix(true, true);
  const by = (n) => root.children.find((o) => o.name === n),
    // 形：三角形の頂点を並べた物 { p:[x,y,z…]（m）, c:[r,g,b…] }
    flat = (g, M, tint) => {
      g = g.index ? g.toNonIndexed() : g.clone();
      if (M) g.applyMatrix4(M);
      const P = g.attributes.position.array,
        C = g.attributes.color?.array;
      return { p: Array.from(P, (v) => q3(v / 10)), c: Array.from({ length: P.length / 3 }, (_, k) => (C ? [C[k * 3], C[k * 3 + 1], C[k * 3 + 2]] : tint).map(q3)).flat() };
    },
    geo = (n) => flat(by(n).geometry),
    spots = (n, k) => {
      const o = by(n),
        M = new T.Matrix4(),
        P = new T.Vector3(),
        Q = new T.Quaternion(),
        S = new T.Vector3(),
        E = new T.Euler();
      return Array.from({ length: k ?? o.count }, (_, i) => {
        o.getMatrixAt(i, M);
        M.premultiply(o.matrixWorld).decompose(P, Q, S);
        E.setFromQuaternion(Q, 'YXZ');
        return [m(P.x), m(P.y), m(P.z), +E.y.toFixed(2)];
      });
    },
    // 部品を組んだ猫と犬：動かない所を1つに、脚は1本ずつ
    whole = (g) => {
      const inv = new T.Matrix4().copy(g.matrixWorld).invert(),
        join = (l) => l.reduce((a, o) => {
          const q = flat(o.geometry, new T.Matrix4().multiplyMatrices(inv, o.matrixWorld), o.material.color.toArray());
          a.p.push(...q.p);
          a.c.push(...q.c);
          return a;
        }, { p: [], c: [] }),
        all = (o) => {
          const l = [];
          o.traverse((q) => q.isMesh && l.push(q));
          return l;
        };
      return { body: join(g.children.filter((o) => o.isMesh)), legs: g.children.filter((o) => !o.isMesh).map((o) => ({ at: o.position.toArray().map(m), ...join(all(o)) })) };
    },
    groups = root.children.filter((o) => o.isGroup && /猫|犬/.test(o.name)),
    pens = X('heianSettlementRuntime.lifePens');
  return {
    geo: Object.fromEntries(['kite', 'crow', 'swallow'].flatMap((s) => [[s, geo('鳥・' + s + '（飛ぶ）')], [s + 'W', geo('鳥・' + s + 'の翼（左）')]]).concat([['karasu', geo('鳥・烏（止まる）')], ['sagi', geo('鳥・鷺（池）')], ['suzume', geo('鳥・雀（地面）')], ['cock', geo('鶏・雄（赤笹）')], ['hen', geo('鶏・雌（褐）')], ['white', geo('鶏・雌（白）')], ['cat', geo('猫（庶民街）')], ['dog', geo('犬（庶民街・歩く）')], ['leg', geo('犬の脚（庶民街）')], ['lie', geo('犬（庶民街・寝る）')]])),
    karasu: spots('鳥・烏（止まる）'),
    sagi: spots('鳥・鷺（池）'),
    // 鶏の囲い：[雀のいる所 x, z, 雀の数, [種類, x, z, 向き, ずれ]…]
    pens: pens.map((p) => [m(p.fx), m(p.fz), p.sparrowN, ...p.members.map((q) => [q.kind, m(q.x), m(q.z), +q.ry.toFixed(2), +q.ph.toFixed(2)])]),
    // 庶民の家の猫と犬：[種類, しぐさ, x, z, 向き, ずれ, 毛の色, 歩く長さの半分]
    town: X('heianSettlementRuntime.lifeAnimals').map((a) => [a.kind, a.mode, m(a.x), m(a.z), +(a.rot || 0).toFixed(2), +a.ph.toFixed(2), a.coat, m(a.half || 0)]),
    // 名のある猫・街かどの犬と猫の親子
    solo: groups.map((g) => ({ name: g.name, x: m(g.position.x), z: m(g.position.z), yaw: +g.rotation.y.toFixed(2), s: g.scale.x, ...whole(g) })),
    quirks: X('heianQuirkSpots').filter((q) => q.kind === 'dogs3' || q.kind === 'cats').map((q) => [q.kind, m(q.x), m(q.z)]),
  };
});
fs.writeFileSync(path.join(out, 'ikimono.json.gz'), zlib.gzipSync(JSON.stringify(r), { level: 9 }));
console.log(Object.entries(r).map(([k, v]) => k + ' ' + (v.length ?? Object.keys(v).length)).join('　'), '街の子', r.solo.map((q) => q.name + (q.legs.length || '')).join('・'));
await b.close();
server.close();
process.exit(0);
