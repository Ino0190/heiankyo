// 今の版の都を、配置と形のまま書き出す（3分ほど）。今の版のフォルダには何も書かない
// 使い方: node tools/export.mjs <今の版のフォルダ（heiankyo と CadKit がある所）> <exp>
// 注意: 今の版の建物の形（CadKit/index.html）を直したときは、写しの heiankyo/terrain/heian-baked-manifest.js を外してから動かす。
//       焼いた建物は一覧の鍵だけで確かめるので、一覧があると、ページを直しても古い焼き込みがそのまま使われる
//       写しの heiankyo/index.html の HEIAN_BUILD も "__local__" にする（公開番号があると、焼いた建物が無いときに起動を止める）
//       作り直しに5分より長くかかる機械では、写しの heiankyo/index.html の見張り（loadStartedAt>=3e5 と 9e5）も延ばす（途中で読み直してしまう）
// 一部だけ書き出し直すときは ONLY=kizoku（散策を始めずに読むので、メモリが少なくて済む。<exp> のほかのファイルは消さない）
// 仕組み: 今の版をブラウザで動かし、組み上がった場面から、建物・塀・道・川・木の「形」と「置き場所」を名前つきで取り出す
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
const [root, out] = process.argv.slice(2).map((p) => path.resolve(p));
const ONLY = process.env.ONLY || '';
if (!ONLY) fs.rmSync(out, { recursive: true, force: true });
else for (const e of ['bin', 'json']) fs.rmSync(path.join(out, `${ONLY}.${e}`), { force: true });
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
if (process.env.EXPORT_LOG) p.on('console', (m) => /HEIAN_|CADKIT_/.test(m.text()) && console.log('  ', m.text().slice(0, 200)));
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
  // 焼いた建物を使わずに作り直すと、今の版の自動試験用の検査（navigator.webdriver のときだけ）が起動を止めるので、ふつうのブラウザとして開く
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
if (!ONLY) await p.evaluate(() => document.getElementById('walkButton').click());
for (let i = 0; i < (ONLY ? 0 : 30); i++) {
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
console.log('書き出しています');
const res = await f.evaluate(async (ONLY) => {
  const S = __X('scene'),
    T = __X('THREE');
  {
    const kill = [];
    S.traverse((o) => {
      const p = o.name || '';
      if (o.isLine || o.isLineSegments || /^(平安京群衆|平安京・暮らしの営み|朝堂院の蹴鞠と後宮女官)$|^平安京Mob/.test(p)) kill.push(o);
    });
    // 残す物と形を共有していることがある（牛舎の牛と、動く牛車の牛）。共有している形は空にしない
    const gone = new Set(),
      keep = new Set();
    for (const o of kill) o.traverse((q) => gone.add(q));
    S.traverse((q) => q.geometry && !gone.has(q) && keep.add(q.geometry));
    for (const o of kill) {
      o.traverse((q) => {
        if (q.geometry && !keep.has(q.geometry)) {
          for (const k in q.geometry.attributes) q.geometry.attributes[k].array = new Float32Array(0);
          if (q.geometry.index) q.geometry.index.array = new Uint32Array(0);
        }
      });
      o.removeFromParent();
    }
    window.gc && gc();
    await new Promise((r) => setTimeout(r, 3000));
    window.gc && gc();
  }
  // 今の版は、遠くの邸と木を粗くつぶした形に替え、柱を隠している。書き出す時はカメラが遠いので、近い時の本物の形に戻す（戻さずにいて、寝殿造りの屋根がつぶれていた。井内さん 2026-12-26）
  for (const q of __X('heianVegChunks')) {
    q.mesh.geometry = q.full;
    q.mesh.visible = true;
  }
  S.updateMatrixWorld(true);
  const put = (n, parts) => fetch('/' + encodeURIComponent(n), { method: 'PUT', body: new Blob(parts) }).then((r) => r.text());
  const s = __X('heianTerrainSampler');
  if (!ONLY) await put('terrain.bin', [Float32Array.from(s.ys)]);
  const meta = { cols: s.cols, rows: s.rows, step: s.stepMm, halfX: s.halfX, halfZ: s.halfZ };
  const arr = (a, n) => {
    if (!a) return null;
    if (a.array.length === a.count * n && !a.normalized && !a.isInterleavedBufferAttribute && n === a.itemSize)
      return a.array instanceof Float32Array ? a.array : Float32Array.from(a.array);
    const o = new Float32Array(a.count * n);
    for (let i = 0; i < a.count; i++) {
      o[i * n] = a.getX(i);
      if (n > 1) o[i * n + 1] = a.getY(i);
      if (n > 2) o[i * n + 2] = a.getZ(i);
    }
    return o;
  };
  const SEL = [
    ['shisetsu', /主要施設/, /ベイク影|（敷地）|写実影受け/],
    ['jutaku', /平安京住宅/, /住宅遠景proxy|煙|住宅敷地/],
    ['kizoku', /貴族邸/, /煙/],
    ['bojo', /坊城|側溝|運河|大宮川|街区・街路|直線路|水田|街道|巨椋|現況河川|鳥羽|淀/, /写実影受け/],
    ['green', /植栽|並木|庭木|草の敷き|藪|茂み|松林/, /$^/],
  ];
  const files = {};
  for (const x of SEL) files[x[0]] = { head: [], bufs: [], off: 0, pend: 0, geo: new Map() };
  const all = [];
  S.traverse((m) => {
    if (m.geometry && m.isMesh) all.push(m);
  });
  let cnt = {};
  for (const m of all) {
    const path = [];
    for (let q = m; q && q !== S; q = q.parent) path.unshift(q.name || q.type);
    const P = path.join('/');
    if (!/周辺地形レイヤー/.test(P)) continue;
    let sel = null;
    const green = /植栽|並木|庭木|草の敷き|藪|茂み|松林/.test(P);
    for (const x of SEL) {
      if (green && x[0] !== 'green') continue;
      if (x[1].test(P) && !x[2].test(P)) {
        sel = x[0];
        break;
      }
    }
    if (!sel || (ONLY && sel !== ONLY)) continue;
    if (sel === 'green' && !m.isInstancedMesh && !/草の敷き/.test(m.name)) sel = 'bojo';
    const F = files[sel],
      g = m.geometry;
    if (sel === 'green') {
      const gp = g.attributes.position;
      if (!gp) continue;
      const nt = (g.index ? g.index.count : gp.count) / 3;
      if (!m.isInstancedMesh) {
        if (/草の敷き/.test(m.name)) {
          const o = new Float32Array(Math.ceil(nt / 2) * 2);
          for (let t = 0, j = 0; t < nt; t += 2) {
            let x = 0,
              z = 0;
            for (let e = 0; e < 3; e++) {
              const i = g.index ? g.index.getX(t * 3 + e) : t * 3 + e;
              x += gp.getX(i);
              z += gp.getZ(i);
            }
            o[j++] = x / 3;
            o[j++] = z / 3;
          }
          F.head.push({ k: 'carpet', name: m.name, pts: [F.off, o.length], mw: [...m.matrixWorld.elements] });
          F.bufs.push(o);
          F.off += o.byteLength;
          F.pend += o.byteLength;
        } else F.head.push({ k: 'solid', name: m.name, tri: nt });
      } else {
        if (!g.boundingBox) g.computeBoundingBox();
        const im = m.instanceMatrix.array.slice(0, m.count * 16);
        F.head.push({
          k: 't',
          name: m.name,
          path: P.slice(0, 160),
          tri: nt,
          bb: [...g.boundingBox.min.toArray(), ...g.boundingBox.max.toArray()],
          col: [].concat(m.material)[0].color?.getHex?.(),
          count: m.count,
          im: [F.off, im.length],
          mw: [...m.matrixWorld.elements],
          lod: m.userData?.vegLod ?? null,
          uk: Object.keys(m.userData || {}).slice(0, 6),
        });
        F.bufs.push(im);
        F.off += im.byteLength;
        F.pend += im.byteLength;
      }
      if (F.pend > 1e7) {
        await put(sel + '.bin', F.bufs);
        F.bufs = [];
        F.pend = 0;
      }
      continue;
    }
    const add = (a) => {
      if (!a) return null;
      const o = [F.off, a.length];
      F.bufs.push(a);
      F.off += a.byteLength;
      F.pend += a.byteLength;
      return o;
    };
    let gi = F.geo.get(g.uuid);
    if (gi === undefined) {
      gi = F.geo.size;
      F.geo.set(g.uuid, gi);
      const gp = g.attributes.position;
      if (!gp) continue;
      F.head.push({
        k: 'g',
        id: gi,
        p: add(arr(gp, 3)),
        n: add(arr(g.attributes.normal, 3)),
        c: add(g.attributes.color ? arr(g.attributes.color, 3) : null),
        i: add(g.index ? Uint32Array.from(g.index.array) : null),
        groups: g.groups?.length || 0,
      });
    }
    const mt = [].concat(m.material)[0];
    let vis = true;
    for (let q = m; q; q = q.parent) if (!q.visible) vis = false;
    const e = {
      k: 'm',
      g: gi,
      name: m.name,
      path: P.slice(0, 220),
      col: mt.color?.getHex?.(),
      tex: mt.userData?.heianTexture || mt.map?.userData?.heianTexture || (mt.map ? 'map' : ''),
      op: mt.transparent ? mt.opacity : 1,
      vis,
      mw: [...m.matrixWorld.elements],
    };
    if (m.isInstancedMesh) {
      e.count = m.count;
      e.im = add(m.instanceMatrix.array.slice(0, m.count * 16));
      e.ic = add(m.instanceColor ? m.instanceColor.array.slice(0, m.count * 3) : null);
    }
    F.head.push(e);
    cnt[sel] = (cnt[sel] || 0) + 1;
    if (F.pend > 2e7) {
      await put(sel + '.bin', F.bufs);
      F.bufs = [];
      F.pend = 0;
    }
  }
  const res = { meta, cnt };
  for (const k in files) {
    if (ONLY && k !== ONLY) continue;
    const F = files[k];
    res[k] = [F.head.length, Math.round(F.off / 1e6)];
    if (F.bufs.length) await put(k + '.bin', F.bufs);
    await put(k + '.json', [JSON.stringify(F.head)]);
  }
  return res;
}, ONLY);
if (!ONLY) fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify(res.meta));
console.log('建物などの数', res.cnt);
await b.close();
server.close();
process.exit(0);
