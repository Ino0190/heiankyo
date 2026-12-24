// 今の版から、名前のある人の予定・立っている場所と、「ここはどこか」の図を書き出す（3分ほど）。今の版のフォルダには何も書かない
// 使い方: node tools/export_people.mjs <今の版のフォルダ> <exp>   → exp/people_raw.json。次に python3 tools/bake_people.py exp data
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { chromium } from 'playwright-core';
const [root, out] = process.argv.slice(2).map((p) => path.resolve(p)),
  dir = path.join(root, 'heiankyo/terrain');
// 1. 台詞と人のファイルを、そのまま読む（window に自分で書き込む作り）
const w = {
  console: { log() {}, warn() {} },
  location: { search: '', href: '' },
  localStorage: { getItem: () => null, setItem() {} },
  addEventListener() {},
};
w.window = w;
w.document = { currentScript: null, addEventListener() {} };
vm.createContext(w);
const run = (f) => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), w, { filename: f });
['heian-lines.js', 'heian-people.js', 'heian-content.js', 'quests/manifest.js'].forEach(run);
[...w.HEIAN_CONTENT_FILES].forEach(run);
const L = w.HEIAN_LINES,
  P = w.HEIAN_PEOPLE;
// 2. 今の版を動かして、場所の印（heianSpeechTags）と、人の実際の位置（__heianCharsAt）を聞く
const T = { '.html': 'text/html;charset=utf-8', '.js': 'text/javascript' },
  key = 'function animate(){requestAnimationFrame(animate);';
const server = http.createServer((q, r) => {
  let p = path.join(root, path.normalize(decodeURIComponent(q.url.split('?')[0])));
  if (p.endsWith(path.sep)) p += 'index.html';
  if (!p.startsWith(root) || !fs.existsSync(p)) {
    r.writeHead(404);
    return r.end();
  }
  r.writeHead(200, { 'content-type': T[path.extname(p)] || 'application/octet-stream' });
  if (!p.endsWith(path.join('CadKit', 'index.html'))) return fs.createReadStream(p).pipe(r);
  const html = fs.readFileSync(p, 'utf8');
  if (!html.includes(key)) throw new Error('animate() の書き方が変わっています。key を今の書き方に合わせてください');
  r.end(html.replace(key, () => 'window.__X=c=>eval(c);renderer.render=()=>{};' + key));
});
await new Promise((r) => server.listen(0, r));
const exe =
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
      '--js-flags=--max-old-space-size=4096',
    ],
  }),
  ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }),
  p = await ctx.newPage();
p.setDefaultTimeout(0);
await ctx.route(
  (u) => u.hostname !== 'localhost' && /^http/.test(u.protocol),
  (r) => r.abort(),
);
console.log('今の版を起動しています（1〜3分）');
await p.goto(`http://localhost:${server.address().port}/heiankyo/index.html?robot=tin`);
while (await p.evaluate(() => document.getElementById('walkButton').disabled)) await p.waitForTimeout(3000);
const f = p.frames().find((f) => /CadKit/.test(f.url()));
await p.evaluate(() => document.getElementById('walkButton').click());
await p.waitForTimeout(15000);
const places = JSON.parse(fs.readFileSync(new URL('../data/places.json', import.meta.url)));
const spots = [
  ...Object.values(P.bindings)
    .filter((b) => b.x != null)
    .map((b) => [b.x, b.z]),
  ...Object.values(places).map((p) => [p.x * 10, p.z * 10]),
];
const { where, old, days } = await f.evaluate(async (spots) => {
  __X('heianEdgeJobs.length=0');
  const N = 240,
    M = 300,
    names = [],
    seen = new Map(),
    cell = [],
    tags = __X('(x,z)=>[...heianSpeechTags(x,z)].filter(a=>!/^(any|kemari|sugoroku)$/.test(a)).sort()'); // 催しで変わる印は除く
  for (let j = 0; j < M; j++)
    for (let i = 0; i < N; i++) {
      const t = tags((i * 20 - 2390) * 10, (j * 20 - 990) * 10),
        k = t.join('|');
      if (!seen.has(k)) seen.set(k, names.push(t) - 1);
      cell.push(seen.get(k));
    }
  const old = {};
  for (const h of [6, 10, 14, 18, 22]) {
    __X(`heianClock.hour=${h};heianClock.running=false;updateHeianClock()`);
    await new Promise((r) => setTimeout(r, 2500));
    old[h] = {};
    for (const [x, z] of spots) for (const c of __heianCharsAt(x, z)) old[h][c.id] = [c.x / 10, c.z / 10];
  }
  const days = __X(
    'Array.from({length:HEIAN_LAST_DAY},(_,i)=>{const c=heianCalendar(i+1),w=heianWeatherOfDay(i+1);return[c.y,c.month,c.leap?1:0,c.dom,w.w]})',
  ); // 暦と天気。日付だけで決まるので、表にしてしまう
  return { days, where: { x0: -2400, z0: -1000, size: 20, w: N, h: M, names, cell }, old };
}, spots);
await b.close();
server.close();
const people = L.people.map((p) => ({
  id: p.id,
  name: p.name,
  who: p.who,
  age: p.age,
  day: p.day,
  appear: p.appear,
  bind: P.bindings[p.id] || null,
}));
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'people_raw.json'), JSON.stringify({ people, where, old, days, startDay: days.length ? 54 : 0 }));
console.log(
  '人',
  people.length,
  '　場所の印',
  where.names.length,
  '通り　今の版で位置が見えた人',
  new Set(Object.values(old).flatMap(Object.keys)).size,
);
process.exit(0);
