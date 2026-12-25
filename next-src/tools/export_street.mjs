// 今の版の「街路の人々」（検非違使・人夫・荷車・行商・琵琶弾き・犬・市の人）と「牛車行列」を書き出す。今の版のフォルダには何も書かない
// 使い方: node tools/export_street.mjs <今の版のフォルダ> <next-src/data>  → data/street.bin.gz（形）と data/street.json（形の表・組み方・道順・市の人の立ち位置）
// 仕組み: 今の版を動かし、部品を組む関数（buildHeianStreetPerson など）をそのまま呼んで1つずつ組む。遠くの形は、同じ関数に面の少ない球と筒を渡して組む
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
  const T = __X('THREE'),
    X = (s) => __X(s),
    r2 = (v) => Math.round(v * 100) / 100,
    r3 = (v) => Math.round(v * 1000) / 1000;
  // ── 形 ──
  // low：0＝今の版のまま 1＝少し遠く 2＝もっと遠く
  const kit = (low) => {
    const k = X('createHeianMobKit()');
    if (low) {
      const [a, b, c, d] = low > 1 ? [4, 3, 3, 4] : [6, 4, 4, 6];
      const L = { sphere: new T.SphereGeometry(1, a, b), hairCap: new T.SphereGeometry(1, a, b), cylinder: new T.CylinderGeometry(1, 1, 1, c), oxUpper: new T.CylinderGeometry(1, 0.68, 1, c), oxLower: new T.CylinderGeometry(0.68, 0.38, 1, c), robe: new T.CylinderGeometry(2.15, 3.15, 8, d), eboshi: new T.CylinderGeometry(0.72, 1.05, 3.2, c) };
      const hat = new T.Box3().setFromBufferAttribute(k.geometry.tareginuHat.attributes.position);
      L.tareginuHat = new T.ConeGeometry(hat.max.x, hat.max.y - hat.min.y, d).translate(0, (hat.max.y + hat.min.y) / 2, 0);
      Object.assign(k.geometry, L);
      k.cargoWheelGeometry = new T.TorusGeometry(X('HEIAN_CARGO_CART_SPEC').wheelR, 0.9, 3, low > 1 ? 8 : 10);
    }
    const material = (c) => new T.MeshLambertMaterial({ color: c });
    // 今の版の createHeianStreetLifeRuntime の色と同じ
    k.sm = { horse: material(4863271), tan: material(11574131), pack: material(9073488), vegetable: material(6718535), rootCrop: material(12087101), dark: k.mats.dark, armor: material(5922642), saddle: material(2169366), saddleCloth: material(8204074) };
    k.horse = [{ body: material(7028514), points: k.mats.dark }, { body: material(2039070), points: material(1184018) }, { body: material(9062946), points: material(6960152) }];
    k.dog = [11891258, 14274751, 3812901, 9075302].map(material);
    k.material = material;
    return k;
  };
  const person = (robe, opt = {}) => (k, g) => {
    const p = X('buildHeianStreetPerson')({ ...k, root: g }, k.sm, k.sm[robe] || k.mats[robe], '人', opt);
    g.add(p.group);
    return p.legs.map((pivot, i) => ({ pivot, phase: i ? Math.PI : 0, kind: 1 }));
  };
  const quad = (o, g, kind) => (g.add(o.group), o.legs.map((l) => ({ ...l, kind })));
  const ox = (i, decor) => (k, g) => {
    const o = X('buildHeianMobOx')({ ...k, root: g, oxCoat: X('heianOxCoat')(k, i), oxDecor: decor });
    o.group.position.z = 0;
    return quad(o, g, 2);
  };
  const PARTS = {
    随兵: person('armor', { spear: true }),
    騎手: person('red'),
    人夫荷: person('tan', { hat: 'cone', tanHat: true, pack: true }),
    人夫笠: person('tan', { hat: 'cone', tanHat: true }),
    人夫帽: person('gray', {}),
    人夫帽荷: person('gray', { pack: true }),
    人夫笠灰荷: person('gray', { hat: 'cone', tanHat: true, pack: true }),
    人夫帽茶: person('tan', {}),
    行商: person('tan', { hat: 'cone', tanHat: true, peddler: true }),
    見物青: person('blue'),
    見物白: person('cream'),
    馬0: (k, g) => quad(X('buildHeianStreetHorse')({ ...k, root: g }, k.sm, k.horse[0]), g, 3),
    馬1: (k, g) => quad(X('buildHeianStreetHorse')({ ...k, root: g }, k.sm, k.horse[1]), g, 3),
    馬2: (k, g) => quad(X('buildHeianStreetHorse')({ ...k, root: g }, k.sm, k.horse[2]), g, 3),
    荷車: (k, g) => ((k.cargoMat = k.sm.pack), X('buildHeianCargoCart')(k, g, { name: '荷車' }), []),
    空荷車: (k, g) => ((k.cargoMat = k.sm.pack), X('buildHeianCargoCart')(k, g, { name: '荷車', loaded: false }), []),
    琵琶弾き: (k, g) => {
      const m = k.sm;
      k.add(g, k.geometry.robe, k.mats.gray, [0, 4.6, 0], [1.2, 0.58, 1.2]);
      k.add(g, k.geometry.sphere, k.mats.skin, [0, 9, 0], [1.8, 1.8, 1.8]);
      k.add(g, X('heianStreetEyes')(), m.dark, [0, 8.8, -1.62], [1, 1, 1], [0, Math.PI, 0]);
      k.add(g, k.geometry.sphere, m.pack, [1.6, 6, -2.2], [2.3, 3, 0.8], [-0.5, 0, -0.35]);
      k.rod(g, [1.6, 7.4, -2.6], [1.6, 10.4, -3.4], 0.3, k.mats.wood);
      k.add(g, k.geometry.box, k.material(6179886), [0, 0.15, -1.2], [15, 0.3, 12.4]);
      k.add(g, k.geometry.box, k.material(12758388), [0, 0.45, -1.2], [13.6, 0.3, 11]);
      return [];
    },
  };
  for (let i = 0; i < 4; i++) PARTS['犬' + i] = (k, g) => quad(X('buildHeianDog')({ ...k, root: g }, k.dog[i], '犬'), g, 4);
  // 牛の毛色は5種類。飾りの付いた牛は、檳榔毛の車を引く3頭だけ
  const COATS = X('HEIAN_OX_COATS');
  for (const n of new Set(COATS)) PARTS['牛' + n] = ox(COATS.indexOf(n), false);
  for (const n of ['kuro', 'ame', 'shiro']) PARTS['飾り牛' + n] = ox(COATS.indexOf(n), true);
  // 牛車のお供6人（先頭が牛飼童）と、牛車（人が乗っている・いない）。屋形の色は street.js が塗る
  ['牛飼童', '従者青', '従者灰', '従者茶', '従者白', '従者白2'].forEach((n, i) => {
    PARTS[n] = (k, g) => {
      const h = new T.Group(),
        p = X('buildHeianMobAttendants')({ ...k, root: h }, 6)[i];
      p.group.position.set(0, 0, 0);
      g.add(p.group);
      return p.legs.map((pivot, j) => ({ pivot, phase: j ? Math.PI : 0, kind: 1 }));
    };
  });
  for (const [n, biro, empty] of [['網代車', false, false], ['網代車空', false, true], ['檳榔車', true, false], ['檳榔車空', true, true]])
    PARTS[n] = (k, g) => {
      const c = X('buildHeianMobCart')({ ...k, root: g, bodyMat: new T.MeshLambertMaterial({ color: 0xffffff }), oxDecor: biro, noPassenger: empty });
      k.wheels = c.wheels;
      return [];
    };
  const flip = new T.Matrix4().makeRotationY(Math.PI).premultiply(new T.Matrix4().makeScale(0.1, 0.1, 0.1)), // 前を +z、単位を m に
    data = [],
    parts = {};
  const bake = (name, low) => {
    const k = kit(low),
      g = new T.Group(),
      legs = PARTS[name](k, g),
      a = [];
    g.updateMatrixWorld(true);
    const at = (o) => new T.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(flip);
    const table = legs.map((l) => {
      const p = at(l.pivot),
        n = l.knee && at(l.knee);
      return [r3(p.y), r3(p.z), n ? r3(n.y) : 0, n ? r3(n.z) : 0, r3(l.phase || 0), l.kind, l.hind ? 1 : 0];
    });
    g.traverse((o) => {
      if (!o.isMesh || o.name === '接地影') return;
      if (low && o.name === '牛車輪') o.geometry = new T.TorusGeometry(8.8, 0.7, 3, low > 1 ? 10 : 14);
      const q = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry,
        P = q.attributes.position,
        N = q.attributes.normal,
        U = q.attributes.uv,
        M = flip.clone().multiply(o.matrixWorld),
        NM = new T.Matrix3().getNormalMatrix(M),
        mat = [].concat(o.material)[0],
        UM = mat.map ? (mat.map.updateMatrix(), mat.map.matrix) : null,
        c = mat.color,
        box = new T.Box3().setFromBufferAttribute(P).applyMatrix4(M),
        size = box.getSize(new T.Vector3());
      const [thin, long] = [size.x, size.y, size.z].sort((u, v) => u - v).slice(1);
      if (low && (long < (low > 1 ? 0.3 : 0.14) || (thin < (low > 1 ? 0.12 : 0.05) && !/轅|軛|轂/.test(o.name)))) return; // 遠くでは見えない、目や角先、簾の竹、輻など
      if (low > 1 && o.geometry.type === 'TorusGeometry' && /かりも/.test(o.name)) return;
      let id = 0;
      legs.forEach((l, i) => {
        for (let u = o; u; u = u.parent) {
          if (u === l.knee) return (id = i * 2 + 2);
          if (u === l.pivot) return (id = i * 2 + 1);
        }
      });
      // 90から先は脚ではない物：96 檳榔毛の屋形 97 網代の屋形 98 回る車輪
      for (let u = o; u; u = u.parent) if (k.wheels?.includes(u)) id = 98;
      if (/屋形/.test(o.name)) id = /檳榔/.test(o.name) ? 96 : 97;
      const v = new T.Vector3(),
        n = new T.Vector3(),
        uv = new T.Vector2();
      for (let i = 0; i < P.count; i++) {
        if (UM) uv.fromBufferAttribute(U, i).applyMatrix3(UM);
        v.fromBufferAttribute(P, i).applyMatrix4(M);
        n.fromBufferAttribute(N, i).applyMatrix3(NM).normalize();
        a.push(r3(v.x), r3(v.y), r3(v.z), r2(n.x), r2(n.y), r2(n.z), r3(c.r), r3(c.g), r3(c.b), id, r3(uv.x), r3(uv.y));
      }
    });
    const rec = { at: data.length / 12, n: a.length / 12, legs: table };
    for (const v of a) data.push(v);
    return rec;
  };
  for (const n in PARTS) parts[n] = [bake(n, 0), bake(n, 1), bake(n, 2)];
  // ── 置き場所と道順 ──
  const S = X('heianStreetLifeRuntime'),
    m1 = (v) => Math.round(v) / 10;
  const market = S.marketPeoplePositions.map((p) => [p.id === 'eastMarket' ? 0 : 1, { seller: 0, customer: 1, stroller: 2 }[p.role], m1(p.x), m1(p.z), r2(Math.atan2(-Math.sin(p.rotY + Math.PI), -Math.cos(p.rotY + Math.PI))), p.female ? 1 : 0, p.role === 'seller' ? X('heianStallGoods')(p.id, p.stallIndex) : 0]);
  const pts = X('heianTripPoints')(),
    free = (x, z, q) => !X('heianWalkBlocked')(x, z, q);
  // 琵琶弾き：市の門の脇か、六角堂・因幡堂の前。その日の数で替わる（今の版の placeBiwa と同じ選び方）
  const biwa = pts.list.filter((q) => q.start && (q.kind === 'market' || (q.kind === 'temple' && /六角堂|因幡堂/.test(q.name)))).map((s) =>
    [1, -1].map((sg) => {
      const ix = s.inner.x - s.x, iz = s.inner.z - s.z, il = Math.hypot(ix, iz) || 1, fx = -ix / il, fz = -iz / il;
      for (const side of [sg, -sg]) {
        const x = s.x - fz * 150 * side - fx * 44, z = s.z + fx * 150 * side - fz * 44;
        if (free(x, z, 3) && free(x + fx * 30, z + fz * 30, 3)) return [m1(x), m1(z), r2(Math.atan2(fx, fz)), s.name];
      }
      return [m1(s.x), m1(s.z), iz > 0 ? Math.PI : 0, s.name];
    }),
  );
  // 道順：今の版の道さがし（heianTripRoute）で、行き先の組ごとに引く
  const kinds = { 検非違使: ['kyonokuchi', 'market', 'palace'], 行商: ['market', 'kyonokuchi'], 犬: ['estate', 'temple'], 荷車: null, 牛車: null },
    routes = {},
    path = (R) => {
      const a = [];
      for (let s = 0; s <= R.L; s += 10) a.push(X('heianPathAt')(R, s));
      const o = [a[0]];
      for (let i = 1; i < a.length - 1; i++) {
        const p = o[o.length - 1], d1 = Math.atan2(a[i].x - p.x, a[i].z - p.z), d2 = Math.atan2(a[i + 1].x - a[i].x, a[i + 1].z - a[i].z);
        if (Math.abs(Math.atan2(Math.sin(d1 - d2), Math.cos(d1 - d2))) > 0.02) o.push(a[i]);
      }
      o.push(a[a.length - 1]);
      return o.map((q) => [m1(q.x), m1(q.z)]);
    };
  const err = {};
  for (const n in kinds) {
    const cart = !kinds[n],
      pal = !cart && kinds[n].includes('palace'),
      pool = pts.list.filter((q) => (n === '牛車' ? q.carts && q.kind !== 'market' : cart ? q.kind === 'kyonokuchi' || ((q.kind === 'market' || q.kind === 'estate') && q.carts) : q.people !== false && ((kinds[n].includes(q.kind) && !(q.palace && !pal)) || (q.palace && pal))));
    const use = [];
    for (const a of pool)
      for (const b of pool) {
        const ab = Math.hypot(a.x - b.x, a.z - b.z);
        if (a === b || (n === '荷車' ? a.kind !== 'kyonokuchi' || b.kind === 'kyonokuchi' : !a.start) || ab < 2000 || ab > (n === '荷車' ? 42000 : 19200)) continue;
        use.push([a, b]);
      }
    use.sort((u, v) => ((u[0].x * 7 + u[1].z * 13 + u[1].x) % 997) - ((v[0].x * 7 + v[1].z * 13 + v[1].x) % 997)); // 決まった順にばらす
    routes[n] = [];
    for (const [a, b] of use) {
      if (routes[n].length >= 70) break;
      const R = X('heianTripRoute')(a, b, { cart });
      if (!R?.ok) { err[n] = (err[n] || 0) + 1; continue; }
      routes[n].push({ a: a.name, b: b.name, p: path(R), in: [m1(R.privateA || 0), m1(R.privateB || 0)] });
    }
    err[n + 'の組'] = use.length;
  }
  // ── 牛車行列 ── 南北の大路・東西の大路は「どこからどこまで行き来するか」、名のある家の車は「何時に出て、どの道を通り、何時に帰るか」
  const M = X('heianMobRuntime'),
    inside = (x, z, p) => X('heianInsideLandmark')(x, z, p);
  const gyoretsu = M.allFormations.map((f, i) => {
    const o = { name: f.group.name.replace('牛車行列・', ''), n: f.people.length, v: r2(M.speed * (f.speedMul || 1)), i, night: f.nightKeep || [] };
    if (f.kugyo) {
      const P = f.kugyo, q = P.q, sh = q.shed && window.__heianEstateSheds?.[q.shed];
      Object.assign(o, { id: q.id, cart: q.cart, depart: q.depart, back: q.back, T: P.T, era: q.id === 'michizane' ? 'tojitsu' : q.untilEra || 0, p: P.path.map((c) => [m1(c.x), m1(c.z)]), in: [m1(P.privateL || 0), Number.isFinite(P.insideFrom) ? m1(P.L - P.insideFrom) : 0], shed: sh ? [m1(sh.x), m1(sh.z), r2(sh.ry + Math.PI)] : 0 });
    } else if (f.cross) Object.assign(o, { cross: [m1(f.cross.c), m1(f.cross.lane), m1(f.cross.x0), m1(f.cross.x1), m1(X('HEIAN_CROSS_CARTS').find((c) => c.road === f.avenue && c.x === f.roadX).x)], dir: f.direction, follow: !!f.cross.follow });
    else if (f.avenue) {
      const z = { 大宮大路: 14200, 西洞院大路: 20500, 東洞院大路: 17800, 西大宮大路: 16400 }[f.avenue],
        end = (d) => { let q = z; while (q > M.north && q < M.south && !inside(f.x, q + d * 90, 28)) q += d * 20; return m1(q); };
      Object.assign(o, { avenue: [m1(f.x), end(-1), end(1), m1(z)], dir: f.direction });
    }
    return o;
  });
  return { gyoretsu, data, parts, market, biwa, routes, nijo: X('HEIAN_NIJO'), err, bad: pts.bad.length, troupes: S.troupes.map((t) => [t.name, t.speed, t.laneOffset, m1(t.x), m1(t.z)]) };
});
const zlib = await import('node:zlib'),
  { data, err, bad, ...meta } = r;
fs.writeFileSync(path.join(out, 'street.bin.gz'), zlib.gzipSync(Buffer.from(Float32Array.from(data).buffer), { level: 9 }));
fs.writeFileSync(path.join(out, 'street.json'), JSON.stringify(meta));
for (const n in meta.parts) console.log(n, '三角形', meta.parts[n].map((q) => q.n / 3).join(' / '), '脚', meta.parts[n][0].legs.length);
for (const g of meta.gyoretsu) console.log(JSON.stringify(g).slice(0, 330));
console.log('市の人', meta.market.length, '琵琶', JSON.stringify(meta.biwa), '道順', Object.entries(meta.routes).map(([k, v]) => k + v.length).join(' '), JSON.stringify(err), bad);
console.log(JSON.stringify(meta.troupes), JSON.stringify(meta.nijo));
await b.close();
server.close();
process.exit(0);
