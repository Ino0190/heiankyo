// 決まった場面を撮り、描画回数と三角形を数える: node tools/shot.mjs [出力先] [場面名…]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { server } from './serve.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)),
  S = JSON.parse(fs.readFileSync(path.join(here, process.env.SCENES || 'scenes.json'), 'utf8')),
  out = process.argv[2] || 'shots',
  only = process.argv.slice(3);
fs.mkdirSync(out, { recursive: true });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port,
  exe =
    process.env.CHROME ||
    [
      '/usr/bin/google-chrome',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
    ].find((f) => fs.existsSync(f));
const b = await chromium.launch({
    executablePath: exe,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog','--mute-audio'],
  }),
  p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.setDefaultTimeout(240000);
let bad = 0;
p.on('pageerror', (e) => {
  bad++;
  console.log('エラー', e.message.slice(0, 900));
});
p.on('console', (m) => {
  if (m.type() === 'error' && !/fonts\.g/.test(m.location().url)) {
    bad++;
    console.log('エラー', m.text().slice(0, 1800));
  }
});
await p.route(/fonts\.g/, (r) => r.abort());
await p.goto(`http://localhost:${port}/?still`);
await p.waitForFunction(() => window.heian);
const rows = [];
for (const s of S) {
  if (only.length && !only.includes(s.name)) continue;
  const r = await p.evaluate(async (s) => {
    const h = heian;
    h.go(s.view);
    if (s.day) h.setDay(s.day);
    h.setHour(s.hour);
    Object.assign(h.eye, s.eye || {});
    h.view.zoom = h.view.zoomTo = s.zoom || 0;
    let t = performance.now();
    for (let i = 0; i < 400; i++) {
      h.frame((t += 250), true);
      if (i > 2 && !h.busy()) break;
      await new Promise((r) => setTimeout(r, 60));
    }
    h.frame((t += 250), true);
    h.frame(t, true);
    return { ...h.stat, boot: h.boot(), img: h.pixels.toDataURL('image/jpeg', 0.93) };
  }, s);
  fs.writeFileSync(path.join(out, s.name + '.jpg'), Buffer.from(r.img.split(',')[1], 'base64'));
  const over = r.calls > s.calls || r.tris > s.tris * 1e4;
  if (over) bad++;
  console.log(`${over ? '超過' : '　ＯＫ'} ${s.name}  描画 ${r.calls}/${s.calls}回  三角形 ${Math.round(r.tris / 1e4)}/${s.tris}万`);
  if (process.env.EXACT) console.log("  三角形の数", r.tris);
  rows.push({ name: s.name, calls: r.calls, tris: Math.round(r.tris / 1e4) });
}
fs.writeFileSync(path.join(out, 'numbers.json'), JSON.stringify(rows, null, 1));
await b.close();
server.close();
process.exit(bad ? 1 : 0);
