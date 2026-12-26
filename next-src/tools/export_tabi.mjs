// 空の旅のカメラ：今の版の「都をめぐる」（heianDroneTour）を1コマずつ進めて、目の場所・見る先・画角をそのまま書き出す
// 使い方: node tools/export_tabi.mjs <今の版のフォルダ> <next-src/data>  → tabi.json.gz（このあと tools/plan_tabi.py で道筋を引き、data/tabi.json.gz にする）
import http from 'node:http';
import fs from 'node:fs';
import zlib from 'node:zlib';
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
// 歩き始める前に止める（人や塀が増えるとメモリが足りなくなる。ここで要る物は、もう出来ている）
await f.evaluate(() => {
  window.__hold = true;
});
await p.waitForTimeout(3000);
const ROOM = `  {
    const D = X('HEIAN_INTERIORS')[key],
      b = X('heianInteriorBuild')(key),
      parts = new Map(),
      maps = [],
      seen = new Map();
    b.group.position.set(0, 0, 0);
    b.group.updateMatrixWorld(true);
    b.group.traverse((o) => {
      if (!o.isMesh || !o.visible || o.name === '接地影') return;
      const mt = [].concat(o.material)[0];
      if (mt.opacity === 0) return;
      if (o.isInstancedMesh && o.count * o.geometry.attributes.position.count > 3e6) return void (out.big = (out.big || '') + o.name + o.count + ' ');
      const e = mt.emissive && mt.emissive.getHex() ? [mt.emissive.r, mt.emissive.g, mt.emissive.b].map(r3) : null,
        t = mt.map && mt.map.image;
      let mi = -1;
      if (t) {
        if (!seen.has(mt.map)) seen.set(mt.map, maps.length), maps.push({ src: t.toDataURL ? t.toDataURL('image/webp', 0.9) : null, wrap: [mt.map.wrapS === T.RepeatWrapping, mt.map.wrapT === T.RepeatWrapping], repeat: mt.map.repeat.toArray() });
        mi = seen.get(mt.map);
      }
      const k = JSON.stringify({ map: mi, tr: !!mt.transparent, cut: mt.alphaTest || 0, o: mt.transparent ? r3(mt.opacity) : 1, e, two: mt.side === T.DoubleSide });
      if (!parts.has(k)) parts.set(k, Object.assign([], { uv: [] }));
      const a = parts.get(k);
      spill(o, o.matrixWorld, a, t ? a.uv : null);
    });
    const data = [],
      list = [];
    for (const [k, a] of parts) {
      list.push({ ...JSON.parse(k), at: data.length / 9, n: a.length / 9 });
      for (const v of a) data.push(v);
    }
    [...parts.values()].forEach((a, i) => {
      if (!a.uv.length) return;
      list[i].uv = data.length;
      for (const v of a.uv) data.push(v);
    });
    const box = (q) => [m(q.minX), m(q.maxX), m(q.minZ), m(q.maxZ)],
      loc = X('HEIAN_GAME_LOCATIONS').find((l) => l.id === D.estate);
    out.rooms[id] = {
      data, maps, parts: list,
      floors: b.floors.map((q) => [...box(q), m(q.top)]),
      blocks: b.blocks.map(box),
      stairs: (b.stairs || []).map((q) => ({ ...q })),
      worship: (b.worship || []).map((q) => ({ key: q.key, label: q.label, x: m(q.x), z: m(q.z), r: m(q.r || 0), fb: !!q.fb, t: q.t })),
      people: b.people.map((q) => ({ id: q.id, who: q.who, x: m(q.x), z: m(q.z), head: m(q.headY), pose: q.pose })),
      bounds: (D.bounds || []).map(m), spawn: D.spawn.map(m), look: D.look.map(m), name: D.name, label: D.label, tags: D.tags, note: D.note || null, reach: m(D.reach || 34), door: D.door ? D.door.map(m) : null, origin: D.origin ? D.origin.map(m) : [m(loc.x), m(loc.z)],
      exit: b.exitZone ? b.exitZone.map(m) : null,
      loc: loc ? [m(loc.x), m(loc.z), m(loc.spawn?.x), m(loc.spawn?.z)] : null,
    };
  }
`,
  MON = `  // 夜に閉まる扉（昼は隠れている）と、昼だけ見える開いた扉
  const S = X('scene');
  S.updateMatrixWorld(true);
  const lens = (list) => (o) => {
    const n = o.name || '';
    if (!o.isMesh || /稜線/.test(n)) return;
    const k = n.includes('夜間閉鎖扉') ? out.mon : n.includes('中央開放扉') ? out.open : null;
    if (!k) return;
    const a = [];
    spill(o, o.matrixWorld, a, null);
    k.push({ n, a });
  };
  S.traverse(lens());
  for (const q of X('heianWalkObstacleRecords')) if (q.door) out.recs.push([q.name, m(q.minX), m(q.maxX), m(q.minZ), m(q.maxZ), q.yTop != null ? m(q.yTop) : null]);
`,
  OX = `  // 牛：毛の色ごとに、胴・首・尾・脚（上と下）へ分ける
  X('HEIAN_OX_COATS').forEach((kind, c) => {
    const L = X('heianLiveOxBuild')(c),
      g = L.ox.group,
      q = { kind, parts: [] };
    L.root.position.set(0, 0, 0);
    X('heianOxAnimate')(L.ox, 0, 0);
    g.position.set(0, 0, 0);
    L.root.updateMatrixWorld(true);
    const put = (name, node, stop, extra) => {
      const inv = node.matrixWorld.clone().invert(),
        a = [];
      const walk = (o) => {
        if (stop.includes(o)) return;
        if (o.isMesh && o.visible) spill(o, inv.clone().multiply(o.matrixWorld), a, null);
        o.children.forEach(walk);
      };
      walk(node);
      q.parts.push({ name, at: [m(node.position.x), m(node.position.y), m(node.position.z)], a, ...extra });
    };
    const legs = L.ox.legs;
    put('body', g, [L.neck, L.tail, ...legs.map((l) => l.pivot)]);
    put('neck', L.neck, []);
    put('tail', L.tail, []);
    legs.forEach((l, i) => {
      put('leg' + i, l.pivot, [l.knee], { phase: r3(l.phase), hind: l.hind });
      put('knee' + i, l.knee, []);
    });
    out.ox.coats.push(q);
  });
  for (const e of X('heianStaticOxen')) out.ox.list.push([m(e.m.elements[12]), m(e.m.elements[14]), r3(e.q.rot || 0), r3(e.q.s || 1), e.coat, e.kind === 'cart' ? 1 : 0, ...(e.q.pen ? [m(e.q.pen.x), m(e.q.pen.z), m(e.q.pen.hw), m(e.q.pen.hd), r3(e.q.pen.rot)] : [])]);
`;
const take = (kind, west) => f.evaluate(([kind, west]) => {
  const X = (q) => __X(q), T = X('heianDroneTour'), cam = X('camera'), STEP = 50, r = (v, k) => +v.toFixed(k);
  const info = (k) => document.getElementById('heianGameInfo' + k)?.textContent || '';
  let d = Math.floor(X('heianClock.day'));
  while ((X('heianOpenMarket')(d) === 'westMarket') !== west) d++;
  X('(d)=>{heianClock.day=d}')(d);
  if (kind === 'tour') T.startOverviewCruise(), T.start(); // 全景から始める
  else T.playOpening({ full: true });
  const out = [], cues = [];
  let last = null, n = 0, loop = null;
  for (; n < 40000; n++) {
    const q = cam.quaternion, p = cam.position, h = info('Title');
    if (n % 2 === 0) out.push(r(p.x / 10, 2), r(p.y / 10, 2), r(p.z / 10, 2), r(q.x, 5), r(q.y, 5), r(q.z, 5), r(q.w, 5));
    if (h !== last) {
      cues.push([r((n * STEP) / 1000, 2), h, info('Text')]);
      last = h;
      // 二周目の最初の名所に着いたら終わり。そこから、一周目の同じ所へつなぐ
      if (cues.length > 5 && h === cues[1][1]) { loop = cues[1][0]; break; }
    }
    if (kind !== 'tour' && !T.openingActive) break;
    T.advance(STEP);
  }
  T.stop('', false);
  return { sec: (n * STEP) / 1000, loop, fov: cam.fov, cues, cam: out };
}, [kind, west]);
const res = { step: 0.1 };
for (const [k, a, w] of [['east', 'tour', false], ['west', 'tour', true], ['open', 'opening', false]]) {
  res[k] = await take(a, w);
  console.log(k, res[k].sec, '秒', res[k].cam.length / 7, 'コマ', res[k].loop, res[k].fov, JSON.stringify(res[k].cues.map((c) => [c[0], c[1]])));
}
fs.writeFileSync(path.join(out, 'tabi.json.gz'), zlib.gzipSync(JSON.stringify(res), { level: 9 }));
await b.close();
server.close();
process.exit(0);
