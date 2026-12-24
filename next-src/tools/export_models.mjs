// 今の版の牛車・牛の形を書き出す（今の版の CadKit のサンプル「牛車（平安京Mob・単体確認）」を動かして取り出す）。今の版のフォルダには何も書かない
// 使い方: node tools/export_models.mjs <今の版のフォルダ（CadKit がある所）> <出力先 data/models> [--explore]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
const [root, out] = process.argv.slice(2, 4).map((p) => path.resolve(p)),
  explore = process.argv.includes('--explore');
fs.mkdirSync(out, { recursive: true });
const T = { '.html': 'text/html;charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
const server = http.createServer((q, r) => {
  let p = path.join(root, path.normalize(decodeURIComponent(q.url.split('?')[0])));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) {
    r.writeHead(404);
    return r.end();
  }
  if (p.endsWith(path.join('CadKit', 'index.html'))) {
    // 中の変数に触れるように、描画の入口に1行だけ足して渡す（ファイルは変えない。export.mjs と同じ）
    // 公開用（詰めた形）と手元の元の形の両方に合わせる
    const html = fs.readFileSync(p, 'utf8'),
      key = ['function animate(){requestAnimationFrame(animate);', 'function animate(){\n'].find((k) => html.includes(k));
    if (!key) throw new Error('animate() の書き方が変わっています。export_models.mjs の key を今の書き方に合わせてください');
    r.writeHead(200, { 'content-type': T['.html'] });
    return r.end(html.replace(key, () => 'window.__X=c=>eval(c);' + key));
  }
  r.writeHead(200, { 'content-type': T[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(r);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const exe = process.env.CHROME || ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find((f) => fs.existsSync(f));
const b = await chromium.launch({ executablePath: exe, args: ['--mute-audio', '--ignore-gpu-blocklist', ...(process.env.SWIFTSHADER ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])] }),
  p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.setDefaultTimeout(0);
p.on('console', (m) => m.type() === 'error' && console.log('今の版のエラー', m.text().slice(0, 300)));
// CadKit は three.js などを外の配布元から読むので、外への読み込みは止めない
console.log('今の版の牛車のサンプルを開いています');
await p.goto(`http://127.0.0.1:${server.address().port}/CadKit/index.html#heianoxcart`);
await p.waitForFunction(() => window.__X && window.__heianOxCartInfo, null, { polling: 1000 });
await p.waitForTimeout(1500);
if (process.argv.includes('--measure')) {
  console.log(
    JSON.stringify(
      await p.evaluate(() => {
        const k = __X('heianOxCartPreviewKit'),
          T = __X('THREE'),
          inv = new T.Matrix4().copy(k.root.matrixWorld).invert(),
          box = (o) => new T.Box3().setFromObject(o).applyMatrix4(inv),
          out = {};
        k.root.updateMatrixWorld(true);
        const r = (b) => [b.min.toArray().map((v) => +v.toFixed(2)), b.max.toArray().map((v) => +v.toFixed(2))];
        for (const c of k.root.children) out[c.name || c.uuid.slice(0, 4)] = r(box(c));
        out.wheels = [];
        k.root.traverse((o) => o.name === '牛車輪' && out.wheels.push(r(box(o))));
        out.legs = [];
        const ox = k.root.children.find((c) => c.name === '牛');
        for (const g of ox.children) if (g.isGroup) out.legs.push(r(box(g)));
        return out;
      }),
    ),
  );
}
if (explore) {
  console.log(
    JSON.stringify(
      await p.evaluate(() => {
        const k = __X('heianOxCartPreviewKit'),
          rows = [];
        k.root.updateMatrixWorld(true);
        k.root.traverse((o) => {
          const d = []; for (let q = o; q && q !== k.root; q = q.parent) d.push(q.name || '-');
          const m = o.material && (Array.isArray(o.material) ? o.material[0] : o.material);
          rows.push([d.reverse().join(' / '), o.type, o.geometry?.attributes?.position?.count || 0, m ? m.type + ' #' + m.color?.getHexString() + (m.map ? ' map' : '') + (m.transparent ? ' tr' : '') + (o.geometry?.attributes?.color ? ' vc' : '') : '']);
        });
        return { keys: Object.keys(k), rows };
      }),
      null,
      0,
    ),
  );
}
if (!explore && !process.argv.includes('--measure')) {
  // 1頂点 12 個の数: 位置3・法線3・色3（線形）・uv2・素材番号1。三角形はばらして並べる。単位はメートル、前（牛の向き）は +z
  const r = await p.evaluate(() => {
    const k = __X('heianOxCartPreviewKit'),
      T = __X('THREE'),
      inv = new T.Matrix4().copy(k.root.matrixWorld).invert(),
      flip = new T.Matrix4().makeRotationY(Math.PI), // 今の版は牛が -z。新しい土台は +z が前
      S = new T.Matrix4().makeScale(0.1, 0.1, 0.1), // 今の版は 1=0.1m
      out = [],
      per = {};
    k.root.updateMatrixWorld(true);
    const under = (o, test) => {
      for (let q = o; q && q !== k.root; q = q.parent) if (test(q)) return q;
      return null;
    };
    const ox = k.root.children.find((c) => c.name === '牛');
    k.root.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry,
        P = g.attributes.position,
        N = g.attributes.normal,
        U = g.attributes.uv,
        m = Array.isArray(o.material) ? o.material[0] : o.material,
        M = new T.Matrix4().multiplyMatrices(S, flip).multiply(inv).multiply(o.matrixWorld),
        NM = new T.Matrix3().getNormalMatrix(new T.Matrix4().multiplyMatrices(flip, inv).multiply(o.matrixWorld)),
        UM = m.map ? (m.map.updateMatrix(), m.map.matrix) : null;
      // 素材番号: 22＝車輪（回る）、23/24＝牛の脚（対角の2本ずつ）、32＝網代の屋形、0＝ほか
      let id = 0;
      if (under(o, (q) => q.isGroup && q.children.some((c) => c.name === '牛車輪'))) id = 22;
      const leg = under(o, (q) => q.isGroup && q.parent === ox);
      if (leg) {
        const c = new T.Box3().setFromObject(leg).getCenter(new T.Vector3()).applyMatrix4(M.clone().multiply(new T.Matrix4().copy(o.matrixWorld).invert()));
        const front = c.z > 4.6; // 回したあとの牛の前脚は z 4.9〜5.3、後脚は 3.7〜4.3
        id = c.x > 0 === front ? 23 : 24;
      }
      if (m.map) id = 32;
      per[o.name || '-'] = (per[o.name || '-'] || 0) + P.count / 3;
      const v = new T.Vector3(),
        n = new T.Vector3(),
        u = new T.Vector2(),
        col = m.color;
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(M);
        n.fromBufferAttribute(N, i).applyMatrix3(NM).normalize();
        if (U) u.fromBufferAttribute(U, i);
        else u.set(0, 0);
        if (UM) u.applyMatrix3(UM);
        out.push(v.x, v.y, v.z, n.x, n.y, n.z, col.r, col.g, col.b, u.x, u.y, id);
      }
    });
    return { a: out, per };
  });
  const zlib = await import('node:zlib');
  fs.writeFileSync(path.join(out, 'oxcart.bin.gz'), zlib.gzipSync(Buffer.from(Float32Array.from(r.a).buffer)));
  const tris = r.a.length / 36;
  console.log(`書き出しました: ${path.join(out, 'oxcart.bin.gz')}　三角形 ${tris}`);
}
await b.close();
server.close();
