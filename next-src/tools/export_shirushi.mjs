// 場所の印（町の人の台詞・頼みごとの会話の「どこで」）と、門や陣に立つ衛士・後宮の女官を書き出す。今の版のフォルダには何も書かない
// 使い方: node tools/export_shirushi.mjs <今の版のフォルダ> <next-src/data>  → data/shirushi.json、data/uma.json
// 仕組み: 今の版を動かし、印を決めている元の表（役所の敷地・公卿の邸・辻の祠・双六の盤など）と、立っている人に答えさせる。長さは m に直す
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
const t0 = Date.now();
for (;;) {
  const n = await f.evaluate(() => { try { return __X('heianCourtLifeRuntime?.ladies?.length||0'); } catch { return 0; } });
  if (n > 0) break;
  if (Date.now() - t0 > 300000) throw new Error('宮中の人が現れません');
  await new Promise((r) => setTimeout(r, 3000));
}
await new Promise((r) => setTimeout(r, 8000)); // 双六の盤と役所の人がそろうまで
const run = async (js) => JSON.parse(await f.evaluate((q) => __X('JSON.stringify(' + q + ')'), js));
const m = (v) => Math.round(v * 10) / 100,
  SX = 5635.8 / 5996,
  INNER = new Set(['糸所', '内膳司', '采女町', '木工内候', '中和院', '真言院']);
const a = await run(`{soshi:HEIAN_SOSHI.map(r=>r.slice(0,5)),shift:HEIAN_DAIRI_INNER_SHIFT,groups:HEIAN_SPEECH_SOSHI_GROUPS.map(([k,r])=>[k,r.source]),kugyo:HEIAN_KUGYO.map(q=>[q.id,q.x,q.z]),tsuji:heianTsujiShrines.map(s=>[s.x,s.z]),quirk:heianQuirkSpots.map(q=>[q.id,q.x,q.z,q.tr||300]),off:heianOfficeRuntime.offices.map(o=>[o.def.tag,o.ax,o.az,o.def.tagR||700]),sugo:heianSugoSites.map(S=>[S.x,S.z])}`);
// 四角い所 [印, x, z, 幅の半分, 奥行きの半分]
const rects = a.soshi.map(([n, x, z, w, d]) => [['soshi', n, ...a.groups.filter(([, re]) => new RegExp(re).test(n)).map(([k]) => k)], m(x * SX), m(z + (INNER.has(n) ? a.shift : 0)), m((w * SX) / 2), m(d / 2)]);
rects.push([['yomeimon'], 602, -142.2, 38, 60], [['ikuhomon'], 602, 429.7, 38, 60], [['kokyu'], 172.5, -192.5, 62, 57.5]);
// 敷地の名前と行き先の名前が同じ所は、敷地の中ぜんたいにその印（朱雀院・神泉苑・河原院など）
const site = await run(`(()=>{const S=[...Object.values(HEIAN_LANDMARK_SITES),...window.__heianImperialEstates()],o=[];for(const l of HEIAN_GAME_LOCATIONS){const s=S.find(q=>q.name===l.name);if(s&&l.id!=='daidairi'&&s.w)o.push([HEIAN_SPEECH_ALIAS[l.id]||l.id,s.x,s.z,s.w,s.d])}return o})()`);
for (const [id, x, z, w, d] of site) rects.push([[id], m(x), m(z), m(w / 2), m(d / 2)]);
// 丸い所 [印, x, z, 半径, 始まりの時, 終わりの時]
const rounds = [
  ...a.kugyo.map(([id, x, z]) => ['estate_' + id, m(x), m(z), 70]),
  ...a.tsuji.map(([x, z]) => ['tsuji', m(x), m(z), 45]),
  ...a.quirk.map(([id, x, z, r]) => ['quirk_' + id, m(x), m(z), m(r)]),
  ...a.off.map(([t, x, z, r]) => [t, m(x), m(z), m(r)]),
  ...a.sugo.map(([x, z]) => ['sugoroku', m(x), m(z), 30, 9, 17.5]),
  ['kemari', -39, 526, 50, 9, 16.5],
  ['kokuso', -169.68, 863.94, 65],
  // 悲田院：今の版には台詞だけがあり、印が付いていなかった。粥を待つ人の並ぶ所
  ['hideninUkyo', -1194, 4451, 40],
  ['hideninSakyo', 1194, 4451, 40],
];
// 宴の松原は、形が丸くも四角くもないので、10m ごとの帯で持つ
for (let z = -2420; z <= 640; z += 100) {
  const xs = await run(`(()=>{const o=[];for(let x=-4320;x<=-480;x+=20)if(heianMatsunoharaDepth(x,${z}+50)>0)o.push(x);return o})()`);
  if (xs.length) rects.push([['matsunohara'], m((xs[0] + xs[xs.length - 1]) / 2), m(z + 50), m((xs[xs.length - 1] - xs[0]) / 2), 5]);
}
// 人 { who, name, x, z, face } 行き来する女官は [ax, az, bx, bz]
const eji = await run(`[...heianCourtLifeRuntime.guards,...heianCourtLifeRuntime.miyaGuards].map(q=>[q.name,q.x,q.z,q.group.rotation.y])`),
  nyo = await run(`heianCourtLifeRuntime.ladies.map(q=>{const r=q.route;return r.axis==='x'?[r.a,r.fixed,r.b,r.fixed]:[r.fixed,r.a,r.fixed,r.b]})`);
// 役所の門前の史生・馬寮の馬部・大学寮の学生と儒者・寺の僧・戻橋を行く人 [役, x, z, 向き, 衣の色, 往復の軸, 半分の長さ, 速さ]。名前のある人（定位置の…）は people.json に、学生は town.js の MORE にいるので除く
const hito = await run(`(()=>{const ct=heianCourtLifeRuntime,o=[],hex=q=>{let c=0;q.group.traverse(m=>{if(!c&&m.isMesh)c=m.material.color.getHex()});return c};for(const [k,w] of [['shisei','史生'],['umabe','馬部'],['students','学生'],['parcelFolk',''],['monks','僧'],['bridgeFolk','']])for(const q of ct[k]){const who=q.who||w;if(/定位置|流れ者|学生/.test(who)||q.charId||q.hid)continue;o.push([who,q.x0??q.x,q.z0??q.z,q.group.rotation.y,hex(q),q.axis||'',q.half||0,q.speed||0])}return o})()`);
// 馬寮の馬：厩につながれた馬 [x, z, 向き, 色のかけ算] と、馬場を回る馬の道のり
const uma = await run(`(()=>{const ct=heianCourtLifeRuntime,m=ct.root.getObjectByName('馬寮の厩の馬'),M=new THREE.Matrix4,P=new THREE.Vector3,Q=new THREE.Quaternion,S=new THREE.Vector3,E=new THREE.Euler,C=new THREE.Color,st=[];for(let i=0;i<m.count;i++){m.getMatrixAt(i,M);M.decompose(P,Q,S);E.setFromQuaternion(Q,'YXZ');m.getColorAt(i,C);st.push([P.x,P.z,+E.y.toFixed(3),C.toArray().map(v=>+v.toFixed(2))])}
return {tsunagi:st,baba:ct.meryoRun.map(s=>({x:s.x,z:s.z,horses:s.horses.map(h=>({phase:h.phase,T:h.T,plan:h.plan.map(q=>q.pts?{pts:q.pts,speed:q.speed,gait:q.gait}:{dur:q.dur,pose:q.pose,at:q.at,yaw:q.yaw})}))}))}})()`);
uma.tsunagi = uma.tsunagi.map(([x, z, r, c]) => [m(x), m(z), r, c]);
for (const s of uma.baba) {
  (s.x = m(s.x)), (s.z = m(s.z));
  for (const h of s.horses) for (const q of h.plan) q.pts ? ((q.pts = q.pts.map((p) => p.map(m))), (q.speed /= 10)) : (q.at = q.at.map(m));
}
fs.writeFileSync(path.join(out, 'uma.json'), JSON.stringify(uma));
const out2 = {
  hito: hito.map(([w, x, z, r, c, ax, h, v]) => [w, m(x), m(z), +r.toFixed(2), c, ax, m(h), v / 10]), rects, rounds, eji: eji.map(([n, x, z, r]) => [n, m(x), m(z), +r.toFixed(2)]), nyokan: nyo.map((r) => r.map(m)) };
fs.writeFileSync(path.join(out, 'shirushi.json'), JSON.stringify(out2));
// 動かしてから場所が決まる行き先（貴族邸街区＝池のある邸、六角堂、因幡堂）を、places.json の同じ行に写す
const pf = new URL('../data/places.json', import.meta.url),
  P = JSON.parse(fs.readFileSync(pf));
for (const l of await run(`HEIAN_GAME_LOCATIONS.filter(l=>['nobles','rokakudo','inabado'].includes(l.id)).map(l=>({id:l.id,x:l.x,z:l.z,spawn:[l.spawn.x,l.spawn.z],look:[l.look.x,l.look.z]}))`)) Object.assign(P[l.id], { x: m(l.x), z: m(l.z), spawn: l.spawn.map(m), look: l.look.map(m) });
fs.writeFileSync(pf, JSON.stringify(P, null, 1));
console.log('敷地', site.length, '四角', rects.length, '丸', rounds.length, '衛士', eji.length, '女官', nyo.length, 'ほか', hito.length, '馬', uma.tsunagi.length, uma.baba.length);
process.exit(0);
