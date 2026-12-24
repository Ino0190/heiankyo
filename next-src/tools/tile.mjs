// 画像を並べて見出しを付ける（前後の比べ用）。node tools/tile.mjs out.jpg 列の数 見出し=画像 ...（W=1枚の幅）
import fs from 'node:fs';
import { chromium } from 'playwright-core';
const [out, cols, ...items] = process.argv.slice(2);
const exe = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((f) => fs.existsSync(f));
const b = await chromium.launch({ executablePath: exe, args: ['--mute-audio'] }), p = await b.newPage();
const data = items.map((s) => { const i = s.indexOf('='); return [s.slice(0, i), 'data:image/jpeg;base64,' + fs.readFileSync(s.slice(i + 1)).toString('base64')]; });
const url = await p.evaluate(async ([data, cols, W]) => {
  const im = await Promise.all(data.map(async ([l, s]) => { const i = new Image(); i.src = s; await i.decode(); return [l, i]; }));
  const w = W, h = Math.round((im[0][1].height * W) / im[0][1].width), c = +cols, r = Math.ceil(im.length / c), cv = document.createElement('canvas');
  cv.width = w * c; cv.height = (h + 30) * r; const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height);
  im.forEach(([l, i], k) => { const X = (k % c) * w, Y = Math.floor(k / c) * (h + 30); x.drawImage(i, X, Y + 30, w, h); x.fillStyle = '#000'; x.font = '20px sans-serif'; x.fillText(l, X + 8, Y + 22); });
  return cv.toDataURL('image/jpeg', 0.85);
}, [data, cols, +(process.env.W || 640)]);
fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
await b.close();
